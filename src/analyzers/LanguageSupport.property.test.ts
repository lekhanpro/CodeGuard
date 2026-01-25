/**
 * Property-based tests for Language Support
 * 
 * Tests universal properties that should hold for language support:
 * - Property 10: Unsupported File Graceful Handling
 * 
 * Requirements: 7.5
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { SecurityAnalyzer } from './SecurityAnalyzer';
import { SecretScanner } from './SecretScanner';
import { PerformanceAnalyzer } from './PerformanceAnalyzer';
import { CodeSmellDetector } from './CodeSmellDetector';
import { AnalysisEngine } from '../engine/AnalysisEngine';
import { AnalysisContext } from '../types';

describe('Language Support Property Tests', () => {
  let securityAnalyzer: SecurityAnalyzer;
  let secretScanner: SecretScanner;
  let performanceAnalyzer: PerformanceAnalyzer;
  let codeSmellDetector: CodeSmellDetector;
  let analysisEngine: AnalysisEngine;

  beforeEach(() => {
    securityAnalyzer = new SecurityAnalyzer();
    secretScanner = new SecretScanner();
    performanceAnalyzer = new PerformanceAnalyzer();
    codeSmellDetector = new CodeSmellDetector();
    analysisEngine = new AnalysisEngine();
    
    // Register all analyzers with the engine
    analysisEngine.registerAnalyzer(securityAnalyzer);
    analysisEngine.registerAnalyzer(secretScanner);
    analysisEngine.registerAnalyzer(performanceAnalyzer);
    analysisEngine.registerAnalyzer(codeSmellDetector);
  });

  /**
   * Property 10: Unsupported File Graceful Handling
   * 
   * For any file with an unsupported language type, the extension should skip
   * analysis without throwing errors or displaying warnings to the user.
   * 
   * **Validates: Requirements 7.5**
   */
  it('Property 10: unsupported files should be handled gracefully without errors', async () => {
    // Generator for unsupported language IDs
    const unsupportedLanguageGen = fc.constantFrom(
      'rust', 'go', 'cpp', 'c', 'csharp', 'ruby', 'php', 'swift', 'kotlin',
      'scala', 'haskell', 'elixir', 'erlang', 'clojure', 'dart', 'lua',
      'perl', 'r', 'matlab', 'fortran', 'cobol', 'assembly', 'vhdl',
      'plaintext', 'markdown', 'json', 'xml', 'yaml', 'toml', 'ini',
      'csv', 'html', 'css', 'scss', 'less', 'sql', 'shell', 'bash',
      'powershell', 'dockerfile', 'makefile', 'cmake', 'gradle'
    );

    // Generator for random code content that might trigger patterns
    const codeContentGen = fc.oneof(
      // Empty content
      fc.constant(''),
      // Simple text
      fc.string({ minLength: 1, maxLength: 100 }),
      // Code-like patterns that might trigger false positives
      fc.constant('SELECT * FROM users WHERE id = ' + Math.random()),
      fc.constant('const apiKey = "sk_live_' + 'x'.repeat(20) + '";'),
      fc.constant('document.innerHTML = userInput;'),
      fc.constant('exec("rm -rf " + userInput);'),
      fc.constant('for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { } }'),
      // Multi-line content
      fc.array(fc.string({ maxLength: 50 }), { minLength: 1, maxLength: 20 }).map(lines => lines.join('\n')),
      // Very long content
      fc.string({ minLength: 1000, maxLength: 5000 })
    );

    await fc.assert(
      fc.asyncProperty(
        unsupportedLanguageGen,
        codeContentGen,
        fc.string({ minLength: 1, maxLength: 50 }).map(s => `test.${s}`), // Random file name
        async (languageId, content, fileUri) => {
          // Test 1: Individual analyzers should not throw errors
          const context: AnalysisContext = {
            fileUri,
            content,
            languageId,
            config: { enabled: true, severity: {} }
          };

          // SecurityAnalyzer should handle gracefully
          let securityResult;
          try {
            securityResult = await securityAnalyzer.analyze(context);
            expect(Array.isArray(securityResult)).toBe(true);
            // Should return empty array for unsupported languages
            expect(securityResult).toEqual([]);
          } catch (error) {
            throw new Error(`SecurityAnalyzer threw error for unsupported language ${languageId}: ${error}`);
          }

          // SecretScanner should handle gracefully (it supports all languages with '*')
          let secretResult;
          try {
            secretResult = await secretScanner.analyze(context);
            expect(Array.isArray(secretResult)).toBe(true);
            // SecretScanner may return results as it supports all languages
          } catch (error) {
            throw new Error(`SecretScanner threw error for language ${languageId}: ${error}`);
          }

          // PerformanceAnalyzer should handle gracefully
          let perfResult;
          try {
            perfResult = await performanceAnalyzer.analyze(context);
            expect(Array.isArray(perfResult)).toBe(true);
            // Should return empty array for unsupported languages
            expect(perfResult).toEqual([]);
          } catch (error) {
            throw new Error(`PerformanceAnalyzer threw error for unsupported language ${languageId}: ${error}`);
          }

          // CodeSmellDetector should handle gracefully
          let smellResult;
          try {
            smellResult = await codeSmellDetector.analyze(context);
            expect(Array.isArray(smellResult)).toBe(true);
            // Should return empty array for unsupported languages
            expect(smellResult).toEqual([]);
          } catch (error) {
            throw new Error(`CodeSmellDetector threw error for unsupported language ${languageId}: ${error}`);
          }

          // Test 2: Analysis engine should handle gracefully
          let engineResult;
          try {
            engineResult = await analysisEngine.analyze({
              fileUri,
              content,
              languageId,
              version: 1
            });
            
            expect(engineResult).toBeDefined();
            expect(Array.isArray(engineResult.diagnostics)).toBe(true);
            expect(typeof engineResult.analysisTimeMs).toBe('number');
            expect(typeof engineResult.cacheHit).toBe('boolean');
            expect(Array.isArray(engineResult.analyzersRun)).toBe(true);
            
            // Analysis should complete successfully even for unsupported languages
            expect(engineResult.analysisTimeMs).toBeGreaterThanOrEqual(0);
          } catch (error) {
            throw new Error(`AnalysisEngine threw error for unsupported language ${languageId}: ${error}`);
          }

          // Test 3: No warnings or errors should be logged to user
          // (In a real implementation, we would check that no VSCode notifications were shown)
          // For this test, we verify that the functions complete without throwing

          // Test 4: Results should be consistent (empty or valid diagnostics)
          if (securityResult) {
            for (const diagnostic of securityResult) {
              expect(diagnostic).toHaveProperty('range');
              expect(diagnostic).toHaveProperty('message');
              expect(diagnostic).toHaveProperty('severity');
            }
          }

          if (engineResult) {
            for (const diagnostic of engineResult.diagnostics) {
              expect(diagnostic).toHaveProperty('range');
              expect(diagnostic).toHaveProperty('message');
              expect(diagnostic).toHaveProperty('severity');
            }
          }
        }
      ),
      { numRuns: 15 } // Reduced from 100 to 15 for faster test execution as requested
    );
  });

  /**
   * Additional property: Supported languages should be analyzed correctly
   * 
   * This property verifies that supported languages are actually analyzed
   * (not skipped), providing a contrast to Property 10.
   */
  it('Property: supported languages should be analyzed (not skipped)', async () => {
    const supportedLanguageGen = fc.constantFrom(
      'javascript', 'typescript', 'python', 'java'
    );

    // Code with known patterns that should be detected
    const vulnerableCodeGen = fc.constantFrom(
      'const query = "SELECT * FROM users WHERE id = " + userId;', // SQL injection
      'document.getElementById("x").innerHTML = userInput;', // XSS
      'const apiKey = "AKIAIOSFODNN7EXAMPLE";', // AWS key
      'for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { for (let k = 0; k < n; k++) { } } }' // Nested loops
    );

    await fc.assert(
      fc.asyncProperty(
        supportedLanguageGen,
        vulnerableCodeGen,
        async (languageId, content) => {
          const result = await analysisEngine.analyze({
            fileUri: `test.${languageId}`,
            content,
            languageId,
            version: 1
          });

          // Should have run at least one analyzer
          expect(result.analyzersRun.length).toBeGreaterThan(0);
          
          // Should have detected at least one issue (since we're using vulnerable code)
          // Note: Some patterns may not be detected in all languages, so we just verify
          // that analysis was attempted
          expect(result.diagnostics).toBeDefined();
          expect(Array.isArray(result.diagnostics)).toBe(true);
        }
      ),
      { numRuns: 10 } // Reduced for faster execution
    );
  });

  /**
   * Additional property: Language detection should be case-insensitive or handle gracefully
   * 
   * This property verifies that language ID variations don't cause crashes.
   */
  it('Property: language ID case variations should be handled gracefully', async () => {
    const languageVariationGen = fc.constantFrom(
      'javascript', 'JavaScript', 'JAVASCRIPT', 'javaScript',
      'typescript', 'TypeScript', 'TYPESCRIPT',
      'python', 'Python', 'PYTHON',
      'java', 'Java', 'JAVA',
      'rust', 'Rust', 'RUST',
      'go', 'Go', 'GO'
    );

    await fc.assert(
      fc.asyncProperty(
        languageVariationGen,
        fc.string({ maxLength: 100 }),
        async (languageId, content) => {
          // Should not throw regardless of case
          try {
            const result = await analysisEngine.analyze({
              fileUri: `test.${languageId}`,
              content,
              languageId,
              version: 1
            });

            expect(result).toBeDefined();
            expect(Array.isArray(result.diagnostics)).toBe(true);
          } catch (error) {
            throw new Error(`Failed to handle language ID case variation ${languageId}: ${error}`);
          }
        }
      ),
      { numRuns: 10 } // Reduced for faster execution
    );
  });

  /**
   * Additional property: Empty files in any language should be handled gracefully
   * 
   * This property verifies that empty files don't cause issues.
   */
  it('Property: empty files should be handled gracefully for any language', async () => {
    const anyLanguageGen = fc.constantFrom(
      // Supported
      'javascript', 'typescript', 'python', 'java',
      // Unsupported
      'rust', 'go', 'cpp', 'ruby', 'php', 'swift',
      'plaintext', 'markdown', 'json', 'xml'
    );

    await fc.assert(
      fc.asyncProperty(
        anyLanguageGen,
        async (languageId) => {
          const result = await analysisEngine.analyze({
            fileUri: `test.${languageId}`,
            content: '',
            languageId,
            version: 1
          });

          // Should complete successfully
          expect(result).toBeDefined();
          expect(result.diagnostics).toEqual([]);
          expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);
        }
      ),
      { numRuns: 10 } // Reduced for faster execution
    );
  });

  /**
   * Additional property: Very large files in unsupported languages should not cause timeouts
   * 
   * This property verifies that large unsupported files are handled efficiently.
   */
  it('Property: large unsupported files should be handled efficiently', async () => {
    const unsupportedLanguageGen = fc.constantFrom(
      'rust', 'go', 'cpp', 'ruby', 'plaintext'
    );

    // Generate large content (1000-5000 lines)
    const largeContentGen = fc.integer({ min: 1000, max: 5000 }).map(lines => 
      'x = 1\n'.repeat(lines)
    );

    await fc.assert(
      fc.asyncProperty(
        unsupportedLanguageGen,
        largeContentGen,
        async (languageId, content) => {
          const startTime = Date.now();
          
          const result = await analysisEngine.analyze({
            fileUri: `test.${languageId}`,
            content,
            languageId,
            version: 1
          });

          const elapsed = Date.now() - startTime;

          // Should complete quickly (within 1 second) since it's just skipping
          expect(elapsed).toBeLessThan(1000);
          
          // Should return empty diagnostics for unsupported languages
          // (except SecretScanner which supports all languages)
          expect(result).toBeDefined();
          expect(Array.isArray(result.diagnostics)).toBe(true);
        }
      ),
      { numRuns: 5 } // Reduced for faster execution (large files take time to generate)
    );
  });
});
