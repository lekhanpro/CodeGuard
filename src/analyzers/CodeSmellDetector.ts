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

import * as vscode from 'vscode';
import { BaseAnalyzer } from './Analyzer';
import { AnalysisContext } from '../types';

/**
 * Code smell type
 */
// type CodeSmellType = 
//   | 'long-function' 
//   | 'high-complexity' 
//   | 'duplicate-code' 
//   | 'too-many-params' 
//   | 'deep-nesting';

/**
 * Function information for analysis
 */
interface FunctionInfo {
  name: string;
  startLine: number;
  endLine: number;
  lineCount: number;
  paramCount: number;
  complexity: number;
  maxNesting: number;
}

/**
 * Code block for duplicate detection
 */
interface CodeBlock {
  lines: string[];
  startLine: number;
  hash: number;
}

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
  async analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    const diagnostics: vscode.Diagnostic[] = [];
    const lines = context.content.split('\n');

    // Extract function information
    const functions = this.extractFunctions(lines, context.languageId);

    // Detect long functions (Requirement 5.1)
    diagnostics.push(...this.detectLongFunctions(functions));

    // Detect high cyclomatic complexity (Requirement 5.2)
    diagnostics.push(...this.detectHighComplexity(functions));

    // Detect too many parameters (Requirement 5.4)
    diagnostics.push(...this.detectTooManyParameters(functions));

    // Detect deep nesting (Requirement 5.5)
    diagnostics.push(...this.detectDeepNesting(functions, lines));

    // Detect duplicate code (Requirement 5.3)
    diagnostics.push(...this.detectDuplicateCode(lines));

    return diagnostics;
  }

  /**
   * Extract function information from code
   * 
   * @param lines - Lines of code
   * @param languageId - Programming language
   * @returns Array of function information
   */
  private extractFunctions(lines: string[], languageId: string): FunctionInfo[] {
    const functions: FunctionInfo[] = [];
    const functionPatterns = this.getFunctionPatterns(languageId);
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      
      // Skip comments and empty lines
      if (this.isCommentOrEmpty(trimmedLine, languageId)) {
        continue;
      }
      
      // Check if this line starts a function
      for (const pattern of functionPatterns) {
        const match = pattern.exec(trimmedLine);
        if (match) {
          const functionName = this.extractFunctionName(match, languageId);
          const paramCount = this.countParameters(match, languageId);
          const startLine = i;
          
          // Find function end and calculate metrics
          const endLine = this.findFunctionEnd(lines, i, languageId);
          const lineCount = endLine - startLine + 1;
          const complexity = this.calculateComplexity(lines, startLine, endLine, languageId);
          const maxNesting = this.calculateMaxNesting(lines, startLine, endLine, languageId);
          
          functions.push({
            name: functionName,
            startLine,
            endLine,
            lineCount,
            paramCount,
            complexity,
            maxNesting
          });
          
          // Skip to end of function to avoid nested function detection
          i = endLine;
          break;
        }
      }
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
  private detectLongFunctions(functions: FunctionInfo[]): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    
    for (const func of functions) {
      if (func.lineCount > this.FUNCTION_LENGTH_THRESHOLD) {
        const range = new vscode.Range(func.startLine, 0, func.startLine, 100);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            `Function '${func.name}' is ${func.lineCount} lines long (threshold: ${this.FUNCTION_LENGTH_THRESHOLD}). Consider breaking it into smaller functions.`,
            vscode.DiagnosticSeverity.Information,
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
  private detectHighComplexity(functions: FunctionInfo[]): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    
    for (const func of functions) {
      if (func.complexity > this.COMPLEXITY_THRESHOLD) {
        const range = new vscode.Range(func.startLine, 0, func.startLine, 100);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            `Function '${func.name}' has cyclomatic complexity of ${func.complexity} (threshold: ${this.COMPLEXITY_THRESHOLD}). Consider simplifying the logic.`,
            vscode.DiagnosticSeverity.Warning,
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
  private detectTooManyParameters(functions: FunctionInfo[]): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    
    for (const func of functions) {
      if (func.paramCount > this.PARAMETER_COUNT_THRESHOLD) {
        const range = new vscode.Range(func.startLine, 0, func.startLine, 100);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            `Function '${func.name}' has ${func.paramCount} parameters (threshold: ${this.PARAMETER_COUNT_THRESHOLD}). Consider using an options object.`,
            vscode.DiagnosticSeverity.Information,
            'too-many-params'
          )
        );
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect deep nesting (>4 levels)
   * Requirement 5.5
   * 
   * @param functions - Array of function information
   * @param lines - Lines of code
   * @returns Array of diagnostics
   */
  private detectDeepNesting(functions: FunctionInfo[], lines: string[]): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    
    for (const func of functions) {
      if (func.maxNesting > this.NESTING_DEPTH_THRESHOLD) {
        // Find the line with maximum nesting
        const deepestLine = this.findDeepestNestingLine(
          lines,
          func.startLine,
          func.endLine,
          func.maxNesting
        );
        
        const range = new vscode.Range(deepestLine, 0, deepestLine, lines[deepestLine].length);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            `Code has nesting depth of ${func.maxNesting} (threshold: ${this.NESTING_DEPTH_THRESHOLD}). Consider extracting nested logic into separate functions.`,
            vscode.DiagnosticSeverity.Warning,
            'deep-nesting'
          )
        );
      }
    }
    
    return diagnostics;
  }

  /**
   * Detect duplicate code blocks (>6 lines) using Rabin-Karp rolling hash
   * Requirement 5.3
   * 
   * @param lines - Lines of code
   * @returns Array of diagnostics
   */
  private detectDuplicateCode(lines: string[]): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    const blockSize = this.DUPLICATE_LINES_THRESHOLD;
    
    // Skip if file is too small
    if (lines.length < blockSize) {
      return diagnostics;
    }
    
    // Normalize lines (remove whitespace and comments for comparison)
    const normalizedLines = lines.map(line => this.normalizeLine(line));
    
    // Build blocks with rolling hash
    const blocks = new Map<number, CodeBlock[]>();
    
    for (let i = 0; i <= normalizedLines.length - blockSize; i++) {
      const blockLines = normalizedLines.slice(i, i + blockSize);
      
      // Skip blocks that are mostly empty or comments
      const nonEmptyCount = blockLines.filter(line => line.length > 0).length;
      if (nonEmptyCount < blockSize / 2) {
        continue;
      }
      
      const hash = this.rabinKarpHash(blockLines);
      
      if (!blocks.has(hash)) {
        blocks.set(hash, []);
      }
      
      blocks.get(hash)!.push({
        lines: blockLines,
        startLine: i,
        hash
      });
    }
    
    // Find duplicates
    const reported = new Set<number>();
    
    for (const [_hash, blockList] of blocks.entries()) {
      if (blockList.length > 1) {
        // Verify actual duplicates (hash collision check)
        for (let i = 0; i < blockList.length; i++) {
          for (let j = i + 1; j < blockList.length; j++) {
            const block1 = blockList[i];
            const block2 = blockList[j];
            
            // Check if blocks are actually identical
            if (this.areBlocksIdentical(block1.lines, block2.lines)) {
              // Report both blocks if not already reported
              if (!reported.has(block1.startLine)) {
                const range = new vscode.Range(
                  block1.startLine,
                  0,
                  block1.startLine + blockSize - 1,
                  lines[block1.startLine + blockSize - 1].length
                );
                
                diagnostics.push(
                  this.createDiagnostic(
                    range,
                    `Duplicate code block detected (${blockSize}+ lines). Consider extracting into a reusable function.`,
                    vscode.DiagnosticSeverity.Information,
                    'duplicate-code'
                  )
                );
                
                reported.add(block1.startLine);
              }
              
              if (!reported.has(block2.startLine)) {
                const range = new vscode.Range(
                  block2.startLine,
                  0,
                  block2.startLine + blockSize - 1,
                  lines[block2.startLine + blockSize - 1].length
                );
                
                diagnostics.push(
                  this.createDiagnostic(
                    range,
                    `Duplicate code block detected (${blockSize}+ lines). Consider extracting into a reusable function.`,
                    vscode.DiagnosticSeverity.Information,
                    'duplicate-code'
                  )
                );
                
                reported.add(block2.startLine);
              }
            }
          }
        }
      }
    }
    
    return diagnostics;
  }

  /**
   * Calculate Rabin-Karp rolling hash for a block of lines
   * 
   * @param lines - Array of normalized lines
   * @returns Hash value
   */
  private rabinKarpHash(lines: string[]): number {
    const prime = 31;
    const mod = 1e9 + 9;
    let hash = 0;
    let power = 1;
    
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        hash = (hash + line.charCodeAt(i) * power) % mod;
        power = (power * prime) % mod;
      }
      // Add line separator to hash
      hash = (hash + 10 * power) % mod; // 10 is newline char code
      power = (power * prime) % mod;
    }
    
    return hash;
  }

  /**
   * Check if two code blocks are identical
   * 
   * @param lines1 - First block of lines
   * @param lines2 - Second block of lines
   * @returns true if blocks are identical
   */
  private areBlocksIdentical(lines1: string[], lines2: string[]): boolean {
    if (lines1.length !== lines2.length) {
      return false;
    }
    
    for (let i = 0; i < lines1.length; i++) {
      if (lines1[i] !== lines2[i]) {
        return false;
      }
    }
    
    return true;
  }

  /**
   * Normalize a line for comparison (remove leading/trailing whitespace)
   * 
   * @param line - Line to normalize
   * @returns Normalized line
   */
  private normalizeLine(line: string): string {
    return line.trim();
  }

  /**
   * Calculate cyclomatic complexity for a function
   * Complexity = number of decision points + 1
   * 
   * @param lines - Lines of code
   * @param startLine - Function start line
   * @param endLine - Function end line
   * @param languageId - Programming language
   * @returns Cyclomatic complexity
   */
  private calculateComplexity(
    lines: string[],
    startLine: number,
    endLine: number,
    languageId: string
  ): number {
    let complexity = 1; // Base complexity
    
    const decisionPatterns = this.getDecisionPatterns(languageId);
    
    for (let i = startLine; i <= endLine && i < lines.length; i++) {
      const line = lines[i].trim();
      
      // Skip comments
      if (this.isCommentOrEmpty(line, languageId)) {
        continue;
      }
      
      // Count decision points
      for (const pattern of decisionPatterns) {
        const matches = line.match(pattern);
        if (matches) {
          complexity += matches.length;
        }
      }
    }
    
    return complexity;
  }

  /**
   * Calculate maximum nesting depth for a function
   * 
   * @param lines - Lines of code
   * @param startLine - Function start line
   * @param endLine - Function end line
   * @param languageId - Programming language
   * @returns Maximum nesting depth
   */
  private calculateMaxNesting(
    lines: string[],
    startLine: number,
    endLine: number,
    languageId: string
  ): number {
    let maxNesting = 0;
    let currentNesting = 0;
    
    for (let i = startLine; i <= endLine && i < lines.length; i++) {
      const line = lines[i].trim();
      
      // Skip comments
      if (this.isCommentOrEmpty(line, languageId)) {
        continue;
      }
      
      // Count opening braces/blocks
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;
      
      // For Python, track indentation changes
      if (languageId === 'python') {
        const indent = lines[i].length - lines[i].trimStart().length;
        const prevIndent = i > startLine 
          ? lines[i - 1].length - lines[i - 1].trimStart().length 
          : 0;
        
        if (indent > prevIndent) {
          currentNesting++;
        } else if (indent < prevIndent) {
          const indentDiff = Math.floor((prevIndent - indent) / 4); // Assuming 4-space indent
          currentNesting = Math.max(0, currentNesting - indentDiff);
        }
      } else {
        currentNesting += opens;
        currentNesting -= closes;
      }
      
      maxNesting = Math.max(maxNesting, currentNesting);
    }
    
    return maxNesting;
  }

  /**
   * Find the line with deepest nesting in a function
   * 
   * @param lines - Lines of code
   * @param startLine - Function start line
   * @param endLine - Function end line
   * @param targetDepth - Target nesting depth to find
   * @returns Line number with deepest nesting
   */
  private findDeepestNestingLine(
    lines: string[],
    startLine: number,
    endLine: number,
    targetDepth: number
  ): number {
    let currentNesting = 0;
    let deepestLine = startLine;
    
    for (let i = startLine; i <= endLine && i < lines.length; i++) {
      const line = lines[i].trim();
      
      if (line.length === 0) {
        continue;
      }
      
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;
      
      currentNesting += opens;
      
      if (currentNesting >= targetDepth) {
        deepestLine = i;
        break;
      }
      
      currentNesting -= closes;
    }
    
    return deepestLine;
  }

  /**
   * Find the end line of a function
   * 
   * @param lines - Lines of code
   * @param startLine - Function start line
   * @param languageId - Programming language
   * @returns End line number
   */
  private findFunctionEnd(lines: string[], startLine: number, languageId: string): number {
    if (languageId === 'python') {
      return this.findPythonFunctionEnd(lines, startLine);
    }
    
    // For brace-based languages
    let braceCount = 0;
    let foundFirstBrace = false;
    
    for (let i = startLine; i < lines.length; i++) {
      const line = lines[i];
      
      for (const char of line) {
        if (char === '{') {
          braceCount++;
          foundFirstBrace = true;
        } else if (char === '}') {
          braceCount--;
          
          if (foundFirstBrace && braceCount === 0) {
            return i;
          }
        }
      }
    }
    
    // If no closing brace found, return last line
    return lines.length - 1;
  }

  /**
   * Find the end of a Python function (based on indentation)
   * 
   * @param lines - Lines of code
   * @param startLine - Function start line
   * @returns End line number
   */
  private findPythonFunctionEnd(lines: string[], startLine: number): number {
    const functionIndent = lines[startLine].length - lines[startLine].trimStart().length;
    
    for (let i = startLine + 1; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      
      // Skip empty lines and comments
      if (trimmedLine.length === 0 || trimmedLine.startsWith('#')) {
        continue;
      }
      
      const currentIndent = line.length - line.trimStart().length;
      
      // If we find a line at the same or lower indentation, function has ended
      if (currentIndent <= functionIndent) {
        return i - 1;
      }
    }
    
    // Function goes to end of file
    return lines.length - 1;
  }

  /**
   * Get function patterns for a language
   * 
   * @param languageId - Programming language
   * @returns Array of regex patterns for function declarations
   */
  private getFunctionPatterns(languageId: string): RegExp[] {
    const patterns: RegExp[] = [];
    
    if (languageId === 'javascript' || languageId === 'typescript') {
      patterns.push(
        // function declaration: function name(params) {
        /function\s+(\w+)\s*\(([^)]*)\)/,
        // arrow function: const name = (params) => {
        /(?:const|let|var)\s+(\w+)\s*=\s*\(([^)]*)\)\s*=>/,
        // arrow function with async: const name = async (params) => {
        /(?:const|let|var)\s+(\w+)\s*=\s*async\s*\(([^)]*)\)\s*=>/,
        // method: name(params) {
        /(\w+)\s*\(([^)]*)\)\s*\{/,
        // async function: async function name(params) {
        /async\s+function\s+(\w+)\s*\(([^)]*)\)/
      );
    } else if (languageId === 'python') {
      patterns.push(
        // def name(params):
        /def\s+(\w+)\s*\(([^)]*)\)/,
        // async def name(params):
        /async\s+def\s+(\w+)\s*\(([^)]*)\)/
      );
    } else if (languageId === 'java') {
      patterns.push(
        // public/private/protected returnType name(params) {
        /(?:public|private|protected|static|\s)+\s+\w+\s+(\w+)\s*\(([^)]*)\)/
      );
    }
    
    return patterns;
  }

  /**
   * Extract function name from regex match
   * 
   * @param match - Regex match result
   * @param languageId - Programming language
   * @returns Function name
   */
  private extractFunctionName(match: RegExpMatchArray, _languageId: string): string {
    // Function name is typically in capture group 1
    return match[1] || 'anonymous';
  }

  /**
   * Count parameters from regex match
   * 
   * @param match - Regex match result
   * @param languageId - Programming language
   * @returns Parameter count
   */
  private countParameters(match: RegExpMatchArray, _languageId: string): number {
    // Parameters are typically in capture group 2
    const paramsString = match[2] || '';
    
    if (paramsString.trim().length === 0) {
      return 0;
    }
    
    // Split by comma and count
    const params = paramsString.split(',').map(p => p.trim()).filter(p => p.length > 0);
    return params.length;
  }

  /**
   * Get decision point patterns for complexity calculation
   * 
   * @param languageId - Programming language
   * @returns Array of regex patterns for decision points
   */
  private getDecisionPatterns(languageId: string): RegExp[] {
    const patterns: RegExp[] = [];
    
    if (languageId === 'javascript' || languageId === 'typescript') {
      patterns.push(
        /\bif\s*\(/g,
        /\belse\s+if\s*\(/g,
        /\bfor\s*\(/g,
        /\bwhile\s*\(/g,
        /\bcase\s+/g,
        /\bcatch\s*\(/g,
        /\?\s*.*\s*:/g,  // ternary operator
        /&&/g,
        /\|\|/g
      );
    } else if (languageId === 'python') {
      patterns.push(
        /\bif\s+/g,
        /\belif\s+/g,
        /\bfor\s+/g,
        /\bwhile\s+/g,
        /\bexcept\s*:/g,
        /\band\b/g,
        /\bor\b/g
      );
    } else if (languageId === 'java') {
      patterns.push(
        /\bif\s*\(/g,
        /\belse\s+if\s*\(/g,
        /\bfor\s*\(/g,
        /\bwhile\s*\(/g,
        /\bcase\s+/g,
        /\bcatch\s*\(/g,
        /\?\s*.*\s*:/g,  // ternary operator
        /&&/g,
        /\|\|/g
      );
    }
    
    return patterns;
  }

  /**
   * Check if a line is a comment or empty
   * 
   * @param line - Line to check
   * @param languageId - Programming language
   * @returns true if line is comment or empty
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
}
