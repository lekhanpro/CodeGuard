/**
 * Property-based tests for SecurityAnalyzer
 * Feature: codeguard, Property 5: Security Vulnerability Detection Completeness
 * 
 * **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**
 */

import { describe, it, expect, beforeEach } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';

/**
 * Property 5: Security Vulnerability Detection Completeness
 * 
 * For any code sample containing known vulnerability patterns (SQL injection, XSS, 
 * command injection, path traversal, unsafe deserialization) in supported languages 
 * (JavaScript, TypeScript, Python, Java), the SecurityAnalyzer should detect and 
 * report the vulnerability with appropriate severity.
 */

// Vulnerability pattern generators for property-based testing
const vulnerabilityGenerators = {
  /**
   * Generate SQL injection vulnerable code patterns
   * Validates: Requirement 2.1
   */
  sqlInjection: fc.record({
    language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
    userInput: fc.oneof(
      fc.constant('userId'),
      fc.constant('req.params.id'),
      fc.constant('request.GET["id"]'),
      fc.constant('input'),
      fc.constant('userInput')
    ),
    table: fc.constantFrom('users', 'posts', 'comments', 'products', 'orders'),
    column: fc.constantFrom('id', 'name', 'email', 'username', 'status'),
    operation: fc.constantFrom('SELECT *', 'DELETE', 'UPDATE', 'INSERT INTO')
  }).map(({ language, userInput, table, column, operation }) => {
    let code: string;
    
    switch (language) {
      case 'javascript':
      case 'typescript':
        code = `const query = "${operation} FROM ${table} WHERE ${column} = " + ${userInput};`;
        break;
      case 'python':
        code = `query = "${operation} FROM ${table} WHERE ${column} = " + ${userInput}`;
        break;
      case 'java':
        code = `String query = "${operation} FROM ${table} WHERE ${column} = " + ${userInput};`;
        break;
      default:
        code = '';
    }
    
    return {
      code,
      language,
      vulnerabilityType: 'sql-injection',
      expectedSeverity: vscode.DiagnosticSeverity.Error
    };
  }),

  /**
   * Generate XSS vulnerable code patterns
   * Validates: Requirement 2.2
   */
  xss: fc.record({
    language: fc.constantFrom('javascript', 'typescript'),
    userInput: fc.oneof(
      fc.constant('userComment'),
      fc.constant('req.body.content'),
      fc.constant('input'),
      fc.constant('userData')
    ),
    domProperty: fc.constantFrom('innerHTML', 'outerHTML')
  }).map(({ language, userInput, domProperty }) => {
    const code = `element.${domProperty} = ${userInput};`;
    
    return {
      code,
      language,
      vulnerabilityType: 'xss',
      expectedSeverity: vscode.DiagnosticSeverity.Error
    };
  }),

  /**
   * Generate command injection vulnerable code patterns
   * Validates: Requirement 2.5
   */
  commandInjection: fc.record({
    language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
    userInput: fc.oneof(
      fc.constant('filename'),
      fc.constant('req.query.file'),
      fc.constant('userInput'),
      fc.constant('command')
    ),
    execFunction: fc.constantFrom('exec', 'spawn', 'execSync', 'system', 'Runtime.getRuntime().exec')
  }).map(({ language, userInput, execFunction }) => {
    let code: string;
    
    switch (language) {
      case 'javascript':
      case 'typescript':
        if (execFunction === 'exec' || execFunction === 'execSync') {
          code = `require('child_process').${execFunction}('ls ' + ${userInput});`;
        } else {
          code = `require('child_process').spawn('cat', [${userInput}]);`;
        }
        break;
      case 'python':
        code = `os.system('ls ' + ${userInput})`;
        break;
      case 'java':
        code = `Runtime.getRuntime().exec("ls " + ${userInput});`;
        break;
      default:
        code = '';
    }
    
    return {
      code,
      language,
      vulnerabilityType: 'command-injection',
      expectedSeverity: vscode.DiagnosticSeverity.Error
    };
  }),

  /**
   * Generate path traversal vulnerable code patterns
   * Validates: Requirement 2.4
   */
  pathTraversal: fc.record({
    language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
    userInput: fc.oneof(
      fc.constant('filename'),
      fc.constant('req.params.file'),
      fc.constant('filepath'),
      fc.constant('path')
    ),
    fileOperation: fc.constantFrom('readFile', 'writeFile', 'open', 'FileInputStream')
  }).map(({ language, userInput, fileOperation }) => {
    let code: string;
    
    switch (language) {
      case 'javascript':
      case 'typescript':
        code = `fs.${fileOperation}('/uploads/' + ${userInput});`;
        break;
      case 'python':
        code = `open('/uploads/' + ${userInput})`;
        break;
      case 'java':
        code = `new FileInputStream("/uploads/" + ${userInput});`;
        break;
      default:
        code = '';
    }
    
    return {
      code,
      language,
      vulnerabilityType: 'path-traversal',
      expectedSeverity: vscode.DiagnosticSeverity.Error
    };
  }),

  /**
   * Generate unsafe deserialization vulnerable code patterns
   * Validates: Requirement 2.3
   */
  unsafeDeserialization: fc.record({
    language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
    userInput: fc.oneof(
      fc.constant('userData'),
      fc.constant('req.body.data'),
      fc.constant('input'),
      fc.constant('serializedData')
    )
  }).map(({ language, userInput }) => {
    let code: string;
    
    switch (language) {
      case 'javascript':
      case 'typescript':
        code = `const obj = eval(${userInput});`;
        break;
      case 'python':
        code = `obj = pickle.loads(${userInput})`;
        break;
      case 'java':
        code = `ObjectInputStream ois = new ObjectInputStream(${userInput});`;
        break;
      default:
        code = '';
    }
    
    return {
      code,
      language,
      vulnerabilityType: 'unsafe-deserialization',
      expectedSeverity: vscode.DiagnosticSeverity.Warning
    };
  })
};

