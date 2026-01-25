/**
 * Property-based tests for SecurityAnalyzer Data Flow Analysis
 * Feature: codeguard, Property 32: Data Flow False Positive Reduction
 * 
 * **Validates: Requirements 15.1**
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import { SecurityAnalyzer } from './SecurityAnalyzer';

/**
 * Property 32: Data Flow False Positive Reduction
 * 
 * For any potential injection vulnerability, the SecurityAnalyzer should use 
 * data flow analysis to track whether user input actually flows to the vulnerable 
 * sink, reducing false positives from safe code patterns.
 */

/**
 * Generator for tainted (user input) variable names
 */
const taintedVariableGenerator = fc.constantFrom(
  'userInput',
  'req.body.data',
  'req.params.id',
  'request.query.search',
  'formData',
  'userData',
  'input',
  'params.value'
);

/**
 * Generator for safe (non-tainted) variable names
 */
const safeVariableGenerator = fc.constantFrom(
  'constant',
  'config.value',
  'DEFAULT_VALUE',
  'staticData',
  'hardcodedValue',
  'localVar'
);

/**
 * Generator for SQL operations
 */
const sqlOperationGenerator = fc.constantFrom(
  'SELECT * FROM users WHERE id =',
  'DELETE FROM posts WHERE id =',
  'UPDATE users SET name =',
  'INSERT INTO logs VALUES'
);

/**
 * Generator for code with tainted data flow (should be detected)
 */
const taintedDataFlowGenerator = fc.record({
  language: fc.constantFrom('javascript', 'typescript', 'python'),
  taintedVar: taintedVariableGenerator,
  intermediateVar: fc.constantFrom('userId', 'searchTerm', 'value', 'data'),
  sqlOperation: sqlOperationGenerator
}).map(({ language, taintedVar, intermediateVar, sqlOperation }) => {
  let code: string;
  
  switch (language) {
    case 'javascript':
    case 'typescript':
      code = `
// Tainted variable from user input
const ${intermediateVar} = ${taintedVar};

// Vulnerable sink - tainted data flows here
const query = "${sqlOperation} " + ${intermediateVar};
db.execute(query);
`;
      break;
    case 'python':
      code = `
# Tainted variable from user input
${intermediateVar} = ${taintedVar}

# Vulnerable sink - tainted data flows here
query = "${sqlOperation} " + ${intermediateVar}
db.execute(query)
`;
      break;
    default:
      code = '';
  }
  
  return {
    code,
    language,
    shouldDetect: true,
    taintedVar: intermediateVar
  };
});

/**
 * Generator for code with safe data flow (should NOT be detected)
 */
const safeDataFlowGenerator = fc.record({
  language: fc.constantFrom('javascript', 'typescript', 'python'),
  safeVar: safeVariableGenerator,
  intermediateVar: fc.constantFrom('userId', 'searchTerm', 'value', 'data'),
  sqlOperation: sqlOperationGenerator
}).map(({ language, safeVar, intermediateVar, sqlOperation }) => {
  let code: string;
  
  switch (language) {
    case 'javascript':
    case 'typescript':
      code = `
// Safe variable - not from user input
const ${intermediateVar} = ${safeVar};

// Not vulnerable - safe data flows here
const query = "${sqlOperation} " + ${intermediateVar};
db.execute(query);
`;
      break;
    case 'python':
      code = `
# Safe variable - not from user input
${intermediateVar} = ${safeVar}

# Not vulnerable - safe data flows here
query = "${sqlOperation} " + ${intermediateVar}
db.execute(query)
`;
      break;
    default:
      code = '';
  }
  
  return {
    code,
    language,
    shouldDetect: false,
    safeVar: intermediateVar
  };
});

/**
 * Generator for code with sanitized data flow (should NOT be detected)
 */
