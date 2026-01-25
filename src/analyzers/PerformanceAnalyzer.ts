/**
 * Performance Analyzer
 * 
 * Detects performance anti-patterns and inefficiencies in code.
 * Identifies nested loops, blocking operations, memory leaks, and inefficient patterns.
 * 
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5
 */

import * as vscode from 'vscode';
import { BaseAnalyzer } from './Analyzer';
import { AnalysisContext } from '../types';

/**
 * Performance issue type
 */
// type PerformanceIssueType = 
//   | 'nested-loops' 
//   | 'blocking-operation' 
//   | 'memory-leak' 
//   | 'inefficient-string' 
//   | 'unnecessary-recomputation';

/**
 * Performance issue details
 */
// interface PerformanceIssue {
//   type: PerformanceIssueType;
//   line: number;
//   startChar: number;
//   endChar: number;
//   message: string;
//   severity: vscode.DiagnosticSeverity;
//   complexity?: string;
//   suggestion?: string;
// }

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
  async analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    const diagnostics: vscode.Diagnostic[] = [];
    const lines = context.content.split('\n');

    // Detect nested loops (Requirement 4.1)
    diagnostics.push(...this.detectNestedLoops(lines, context.languageId));

    // Detect blocking operations in async contexts (Requirement 4.2)
    diagnostics.push(...this.detectBlockingOperations(lines, context.languageId));

    // Detect memory leak patterns (Requirement 4.3)
    diagnostics.push(...this.detectMemoryLeaks(lines, context.languageId));

    // Detect inefficient string concatenation (Requirement 4.4)
    diagnostics.push(...this.detectInefficientStringOps(lines, context.languageId));

    // Detect unnecessary re-computations (Requirement 4.5)
    diagnostics.push(...this.detectUnnecessaryRecomputations(lines, context.languageId));

    return diagnostics;
  }

  /**
   * Detect nested loops with O(n³) or worse complexity
   * Requirement 4.1
   * 
   * @param lines - Lines of code
   * @param languageId - Programming language
   * @returns Array of diagnostics
   */
  private detectNestedLoops(lines: string[], languageId: string): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    const loopPatterns = this.getLoopPatterns(languageId);
    
    // Track nesting depth
    const nestingStack: Array<{ line: number; type: string; indent: number }> = [];
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      
      // Skip comments and empty lines
      if (this.isCommentOrEmpty(trimmedLine, languageId)) {
        continue;
      }
      
      // Calculate indentation
      const indent = line.length - line.trimStart().length;
      
      // Pop loops that have ended (based on indentation)
      while (nestingStack.length > 0 && nestingStack[nestingStack.length - 1].indent >= indent) {
        nestingStack.pop();
      }
      
      // Check if this line starts a loop
      for (const pattern of loopPatterns) {
        if (pattern.test(trimmedLine)) {
          const currentDepth = nestingStack.length + 1;
          
          // Report if nesting depth is 3 or more (O(n³) or worse)
          if (currentDepth >= 3) {
            const complexity = `O(n^${currentDepth})`;
            const range = new vscode.Range(i, 0, i, line.length);
            
            diagnostics.push(
              this.createDiagnostic(
                range,
                `Nested loop with ${complexity} complexity detected. Consider optimizing with hash maps, memoization, or algorithmic improvements.`,
                vscode.DiagnosticSeverity.Warning,
                'nested-loops'
              )
            );
          }
          
          // Add to nesting stack
          nestingStack.push({ line: i, type: 'loop', indent });
          break;
        }
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect blocking operations in async contexts
   * Requirement 4.2
   * 
   * @param lines - Lines of code
   * @param languageId - Programming language
   * @returns Array of diagnostics
   */
  private detectBlockingOperations(lines: string[], languageId: string): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    const blockingPatterns = this.getBlockingPatterns(languageId);
    
    // Track if we're in an async function
    let inAsyncFunction = false;
    let asyncFunctionStart = -1;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      
      // Skip comments
      if (this.isCommentOrEmpty(trimmedLine, languageId)) {
        continue;
      }
      
      // Check for async function start
      if (this.isAsyncFunctionStart(trimmedLine, languageId)) {
        inAsyncFunction = true;
        asyncFunctionStart = i;
      }
      
      // Check for function end (simplified - looks for closing brace at same indent level)
      if (inAsyncFunction && trimmedLine === '}' && asyncFunctionStart >= 0) {
        const asyncIndent = lines[asyncFunctionStart].length - lines[asyncFunctionStart].trimStart().length;
        const currentIndent = line.length - line.trimStart().length;
        
        if (currentIndent === asyncIndent) {
          inAsyncFunction = false;
          asyncFunctionStart = -1;
        }
      }
      
      // Check for blocking operations in async context
      if (inAsyncFunction) {
        for (const pattern of blockingPatterns) {
          const match = pattern.pattern.exec(trimmedLine);
          if (match) {
            const startChar = line.indexOf(match[0]);
            const range = new vscode.Range(i, startChar, i, startChar + match[0].length);
            
            diagnostics.push(
              this.createDiagnostic(
                range,
                `Blocking operation '${match[0]}' in async context. ${pattern.suggestion}`,
                vscode.DiagnosticSeverity.Warning,
                'blocking-operation'
              )
            );
          }
        }
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect memory leak patterns
   * Requirement 4.3
   * 
   * @param lines - Lines of code
   * @param languageId - Programming language
   * @returns Array of diagnostics
   */
  private detectMemoryLeaks(lines: string[], languageId: string): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    const leakPatterns = this.getMemoryLeakPatterns(languageId);
    
    // Track event listeners and timers
    const eventListeners = new Map<number, string>();
    const timers = new Map<number, string>();
    const fileHandles = new Map<number, string>();
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      
      // Skip comments
      if (this.isCommentOrEmpty(trimmedLine, languageId)) {
        continue;
      }
      
      // Check for memory leak patterns
      for (const pattern of leakPatterns) {
        const match = pattern.pattern.exec(trimmedLine);
        if (match) {
          const startChar = line.indexOf(match[0]);
          const range = new vscode.Range(i, startChar, i, startChar + match[0].length);
          
          // Track for cleanup detection
          if (pattern.type === 'event-listener') {
            eventListeners.set(i, match[0]);
          } else if (pattern.type === 'timer') {
            timers.set(i, match[0]);
          } else if (pattern.type === 'file-handle') {
            fileHandles.set(i, match[0]);
          }
          
          // Check if cleanup exists nearby (within 50 lines)
          const hasCleanup = this.hasCleanupCode(
            lines,
            i,
            pattern.cleanupPattern,
            50
          );
          
          if (!hasCleanup) {
            diagnostics.push(
              this.createDiagnostic(
                range,
                `Potential memory leak: ${pattern.message}. ${pattern.suggestion}`,
                vscode.DiagnosticSeverity.Error,
                'memory-leak'
              )
            );
          }
        }
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect inefficient string concatenation in loops
   * Requirement 4.4
   * 
   * @param lines - Lines of code
   * @param languageId - Programming language
   * @returns Array of diagnostics
   */
  private detectInefficientStringOps(lines: string[], languageId: string): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    const loopPatterns = this.getLoopPatterns(languageId);
    const stringConcatPatterns = this.getStringConcatPatterns(languageId);
    
    // Track if we're in a loop
    let inLoop = false;
    let loopStart = -1;
    let loopIndent = 0;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      
      // Skip comments
      if (this.isCommentOrEmpty(trimmedLine, languageId)) {
        continue;
      }
      
      const indent = line.length - line.trimStart().length;
      
      // Check for loop start
      for (const pattern of loopPatterns) {
        if (pattern.test(trimmedLine)) {
          inLoop = true;
          loopStart = i;
          loopIndent = indent;
          break;
        }
      }
      
      // Check for loop end
      if (inLoop && indent <= loopIndent && i > loopStart && trimmedLine === '}') {
        inLoop = false;
        loopStart = -1;
      }
      
      // Check for string concatenation in loop
      if (inLoop) {
        for (const pattern of stringConcatPatterns) {
          const match = pattern.exec(trimmedLine);
          if (match) {
            const startChar = line.indexOf(match[0]);
            const range = new vscode.Range(i, startChar, i, startChar + match[0].length);
            
            const suggestion = languageId === 'javascript' || languageId === 'typescript'
              ? 'Use array.push() and join(), or template literals'
              : languageId === 'python'
              ? 'Use list.append() and join(), or f-strings'
              : languageId === 'java'
              ? 'Use StringBuilder instead of string concatenation'
              : 'Use efficient string building methods';
            
            diagnostics.push(
              this.createDiagnostic(
                range,
                `Inefficient string concatenation in loop. ${suggestion}`,
                vscode.DiagnosticSeverity.Information,
                'inefficient-string'
              )
            );
          }
        }
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect unnecessary re-renders or re-computations
   * Requirement 4.5
   * 
   * @param lines - Lines of code
   * @param languageId - Programming language
   * @returns Array of diagnostics
   */
  private detectUnnecessaryRecomputations(lines: string[], languageId: string): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    
    if (languageId !== 'javascript' && languageId !== 'typescript') {
      return diagnostics;
    }
    
    // Detect React component re-render issues
    const recomputationPatterns = [
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*(?:props|state)\.\w+\.map\(/,
        message: 'Array transformation in render may cause unnecessary re-computations',
        suggestion: 'Consider using useMemo() to memoize the result'
      },
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*\{[^}]*\}/,
        message: 'Object literal in render creates new reference on every render',
        suggestion: 'Consider moving object outside component or using useMemo()'
      },
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*\[[^\]]*\]/,
        message: 'Array literal in render creates new reference on every render',
        suggestion: 'Consider moving array outside component or using useMemo()'
      },
      {
        pattern: /(?:const|let|var)\s+\w+\s*=\s*\([^)]*\)\s*=>/,
        message: 'Function created in render may cause child re-renders',
        suggestion: 'Consider using useCallback() to memoize the function'
      }
    ];
    
    // Track if we're in a React component render
    let inRenderFunction = false;
    let renderStart = -1;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      
      // Skip comments
      if (this.isCommentOrEmpty(trimmedLine, languageId)) {
        continue;
      }
      
      // Detect React component or render function
      if (
        /function\s+\w+\s*\([^)]*\)\s*\{/.test(trimmedLine) ||
        /const\s+\w+\s*[:=]\s*\([^)]*\)\s*=>/.test(trimmedLine) ||
        /render\s*\(\s*\)\s*\{/.test(trimmedLine)
      ) {
        // Check if it returns JSX (simplified check)
        const nextFewLines = lines.slice(i, Math.min(i + 10, lines.length)).join('\n');
        if (/return\s*\(?\s*</.test(nextFewLines)) {
          inRenderFunction = true;
          renderStart = i;
        }
      }
      
      // Check for function end
      if (inRenderFunction && trimmedLine === '}' && renderStart >= 0) {
        const renderIndent = lines[renderStart].length - lines[renderStart].trimStart().length;
        const currentIndent = line.length - line.trimStart().length;
        
        if (currentIndent === renderIndent) {
          inRenderFunction = false;
          renderStart = -1;
        }
      }
      
      // Check for re-computation patterns in render
      if (inRenderFunction) {
        for (const pattern of recomputationPatterns) {
          const match = pattern.pattern.exec(trimmedLine);
          if (match) {
            const startChar = line.indexOf(match[0]);
            const range = new vscode.Range(i, startChar, i, startChar + match[0].length);
            
            diagnostics.push(
              this.createDiagnostic(
                range,
                `${pattern.message}. ${pattern.suggestion}`,
                vscode.DiagnosticSeverity.Information,
                'unnecessary-recomputation'
              )
            );
          }
        }
      }
    }
    
    return diagnostics;
  }

  /**
   * Get loop patterns for a language
   */
  private getLoopPatterns(languageId: string): RegExp[] {
    const patterns: RegExp[] = [];
    
    if (languageId === 'javascript' || languageId === 'typescript') {
      patterns.push(
        /\bfor\s*\(/,
        /\bwhile\s*\(/,
        /\bdo\s*\{/,
        /\.forEach\s*\(/,
        /\.map\s*\(/,
        /\.filter\s*\(/
      );
    } else if (languageId === 'python') {
      patterns.push(
        /\bfor\s+\w+\s+in\s+/,
        /\bwhile\s+/
      );
    } else if (languageId === 'java') {
      patterns.push(
        /\bfor\s*\(/,
        /\bwhile\s*\(/,
        /\bdo\s*\{/
      );
    }
    
    return patterns;
  }

  /**
   * Get blocking operation patterns for a language
   */
  private getBlockingPatterns(languageId: string): Array<{ pattern: RegExp; suggestion: string }> {
    const patterns: Array<{ pattern: RegExp; suggestion: string }> = [];
    
    if (languageId === 'javascript' || languageId === 'typescript') {
      patterns.push(
        {
          pattern: /fs\.readFileSync\(/,
          suggestion: 'Use fs.readFile() or fs.promises.readFile() instead'
        },
        {
          pattern: /fs\.writeFileSync\(/,
          suggestion: 'Use fs.writeFile() or fs.promises.writeFile() instead'
        },
        {
          pattern: /fs\.existsSync\(/,
          suggestion: 'Use fs.promises.access() instead'
        },
        {
          pattern: /child_process\.execSync\(/,
          suggestion: 'Use child_process.exec() with promises instead'
        },
        {
          pattern: /child_process\.spawnSync\(/,
          suggestion: 'Use child_process.spawn() instead'
        }
      );
    } else if (languageId === 'python') {
      patterns.push(
        {
          pattern: /time\.sleep\(/,
          suggestion: 'Use asyncio.sleep() in async functions'
        },
        {
          pattern: /requests\.get\(/,
          suggestion: 'Use aiohttp or httpx for async HTTP requests'
        },
        {
          pattern: /requests\.post\(/,
          suggestion: 'Use aiohttp or httpx for async HTTP requests'
        }
      );
    }
    
    return patterns;
  }

  /**
   * Get memory leak patterns for a language
   */
  private getMemoryLeakPatterns(languageId: string): Array<{
    type: string;
    pattern: RegExp;
    cleanupPattern?: RegExp;
    message: string;
    suggestion: string;
  }> {
    const patterns: Array<{
      type: string;
      pattern: RegExp;
      cleanupPattern?: RegExp;
      message: string;
      suggestion: string;
    }> = [];
    
    if (languageId === 'javascript' || languageId === 'typescript') {
      patterns.push(
        {
          type: 'event-listener',
          pattern: /\.addEventListener\(/,
          cleanupPattern: /\.removeEventListener\(/,
          message: 'Event listener without cleanup',
          suggestion: 'Add removeEventListener in cleanup/unmount'
        },
        {
          type: 'timer',
          pattern: /setInterval\(/,
          cleanupPattern: /clearInterval\(/,
          message: 'setInterval without clearInterval',
          suggestion: 'Store interval ID and call clearInterval in cleanup'
        },
        {
          type: 'timer',
          pattern: /setTimeout\(/,
          cleanupPattern: /clearTimeout\(/,
          message: 'setTimeout without clearTimeout',
          suggestion: 'Store timeout ID and call clearTimeout in cleanup if needed'
        },
        {
          type: 'file-handle',
          pattern: /fs\.(?:createReadStream|createWriteStream)\(/,
          cleanupPattern: /\.close\(/,
          message: 'File stream without close',
          suggestion: 'Call .close() or use stream.pipeline() for automatic cleanup'
        }
      );
    } else if (languageId === 'python') {
      patterns.push(
        {
          type: 'file-handle',
          pattern: /open\(/,
          cleanupPattern: /\.close\(/,
          message: 'File opened without close',
          suggestion: 'Use "with open(...)" context manager for automatic cleanup'
        }
      );
    } else if (languageId === 'java') {
      patterns.push(
        {
          type: 'file-handle',
          pattern: /new\s+(?:FileInputStream|FileOutputStream|BufferedReader|BufferedWriter)\(/,
          cleanupPattern: /\.close\(/,
          message: 'Resource opened without close',
          suggestion: 'Use try-with-resources for automatic cleanup'
        }
      );
    }
    
    return patterns;
  }

  /**
   * Get string concatenation patterns for a language
   */
  private getStringConcatPatterns(languageId: string): RegExp[] {
    const patterns: RegExp[] = [];
    
    if (languageId === 'javascript' || languageId === 'typescript') {
      patterns.push(
        /\w+\s*\+=\s*['"`]/,
        /\w+\s*=\s*\w+\s*\+\s*['"`]/
      );
    } else if (languageId === 'python') {
      patterns.push(
        /\w+\s*\+=\s*['"`]/,
        /\w+\s*=\s*\w+\s*\+\s*['"`]/
      );
    } else if (languageId === 'java') {
      patterns.push(
        /\w+\s*\+=\s*"/,
        /\w+\s*=\s*\w+\s*\+\s*"/
      );
    }
    
    return patterns;
  }

  /**
   * Check if a line is a comment or empty
   */
  private isCommentOrEmpty(line: string, languageId: string): boolean {
    if (line.length === 0) {
      return true;
    }
    
    if (languageId === 'javascript' || languageId === 'typescript' || languageId === 'java') {
      return line.startsWith('//') || line.startsWith('/*') || line.startsWith('*');
    } else if (languageId === 'python') {
      return line.startsWith('#');
    }
    
    return false;
  }

  /**
   * Check if a line starts an async function
   */
  private isAsyncFunctionStart(line: string, languageId: string): boolean {
    if (languageId === 'javascript' || languageId === 'typescript') {
      return /\basync\s+(?:function|\w+\s*\(|\([^)]*\)\s*=>)/.test(line);
    } else if (languageId === 'python') {
      return /\basync\s+def\s+/.test(line);
    }
    
    return false;
  }

  /**
   * Check if cleanup code exists nearby
   */
  private hasCleanupCode(
    lines: string[],
    startLine: number,
    cleanupPattern: RegExp | undefined,
    searchRange: number
  ): boolean {
    if (!cleanupPattern) {
      return false;
    }
    
    const endLine = Math.min(startLine + searchRange, lines.length);
    
    for (let i = startLine; i < endLine; i++) {
      if (cleanupPattern.test(lines[i])) {
        return true;
      }
    }
    
    return false;
  }
}
