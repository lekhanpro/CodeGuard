/**
 * Language Support Integration Tests
 * 
 * Verifies that all analyzers correctly handle multiple programming languages
 * and gracefully handle unsupported file types.
 * 
 * Task 21.1: Verify language support
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SecurityAnalyzer } from './SecurityAnalyzer';
import { SecretScanner } from './SecretScanner';
import { PerformanceAnalyzer } from './PerformanceAnalyzer';
import { CodeSmellDetector } from './CodeSmellDetector';
import { AnalysisContext } from '../types';

describe('Language Support Integration Tests', () => {
  let securityAnalyzer: SecurityAnalyzer;
  let secretScanner: SecretScanner;
  let performanceAnalyzer: PerformanceAnalyzer;
  let codeSmellDetector: CodeSmellDetector;

  const baseContext: Omit<AnalysisContext, 'content' | 'languageId'> = {
    fileUri: 'test.js',
    config: { enabled: true, severity: {} }
  };

  beforeEach(() => {
    securityAnalyzer = new SecurityAnalyzer();
    secretScanner = new SecretScanner();
    performanceAnalyzer = new PerformanceAnalyzer();
    codeSmellDetector = new CodeSmellDetector();
  });

  /**
   * Requirement 7.1: JavaScript analysis with language-specific patterns
   */
  describe('JavaScript Language Support (Requirement 7.1)', () => {
    const languageId = 'javascript';

    it('should detect SQL injection in JavaScript', async () => {
      const code = `
        const userId = req.params.id;
        const query = "SELECT * FROM users WHERE id = " + userId;
        db.execute(query);
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'sql-injection')).toBe(true);
    });

    it('should detect XSS in JavaScript', async () => {
      const code = `
        const userInput = req.body.comment;
        document.getElementById('content').innerHTML = userInput;
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'xss-vulnerability')).toBe(true);
    });

    it('should detect command injection in JavaScript', async () => {
      const code = `
        const userCmd = req.query.cmd;
        exec("ls " + userCmd);
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'command-injection')).toBe(true);
    });

    it('should detect blocking operations in JavaScript', async () => {
      const code = `
        async function loadData() {
          const data = fs.readFileSync('data.txt', 'utf8');
          return data;
        }
      `;

      const diagnostics = await performanceAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'blocking-operation')).toBe(true);
    });

    it('should detect secrets in JavaScript', async () => {
      const code = `
        const apiKey = "sk-test-placeholder-key-value";
        const awsKey = "AKIAIOSFODNN7EXAMPLE";
      `;

      const diagnostics = await secretScanner.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect code smells in JavaScript', async () => {
      const code = `
        function processData(a, b, c, d, e, f, g) {
          if (a > 0) {
            if (b > 0) {
              if (c > 0) {
                if (d > 0) {
                  if (e > 0) {
                    return f + g;
                  }
                }
              }
            }
          }
          return 0;
        }
      `;

      const diagnostics = await codeSmellDetector.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'too-many-params' || d.code === 'deep-nesting')).toBe(true);
    });
  });

  /**
   * Requirement 7.2: TypeScript analysis with type-aware checks
   */
  describe('TypeScript Language Support (Requirement 7.2)', () => {
    const languageId = 'typescript';

    it('should detect SQL injection in TypeScript', async () => {
      const code = `
        function getUserById(id: string): Promise<User> {
          const query = \`SELECT * FROM users WHERE id = \${id}\`;
          return db.query(query);
        }
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.ts',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'sql-injection')).toBe(true);
    });

    it('should detect XSS in TypeScript', async () => {
      const code = `
        function renderComment(comment: string): void {
          const element = document.getElementById('comments');
          if (element) {
            element.innerHTML = comment;
          }
        }
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.ts',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'xss-vulnerability')).toBe(true);
    });

    it('should detect blocking operations in TypeScript', async () => {
      const code = `
        async function readConfig(): Promise<Config> {
          const content = fs.readFileSync('config.json', 'utf8');
          return JSON.parse(content);
        }
      `;

      const diagnostics = await performanceAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.ts',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'blocking-operation')).toBe(true);
    });

    it('should detect secrets in TypeScript', async () => {
      const code = `
        const config: Config = {
          apiKey: "sk-test-placeholder-key-value",
          awsAccessKey: "AKIAIOSFODNN7EXAMPLE"
        };
      `;

      const diagnostics = await secretScanner.analyze({
        ...baseContext,
        fileUri: 'test.ts',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect code smells in TypeScript', async () => {
      const code = `
        interface Options {
          a: number;
          b: number;
          c: number;
          d: number;
          e: number;
          f: number;
        }
        
        function complexFunction(opts: Options): number {
          if (opts.a > 0) {
            if (opts.b > 0) {
              if (opts.c > 0) {
                if (opts.d > 0) {
                  if (opts.e > 0) {
                    return opts.f;
                  }
                }
              }
            }
          }
          return 0;
        }
      `;

      const diagnostics = await codeSmellDetector.analyze({
        ...baseContext,
        fileUri: 'test.ts',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'deep-nesting')).toBe(true);
    });
  });

  /**
   * Requirement 7.3: Python analysis with language-specific patterns
   */
  describe('Python Language Support (Requirement 7.3)', () => {
    const languageId = 'python';

    it('should detect SQL injection in Python', async () => {
      const code = `
user_id = request.args.get('id')
query = "SELECT * FROM users WHERE id = " + user_id
cursor.execute(query)
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.py',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'sql-injection')).toBe(true);
    });

    it('should detect command injection in Python', async () => {
      const code = `
import os
user_input = request.form['command']
os.system("ls " + user_input)
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.py',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'command-injection')).toBe(true);
    });

    it('should detect path traversal in Python', async () => {
      const code = `
filename = request.args.get('file')
with open("/data/" + filename, 'r') as f:
    content = f.read()
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.py',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'path-traversal')).toBe(true);
    });

    it('should detect unsafe deserialization in Python', async () => {
      const code = `
import pickle
data = request.get_data()
obj = pickle.loads(data)
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.py',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'unsafe-deserialization')).toBe(true);
    });

    it('should detect secrets in Python', async () => {
      const code = `
API_KEY = "sk-test-placeholder-key-value"
AWS_ACCESS_KEY = "AKIAIOSFODNN7EXAMPLE"
password = "MySecretPassword123"
      `;

      const diagnostics = await secretScanner.analyze({
        ...baseContext,
        fileUri: 'test.py',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect code smells in Python', async () => {
      const code = `
def complex_function(a, b, c, d, e, f):
    if a > 0:
        if b > 0:
            if c > 0:
                if d > 0:
                    if e > 0:
                        return f
    return 0
      `;

      const diagnostics = await codeSmellDetector.analyze({
        ...baseContext,
        fileUri: 'test.py',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'too-many-params' || d.code === 'deep-nesting')).toBe(true);
    });

    it('should detect nested loops in Python', async () => {
      const code = `
def process_matrix(matrix):
    for i in range(len(matrix)):
        for j in range(len(matrix[i])):
            for k in range(len(matrix[i][j])):
                print(matrix[i][j][k])
      `;

      const diagnostics = await performanceAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.py',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'nested-loops')).toBe(true);
    });
  });

  /**
   * Requirement 7.4: Java analysis with language-specific patterns
   */
  describe('Java Language Support (Requirement 7.4)', () => {
    const languageId = 'java';

    it('should detect SQL injection in Java', async () => {
      const code = `
String userId = request.getParameter("id");
String query = "SELECT * FROM users WHERE id = " + userId;
Statement stmt = connection.createStatement();
ResultSet rs = stmt.executeQuery(query);
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'Test.java',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'sql-injection')).toBe(true);
    });

    it('should detect command injection in Java', async () => {
      const code = `
String userInput = request.getParameter("cmd");
Runtime.getRuntime().exec("ls " + userInput);
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'Test.java',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'command-injection')).toBe(true);
    });

    it('should detect path traversal in Java', async () => {
      const code = `
String filename = request.getParameter("file");
File file = new File("/data/" + filename);
FileInputStream fis = new FileInputStream(file);
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'Test.java',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'path-traversal')).toBe(true);
    });

    it('should detect unsafe deserialization in Java', async () => {
      const code = `
ObjectInputStream ois = new ObjectInputStream(inputStream);
Object obj = ois.readObject();
      `;

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'Test.java',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'unsafe-deserialization')).toBe(true);
    });

    it('should detect secrets in Java', async () => {
      const code = `
public class Config {
    private static final String API_KEY = "sk-test-placeholder-key-value";
    private static final String AWS_KEY = "AKIAIOSFODNN7EXAMPLE";
}
      `;

      const diagnostics = await secretScanner.analyze({
        ...baseContext,
        fileUri: 'Config.java',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect code smells in Java', async () => {
      const code = `
public int complexMethod(int a, int b, int c, int d, int e, int f) {
    if (a > 0) {
        if (b > 0) {
            if (c > 0) {
                if (d > 0) {
                    if (e > 0) {
                        return f;
                    }
                }
            }
        }
    }
    return 0;
}
      `;

      const diagnostics = await codeSmellDetector.analyze({
        ...baseContext,
        fileUri: 'Test.java',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'too-many-params' || d.code === 'deep-nesting')).toBe(true);
    });

    it('should detect nested loops in Java', async () => {
      const code = `
public void processMatrix(int[][][] matrix) {
    for (int i = 0; i < matrix.length; i++) {
        for (int j = 0; j < matrix[i].length; j++) {
            for (int k = 0; k < matrix[i][j].length; k++) {
                System.out.println(matrix[i][j][k]);
            }
        }
    }
}
      `;

      const diagnostics = await performanceAnalyzer.analyze({
        ...baseContext,
        fileUri: 'Test.java',
        languageId,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.some(d => d.code === 'nested-loops')).toBe(true);
    });
  });

  /**
   * Requirement 7.5: Graceful handling for unsupported file types
   */
  describe('Unsupported File Type Handling (Requirement 7.5)', () => {
    const unsupportedLanguages = [
      { id: 'rust', file: 'test.rs' },
      { id: 'go', file: 'test.go' },
      { id: 'cpp', file: 'test.cpp' },
      { id: 'csharp', file: 'test.cs' },
      { id: 'ruby', file: 'test.rb' },
      { id: 'php', file: 'test.php' },
      { id: 'swift', file: 'test.swift' },
      { id: 'kotlin', file: 'test.kt' },
      { id: 'plaintext', file: 'test.txt' },
      { id: 'markdown', file: 'test.md' },
      { id: 'json', file: 'test.json' },
      { id: 'xml', file: 'test.xml' }
    ];

    it('should gracefully skip SecurityAnalyzer for unsupported languages', async () => {
      for (const lang of unsupportedLanguages) {
        const code = `
          const query = "SELECT * FROM users WHERE id = " + userId;
          document.innerHTML = userInput;
        `;

        const diagnostics = await securityAnalyzer.analyze({
          ...baseContext,
          fileUri: lang.file,
          languageId: lang.id,
          content: code
        });

        // Should return empty array without errors
        expect(diagnostics).toEqual([]);
      }
    });

    it('should gracefully skip PerformanceAnalyzer for unsupported languages', async () => {
      for (const lang of unsupportedLanguages) {
        const code = `
          for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
              for (let k = 0; k < n; k++) {
                process(i, j, k);
              }
            }
          }
        `;

        const diagnostics = await performanceAnalyzer.analyze({
          ...baseContext,
          fileUri: lang.file,
          languageId: lang.id,
          content: code
        });

        // Should return empty array without errors
        expect(diagnostics).toEqual([]);
      }
    });

    it('should gracefully skip CodeSmellDetector for unsupported languages', async () => {
      for (const lang of unsupportedLanguages) {
        const code = `
          function test(a, b, c, d, e, f, g) {
            if (a) {
              if (b) {
                if (c) {
                  if (d) {
                    if (e) {
                      return f + g;
                    }
                  }
                }
              }
            }
          }
        `;

        const diagnostics = await codeSmellDetector.analyze({
          ...baseContext,
          fileUri: lang.file,
          languageId: lang.id,
          content: code
        });

        // Should return empty array without errors
        expect(diagnostics).toEqual([]);
      }
    });

    it('should not throw errors for unsupported languages', async () => {
      const code = 'some random code that might look like patterns';

      for (const lang of unsupportedLanguages) {
        // Test all analyzers - none should throw
        await expect(
          securityAnalyzer.analyze({
            ...baseContext,
            fileUri: lang.file,
            languageId: lang.id,
            content: code
          })
        ).resolves.not.toThrow();

        await expect(
          performanceAnalyzer.analyze({
            ...baseContext,
            fileUri: lang.file,
            languageId: lang.id,
            content: code
          })
        ).resolves.not.toThrow();

        await expect(
          codeSmellDetector.analyze({
            ...baseContext,
            fileUri: lang.file,
            languageId: lang.id,
            content: code
          })
        ).resolves.not.toThrow();

        await expect(
          secretScanner.analyze({
            ...baseContext,
            fileUri: lang.file,
            languageId: lang.id,
            content: code
          })
        ).resolves.not.toThrow();
      }
    });

    it('should handle empty files in unsupported languages', async () => {
      for (const lang of unsupportedLanguages) {
        const diagnostics = await securityAnalyzer.analyze({
          ...baseContext,
          fileUri: lang.file,
          languageId: lang.id,
          content: ''
        });

        expect(diagnostics).toEqual([]);
      }
    });

    it('should handle very large files in unsupported languages', async () => {
      const largeCode = 'x = 1\n'.repeat(10000);

      for (const lang of unsupportedLanguages.slice(0, 3)) { // Test subset for performance
        const diagnostics = await securityAnalyzer.analyze({
          ...baseContext,
          fileUri: lang.file,
          languageId: lang.id,
          content: largeCode
        });

        expect(diagnostics).toEqual([]);
      }
    });
  });

  /**
   * Cross-language consistency tests
   */
  describe('Cross-Language Consistency', () => {
    it('should detect similar SQL injection patterns across all supported languages', async () => {
      const patterns = {
        javascript: 'const query = "SELECT * FROM users WHERE id = " + userId;',
        typescript: 'const query: string = "SELECT * FROM users WHERE id = " + userId;',
        python: 'query = "SELECT * FROM users WHERE id = " + user_id',
        java: 'String query = "SELECT * FROM users WHERE id = " + userId;'
      };

      for (const [lang, code] of Object.entries(patterns)) {
        const diagnostics = await securityAnalyzer.analyze({
          ...baseContext,
          fileUri: `test.${lang}`,
          languageId: lang,
          content: code
        });

        expect(diagnostics.length).toBeGreaterThan(0);
        expect(diagnostics.some(d => d.code === 'sql-injection')).toBe(true);
      }
    });

    it('should detect similar secrets across all supported languages', async () => {
      const patterns = {
        javascript: 'const apiKey = "sk-test-placeholder-key-value";',
        typescript: 'const apiKey: string = "sk-test-placeholder-key-value";',
        python: 'api_key = "sk-test-placeholder-key-value"',
        java: 'String apiKey = "sk-test-placeholder-key-value";'
      };

      for (const [lang, code] of Object.entries(patterns)) {
        const diagnostics = await secretScanner.analyze({
          ...baseContext,
          fileUri: `test.${lang}`,
          languageId: lang,
          content: code
        });

        expect(diagnostics.length).toBeGreaterThan(0);
        expect(diagnostics.some(d => d.code === 'stripe-key' || d.code === 'generic-api-key')).toBe(true);
      }
    });

    it('should detect similar nested loops across all supported languages', async () => {
      const patterns = {
        javascript: `
          for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
              for (let k = 0; k < n; k++) {
                process(i, j, k);
              }
            }
          }
        `,
        typescript: `
          for (let i: number = 0; i < n; i++) {
            for (let j: number = 0; j < n; j++) {
              for (let k: number = 0; k < n; k++) {
                process(i, j, k);
              }
            }
          }
        `,
        python: `
          for i in range(n):
              for j in range(n):
                  for k in range(n):
                      process(i, j, k)
        `,
        java: `
          for (int i = 0; i < n; i++) {
              for (int j = 0; j < n; j++) {
                  for (int k = 0; k < n; k++) {
                      process(i, j, k);
                  }
              }
          }
        `
      };

      for (const [lang, code] of Object.entries(patterns)) {
        const diagnostics = await performanceAnalyzer.analyze({
          ...baseContext,
          fileUri: `test.${lang}`,
          languageId: lang,
          content: code
        });

        expect(diagnostics.length).toBeGreaterThan(0);
        expect(diagnostics.some(d => d.code === 'nested-loops')).toBe(true);
      }
    });
  });

  /**
   * Edge cases and boundary conditions
   */
  describe('Edge Cases', () => {
    it('should handle mixed language patterns gracefully', async () => {
      // Code that looks like multiple languages
      const code = `
        // JavaScript-like
        const query = "SELECT * FROM users WHERE id = " + userId;
        
        # Python-like comment
        query = "SELECT * FROM users WHERE id = " + user_id
        
        // Java-like
        String query = "SELECT * FROM users WHERE id = " + userId;
      `;

      // Should analyze based on specified language, not content
      const jsResult = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId: 'javascript',
        content: code
      });

      expect(jsResult.length).toBeGreaterThan(0);
    });

    it('should handle language ID case sensitivity', async () => {
      const code = 'const query = "SELECT * FROM users WHERE id = " + userId;';

      // Test with different cases
      const lowerResult = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId: 'javascript',
        content: code
      });

      const upperResult = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'test.js',
        languageId: 'JAVASCRIPT',
        content: code
      });

      // Should handle case-insensitive or return empty for unsupported case
      expect(Array.isArray(lowerResult)).toBe(true);
      expect(Array.isArray(upperResult)).toBe(true);
    });

    it('should handle files with no extension', async () => {
      const code = 'const query = "SELECT * FROM users WHERE id = " + userId;';

      const diagnostics = await securityAnalyzer.analyze({
        ...baseContext,
        fileUri: 'Makefile',
        languageId: 'makefile',
        content: code
      });

      // Should gracefully return empty array
      expect(diagnostics).toEqual([]);
    });
  });
});
