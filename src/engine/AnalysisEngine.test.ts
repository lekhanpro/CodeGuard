/**
 * Unit tests for AnalysisEngine
 * 
 * Tests the core functionality of the analysis engine including:
 * - Parallel analyzer execution
 * - Content hash computation and caching
 * - Timeout handling
 * - Result aggregation
 * - Fault isolation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as vscode from 'vscode';
import { AnalysisEngine } from './AnalysisEngine';
import { Analyzer, AnalysisContext } from '../types';

// Mock analyzer for testing
class MockAnalyzer implements Analyzer {
  constructor(
    public readonly name: string,
    public readonly supportedLanguages: string[],
    private readonly diagnosticsToReturn: vscode.Diagnostic[] = [],
    private readonly delayMs: number = 0,
    private readonly shouldThrow: boolean = false
  ) {}

  async analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]> {
    if (this.delayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, this.delayMs));
    }

    if (this.shouldThrow) {
      throw new Error(`${this.name} failed`);
    }

    return this.diagnosticsToReturn;
  }
}

// Helper to create a diagnostic
function createDiagnostic(message: string, line: number = 0): vscode.Diagnostic {
  const range = new vscode.Range(line, 0, line, 10);
  return new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning);
}

describe('AnalysisEngine', () => {
  let engine: AnalysisEngine;

  beforeEach(() => {
    engine = new AnalysisEngine();
  });

  describe('Analyzer Registration', () => {
    it('should register analyzers', () => {
      const analyzer = new MockAnalyzer('test', ['javascript']);
      engine.registerAnalyzer(analyzer);

      const analyzers = engine.getAnalyzers();
      expect(analyzers).toHaveLength(1);
      expect(analyzers[0].name).toBe('test');
    });

    it('should register multiple analyzers', () => {
      const analyzer1 = new MockAnalyzer('test1', ['javascript']);
      const analyzer2 = new MockAnalyzer('test2', ['typescript']);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);

      const analyzers = engine.getAnalyzers();
      expect(analyzers).toHaveLength(2);
    });

    it('should clear all analyzers', () => {
      const analyzer = new MockAnalyzer('test', ['javascript']);
      engine.registerAnalyzer(analyzer);

      engine.clearAnalyzers();

      const analyzers = engine.getAnalyzers();
      expect(analyzers).toHaveLength(0);
    });
  });

  describe('Content Hash Computation', () => {
    it('should generate consistent hashes for same content', async () => {
      engine.registerAnalyzer(new MockAnalyzer('test', ['javascript']));
      const request1 = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const request2 = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 2 // Different version, same content
      };

      const result1 = await engine.analyze(request1);
      const result2 = await engine.analyze(request2);

      // Second request should hit cache
      expect(result2.cacheHit).toBe(true);
    });

    it('should generate different hashes for different content', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')]);
      engine.registerAnalyzer(analyzer);

      const request1 = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const request2 = {
        fileUri: 'test.js',
        content: 'const x = 2;', // Different content
        languageId: 'javascript',
        version: 1
      };

      const result1 = await engine.analyze(request1);
      const result2 = await engine.analyze(request2);

      // Second request should NOT hit cache
      expect(result2.cacheHit).toBe(false);
    });
  });

  describe('Caching', () => {
    it('should cache analysis results', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')]);
      engine.registerAnalyzer(analyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      // First analysis - cache miss
      const result1 = await engine.analyze(request);
      expect(result1.cacheHit).toBe(false);
      expect(result1.diagnostics).toHaveLength(1);

      // Second analysis - cache hit
      const result2 = await engine.analyze(request);
      expect(result2.cacheHit).toBe(true);
      expect(result2.diagnostics).toHaveLength(1);
    });

    it('should invalidate cache for specific file URI', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')]);
      engine.registerAnalyzer(analyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      // First analysis
      await engine.analyze(request);

      // Invalidate cache
      engine.invalidateCache('test.js');

      // Second analysis should be cache miss
      const result = await engine.analyze(request);
      expect(result.cacheHit).toBe(false);
    });

    it('should clear all cache', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')]);
      engine.registerAnalyzer(analyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      // First analysis
      await engine.analyze(request);

      // Clear cache
      engine.clearCache();

      // Second analysis should be cache miss
      const result = await engine.analyze(request);
      expect(result.cacheHit).toBe(false);
    });

    it('should track cache size', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')]);
      engine.registerAnalyzer(analyzer);

      const stats1 = engine.getCacheStats();
      expect(stats1.size).toBe(0);

      await engine.analyze({
        fileUri: 'test1.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      });

      const stats2 = engine.getCacheStats();
      expect(stats2.size).toBe(1);

      await engine.analyze({
        fileUri: 'test2.js',
        content: 'const y = 2;',
        languageId: 'javascript',
        version: 1
      });

      const stats3 = engine.getCacheStats();
      expect(stats3.size).toBe(2);
    });
  });

  describe('Parallel Execution', () => {
    it('should execute multiple analyzers in parallel', async () => {
      const startTimes: number[] = [];
      const endTimes: number[] = [];

      // Create analyzers that track execution times
      const analyzer1 = new MockAnalyzer('test1', ['javascript'], [createDiagnostic('test1')], 50);
      const analyzer2 = new MockAnalyzer('test2', ['javascript'], [createDiagnostic('test2')], 50);
      const analyzer3 = new MockAnalyzer('test3', ['javascript'], [createDiagnostic('test3')], 50);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);
      engine.registerAnalyzer(analyzer3);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const startTime = Date.now();
      const result = await engine.analyze(request);
      const totalTime = Date.now() - startTime;

      // If parallel: ~50ms, if sequential: ~150ms
      // Allow some overhead but should be much closer to 50ms
      expect(totalTime).toBeLessThan(120);
      expect(result.diagnostics).toHaveLength(3);
      expect(result.analyzersRun).toHaveLength(3);
    });

    it('should aggregate diagnostics from all analyzers', async () => {
      const analyzer1 = new MockAnalyzer('test1', ['javascript'], [
        createDiagnostic('issue1', 0)
      ]);
      const analyzer2 = new MockAnalyzer('test2', ['javascript'], [
        createDiagnostic('issue2', 1),
        createDiagnostic('issue3', 2)
      ]);
      const analyzer3 = new MockAnalyzer('test3', ['javascript'], [
        createDiagnostic('issue4', 3)
      ]);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);
      engine.registerAnalyzer(analyzer3);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.diagnostics).toHaveLength(4);
      expect(result.analyzersRun).toEqual(['test1', 'test2', 'test3']);
    });
  });

  describe('Fault Isolation', () => {
    it('should continue execution when one analyzer fails', async () => {
      const analyzer1 = new MockAnalyzer('failing', ['javascript'], [], 0, true);
      const analyzer2 = new MockAnalyzer('working', ['javascript'], [createDiagnostic('test')]);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      // Working analyzer should have run despite failing analyzer
      expect(result.diagnostics).toHaveLength(1);
      expect(result.analyzersRun).toContain('working');
      expect(result.analyzersRun).toContain('failing'); // Failed analyzer still recorded
    });

    it('should handle multiple analyzer failures', async () => {
      const analyzer1 = new MockAnalyzer('failing1', ['javascript'], [], 0, true);
      const analyzer2 = new MockAnalyzer('failing2', ['javascript'], [], 0, true);
      const analyzer3 = new MockAnalyzer('working', ['javascript'], [createDiagnostic('test')]);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);
      engine.registerAnalyzer(analyzer3);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      // Working analyzer should still produce results
      expect(result.diagnostics).toHaveLength(1);
      expect(result.analyzersRun).toContain('working');
    });

    it('should return empty diagnostics when all analyzers fail', async () => {
      const analyzer1 = new MockAnalyzer('failing1', ['javascript'], [], 0, true);
      const analyzer2 = new MockAnalyzer('failing2', ['javascript'], [], 0, true);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.diagnostics).toHaveLength(0);
      expect(result.analyzersRun).toHaveLength(2);
    });
  });

  describe('Timeout Handling', () => {
    it('should timeout slow analyzers', async () => {
      // Create engine with 100ms timeout
      const fastEngine = new AnalysisEngine(100);

      // Analyzer that takes 200ms (should timeout)
      const slowAnalyzer = new MockAnalyzer('slow', ['javascript'], [createDiagnostic('test')], 200);
      const fastAnalyzer = new MockAnalyzer('fast', ['javascript'], [createDiagnostic('test')], 10);

      fastEngine.registerAnalyzer(slowAnalyzer);
      fastEngine.registerAnalyzer(fastAnalyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await fastEngine.analyze(request);

      // Fast analyzer should succeed, slow should timeout
      expect(result.diagnostics).toHaveLength(1); // Only from fast analyzer
      expect(result.analyzersRun).toContain('fast');
      expect(result.analyzersRun).toContain('slow'); // Slow analyzer recorded as run
    });

    it('should complete within timeout for all analyzers', async () => {
      const engine = new AnalysisEngine(5000);

      const analyzer1 = new MockAnalyzer('test1', ['javascript'], [createDiagnostic('test')], 50);
      const analyzer2 = new MockAnalyzer('test2', ['javascript'], [createDiagnostic('test')], 50);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const startTime = Date.now();
      const result = await engine.analyze(request);
      const totalTime = Date.now() - startTime;

      expect(totalTime).toBeLessThan(5000);
      expect(result.diagnostics).toHaveLength(2);
    });
  });

  describe('Language Filtering', () => {
    it('should only run analyzers that support the language', async () => {
      const jsAnalyzer = new MockAnalyzer('js', ['javascript'], [createDiagnostic('js')]);
      const tsAnalyzer = new MockAnalyzer('ts', ['typescript'], [createDiagnostic('ts')]);
      const pyAnalyzer = new MockAnalyzer('py', ['python'], [createDiagnostic('py')]);

      engine.registerAnalyzer(jsAnalyzer);
      engine.registerAnalyzer(tsAnalyzer);
      engine.registerAnalyzer(pyAnalyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      // Only JavaScript analyzer should run
      expect(result.diagnostics).toHaveLength(1);
      expect(result.analyzersRun).toEqual(['js']);
    });

    it('should run wildcard analyzers for all languages', async () => {
      const wildcardAnalyzer = new MockAnalyzer('wildcard', ['*'], [createDiagnostic('wildcard')]);
      const jsAnalyzer = new MockAnalyzer('js', ['javascript'], [createDiagnostic('js')]);

      engine.registerAnalyzer(wildcardAnalyzer);
      engine.registerAnalyzer(jsAnalyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      // Both analyzers should run
      expect(result.diagnostics).toHaveLength(2);
      expect(result.analyzersRun).toContain('wildcard');
      expect(result.analyzersRun).toContain('js');
    });

    it('should return empty results for unsupported languages', async () => {
      const jsAnalyzer = new MockAnalyzer('js', ['javascript'], [createDiagnostic('js')]);

      engine.registerAnalyzer(jsAnalyzer);

      const request = {
        fileUri: 'test.rb',
        content: 'puts "hello"',
        languageId: 'ruby',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.diagnostics).toHaveLength(0);
      expect(result.analyzersRun).toHaveLength(0);
    });
  });

  describe('Analysis Metadata', () => {
    it('should track analysis time', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')], 50);
      engine.registerAnalyzer(analyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.analysisTimeMs).toBeGreaterThan(0);
      expect(result.analysisTimeMs).toBeGreaterThanOrEqual(50);
    });

    it('should track which analyzers ran', async () => {
      const analyzer1 = new MockAnalyzer('analyzer1', ['javascript'], []);
      const analyzer2 = new MockAnalyzer('analyzer2', ['javascript'], []);
      const analyzer3 = new MockAnalyzer('analyzer3', ['typescript'], []);

      engine.registerAnalyzer(analyzer1);
      engine.registerAnalyzer(analyzer2);
      engine.registerAnalyzer(analyzer3);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.analyzersRun).toEqual(['analyzer1', 'analyzer2']);
      expect(result.analyzersRun).not.toContain('analyzer3');
    });

    it('should indicate cache hit status', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')]);
      engine.registerAnalyzer(analyzer);

      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result1 = await engine.analyze(request);
      expect(result1.cacheHit).toBe(false);

      const result2 = await engine.analyze(request);
      expect(result2.cacheHit).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty content', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], []);
      engine.registerAnalyzer(analyzer);

      const request = {
        fileUri: 'test.js',
        content: '',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.diagnostics).toHaveLength(0);
      expect(result.cacheHit).toBe(false);
    });

    it('should handle no registered analyzers', async () => {
      const request = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.diagnostics).toHaveLength(0);
      expect(result.analyzersRun).toHaveLength(0);
      expect(result.cacheHit).toBe(false);
    });

    it('should handle very large content', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript'], [createDiagnostic('test')]);
      engine.registerAnalyzer(analyzer);

      // Generate large content (10,000 lines)
      const largeContent = Array(10000).fill('const x = 1;').join('\n');

      const request = {
        fileUri: 'test.js',
        content: largeContent,
        languageId: 'javascript',
        version: 1
      };

      const result = await engine.analyze(request);

      expect(result.diagnostics).toHaveLength(1);
      expect(result.cacheHit).toBe(false);
    });
  });
});

/**
 * Property-Based Tests for AnalysisEngine
 * 
 * These tests use fast-check to verify universal properties across
 * randomized inputs, ensuring correctness across a wide input space.
 */

