/**
 * Performance Analyzer
 * 
 * Detects performance anti-patterns and inefficiencies in code.
 * Identifies nested loops, blocking operations, memory leaks, and inefficient patterns.
 * 
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5
 */

import { Diagnostic, DiagnosticSeverity, Range } from '../types/diagnostics';
import { BaseAnalyzer } from './Analyzer';
import { SourceText } from './SourceText';
import { AnalysisContext } from '../types';

/**
 * Performance issue type
 */
/**
 * Performance issue details
 */
// interface PerformanceIssue {
//   type: PerformanceIssueType;
//   line: number;
//   startChar: number;
//   endChar: number;
//   message: string;
//   severity: DiagnosticSeverity;
//   complexity?: string;
//   suggestion?: string;
// }

interface Loop {
  start: number;
  end: number;
  line: number;
}

interface LeakRule {
  pattern: RegExp;
  /** Releasing call that, found anywhere in the file, silences the rule. */
  cleanupPattern: RegExp;
  /** Shows, within the same statement, that the resource is released. */
  releasedBy?: RegExp;
  message: string;
  suggestion: string;
}

/**
 * Performance Analyzer implementation
 * 
 * Detects performance anti-patterns including:
 * - Nested loops with O(n³) or worse complexity
 * - Blocking operations in async contexts
 * - Memory leak patterns (unclosed resources, event listeners)
 * - Inefficient string concatenation in loops
 * - Unnecessary re-renders or re-computations
 */
export class PerformanceAnalyzer extends BaseAnalyzer {
  readonly name = 'performance';
  readonly supportedLanguages = ['javascript', 'typescript', 'python', 'java'];

  /**
   * Analyze code for performance issues
   * 
   * @param context - Analysis context
   * @returns Array of diagnostics for detected performance issues
   */
  async analyze(context: AnalysisContext): Promise<Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    const diagnostics: Diagnostic[] = [];
    const source = new SourceText(context.content, context.languageId);

    // Detect nested loops (Requirement 4.1)
    diagnostics.push(...this.detectNestedLoops(source));

    // Detect blocking operations in async contexts (Requirement 4.2)
    diagnostics.push(...this.detectBlockingOperations(source));

    // Detect memory leak patterns (Requirement 4.3)
    diagnostics.push(...this.detectMemoryLeaks(source));

    // Detect inefficient string concatenation (Requirement 4.4)
    diagnostics.push(...this.detectInefficientStringOps(source));

    // Detect unnecessary re-computations (Requirement 4.5)
    diagnostics.push(...this.detectUnnecessaryRecomputations(source));

