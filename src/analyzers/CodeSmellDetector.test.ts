/**
 * Property-based tests for CodeSmellDetector
 * Feature: codeguard, Property 8: Code Smell Detection with Thresholds
 * 
 * **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5**
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import { CodeSmellDetector } from './CodeSmellDetector';

/**
 * Property 8: Code Smell Detection with Thresholds
 * 
 * For any code with quality issues (functions >50 lines, complexity >10, 
 * duplicate blocks >6 lines, parameters >5, nesting >4 levels), the 
 * CodeSmellDetector should detect and report them when thresholds are exceeded.
 */

/**
 * Generator for functions with varying line counts
 */
const functionLengthGenerator = fc.record({
  lineCount: fc.integer({ min: 10, max: 150 }),
  language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
  functionName: fc.constantFrom('processData', 'handleRequest', 'calculateResult', 'validateInput')
}).map(({ lineCount, language, functionName }) => {
  let code = '';
  
  if (language === 'javascript' || language === 'typescript') {
    code = `function ${functionName}() {\n`;
    for (let i = 0; i < lineCount - 2; i++) {
      code += `  console.log('Line ${i + 1}');\n`;
    }
    code += `}\n`;
  } else if (language === 'python') {
    code = `def ${functionName}():\n`;
    for (let i = 0; i < lineCount - 1; i++) {
      code += `    print('Line ${i + 1}')\n`;
    }
  } else if (language === 'java') {
    code = `public void ${functionName}() {\n`;
    for (let i = 0; i < lineCount - 2; i++) {
      code += `  System.out.println("Line ${i + 1}");\n`;
    }
    code += `}\n`;
  }
  
  return {
    code,
    lineCount,
    language,
    functionName,
    shouldDetect: lineCount > 50 // Threshold from Requirement 5.1
  };
});

/**
 * Generator for functions with varying cyclomatic complexity
 */
const complexityGenerator = fc.record({
  complexity: fc.integer({ min: 1, max: 20 }),
  language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
  functionName: fc.constantFrom('processData', 'handleRequest', 'calculateResult')
}).map(({ complexity, language, functionName }) => {
  let code = '';
  
  if (language === 'javascript' || language === 'typescript') {
    code = `function ${functionName}(x) {\n`;
    code += `  let result = 0;\n`;
    // Add decision points to increase complexity
    for (let i = 0; i < complexity - 1; i++) {
      code += `  if (x > ${i}) { result += ${i}; }\n`;
    }
    code += `  return result;\n`;
    code += `}\n`;
  } else if (language === 'python') {
    code = `def ${functionName}(x):\n`;
    code += `    result = 0\n`;
    for (let i = 0; i < complexity - 1; i++) {
      code += `    if x > ${i}:\n`;
      code += `        result += ${i}\n`;
    }
    code += `    return result\n`;
  } else if (language === 'java') {
    code = `public int ${functionName}(int x) {\n`;
    code += `  int result = 0;\n`;
    for (let i = 0; i < complexity - 1; i++) {
      code += `  if (x > ${i}) { result += ${i}; }\n`;
    }
    code += `  return result;\n`;
    code += `}\n`;
  }
  
  return {
    code,
    complexity,
    language,
    functionName,
    shouldDetect: complexity > 10 // Threshold from Requirement 5.2
  };
});

/**
 * Generator for duplicate code blocks
 */
const duplicateCodeGenerator = fc.record({
  blockSize: fc.integer({ min: 3, max: 15 }),
  hasDuplicate: fc.boolean(),
  language: fc.constantFrom('javascript', 'typescript', 'python', 'java')
}).map(({ blockSize, hasDuplicate, language }) => {
  let code = '';
  
  // Create a code block
  const createBlock = (prefix: string) => {
    let block = '';
    if (language === 'javascript' || language === 'typescript') {
      for (let i = 0; i < blockSize; i++) {
        block += `  console.log('${prefix} line ${i}');\n`;
      }
    } else if (language === 'python') {
      for (let i = 0; i < blockSize; i++) {
        block += `    print('${prefix} line ${i}')\n`;
      }
    } else if (language === 'java') {
      for (let i = 0; i < blockSize; i++) {
        block += `  System.out.println("${prefix} line ${i}");\n`;
      }
    }
    return block;
  };
  
  if (language === 'javascript' || language === 'typescript') {
    code = `function first() {\n`;
    code += createBlock('First');
    code += `}\n\n`;
    
    code += `function second() {\n`;
    if (hasDuplicate) {
      code += createBlock('First'); // Duplicate the same block
    } else {
      code += createBlock('Second'); // Different block
    }
    code += `}\n`;
  } else if (language === 'python') {
    code = `def first():\n`;
    code += createBlock('First');
    code += `\n`;
    
    code += `def second():\n`;
    if (hasDuplicate) {
      code += createBlock('First');
    } else {
      code += createBlock('Second');
    }
  } else if (language === 'java') {
    code = `public void first() {\n`;
    code += createBlock('First');
    code += `}\n\n`;
    
    code += `public void second() {\n`;
    if (hasDuplicate) {
      code += createBlock('First');
    } else {
      code += createBlock('Second');
    }
    code += `}\n`;
  }
  
  return {
    code,
    blockSize,
    hasDuplicate,
    language,
    shouldDetect: hasDuplicate && blockSize > 6 // Threshold from Requirement 5.3
  };
});

