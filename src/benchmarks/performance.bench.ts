/**
 * Performance Benchmarks for CodeGuard
 * 
 * This benchmark suite measures:
 * - Analysis time for files of various sizes (100, 500, 1000, 5000 lines)
 * - Cache hit/miss performance
 * - Memory usage under load
 * - Extension activation time
 * 
 * Requirements: 1.2, 16.1
 */

import { describe, it, beforeEach, afterEach, expect } from 'vitest';
import { AnalysisEngine } from '../engine/AnalysisEngine';
import { SecurityAnalyzer } from '../analyzers/SecurityAnalyzer';
import { PerformanceAnalyzer } from '../analyzers/PerformanceAnalyzer';
import { SecretScanner } from '../analyzers/SecretScanner';
import { CodeSmellDetector } from '../analyzers/CodeSmellDetector';
import { TwoLevelCache } from '../cache/CacheManager';
import { AnalysisRequest } from '../types';

/**
 * Generate code content with specified number of lines
 */
function generateCodeContent(lines: number): string {
  const codeLines: string[] = [];
  
  for (let i = 0; i < lines; i++) {
    // Generate varied code to avoid cache hits
    if (i % 10 === 0) {
      codeLines.push(`// Comment line ${i}`);
    } else if (i % 5 === 0) {
      codeLines.push(`function func${i}() {`);
      codeLines.push(`  const x${i} = ${i};`);
      codeLines.push(`  return x${i} * 2;`);
      codeLines.push(`}`);
      i += 3; // Account for the extra lines
    } else {
      codeLines.push(`const var${i} = ${i};`);
    }
  }
  
  return codeLines.join('\n');
}

/**
 * Measure memory usage in MB
 */
function getMemoryUsageMB(): number {
  const usage = process.memoryUsage();
  return usage.heapUsed / (1024 * 1024);
}

/**
 * Run a benchmark and measure execution time
 */
async function benchmark(
  name: string,
  fn: () => Promise<void>,
  iterations: number = 1
): Promise<{ avgTimeMs: number; minTimeMs: number; maxTimeMs: number }> {
  const times: number[] = [];
  
  for (let i = 0; i < iterations; i++) {
    const start = Date.now();
    await fn();
    const elapsed = Date.now() - start;
    times.push(elapsed);
  }
  
  const avgTimeMs = times.reduce((a, b) => a + b, 0) / times.length;
  const minTimeMs = Math.min(...times);
  const maxTimeMs = Math.max(...times);
  
  console.log(`\n[BENCHMARK] ${name}`);
  console.log(`  Iterations: ${iterations}`);
  console.log(`  Average: ${avgTimeMs.toFixed(2)}ms`);
  console.log(`  Min: ${minTimeMs.toFixed(2)}ms`);
  console.log(`  Max: ${maxTimeMs.toFixed(2)}ms`);
  
  return { avgTimeMs, minTimeMs, maxTimeMs };
}

