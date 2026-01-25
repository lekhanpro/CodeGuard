/**
 * Unit tests for PerformanceAnalyzer
 * 
 * Tests specific performance patterns and edge cases.
 * Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { PerformanceAnalyzer } from './PerformanceAnalyzer';
import { AnalysisContext } from '../types';

describe('PerformanceAnalyzer - Unit Tests', () => {
  let analyzer: PerformanceAnalyzer;
  let baseContext: Omit<AnalysisContext, 'content'>;

  beforeEach(() => {
    analyzer = new PerformanceAnalyzer();
    baseContext = {
      fileUri: 'test.js',
      languageId: 'javascript',
      config: { enabled: true, severity: {} }
    };
  });

  /**
   * Requirement 4.1: Nested Loop Detection (O(n³) or worse)
   */
  describe('Nested Loop Detection (Requirement 4.1)', () => {
    it('should detect O(n³) nested loops', async () => {
      const code = `
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            for (let k = 0; k < n; k++) {
              console.log(i, j, k);
            }
          }
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const nestedLoopDiagnostic = diagnostics.find(d => 
        d.code === 'nested-loops' || d.message.toLowerCase().includes('nested loop')
      );
      expect(nestedLoopDiagnostic).toBeDefined();
      expect(nestedLoopDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
      expect(nestedLoopDiagnostic?.message).toContain('O(n^3)');
    });

    it('should detect O(n⁴) nested loops', async () => {
      const code = `
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            for (let k = 0; k < n; k++) {
              for (let l = 0; l < n; l++) {
                console.log(i, j, k, l);
              }
            }
          }
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const nestedLoopDiagnostic = diagnostics.find(d => d.code === 'nested-loops');
      expect(nestedLoopDiagnostic).toBeDefined();
      expect(nestedLoopDiagnostic?.message).toContain('O(n^4)');
    });

    it('should NOT flag single loops', async () => {
      const code = `
        for (let i = 0; i < items.length; i++) {
          console.log(items[i]);
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      const nestedLoopDiagnostics = diagnostics.filter(d => d.code === 'nested-loops');
      expect(nestedLoopDiagnostics).toHaveLength(0);
    });

    it('should NOT flag O(n²) nested loops', async () => {
      const code = `
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            console.log(i, j);
          }
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      const nestedLoopDiagnostics = diagnostics.filter(d => d.code === 'nested-loops');
      expect(nestedLoopDiagnostics).toHaveLength(0);
    });

    it('should detect nested forEach loops', async () => {
      const code = `
        items.forEach(i => {
          items.forEach(j => {
            items.forEach(k => {
              console.log(i, j, k);
            });
          });
        });
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const nestedLoopDiagnostic = diagnostics.find(d => d.code === 'nested-loops');
      expect(nestedLoopDiagnostic).toBeDefined();
    });

    it('should detect nested while loops', async () => {
      const code = `
        while (i < n) {
          while (j < n) {
            while (k < n) {
              console.log(i, j, k);
              k++;
            }
            j++;
          }
          i++;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const nestedLoopDiagnostic = diagnostics.find(d => d.code === 'nested-loops');
      expect(nestedLoopDiagnostic).toBeDefined();
    });

    it('should detect nested loops in Python', async () => {
      const code = `
for i in range(n):
    for j in range(n):
        for k in range(n):
            print(i, j, k)
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'python',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const nestedLoopDiagnostic = diagnostics.find(d => d.code === 'nested-loops');
      expect(nestedLoopDiagnostic).toBeDefined();
    });
  });

  /**
   * Requirement 4.2: Blocking Operations in Async Contexts
   */
  describe('Blocking Operations Detection (Requirement 4.2)', () => {
    it('should detect fs.readFileSync in async function', async () => {
      const code = `
        async function readData() {
          const data = fs.readFileSync('file.txt', 'utf8');
          return data;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const blockingDiagnostic = diagnostics.find(d => 
        d.code === 'blocking-operation' || d.message.toLowerCase().includes('blocking')
      );
      expect(blockingDiagnostic).toBeDefined();
      expect(blockingDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
      expect(blockingDiagnostic?.message).toContain('fs.readFileSync');
    });

    it('should detect fs.writeFileSync in async function', async () => {
      const code = `
        async function writeData() {
          fs.writeFileSync('file.txt', 'data');
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const blockingDiagnostic = diagnostics.find(d => d.code === 'blocking-operation');
      expect(blockingDiagnostic).toBeDefined();
    });

    it('should detect child_process.execSync in async function', async () => {
      const code = `
        async function runCommand() {
          const result = child_process.execSync('ls -la');
          return result;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const blockingDiagnostic = diagnostics.find(d => d.code === 'blocking-operation');
      expect(blockingDiagnostic).toBeDefined();
    });

    it('should NOT flag blocking operations in non-async functions', async () => {
      const code = `
        function readData() {
          const data = fs.readFileSync('file.txt', 'utf8');
          return data;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      const blockingDiagnostics = diagnostics.filter(d => d.code === 'blocking-operation');
      expect(blockingDiagnostics).toHaveLength(0);
    });

    it('should detect blocking operations in async arrow functions', async () => {
      const code = `
        const readData = async () => {
          const data = fs.readFileSync('file.txt');
          return data;
        };
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const blockingDiagnostic = diagnostics.find(d => d.code === 'blocking-operation');
      expect(blockingDiagnostic).toBeDefined();
    });

    it('should suggest async alternatives', async () => {
      const code = `
        async function readData() {
          const data = fs.readFileSync('file.txt');
          return data;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      const blockingDiagnostic = diagnostics.find(d => d.code === 'blocking-operation');
      expect(blockingDiagnostic?.message).toMatch(/readFile|promises/i);
    });
  });

  /**
   * Requirement 4.3: Memory Leak Detection
   */
  describe('Memory Leak Detection (Requirement 4.3)', () => {
    it('should detect unclosed event listeners', async () => {
      const code = `
        function setupListener() {
          element.addEventListener('click', handleClick);
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const leakDiagnostic = diagnostics.find(d => 
        d.code === 'memory-leak' || d.message.toLowerCase().includes('memory leak')
      );
      expect(leakDiagnostic).toBeDefined();
      expect(leakDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Error);
    });

    it('should detect setInterval without clearInterval', async () => {
      const code = `
        function startTimer() {
          setInterval(() => {
            console.log('tick');
          }, 1000);
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const leakDiagnostic = diagnostics.find(d => d.code === 'memory-leak');
      expect(leakDiagnostic).toBeDefined();
      expect(leakDiagnostic?.message).toMatch(/setInterval|clearInterval/i);
    });

    it('should detect unclosed file streams', async () => {
      const code = `
        function readFile() {
          const stream = fs.createReadStream('file.txt');
          stream.on('data', chunk => console.log(chunk));
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const leakDiagnostic = diagnostics.find(d => d.code === 'memory-leak');
      expect(leakDiagnostic).toBeDefined();
    });

    it('should NOT flag event listeners with cleanup', async () => {
      const code = `
        function setupListener() {
          element.addEventListener('click', handleClick);
          return () => element.removeEventListener('click', handleClick);
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      const leakDiagnostics = diagnostics.filter(d => d.code === 'memory-leak');
      expect(leakDiagnostics).toHaveLength(0);
    });

    it('should NOT flag setInterval with clearInterval', async () => {
      const code = `
        function startTimer() {
          const intervalId = setInterval(() => {
            console.log('tick');
          }, 1000);
          
          setTimeout(() => {
            clearInterval(intervalId);
          }, 10000);
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      const leakDiagnostics = diagnostics.filter(d => d.code === 'memory-leak');
      expect(leakDiagnostics).toHaveLength(0);
    });

    it('should detect unclosed file handles in Python', async () => {
      const code = `
f = open('file.txt')
data = f.read()
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'python',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const leakDiagnostic = diagnostics.find(d => d.code === 'memory-leak');
      expect(leakDiagnostic).toBeDefined();
    });

    it('should NOT flag Python with statement', async () => {
      const code = `
with open('file.txt') as f:
    data = f.read()
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'python',
        content: code
      });

      const leakDiagnostics = diagnostics.filter(d => d.code === 'memory-leak');
      expect(leakDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Requirement 4.4: Inefficient String Concatenation
   */
  describe('Inefficient String Concatenation (Requirement 4.4)', () => {
    it('should detect string concatenation in for loop', async () => {
      const code = `
        let result = '';
        for (let i = 0; i < items.length; i++) {
          result += items[i];
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const stringDiagnostic = diagnostics.find(d => 
        d.code === 'inefficient-string' || d.message.toLowerCase().includes('string')
      );
      expect(stringDiagnostic).toBeDefined();
      expect(stringDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
    });

    it('should detect string concatenation in while loop', async () => {
      const code = `
        let result = '';
        let i = 0;
        while (i < items.length) {
          result += items[i];
          i++;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const stringDiagnostic = diagnostics.find(d => d.code === 'inefficient-string');
      expect(stringDiagnostic).toBeDefined();
    });

    it('should NOT flag string concatenation outside loops', async () => {
      const code = `
        let result = '';
        result += 'hello';
        result += 'world';
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      const stringDiagnostics = diagnostics.filter(d => d.code === 'inefficient-string');
      expect(stringDiagnostics).toHaveLength(0);
    });

    it('should detect string concatenation in Python loops', async () => {
      const code = `
result = ''
for item in items:
    result += item
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'python',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const stringDiagnostic = diagnostics.find(d => d.code === 'inefficient-string');
      expect(stringDiagnostic).toBeDefined();
    });

    it('should detect string concatenation in Java loops', async () => {
      const code = `
        String result = "";
        for (int i = 0; i < items.length; i++) {
          result += items[i];
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'java',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const stringDiagnostic = diagnostics.find(d => d.code === 'inefficient-string');
      expect(stringDiagnostic).toBeDefined();
      expect(stringDiagnostic?.message).toContain('StringBuilder');
    });
  });

  /**
   * Requirement 4.5: Unnecessary Re-computations
   */
  describe('Unnecessary Re-computations (Requirement 4.5)', () => {
    it('should detect object literal in render function', async () => {
      const code = `
        function MyComponent(props) {
          const config = { theme: 'dark', size: 'large' };
          return <div style={config}>Content</div>;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'typescript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const recomputeDiagnostic = diagnostics.find(d => 
        d.code === 'unnecessary-recomputation' || 
        d.message.toLowerCase().includes('re-render') ||
        d.message.toLowerCase().includes('re-computation')
      );
      expect(recomputeDiagnostic).toBeDefined();
      expect(recomputeDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Information);
    });

    it('should detect array literal in render function', async () => {
      const code = `
        function MyComponent() {
          const items = [1, 2, 3, 4, 5];
          return <List items={items} />;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'typescript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const recomputeDiagnostic = diagnostics.find(d => d.code === 'unnecessary-recomputation');
      expect(recomputeDiagnostic).toBeDefined();
    });

    it('should detect function creation in render', async () => {
      const code = `
        function MyComponent() {
          const handleClick = () => console.log('clicked');
          return <button onClick={handleClick}>Click</button>;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'typescript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const recomputeDiagnostic = diagnostics.find(d => d.code === 'unnecessary-recomputation');
      expect(recomputeDiagnostic).toBeDefined();
      expect(recomputeDiagnostic?.message).toMatch(/useCallback/i);
    });

    it('should detect array transformation in render', async () => {
      const code = `
        function MyComponent(props) {
          const items = props.data.map(x => x * 2);
          return <List items={items} />;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'typescript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const recomputeDiagnostic = diagnostics.find(d => d.code === 'unnecessary-recomputation');
      expect(recomputeDiagnostic).toBeDefined();
      expect(recomputeDiagnostic?.message).toMatch(/useMemo/i);
    });

    it('should NOT flag computations outside render functions', async () => {
      const code = `
        const config = { theme: 'dark', size: 'large' };
        const items = [1, 2, 3, 4, 5];
        const handleClick = () => console.log('clicked');
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'typescript',
        content: code
      });

      const recomputeDiagnostics = diagnostics.filter(d => d.code === 'unnecessary-recomputation');
      expect(recomputeDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Edge Cases
   */
  describe('Edge Cases', () => {
    it('should handle empty file', async () => {
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: ''
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle file with only comments', async () => {
      const code = `
        // This is a comment
        /* This is a block comment */
        // TODO: Optimize this code
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle multiple performance issues in one file', async () => {
      const code = `
        async function processData() {
          // Blocking operation
          const data = fs.readFileSync('file.txt');
          
          // Nested loops
          for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
              for (let k = 0; k < n; k++) {
                console.log(i, j, k);
              }
            }
          }
          
          // Memory leak
          element.addEventListener('click', handler);
          
          // Inefficient string concatenation
          let result = '';
          for (let i = 0; i < items.length; i++) {
            result += items[i];
          }
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThanOrEqual(4);
    });

    it('should handle very long lines', async () => {
      const longLine = 'for (let i = 0; i < ' + 'x'.repeat(10000) + '.length; i++) {}';
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        content: longLine
      });

      // Should not crash or hang
      expect(diagnostics).toBeDefined();
    });
  });

  /**
   * Multi-language Support
   */
  describe('Multi-language Support', () => {
    it('should detect performance issues in JavaScript', async () => {
      const code = `
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            for (let k = 0; k < n; k++) {
              console.log(i, j, k);
            }
          }
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'javascript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect performance issues in TypeScript', async () => {
      const code = `
        async function readData(): Promise<string> {
          const data = fs.readFileSync('file.txt', 'utf8');
          return data;
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'typescript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect performance issues in Python', async () => {
      const code = `
for i in range(n):
    for j in range(n):
        for k in range(n):
            print(i, j, k)
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'python',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect performance issues in Java', async () => {
      const code = `
        for (int i = 0; i < n; i++) {
          for (int j = 0; j < n; j++) {
            for (int k = 0; k < n; k++) {
              System.out.println(i + j + k);
            }
          }
        }
      `;
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'java',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should skip unsupported languages', async () => {
      const code = 'some code with performance issues';
      const diagnostics = await analyzer.analyze({
        ...baseContext,
        languageId: 'unsupported',
        content: code
      });

      expect(diagnostics).toHaveLength(0);
    });
  });
});