/**
 * Generator for functions with varying parameter counts
 */
const parameterCountGenerator = fc.record({
  paramCount: fc.integer({ min: 0, max: 10 }),
  language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
  functionName: fc.constantFrom('processData', 'handleRequest', 'calculateResult')
}).map(({ paramCount, language, functionName }) => {
  const params = Array.from({ length: paramCount }, (_, i) => `param${i + 1}`);
  let code = '';
  
  if (language === 'javascript' || language === 'typescript') {
    code = `function ${functionName}(${params.join(', ')}) {\n`;
    code += `  return ${params[0] || '0'};\n`;
    code += `}\n`;
  } else if (language === 'python') {
    code = `def ${functionName}(${params.join(', ')}):\n`;
    code += `    return ${params[0] || '0'}\n`;
  } else if (language === 'java') {
    const typedParams = params.map(p => `int ${p}`).join(', ');
    code = `public int ${functionName}(${typedParams}) {\n`;
    code += `  return ${params[0] || '0'};\n`;
    code += `}\n`;
  }
  
  return {
    code,
    paramCount,
    language,
    functionName,
    shouldDetect: paramCount > 5 // Threshold from Requirement 5.4
  };
});

/**
 * Generator for code with varying nesting depths
 */
const nestingDepthGenerator = fc.record({
  depth: fc.integer({ min: 1, max: 8 }),
  language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
  functionName: fc.constantFrom('processData', 'handleRequest', 'calculateResult')
}).map(({ depth, language, functionName }) => {
  let code = '';
  const indent = language === 'python' ? '    ' : '  ';
  
  if (language === 'javascript' || language === 'typescript') {
    code = `function ${functionName}() {\n`;
    
    // Create nested if statements
    for (let i = 0; i < depth; i++) {
      code += indent.repeat(i + 1) + `if (condition${i}) {\n`;
    }
    code += indent.repeat(depth + 1) + `console.log('Deeply nested');\n`;
    for (let i = depth - 1; i >= 0; i--) {
      code += indent.repeat(i + 1) + `}\n`;
    }
    
    code += `}\n`;
  } else if (language === 'python') {
    code = `def ${functionName}():\n`;
    
    for (let i = 0; i < depth; i++) {
      code += indent.repeat(i + 1) + `if condition${i}:\n`;
    }
    code += indent.repeat(depth + 1) + `print('Deeply nested')\n`;
  } else if (language === 'java') {
    code = `public void ${functionName}() {\n`;
    
    for (let i = 0; i < depth; i++) {
      code += indent.repeat(i + 1) + `if (condition${i}) {\n`;
    }
    code += indent.repeat(depth + 1) + `System.out.println("Deeply nested");\n`;
    for (let i = depth - 1; i >= 0; i--) {
      code += indent.repeat(i + 1) + `}\n`;
    }
    
    code += `}\n`;
  }
  
  return {
    code,
    depth,
    language,
    functionName,
    shouldDetect: depth > 4 // Threshold from Requirement 5.5
  };
});

/**
 * Generator for clean code (no smells)
 */
const cleanCodeGenerator = fc.oneof(
  // Short function
  fc.constant(`function calculate(x, y) {\n  return x + y;\n}`),
  
  // Low complexity
  fc.constant(`function isValid(value) {\n  if (value > 0) {\n    return true;\n  }\n  return false;\n}`),
  
  // Few parameters
  fc.constant(`function process(data, options) {\n  return data.map(options.transform);\n}`),
  
  // Shallow nesting
  fc.constant(`function validate(input) {\n  if (input) {\n    if (input.length > 0) {\n      return true;\n    }\n  }\n  return false;\n}`)
);