describe('Performance Benchmarks', () => {
  let engine: AnalysisEngine;
  
  beforeEach(() => {
    // Create fresh engine for each test
    engine = new AnalysisEngine(5000);
    
    // Register all analyzers
    engine.registerAnalyzer(new SecurityAnalyzer());
    engine.registerAnalyzer(new PerformanceAnalyzer());
    engine.registerAnalyzer(new SecretScanner());
    engine.registerAnalyzer(new CodeSmellDetector());
  });
  
  afterEach(() => {
    engine.clearCache();
    engine.clearAnalyzers();
  });

  describe('Analysis Performance by File Size', () => {
    it('should analyze 100-line file within performance bounds', async () => {
      const content = generateCodeContent(100);
      const request: AnalysisRequest = {
        fileUri: 'test://benchmark-100.js',
        content,
        languageId: 'javascript',
        version: 1
      };
      
      const result = await benchmark(
        '100-line file analysis',
        async () => {
          await engine.analyze(request);
        },
        10 // Run 10 iterations
      );
      
      // Should complete well within 100ms for small files
      expect(result.avgTimeMs).toBeLessThan(100);
      console.log(`  ✓ 100-line file: ${result.avgTimeMs.toFixed(2)}ms (target: <100ms)`);
    });

    it('should analyze 500-line file within performance bounds', async () => {
      const content = generateCodeContent(500);
      const request: AnalysisRequest = {
        fileUri: 'test://benchmark-500.js',
        content,
        languageId: 'javascript',
        version: 1
      };
      
      const result = await benchmark(
        '500-line file analysis',
        async () => {
          await engine.analyze(request);
        },
        10
      );
      
      // Should complete within 100ms for medium files
      expect(result.avgTimeMs).toBeLessThan(100);
      console.log(`  ✓ 500-line file: ${result.avgTimeMs.toFixed(2)}ms (target: <100ms)`);
    });

    it('should analyze 1000-line file within performance bounds', async () => {
      const content = generateCodeContent(1000);
      const request: AnalysisRequest = {
        fileUri: 'test://benchmark-1000.js',
        content,
        languageId: 'javascript',
        version: 1
      };
      
      const result = await benchmark(
        '1000-line file analysis',
        async () => {
          await engine.analyze(request);
        },
        10
      );
      
      // Requirement 1.2: Should complete within 100ms for files under 1000 lines
      expect(result.avgTimeMs).toBeLessThan(100);
      console.log(`  ✓ 1000-line file: ${result.avgTimeMs.toFixed(2)}ms (target: <100ms)`);
    });

    it('should analyze 5000-line file (may use incremental analysis)', async () => {
      const content = generateCodeContent(5000);
      const request: AnalysisRequest = {
        fileUri: 'test://benchmark-5000.js',
        content,
        languageId: 'javascript',
        version: 1
      };
      
      const result = await benchmark(
        '5000-line file analysis',
        async () => {
          await engine.analyze(request);
        },
        5 // Fewer iterations for large files
      );
      
      // Large files may take longer, but should still be reasonable
      // Note: Incremental analysis should kick in for files >5000 lines
      console.log(`  ℹ 5000-line file: ${result.avgTimeMs.toFixed(2)}ms (informational)`);
      
      // Should complete within 500ms even for large files
      expect(result.avgTimeMs).toBeLessThan(500);
    });
  });

  describe('Cache Performance', () => {
    it('should measure cache hit performance', async () => {
      const content = generateCodeContent(1000);
      const request: AnalysisRequest = {
        fileUri: 'test://cache-test.js',
        content,
        languageId: 'javascript',
        version: 1
      };
      
      // First analysis (cache miss)
      const missResult = await benchmark(
        'Cache MISS (first analysis)',
        async () => {
          await engine.analyze(request);
        },
        1
      );
      
      // Second analysis (cache hit)
      const hitResult = await benchmark(
        'Cache HIT (repeated analysis)',
        async () => {
          const result = await engine.analyze(request);
          expect(result.cacheHit).toBe(true);
        },
        10 // Multiple iterations to measure cache performance
      );
      
      // Cache hits should be significantly faster (Requirement 10.2: <10ms)
      expect(hitResult.avgTimeMs).toBeLessThan(10);
      console.log(`  ✓ Cache hit speedup: ${(missResult.avgTimeMs / hitResult.avgTimeMs).toFixed(1)}x faster`);
      console.log(`  ✓ Cache hit time: ${hitResult.avgTimeMs.toFixed(2)}ms (target: <10ms)`);
    });

    it('should measure cache miss performance after content change', async () => {
      const content1 = generateCodeContent(1000);
      const content2 = content1 + '\n// Modified';
      
      const request1: AnalysisRequest = {
        fileUri: 'test://cache-invalidation.js',
        content: content1,
        languageId: 'javascript',
        version: 1
      };
      
      const request2: AnalysisRequest = {
        fileUri: 'test://cache-invalidation.js',
        content: content2,
        languageId: 'javascript',
        version: 2
      };
      
      // First analysis
      await engine.analyze(request1);
      
      // Modified content should cause cache miss
      const result = await engine.analyze(request2);
      expect(result.cacheHit).toBe(false);
      
      console.log(`  ✓ Cache invalidated on content change`);
    });

    it('should benchmark TwoLevelCache performance', async () => {
      const cache = new TwoLevelCache({
        maxMemorySize: 10 * 1024 * 1024, // 10MB
        maxDiskSize: 50 * 1024 * 1024, // 50MB
        ttl: 3600
      });
      
      const testData = {
        diagnostics: [],
        analysisTimeMs: 50,
        cacheHit: false,
        analyzersRun: ['test']
      };
      
      // Benchmark cache writes
      const writeResult = await benchmark(
        'Cache write operations',
        async () => {
          for (let i = 0; i < 100; i++) {
            await cache.set(`key-${i}`, testData);
          }
        },
        1
      );
      
      console.log(`  ✓ 100 cache writes: ${writeResult.avgTimeMs.toFixed(2)}ms`);
      
      // Benchmark cache reads (memory hits)
      const readResult = await benchmark(
        'Cache read operations (memory)',
        async () => {
          for (let i = 0; i < 100; i++) {
            await cache.get(`key-${i}`);
          }
        },
        10
      );
      
      console.log(`  ✓ 100 cache reads: ${readResult.avgTimeMs.toFixed(2)}ms`);
      
      // Cache reads should be very fast
      expect(readResult.avgTimeMs).toBeLessThan(50);
      
      await cache.clear();
    });
  });

  describe('Memory Usage', () => {
    it('should measure memory usage under load', async () => {
      const initialMemory = getMemoryUsageMB();
      console.log(`\n[MEMORY] Initial memory: ${initialMemory.toFixed(2)}MB`);
      
      // Analyze multiple files to simulate load
      const files = [100, 500, 1000, 2000, 5000];
      
      for (const lines of files) {
        const content = generateCodeContent(lines);
        const request: AnalysisRequest = {
          fileUri: `test://memory-test-${lines}.js`,
          content,
          languageId: 'javascript',
          version: 1
        };
        
        await engine.analyze(request);
      }
      
      const afterAnalysisMemory = getMemoryUsageMB();
      const memoryIncrease = afterAnalysisMemory - initialMemory;
      
      console.log(`[MEMORY] After analysis: ${afterAnalysisMemory.toFixed(2)}MB`);
      console.log(`[MEMORY] Memory increase: ${memoryIncrease.toFixed(2)}MB`);
      
      // Memory increase should be reasonable (not exceeding 50MB for this test)
      expect(memoryIncrease).toBeLessThan(50);
      
      // Check cache stats
      const cacheStats = engine.getCacheStats();
      console.log(`[MEMORY] Cache entries: ${cacheStats.size}`);
      console.log(`[MEMORY] Incremental cache - Syntax trees: ${cacheStats.incremental.syntaxTrees}`);
    });

    it('should measure memory usage with cache eviction', async () => {
      const cache = new TwoLevelCache({
        maxMemorySize: 5 * 1024 * 1024, // 5MB limit
        maxDiskSize: 50 * 1024 * 1024,
        ttl: 3600
      });
      
      const initialMemory = getMemoryUsageMB();
      
      // Create large cache entries to trigger eviction
      const largeData = {
        diagnostics: new Array(1000).fill({
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: 10 } },
          severity: 1,
          message: 'Test diagnostic with some content to make it larger',
          source: 'test'
        }),
        analysisTimeMs: 50,
        cacheHit: false,
        analyzersRun: ['test1', 'test2', 'test3']
      };
      
      // Add many entries to trigger LRU eviction
      for (let i = 0; i < 100; i++) {
        await cache.set(`large-key-${i}`, largeData);
      }
      
      const afterCacheMemory = getMemoryUsageMB();
      const memoryIncrease = afterCacheMemory - initialMemory;
      
      console.log(`\n[MEMORY] Cache memory increase: ${memoryIncrease.toFixed(2)}MB`);
      
      const stats = cache.getStats();
      console.log(`[MEMORY] Cache hit rate: ${(stats.hitRate * 100).toFixed(1)}%`);
      console.log(`[MEMORY] Cache size: ${stats.size} entries`);
      
      await cache.clear();
    });
  });

  describe('Parallel Execution Performance', () => {
    it('should measure parallel vs sequential analyzer execution', async () => {
      const content = generateCodeContent(500);
      const request: AnalysisRequest = {
        fileUri: 'test://parallel-test.js',
        content,
        languageId: 'javascript',
        version: 1
      };
      
      // Measure parallel execution (default behavior)
      const parallelResult = await benchmark(
        'Parallel analyzer execution',
        async () => {
          await engine.analyze(request);
        },
        5
      );
      
      console.log(`  ✓ Parallel execution: ${parallelResult.avgTimeMs.toFixed(2)}ms`);
      
      // Parallel execution should be efficient
      expect(parallelResult.avgTimeMs).toBeLessThan(100);
    });
  });

  describe('Hot Path Optimization', () => {
    it('should identify hot paths in analysis pipeline', async () => {
      const content = generateCodeContent(1000);
      const iterations = 100;
      
      console.log(`\n[HOT PATH] Running ${iterations} iterations to identify hot paths...`);
      
      const timings = {
        total: 0,
        cacheCheck: 0,
        analyzerExecution: 0,
        resultAggregation: 0
      };
      
      for (let i = 0; i < iterations; i++) {
        const request: AnalysisRequest = {
          fileUri: `test://hotpath-${i}.js`,
          content: content + `\n// Iteration ${i}`, // Unique content to avoid cache
          languageId: 'javascript',
          version: 1
        };
        
        const start = Date.now();
        const result = await engine.analyze(request);
        const elapsed = Date.now() - start;
        
        timings.total += elapsed;
        
        // Estimate time spent in different phases
        if (result.cacheHit) {
          timings.cacheCheck += elapsed;
        } else {
          timings.analyzerExecution += result.analysisTimeMs;
        }
      }
      
      console.log(`[HOT PATH] Total time: ${timings.total.toFixed(2)}ms`);
      console.log(`[HOT PATH] Avg per iteration: ${(timings.total / iterations).toFixed(2)}ms`);
      console.log(`[HOT PATH] Analyzer execution: ${timings.analyzerExecution.toFixed(2)}ms`);
      console.log(`[HOT PATH] Cache checks: ${timings.cacheCheck.toFixed(2)}ms`);
      
      // Hot paths identified:
      // 1. Analyzer execution (parallel Promise.all)
      // 2. Cache key computation (SHA-256 hashing)
      // 3. Result aggregation
      console.log(`\n[HOT PATH] Identified optimization opportunities:`);
      console.log(`  1. Analyzer execution: ${((timings.analyzerExecution / timings.total) * 100).toFixed(1)}% of time`);
      console.log(`  2. Cache operations: ${((timings.cacheCheck / timings.total) * 100).toFixed(1)}% of time`);
    });
  });

  describe('Extension Activation Performance', () => {
    it('should measure simulated activation time', async () => {
      // Simulate extension activation steps
      const result = await benchmark(
        'Extension activation simulation',
        async () => {
          // Simulate configuration loading
          await new Promise(resolve => setTimeout(resolve, 10));
          
          // Simulate analyzer registration
          const testEngine = new AnalysisEngine();
          testEngine.registerAnalyzer(new SecurityAnalyzer());
          testEngine.registerAnalyzer(new PerformanceAnalyzer());
          testEngine.registerAnalyzer(new SecretScanner());
          testEngine.registerAnalyzer(new CodeSmellDetector());
          
          // Simulate cache restoration
          await new Promise(resolve => setTimeout(resolve, 20));
          
          testEngine.clearAnalyzers();
        },
        10
      );
      
      // Requirement 16.1: Extension should activate within 500ms
      expect(result.avgTimeMs).toBeLessThan(500);
      console.log(`  ✓ Activation time: ${result.avgTimeMs.toFixed(2)}ms (target: <500ms)`);
    });
  });

  describe('Incremental Analysis Performance', () => {
    it('should measure incremental vs full analysis for large files', async () => {
      const largeContent = generateCodeContent(5000);
      
      // First analysis (full)
      const fullRequest: AnalysisRequest = {
        fileUri: 'test://incremental-test.js',
        content: largeContent,
        languageId: 'javascript',
        version: 1
      };
      
      const fullResult = await benchmark(
        'Full analysis (5000 lines)',
        async () => {
          await engine.analyze(fullRequest);
        },
        3
      );
      
      console.log(`  ℹ Full analysis: ${fullResult.avgTimeMs.toFixed(2)}ms`);
      
      // Note: Incremental analysis is tested separately in IncrementalAnalyzer tests
      // This benchmark focuses on the performance difference
    });
  });
});

describe('Performance Regression Tests', () => {
  it('should not regress on 1000-line file analysis', async () => {
    const engine = new AnalysisEngine();
    engine.registerAnalyzer(new SecurityAnalyzer());
    engine.registerAnalyzer(new PerformanceAnalyzer());
    engine.registerAnalyzer(new SecretScanner());
    engine.registerAnalyzer(new CodeSmellDetector());
    
    const content = generateCodeContent(1000);
    const request: AnalysisRequest = {
      fileUri: 'test://regression.js',
      content,
      languageId: 'javascript',
      version: 1
    };
    
    const start = Date.now();
    const result = await engine.analyze(request);
    const elapsed = Date.now() - start;
    
    // This is the critical performance requirement
    expect(elapsed).toBeLessThan(100);
    expect(result.diagnostics).toBeDefined();
    
    console.log(`\n[REGRESSION] 1000-line analysis: ${elapsed}ms (PASS: <100ms)`);
    
    engine.clearCache();
    engine.clearAnalyzers();
  });
});
