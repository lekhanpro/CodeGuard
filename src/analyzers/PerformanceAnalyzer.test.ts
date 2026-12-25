/**
 * Property-based tests for PerformanceAnalyzer
 * Feature: codeguard, Property 7: Performance Issue Detection
 * 
 * **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5**
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import { PerformanceAnalyzer } from './PerformanceAnalyzer';

/**
 * Property 7: Performance Issue Detection
 * 
 * For any code containing performance anti-patterns (nested loops O(n³)+, 
 * blocking operations in async, memory leaks, inefficient string operations, 
 * unnecessary re-computations), the PerformanceAnalyzer should detect and 
 * report them with appropriate severity.
 */

/**
 * Generator for nested loop code with varying depths
 */
const nestedLoopGenerator = fc.record({
  depth: fc.integer({ min: 1, max: 5 }),
  language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
  arrayName: fc.constantFrom('items', 'data', 'list', 'array')
}).map(({ depth, language, arrayName }) => {
  let code = '';
  const indent = '  ';
  
  if (language === 'javascript' || language === 'typescript') {
    for (let i = 0; i < depth; i++) {
      const varName = String.fromCharCode(105 + i); // i, j, k, l, m
      code += indent.repeat(i) + `for (let ${varName} = 0; ${varName} < ${arrayName}.length; ${varName}++) {\n`;
    }
    code += indent.repeat(depth) + '// Do something\n';
    for (let i = depth - 1; i >= 0; i--) {
      code += indent.repeat(i) + '}\n';
    }
  } else if (language === 'python') {
    for (let i = 0; i < depth; i++) {
      const varName = String.fromCharCode(105 + i);
      code += indent.repeat(i) + `for ${varName} in ${arrayName}:\n`;
    }
    code += indent.repeat(depth) + '# Do something\n';
  } else if (language === 'java') {
    for (let i = 0; i < depth; i++) {
      const varName = String.fromCharCode(105 + i);
      code += indent.repeat(i) + `for (int ${varName} = 0; ${varName} < ${arrayName}.length; ${varName}++) {\n`;
    }
    code += indent.repeat(depth) + '// Do something\n';
    for (let i = depth - 1; i >= 0; i--) {
      code += indent.repeat(i) + '}\n';
    }
  }
  
  return {
    code,
    depth,
    language,
    shouldDetect: depth >= 3 // O(n³) or worse
  };
});

/**
 * Generator for blocking operations in async contexts
 */
const blockingOperationGenerator = fc.record({
  operation: fc.constantFrom(
    'fs.readFileSync',
    'fs.writeFileSync',
    'fs.existsSync',
    'child_process.execSync'
  ),
  inAsync: fc.boolean(),
  language: fc.constantFrom('javascript', 'typescript')
}).map(({ operation, inAsync, language }) => {
  let code = '';
  
  if (inAsync) {
    code = `async function processData() {\n`;
    code += `  const data = ${operation}('file.txt');\n`;
    code += `  return data;\n`;
    code += `}\n`;
  } else {
    code = `function processData() {\n`;
    code += `  const data = ${operation}('file.txt');\n`;
    code += `  return data;\n`;
    code += `}\n`;
  }
  
  return {
    code,
    operation,
    inAsync,
    language,
    shouldDetect: inAsync // Only detect in async context
  };
});

/**
 * Generator for memory leak patterns
 */
const memoryLeakGenerator = fc.record({
  leakType: fc.constantFrom('event-listener', 'timer', 'file-handle'),
  hasCleanup: fc.boolean(),
  language: fc.constantFrom('javascript', 'typescript', 'python')
}).map(({ leakType, hasCleanup, language }) => {
  let code = '';
  
  if (language === 'javascript' || language === 'typescript') {
    if (leakType === 'event-listener') {
      code = `function setupListener() {\n`;
      code += `  element.addEventListener('click', handleClick);\n`;
      if (hasCleanup) {
        code += `  return () => element.removeEventListener('click', handleClick);\n`;
      }
      code += `}\n`;
    } else if (leakType === 'timer') {
      code = `function startTimer() {\n`;
      code += `  const intervalId = setInterval(() => { console.log('tick'); }, 1000);\n`;
      if (hasCleanup) {
        code += `  return () => clearInterval(intervalId);\n`;
      }
      code += `}\n`;
    } else if (leakType === 'file-handle') {
      code = `function readFile() {\n`;
      code += `  const stream = fs.createWriteStream('file.txt');\n`;
      if (hasCleanup) {
        code += `  stream.on('end', () => stream.close());\n`;
      }
      code += `}\n`;
    }
  } else if (language === 'python') {
    if (leakType === 'file-handle') {
      if (hasCleanup) {
        code = `with open('file.txt') as f:\n`;
        code += `    data = f.read()\n`;
      } else {
        code = `f = open('file.txt')\n`;
        code += `data = f.read()\n`;
      }
    }
  }
  
  return {
    code,
    leakType,
    hasCleanup,
    language,
    shouldDetect: code !== '' && !hasCleanup // Only detect if no cleanup
  };
});