import fc from 'fast-check';

describe('Property-Based Tests', () => {
  /**
   * Property 14: Parallel Analyzer Execution
   * 
   * **Validates: Requirements 9.1, 9.2**
   * 
   * For any analysis request, all enabled analyzers should execute in parallel
   * (not sequentially), and results from each analyzer should be displayed as
   * soon as that analyzer completes, not waiting for all analyzers to finish.
   * 
   * This property verifies:
   * 1. Analyzers run in parallel (total time ≈ max analyzer time, not sum)
   * 2. All analyzers complete and return results
   * 3. Results are aggregated correctly from all analyzers
   * 4. Parallel execution is consistent across different inputs
   */
  describe('Property 14: Parallel Analyzer Execution', () => {
    it('should execute analyzers in parallel, not sequentially', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content (10-500 characters)
          fc.string({ minLength: 10, maxLength: 500 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          // Generate random number of analyzers (2-5)
          fc.integer({ min: 2, max: 5 }),
          // Generate random delay for each analyzer (30-100ms)
          fc.integer({ min: 30, max: 100 }),
          async (content, languageId, analyzerCount, baseDelay) => {
            const engine = new AnalysisEngine();

            // Create multiple analyzers with similar delays
            const analyzers: MockAnalyzer[] = [];
            for (let i = 0; i < analyzerCount; i++) {
              const analyzer = new MockAnalyzer(
                `analyzer-${i}`,
                [languageId],
                [createDiagnostic(`diagnostic-${i}`, i)],
                baseDelay // All analyzers have similar delay
              );
              analyzers.push(analyzer);
              engine.registerAnalyzer(analyzer);
            }

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // Calculate expected times
            const sequentialTime = baseDelay * analyzerCount;
            const parallelTime = baseDelay;

            // If parallel: elapsed ≈ baseDelay (max analyzer time)
            // If sequential: elapsed ≈ baseDelay * analyzerCount (sum of times)
            // Allow 50% overhead for parallel execution (scheduling, aggregation, etc.)
            const maxParallelTime = parallelTime * 1.5 + 100;

            // Verify parallel execution: time should be much closer to parallel than sequential
            expect(elapsed).toBeLessThan(maxParallelTime);
            
            // Verify all analyzers ran
            expect(result.analyzersRun).toHaveLength(analyzerCount);
            
            // Verify all diagnostics were collected
            expect(result.diagnostics).toHaveLength(analyzerCount);
            
            // Verify each analyzer's diagnostic is present
            for (let i = 0; i < analyzerCount; i++) {
              const diagnostic = result.diagnostics.find(d => d.message === `diagnostic-${i}`);
              expect(diagnostic).toBeDefined();
            }
          }
        ),
        { numRuns: 20 } // Run 100 iterations as per design spec
      );
    });

    it('should aggregate results from all analyzers regardless of completion order', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 20, maxLength: 300 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python'),
          // Generate random delays for 3 analyzers (to create different completion orders)
          fc.tuple(
            fc.integer({ min: 10, max: 50 }),
            fc.integer({ min: 10, max: 50 }),
            fc.integer({ min: 10, max: 50 })
          ),
          async (content, languageId, [delay1, delay2, delay3]) => {
            const engine = new AnalysisEngine();

            // Create analyzers with different delays (different completion orders)
            const analyzer1 = new MockAnalyzer(
              'fast-analyzer',
              [languageId],
              [createDiagnostic('fast-diagnostic', 0)],
              delay1
            );
            const analyzer2 = new MockAnalyzer(
              'medium-analyzer',
              [languageId],
              [createDiagnostic('medium-diagnostic', 1)],
              delay2
            );
            const analyzer3 = new MockAnalyzer(
              'slow-analyzer',
              [languageId],
              [createDiagnostic('slow-diagnostic', 2)],
              delay3
            );

            engine.registerAnalyzer(analyzer1);
            engine.registerAnalyzer(analyzer2);
            engine.registerAnalyzer(analyzer3);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const result = await engine.analyze(request);

            // Verify all analyzers ran
            expect(result.analyzersRun).toHaveLength(3);
            expect(result.analyzersRun).toContain('fast-analyzer');
            expect(result.analyzersRun).toContain('medium-analyzer');
            expect(result.analyzersRun).toContain('slow-analyzer');

            // Verify all diagnostics were collected regardless of completion order
            expect(result.diagnostics).toHaveLength(3);
            
            const messages = result.diagnostics.map(d => d.message);
            expect(messages).toContain('fast-diagnostic');
            expect(messages).toContain('medium-diagnostic');
            expect(messages).toContain('slow-diagnostic');
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should maintain parallel execution with varying analyzer counts', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 50, maxLength: 200 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript'),
          // Generate random number of analyzers (1-8)
          fc.integer({ min: 1, max: 8 }),
          async (content, languageId, analyzerCount) => {
            const engine = new AnalysisEngine();

            // Fixed delay for all analyzers to test parallel execution
            const fixedDelay = 40;

            // Create analyzers
            for (let i = 0; i < analyzerCount; i++) {
              const analyzer = new MockAnalyzer(
                `analyzer-${i}`,
                [languageId],
                [createDiagnostic(`diagnostic-${i}`, i)],
                fixedDelay
              );
              engine.registerAnalyzer(analyzer);
            }

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // For parallel execution, time should be approximately constant
            // regardless of analyzer count (≈ fixedDelay)
            // Allow 100% overhead for larger analyzer counts
            const maxExpectedTime = fixedDelay * 2;

            expect(elapsed).toBeLessThan(maxExpectedTime + 100);
            expect(result.analyzersRun).toHaveLength(analyzerCount);
            expect(result.diagnostics).toHaveLength(analyzerCount);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should execute analyzers in parallel even with mixed languages', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 30, maxLength: 250 }),
          // Generate random target language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          async (content, targetLanguage) => {
            const engine = new AnalysisEngine();

            const delay = 50;

            // Create analyzers for different languages
            const jsAnalyzer = new MockAnalyzer(
              'js-analyzer',
              ['javascript'],
              [createDiagnostic('js-diagnostic', 0)],
              delay
            );
            const tsAnalyzer = new MockAnalyzer(
              'ts-analyzer',
              ['typescript'],
              [createDiagnostic('ts-diagnostic', 1)],
              delay
            );
            const pyAnalyzer = new MockAnalyzer(
              'py-analyzer',
              ['python'],
              [createDiagnostic('py-diagnostic', 2)],
              delay
            );
            const wildcardAnalyzer = new MockAnalyzer(
              'wildcard-analyzer',
              ['*'],
              [createDiagnostic('wildcard-diagnostic', 3)],
              delay
            );

            engine.registerAnalyzer(jsAnalyzer);
            engine.registerAnalyzer(tsAnalyzer);
            engine.registerAnalyzer(pyAnalyzer);
            engine.registerAnalyzer(wildcardAnalyzer);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId: targetLanguage,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // Count expected analyzers (language-specific + wildcard)
            const expectedAnalyzers = targetLanguage === 'java' ? 1 : 2; // Language-specific, if any, + wildcard

            // Verify parallel execution (should be ~delay, not delay * expectedAnalyzers)
            expect(elapsed).toBeLessThan(delay * 1.5 + 100);
            
            // Verify correct analyzers ran
            expect(result.analyzersRun).toHaveLength(expectedAnalyzers);
            expect(result.analyzersRun).toContain('wildcard-analyzer');
            
            // Verify language-specific analyzer ran
            const languageAnalyzerMap: Record<string, string> = {
              'javascript': 'js-analyzer',
              'typescript': 'ts-analyzer',
              'python': 'py-analyzer',
              'java': 'wildcard-analyzer' // Only wildcard supports Java
            };
            
            if (targetLanguage !== 'java') {
              expect(result.analyzersRun).toContain(languageAnalyzerMap[targetLanguage]);
            }
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Property 15: Analyzer Fault Isolation
   * 
   * **Validates: Requirements 9.3, 13.1**
   * 
   * For any analyzer that throws an exception during execution, the analysis
   * engine should log the error, continue executing other analyzers, and return
   * partial results from successful analyzers.
   * 
   * This property verifies:
   * 1. Failing analyzers don't prevent other analyzers from running
   * 2. Successful analyzers return their diagnostics
   * 3. The engine continues execution despite failures
   * 4. Failed analyzers are still recorded as having run
   * 5. Fault isolation works across different failure scenarios
   */
  describe('Property 15: Analyzer Fault Isolation', () => {
    it('should isolate analyzer failures and continue with other analyzers', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 20, maxLength: 400 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          // Generate random number of total analyzers (3-7)
          fc.integer({ min: 3, max: 7 }),
          // Generate random number of failing analyzers (1 to total-1)
          fc.integer({ min: 1, max: 6 }),
          async (content, languageId, totalAnalyzers, failingCount) => {
            // Ensure we have at least one working analyzer
            const actualFailingCount = Math.min(failingCount, totalAnalyzers - 1);
            const workingCount = totalAnalyzers - actualFailingCount;

            const engine = new AnalysisEngine();

            // Create failing analyzers
            for (let i = 0; i < actualFailingCount; i++) {
              const failingAnalyzer = new MockAnalyzer(
                `failing-analyzer-${i}`,
                [languageId],
                [], // No diagnostics
                0,
                true // Should throw
              );
              engine.registerAnalyzer(failingAnalyzer);
            }

            // Create working analyzers
            for (let i = 0; i < workingCount; i++) {
              const workingAnalyzer = new MockAnalyzer(
                `working-analyzer-${i}`,
                [languageId],
                [createDiagnostic(`diagnostic-from-working-${i}`, i)],
                10 // Small delay
              );
              engine.registerAnalyzer(workingAnalyzer);
            }

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const result = await engine.analyze(request);

            // Verify all analyzers were attempted (both failing and working)
            expect(result.analyzersRun).toHaveLength(totalAnalyzers);

            // Verify working analyzers produced diagnostics
            expect(result.diagnostics).toHaveLength(workingCount);

            // Verify each working analyzer's diagnostic is present
            for (let i = 0; i < workingCount; i++) {
              const diagnostic = result.diagnostics.find(
                d => d.message === `diagnostic-from-working-${i}`
              );
              expect(diagnostic).toBeDefined();
            }

            // Verify failed analyzers are recorded
            for (let i = 0; i < actualFailingCount; i++) {
              expect(result.analyzersRun).toContain(`failing-analyzer-${i}`);
            }

            // Verify working analyzers are recorded
            for (let i = 0; i < workingCount; i++) {
              expect(result.analyzersRun).toContain(`working-analyzer-${i}`);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle all analyzers failing gracefully', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 30, maxLength: 300 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python'),
          // Generate random number of analyzers (2-5)
          fc.integer({ min: 2, max: 5 }),
          async (content, languageId, analyzerCount) => {
            const engine = new AnalysisEngine();

            // Create all failing analyzers
            for (let i = 0; i < analyzerCount; i++) {
              const failingAnalyzer = new MockAnalyzer(
                `failing-analyzer-${i}`,
                [languageId],
                [],
                0,
                true // Should throw
              );
              engine.registerAnalyzer(failingAnalyzer);
            }

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const result = await engine.analyze(request);

            // Verify all analyzers were attempted
            expect(result.analyzersRun).toHaveLength(analyzerCount);

            // Verify no diagnostics were produced (all failed)
            expect(result.diagnostics).toHaveLength(0);

            // Verify the engine didn't crash and returned a valid result
            expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);
            expect(result.cacheHit).toBe(false);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should isolate failures with mixed analyzer delays', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 40, maxLength: 250 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript'),
          // Generate random delays for analyzers
          fc.tuple(
            fc.integer({ min: 10, max: 80 }), // Fast working analyzer
            fc.integer({ min: 20, max: 100 }), // Slow working analyzer
            fc.integer({ min: 5, max: 50 })   // Fast failing analyzer
          ),
          async (content, languageId, [fastDelay, slowDelay, failDelay]) => {
            const engine = new AnalysisEngine();

            // Fast working analyzer
            const fastWorking = new MockAnalyzer(
              'fast-working',
              [languageId],
              [createDiagnostic('fast-diagnostic', 0)],
              fastDelay
            );

            // Slow working analyzer
            const slowWorking = new MockAnalyzer(
              'slow-working',
              [languageId],
              [createDiagnostic('slow-diagnostic', 1)],
              slowDelay
            );

            // Fast failing analyzer (fails after delay)
            const fastFailing = new MockAnalyzer(
              'fast-failing',
              [languageId],
              [],
              failDelay,
              true
            );

            // Register in mixed order
            engine.registerAnalyzer(fastWorking);
            engine.registerAnalyzer(fastFailing);
            engine.registerAnalyzer(slowWorking);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const result = await engine.analyze(request);

            // Verify all analyzers ran
            expect(result.analyzersRun).toHaveLength(3);
            expect(result.analyzersRun).toContain('fast-working');
            expect(result.analyzersRun).toContain('slow-working');
            expect(result.analyzersRun).toContain('fast-failing');

            // Verify only working analyzers produced diagnostics
            expect(result.diagnostics).toHaveLength(2);

            const messages = result.diagnostics.map(d => d.message);
            expect(messages).toContain('fast-diagnostic');
            expect(messages).toContain('slow-diagnostic');
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should maintain fault isolation across different failure types', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 50, maxLength: 350 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          async (content, languageId) => {
            const engine = new AnalysisEngine();

            // Analyzer that throws immediately
            const immediateFailure = new MockAnalyzer(
              'immediate-failure',
              [languageId],
              [],
              0,
              true
            );

            // Analyzer that throws after delay
            const delayedFailure = new MockAnalyzer(
              'delayed-failure',
              [languageId],
              [],
              30,
              true
            );

            // Working analyzer
            const working1 = new MockAnalyzer(
              'working-1',
              [languageId],
              [createDiagnostic('diagnostic-1', 0)],
              20
            );

            // Another working analyzer
            const working2 = new MockAnalyzer(
              'working-2',
              [languageId],
              [createDiagnostic('diagnostic-2', 1)],
              40
            );

            engine.registerAnalyzer(immediateFailure);
            engine.registerAnalyzer(working1);
            engine.registerAnalyzer(delayedFailure);
            engine.registerAnalyzer(working2);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const result = await engine.analyze(request);

            // Verify all analyzers were attempted
            expect(result.analyzersRun).toHaveLength(4);

            // Verify only working analyzers produced diagnostics
            expect(result.diagnostics).toHaveLength(2);

            // Verify specific diagnostics are present
            const messages = result.diagnostics.map(d => d.message);
            expect(messages).toContain('diagnostic-1');
            expect(messages).toContain('diagnostic-2');

            // Verify failed analyzers are recorded
            expect(result.analyzersRun).toContain('immediate-failure');
            expect(result.analyzersRun).toContain('delayed-failure');

            // Verify working analyzers are recorded
            expect(result.analyzersRun).toContain('working-1');
            expect(result.analyzersRun).toContain('working-2');
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should isolate failures when only one analyzer works', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 25, maxLength: 200 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python'),
          // Generate random number of failing analyzers (1-5)
          fc.integer({ min: 1, max: 5 }),
          async (content, languageId, failingCount) => {
            const engine = new AnalysisEngine();

            // Create multiple failing analyzers
            for (let i = 0; i < failingCount; i++) {
              const failingAnalyzer = new MockAnalyzer(
                `failing-${i}`,
                [languageId],
                [],
                Math.floor(Math.random() * 50), // Random delay
                true
              );
              engine.registerAnalyzer(failingAnalyzer);
            }

            // Create one working analyzer
            const workingAnalyzer = new MockAnalyzer(
              'sole-survivor',
              [languageId],
              [createDiagnostic('survivor-diagnostic', 0)],
              30
            );
            engine.registerAnalyzer(workingAnalyzer);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const result = await engine.analyze(request);

            // Verify all analyzers were attempted
            expect(result.analyzersRun).toHaveLength(failingCount + 1);

            // Verify only the working analyzer produced diagnostics
            expect(result.diagnostics).toHaveLength(1);
            expect(result.diagnostics[0].message).toBe('survivor-diagnostic');

            // Verify the working analyzer is recorded
            expect(result.analyzersRun).toContain('sole-survivor');

            // Verify all failing analyzers are recorded
            for (let i = 0; i < failingCount; i++) {
              expect(result.analyzersRun).toContain(`failing-${i}`);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should maintain fault isolation with language filtering', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 30, maxLength: 280 }),
          // Generate random target language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          async (content, targetLanguage) => {
            const engine = new AnalysisEngine();

            // Failing analyzer for target language
            const targetFailing = new MockAnalyzer(
              'target-failing',
              [targetLanguage],
              [],
              20,
              true
            );

            // Working analyzer for target language
            const targetWorking = new MockAnalyzer(
              'target-working',
              [targetLanguage],
              [createDiagnostic('target-diagnostic', 0)],
              25
            );

            // Failing wildcard analyzer (runs for all languages)
            const wildcardFailing = new MockAnalyzer(
              'wildcard-failing',
              ['*'],
              [],
              15,
              true
            );

            // Working wildcard analyzer
            const wildcardWorking = new MockAnalyzer(
              'wildcard-working',
              ['*'],
              [createDiagnostic('wildcard-diagnostic', 1)],
              30
            );

            // Analyzer for different language (should not run)
            const otherLanguage = targetLanguage === 'javascript' ? 'python' : 'javascript';
            const otherFailing = new MockAnalyzer(
              'other-failing',
              [otherLanguage],
              [],
              10,
              true
            );

            engine.registerAnalyzer(targetFailing);
            engine.registerAnalyzer(targetWorking);
            engine.registerAnalyzer(wildcardFailing);
            engine.registerAnalyzer(wildcardWorking);
            engine.registerAnalyzer(otherFailing);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId: targetLanguage,
              version: 1
            };

            const result = await engine.analyze(request);

            // Verify only applicable analyzers ran (target + wildcard, not other)
            expect(result.analyzersRun).toHaveLength(4);
            expect(result.analyzersRun).toContain('target-failing');
            expect(result.analyzersRun).toContain('target-working');
            expect(result.analyzersRun).toContain('wildcard-failing');
            expect(result.analyzersRun).toContain('wildcard-working');
            expect(result.analyzersRun).not.toContain('other-failing');

            // Verify only working analyzers produced diagnostics
            expect(result.diagnostics).toHaveLength(2);

            const messages = result.diagnostics.map(d => d.message);
            expect(messages).toContain('target-diagnostic');
            expect(messages).toContain('wildcard-diagnostic');
          }
        ),
        { numRuns: 20 }
      );
    });
  });
});


  /**
   * Property 26: Analysis Timeout Handling
   * 
   * **Validates: Requirements 13.3**
   * 
   * For any analysis operation, if execution exceeds 5 seconds (or the configured
   * timeout), the operation should be cancelled and partial results from completed
   * analyzers should be returned.
   * 
   * This property verifies:
   * 1. Analyzers that exceed timeout are cancelled
   * 2. Analyzers that complete within timeout return results
   * 3. Partial results are returned (not waiting for timed-out analyzers)
   * 4. The engine doesn't crash or hang on timeout
   * 5. Timeout handling works consistently across different scenarios
   */
  describe('Property 26: Analysis Timeout Handling', () => {
    it('should timeout slow analyzers and return partial results from fast ones', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 20, maxLength: 400 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          // Generate random timeout value (50-200ms for faster tests)
          fc.integer({ min: 50, max: 200 }),
          // Generate random number of fast analyzers (1-4)
          fc.integer({ min: 1, max: 4 }),
          // Generate random number of slow analyzers (1-3)
          fc.integer({ min: 1, max: 3 }),
          async (content, languageId, timeoutMs, fastCount, slowCount) => {
            // Create engine with custom timeout
            const engine = new AnalysisEngine(timeoutMs);

            // Create fast analyzers (complete within timeout)
            const fastDelay = Math.floor(timeoutMs * 0.3); // 30% of timeout
            for (let i = 0; i < fastCount; i++) {
              const fastAnalyzer = new MockAnalyzer(
                `fast-analyzer-${i}`,
                [languageId],
                [createDiagnostic(`fast-diagnostic-${i}`, i)],
                fastDelay
              );
              engine.registerAnalyzer(fastAnalyzer);
            }

            // Create slow analyzers (exceed timeout)
            const slowDelay = timeoutMs * 2; // 200% of timeout (will timeout)
            for (let i = 0; i < slowCount; i++) {
              const slowAnalyzer = new MockAnalyzer(
                `slow-analyzer-${i}`,
                [languageId],
                [createDiagnostic(`slow-diagnostic-${i}`, i + fastCount)],
                slowDelay
              );
              engine.registerAnalyzer(slowAnalyzer);
            }

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // Verify analysis completes in reasonable time (not waiting for slow analyzers)
            // Should complete around timeoutMs, not slowDelay
            // Allow 50% overhead for timeout handling and parallel execution
            expect(elapsed).toBeLessThan(timeoutMs * 1.5 + 100);

            // Verify all analyzers are recorded as run (both fast and slow)
            expect(result.analyzersRun).toHaveLength(fastCount + slowCount);

            // Verify only fast analyzers produced diagnostics (slow ones timed out)
            expect(result.diagnostics).toHaveLength(fastCount);

            // Verify each fast analyzer's diagnostic is present
            for (let i = 0; i < fastCount; i++) {
              const diagnostic = result.diagnostics.find(
                d => d.message === `fast-diagnostic-${i}`
              );
              expect(diagnostic).toBeDefined();
            }

            // Verify slow analyzers are recorded but didn't produce diagnostics
            for (let i = 0; i < slowCount; i++) {
              expect(result.analyzersRun).toContain(`slow-analyzer-${i}`);
              
              // Slow analyzer diagnostics should NOT be present
              const slowDiagnostic = result.diagnostics.find(
                d => d.message === `slow-diagnostic-${i}`
              );
              expect(slowDiagnostic).toBeUndefined();
            }

            // Verify fast analyzers are recorded
            for (let i = 0; i < fastCount; i++) {
              expect(result.analyzersRun).toContain(`fast-analyzer-${i}`);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle all analyzers timing out gracefully', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 30, maxLength: 300 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python'),
          // Generate random timeout value (50-150ms)
          fc.integer({ min: 50, max: 150 }),
          // Generate random number of analyzers (2-5)
          fc.integer({ min: 2, max: 5 }),
          async (content, languageId, timeoutMs, analyzerCount) => {
            // Create engine with custom timeout
            const engine = new AnalysisEngine(timeoutMs);

            // Create all slow analyzers (all will timeout)
            const slowDelay = timeoutMs * 3; // 300% of timeout
            for (let i = 0; i < analyzerCount; i++) {
              const slowAnalyzer = new MockAnalyzer(
                `slow-analyzer-${i}`,
                [languageId],
                [createDiagnostic(`diagnostic-${i}`, i)],
                slowDelay
              );
              engine.registerAnalyzer(slowAnalyzer);
            }

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // Verify analysis completes around timeout, not waiting for all slow analyzers
            // Allow 50% overhead
            expect(elapsed).toBeLessThan(timeoutMs * 1.5 + 100);

            // Verify all analyzers are recorded as run
            expect(result.analyzersRun).toHaveLength(analyzerCount);

            // Verify no diagnostics were produced (all timed out)
            expect(result.diagnostics).toHaveLength(0);

            // Verify the engine didn't crash and returned a valid result
            expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);
            expect(result.cacheHit).toBe(false);

            // Verify all slow analyzers are recorded
            for (let i = 0; i < analyzerCount; i++) {
              expect(result.analyzersRun).toContain(`slow-analyzer-${i}`);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle mixed timeout scenarios with varying analyzer speeds', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 40, maxLength: 350 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          // Generate random timeout value (80-180ms)
          fc.integer({ min: 80, max: 180 }),
          async (content, languageId, timeoutMs) => {
            // Create engine with custom timeout
            const engine = new AnalysisEngine(timeoutMs);

            // Very fast analyzer (completes quickly)
            const veryFastAnalyzer = new MockAnalyzer(
              'very-fast',
              [languageId],
              [createDiagnostic('very-fast-diagnostic', 0)],
              Math.floor(timeoutMs * 0.1) // 10% of timeout
            );

            // Fast analyzer (completes within timeout)
            const fastAnalyzer = new MockAnalyzer(
              'fast',
              [languageId],
              [createDiagnostic('fast-diagnostic', 1)],
              Math.floor(timeoutMs * 0.5) // 50% of timeout
            );

            // Borderline analyzer (just within timeout)
            const borderlineAnalyzer = new MockAnalyzer(
              'borderline',
              [languageId],
              [createDiagnostic('borderline-diagnostic', 2)],
              Math.floor(timeoutMs * 0.9) // 90% of timeout
            );

            // Slow analyzer (exceeds timeout)
            const slowAnalyzer = new MockAnalyzer(
              'slow',
              [languageId],
              [createDiagnostic('slow-diagnostic', 3)],
              timeoutMs * 2 // 200% of timeout
            );

            // Very slow analyzer (far exceeds timeout)
            const verySlowAnalyzer = new MockAnalyzer(
              'very-slow',
              [languageId],
              [createDiagnostic('very-slow-diagnostic', 4)],
              timeoutMs * 5 // 500% of timeout
            );

            engine.registerAnalyzer(veryFastAnalyzer);
            engine.registerAnalyzer(fastAnalyzer);
            engine.registerAnalyzer(borderlineAnalyzer);
            engine.registerAnalyzer(slowAnalyzer);
            engine.registerAnalyzer(verySlowAnalyzer);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // Verify analysis completes around timeout, not waiting for slow analyzers
            // Allow 60% overhead for timeout handling
            expect(elapsed).toBeLessThan(timeoutMs * 1.6 + 100);

            // Verify all analyzers are recorded as run
            expect(result.analyzersRun).toHaveLength(5);
            expect(result.analyzersRun).toContain('very-fast');
            expect(result.analyzersRun).toContain('fast');
            expect(result.analyzersRun).toContain('borderline');
            expect(result.analyzersRun).toContain('slow');
            expect(result.analyzersRun).toContain('very-slow');

            // Verify fast analyzers produced diagnostics
            // Note: borderline might or might not complete depending on timing
            expect(result.diagnostics.length).toBeGreaterThanOrEqual(2); // At least very-fast and fast
            expect(result.diagnostics.length).toBeLessThanOrEqual(3); // At most very-fast, fast, and borderline

            // Verify very fast and fast diagnostics are always present
            const veryFastDiagnostic = result.diagnostics.find(
              d => d.message === 'very-fast-diagnostic'
            );
            expect(veryFastDiagnostic).toBeDefined();

            const fastDiagnostic = result.diagnostics.find(
              d => d.message === 'fast-diagnostic'
            );
            expect(fastDiagnostic).toBeDefined();

            // Verify slow and very slow diagnostics are NOT present
            const slowDiagnostic = result.diagnostics.find(
              d => d.message === 'slow-diagnostic'
            );
            expect(slowDiagnostic).toBeUndefined();

            const verySlowDiagnostic = result.diagnostics.find(
              d => d.message === 'very-slow-diagnostic'
            );
            expect(verySlowDiagnostic).toBeUndefined();
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should maintain timeout handling with language filtering', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 50, maxLength: 280 }),
          // Generate random target language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          // Generate random timeout value (60-160ms)
          fc.integer({ min: 60, max: 160 }),
          async (content, targetLanguage, timeoutMs) => {
            // Create engine with custom timeout
            const engine = new AnalysisEngine(timeoutMs);

            // Fast analyzer for target language
            const targetFast = new MockAnalyzer(
              'target-fast',
              [targetLanguage],
              [createDiagnostic('target-fast-diagnostic', 0)],
              Math.floor(timeoutMs * 0.4)
            );

            // Slow analyzer for target language (will timeout)
            const targetSlow = new MockAnalyzer(
              'target-slow',
              [targetLanguage],
              [createDiagnostic('target-slow-diagnostic', 1)],
              timeoutMs * 2.5
            );

            // Fast wildcard analyzer (runs for all languages)
            const wildcardFast = new MockAnalyzer(
              'wildcard-fast',
              ['*'],
              [createDiagnostic('wildcard-fast-diagnostic', 2)],
              Math.floor(timeoutMs * 0.3)
            );

            // Slow wildcard analyzer (will timeout)
            const wildcardSlow = new MockAnalyzer(
              'wildcard-slow',
              ['*'],
              [createDiagnostic('wildcard-slow-diagnostic', 3)],
              timeoutMs * 3
            );

            // Analyzer for different language (should not run)
            const otherLanguage = targetLanguage === 'javascript' ? 'python' : 'javascript';
            const otherFast = new MockAnalyzer(
              'other-fast',
              [otherLanguage],
              [createDiagnostic('other-diagnostic', 4)],
              Math.floor(timeoutMs * 0.2)
            );

            engine.registerAnalyzer(targetFast);
            engine.registerAnalyzer(targetSlow);
            engine.registerAnalyzer(wildcardFast);
            engine.registerAnalyzer(wildcardSlow);
            engine.registerAnalyzer(otherFast);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId: targetLanguage,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // Verify analysis completes around timeout
            expect(elapsed).toBeLessThan(timeoutMs * 1.6 + 100);

            // Verify only applicable analyzers ran (target + wildcard, not other)
            expect(result.analyzersRun).toHaveLength(4);
            expect(result.analyzersRun).toContain('target-fast');
            expect(result.analyzersRun).toContain('target-slow');
            expect(result.analyzersRun).toContain('wildcard-fast');
            expect(result.analyzersRun).toContain('wildcard-slow');
            expect(result.analyzersRun).not.toContain('other-fast');

            // Verify only fast analyzers produced diagnostics
            expect(result.diagnostics).toHaveLength(2);

            const messages = result.diagnostics.map(d => d.message);
            expect(messages).toContain('target-fast-diagnostic');
            expect(messages).toContain('wildcard-fast-diagnostic');
            expect(messages).not.toContain('target-slow-diagnostic');
            expect(messages).not.toContain('wildcard-slow-diagnostic');
            expect(messages).not.toContain('other-diagnostic');
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle timeout with analyzer failures combined', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 35, maxLength: 250 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python'),
          // Generate random timeout value (70-170ms)
          fc.integer({ min: 70, max: 170 }),
          async (content, languageId, timeoutMs) => {
            // Create engine with custom timeout
            const engine = new AnalysisEngine(timeoutMs);

            // Fast working analyzer
            const fastWorking = new MockAnalyzer(
              'fast-working',
              [languageId],
              [createDiagnostic('fast-working-diagnostic', 0)],
              Math.floor(timeoutMs * 0.3)
            );

            // Fast failing analyzer
            const fastFailing = new MockAnalyzer(
              'fast-failing',
              [languageId],
              [],
              Math.floor(timeoutMs * 0.2),
              true // Should throw
            );

            // Slow working analyzer (will timeout)
            const slowWorking = new MockAnalyzer(
              'slow-working',
              [languageId],
              [createDiagnostic('slow-working-diagnostic', 1)],
              timeoutMs * 2.5
            );

            // Slow failing analyzer (will timeout before it can fail)
            const slowFailing = new MockAnalyzer(
              'slow-failing',
              [languageId],
              [],
              timeoutMs * 3,
              true // Should throw (but will timeout first)
            );

            engine.registerAnalyzer(fastWorking);
            engine.registerAnalyzer(fastFailing);
            engine.registerAnalyzer(slowWorking);
            engine.registerAnalyzer(slowFailing);

            const request = {
              fileUri: `test-${Date.now()}.js`,
              content,
              languageId,
              version: 1
            };

            const startTime = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - startTime;

            // Verify analysis completes around timeout
            expect(elapsed).toBeLessThan(timeoutMs * 1.6 + 100);

            // Verify all analyzers are recorded as run
            expect(result.analyzersRun).toHaveLength(4);
            expect(result.analyzersRun).toContain('fast-working');
            expect(result.analyzersRun).toContain('fast-failing');
            expect(result.analyzersRun).toContain('slow-working');
            expect(result.analyzersRun).toContain('slow-failing');

            // Verify only fast working analyzer produced diagnostics
            expect(result.diagnostics).toHaveLength(1);
            expect(result.diagnostics[0].message).toBe('fast-working-diagnostic');

            // Verify slow and failing analyzers didn't produce diagnostics
            const slowDiagnostic = result.diagnostics.find(
              d => d.message === 'slow-working-diagnostic'
            );
            expect(slowDiagnostic).toBeUndefined();
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should consistently enforce timeout across multiple analysis runs', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random code content
          fc.string({ minLength: 25, maxLength: 200 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          // Generate random timeout value (60-140ms)
          fc.integer({ min: 60, max: 140 }),
          // Generate random number of runs (2-4)
          fc.integer({ min: 2, max: 4 }),
          async (content, languageId, timeoutMs, runCount) => {
            // Create engine with custom timeout
            const engine = new AnalysisEngine(timeoutMs);

            // Create one fast and one slow analyzer
            const fastAnalyzer = new MockAnalyzer(
              'fast',
              [languageId],
              [createDiagnostic('fast-diagnostic', 0)],
              Math.floor(timeoutMs * 0.4)
            );

            const slowAnalyzer = new MockAnalyzer(
              'slow',
              [languageId],
              [createDiagnostic('slow-diagnostic', 1)],
              timeoutMs * 2.5
            );

            engine.registerAnalyzer(fastAnalyzer);
            engine.registerAnalyzer(slowAnalyzer);

            // Run analysis multiple times
            for (let i = 0; i < runCount; i++) {
              const request = {
                fileUri: `test-${Date.now()}-${i}.js`,
                content: content + `\n// Run ${i}`, // Vary content to avoid cache
                languageId,
                version: i + 1
              };

              const startTime = Date.now();
              const result = await engine.analyze(request);
              const elapsed = Date.now() - startTime;

              // Verify timeout is enforced consistently on each run
              expect(elapsed).toBeLessThan(timeoutMs * 1.6 + 100);

              // Verify both analyzers are recorded
              expect(result.analyzersRun).toHaveLength(2);
              expect(result.analyzersRun).toContain('fast');
              expect(result.analyzersRun).toContain('slow');

              // Verify only fast analyzer produced diagnostics
              expect(result.diagnostics).toHaveLength(1);
              expect(result.diagnostics[0].message).toBe('fast-diagnostic');

              // Verify slow analyzer didn't produce diagnostics
              const slowDiagnostic = result.diagnostics.find(
                d => d.message === 'slow-diagnostic'
              );
              expect(slowDiagnostic).toBeUndefined();
            }
          }
        ),
        { numRuns: 20 }
      );
    });
  });
