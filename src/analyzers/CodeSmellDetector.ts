/**
 * Code Smell Detector
 * 
 * Detects code quality issues and maintainability problems including:
 * - Long functions (>50 lines)
 * - High cyclomatic complexity (>10)
 * - Duplicate code (>6 lines)
 * - Too many parameters (>5)
 * - Deep nesting (>4 levels)
 * 
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5
 */

import { Diagnostic, DiagnosticSeverity, Range } from '../types/diagnostics';
import { BaseAnalyzer } from './Analyzer';
import { SourceText } from './SourceText';
import { AnalysisContext } from '../types';

/**
 * Code smell type
 */
interface FunctionInfo {
  name: string;
  nameRange: Range;
  startLine: number;
  lineCount: number;
  paramCount: number;
  complexity: number;
  maxNesting: number;
  deepestLine: number;
}

/** Words that look like a method name in `word (...) {`. */
const CONTROL_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'with', 'new', 'else', 'do', 'await']);

/**
 * Code Smell Detector implementation
 * 
 * Analyzes code for quality issues and maintainability problems.
 */
export class CodeSmellDetector extends BaseAnalyzer {
  readonly name = 'code-smells';
  readonly supportedLanguages = ['javascript', 'typescript', 'python', 'java'];

  // Thresholds from requirements
  private readonly FUNCTION_LENGTH_THRESHOLD = 50;  // Requirement 5.1
  private readonly COMPLEXITY_THRESHOLD = 10;       // Requirement 5.2
  private readonly DUPLICATE_LINES_THRESHOLD = 6;   // Requirement 5.3
  private readonly PARAMETER_COUNT_THRESHOLD = 5;   // Requirement 5.4
  private readonly NESTING_DEPTH_THRESHOLD = 4;     // Requirement 5.5

  /**
   * Analyze code for code smells
   * 
   * @param context - Analysis context
   * @returns Array of diagnostics for detected code smells
   */
  async analyze(context: AnalysisContext): Promise<Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    const diagnostics: Diagnostic[] = [];
    const source = new SourceText(context.content, context.languageId);

    // Extract function information
    const functions = this.extractFunctions(source);

    // Detect long functions (Requirement 5.1)
    diagnostics.push(...this.detectLongFunctions(functions));

    // Detect high cyclomatic complexity (Requirement 5.2)
    diagnostics.push(...this.detectHighComplexity(functions));

    // Detect too many parameters (Requirement 5.4)
    diagnostics.push(...this.detectTooManyParameters(functions));

    // Detect deep nesting (Requirement 5.5)
    diagnostics.push(...this.detectDeepNesting(functions, source));

    // Detect duplicate code (Requirement 5.3)
    diagnostics.push(...this.detectDuplicateCode(source));