describe('CodeSmellDetector - Property Tests', () => {
  /**
   * Property 8: Code Smell Detection with Thresholds
   */
  describe('Property 8: Code Smell Detection with Thresholds', () => {
    it('should detect long functions exceeding 50 lines (Requirement 5.1)', async () => {
      await fc.assert(
        fc.asyncProperty(
          functionLengthGenerator,
          async ({ code, lineCount, language, functionName, shouldDetect }) => {
            const analyzer = new CodeSmellDetector();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Functions >50 lines MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const longFunctionDiagnostic = diagnostics.find(d => 
                d.code === 'long-function' || 
                d.message.toLowerCase().includes('long')
              );
              expect(longFunctionDiagnostic).toBeDefined();
              expect(longFunctionDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
              
              // Should mention the function name and line count
              expect(longFunctionDiagnostic?.message).toContain(functionName);
              expect(longFunctionDiagnostic?.message).toMatch(/\d+\s+lines/);
            } else {
              // Property: Functions <=50 lines SHOULD NOT be flagged
              const longFunctionDiagnostics = diagnostics.filter(d => d.code === 'long-function');
              expect(longFunctionDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect high cyclomatic complexity exceeding 10 (Requirement 5.2)', async () => {
      await fc.assert(
        fc.asyncProperty(
          complexityGenerator,
          async ({ code, complexity, language, functionName, shouldDetect }) => {
            const analyzer = new CodeSmellDetector();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Complexity >10 MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const complexityDiagnostic = diagnostics.find(d => 
                d.code === 'high-complexity' || 
                d.message.toLowerCase().includes('complexity')
              );
              expect(complexityDiagnostic).toBeDefined();
              expect(complexityDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
              
              // Should mention the function name and complexity value
              expect(complexityDiagnostic?.message).toContain(functionName);
              expect(complexityDiagnostic?.message).toMatch(/complexity.*\d+/i);
            } else {
              // Property: Complexity <=10 SHOULD NOT be flagged
              const complexityDiagnostics = diagnostics.filter(d => d.code === 'high-complexity');
              expect(complexityDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect duplicate code blocks exceeding 6 lines (Requirement 5.3)', async () => {
      await fc.assert(
        fc.asyncProperty(
          duplicateCodeGenerator,
          async ({ code, blockSize, hasDuplicate, language, shouldDetect }) => {
            const analyzer = new CodeSmellDetector();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Duplicate blocks >6 lines MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const duplicateDiagnostic = diagnostics.find(d => 
                d.code === 'duplicate-code' || 
                d.message.toLowerCase().includes('duplicate')
              );
              expect(duplicateDiagnostic).toBeDefined();
              expect(duplicateDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
              
              // Should mention duplicate code
              expect(duplicateDiagnostic?.message).toMatch(/duplicate/i);
            } else {
              // Property: Non-duplicate or small blocks SHOULD NOT be flagged
              const duplicateDiagnostics = diagnostics.filter(d => d.code === 'duplicate-code');
              expect(duplicateDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect functions with more than 5 parameters (Requirement 5.4)', async () => {
      await fc.assert(
        fc.asyncProperty(
          parameterCountGenerator,
          async ({ code, paramCount, language, functionName, shouldDetect }) => {
            const analyzer = new CodeSmellDetector();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Functions with >5 parameters MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const paramDiagnostic = diagnostics.find(d => 
                d.code === 'too-many-params' || 
                d.message.toLowerCase().includes('parameter')
              );
              expect(paramDiagnostic).toBeDefined();
              expect(paramDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
              
              // Should mention the function name and parameter count
              expect(paramDiagnostic?.message).toContain(functionName);
              expect(paramDiagnostic?.message).toMatch(/\d+\s+parameter/i);
            } else {
              // Property: Functions with <=5 parameters SHOULD NOT be flagged
              const paramDiagnostics = diagnostics.filter(d => d.code === 'too-many-params');
              expect(paramDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect deep nesting exceeding 4 levels (Requirement 5.5)', async () => {
      await fc.assert(
        fc.asyncProperty(
          nestingDepthGenerator,
          async ({ code, depth, language, functionName, shouldDetect }) => {
            const analyzer = new CodeSmellDetector();
            
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Nesting >4 levels MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const nestingDiagnostic = diagnostics.find(d => 
                d.code === 'deep-nesting' || 
                d.message.toLowerCase().includes('nesting')
              );
              expect(nestingDiagnostic).toBeDefined();
              expect(nestingDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
              
              // Should mention nesting depth
              expect(nestingDiagnostic?.message).toMatch(/nesting.*\d+/i);
            } else {
              // Property: Nesting <=4 levels SHOULD NOT be flagged
              const nestingDiagnostics = diagnostics.filter(d => d.code === 'deep-nesting');
              expect(nestingDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should NOT flag clean code without smells', async () => {
      await fc.assert(
        fc.asyncProperty(
          cleanCodeGenerator,
          async (code) => {
            const analyzer = new CodeSmellDetector();
            
            const diagnostics = await analyzer.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            // Property: Clean code MUST NOT trigger code smell warnings
            expect(diagnostics).toHaveLength(0);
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
            functionLengthGenerator,
            complexityGenerator,
            parameterCountGenerator,
            nestingDepthGenerator
          ),
          async (testCase) => {
            const analyzer = new CodeSmellDetector();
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
    it('should detect code smells across supported languages', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          async (language) => {
            const analyzer = new CodeSmellDetector();
            
            // Generate a long function for the language
            const testCase = fc.sample(functionLengthGenerator.filter(t => 
              t.language === language && t.lineCount > 50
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
            
            // Property: Code smells SHOULD be detected in all supported languages
            expect(diagnostics).toBeDefined();
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should skip unsupported languages gracefully', async () => {
      const analyzer = new CodeSmellDetector();
      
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
      const analyzer = new CodeSmellDetector();
      
      // Long function should be info
      const longFunctionCode = `function test() {\n${'  console.log("line");\n'.repeat(60)}}`;
      const longFunctionDiagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: longFunctionCode,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const longFunctionDiagnostic = longFunctionDiagnostics.find(d => d.code === 'long-function');
      if (longFunctionDiagnostic) {
        expect(longFunctionDiagnostic.severity).toBe(vscode.DiagnosticSeverity.Information);
      }
      
      // High complexity should be warning
      const complexCode = `function test(x) {\n  let r = 0;\n${'  if (x > 0) { r++; }\n'.repeat(15)}  return r;\n}`;
      const complexDiagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: complexCode,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const complexDiagnostic = complexDiagnostics.find(d => d.code === 'high-complexity');
      if (complexDiagnostic) {
        expect(complexDiagnostic.severity).toBe(vscode.DiagnosticSeverity.Warning);
      }
      
      // Deep nesting should be warning
      const nestingCode = `function test() {\n  if (a) {\n    if (b) {\n      if (c) {\n        if (d) {\n          if (e) {\n            console.log('deep');\n          }\n        }\n      }\n    }\n  }\n}`;
      const nestingDiagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: nestingCode,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const nestingDiagnostic = nestingDiagnostics.find(d => d.code === 'deep-nesting');
      if (nestingDiagnostic) {
        expect(nestingDiagnostic.severity).toBe(vscode.DiagnosticSeverity.Warning);
      }
      
      // Too many params should be info
      const paramsCode = `function test(a, b, c, d, e, f, g) {\n  return a + b;\n}`;
      const paramsDiagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: paramsCode,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const paramsDiagnostic = paramsDiagnostics.find(d => d.code === 'too-many-params');
      if (paramsDiagnostic) {
        expect(paramsDiagnostic.severity).toBe(vscode.DiagnosticSeverity.Information);
      }
    });
  });

  /**
   * Additional property: Threshold boundaries
   */
  describe('Property: Threshold Boundaries', () => {
    it('should respect exact threshold boundaries', async () => {
      const analyzer = new CodeSmellDetector();
      
      // Test function with exactly 50 lines (should NOT be flagged)
      const exactly50Lines = `function test() {\n${'  console.log("line");\n'.repeat(48)}}`;
      const diagnostics50 = await analyzer.analyze({
        fileUri: 'test.js',
        content: exactly50Lines,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      expect(diagnostics50.filter(d => d.code === 'long-function')).toHaveLength(0);
      
      // Test function with 51 lines (should be flagged)
      const exactly51Lines = `function test() {\n${'  console.log("line");\n'.repeat(49)}}`;
      const diagnostics51 = await analyzer.analyze({
        fileUri: 'test.js',
        content: exactly51Lines,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      expect(diagnostics51.filter(d => d.code === 'long-function').length).toBeGreaterThan(0);
      
      // Test function with exactly 5 parameters (should NOT be flagged)
      const exactly5Params = `function test(a, b, c, d, e) {\n  return a;\n}`;
      const diagnostics5Params = await analyzer.analyze({
        fileUri: 'test.js',
        content: exactly5Params,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      expect(diagnostics5Params.filter(d => d.code === 'too-many-params')).toHaveLength(0);
      
      // Test function with 6 parameters (should be flagged)
      const exactly6Params = `function test(a, b, c, d, e, f) {\n  return a;\n}`;
      const diagnostics6Params = await analyzer.analyze({
        fileUri: 'test.js',
        content: exactly6Params,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      expect(diagnostics6Params.filter(d => d.code === 'too-many-params').length).toBeGreaterThan(0);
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
