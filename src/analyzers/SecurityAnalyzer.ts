/**
 * Security Analyzer
 *
 * Finds SQL injection, XSS, command injection, path traversal and unsafe
 * deserialization in JavaScript, TypeScript, Python and Java.
 *
 * Two kinds of finding are reported:
 * - a dangerous call or query built from a non-constant value on the spot;
 * - a value read from user input that later reaches a dangerous call in the
 *   same file (`dataflow-*` rules). Variables are tracked by name, in order.
 */

import { BaseAnalyzer } from './Analyzer';
import { SourceText, Span, StringLiteral } from './SourceText';
import { AnalysisContext } from '../types';
import { Diagnostic, DiagnosticSeverity } from '../types/diagnostics';

type Vulnerability =
  | 'sql-injection'
  | 'xss-vulnerability'
  | 'command-injection'
  | 'path-traversal'
  | 'unsafe-deserialization';

interface Call extends Span {
  /** Matched name, for example `os.system`. */
  name: string;
  args: Span[];
}

const MESSAGES: Record<Vulnerability, [string, DiagnosticSeverity]> = {
  'sql-injection': [
    'Potential SQL injection vulnerability: Use parameterized queries instead of building SQL from variables',
    DiagnosticSeverity.Error
  ],
  'xss-vulnerability': [
    'Potential XSS vulnerability: Sanitize user input before inserting into HTML',
    DiagnosticSeverity.Error
  ],
  'command-injection': [
    'Potential command injection vulnerability: Avoid passing user input to shell commands',
    DiagnosticSeverity.Error
  ],
  'path-traversal': [
    'Potential path traversal vulnerability: Validate and sanitize file paths from user input',
    DiagnosticSeverity.Error
  ],
  'unsafe-deserialization': [
    'Potential unsafe deserialization or code evaluation: Avoid running this on untrusted data',
    DiagnosticSeverity.Warning
  ]
};