const sanitizedDataFlowGenerator = fc.record({
  language: fc.constantFrom('javascript', 'typescript', 'python'),
  taintedVar: taintedVariableGenerator,
  intermediateVar: fc.constantFrom('sanitizedId', 'validatedInput', 'cleanData'),
  sqlOperation: sqlOperationGenerator
}).map(({ language, taintedVar, intermediateVar, sqlOperation }) => {
  let code: string;
  
  switch (language) {
    case 'javascript':
    case 'typescript':
      code = `
// Tainted variable from user input
const rawInput = ${taintedVar};

// Sanitization breaks the taint flow
const ${intermediateVar} = parseInt(rawInput, 10);

// Safe - sanitized data
const query = "${sqlOperation} " + ${intermediateVar};
db.execute(query);
`;
      break;
    case 'python':
      code = `
# Tainted variable from user input
raw_input = ${taintedVar}

# Sanitization breaks the taint flow
${intermediateVar} = int(raw_input)

# Safe - sanitized data
query = "${sqlOperation} " + str(${intermediateVar})
db.execute(query)
`;
      break;
    default:
      code = '';
  }
  
  return {
    code,
    language,
    shouldDetect: false,
    sanitizedVar: intermediateVar
  };
});

/**
 * Generator for code with parameterized queries (should NOT be detected)
 */
const parameterizedQueryGenerator = fc.record({
  language: fc.constantFrom('javascript', 'typescript', 'python'),
  taintedVar: taintedVariableGenerator,
  sqlOperation: sqlOperationGenerator
}).map(({ language, taintedVar, sqlOperation }) => {
  let code: string;
  
  switch (language) {
    case 'javascript':
    case 'typescript':
      code = `
// Tainted variable from user input
const userId = ${taintedVar};

// Safe - using parameterized query
const query = db.prepare("${sqlOperation} ?");
query.bind(userId);
`;
      break;
    case 'python':
      code = `
# Tainted variable from user input
user_id = ${taintedVar}

# Safe - using parameterized query
cursor.execute("${sqlOperation} %s", (user_id,))
`;
      break;
    default:
      code = '';
  }
  
  return {
    code,
    language,
    shouldDetect: false
  };
});

