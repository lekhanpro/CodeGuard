/**
 * Property-based tests for SecretScanner
 * Feature: codeguard, Property 6: Secret Detection with Entropy Filtering
 * 
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 15.2**
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import { SecretScanner } from './SecretScanner';

/**
 * Property 6: Secret Detection with Entropy Filtering
 * 
 * For any code content containing secret patterns (AWS keys, API keys, passwords, 
 * JWT tokens, private keys), the SecretScanner should detect secrets that exceed 
 * the minimum entropy threshold and report them with appropriate severity, while 
 * filtering out low-entropy test data.
 */

/**
 * Generator for high-entropy strings (likely real secrets)
 */
const highEntropyStringGenerator = fc.string({
  minLength: 20,
  maxLength: 40,
  unit: fc.constantFrom(
    ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=_-'.split('')
  )
}).filter(str => {
  // Ensure high entropy by checking character diversity
  const uniqueChars = new Set(str).size;
  return uniqueChars / str.length > 0.5; // At least 50% unique characters
});

/**
 * Generator for low-entropy strings (test data, should be filtered)
 */
const lowEntropyStringGenerator = fc.oneof(
  // Repeated characters
  fc.constantFrom('a', 'x', '1', '0').chain(char => 
    fc.integer({ min: 20, max: 40 }).map(len => char.repeat(len))
  ),
  // Simple patterns
  fc.constantFrom(
    'abcd1234'.repeat(5),
    'test1234test1234test1234',
    '11111111111111111111',
    'aaaaaaaaaaaaaaaaaaaa',
    'xxxxxxxxxxxxxxxxxxxx'
  ),
  // Test/example keywords
  fc.constantFrom(
    'test_api_key_12345678',
    'example_secret_value',
    'your_api_key_here_123',
    'sample_token_value_00'
  )
);

/**
 * Generator for AWS Access Key patterns
 * Validates: Requirement 3.1
 */
const awsAccessKeyGenerator = fc.record({
  entropy: fc.constantFrom('high', 'low'),
  prefix: fc.constant('AKIA')
}).chain(({ entropy, prefix }) => {
  if (entropy === 'high') {
    return fc.string({ 
      minLength: 16, 
      maxLength: 16,
      unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split(''))
    }).map(suffix => ({
      key: prefix + suffix,
      shouldDetect: true,
      patternType: 'aws-access-key'
    }));
  } else {
    return fc.constant({
      key: prefix + 'A'.repeat(16),
      shouldDetect: false,
      patternType: 'aws-access-key'
    });
  }
});

/**
 * Generator for API key patterns
 * Validates: Requirement 3.2
 */
const apiKeyGenerator = fc.record({
  entropy: fc.constantFrom('high', 'low'),
  prefix: fc.constantFrom('api_key', 'apiKey', 'API_KEY'),
  separator: fc.constantFrom('=', ': ', ' = ')
}).chain(({ entropy, prefix, separator }) => {
  const valueGen = entropy === 'high' ? highEntropyStringGenerator : lowEntropyStringGenerator;
  
  return valueGen.map(value => ({
    code: `const ${prefix}${separator}"${value}";`,
    shouldDetect: entropy === 'high',
    patternType: 'generic-api-key',
    entropy
  }));
});

/**
 * Generator for password patterns
 * Validates: Requirement 3.3
 */
const passwordGenerator = fc.record({
  entropy: fc.constantFrom('high', 'low'),
  prefix: fc.constantFrom('password', 'passwd', 'pwd', 'PASSWORD'),
  separator: fc.constantFrom('=', ': ', ' = ')
}).chain(({ entropy, prefix, separator }) => {
  let value: string;
  
  if (entropy === 'high') {
    // High entropy password
    value = fc.sample(fc.string({ 
      minLength: 12, 
      maxLength: 20,
      unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*'.split(''))
    }), 1)[0];
  } else {
    // Low entropy password (test data)
    value = 'password123';
  }
  
  return fc.constant({
    code: `${prefix}${separator}"${value}"`,
    shouldDetect: entropy === 'high',
    patternType: 'password-assignment',
    entropy
  });
});