/** Statements that only make sense as SQL, so that English sentences are not matched. */
const SQL_UPPER = /^\s*\(?\s*(?:SELECT\s[\s\S]*\bFROM\b|INSERT\s+INTO\b|UPDATE\s[\s\S]*\bSET\b|DELETE\s+FROM\b|WITH\s[\s\S]*\bSELECT\b|(?:DROP|CREATE|ALTER|TRUNCATE)\s+(?:TABLE|DATABASE|VIEW|INDEX|USER|SCHEMA)\b)/;
const SQL_LOWER = new RegExp(SQL_UPPER.source.replace(/[A-Z]{2,}/g, word => word.toLowerCase()));

/** Names that never carry user input. */
const CONSTANT_WORDS = new Set([
  'true', 'false', 'null', 'undefined', 'None', 'True', 'False', 'new', 'await',
  'String', 'str', '__dirname', '__filename', '__file__'
]);
/** Library calls that add nothing of their own, and Python string prefixes. */
const CONSTANT_CODE = /\b(?:os\.path|path)\.(?:join|resolve|dirname|abspath|sep)\b|\bprocess\.cwd\b|\bos\.(?:tmpdir|homedir|getcwd)\b|\.format(?:ted)?\b|\b[rbfu]{1,2}(?=["'])/gi;

const NUMERIC_CAST = '(?<![\\w$.])(?:Number|parseInt|parseFloat|int|float|bool|Boolean|Integer\\.parseInt|Integer\\.valueOf|Long\\.parseLong)';
const ESCAPED = '(?:[\\w$]+\\.)*(?:sanitize|escape|encode|purify)\\w*';
/** Calls whose result is treated as safe, per vulnerability. */
const SAFE_CALLS: Record<Vulnerability, RegExp> = {
  'sql-injection': new RegExp(`(?:${NUMERIC_CAST}|${ESCAPED})\\s*\\(`, 'gi'),
  'xss-vulnerability': new RegExp(`(?:${NUMERIC_CAST}|${ESCAPED})\\s*\\(`, 'gi'),
  'command-injection': new RegExp(`(?:${NUMERIC_CAST}|${ESCAPED}|shlex\\.quote|\\bquote|shell(?:Escape|Quote))\\s*\\(`, 'gi'),
  'path-traversal': new RegExp(`(?:${NUMERIC_CAST}|${ESCAPED}|(?:[\\w$]+\\.)*(?:basename|secure_filename)|FilenameUtils\\.getName)\\s*\\(`, 'gi'),
  'unsafe-deserialization': /(?!)/g
};

const JS_FILE_CALLS = /(?<![\w$.])(?:fs|fsp|fsPromises|fs\.promises)\.(?:readFile|writeFile|appendFile|unlink|open|rm|rmdir|readdir|createReadStream|createWriteStream)(?:Sync)?\s*\(/g;
const JS_EXEC_CALLS = /(?<![\w$.])(?:(?:require\(\s*['"`][^'"`]*['"`]\s*\)|child_process|childProcess|cp|shell|shelljs)\.)?(?:exec|execSync)\s*\(/g;
const JS_SPAWN_CALLS = /(?<![\w$.])(?:(?:require\(\s*['"`][^'"`]*['"`]\s*\)|child_process|childProcess|cp)\.)?(?:spawn|spawnSync|execFile|execFileSync|fork)\s*\(/g;
const PYTHON_OPEN = /(?<![\w.])(?:open|io\.open)\s*\(/g;
const JAVA_FILE = /\bnew\s+(?:File|FileInputStream|FileOutputStream|FileReader|FileWriter)\s*\(/g;
const JAVA_EXEC = /(?:\bRuntime\.getRuntime\(\s*\)|\b(?:runtime|rt))\.exec\s*\(/gi;

const JS_SOURCES = /\b(?:req|request|ctx|ctx\.request)\.(?:body|params|query|headers|cookies)\b|\blocation\.(?:search|hash|href)\b|\bprocess\.argv\b/;
const PYTHON_SOURCES = /\brequest\.(?:args|form|json|values|data|cookies|headers|files|GET|POST|body|query_params|get_json)\b|(?<![\w.])input\s*\(|\bsys\.argv\b/;
const JAVA_SOURCES = /\b(?:request|req)\.(?:getParameter|getHeader|getQueryString|getCookies|getInputStream|getReader)\w*\s*\(/;
const NAMED_SOURCE = /(?<![\w$.])user_?input\b/i;

export class SecurityAnalyzer extends BaseAnalyzer {
  readonly name = 'security';
  readonly supportedLanguages = ['javascript', 'typescript', 'python', 'java'];

  async analyze(context: AnalysisContext): Promise<Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    const source = new SourceText(context.content, context.languageId);
    const direct = [
      ...this.findSqlInjection(source),
      ...this.findXss(source),
      ...this.findCommandInjection(source),
      ...this.findPathTraversal(source),
      ...this.findUnsafeDeserialization(source)
    ];
    return [...direct, ...this.findTaintedCalls(source, direct)];
  }

  // --- Findings visible at a single place ---------------------------------

  private findSqlInjection(source: SourceText): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const seen = new Set<StringLiteral>();
    for (const literal of source.strings) {
      if (seen.has(literal) || literal.tagged) {
        continue;
      }
      const query = this.readQuery(source, literal, seen);
      if (query.dynamic && (SQL_UPPER.test(query.text) || SQL_LOWER.test(query.text))) {
        diagnostics.push(this.report(source, literal.start, query.end, 'sql-injection'));
      }
    }
    return diagnostics;
  }

  /** Follow `"..." + value + "..."`, `%`, `.format()` and interpolation starting at a string. */
  private readQuery(
    source: SourceText,
    first: StringLiteral,
    seen: Set<StringLiteral>
  ): { text: string; dynamic: boolean; end: number } {
    const { bare, code } = source;
    let text = '';
    let dynamic = false;
    let end = first.start;
    let next: StringLiteral | undefined = first;

    const addLiteral = (literal: StringLiteral): void => {
      seen.add(literal);
      text += code.slice(literal.contentStart, literal.contentEnd);
      if (literal.interpolated && this.isDynamic(source, { start: literal.contentStart, end: literal.contentEnd }, 'sql-injection')) {
        dynamic = true;
      }
      end = literal.end;
    };

    if (/\bString\.format\(\s*$/.test(bare.slice(Math.max(0, first.start - 30), first.start))) {
      const args = source.args(bare.lastIndexOf('(', first.start));
      dynamic = args.slice(1).some(arg => this.isDynamic(source, arg, 'sql-injection'));
    }

    while (next) {
      addLiteral(next);
      const at = source.skipSpace(end);
      next = source.isPython ? source.stringAt(at) : undefined;
      if (next) {
        continue; // Adjacent Python strings are joined.
      }

      const formatCall = /^\.(?:format|formatted)\s*\(/.exec(bare.slice(at, at + 20));
      if (formatCall || (source.isPython && bare[at] === '%')) {
        const valueStart = formatCall ? at + formatCall[0].length - 1 : at + 1;
        const valueEnd = formatCall ? source.closing(valueStart) + 1 : source.expressionEnd(source.skipSpace(valueStart), true);
        dynamic ||= this.isDynamic(source, { start: valueStart, end: valueEnd }, 'sql-injection');
        end = valueEnd;
      } else if (bare[at] === '+' && bare[at + 1] !== '=') {
        // Read operands until the next string or the end of the concatenation.
        let operandStart = source.skipSpace(at + 1);
        for (;;) {
          next = source.stringAt(operandStart);
          if (next) {
            break;
          }
          const operandEnd = source.expressionEnd(operandStart, true, true);
          dynamic ||= this.isDynamic(source, { start: operandStart, end: operandEnd }, 'sql-injection');
          text += ' ? ';
          end = operandStart + bare.slice(operandStart, operandEnd).trimEnd().length;
          if (bare[operandEnd] !== '+') {
            break;
          }
          operandStart = source.skipSpace(operandEnd + 1);
        }
      }
    }
    return { text, dynamic, end };
  }

  private findXss(source: SourceText): Diagnostic[] {
    if (!this.isJs(source)) {
      return [];
    }
    const kind = 'xss-vulnerability';
    const diagnostics: Diagnostic[] = [];

    for (const match of source.bare.matchAll(/\.(?:innerHTML|outerHTML)\s*\+?=(?!=)|\b__html\s*:/g)) {
      const valueStart = source.skipSpace(match.index + match[0].length);
      const valueEnd = source.expressionEnd(valueStart, true);
      if (this.isDynamic(source, { start: valueStart, end: valueEnd }, kind)) {
        diagnostics.push(this.report(source, match.index, valueEnd, kind));
      }
    }
    for (const call of this.calls(source, /\bdocument\.write(?:ln)?\s*\(/g)) {
      if (call.args.some(arg => this.isDynamic(source, arg, kind))) {
        diagnostics.push(this.report(source, call.start, call.end, kind));
      }
    }
    for (const call of this.calls(source, /\.insertAdjacentHTML\s*\(/g)) {
      if (call.args[1] && this.isDynamic(source, call.args[1], kind)) {
        diagnostics.push(this.report(source, call.start, call.end, kind));
      }
    }
    return diagnostics;
  }

  private findCommandInjection(source: SourceText): Diagnostic[] {
    const kind = 'command-injection';
    const found: Call[] = [];
    const built = (call: Call): boolean => call.args.length > 0 && this.isBuilt(source, call.args[0], kind);

    if (this.isJs(source)) {
      found.push(...this.calls(source, JS_EXEC_CALLS).filter(built));
      found.push(...this.calls(source, JS_SPAWN_CALLS).filter(call =>
        /\bshell\s*:\s*true\b/.test(source.bare.slice(call.start, call.end)) &&
        call.args.some(arg => source.bare[source.skipSpace(arg.start)] !== '{' && this.isDynamic(source, arg, kind))));
    } else if (source.isPython) {
      found.push(...this.calls(source, /\bos\.(?:system|popen)\s*\(/g).filter(built));
      found.push(...this.calls(source, /\bsubprocess\.\w+\s*\(/g).filter(call =>
        /\bshell\s*=\s*True\b/.test(source.bare.slice(call.start, call.end)) &&
        call.args.length > 0 && this.isDynamic(source, call.args[0], kind)));
    } else {
      found.push(...this.calls(source, JAVA_EXEC).filter(built));
      found.push(...this.calls(source, /\bnew\s+ProcessBuilder\s*\(/g)
        .filter(call => call.args.some(arg => this.isBuilt(source, arg, kind))));
    }
    return found.map(call => this.report(source, call.start, call.end, kind));
  }

  private findPathTraversal(source: SourceText): Diagnostic[] {
    const kind = 'path-traversal';
    const pattern = this.isJs(source) ? JS_FILE_CALLS : source.isPython ? PYTHON_OPEN : JAVA_FILE;
    return this.calls(source, pattern)
      .filter(call => call.args.length > 0 && this.isBuilt(source, call.args[0], kind) &&
        // Joining a name onto a folder is normal; the data flow check covers names from user input.
        !/^\s*(?:os\.)?path\.(?:join|resolve)\b/.test(source.bare.slice(call.args[0].start, call.args[0].end)))
      .map(call => this.report(source, call.start, call.end, kind));
  }

  private findUnsafeDeserialization(source: SourceText): Diagnostic[] {
    let found: Call[];
    if (this.isJs(source)) {
      found = this.calls(source, /(?<![\w$.])(?:(?:window|globalThis)\.)?eval\s*\(|\bnew\s+Function\s*\(/g);
    } else if (source.isPython) {
      found = [
        ...this.calls(source, /\b(?:c?[pP]ickle|dill|marshal)\.loads?\s*\(|(?<![\w.])(?:eval|exec)\s*\(/g),
        ...this.calls(source, /\byaml\.(?:load|load_all|unsafe_load)\s*\(/g)
          .filter(call => !/\b(?:C?SafeLoader|BaseLoader)\b/.test(source.bare.slice(call.start, call.end)))
      ];
    } else {
      const streams = new Set(['ois']);
      for (const match of source.bare.matchAll(/\bObjectInputStream\s+(\w+)/g)) {
        streams.add(match[1]);
      }
      found = this.calls(source, /\bnew\s+XMLDecoder\s*\(|(?:\)|\b\w+)\.readObject\s*\(/g).filter(call =>
        !/readObject/.test(call.name) ||
        streams.has(call.name.split('.')[0]) ||
        (call.name.startsWith(')') && /ObjectInputStream/.test(source.bareLines[source.lineOf(call.start)])));
    }
    return found.map(call => this.report(source, call.start, call.end, 'unsafe-deserialization'));
  }

  // --- User input that reaches a dangerous call -----------------------------

  private findTaintedCalls(source: SourceText, direct: Diagnostic[]): Diagnostic[] {
    const { bare } = source;
    const diagnostics: Diagnostic[] = [];
    /** Tainted variable name -> the user input it came from. */
    const tainted = new Map<string, string>();
    const reported = (vulnerability: string, line: number): boolean =>
      direct.some(d => d.code === vulnerability && d.range.start.line <= line && d.range.end.line >= line);

    const events = [
      ...this.assignments(source),
      ...this.parameterLists(source),
      ...this.sinks(source)
    ].sort((a, b) => a.at - b.at);

    for (const event of events) {
      if ('parameters' in event) {
        // A new function's parameters hide variables of the same name from elsewhere.
        event.parameters.forEach(name => tainted.delete(name));
      } else if ('names' in event) {
        const taint = reported('sql-injection', source.lineOf(event.value.start))
          ? undefined
          : this.taintIn(source, event.value, tainted);
        for (const name of event.names) {
          if (taint) {
            tainted.set(name, taint.origin);
          } else if (!event.append) {
            tainted.delete(name);
          }
        }
      } else {
        const line = source.lineOf(event.call.start);
        if (reported(event.vulnerability, line)) {
          continue;
        }
        const taint = event.args
          .map(arg => this.taintIn(source, arg, tainted, event.vulnerability))
          .find(found => found !== undefined);
        // Opening a file named on the command line is what command line tools are for.
        if (!taint || (event.vulnerability === 'path-traversal' && /argv/.test(taint.origin))) {
          continue;
        }
        const name = bare.slice(event.call.start, event.call.end).split('(')[0].trim();
        diagnostics.push(this.createDiagnostic(
          source.range(event.call.start, event.call.end),
          `Data flow analysis: User input '${taint.name}' flows to ${name.replace(/^\./, '')}`,
          DiagnosticSeverity.Warning,
          `dataflow-${event.vulnerability}`
        ));
      }
    }
    return diagnostics;
  }

  private assignments(source: SourceText): Array<{ at: number; names: string[]; value: Span; append: boolean }> {
    const found: Array<{ at: number; names: string[]; value: Span; append: boolean }> = [];
    const pattern = /(?:(?<![\w$.])([A-Za-z_$][\w$]*)(?:\s*:\s*[\w$<>[\]|. ]{1,80}?)?|[{[]([\w$\s,:]+)[}\]])\s*(\+?)=(?![=>])/g;
    for (const match of source.bare.matchAll(pattern)) {
      const start = source.skipSpace(match.index + match[0].length);
      const names = match[1]
        ? [match[1]]
        : match[2].split(',').map(name => name.split(':').pop()!.trim()).filter(Boolean);
      const end = source.expressionEnd(start, true);
      // Take effect after the right-hand side, so `x = clean(x)` reads the old value.
      found.push({ at: end, names, value: { start, end }, append: match[3] === '+' });
    }
    return found;
  }

  private parameterLists(source: SourceText): Array<{ at: number; parameters: string[] }> {
    const pattern = source.isPython
      ? /\bdef\s+\w+\s*\(([^()]*)\)/g
      : /(?<!\b(?:if|for|while|switch|catch)\s*)\(([\w$\s,:<>[\]?|.={}]*)\)\s*(?:=>|\{|:|throws\b)/g;
    return [...source.bare.matchAll(pattern)].map(match => ({
      at: match.index,
      parameters: match[1].split(',').map(part => part.split(/[:=]/)[0].trim().split(/\s+/).pop()!)
    }));
  }

  private sinks(source: SourceText): Array<{ at: number; call: Call; args: Span[]; vulnerability: Vulnerability }> {
    const patterns: Array<[Vulnerability, RegExp, 'first' | 'all']> = [];
    if (this.isJs(source)) {
      patterns.push(
        ['command-injection', JS_EXEC_CALLS, 'first'],
        ['path-traversal', JS_FILE_CALLS, 'first'],
        ['path-traversal', /(?<![\w$.])path\.(?:join|resolve)\s*\(|\bres\.(?:sendFile|download)\s*\(/g, 'all'],
        ['sql-injection', /\.(?:query|execute|raw|\$queryRawUnsafe|\$executeRawUnsafe)\s*\(/g, 'first']
      );
    } else if (source.isPython) {
      patterns.push(
        ['command-injection', /\bos\.(?:system|popen)\s*\(/g, 'first'],
        ['path-traversal', PYTHON_OPEN, 'first'],
        ['path-traversal', /\bos\.path\.join\s*\(|\bsend_file\s*\(/g, 'all'],
        ['sql-injection', /\.(?:execute|executemany|executescript)\s*\(/g, 'first']
      );
    } else {
      patterns.push(
        ['command-injection', JAVA_EXEC, 'first'],
        ['command-injection', /\bnew\s+ProcessBuilder\s*\(/g, 'all'],
        ['path-traversal', JAVA_FILE, 'all'],
        ['path-traversal', /\bPaths\.get\s*\(/g, 'all'],
        ['sql-injection', /\.(?:executeQuery|executeUpdate|execute|prepareStatement|createQuery|createNativeQuery)\s*\(/g, 'first']
      );
    }
    return patterns.flatMap(([vulnerability, pattern, which]) =>
      this.calls(source, pattern).map(call => ({
        at: call.start,
        call,
        args: which === 'first' ? call.args.slice(0, 1) : call.args,
        vulnerability
      })));
  }

  /** The user input or tainted variable used in `span`, ignoring sanitised parts. */
  private taintIn(
    source: SourceText,
    span: Span,
    tainted: Map<string, string>,
    vulnerability?: Vulnerability
  ): { name: string; origin: string } | undefined {
    const kinds = vulnerability ? [vulnerability] : (Object.keys(SAFE_CALLS) as Vulnerability[]);
    const text = kinds.reduce(
      (remaining, kind) => this.removeSafeCalls(remaining, kind),
      source.bare.slice(span.start, span.end)
    );
    const sources = this.isJs(source) ? JS_SOURCES : source.isPython ? PYTHON_SOURCES : JAVA_SOURCES;
    const direct = sources.exec(text) ?? NAMED_SOURCE.exec(text);
    if (direct) {
      const name = direct[0].replace(/\s*\($/, '');
      return { name, origin: name };
    }
    // A comparison yields a boolean, which carries nothing.
    if (/[!=]==?/.test(text)) {
      return undefined;
    }
    for (const match of text.matchAll(/(?<![\w$.])[A-Za-z_$][\w$]*(?!\s*(?:\(|:(?!:)))/g)) {
      const origin = tainted.get(match[0]);
      if (origin && !text.slice(match.index + match[0].length).startsWith('.length')) {
        return { name: match[0], origin };
      }
    }
    return undefined;
  }

  // --- Helpers ----------------------------------------------------------------

  private isJs(source: SourceText): boolean {
    return source.languageId === 'javascript' || source.languageId === 'typescript';
  }

  private calls(source: SourceText, pattern: RegExp): Call[] {
    const calls: Call[] = [];
    for (const match of source.bare.matchAll(pattern)) {
      if (/\b(?:function|def)\s*\*?\s*$/.test(source.bare.slice(Math.max(0, match.index - 20), match.index))) {
        continue; // A definition, not a call.
      }
      const open = match.index + match[0].length - 1;
      calls.push({
        name: match[0],
        start: match.index,
        end: Math.min(source.closing(open) + 1, source.bare.length),
        args: source.args(open)
      });
    }
    return calls;
  }

  private removeSafeCalls(text: string, kind: Vulnerability): string {
    for (const match of [...text.matchAll(SAFE_CALLS[kind])]) {
      let depth = 0;
      let end = match.index + match[0].length - 1;
      for (; end < text.length; end++) {
        if (text[end] === '(') {
          depth++;
        } else if (text[end] === ')' && --depth === 0) {
          break;
        }
      }
      text = text.slice(0, match.index) + ' '.repeat(Math.min(end + 1, text.length) - match.index) + text.slice(end + 1);
    }
    return text;
  }

  /** Whether the expression depends on anything besides literals and constants. */
  private isDynamic(source: SourceText, span: Span, kind: Vulnerability): boolean {
    if (kind === 'sql-injection' && (
      /\bplaceholders?\b/i.test(source.bare.slice(span.start, span.end)) ||
      /=>\s*(['"`])(?:\?|\$)/.test(source.code.slice(span.start, span.end)))) {
      return false; // Building a list of `?` markers is how variable-length IN (...) is parameterised.
    }
    const text = this.removeSafeCalls(source.bare.slice(span.start, span.end), kind).replace(CONSTANT_CODE, '');
    return (text.match(/(?<![\w$])[A-Za-z_$][\w$]*/g) ?? [])
      .some(word => word !== '$' && !CONSTANT_WORDS.has(word) && !/^[A-Z][A-Z0-9_]+$/.test(word));
  }

  /** Whether the expression assembles a string from a non-constant value. */
  private isBuilt(source: SourceText, span: Span, kind: Vulnerability): boolean {
    const text = source.bare.slice(span.start, span.end);
    const assembles = /\+/.test(text) ||
      source.stringsIn(span).some(literal => literal.interpolated) ||
      (source.isPython ? /%|\.format\s*\(/.test(text) : /\bString\.format\s*\(|\.formatted\s*\(/.test(text));
    return assembles && this.isDynamic(source, span, kind);
  }

  private report(source: SourceText, start: number, end: number, vulnerability: Vulnerability): Diagnostic {
    const [message, severity] = MESSAGES[vulnerability];
    return this.createDiagnostic(source.range(start, end), message, severity, vulnerability);
  }
}