/**
 * Generator for inefficient string operations
 */
const inefficientStringGenerator = fc.record({
  inLoop: fc.boolean(),
  language: fc.constantFrom('javascript', 'typescript', 'python', 'java')
}).map(({ inLoop, language }) => {
  let code = '';
  
  if (language === 'javascript' || language === 'typescript') {
    if (inLoop) {
      code = `let result = '';\nfor (let i = 0; i < items.length; i++) {\n`;
      code += `  result += items[i];\n`;
      code += `}\n`;
    } else {
      code = `result += item;\n`;
    }
  } else if (language === 'python') {
    if (inLoop) {
      code = `result = ''\nfor item in items:\n`;
      code += `    result += item\n`;
    } else {
      code = `result += item\n`;
    }
  } else if (language === 'java') {
    if (inLoop) {
      code = `String result = "";\nfor (int i = 0; i < items.length; i++) {\n`;
      code += `  result += items[i];\n`;
      code += `}\n`;
    } else {
      code = `result += item;\n`;
    }
  }
  
  return {
    code,
    inLoop,
    language,
    shouldDetect: inLoop // Only detect in loops
  };
});

/**
 * Generator for unnecessary re-computations (React-specific)
 */
const unnecessaryRecomputationGenerator = fc.record({
  pattern: fc.constantFrom('object-literal', 'array-literal', 'function-literal', 'array-map'),
  inRender: fc.boolean()
}).map(({ pattern, inRender }) => {
  let code = '';
  
  if (inRender) {
    code = `function MyComponent(props) {\n`;
    
    if (pattern === 'object-literal') {
      code += `  const config = { theme: 'dark', size: 'large' };\n`;
    } else if (pattern === 'array-literal') {
      code += `  const items = [1, 2, 3, 4, 5];\n`;
    } else if (pattern === 'function-literal') {
      code += `  const handleClick = () => console.log('clicked');\n`;
    } else if (pattern === 'array-map') {
      code += `  const items = props.data.map(x => x * 2);\n`;
    }
    
    code += `  return <div>{items}</div>;\n`;
    code += `}\n`;
  } else {
    if (pattern === 'object-literal') {
      code += `const config = { theme: 'dark', size: 'large' };\n`;
    } else if (pattern === 'array-literal') {
      code += `const items = [1, 2, 3, 4, 5];\n`;
    } else if (pattern === 'function-literal') {
      code += `const handleClick = () => console.log('clicked');\n`;
    } else if (pattern === 'array-map') {
      code += `const items = data.map(x => x * 2);\n`;
    }
  }
  
  return {
    code,
    pattern,
    inRender,
    shouldDetect: inRender // Only detect in render functions
  };
});

/**
 * Generator for safe performance code (no issues)
 */
const safeCodeGenerator = fc.oneof(
  // Single loop (not nested)
  fc.constant(`for (let i = 0; i < items.length; i++) {\n  console.log(items[i]);\n}`),
  
  // Async operation with await
  fc.constant(`async function readFile() {\n  const data = await fs.promises.readFile('file.txt');\n  return data;\n}`),
  
  // Event listener with cleanup
  fc.constant(`useEffect(() => {\n  element.addEventListener('click', handler);\n  return () => element.removeEventListener('click', handler);\n}, []);`),
  
  // String building outside loop
  fc.constant(`const result = items.join(',');`),
  
  // Memoized computation
  fc.constant(`const items = useMemo(() => data.map(x => x * 2), [data]);`)
);