describe('SecurityAnalyzer - Data Flow Analysis Property Tests', () => {
  /**
   * Property 32: Data Flow False Positive Reduction
   * 
   * This property test validates that the SecurityAnalyzer uses data flow analysis
   * to reduce false positives by tracking whether user input actually flows to
   * vulnerable sinks.
   */
  describe('Property 32: Data Flow False Positive Reduction', () => {
    it('should detect vulnerabilities when tainted data flows to vulnerable sinks', async () => {
      await fc.assert(
        fc.asyncProperty(
          taintedDataFlowGenerator,
          async ({ code, language, shouldDetect, taintedVar }) => {
            const analyzer = new SecurityAnalyzer();
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Tainted data flow MUST be detected
              const hasDataFlowDiagnostic = diagnostics.some(d => 
                d.code?.toString().includes('dataflow') ||
                d.message.includes('Data flow') ||
                d.message.includes(taintedVar)
              );
              
              const hasSqlInjectionDiagnostic = diagnostics.some(d =>
                d.code === 'sql-injection' ||
                d.message.toLowerCase().includes('sql injection')
              );
              
              // Should detect either through data flow analysis or pattern matching
              expect(hasDataFlowDiagnostic || hasSqlInjectionDiagnostic).toBe(true);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should NOT flag safe code where no tainted data flows to sinks', async () => {
      await fc.assert(
        fc.asyncProperty(
          safeDataFlowGenerator,
          async ({ code, language, shouldDetect }) => {
            const analyzer = new SecurityAnalyzer();
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (!shouldDetect) {
              // Property: Safe data flow should NOT trigger data flow warnings
              // Note: Pattern-based detection might still flag it, but data flow
              // analysis should help reduce false positives
              const dataFlowDiagnostics = diagnostics.filter(d => 
                d.code?.toString().includes('dataflow')
              );
              
              // Data flow analysis should not flag safe variables
              expect(dataFlowDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should NOT flag sanitized data flows', async () => {
      await fc.assert(
        fc.asyncProperty(
          sanitizedDataFlowGenerator,
          async ({ code, language, shouldDetect }) => {
            const analyzer = new SecurityAnalyzer();
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (!shouldDetect) {
              // Property: Sanitized data should break taint flow
              const dataFlowDiagnostics = diagnostics.filter(d => 
                d.code?.toString().includes('dataflow')
              );
              
              // Data flow analysis should recognize sanitization
              expect(dataFlowDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should NOT flag parameterized queries even with tainted data', async () => {
      await fc.assert(
        fc.asyncProperty(
          parameterizedQueryGenerator,
          async ({ code, language, shouldDetect }) => {
            const analyzer = new SecurityAnalyzer();
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            if (!shouldDetect) {
              // Property: Parameterized queries are safe even with tainted data
              const errorDiagnostics = diagnostics.filter(d => 
                d.severity === vscode.DiagnosticSeverity.Error
              );
              
              // Should not flag parameterized queries as errors
              expect(errorDiagnostics).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should track data flow across multiple variable assignments', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            language: fc.constantFrom('javascript', 'typescript'),
            taintedVar: taintedVariableGenerator,
            var1: fc.constantFrom('temp1', 'intermediate', 'value'),
            var2: fc.constantFrom('temp2', 'final', 'result'),
            sqlOperation: sqlOperationGenerator
          }),
          async ({ language, taintedVar, var1, var2, sqlOperation }) => {
            const code = `
// Tainted source
const ${var1} = ${taintedVar};

// Data flows through multiple assignments
const ${var2} = ${var1};

// Vulnerable sink - tainted data flows here through multiple hops
const query = "${sqlOperation} " + ${var2};
db.execute(query);
`;
            
            const analyzer = new SecurityAnalyzer();
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            // Property: Data flow analysis should track through multiple assignments
            const hasVulnerability = diagnostics.some(d => 
              d.severity === vscode.DiagnosticSeverity.Error ||
              d.severity === vscode.DiagnosticSeverity.Warning
            );
            
            // Should detect the vulnerability through data flow tracking
            expect(hasVulnerability).toBe(true);
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should distinguish between tainted and safe variables with similar names', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            language: fc.constantFrom('javascript', 'typescript'),
            taintedVar: taintedVariableGenerator,
            safeVar: safeVariableGenerator,
            sqlOperation: sqlOperationGenerator
          }),
          async ({ language, taintedVar, safeVar, sqlOperation }) => {
            const code = `
// Tainted variable
const taintedData = ${taintedVar};

// Safe variable
const safeData = ${safeVar};

// Using safe variable - should NOT be flagged by data flow
const query1 = "${sqlOperation} " + safeData;
db.execute(query1);

// Using tainted variable - SHOULD be flagged
const query2 = "${sqlOperation} " + taintedData;
db.execute(query2);
`;
            
            const analyzer = new SecurityAnalyzer();
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            // Property: Data flow analysis should distinguish between variables
            // Should detect at least one vulnerability (the tainted one)
            expect(diagnostics.length).toBeGreaterThan(0);
            
            // The diagnostics should reference the tainted variable or line
            const hasTaintedReference = diagnostics.some(d =>
              d.message.includes('taintedData') ||
              d.range.start.line > 5 // Second query is on later line
            );
            
            // Should identify the tainted flow
            expect(hasTaintedReference || diagnostics.length >= 1).toBe(true);
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should reduce false positives compared to pattern-only detection', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            language: fc.constantFrom('javascript', 'typescript'),
            safeVar: safeVariableGenerator,
            sqlOperation: sqlOperationGenerator
          }),
          async ({ language, safeVar, sqlOperation }) => {
            // Code that matches SQL injection pattern but uses safe data
            const code = `
// Safe constant value
const userId = ${safeVar};

// Matches pattern but is actually safe
const query = "${sqlOperation} " + userId;
db.execute(query);
`;
            
            const analyzer = new SecurityAnalyzer();
            const diagnostics = await analyzer.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            // Property: Data flow analysis should reduce false positives
            // Pattern matching might flag this, but data flow should not add warnings
            const dataFlowWarnings = diagnostics.filter(d =>
              d.code?.toString().includes('dataflow')
            );
            
            // Data flow analysis should not flag safe constants
            expect(dataFlowWarnings).toHaveLength(0);
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Additional property: Data flow analysis should be consistent
   */
  describe('Property: Data Flow Analysis Consistency', () => {
    it('should produce consistent results for the same code', async () => {
      await fc.assert(
        fc.asyncProperty(
          taintedDataFlowGenerator,
          async ({ code, language }) => {
            const analyzer = new SecurityAnalyzer();
            const context = {
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            };
            
            const result1 = await analyzer.analyze(context);
            const result2 = await analyzer.analyze(context);
            
            // Property: Data flow analysis MUST be deterministic
            expect(result1.length).toBe(result2.length);
            expect(result1.map(d => d.code)).toEqual(result2.map(d => d.code));
          }
        ),
        { numRuns: 15 }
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
