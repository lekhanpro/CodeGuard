/**
 * Unit tests for SecretScanner
 * 
 * Tests specific secret patterns and edge cases.
 * Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { SecretScanner } from './SecretScanner';
import { AnalysisContext } from '../types';

describe('SecretScanner - Unit Tests', () => {
  let scanner: SecretScanner;
  let baseContext: Omit<AnalysisContext, 'content'>;

  beforeEach(() => {
    scanner = new SecretScanner();
    baseContext = {
      fileUri: 'test.js',
      languageId: 'javascript',
      config: { enabled: true, severity: {} }
    };
  });

  /**
   * Requirement 3.1: AWS Access Key Detection
   */
  describe('AWS Access Key Detection (Requirement 3.1)', () => {
    it('should detect valid AWS access key pattern', async () => {
      const code = 'const awsKey = "AKIAIOSFODNN7EXAMPLE";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0].code).toBe('aws-access-key');
      expect(diagnostics[0].severity).toBe(vscode.DiagnosticSeverity.Error);
      expect(diagnostics[0].message).toContain('AWS Access Key');
    });

    it('should detect AWS key in different contexts', async () => {
      const code = `
        const config = {
          accessKeyId: "AKIAJ7Q2EXAMPLE12345",
          region: "us-east-1"
        };
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const awsKeyDiagnostic = diagnostics.find(d => d.code === 'aws-access-key');
      expect(awsKeyDiagnostic).toBeDefined();
    });

    it('should NOT detect low-entropy AWS key pattern', async () => {
      const code = 'const awsKey = "AKIAAAAAAAAAAAAAAAA";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      // Low entropy should be filtered
      const awsKeyErrors = diagnostics.filter(d => d.code === 'aws-access-key');
      expect(awsKeyErrors).toHaveLength(0);
    });
  });

  /**
   * Requirement 3.2: Generic API Key Detection
   */
  describe('Generic API Key Detection (Requirement 3.2)', () => {
    it('should detect generic API key with high entropy', async () => {
      const code = 'const apiKey = "k3Jx9QpL2vRt7WmZ4nBc8YhD";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const apiKeyDiagnostic = diagnostics.find(d => 
        d.code === 'generic-api-key' || d.message.toLowerCase().includes('api key')
      );
      expect(apiKeyDiagnostic).toBeDefined();
      expect(apiKeyDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    });

    it('should detect API key with various naming conventions', async () => {
      const testCases = [
        'api_key = "k3Jx9QpL2vRt7WmZ4nBc8YhD"',
        'apiKey = "k3Jx9QpL2vRt7WmZ4nBc8YhD"',
        'API_KEY = "k3Jx9QpL2vRt7WmZ4nBc8YhD"',
        'api-key: "k3Jx9QpL2vRt7WmZ4nBc8YhD"'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        expect(diagnostics.length).toBeGreaterThan(0);
      }
    });

    it('should NOT detect test/placeholder API keys', async () => {
      const testCases = [
        'const apiKey = "your_api_key_here";',
        'const apiKey = "test_api_key_12345";',
        'const apiKey = "example_key_value";',
        'const apiKey = "replace_with_your_key";'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        // Should be filtered as test data
        const apiKeyDiagnostics = diagnostics.filter(d => 
          d.code === 'generic-api-key' && d.severity === vscode.DiagnosticSeverity.Warning
        );
        expect(apiKeyDiagnostics).toHaveLength(0);
      }
    });
  });

  /**
   * Requirement 3.3: Hardcoded Password Detection
   */
  describe('Hardcoded Password Detection (Requirement 3.3)', () => {
    it('should detect hardcoded password in plain text', async () => {
      const code = 'const password = "MySecretPass123!";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const passwordDiagnostic = diagnostics.find(d => 
        d.code === 'password-assignment' || d.message.toLowerCase().includes('password')
      );
      expect(passwordDiagnostic).toBeDefined();
      expect(passwordDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Error);
    });

    it('should detect password with various naming conventions', async () => {
      const testCases = [
        'password = "SecureP@ssw0rd123"',
        'passwd = "SecureP@ssw0rd123"',
        'pwd = "SecureP@ssw0rd123"',
        'PASSWORD = "SecureP@ssw0rd123"'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        expect(diagnostics.length).toBeGreaterThan(0);
      }
    });

    it('should NOT detect low-entropy passwords', async () => {
      const code = 'const password = "password123";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      // Low entropy password should be filtered
      const passwordErrors = diagnostics.filter(d => d.code === 'password-assignment');
      expect(passwordErrors).toHaveLength(0);
    });

    it('should NOT detect password from environment variable', async () => {
      const testCases = [
        'const password = process.env.PASSWORD;',
        'const password = os.getenv("PASSWORD");',
        'const password = System.getenv("PASSWORD");'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        // Environment variable usage is safe
        expect(diagnostics).toHaveLength(0);
      }
    });
  });

  /**
   * Requirement 3.4: JWT Token Detection
   */
  describe('JWT Token Detection (Requirement 3.4)', () => {
    it('should detect valid JWT token', async () => {
      const code = 'const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const jwtDiagnostic = diagnostics.find(d => 
        d.code === 'jwt-token' || d.message.toLowerCase().includes('jwt')
      );
      expect(jwtDiagnostic).toBeDefined();
      expect(jwtDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    });

    it('should detect JWT in authorization header', async () => {
      const code = `
        const headers = {
          Authorization: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"
        };
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const jwtDiagnostic = diagnostics.find(d => d.code === 'jwt-token');
      expect(jwtDiagnostic).toBeDefined();
    });

    it('should NOT detect low-entropy JWT tokens', async () => {
      const code = 'const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.AAAAAAAAAAAAAAAAAAAAAA";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      // Low entropy JWT should be filtered
      const jwtDiagnostics = diagnostics.filter(d => d.code === 'jwt-token');
      expect(jwtDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Requirement 3.5: Private Key Detection
   */
  describe('Private Key Detection (Requirement 3.5)', () => {
    it('should detect RSA private key', async () => {
      const code = `
        const privateKey = \`-----BEGIN RSA PRIVATE KEY-----
MIIEpAIBAAKCAQEA0Z3VS5JJcds3xfn/ygWyF0q3sdKvLfXqh9g8F7V7J0YfLAAA
-----END RSA PRIVATE KEY-----\`;
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const privateKeyDiagnostic = diagnostics.find(d => 
        d.code === 'private-key' || d.message.toLowerCase().includes('private key')
      );
      expect(privateKeyDiagnostic).toBeDefined();
      expect(privateKeyDiagnostic?.severity).toBe(vscode.DiagnosticSeverity.Error);
    });

    it('should detect EC private key', async () => {
      const code = `
        const key = \`-----BEGIN EC PRIVATE KEY-----
MHcCAQEEIIGlRHdL5cRTdCXXQvfqQzz0qQqQqQqQqQqQqQqQqQqQoAoGCCqGSM49
-----END EC PRIVATE KEY-----\`;
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const privateKeyDiagnostic = diagnostics.find(d => d.code === 'private-key');
      expect(privateKeyDiagnostic).toBeDefined();
    });

    it('should detect OPENSSH private key', async () => {
      const code = `
        const key = \`-----BEGIN OPENSSH PRIVATE KEY-----
b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAABFwAAAAdzc2gtcn
-----END OPENSSH PRIVATE KEY-----\`;
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const privateKeyDiagnostic = diagnostics.find(d => d.code === 'private-key');
      expect(privateKeyDiagnostic).toBeDefined();
    });

    it('should detect generic private key', async () => {
      const code = `
        const key = \`-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj
-----END PRIVATE KEY-----\`;
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const privateKeyDiagnostic = diagnostics.find(d => d.code === 'private-key');
      expect(privateKeyDiagnostic).toBeDefined();
    });
  });

  /**
   * Requirement 3.6: Entropy Analysis for False Positive Reduction
   */
  describe('Entropy Analysis (Requirement 3.6)', () => {
    it('should calculate entropy correctly', () => {
      // High entropy string (random characters)
      const highEntropyStr = 'aB3xK9mP2qL7nR5tY8wZ1vC4jF6hD0sG';
      const highEntropy = scanner.calculateEntropy(highEntropyStr);

      // Low entropy string (repeated characters)
      const lowEntropyStr = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      const lowEntropy = scanner.calculateEntropy(lowEntropyStr);

      expect(highEntropy).toBeGreaterThan(lowEntropy);
      expect(highEntropy).toBeGreaterThan(3.0);
      expect(lowEntropy).toBeLessThan(1.0);
    });

    it('should return 0 entropy for empty string', () => {
      const entropy = scanner.calculateEntropy('');
      expect(entropy).toBe(0);
    });

    it('should calculate maximum entropy for perfectly random string', () => {
      // String with all unique characters
      const uniqueStr = 'abcdefghijklmnopqrstuvwxyz0123456789';
      const entropy = scanner.calculateEntropy(uniqueStr);

      // Maximum entropy for this character set
      expect(entropy).toBeGreaterThan(5.0);
    });

    it('should filter secrets based on entropy threshold', async () => {
      // High entropy value
      const highEntropyCode = 'const apiKey = "xK9mP2qL7nR5tY8wZ1vC4jF6hD0sG3aB";';
      const highEntropyDiagnostics = await scanner.analyze({
        ...baseContext,
        content: highEntropyCode
      });

      // Low entropy value
      const lowEntropyCode = 'const apiKey = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";';
      const lowEntropyDiagnostics = await scanner.analyze({
        ...baseContext,
        content: lowEntropyCode
      });

      // High entropy should be detected
      expect(highEntropyDiagnostics.length).toBeGreaterThan(0);

      // Low entropy should be filtered
      expect(lowEntropyDiagnostics).toHaveLength(0);
    });
  });

  /**
   * Additional Secret Patterns
   */
  describe('Additional Secret Patterns', () => {
    it('should detect GitHub token', async () => {
      const code = 'const githubToken = "ghp_1234567890abcdefghijklmnopqrstuvwxyzAB";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const githubDiagnostic = diagnostics.find(d => 
        d.code === 'github-token' || d.message.toLowerCase().includes('github')
      );
      expect(githubDiagnostic).toBeDefined();
    });

    it('should detect Slack token', async () => {
      // Joined at run time so that repository secret scanners do not report this file.
      const code = `const slackToken = "${['xoxb', '123456789012', '210987654321', 'k3Jx9QpL2vRt7WmZ4nBc8YhD'].join('-')}";`;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const slackDiagnostic = diagnostics.find(d => 
        d.code === 'slack-token' || d.message.toLowerCase().includes('slack')
      );
      expect(slackDiagnostic).toBeDefined();
    });

    it('should detect Stripe API key', async () => {
      const code = `const stripeKey = "${['sk', 'live', 'k3Jx9QpL2vRt7WmZ4nBc8YhD'].join('_')}";`;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const stripeDiagnostic = diagnostics.find(d => 
        d.code === 'stripe-key' || d.message.toLowerCase().includes('stripe')
      );
      expect(stripeDiagnostic).toBeDefined();
    });

    it('should detect Google API key', async () => {
      const code = 'const googleKey = "AIzaSyDaGmWKa4JsXZ-HjGw7ISLn_3namBGewQe";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const googleDiagnostic = diagnostics.find(d => 
        d.code === 'google-api-key' || d.message.toLowerCase().includes('google')
      );
      expect(googleDiagnostic).toBeDefined();
    });

    it('should detect database connection string with password', async () => {
      const code = 'const dbUrl = "mongodb://user:MySecureP@ss123@localhost:27017/mydb";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
      const dbDiagnostic = diagnostics.find(d => 
        d.code === 'connection-string' || d.message.toLowerCase().includes('connection')
      );
      expect(dbDiagnostic).toBeDefined();
    });
  });

  /**
   * Edge Cases
   */
  describe('Edge Cases', () => {
    it('should handle empty file', async () => {
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: ''
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle file with only comments', async () => {
      const code = `
        // This is a comment
        /* This is a block comment */
        // TODO: Add API key from environment
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics).toHaveLength(0);
    });

    it('should handle multiple secrets in one file', async () => {
      const code = `
        const awsKey = "AKIAIOSFODNN7EXAMPLE";
        const apiKey = "k3Jx9QpL2vRt7WmZ4nBc8YhD";
        const password = "MySecretPass123!";
      `;
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThanOrEqual(3);
    });

    it('should handle secrets on same line', async () => {
      const code = 'const keys = { aws: "AKIAIOSFODNN7EXAMPLE", apiKey: "k3Jx9QpL2vRt7WmZ4nBc8YhD" };';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: code
      });

      expect(diagnostics.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle very long lines', async () => {
      const longLine = 'const data = "' + 'x'.repeat(10000) + '";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        content: longLine
      });

      // Should not crash or hang
      expect(diagnostics).toBeDefined();
    });
  });

  /**
   * Safe Patterns (Should NOT Detect)
   */
  describe('Safe Patterns', () => {
    it('should NOT detect environment variable usage', async () => {
      const testCases = [
        'const apiKey = process.env.API_KEY;',
        'const password = os.getenv("PASSWORD");',
        'const secret = System.getenv("SECRET");',
        'const token = ENV["TOKEN"];'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        expect(diagnostics).toHaveLength(0);
      }
    });

    it('should NOT detect configuration URLs without credentials', async () => {
      const testCases = [
        'const apiUrl = "https://api.example.com";',
        'const endpoint = "https://api.github.com/repos";',
        'const baseUrl = "http://localhost:3000";'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        expect(diagnostics).toHaveLength(0);
      }
    });

    it('should NOT detect placeholder values', async () => {
      const testCases = [
        'const apiKey = "your_api_key_here";',
        'const secret = "replace_with_your_secret";',
        'const password = "insert_password_here";',
        'const token = "your-token-here";'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        // Placeholders should be filtered
        const secretErrors = diagnostics.filter(d => 
          d.severity === vscode.DiagnosticSeverity.Error
        );
        expect(secretErrors).toHaveLength(0);
      }
    });

    it('should NOT detect test keys', async () => {
      const testCases = [
        'const apiKey = "placeholder-test-key-value";',
        'const key = "test_api_key_value";',
        'const secret = "example_secret_for_testing";'
      ];

      for (const code of testCases) {
        const diagnostics = await scanner.analyze({
          ...baseContext,
          content: code
        });

        // Test keys should be filtered
        const secretErrors = diagnostics.filter(d => 
          d.severity === vscode.DiagnosticSeverity.Error
        );
        expect(secretErrors).toHaveLength(0);
      }
    });
  });

  /**
   * Multi-language Support
   */
  describe('Multi-language Support', () => {
    it('should detect secrets in JavaScript', async () => {
      const code = 'const apiKey = "k3Jx9QpL2vRt7WmZ4nBc8YhD";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        languageId: 'javascript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect secrets in TypeScript', async () => {
      const code = 'const apiKey: string = "k3Jx9QpL2vRt7WmZ4nBc8YhD";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        languageId: 'typescript',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect secrets in Python', async () => {
      const code = 'api_key = "k3Jx9QpL2vRt7WmZ4nBc8YhD"';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        languageId: 'python',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should detect secrets in Java', async () => {
      const code = 'String apiKey = "k3Jx9QpL2vRt7WmZ4nBc8YhD";';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        languageId: 'java',
        content: code
      });

      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should skip unsupported languages', async () => {
      const code = 'some code with secrets';
      const diagnostics = await scanner.analyze({
        ...baseContext,
        languageId: 'unsupported',
        content: code
      });

      expect(diagnostics).toHaveLength(0);
    });
  });
});