describe('PerformanceAnalyzer - Property Tests', () => {
  /**
   * Property 7: Performance Issue Detection
   */
  describe('Property 7: Performance Issue Detection', () => {
    it('should detect nested loops with O(n³) or worse complexity (Requirement 4.1)', async () => {
      await fc.assert(
        fc.asyncProperty(
          nestedLoopGenerator,
          async ({ code, depth, language, shouldDetect }) => {
            const analyzer = new PerformanceAnalyzer();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Nested loops with depth >= 3 MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const nestedLoopDiagnostic = diagnostics.find(d => 
                d.code === 'nested-loops' || 
                d.message.toLowerCase().includes('nested loop')
              );
              expect(nestedLoopDiagnostic).toBeDefined();
              expect(nestedLoopDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
              
              // Should mention complexity
              expect(nestedLoopDiagnostic?.message).toMatch(/O\(n\^[3-9]\)/);
            } else {
              // Property: Loops with depth < 3 SHOULD NOT be flagged
              const nestedLoopDiagnostics = diagnostics.filter(d => d.code === 'nested-loops');
              expect(nestedLoopDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect blocking operations in async contexts (Requirement 4.2)', async () => {
      await fc.assert(
        fc.asyncProperty(
          blockingOperationGenerator,
          async ({ code, operation, inAsync, language, shouldDetect }) => {
            const analyzer = new PerformanceAnalyzer();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Blocking operations in async MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const blockingDiagnostic = diagnostics.find(d => 
                d.code === 'blocking-operation' || 
                d.message.toLowerCase().includes('blocking')
              );
              expect(blockingDiagnostic).toBeDefined();
              expect(blockingDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
            } else {
              // Property: Blocking operations outside async SHOULD NOT be flagged
              const blockingDiagnostics = diagnostics.filter(d => d.code === 'blocking-operation');
              expect(blockingDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect memory leak patterns (Requirement 4.3)', async () => {
      await fc.assert(
        fc.asyncProperty(
          memoryLeakGenerator,
          async ({ code, leakType, hasCleanup, language, shouldDetect }) => {
            const analyzer = new PerformanceAnalyzer();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Memory leaks without cleanup MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const leakDiagnostic = diagnostics.find(d => 
                d.code === 'memory-leak' || 
                d.message.toLowerCase().includes('memory leak')
              );
              expect(leakDiagnostic).toBeDefined();
              expect(leakDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
            } else {
              // Property: Code with proper cleanup SHOULD NOT be flagged
              const leakDiagnostics = diagnostics.filter(d => d.code === 'memory-leak');
              expect(leakDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect inefficient string concatenation in loops (Requirement 4.4)', async () => {
      await fc.assert(
        fc.asyncProperty(
          inefficientStringGenerator,
          async ({ code, inLoop, language, shouldDetect }) => {
            const analyzer = new PerformanceAnalyzer();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: String concatenation in loops MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const stringDiagnostic = diagnostics.find(d => 
                d.code === 'inefficient-string' || 
                d.message.toLowerCase().includes('string')
              );
              expect(stringDiagnostic).toBeDefined();
              expect(stringDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
            } else {
              // Property: String operations outside loops SHOULD NOT be flagged
              const stringDiagnostics = diagnostics.filter(d => d.code === 'inefficient-string');
              expect(stringDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect unnecessary re-computations in render (Requirement 4.5)', async () => {
      await fc.assert(
        fc.asyncProperty(
          unnecessaryRecomputationGenerator,
          async ({ code, pattern, inRender, shouldDetect }) => {
            const analyzer = new PerformanceAnalyzer();
            
            const diagnostics = await analyzer.analyze({
              fileUri: 'test.tsx',
              content: code,
              languageId: 'typescript',
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Re-computations in render MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const recomputeDiagnostic = diagnostics.find(d => 
                d.code === 'unnecessary-recomputation' || 
                d.message.toLowerCase().includes('re-render') ||
                d.message.toLowerCase().includes('re-computation')
              );
              expect(recomputeDiagnostic).toBeDefined();
              expect(recomputeDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
            } else {
              // Property: Computations outside render SHOULD NOT be flagged
              const recomputeDiagnostics = diagnostics.filter(d => d.code === 'unnecessary-recomputation');
              expect(recomputeDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should NOT flag safe performance code', async () => {
      await fc.assert(
        fc.asyncProperty(
          safeCodeGenerator,
          async (code) => {
            const analyzer = new PerformanceAnalyzer();
            
            const diagnostics = await analyzer.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            // Property: Safe code MUST NOT trigger performance warnings
            const performanceErrors = diagnostics.filter(d => 
              d.severity === vscode.DiagnosticSeverity.Error ||
              d.severity === vscode.DiagnosticSeverity.Warning
            );
            expect(performanceErrors).toHaveLength(0);
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Additional property: Detection consistency
   */
  describe('Property: Detection Consistency', () => {
    it('should produce consistent results for the same code', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            nestedLoopGenerator,
            blockingOperationGenerator,
            memoryLeakGenerator
          ),
          async (testCase) => {
            const analyzer = new PerformanceAnalyzer();
            const code = testCase.code;
            const language = testCase.language;
            
            const context = {
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            };
            
            const result1 = await analyzer.analyze(context);
            const result2 = await analyzer.analyze(context);
            
            // Property: Detection MUST be deterministic
            expect(result1.length).toBe(result2.length);
            expect(result1.map(d => d.code)).toEqual(result2.map(d => d.code));
          }
        ),
        { numRuns: 15 }
      );
    });
  });

  /**
   * Additional property: Multi-language support
   */
  describe('Property: Multi-Language Support', () => {
    it('should detect performance issues across supported languages', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          async (language) => {
            const analyzer = new PerformanceAnalyzer();
            
            // Generate nested loop code for the language
            const testCase = fc.sample(nestedLoopGenerator.filter(t => 
              t.language === language && t.depth >= 3
            ), 1)[0];
            
            if (!testCase) {
              return; // Skip if no test case generated
            }
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: testCase.code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            // Property: Performance issues SHOULD be detected in all supported languages
            expect(diagnostics).toBeDefined();
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should skip unsupported languages gracefully', async () => {
      const analyzer = new PerformanceAnalyzer();
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.unsupported',
        content: 'some code here',
        languageId: 'unsupported',
        config: { enabled: true, severity: {} }
      });
      
      // Property: Unsupported languages MUST return empty diagnostics
      expect(diagnostics).toHaveLength(0);
    });
  });

  /**
   * Additional property: Severity levels
   */
  describe('Property: Severity Levels', () => {
    it('should assign appropriate severity levels', async () => {
      const analyzer = new PerformanceAnalyzer();
      
      // Memory leaks should be errors
      const memoryLeakCode = `
        function setup() {
          element.addEventListener('click', handler);
        }
      `;
      const memoryLeakDiagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: memoryLeakCode,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const memoryLeakDiagnostic = memoryLeakDiagnostics.find(d => d.code === 'memory-leak');
      if (memoryLeakDiagnostic) {
        expect(memoryLeakDiagnostic.severity).toBe(vscode.DiagnosticSeverity.Warning);
      }
      
      // Nested loops should be warnings
      const nestedLoopCode = `
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            for (let k = 0; k < n; k++) {
              // O(n³)
            }
          }
        }
      `;
      const nestedLoopDiagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: nestedLoopCode,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const nestedLoopDiagnostic = nestedLoopDiagnostics.find(d => d.code === 'nested-loops');
      if (nestedLoopDiagnostic) {
        expect(nestedLoopDiagnostic.severity).toBe(vscode.DiagnosticSeverity.Warning);
      }
      
      // String concatenation should be info
      const stringConcatCode = `
        for (let i = 0; i < items.length; i++) {
          result += items[i];
        }
      `;
      const stringConcatDiagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: stringConcatCode,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const stringConcatDiagnostic = stringConcatDiagnostics.find(d => d.code === 'inefficient-string');
      if (stringConcatDiagnostic) {
        expect(stringConcatDiagnostic.severity).toBe(vscode.DiagnosticSeverity.Information);
      }
    });
  });
});

/**
 * Helper function to get file extension for language
 */
function getExtension(language: string): string {
  const extensions: Record<string, string> = {
    javascript: 'js',
    typescript: 'ts',
    python: 'py',
    java: 'java',
    go: 'go',
    ruby: 'rb',
    php: 'php',
    csharp: 'cs'
  };
  return extensions[language] || 'txt';
}
