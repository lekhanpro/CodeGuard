/**
 * Unit tests for CodeSmellDetector
 * 
 * Tests specific code smell detection patterns:
 * - Long function detection (Requirement 5.1)
 * - High complexity detection (Requirement 5.2)
 * - Duplicate code detection (Requirement 5.3)
 * - Too many parameters detection (Requirement 5.4)
 * - Deep nesting detection (Requirement 5.5)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { CodeSmellDetector } from './CodeSmellDetector';

describe('CodeSmellDetector - Unit Tests', () => {
  let analyzer: CodeSmellDetector;

  beforeEach(() => {
    analyzer = new CodeSmellDetector();
  });

  /**
   * Test long function detection (Requirement 5.1)
   * Functions exceeding 50 lines should be reported as info
   */
  describe('Long Function Detection', () => {
    it('should detect JavaScript function exceeding 50 lines', async () => {
      const code = `function processData() {
${Array.from({ length: 60 }, (_, i) => `  console.log('Line ${i + 1}');`).join('\n')}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const longFunctionDiagnostic = diagnostics.find(d => d.code === 'long-function');
      expect(longFunctionDiagnostic).toBeDefined();
      expect(longFunctionDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
      expect(longFunctionDiagnostic?.message).toContain('processData');
      expect(longFunctionDiagnostic?.message).toMatch(/\d+\s+lines/);
    });

    it('should detect TypeScript arrow function exceeding 50 lines', async () => {
      const code = `const handleRequest = async (req, res) => {
${Array.from({ length: 60 }, (_, i) => `  await processStep${i}();`).join('\n')}
};`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.ts',
        content: code,
        languageId: 'typescript',
        config: { enabled: true, severity: {} }
      });

      const longFunctionDiagnostic = diagnostics.find(d => d.code === 'long-function');
      expect(longFunctionDiagnostic).toBeDefined();
      expect(longFunctionDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
      expect(longFunctionDiagnostic?.message).toContain('handleRequest');
    });

    it('should detect Python function exceeding 50 lines', async () => {
      const code = `def calculate_result():
${Array.from({ length: 60 }, (_, i) => `    print('Line ${i + 1}')`).join('\n')}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });

      const longFunctionDiagnostic = diagnostics.find(d => d.code === 'long-function');
      expect(longFunctionDiagnostic).toBeDefined();
      expect(longFunctionDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
      expect(longFunctionDiagnostic?.message).toContain('calculate_result');
    });

    it('should NOT detect function with exactly 50 lines', async () => {
      const code = `function test() {
${Array.from({ length: 48 }, (_, i) => `  console.log('Line ${i + 1}');`).join('\n')}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const longFunctionDiagnostics = diagnostics.filter(d => d.code === 'long-function');
      expect(longFunctionDiagnostics).toHaveLength(0);
    });

    it('should NOT detect short function', async () => {
      const code = `function add(a, b) {
  return a + b;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const longFunctionDiagnostics = diagnostics.filter(d => d.code === 'long-function');
      expect(longFunctionDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Test high complexity detection (Requirement 5.2)
   * Cyclomatic complexity exceeding 10 should be reported as warning
   */
  describe('High Complexity Detection', () => {
    it('should detect high cyclomatic complexity in JavaScript', async () => {
      const code = `function validateInput(x) {
  let result = 0;
  if (x > 0) { result += 1; }
  if (x > 1) { result += 2; }
  if (x > 2) { result += 3; }
  if (x > 3) { result += 4; }
  if (x > 4) { result += 5; }
  if (x > 5) { result += 6; }
  if (x > 6) { result += 7; }
  if (x > 7) { result += 8; }
  if (x > 8) { result += 9; }
  if (x > 9) { result += 10; }
  if (x > 10) { result += 11; }
  return result;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const complexityDiagnostic = diagnostics.find(d => d.code === 'high-complexity');
      expect(complexityDiagnostic).toBeDefined();
      expect(complexityDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
      expect(complexityDiagnostic?.message).toContain('validateInput');
      expect(complexityDiagnostic?.message).toMatch(/complexity/i);
    });

    it('should detect high complexity with multiple decision types', async () => {
      const code = `function process(data) {
  if (data.valid) {
    for (let i = 0; i < data.length; i++) {
      if (data[i] > 0) {
        while (data[i] < 100) {
          data[i]++;
        }
      } else if (data[i] < 0) {
        data[i] = 0;
      }
    }
  } else if (data.empty) {
    return null;
  }
  
  switch (data.type) {
    case 'A':
      return 1;
    case 'B':
      return 2;
    case 'C':
      return 3;
  }
  
  return data.value && data.ready ? data.value : 0;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const complexityDiagnostic = diagnostics.find(d => d.code === 'high-complexity');
      expect(complexityDiagnostic).toBeDefined();
      expect(complexityDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    });

    it('should detect high complexity in Python', async () => {
      const code = `def validate_data(x):
    result = 0
    if x > 0:
        result += 1
    if x > 1:
        result += 2
    if x > 2:
        result += 3
    if x > 3:
        result += 4
    if x > 4:
        result += 5
    if x > 5:
        result += 6
    if x > 6:
        result += 7
    if x > 7:
        result += 8
    if x > 8:
        result += 9
    if x > 9:
        result += 10
    if x > 10:
        result += 11
    return result`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });

      const complexityDiagnostic = diagnostics.find(d => d.code === 'high-complexity');
      expect(complexityDiagnostic).toBeDefined();
      expect(complexityDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    });

    it('should NOT detect low complexity function', async () => {
      const code = `function isValid(value) {
  if (value > 0) {
    return true;
  }
  return false;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const complexityDiagnostics = diagnostics.filter(d => d.code === 'high-complexity');
      expect(complexityDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Test duplicate code detection (Requirement 5.3)
   * Duplicate blocks exceeding 6 lines should be reported as info
   */
  describe('Duplicate Code Detection', () => {
    it('should detect duplicate code blocks in JavaScript', async () => {
      const duplicateBlock = `  console.log('Processing step 1');
  console.log('Processing step 2');
  console.log('Processing step 3');
  console.log('Processing step 4');
  console.log('Processing step 5');
  console.log('Processing step 6');
  console.log('Processing step 7');`;

      const code = `function first() {
${duplicateBlock}
}

function second() {
${duplicateBlock}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const duplicateDiagnostics = diagnostics.filter(d => d.code === 'duplicate-code');
      expect(duplicateDiagnostics.length).toBeGreaterThan(0);
      expect(duplicateDiagnostics[0].severity).toBe(vscode.DiagnosticSeverity.Information);
      expect(duplicateDiagnostics[0].message).toMatch(/duplicate/i);
    });

    it('should detect duplicate code blocks in Python', async () => {
      const duplicateBlock = `    print('Step 1')
    print('Step 2')
    print('Step 3')
    print('Step 4')
    print('Step 5')
    print('Step 6')
    print('Step 7')`;

      const code = `def first():
${duplicateBlock}

def second():
${duplicateBlock}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });

      const duplicateDiagnostics = diagnostics.filter(d => d.code === 'duplicate-code');
      expect(duplicateDiagnostics.length).toBeGreaterThan(0);
      expect(duplicateDiagnostics[0].severity).toBe(vscode.DiagnosticSeverity.Information);
    });

    it('should NOT detect duplicate blocks smaller than 6 lines', async () => {
      const smallBlock = `  console.log('Step 1');
  console.log('Step 2');
  console.log('Step 3');
  console.log('Step 4');
  console.log('Step 5');`;

      const code = `function first() {
${smallBlock}
}

function second() {
${smallBlock}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const duplicateDiagnostics = diagnostics.filter(d => d.code === 'duplicate-code');
      expect(duplicateDiagnostics).toHaveLength(0);
    });

    it('should NOT detect similar but different code blocks', async () => {
      const code = `function first() {
  console.log('First step 1');
  console.log('First step 2');
  console.log('First step 3');
  console.log('First step 4');
  console.log('First step 5');
  console.log('First step 6');
  console.log('First step 7');
}

function second() {
  console.log('Second step 1');
  console.log('Second step 2');
  console.log('Second step 3');
  console.log('Second step 4');
  console.log('Second step 5');
  console.log('Second step 6');
  console.log('Second step 7');
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const duplicateDiagnostics = diagnostics.filter(d => d.code === 'duplicate-code');
      expect(duplicateDiagnostics).toHaveLength(0);
    });

    it('should handle files with no duplicate code', async () => {
      const code = `function unique1() {
  console.log('Unique 1');
}

function unique2() {
  console.log('Unique 2');
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const duplicateDiagnostics = diagnostics.filter(d => d.code === 'duplicate-code');
      expect(duplicateDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Test too many parameters detection (Requirement 5.4)
   * Functions with more than 5 parameters should be reported as info
   */
  describe('Too Many Parameters Detection', () => {
    it('should detect JavaScript function with more than 5 parameters', async () => {
      const code = `function processRequest(userId, sessionId, requestType, data, options, callback, context) {
  return callback(data);
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const paramDiagnostic = diagnostics.find(d => d.code === 'too-many-params');
      expect(paramDiagnostic).toBeDefined();
      expect(paramDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
      expect(paramDiagnostic?.message).toContain('processRequest');
      expect(paramDiagnostic?.message).toMatch(/\d+\s+parameter/i);
    });

    it('should detect TypeScript arrow function with more than 5 parameters', async () => {
      const code = `const handleEvent = (event, target, source, timestamp, metadata, options) => {
  return event.process();
};`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.ts',
        content: code,
        languageId: 'typescript',
        config: { enabled: true, severity: {} }
      });

      const paramDiagnostic = diagnostics.find(d => d.code === 'too-many-params');
      expect(paramDiagnostic).toBeDefined();
      expect(paramDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
    });

    it('should detect Python function with more than 5 parameters', async () => {
      const code = `def calculate(a, b, c, d, e, f, g):
    return a + b + c + d + e + f + g`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });

      const paramDiagnostic = diagnostics.find(d => d.code === 'too-many-params');
      expect(paramDiagnostic).toBeDefined();
      expect(paramDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
    });

    it('should NOT detect function with exactly 5 parameters', async () => {
      const code = `function process(a, b, c, d, e) {
  return a + b + c + d + e;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const paramDiagnostics = diagnostics.filter(d => d.code === 'too-many-params');
      expect(paramDiagnostics).toHaveLength(0);
    });

    it('should NOT detect function with fewer than 5 parameters', async () => {
      const code = `function add(a, b) {
  return a + b;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const paramDiagnostics = diagnostics.filter(d => d.code === 'too-many-params');
      expect(paramDiagnostics).toHaveLength(0);
    });

    it('should NOT detect function with no parameters', async () => {
      const code = `function initialize() {
  return true;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const paramDiagnostics = diagnostics.filter(d => d.code === 'too-many-params');
      expect(paramDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Test deep nesting detection (Requirement 5.5)
   * Nesting depth exceeding 4 levels should be reported as warning
   */
  describe('Deep Nesting Detection', () => {
    it('should detect deep nesting in JavaScript (5 levels)', async () => {
      const code = `function processData() {
  if (condition1) {
    if (condition2) {
      if (condition3) {
        if (condition4) {
          if (condition5) {
            console.log('Deeply nested');
          }
        }
      }
    }
  }
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const nestingDiagnostic = diagnostics.find(d => d.code === 'deep-nesting');
      expect(nestingDiagnostic).toBeDefined();
      expect(nestingDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
      expect(nestingDiagnostic?.message).toMatch(/nesting/i);
    });

    it('should detect deep nesting with mixed control structures', async () => {
      const code = `function validate(data) {
  if (data) {
    for (let i = 0; i < data.length; i++) {
      if (data[i].valid) {
        while (data[i].processing) {
          if (data[i].ready) {
            console.log('Processing');
          }
        }
      }
    }
  }
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const nestingDiagnostic = diagnostics.find(d => d.code === 'deep-nesting');
      expect(nestingDiagnostic).toBeDefined();
      expect(nestingDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    });

    it('should detect deep nesting in Python', async () => {
      const code = `def process_data():
    if condition1:
        if condition2:
            if condition3:
                if condition4:
                    if condition5:
                        print('Deeply nested')`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });

      const nestingDiagnostic = diagnostics.find(d => d.code === 'deep-nesting');
      expect(nestingDiagnostic).toBeDefined();
      expect(nestingDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    });

    it('should NOT detect nesting at exactly 4 levels', async () => {
      const code = `function test() {
  if (a) {
    if (b) {
      if (c) {
        if (d) {
          console.log('4 levels');
        }
      }
    }
  }
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const nestingDiagnostics = diagnostics.filter(d => d.code === 'deep-nesting');
      expect(nestingDiagnostics).toHaveLength(0);
    });

    it('should NOT detect shallow nesting', async () => {
      const code = `function validate(input) {
  if (input) {
    if (input.length > 0) {
      return true;
    }
  }
  return false;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const nestingDiagnostics = diagnostics.filter(d => d.code === 'deep-nesting');
      expect(nestingDiagnostics).toHaveLength(0);
    });

    it('should NOT detect flat code with no nesting', async () => {
      const code = `function process() {
  console.log('Step 1');
  console.log('Step 2');
  console.log('Step 3');
  return true;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const nestingDiagnostics = diagnostics.filter(d => d.code === 'deep-nesting');
      expect(nestingDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Test edge cases and boundary conditions
   */
  describe('Edge Cases', () => {
    it('should handle empty file', async () => {
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: '',
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle file with only comments', async () => {
      const code = `// This is a comment
// Another comment
/* Multi-line
   comment */`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle file with no functions', async () => {
      const code = `const x = 1;
const y = 2;
const z = x + y;`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle unsupported language', async () => {
      const code = `function test() {
  console.log('test');
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.unsupported',
        content: code,
        languageId: 'unsupported',
        config: { enabled: true, severity: {} }
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle multiple code smells in same function', async () => {
      const code = `function complexFunction(a, b, c, d, e, f, g) {
${Array.from({ length: 60 }, (_, i) => `  if (a > ${i}) { console.log('Line ${i}'); }`).join('\n')}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      // Should detect multiple smells: long function, high complexity, too many params
      expect(diagnostics.length).toBeGreaterThan(1);
      
      const codes = diagnostics.map(d => d.code);
      expect(codes).toContain('long-function');
      expect(codes).toContain('high-complexity');
      expect(codes).toContain('too-many-params');
    });
  });

  /**
   * Test language-specific patterns
   */
  describe('Language-Specific Patterns', () => {
    it('should detect code smells in TypeScript', async () => {
      const code = `async function processRequest(req, res, next, options, config, logger) {
${Array.from({ length: 60 }, (_, i) => `  await step${i}();`).join('\n')}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.ts',
        content: code,
        languageId: 'typescript',
        config: { enabled: true, severity: {} }
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const codes = diagnostics.map(d => d.code);
      expect(codes).toContain('long-function');
      expect(codes).toContain('too-many-params');
    });

    it('should detect code smells in Java', async () => {
      const code = `public void processData(int a, int b, int c, int d, int e, int f) {
${Array.from({ length: 60 }, (_, i) => `  System.out.println("Line ${i}");`).join('\n')}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.java',
        content: code,
        languageId: 'java',
        config: { enabled: true, severity: {} }
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const codes = diagnostics.map(d => d.code);
      expect(codes).toContain('long-function');
      expect(codes).toContain('too-many-params');
    });

    it('should handle Python indentation-based nesting', async () => {
      const code = `def process():
    if a:
        if b:
            if c:
                if d:
                    if e:
                        print('deep')`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });

      const nestingDiagnostic = diagnostics.find(d => d.code === 'deep-nesting');
      expect(nestingDiagnostic).toBeDefined();
    });
  });

  /**
   * Test diagnostic message quality
   */
  describe('Diagnostic Messages', () => {
    it('should include function name in long function diagnostic', async () => {
      const code = `function mySpecialFunction() {
${Array.from({ length: 60 }, (_, i) => `  console.log('Line ${i}');`).join('\n')}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const longFunctionDiagnostic = diagnostics.find(d => d.code === 'long-function');
      expect(longFunctionDiagnostic?.message).toContain('mySpecialFunction');
    });

    it('should include threshold information in messages', async () => {
      const code = `function test(a, b, c, d, e, f) {
  return a;
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const paramDiagnostic = diagnostics.find(d => d.code === 'too-many-params');
      expect(paramDiagnostic?.message).toMatch(/threshold/i);
    });

    it('should provide actionable suggestions', async () => {
      const code = `function test() {
${Array.from({ length: 60 }, (_, i) => `  console.log('Line ${i}');`).join('\n')}
}`;

      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });

      const longFunctionDiagnostic = diagnostics.find(d => d.code === 'long-function');
      expect(longFunctionDiagnostic?.message).toMatch(/breaking|smaller|extract/i);
    });
  });
});