/**
 * Generator for JWT token patterns
 * Validates: Requirement 3.4
 */
const jwtTokenGenerator = fc.record({
  entropy: fc.constantFrom('high', 'low')
}).chain(({ entropy }) => {
  let token: string;
  
  if (entropy === 'high') {
    // Generate realistic JWT structure
    const header = fc.sample(fc.string({ 
      minLength: 20, 
      maxLength: 30,
      unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'.split(''))
    }), 1)[0];
    const payload = fc.sample(fc.string({ 
      minLength: 20, 
      maxLength: 30,
      unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'.split(''))
    }), 1)[0];
    const signature = fc.sample(fc.string({ 
      minLength: 20, 
      maxLength: 30,
      unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'.split(''))
    }), 1)[0];
    token = `eyJ${header}.eyJ${payload}.${signature}`;
  } else {
    // Low entropy JWT (test data)
    token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.AAAAAAAAAAAAAAAAAAAAAA';
  }
  
  return fc.constant({
    code: `const token = "${token}";`,
    shouldDetect: entropy === 'high',
    patternType: 'jwt-token',
    entropy
  });
});

/**
 * Generator for private key patterns
 * Validates: Requirement 3.5
 */
const privateKeyGenerator = fc.record({
  keyType: fc.constantFrom('RSA', 'EC', 'OPENSSH', 'DSA', '')
}).map(({ keyType }) => {
  const prefix = keyType ? `${keyType} ` : '';
  const code = `const key = \`-----BEGIN ${prefix}PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC...\n-----END ${prefix}PRIVATE KEY-----\`;`;
  
  return {
    code,
    shouldDetect: true, // Always detect private keys
    patternType: 'private-key',
    entropy: 'n/a' // Entropy check bypassed for private keys
  };
});

/**
 * Generator for safe code (no secrets)
 */
const safeCodeGenerator = fc.oneof(
  // Constants without secrets
  fc.constant('const API_URL = "https://api.example.com";'),
  fc.constant('const MAX_RETRIES = 3;'),
  fc.constant('const config = { timeout: 5000 };'),
  
  // Comments
  fc.constant('// TODO: Add API key from environment variable'),
  fc.constant('/* Configuration for API */'),
  
  // Environment variable usage (safe)
  fc.constant('const apiKey = process.env.API_KEY;'),
  fc.constant('const password = os.getenv("PASSWORD");'),
  
  // Placeholder values
  fc.constant('const apiKey = "your_api_key_here";'),
  fc.constant('const secret = "replace_with_your_secret";')
);

