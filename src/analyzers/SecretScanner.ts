/**
 * Secret Scanner
 * 
 * Detects hardcoded secrets using regex patterns and entropy analysis.
 * Supports AWS keys, API keys, passwords, JWT tokens, and private keys.
 * Uses Shannon entropy to distinguish real secrets from test data.
 * 
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 15.2
 */

import * as vscode from 'vscode';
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
  severity: vscode.DiagnosticSeverity;
  examples: string[];
  description: string;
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
  async analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    const diagnostics: vscode.Diagnostic[] = [];
    const lines = context.content.split('\n');

    // Scan each pattern
    for (const pattern of this.secretPatterns) {
      const patternDiagnostics = this.scanPattern(
        pattern,
        lines,
        context.content
      );
      diagnostics.push(...patternDiagnostics);
    }

    return diagnostics;
  }

  /**
   * Scan for a specific secret pattern
   * 
   * @param pattern - Secret pattern to scan for
   * @param lines - Lines of code
   * @param content - Full content for context
   * @returns Array of diagnostics
   */
  private scanPattern(
    pattern: SecretPattern,
    lines: string[],
    _content: string
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match: RegExpExecArray | null;

      // Reset regex state
      pattern.pattern.lastIndex = 0;

      while ((match = pattern.pattern.exec(line)) !== null) {
        const matchedValue = match[1] || match[0];
        
        // Check if this is likely a real secret using entropy analysis
        if (this.isLikelySecret(matchedValue, pattern)) {
          const startChar = match.index;
          const endChar = startChar + match[0].length;
          const range = new vscode.Range(i, startChar, i, endChar);
          
          diagnostics.push(
            this.createDiagnostic(
              range,
              `Potential ${pattern.name} detected. Avoid hardcoding secrets in source code.`,
              pattern.severity,
              pattern.id
            )
          );
        }
      }
    }

    return diagnostics;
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

    // Additional heuristics to filter false positives
    
    // Filter out common test/example patterns
    const testPatterns = [
      /^(test|example|sample|demo|fake|mock|dummy)/i,
      /^(your|my|the)[-_]?(api|key|token|secret)/i,
      /^(xxx|aaa|111|000)+$/i,
      /^(placeholder|replace|change|update)/i,
      /^(sk_test|pk_test)/i, // Stripe test keys
    ];

    for (const testPattern of testPatterns) {
      if (testPattern.test(value)) {
        return false;
      }
    }

    // Filter out very short values (unless it's a specific pattern like AWS keys)
    if (value.length < 8 && pattern.id !== 'aws-access-key') {
      return false;
    }

    // Filter out values with too many repeated characters
    const uniqueChars = new Set(value).size;
    const repetitionRatio = uniqueChars / value.length;
    
    if (repetitionRatio < 0.3 && value.length > 10) {
      // More than 70% repeated characters - likely not a real secret
      return false;
    }

    // Filter out common placeholder values
    const placeholders = [
      'your_api_key_here',
      'your_secret_here',
      'insert_key_here',
      'replace_with_your_key',
      'your-api-key',
      'your-secret-key',
      'api_key_here',
      'secret_key_here',
    ];

    const lowerValue = value.toLowerCase();
    for (const placeholder of placeholders) {
      if (lowerValue.includes(placeholder)) {
        return false;
      }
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
    return [
      {
        id: 'aws-access-key',
        name: 'AWS Access Key',
        pattern: /(AKIA[0-9A-Z]{16})/g,
        minEntropy: 4.5,
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['AKIAIOSFODNN7EXAMPLE'],
        description: 'AWS Access Key ID detected'
      },
      {
        id: 'aws-secret-key',
        name: 'AWS Secret Access Key',
        pattern: /aws[_-]?secret[_-]?(?:access[_-]?)?key[_-]?[=:]\s*['"]([A-Za-z0-9/+=]{40})['"]]/gi,
        minEntropy: 4.5,
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['aws_secret_access_key="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"'],
        description: 'AWS Secret Access Key detected'
      },
      {
        id: 'generic-api-key',
        name: 'Generic API Key',
        pattern: /(?:api[_-]?key|apikey|api[_-]?secret)[_-]?[=:]\s*['"]([A-Za-z0-9_\-]{20,})['"]]/gi,
        minEntropy: 4.0,
        severity: vscode.DiagnosticSeverity.Warning,
        examples: ['api_key="[REDACTED-API-KEY]"'],
        description: 'Generic API key pattern detected'
      },
      {
        id: 'generic-secret',
        name: 'Generic Secret',
        pattern: /(?:secret|token|auth)[_-]?[=:]\s*['"]([A-Za-z0-9_\-]{20,})['"]]/gi,
        minEntropy: 4.0,
        severity: vscode.DiagnosticSeverity.Warning,
        examples: ['secret="abcdef123456789012345678"'],
        description: 'Generic secret pattern detected'
      },
      {
        id: 'private-key',
        name: 'Private Key',
        pattern: /(-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----)/g,
        minEntropy: 0, // Always flag private keys
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['-----BEGIN PRIVATE KEY-----'],
        description: 'Private key detected'
      },
      {
        id: 'jwt-token',
        name: 'JWT Token',
        pattern: /(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g,
        minEntropy: 4.5,
        severity: vscode.DiagnosticSeverity.Warning,
        examples: ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'],
        description: 'JWT token detected'
      },
      {
        id: 'password-assignment',
        name: 'Hardcoded Password',
        pattern: /(?:password|passwd|pwd)[_-]?[=:]\s*['"]([^'"]{8,})['"]]/gi,
        minEntropy: 3.5,
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['password = "MySecretPass123"'],
        description: 'Hardcoded password detected'
      },
      {
        id: 'github-token',
        name: 'GitHub Token',
        pattern: /(?:github|gh)[_-]?(?:token|pat|access)[_-]?[=:]\s*['"]([A-Za-z0-9_]{40,})['"]]/gi,
        minEntropy: 4.0,
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['github_token="ghp_1234567890abcdefghijklmnopqrstuvwxyz"'],
        description: 'GitHub token detected'
      },
      {
        id: 'slack-token',
        name: 'Slack Token',
        pattern: /(xox[pboa]-[0-9]{12}-[0-9]{12}-[A-Za-z0-9]{24,})/g,
        minEntropy: 4.0,
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['xoxb-[REDACTED]'],
        description: 'Slack token detected'
      },
      {
        id: 'stripe-key',
        name: 'Stripe API Key',
        pattern: /(sk_live_[A-Za-z0-9]{24,})/g,
        minEntropy: 4.0,
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['sk-live-[REDACTED]'],
        description: 'Stripe live API key detected'
      },
      {
        id: 'google-api-key',
        name: 'Google API Key',
        pattern: /AIza[0-9A-Za-z_-]{35}/g,
        minEntropy: 4.0,
        severity: vscode.DiagnosticSeverity.Warning,
        examples: ['AIzaSyDaGmWKa4JsXZ-HjGw7ISLn_3namBGewQe'],
        description: 'Google API key detected'
      },
      {
        id: 'connection-string',
        name: 'Database Connection String',
        pattern: /(?:mongodb|mysql|postgresql|postgres|mssql):\/\/[^:]+:([^@]{8,})@/gi,
        minEntropy: 3.5,
        severity: vscode.DiagnosticSeverity.Error,
        examples: ['mongodb://user:MyPassword123@localhost:27017/db'],
        description: 'Database connection string with password detected'
      },
      {
        id: 'oauth-token',
        name: 'OAuth Token',
        pattern: /(?:oauth|bearer)[_-]?(?:token|access)[_-]?[=:]\s*['"]([A-Za-z0-9_\-\.]{20,})['"]]/gi,
        minEntropy: 4.0,
        severity: vscode.DiagnosticSeverity.Warning,
        examples: ['oauth_token="ya29.a0AfH6SMBx..."'],
        description: 'OAuth token detected'
      }
    ];
  }

  /**
   * Get all secret patterns (for testing/inspection)
   */
  getPatterns(): SecretPattern[] {
    return this.secretPatterns;
  }
}