    return diagnostics;
  }

  /**
   * Report loops nested three or more deep, once per nest, at the innermost loop.
   */
  private detectNestedLoops(source: SourceText): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const loops = this.findLoops(source);

    loops.forEach((loop, index) => {
      const depth = loops.filter((outer, i) => i <= index && this.encloses(outer, loop)).length + 1;
      const hasInner = loops.some((inner, i) => i > index && this.encloses(loop, inner));
      if (depth >= 3 && !hasInner) {
        const line = source.lines[loop.line];
        diagnostics.push(this.createDiagnostic(
          new Range(loop.line, line.length - line.trimStart().length, loop.line, line.trimEnd().length),
          `Nested loop with O(n^${depth}) complexity detected. Consider optimizing with hash maps, memoization, or algorithmic improvements.`,
          DiagnosticSeverity.Warning,
          'nested-loops'
        ));
      }
    });
    return diagnostics;
  }

  private encloses(outer: Loop, inner: Loop): boolean {
    return outer.start < inner.start && inner.start < outer.end;
  }

  private findLoops(source: SourceText): Loop[] {
    const { bare } = source;
    const loops: Loop[] = [];
    if (source.isPython) {
      for (const match of bare.matchAll(/^[ \t]*(?:async[ \t]+)?(?:for\b[^\n]*\bin\b|while\b)/gm)) {
        const start = match.index + match[0].length - match[0].trimStart().length;
        const endLine = source.blockEndLine(start);
        loops.push({ start, line: source.lineOf(start), end: source.lineStart(endLine) + source.lines[endLine].length });
      }
      return loops;
    }

    const isJs = source.languageId !== 'java';
    const pattern = isJs
      ? /\bfor\s*(?:await\s*)?\(|\bwhile\s*\(|\bdo\s*\{|\.(?:forEach|map|filter|reduce|some|every|find|flatMap)\s*\(/g
      : /\bfor\s*\(|\bwhile\s*\(|\bdo\s*\{/g;
    for (const match of bare.matchAll(pattern)) {
      const start = match.index;
      const open = start + match[0].length - 1;
      let end: number;
      if (match[0].startsWith('.')) {
        // Only callbacks with a body of their own can hold another loop.
        end = source.closing(open);
      } else if (match[0].endsWith('{')) {
        end = source.closing(open);
      } else {
        const body = source.skipSpace(source.closing(open) + 1);
        if (match[0].startsWith('while') && (bare[body] === ';' || /\}\s*$/.test(bare.slice(Math.max(0, start - 50), start)) && !/^[{\w]/.test(bare.slice(body, body + 1)))) {
          continue; // The end of a do ... while.
        }
        end = bare[body] === '{' ? source.closing(body) : source.expressionEnd(body);
      }
      loops.push({ start, line: source.lineOf(start), end });
    }
    return loops;
  }

  /**
   * Report synchronous I/O inside async functions.
   */
  private detectBlockingOperations(source: SourceText): Diagnostic[] {
    const starts = source.isPython
      ? /\basync\s+def\b/g
      : /\basync\s+(?:function\b|\([^()]*\)\s*(?::[^=]*)?=>|\w+\s*=>|[\w$]+\s*\()/g;
    if (source.languageId === 'java') {
      return [];
    }

    const spans = [...source.bare.matchAll(starts)].map(match => {
      const endLine = source.blockEndLine(match.index);
      return { start: match.index, end: source.lineStart(endLine) + source.lines[endLine].length };
    });
    const diagnostics: Diagnostic[] = [];
    for (const { pattern, suggestion } of this.getBlockingPatterns(source.languageId)) {
      for (const match of source.bare.matchAll(pattern)) {
        if (spans.some(span => match.index > span.start && match.index < span.end)) {
          diagnostics.push(this.createDiagnostic(
            source.range(match.index, match.index + match[0].length),
            `Blocking operation '${match[0]}' in async context. ${suggestion}`,
            DiagnosticSeverity.Warning,
            'blocking-operation'
          ));
        }
      }
    }
    return diagnostics;
  }

  /**
   * Report listeners, timers and files that are never released in the same file.
   */
  private detectMemoryLeaks(source: SourceText): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    for (const rule of this.getMemoryLeakPatterns(source.languageId)) {
      if (rule.cleanupPattern.test(source.bare)) {
        continue;
      }
      for (const match of source.bare.matchAll(rule.pattern)) {
        const line = source.lineOf(match.index);
        const statement = source.bare.slice(source.lineStart(line), source.expressionEnd(match.index));
        if (!rule.releasedBy?.test(statement) && !this.inTryHeader(source, match.index)) {
          diagnostics.push(this.createDiagnostic(
            source.range(match.index, match.index + match[0].length),
            `Potential memory leak: ${rule.message}. ${rule.suggestion}`,
            DiagnosticSeverity.Warning,
            'memory-leak'
          ));
        }
      }
    }
    return diagnostics;
  }

  /** Whether `offset` is inside the parentheses of a Java try-with-resources. */
  private inTryHeader(source: SourceText, offset: number): boolean {
    return source.languageId === 'java' &&
      [...source.bare.matchAll(/\btry\s*\(/g)].some(match =>
        match.index < offset && source.closing(match.index + match[0].length - 1) > offset);
  }

  /**
   * Report strings that grow by concatenation inside a loop.
   */
  private detectInefficientStringOps(source: SourceText): Diagnostic[] {
    const { bare } = source;
    const loops = this.findLoops(source);
    if (loops.length === 0) {
      return [];
    }

    const declared = source.languageId === 'java'
      ? /\bString\s+(\w+)\b/g
      : /(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?::\s*(?:string|str)\s*)?=\s*[fru]?["'`]/g;
    const stringNames = new Set([...bare.matchAll(declared)].map(match => match[1]));
    const suggestion = source.isPython
      ? 'Collect the parts in a list and use "".join()'
      : source.languageId === 'java'
        ? 'Use StringBuilder instead of string concatenation'
        : 'Collect the parts in an array and use join()';

    const diagnostics: Diagnostic[] = [];
    for (const match of bare.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?:\+=|=\s*\1\s*\+)(?!\+)\s*(["'`])?/g)) {
      const inLoop = loops.some(loop => match.index > loop.start && match.index < loop.end);
      if (inLoop && (match[2] || stringNames.has(match[1]))) {
        diagnostics.push(this.createDiagnostic(
          source.range(match.index, match.index + match[0].length),
          `Inefficient string concatenation in loop. ${suggestion}`,
          DiagnosticSeverity.Information,
          'inefficient-string'
        ));
      }
    }
    return diagnostics;
  }

  /**
   * Report values rebuilt on every render of a React function component.
   */
  private detectUnnecessaryRecomputations(source: SourceText): Diagnostic[] {
    if (source.languageId !== 'javascript' && source.languageId !== 'typescript') {
      return [];
    }

    const rules = [
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*(?:props|state)\.\w+\.(?:map|filter|reduce|sort)\(/g,
        message: 'Array transformation in render may cause unnecessary re-computations',
        suggestion: 'Consider using useMemo() to memoize the result'
      },
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*\{[^}]*\}/g,
        message: 'Object literal in render creates new reference on every render',
        suggestion: 'Consider moving object outside component or using useMemo()'
      },
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*\[[^\]]*\]/g,
        message: 'Array literal in render creates new reference on every render',
        suggestion: 'Consider moving array outside component or using useMemo()'
      },
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g,
        message: 'Function created in render may cause child re-renders',
        suggestion: 'Consider using useCallback() to memoize the function'
      }
    ];

    const diagnostics: Diagnostic[] = [];
    // Component names start with a capital letter; that is how JSX tells them from HTML tags.
    const components = /\bfunction\s+[A-Z]\w*\s*\(|\bconst\s+[A-Z]\w*\s*(?::[^=]+)?=\s*(?=\(|\w+\s*=>)|\brender\s*\(\s*\)\s*(?=\{)/g;
    for (const component of source.bare.matchAll(components)) {
      const body = source.bodyStart(component.index);
      if (body === undefined) {
        continue;
      }
      const end = source.closing(body);
      if (!/\breturn\s*\(?\s*</.test(source.bare.slice(body, end))) {
        continue;
      }
      for (const { pattern, message, suggestion } of rules) {
        for (const match of source.bare.slice(body, end).matchAll(pattern)) {
          const start = body + match.index;
          // Only statements of the component itself run on every render, not those in nested callbacks.
          if (this.depthBetween(source.bare, body, start) === 1) {
            diagnostics.push(this.createDiagnostic(
              source.range(start, start + match[0].length),
              `${message}. ${suggestion}`,
              DiagnosticSeverity.Information,
              'unnecessary-recomputation'
            ));
          }
        }
      }
    }
    return diagnostics;
  }

  private depthBetween(text: string, from: number, to: number): number {
    let depth = 0;
    for (let i = from; i < to; i++) {
      if (text[i] === '{') {
        depth++;
      } else if (text[i] === '}') {
        depth--;
      }
    }
    return depth;
  }

  private getBlockingPatterns(languageId: string): Array<{ pattern: RegExp; suggestion: string }> {
    if (languageId === 'python') {
      return [
        { pattern: /\btime\.sleep\(/g, suggestion: 'Use asyncio.sleep() in async functions' },
        {
          pattern: /\brequests\.(?:get|post|put|patch|delete|head|request)\(/g,
          suggestion: 'Use aiohttp or httpx for async HTTP requests'
        }
      ];
    }
    return [
      {
        pattern: /(?<![\w$.])(?:fs\.)?(?:read|write|append|copy)FileSync\(/g,
        suggestion: 'Use the fs.promises version instead'
      },
      { pattern: /(?<![\w$.])(?:fs\.)?existsSync\(/g, suggestion: 'Use fs.promises.access() instead' },
      {
        pattern: /(?<![\w$.])(?:(?:child_process|cp)\.)?(?:execSync|execFileSync|spawnSync)\(/g,
        suggestion: 'Use the asynchronous child_process version instead'
      }
    ];
  }

  private getMemoryLeakPatterns(languageId: string): LeakRule[] {
    if (languageId === 'python') {
      return [{
        pattern: /(?<![\w.])open\(/g,
        cleanupPattern: /\.close\(/,
        // A file that is returned is the caller's to close.
        releasedBy: /\b(?:with|return)\b/,
        message: 'File opened without close',
        suggestion: 'Use "with open(...)" context manager for automatic cleanup'
      }];
    }
    if (languageId === 'java') {
      return [{
        pattern: /\bnew\s+(?:FileInputStream|FileOutputStream|FileReader|FileWriter)\(/g,
        cleanupPattern: /\.close\(/,
        message: 'Resource opened without close',
        suggestion: 'Use try-with-resources for automatic cleanup'
      }];
    }
    return [
      {
        pattern: /\.addEventListener\(/g,
        cleanupPattern: /\.removeEventListener\(|\.abort\(/,
        releasedBy: /\bonce\s*:\s*true|\bsignal\b/,
        message: 'Event listener without cleanup',
        suggestion: 'Add removeEventListener in cleanup/unmount'
      },
      {
        pattern: /(?<![\w$])setInterval\(/g,
        cleanupPattern: /\bclearInterval\(/,
        message: 'setInterval without clearInterval',
        suggestion: 'Store interval ID and call clearInterval in cleanup'
      },
      {
        // Read streams and one-shot timers release themselves, so only write streams are checked.
        pattern: /\bcreateWriteStream\(/g,
        cleanupPattern: /\.(?:end|close|destroy)\(|\bpipeline\(/,
        releasedBy: /\.pipe\(/,
        message: 'Write stream that is never ended',
        suggestion: 'Call .end() or use stream.pipeline() for automatic cleanup'
      }
    ];
  }
}