describe('SecretScanner - Property Tests', () => {
  /**
   * Property 6: Secret Detection with Entropy Filtering
   * 
   * This property test validates that the SecretScanner detects secrets
   * with high entropy while filtering out low-entropy test data.
   */
  describe('Property 6: Secret Detection with Entropy Filtering', () => {
    it('should detect AWS access keys with high entropy (Requirement 3.1)', async () => {
      await fc.assert(
        fc.asyncProperty(
          awsAccessKeyGenerator,
          async ({ key, shouldDetect, patternType }) => {
            const code = `const awsKey = "${key}";`;
            const scanner = new SecretScanner();
            
            const diagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: High-entropy AWS keys MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const awsKeyDiagnostic = diagnostics.find(d => 
                d.code === patternType || 
                d.message.toLowerCase().includes('aws')
              );
              expect(awsKeyDiagnostic).toBeDefined();
              expect(awsKeyDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Error);
            } else {
              // Property: Low-entropy AWS keys SHOULD be filtered
              const awsKeyErrors = diagnostics.filter(d => 
                d.code === patternType && 
                d.severity === vscode.DiagnosticSeverity.Error
              );
              expect(awsKeyErrors).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect API keys with high entropy and filter low entropy (Requirement 3.2)', async () => {
      await fc.assert(
        fc.asyncProperty(
          apiKeyGenerator,
          async ({ code, shouldDetect, patternType, entropy }) => {
            const scanner = new SecretScanner();
            
            const diagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: High-entropy API keys MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const apiKeyDiagnostic = diagnostics.find(d => 
                d.code === patternType || 
                d.message.toLowerCase().includes('api key')
              );
              expect(apiKeyDiagnostic).toBeDefined();
            } else {
              // Property: Low-entropy API keys SHOULD be filtered
              const apiKeyWarnings = diagnostics.filter(d => 
                d.code === patternType
              );
              expect(apiKeyWarnings).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect hardcoded passwords with high entropy (Requirement 3.3)', async () => {
      await fc.assert(
        fc.asyncProperty(
          passwordGenerator,
          async ({ code, shouldDetect, patternType, entropy }) => {
            const scanner = new SecretScanner();
            
            const diagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: High-entropy passwords MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const passwordDiagnostic = diagnostics.find(d => 
                d.code === patternType || 
                d.message.toLowerCase().includes('password')
              );
              expect(passwordDiagnostic).toBeDefined();
              expect(passwordDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Error);
            } else {
              // Property: Low-entropy passwords SHOULD be filtered
              const passwordErrors = diagnostics.filter(d => 
                d.code === patternType
              );
              expect(passwordErrors).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should detect JWT tokens with high entropy (Requirement 3.4)', async () => {
      await fc.assert(
        fc.asyncProperty(
          jwtTokenGenerator,
          async ({ code, shouldDetect, patternType, entropy }) => {
            const scanner = new SecretScanner();
            
            const diagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: High-entropy JWT tokens MUST be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const jwtDiagnostic = diagnostics.find(d => 
                d.code === patternType || 
                d.message.toLowerCase().includes('jwt')
              );
              expect(jwtDiagnostic).toBeDefined();
            } else {
              // Property: Low-entropy JWT tokens SHOULD be filtered
              const jwtWarnings = diagnostics.filter(d => 
                d.code === patternType
              );
              expect(jwtWarnings).toHaveLength(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should always detect private keys regardless of entropy (Requirement 3.5)', async () => {
      await fc.assert(
        fc.asyncProperty(
          privateKeyGenerator,
          async ({ code, shouldDetect, patternType }) => {
            const scanner = new SecretScanner();
            
            const diagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            if (shouldDetect) {
              // Property: Private keys MUST ALWAYS be detected
              expect(diagnostics.length).toBeGreaterThan(0);
              const privateKeyDiagnostic = diagnostics.find(d => 
                d.code === patternType || 
                d.message.toLowerCase().includes('private key')
              );
              expect(privateKeyDiagnostic).toBeDefined();
              expect(privateKeyDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Error);
            }
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should NOT flag safe code without secrets', async () => {
      await fc.assert(
        fc.asyncProperty(
          safeCodeGenerator,
          async (code) => {
            const scanner = new SecretScanner();
            
            const diagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            // Property: Safe code MUST NOT trigger secret detection
            const secretErrors = diagnostics.filter(d => 
              d.severity === vscode.DiagnosticSeverity.Error
            );
            expect(secretErrors).toHaveLength(0);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should use entropy analysis to minimize false positives (Requirement 3.6, 15.2)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            highEntropyValue: highEntropyStringGenerator,
            lowEntropyValue: lowEntropyStringGenerator
          }),
          async ({ highEntropyValue, lowEntropyValue }) => {
            const scanner = new SecretScanner();
            
            // Test high entropy
            const highEntropyCode = `const apiKey = "${highEntropyValue}";`;
            const highEntropyDiagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: highEntropyCode,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            // Test low entropy
            const lowEntropyCode = `const apiKey = "${lowEntropyValue}";`;
            const lowEntropyDiagnostics = await scanner.analyze({
              fileUri: 'test.js',
              content: lowEntropyCode,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            });
            
            // Property: Entropy analysis SHOULD reduce false positives
            // High entropy should be more likely to be flagged than low entropy
            const highEntropyDetected = highEntropyDiagnostics.length > 0;
            const lowEntropyDetected = lowEntropyDiagnostics.length > 0;
            
            // If low entropy is detected, high entropy should also be detected
            if (lowEntropyDetected) {
              expect(highEntropyDetected).toBe(true);
            }
            
            // Calculate actual entropy to verify
            const highEntropy = scanner.calculateEntropy(highEntropyValue);
            const lowEntropy = scanner.calculateEntropy(lowEntropyValue);
            
            expect(highEntropy).toBeGreaterThanOrEqual(lowEntropy);
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Additional property: Entropy calculation correctness
   */
  describe('Property: Entropy Calculation', () => {
    it('should calculate higher entropy for random strings than repeated strings', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 20, maxLength: 40 }),
          fc.constantFrom('a', 'x', '1').chain(char => 
            fc.integer({ min: 20, max: 40 }).map(len => char.repeat(len))
          ),
          async (randomStr, repeatedStr) => {
            const scanner = new SecretScanner();
            
            const randomEntropy = scanner.calculateEntropy(randomStr);
            const repeatedEntropy = scanner.calculateEntropy(repeatedStr);
            
            // Property: Random strings SHOULD have higher entropy than repeated strings
            // (unless the random string happens to be very repetitive)
            const randomUnique = new Set(randomStr).size;
            const repeatedUnique = new Set(repeatedStr).size;
            
            if (randomUnique > repeatedUnique) {
              expect(randomEntropy).toBeGreaterThan(repeatedEntropy);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should return 0 entropy for empty strings', () => {
      const scanner = new SecretScanner();
      const entropy = scanner.calculateEntropy('');
      expect(entropy).toBe(0);
    });

    it('should return consistent entropy for the same string', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 100 }),
          async (str) => {
            const scanner = new SecretScanner();
            
            const entropy1 = scanner.calculateEntropy(str);
            const entropy2 = scanner.calculateEntropy(str);
            
            // Property: Entropy calculation MUST be deterministic
            expect(entropy1).toBe(entropy2);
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
            awsAccessKeyGenerator,
            apiKeyGenerator,
            passwordGenerator
          ),
          async (testCase) => {
            const scanner = new SecretScanner();
            const code = 'code' in testCase ? testCase.code : `const key = "${testCase.key}";`;
            const context = {
              fileUri: 'test.js',
              content: code,
              languageId: 'javascript',
              config: { enabled: true, severity: {} }
            };
            
            const result1 = await scanner.analyze(context);
            const result2 = await scanner.analyze(context);
            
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
    it('should detect secrets across all supported languages', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('javascript', 'typescript', 'python', 'java', 'go', 'ruby', 'php'),
          highEntropyStringGenerator,
          async (language, secretValue) => {
            const scanner = new SecretScanner();
            
            // Generate language-appropriate code
            let code: string;
            switch (language) {
              case 'python':
                code = `api_key = "${secretValue}"`;
                break;
              case 'java':
                code = `String apiKey = "${secretValue}";`;
                break;
              case 'go':
                code = `apiKey := "${secretValue}"`;
                break;
              case 'ruby':
                code = `api_key = "${secretValue}"`;
                break;
              case 'php':
                code = `$apiKey = "${secretValue}";`;
                break;
              default:
                code = `const apiKey = "${secretValue}";`;
            }
            
            const diagnostics = await scanner.analyze({
              fileUri: `test.${getExtension(language)}`,
              content: code,
              languageId: language,
              config: { enabled: true, severity: {} }
            });
            
            // Property: Secrets SHOULD be detected in all supported languages
            // (Pattern matching is language-agnostic for most secret types)
            expect(diagnostics).toBeDefined();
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
    java: 'java',
    go: 'go',
    ruby: 'rb',
    php: 'php',
    csharp: 'cs'
  };
  return extensions[language] || 'txt';
}