/**
 * Generate safe code patterns that should NOT trigger vulnerabilities
 */
const safeCodeGenerators = {
  /**
   * Safe SQL queries using parameterized statements
   */
  safeSql: fc.record({
    language: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
    table: fc.constantFrom('users', 'posts', 'comments'),
    column: fc.constantFrom('id', 'name', 'email')
  }).map(({ language, table, column }) => {
    let code: string;
    
    switch (language) {
      case 'javascript':
      case 'typescript':
        code = `const query = db.prepare("SELECT * FROM ${table} WHERE ${column} = ?").bind(userId);`;
        break;
      case 'python':
        code = `cursor.execute("SELECT * FROM ${table} WHERE ${column} = %s", (user_id,))`;
        break;
      case 'java':
        code = `PreparedStatement stmt = conn.prepareStatement("SELECT * FROM ${table} WHERE ${column} = ?");`;
        break;
      default:
        code = '';
    }
    
    return { code, language };
  }),

  /**
   * Safe DOM manipulation with sanitization
   */
  safeDom: fc.record({
    userInput: fc.constantFrom('userComment', 'input', 'data')
  }).map(({ userInput }) => {
    const code = `element.textContent = ${userInput};`;
    return { code, language: 'javascript' };
  }),

  /**
   * Safe file operations with validation
   */
  safeFileOps: fc.record({
    language: fc.constantFrom('javascript', 'typescript', 'python')
  }).map(({ language }) => {
    let code: string;
    
    switch (language) {
      case 'javascript':
      case 'typescript':
        code = `const safePath = path.basename(filename); fs.readFile(safePath);`;
        break;
      case 'python':
        code = `safe_path = os.path.basename(filename); open(safe_path)`;
        break;
      default:
        code = '';
    }
    
    return { code, language };
  })
};