    return diagnostics;
  }

  private extractFunctions(source: SourceText): FunctionInfo[] {
    const functions: FunctionInfo[] = [];
    let coveredUpTo = -1;

    for (const match of source.bare.matchAll(this.getFunctionPattern(source.languageId))) {
      const name = match.slice(1).find(group => group !== undefined)!;
      // Functions inside a function count towards the one that contains them.
      if (match.index < coveredUpTo || CONTROL_KEYWORDS.has(name)) {
        continue;
      }
      const open = match.index + match[0].length - 1;
      const body = source.isPython ? open : source.bodyStart(open);
      if (body === undefined) {
        continue;
      }

      const nameStart = match.index + match[0].lastIndexOf(name);
      const startLine = source.lineOf(nameStart);
      const endLine = source.isPython ? source.blockEndLine(nameStart) : source.lineOf(source.closing(body));
      const end = source.isPython ? source.lineStart(endLine) + source.lines[endLine].length : source.closing(body);
      coveredUpTo = end;

      const nesting = source.isPython
        ? this.pythonNesting(source, startLine, endLine)
        : this.braceNesting(source, body, end);
      functions.push({
        name,
        nameRange: source.range(nameStart, nameStart + name.length),
        startLine,
        lineCount: endLine - startLine + 1,
        paramCount: this.countParameters(source, open),
        complexity: this.calculateComplexity(source.bare.slice(body, end), source),
        ...nesting
      });
    }
    return functions;
  }

  /**
   * Detect long functions (>50 lines)
   * Requirement 5.1
   * 
   * @param functions - Array of function information
   * @returns Array of diagnostics
   */
  private detectLongFunctions(functions: FunctionInfo[]): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    
    for (const func of functions) {
      if (func.lineCount > this.FUNCTION_LENGTH_THRESHOLD) {
        const range = func.nameRange;
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            `Function '${func.name}' is ${func.lineCount} lines long (threshold: ${this.FUNCTION_LENGTH_THRESHOLD}). Consider breaking it into smaller functions.`,
            DiagnosticSeverity.Information,
            'long-function'
          )
        );
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect high cyclomatic complexity (>10)
   * Requirement 5.2
   * 
   * @param functions - Array of function information
   * @returns Array of diagnostics
   */
  private detectHighComplexity(functions: FunctionInfo[]): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    
    for (const func of functions) {
      if (func.complexity > this.COMPLEXITY_THRESHOLD) {
        const range = func.nameRange;
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            `Function '${func.name}' has cyclomatic complexity of ${func.complexity} (threshold: ${this.COMPLEXITY_THRESHOLD}). Consider simplifying the logic.`,
            DiagnosticSeverity.Warning,
            'high-complexity'
          )
        );
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect functions with too many parameters (>5)
   * Requirement 5.4
   * 
   * @param functions - Array of function information
   * @returns Array of diagnostics
   */
  private detectTooManyParameters(functions: FunctionInfo[]): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    
    for (const func of functions) {
      if (func.paramCount > this.PARAMETER_COUNT_THRESHOLD) {
        const range = func.nameRange;
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            `Function '${func.name}' has ${func.paramCount} parameters (threshold: ${this.PARAMETER_COUNT_THRESHOLD}). Consider using an options object.`,
            DiagnosticSeverity.Information,
            'too-many-params'
          )
        );
      }
    }
    
    return diagnostics;
  }

  private detectDeepNesting(functions: FunctionInfo[], source: SourceText): Diagnostic[] {
    return functions
      .filter(func => func.maxNesting > this.NESTING_DEPTH_THRESHOLD)
      .map(func => this.createDiagnostic(
        new Range(
          func.deepestLine,
          source.indentOf(func.deepestLine),
          func.deepestLine,
          source.lines[func.deepestLine].trimEnd().length
        ),
        `Code has nesting depth of ${func.maxNesting} (threshold: ${this.NESTING_DEPTH_THRESHOLD}). Consider extracting nested logic into separate functions.`,
        DiagnosticSeverity.Warning,
        'deep-nesting'
      ));
  }

  /**
   * Detect repeated runs of lines, ignoring indentation, comments and lines without any words.
   * Each repeated run is reported once, however long it is.
   */
  private detectDuplicateCode(source: SourceText): Diagnostic[] {
    const size = this.DUPLICATE_LINES_THRESHOLD + 1;
    const lines = source.lines
      .map((text, line) => ({ text: text.trim(), line }))
      .filter(({ text }) => /\w/.test(text));

    const windows = new Map<string, number[]>();
    for (let i = 0; i + size <= lines.length; i++) {
      const key = lines.slice(i, i + size).map(({ text }) => text).join('\n');
      const positions = windows.get(key);
      if (positions) {
        positions.push(i);
      } else {
        windows.set(key, [i]);
      }
    }

    const repeated = new Set<number>();
    for (const positions of windows.values()) {
      const last = positions[positions.length - 1];
      for (const position of positions) {
        // Overlapping windows are one run of equal lines, not a copied block.
        if (last - position >= size || position - positions[0] >= size) {
          repeated.add(position);
        }
      }
    }

    const diagnostics: Diagnostic[] = [];
    const starts = [...repeated].sort((a, b) => a - b);
    for (let i = 0; i < starts.length; i++) {
      const first = starts[i];
      while (i + 1 < starts.length && starts[i + 1] === starts[i] + 1) {
        i++;
      }
      const startLine = lines[first].line;
      const endLine = lines[starts[i] + size - 1].line;
      diagnostics.push(this.createDiagnostic(
        new Range(startLine, 0, endLine, source.lines[endLine].trimEnd().length),
        `Duplicate code block detected (${endLine - startLine + 1} lines). Consider extracting into a reusable function.`,
        DiagnosticSeverity.Information,
        'duplicate-code'
      ));
    }
    return diagnostics;
  }

  private calculateComplexity(body: string, source: SourceText): number {
    const decisions = source.isPython
      ? /\b(?:if|elif|for|while|except|and|or)\b/g
      // `?` counts for conditional expressions, not for `?.`, `??` or optional `name?: type`.
      : /\b(?:if|for|while|catch)\s*\(|\bcase\b|&&|\|\||(?<!\?)\?(?![?.:,)])/g;
    return 1 + (body.match(decisions) ?? []).length;
  }

  /** Depth of control blocks inside a function; the function body itself is level 0. */
  private braceNesting(source: SourceText, body: number, end: number): { maxNesting: number; deepestLine: number } {
    const { bare } = source;
    const isBlock: boolean[] = [];
    let depth = 0;
    let maxNesting = 0;
    let deepestLine = source.lineOf(body);
    for (let i = body + 1; i < end; i++) {
      if (bare[i] === '{') {
        // Object literals and template interpolations are not nesting.
        const block = /(?:\)|=>|\b(?:else|do|try|finally))\s*$/.test(bare.slice(Math.max(0, i - 40), i));
        isBlock.push(block);
        if (block && ++depth > maxNesting) {
          maxNesting = depth;
          deepestLine = source.lineOf(i);
        }
      } else if (bare[i] === '}' && isBlock.pop()) {
        depth--;
      }
    }
    return { maxNesting, deepestLine };
  }

  private pythonNesting(source: SourceText, startLine: number, endLine: number): { maxNesting: number; deepestLine: number } {
    const blocks: number[] = [];
    let maxNesting = 0;
    let deepestLine = startLine;
    for (let line = startLine + 1; line <= endLine; line++) {
      const text = source.bareLines[line];
      if (text.trim() === '') {
        continue;
      }
      const indent = source.indentOf(line);
      while (blocks.length > 0 && blocks[blocks.length - 1] >= indent) {
        blocks.pop();
      }
      if (/^\s*(?:async\s+)?(?:if|elif|else|for|while|try|except|finally|with|def|match|case)\b.*(?::|[([,\\])\s*$/.test(text)) {
        blocks.push(indent);
        if (blocks.length > maxNesting) {
          maxNesting = blocks.length;
          deepestLine = line;
        }
      }
    }
    return { maxNesting, deepestLine };
  }

  private countParameters(source: SourceText, open: number): number {
    const parameters = source.args(open).map(({ start, end }) => source.bare.slice(start, end).trim());
    return parameters.filter(parameter =>
      !(source.isPython && /^(?:self|cls|\*|\/)$/.test(parameter)) && !/^this\s*:/.test(parameter)).length;
  }

  /** Matches up to and including the `(` of a function's parameter list, capturing its name. */
  private getFunctionPattern(languageId: string): RegExp {
    if (languageId === 'python') {
      return /\bdef\s+(\w+)\s*\(/g;
    }
    if (languageId === 'java') {
      return /\b(?:public|private|protected|static|final|abstract|synchronized)\s+(?:[\w<>[\],.?]+\s+){0,6}(\w+)\s*\(/g;
    }
    return new RegExp([
      /\bfunction\s*\*?\s*([\w$]+)\s*(?:<[^>()]*>)?\s*\(/,
      /\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=;\n]+)?=\s*(?:async\s*)?(?:function\s*\*?\s*)?(?:<[^>()]*>)?\((?=[^;]*?(?:=>|\)\s*(?::[^{;]*)?\{))/,
      /^[ \t]*(?:(?:public|private|protected|static|async|override|readonly|get|set)\s+)*\*?([\w$#]+)\s*(?:<[^>()\n]*>)?\((?=[^;]*?\)\s*(?::[^;=]*)?\{)/
    ].map(pattern => pattern.source).join('|'), 'gm');
  }
}
