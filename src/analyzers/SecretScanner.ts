/**
 * Secret Scanner
 * 
 * Detects hardcoded secrets using regex patterns and entropy analysis.
 * Supports AWS keys, API keys, passwords, JWT tokens, and private keys.
 * Uses Shannon entropy to distinguish real secrets from test data.
 * 
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 15.2
 */

import { Diagnostic, DiagnosticSeverity, Range } from '../types/diagnostics';
import { BaseAnalyzer } from './Analyzer';
import { AnalysisContext } from '../types';

/**
 * Secret pattern definition with entropy threshold
 */
interface SecretPattern {
  id: string;
  name: string;
  pattern: RegExp;
  minEntropy: number;
  severity: DiagnosticSeverity;
}

const PLACEHOLDERS = [
  /^(?:test|example|sample|demo|fake|mock|dummy|placeholder|replace|change|update|insert|xxx)/i,
  /^(?:your[-_ ]?|(?:my|the|some)[-_ ])(?:own[-_ ]?)?(?:api|key|token|secret|password)/i,
  /^(?:sk|pk|rk)_test/i,
  /(?:api|secret|your)[-_]?key[-_]?here/i,
  /your[-_](?:api|secret)[-_]key/i,
  /\[REDACTED/i,
  /^(?:password|passwd|secret|admin|letmein|qwerty)[\d!]*$/i
];

/** Rules that rely on the variable name, where the value needs closer checking. */
const GENERIC_RULES = new Set(['generic-api-key', 'generic-secret', 'password-assignment', 'oauth-token', 'connection-string']);

interface SecretMatch {
  line: number;
  start: number;
  end: number;
  value: string;
  pattern: SecretPattern;
}

export const REDACTED = '[REDACTED]';

/** `name = "`, `name: "`, `"name": "`, `name: string = "` and `name := "`. */
const ASSIGN = `["'\\]]*\\s*(?::\\s*[\\w |]{1,30}=|:=|[=:])\\s*["'\`]`;

function assignment(name: string, value: string): RegExp {
  return new RegExp(`(?:${name})${ASSIGN}(${value})["'\`]`, 'gi');
}

/**
 * Secret Scanner implementation
 * 
 * Detects hardcoded secrets in code using pattern matching combined
 * with entropy analysis to minimize false positives.
 */
export class SecretScanner extends BaseAnalyzer {
  readonly name = 'secrets';
  readonly supportedLanguages = ['javascript', 'typescript', 'python', 'java', 'go', 'ruby', 'php', 'csharp'];

  private secretPatterns: SecretPattern[];

  constructor() {
    super();
    this.secretPatterns = this.initializePatterns();
  }

  /**
   * Analyze code for hardcoded secrets
   * 
   * @param context - Analysis context
   * @returns Array of diagnostics for detected secrets
   */
  async analyze(context: AnalysisContext): Promise<Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    // Comments are scanned too: a secret in a comment is just as exposed.
    return this.findSecrets(context.content).map(({ line, start, end, pattern }) =>
      this.createDiagnostic(
        new Range(line, start, line, end),
        `Potential ${pattern.name} detected. Avoid hardcoding secrets in source code.`,
        pattern.severity,
        pattern.id
      ));
  }

  /** Replace every detected secret value, keeping line numbers, so that code can be sent elsewhere. */
  redact(content: string): string {
    const lines = content
      .replace(/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*-----|$)/g,
        key => key.replace(/[^\n]+/g, REDACTED))
      .split('\n');
    for (const { line, value } of this.findSecrets(content)) {
      lines[line] = lines[line].split(value).join(REDACTED);
    }
    return lines.join('\n');
  }

  private findSecrets(content: string): SecretMatch[] {
    const found: SecretMatch[] = [];
    content.split('\n').forEach((text, line) => {
      const onLine: SecretMatch[] = [];
      for (const pattern of this.secretPatterns) {
        for (const match of text.matchAll(pattern.pattern)) {
          const value = match.slice(1).find(group => group !== undefined) ?? match[0];
          const start = match.index;
          const end = start + match[0].length;
          // Patterns run from specific to generic; report each value once.
          const known = onLine.some(other => start < other.end && end > other.start);
          if (!known && this.isLikelySecret(value, pattern)) {
            onLine.push({ line, start, end, value, pattern });
          }
        }
      }
      found.push(...onLine);
    });
    return found;
  }

  /**
   * Calculate Shannon entropy of a string
   * 
   * Entropy measures the randomness/unpredictability of a string.
   * Higher entropy indicates more random data (likely a real secret).
   * Lower entropy indicates predictable data (likely test data or constants).
   * 
   * @param str - String to analyze
   * @returns Entropy value (0 to ~8 for typical strings)
   */
  calculateEntropy(str: string): number {
    if (str.length === 0) {
      return 0;
    }

    // Count character frequencies
    const freq: Record<string, number> = {};
    for (const char of str) {
      freq[char] = (freq[char] || 0) + 1;
    }

    // Calculate Shannon entropy: -Σ(p * log2(p))
    let entropy = 0;
    const len = str.length;
    
    for (const count of Object.values(freq)) {
      const p = count / len;
      entropy -= p * Math.log2(p);
    }

    return entropy;
  }

  /**
   * Determine if a matched value is likely a real secret
   * 
   * Uses entropy analysis and heuristics to filter out false positives:
   * - Test data (low entropy, repeated characters)
   * - Example values (common test patterns)
   * - Placeholder values (obvious fake data)
   * 
   * @param value - Matched value to check
   * @param pattern - Pattern that matched
   * @returns True if likely a real secret
   */
  isLikelySecret(value: string, pattern: SecretPattern): boolean {
    // Calculate entropy
    const entropy = this.calculateEntropy(value);

    // Check against minimum entropy threshold
    if (entropy < pattern.minEntropy) {
      return false;
    }

    if (pattern.minEntropy > 0 && PLACEHOLDERS.some(placeholder => placeholder.test(value))) {
      return false;
    }

    // Mostly repeated characters, but long hex or numeric keys only have 10-16 to choose from.
    const uniqueChars = new Set(value).size;
    if (uniqueChars < 10 && uniqueChars / value.length < 0.3 && value.length > 10) {
      return false;
    }

    if (GENERIC_RULES.has(pattern.id)) {
      // Interpolated values, sentences, paths and URLs, and names such as "refresh-token-expired".
      return !/\$\{|\{\{|%\(|<[\w-]+>/.test(value) &&
        !/\s/.test(value) &&
        !(pattern.id === 'password-assignment' && /^(?:https?:\/\/|[./~])/.test(value)) &&
        !/^(?:[a-z]+(?:[-_.][a-z]+)+|[A-Z]+(?:[-_.][A-Z]+)+)$/.test(value);
    }

    return true;
  }

  /**
   * Initialize secret patterns
   * 
   * Defines patterns for common secret types with appropriate
   * entropy thresholds and severity levels.
   */
  private initializePatterns(): SecretPattern[] {
    const { Error, Warning } = DiagnosticSeverity;
    const rule = (
      id: string,
      name: string,
      pattern: RegExp,
      minEntropy: number,
      severity: DiagnosticSeverity
    ): SecretPattern => ({ id, name, pattern, minEntropy, severity });

    // A string of n characters has at most log2(n) bits of entropy per character,
    // so each threshold has to be reachable at the rule's minimum length.
    return [
      rule('private-key', 'Private Key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g, 0, Error),
      rule('aws-access-key', 'AWS Access Key', /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g, 3, Error),
      rule('aws-secret-key', 'AWS Secret Access Key',
        assignment('aws[_-]?secret(?:[_-]?access)?[_-]?key|secretAccessKey', '[A-Za-z0-9/+=]{40}'), 3.8, Error),
      rule('github-token', 'GitHub Token',
        /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/g, 3.5, Error),
      rule('github-token', 'GitHub Token',
        assignment('(?:github|gh)[_-]?(?:token|pat|access)', '[A-Za-z0-9_]{40,}'), 3.3, Error),
      rule('slack-token', 'Slack Token', /\b(xox[abeoprs]-[0-9]{10,}-[A-Za-z0-9-]{20,})/g, 3.3, Error),
      rule('stripe-key', 'Stripe API Key', /\b([sr]k_live_[A-Za-z0-9]{24,})/g, 3.5, Error),
      rule('google-api-key', 'Google API Key', /\bAIza[0-9A-Za-z_-]{35}/g, 3.5, Warning),
      rule('jwt-token', 'JWT Token',
        /\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g, 4.5, Warning),
      rule('connection-string', 'Database Connection String',
        /\b(?:mongodb(?:\+srv)?|mysql|postgresql|postgres|mssql|redis|amqp):\/\/[^:/\s'"`@]*:([^@\s'"`/]{8,})@/gi, 2.5, Error),
      rule('oauth-token', 'OAuth Token',
        assignment('(?:oauth|bearer)[_-]?(?:access[_-]?)?(?:token|access)', '[A-Za-z0-9_.-]{20,}'), 3.3, Warning),
      rule('generic-api-key', 'Generic API Key',
        assignment('api[_-]?key|api[_-]?secret', '[A-Za-z0-9_+/=.-]{20,}'), 3.3, Warning),
      rule('password-assignment', 'Hardcoded Password',
        assignment('password|passwd|pwd', '[^\'"`]{8,}'), 2.5, Error),
      rule('generic-secret', 'Generic Secret',
        assignment('secret|token|auth|secret[_-]?key', '[A-Za-z0-9_-]{20,}'), 3.3, Warning)
    ];
  }

  /**
   * Get all secret patterns (for testing/inspection)
   */
  getPatterns(): SecretPattern[] {
    return this.secretPatterns;
  }
}