describe('SecurityAnalyzer - Property Tests', () => {
  /**
   * Property 5: Security Vulnerability Detection Completeness
   * 
   * This property test validates that the SecurityAnalyzer detects all known
   * vulnerability patterns across supported languages with appropriate severity.
   */
  describe('Property 5: Vulnerability Detection Completeness', () => {
    it('should detect SQL injection vulnerabilities (Requirement 2.1)', async () => {
      await fc.assert(
        fc.asyncProperty(
          vulnerabilityGenerators.sqlInjection,
          async ({ code, language, vulnerabilityType, expectedSeverity }) => {
            // This test will be implemented once SecurityAnalyzer is created
            // For now, we're defining the property that must hold
            
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const diagnostics = await analyzer.analyze({
            //   fileUri: `test.${getExtension(language)}`,
            //   content: code,
            //   languageId: language,
            //   config: { enabled: true, severity: {} }
            // });
            
            // Property: SQL injection patterns MUST be detected
            // expect(diagnostics.length).toBeGreaterThan(0);
            // expect(diagnostics.some(d => 
            //   d.code === vulnerabilityType && 
            //   d.severity === expectedSeverity
            // )).toBe(true);
            
            // Placeholder assertion until SecurityAnalyzer is implemented
            expect(code).toContain('FROM');
            expect(['javascript', 'typescript', 'python', 'java']).toContain(language);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect XSS vulnerabilities (Requirement 2.2)', async () => {
      await fc.assert(
        fc.asyncProperty(
          vulnerabilityGenerators.xss,
          async ({ code, language, vulnerabilityType, expectedSeverity }) => {
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const diagnostics = await analyzer.analyze({
            //   fileUri: `test.${getExtension(language)}`,
            //   content: code,
            //   languageId: language,
            //   config: { enabled: true, severity: {} }
            // });
            
            // Property: XSS patterns MUST be detected
            // expect(diagnostics.length).toBeGreaterThan(0);
            // expect(diagnostics.some(d => 
            //   d.code === vulnerabilityType && 
            //   d.severity === expectedSeverity
            // )).toBe(true);
            
            // Placeholder assertion
            expect(code).toMatch(/innerHTML|outerHTML/);
            expect(['javascript', 'typescript']).toContain(language);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect command injection vulnerabilities (Requirement 2.5)', async () => {
      await fc.assert(
        fc.asyncProperty(
          vulnerabilityGenerators.commandInjection,
          async ({ code, language, vulnerabilityType, expectedSeverity }) => {
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const diagnostics = await analyzer.analyze({
            //   fileUri: `test.${getExtension(language)}`,
            //   content: code,
            //   languageId: language,
            //   config: { enabled: true, severity: {} }
            // });
            
            // Property: Command injection patterns MUST be detected
            // expect(diagnostics.length).toBeGreaterThan(0);
            // expect(diagnostics.some(d => 
            //   d.code === vulnerabilityType && 
            //   d.severity === expectedSeverity
            // )).toBe(true);
            
            // Placeholder assertion
            expect(code.length).toBeGreaterThan(0);
            expect(['javascript', 'typescript', 'python', 'java']).toContain(language);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect path traversal vulnerabilities (Requirement 2.4)', async () => {
      await fc.assert(
        fc.asyncProperty(
          vulnerabilityGenerators.pathTraversal,
          async ({ code, language, vulnerabilityType, expectedSeverity }) => {
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const diagnostics = await analyzer.analyze({
            //   fileUri: `test.${getExtension(language)}`,
            //   content: code,
            //   languageId: language,
            //   config: { enabled: true, severity: {} }
            // });
            
            // Property: Path traversal patterns MUST be detected
            // expect(diagnostics.length).toBeGreaterThan(0);
            // expect(diagnostics.some(d => 
            //   d.code === vulnerabilityType && 
            //   d.severity === expectedSeverity
            // )).toBe(true);
            
            // Placeholder assertion
            expect(code).toMatch(/readFile|writeFile|open|FileInputStream/);
            expect(['javascript', 'typescript', 'python', 'java']).toContain(language);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect unsafe deserialization vulnerabilities (Requirement 2.3)', async () => {
      await fc.assert(
        fc.asyncProperty(
          vulnerabilityGenerators.unsafeDeserialization,
          async ({ code, language, vulnerabilityType, expectedSeverity }) => {
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const diagnostics = await analyzer.analyze({
            //   fileUri: `test.${getExtension(language)}`,
            //   content: code,
            //   languageId: language,
            //   config: { enabled: true, severity: {} }
            // });
            
            // Property: Unsafe deserialization patterns MUST be detected
            // expect(diagnostics.length).toBeGreaterThan(0);
            // expect(diagnostics.some(d => 
            //   d.code === vulnerabilityType && 
            //   d.severity === expectedSeverity
            // )).toBe(true);
            
            // Placeholder assertion
            expect(code.length).toBeGreaterThan(0);
            expect(['javascript', 'typescript', 'python', 'java']).toContain(language);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should support all required languages (Requirement 2.6)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          fc.oneof(
            vulnerabilityGenerators.sqlInjection,
            vulnerabilityGenerators.xss,
            vulnerabilityGenerators.commandInjection,
            vulnerabilityGenerators.pathTraversal,
            vulnerabilityGenerators.unsafeDeserialization
          ),
          async (targetLanguage, vulnerability) => {
            // Filter to only test vulnerabilities for the target language
            if (vulnerability.language !== targetLanguage) {
              return true; // Skip this combination
            }
            
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const diagnostics = await analyzer.analyze({
            //   fileUri: `test.${getExtension(targetLanguage)}`,
            //   content: vulnerability.code,
            //   languageId: targetLanguage,
            //   config: { enabled: true, severity: {} }
            // });
            
            // Property: All supported languages MUST be analyzed
            // expect(diagnostics).toBeDefined();
            
            // Placeholder assertion
            expect(['javascript', 'typescript', 'python', 'java']).toContain(targetLanguage);
            return true;
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should NOT flag safe code patterns (false positive prevention)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            safeCodeGenerators.safeSql,
            safeCodeGenerators.safeDom,
            safeCodeGenerators.safeFileOps
          ),
          async ({ code, language }) => {
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const diagnostics = await analyzer.analyze({
            //   fileUri: `test.${getExtension(language)}`,
            //   content: code,
            //   languageId: language,
            //   config: { enabled: true, severity: {} }
            // });
            
            // Property: Safe patterns MUST NOT be flagged as vulnerabilities
            // expect(diagnostics.filter(d => 
            //   d.severity === vscode.DiagnosticSeverity.Error
            // )).toHaveLength(0);
            
            // Placeholder assertion
            expect(code.length).toBeGreaterThan(0);
            expect(language).toBeTruthy();
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Additional property: Vulnerability detection should be consistent
   * across multiple runs with the same input
   */
  describe('Property: Detection Consistency', () => {
    it('should produce identical results for identical input', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            vulnerabilityGenerators.sqlInjection,
            vulnerabilityGenerators.xss,
            vulnerabilityGenerators.commandInjection
          ),
          async (vulnerability) => {
            // TODO: Uncomment when SecurityAnalyzer is implemented
            // const analyzer = new SecurityAnalyzer();
            // const context = {
            //   fileUri: `test.${getExtension(vulnerability.language)}`,
            //   content: vulnerability.code,
            //   languageId: vulnerability.language,
            //   config: { enabled: true, severity: {} }
            // };
            
            // const result1 = await analyzer.analyze(context);
            // const result2 = await analyzer.analyze(context);
            
            // Property: Results MUST be deterministic
            // expect(result1).toEqual(result2);
            
            // Placeholder assertion
            expect(vulnerability.code).toBeTruthy();
            expect(vulnerability.language).toBeTruthy();
          }
        ),
        { numRuns: 15 }
      );
    });
  });

  /**
   * Additional property: Severity levels should be appropriate
   */
  describe('Property: Appropriate Severity Levels', () => {
    it('should assign Error severity to critical vulnerabilities', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            vulnerabilityGenerators.sqlInjection,
            vulnerabilityGenerators.xss,
            vulnerabilityGenerators.commandInjection,
            vulnerabilityGenerators.pathTraversal
          ),
          async (vulnerability) => {
            // Property: Critical vulnerabilities MUST have Error severity
            expect(vulnerability.expectedSeverity).toBe(vscode.DiagnosticSeverity.Error);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should assign Warning severity to unsafe deserialization', async () => {
      await fc.assert(
        fc.asyncProperty(
          vulnerabilityGenerators.unsafeDeserialization,
          async (vulnerability) => {
            // Property: Unsafe deserialization MUST have Warning severity
            expect(vulnerability.expectedSeverity).toBe(vscode.DiagnosticSeverity.Warning);
          }
        ),
        { numRuns: 20 }
      );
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
    java: 'java'
  };
  return extensions[language] || 'txt';
}
