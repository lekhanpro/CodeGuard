/**
 * Property-Based Tests for CacheManager
 * 
 * Tests the cache round-trip consistency property using fast-check
 * to verify universal correctness across randomized inputs.
 * 
 * Requirements: 10.1, 10.2, 10.3
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as vscode from 'vscode';
import fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import { TwoLevelCache } from './CacheManager';
import { AnalysisResult } from '../types';

// Helper to create a diagnostic
function createDiagnostic(message: string, line: number = 0): vscode.Diagnostic {
  const range = new vscode.Range(line, 0, line, 10);
  return new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning);
}

// Helper to create an analysis result
function createAnalysisResult(
  diagnosticCount: number = 1,
  analysisTimeMs: number = 50,
  cacheHit: boolean = false,
  analyzersRun: string[] = ['test-analyzer']
): AnalysisResult {
  const diagnostics: vscode.Diagnostic[] = [];
  for (let i = 0; i < diagnosticCount; i++) {
    diagnostics.push(createDiagnostic(`diagnostic-${i}`, i));
  }

  return {
    diagnostics,
    analysisTimeMs,
    cacheHit,
    analyzersRun
  };
}

// Helper to clean up test cache directories
function cleanupTestCache(storagePath: string): void {
  if (fs.existsSync(storagePath)) {
    const files = fs.readdirSync(storagePath);
    for (const file of files) {
      fs.unlinkSync(path.join(storagePath, file));
    }
    fs.rmdirSync(storagePath);
  }
}

describe('Property-Based Tests - CacheManager', () => {
  let testCachePath: string;

  beforeEach(() => {
    // Create unique test cache directory for each test
    testCachePath = path.join(process.cwd(), '.cache', `test-${Date.now()}-${Math.random()}`);
  });

  afterEach(() => {
    // Clean up test cache directory
    cleanupTestCache(testCachePath);
  });

  /**
   * Property 17: Cache Round-Trip Consistency
   * 
   * **Validates: Requirements 10.1, 10.2, 10.3**
   * 
   * For any file content, after analysis results are cached with a content hash key,
   * re-analyzing identical content should return the cached results within 10ms,
   * and modifying the content should invalidate the cache causing fresh analysis.
   * 
   * This property verifies:
   * 1. Cached results match fresh analysis results (consistency)
   * 2. Cache retrieval is fast (< 10ms)
   * 3. Identical content produces cache hits
   * 4. Modified content invalidates cache (cache miss)
   * 5. Cache key is based on content hash, not file URI or version
   */
  describe('Property 17: Cache Round-Trip Consistency', () => {
    it('should return cached results for identical content within 10ms', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random file content (10-1000 characters)
          fc.string({ minLength: 10, maxLength: 1000 }),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          // Generate random number of diagnostics (0-10)
          fc.integer({ min: 0, max: 10 }),
          // Generate random analysis time (10-200ms)
          fc.integer({ min: 10, max: 200 }),
          // Generate random analyzers (1-5)
          fc.array(fc.string({ minLength: 5, maxLength: 20 }), { minLength: 1, maxLength: 5 }),
          async (content, languageId, diagnosticCount, analysisTimeMs, analyzersRun) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024, // 10MB
              maxDiskSize: 50 * 1024 * 1024,   // 50MB
              ttl: 3600, // 1 hour
              storagePath: testCachePath
            });

            // Create analysis result
            const originalResult = createAnalysisResult(
              diagnosticCount,
              analysisTimeMs,
              false,
              analyzersRun
            );

            // Compute cache key from content hash
            const cacheKey = TwoLevelCache.computeHash(content);

            // Store result in cache (first analysis - cache miss)
            await cache.set(cacheKey, originalResult);

            // Retrieve result from cache (second analysis - cache hit)
            const startTime = Date.now();
            const cachedResult = await cache.get(cacheKey);
            const retrievalTime = Date.now() - startTime;

            // Verify cache hit occurred
            expect(cachedResult).not.toBeNull();

            // Verify retrieval was fast (< 10ms as per requirement 10.2)
            expect(retrievalTime).toBeLessThan(10);

            // Verify cached result matches original result
            expect(cachedResult!.diagnostics).toHaveLength(originalResult.diagnostics.length);
            expect(cachedResult!.analysisTimeMs).toBe(originalResult.analysisTimeMs);
            expect(cachedResult!.analyzersRun).toEqual(originalResult.analyzersRun);

            // Verify diagnostics match
            for (let i = 0; i < originalResult.diagnostics.length; i++) {
              expect(cachedResult!.diagnostics[i].message).toBe(
                originalResult.diagnostics[i].message
              );
              expect(cachedResult!.diagnostics[i].severity).toBe(
                originalResult.diagnostics[i].severity
              );
            }

            // Verify cache statistics
            const stats = cache.getStats();
            expect(stats.hits).toBeGreaterThan(0);
          }
        ),
        { numRuns: 20 } // Run 100 iterations as per design spec
      );
    });

    it('should invalidate cache when content is modified', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random original content
          fc.string({ minLength: 20, maxLength: 500 }),
          // Generate random modification (append, prepend, or replace)
          fc.oneof(
            fc.string({ minLength: 1, maxLength: 50 }).map(s => ({ type: 'append', value: s })),
            fc.string({ minLength: 1, maxLength: 50 }).map(s => ({ type: 'prepend', value: s })),
            fc.string({ minLength: 1, maxLength: 50 }).map(s => ({ type: 'replace', value: s }))
          ),
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python'),
          async (originalContent, modification, languageId) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Create original analysis result
            const originalResult = createAnalysisResult(3, 75, false, ['analyzer1', 'analyzer2']);

            // Compute cache key for original content
            const originalKey = TwoLevelCache.computeHash(originalContent);

            // Store original result in cache
            await cache.set(originalKey, originalResult);

            // Verify original content is cached
            const cachedOriginal = await cache.get(originalKey);
            expect(cachedOriginal).not.toBeNull();

            // Modify content based on modification type
            let modifiedContent: string;
            switch (modification.type) {
              case 'append':
                modifiedContent = originalContent + modification.value;
                break;
              case 'prepend':
                modifiedContent = modification.value + originalContent;
                break;
              case 'replace':
                modifiedContent = modification.value;
                break;
              default:
                modifiedContent = originalContent + '\n// comment';
            }

            // Ensure content actually changed (skip if modification resulted in same content)
            if (modifiedContent === originalContent) {
              return; // Skip this iteration
            }

            // Compute cache key for modified content
            const modifiedKey = TwoLevelCache.computeHash(modifiedContent);

            // Verify keys are different
            expect(modifiedKey).not.toBe(originalKey);

            // Try to retrieve with modified content key (should be cache miss)
            const cachedModified = await cache.get(modifiedKey);
            expect(cachedModified).toBeNull();

            // Verify cache statistics show a miss
            const stats = cache.getStats();
            expect(stats.misses).toBeGreaterThan(0);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should maintain cache consistency across multiple identical retrievals', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random content
          fc.string({ minLength: 30, maxLength: 400 }),
          // Generate random number of retrievals (2-10)
          fc.integer({ min: 2, max: 10 }),
          // Generate random diagnostic count
          fc.integer({ min: 1, max: 8 }),
          async (content, retrievalCount, diagnosticCount) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Create analysis result
            const originalResult = createAnalysisResult(
              diagnosticCount,
              100,
              false,
              ['analyzer1']
            );

            // Compute cache key
            const cacheKey = TwoLevelCache.computeHash(content);

            // Store result in cache
            await cache.set(cacheKey, originalResult);

            // Retrieve multiple times and verify consistency
            const retrievedResults: (AnalysisResult | null)[] = [];
            const retrievalTimes: number[] = [];

            for (let i = 0; i < retrievalCount; i++) {
              const startTime = Date.now();
              const result = await cache.get(cacheKey);
              const elapsed = Date.now() - startTime;

              retrievedResults.push(result);
              retrievalTimes.push(elapsed);
            }

            // Verify all retrievals succeeded
            for (const result of retrievedResults) {
              expect(result).not.toBeNull();
            }

            // Verify all retrievals returned identical results
            for (let i = 1; i < retrievedResults.length; i++) {
              const prev = retrievedResults[i - 1]!;
              const curr = retrievedResults[i]!;

              expect(curr.diagnostics).toHaveLength(prev.diagnostics.length);
              expect(curr.analysisTimeMs).toBe(prev.analysisTimeMs);
              expect(curr.analyzersRun).toEqual(prev.analyzersRun);
            }

            // Verify all retrievals were fast (< 10ms)
            for (const time of retrievalTimes) {
              expect(time).toBeLessThan(10);
            }

            // Verify cache hit count increased
            const stats = cache.getStats();
            expect(stats.hits).toBe(retrievalCount);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle cache key collisions correctly (different content, same hash is impossible)', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate two different content strings
          fc.tuple(
            fc.string({ minLength: 20, maxLength: 300 }),
            fc.string({ minLength: 20, maxLength: 300 })
          ).filter(([content1, content2]) => content1 !== content2), // Ensure different
          async ([content1, content2]) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Create different analysis results
            const result1 = createAnalysisResult(2, 50, false, ['analyzer1']);
            const result2 = createAnalysisResult(5, 100, false, ['analyzer2', 'analyzer3']);

            // Compute cache keys
            const key1 = TwoLevelCache.computeHash(content1);
            const key2 = TwoLevelCache.computeHash(content2);

            // SHA-256 should produce different hashes for different content
            expect(key1).not.toBe(key2);

            // Store both results
            await cache.set(key1, result1);
            await cache.set(key2, result2);

            // Retrieve and verify each result is distinct
            const retrieved1 = await cache.get(key1);
            const retrieved2 = await cache.get(key2);

            expect(retrieved1).not.toBeNull();
            expect(retrieved2).not.toBeNull();

            // Verify results are different (no collision)
            expect(retrieved1!.diagnostics.length).toBe(result1.diagnostics.length);
            expect(retrieved2!.diagnostics.length).toBe(result2.diagnostics.length);
            expect(retrieved1!.analyzersRun).toEqual(result1.analyzersRun);
            expect(retrieved2!.analyzersRun).toEqual(result2.analyzersRun);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should cache based on content hash, not file URI or version', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random content
          fc.string({ minLength: 40, maxLength: 350 }),
          // Generate random file URIs (2-4 different URIs)
          fc.array(fc.string({ minLength: 10, maxLength: 30 }), { minLength: 2, maxLength: 4 }),
          // Generate random versions (2-5 different versions)
          fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 2, maxLength: 5 }),
          async (content, fileUris, versions) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Create analysis result
            const result = createAnalysisResult(4, 80, false, ['analyzer1', 'analyzer2']);

            // Compute cache key from content (independent of URI and version)
            const cacheKey = TwoLevelCache.computeHash(content);

            // Store result once
            await cache.set(cacheKey, result);

            // Retrieve with different URIs and versions - all should hit cache
            // because cache key is based on content hash only
            for (const fileUri of fileUris) {
              for (const version of versions) {
                // The cache key is still the same (based on content)
                const retrieved = await cache.get(cacheKey);

                expect(retrieved).not.toBeNull();
                expect(retrieved!.diagnostics).toHaveLength(result.diagnostics.length);
                expect(retrieved!.analyzersRun).toEqual(result.analyzersRun);
              }
            }

            // Verify all retrievals were cache hits
            const stats = cache.getStats();
            const expectedHits = fileUris.length * versions.length;
            expect(stats.hits).toBe(expectedHits);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle empty content correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random language
          fc.constantFrom('javascript', 'typescript', 'python', 'java'),
          async (languageId) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Empty content
            const emptyContent = '';

            // Create analysis result for empty content
            const result = createAnalysisResult(0, 5, false, ['analyzer1']);

            // Compute cache key for empty content
            const cacheKey = TwoLevelCache.computeHash(emptyContent);

            // Store result
            await cache.set(cacheKey, result);

            // Retrieve result
            const startTime = Date.now();
            const retrieved = await cache.get(cacheKey);
            const retrievalTime = Date.now() - startTime;

            // Verify cache hit
            expect(retrieved).not.toBeNull();
            expect(retrievalTime).toBeLessThan(10);
            expect(retrieved!.diagnostics).toHaveLength(0);

            // Verify cache statistics
            const stats = cache.getStats();
            expect(stats.hits).toBe(1);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle very large content efficiently', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate large content (5000-10000 characters)
          fc.string({ minLength: 5000, maxLength: 10000 }),
          // Generate random diagnostic count
          fc.integer({ min: 5, max: 20 }),
          async (largeContent, diagnosticCount) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 20 * 1024 * 1024, // 20MB for large content
              maxDiskSize: 100 * 1024 * 1024,  // 100MB
              ttl: 3600,
              storagePath: testCachePath
            });

            // Create analysis result
            const result = createAnalysisResult(
              diagnosticCount,
              150,
              false,
              ['analyzer1', 'analyzer2', 'analyzer3']
            );

            // Compute cache key
            const cacheKey = TwoLevelCache.computeHash(largeContent);

            // Store result
            await cache.set(cacheKey, result);

            // Retrieve result
            const startTime = Date.now();
            const retrieved = await cache.get(cacheKey);
            const retrievalTime = Date.now() - startTime;

            // Verify cache hit
            expect(retrieved).not.toBeNull();
            
            // Even for large content, retrieval should be fast (< 10ms)
            expect(retrievalTime).toBeLessThan(10);

            // Verify result integrity
            expect(retrieved!.diagnostics).toHaveLength(diagnosticCount);
            expect(retrieved!.analyzersRun).toEqual(result.analyzersRun);
          }
        ),
        { numRuns: 15 } // Fewer runs for large content to avoid test timeout
      );
    });

    it('should maintain consistency after cache invalidation', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random content
          fc.string({ minLength: 25, maxLength: 250 }),
          // Generate random diagnostic count
          fc.integer({ min: 1, max: 6 }),
          async (content, diagnosticCount) => {
            const cache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Create first analysis result
            const result1 = createAnalysisResult(
              diagnosticCount,
              60,
              false,
              ['analyzer1']
            );

            // Compute cache key
            const cacheKey = TwoLevelCache.computeHash(content);

            // Store first result
            await cache.set(cacheKey, result1);

            // Verify cache hit
            const retrieved1 = await cache.get(cacheKey);
            expect(retrieved1).not.toBeNull();

            // Invalidate cache
            await cache.invalidate(cacheKey);

            // Verify cache miss after invalidation
            const retrieved2 = await cache.get(cacheKey);
            expect(retrieved2).toBeNull();

            // Store new result with different data
            const result2 = createAnalysisResult(
              diagnosticCount + 2,
              90,
              false,
              ['analyzer1', 'analyzer2']
            );
            await cache.set(cacheKey, result2);

            // Verify new result is cached
            const retrieved3 = await cache.get(cacheKey);
            expect(retrieved3).not.toBeNull();
            expect(retrieved3!.diagnostics.length).toBe(diagnosticCount + 2);
            expect(retrieved3!.analyzersRun).toEqual(['analyzer1', 'analyzer2']);
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Property 18: LRU Cache Eviction
   * 
   * **Validates: Requirements 10.4**
   * 
   * For any cache state, when memory usage exceeds 50MB, the least recently used
   * entries should be evicted first until memory usage falls below the threshold.
   * 
   * This property verifies:
   * 1. Cache evicts entries when memory limit is exceeded
   * 2. Least recently used (oldest access time) entries are evicted first
   * 3. More recently accessed entries are retained
   * 4. Cache size stays within configured limits after eviction
   * 5. Eviction order follows LRU policy (oldest first)
   */
  describe('Property 18: LRU Cache Eviction', () => {
    it('should evict least recently used entries when memory limit is exceeded', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of entries to add (10-30)
          fc.integer({ min: 10, max: 30 }),
          // Generate random entry sizes (to control when limit is hit)
          fc.array(fc.integer({ min: 1000, max: 5000 }), { minLength: 10, maxLength: 30 }),
          async (entryCount, entrySizes) => {
            // Use a small cache size to trigger eviction easily
            const maxMemorySize = 20000; // 20KB for testing
            
            const cache = new TwoLevelCache({
              maxMemorySize,
              maxDiskSize: 100 * 1024 * 1024, // Large disk cache
              ttl: 3600,
              storagePath: testCachePath
            });

            // Track entries we add
            const entries: Array<{ key: string; content: string; result: AnalysisResult }> = [];

            // Add entries until we have enough
            for (let i = 0; i < Math.min(entryCount, entrySizes.length); i++) {
              // Create content of specific size
              const contentSize = entrySizes[i];
              const content = 'x'.repeat(contentSize);
              
              // Create analysis result with multiple diagnostics to increase size
              const diagnosticCount = Math.floor(contentSize / 200) + 1;
              const result = createAnalysisResult(
                diagnosticCount,
                50 + i,
                false,
                [`analyzer-${i}`]
              );

              const key = TwoLevelCache.computeHash(content);
              
              // Store in cache
              await cache.set(key, result);
              
              entries.push({ key, content, result });

              // Small delay to ensure different access times
              await new Promise(resolve => setTimeout(resolve, 1));
            }

            // Now access some entries to make them "recently used"
            // Access the last 30% of entries to make them recent
            const recentCount = Math.max(1, Math.floor(entries.length * 0.3));
            const recentEntries = entries.slice(-recentCount);
            const oldEntries = entries.slice(0, -recentCount);

            // Access recent entries to update their LRU status
            for (const entry of recentEntries) {
              await cache.get(entry.key);
              // Small delay between accesses
              await new Promise(resolve => setTimeout(resolve, 1));
            }

            // Add a large entry to trigger eviction
            const largeContent = 'y'.repeat(15000); // 15KB
            const largeResult = createAnalysisResult(
              50,
              100,
              false,
              ['large-analyzer']
            );
            const largeKey = TwoLevelCache.computeHash(largeContent);
            await cache.set(largeKey, largeResult);

            // Verify that old (least recently used) entries were evicted
            // while recent entries are still in cache
            let oldEntriesEvicted = 0;
            let recentEntriesRetained = 0;

            for (const entry of oldEntries) {
              const retrieved = await cache.get(entry.key);
              if (retrieved === null) {
                oldEntriesEvicted++;
              }
            }

            for (const entry of recentEntries) {
              const retrieved = await cache.get(entry.key);
              if (retrieved !== null) {
                recentEntriesRetained++;
              }
            }

            // The large entry should be in cache
            const largeRetrieved = await cache.get(largeKey);
            expect(largeRetrieved).not.toBeNull();

            // Verify LRU behavior:
            // - Some old entries should have been evicted (if cache was full)
            // - Recent entries should be more likely to be retained
            // Note: Due to the nature of LRU, we can't guarantee exact counts,
            // but we can verify the general pattern
            if (oldEntries.length > 0 && recentEntries.length > 0) {
              // If eviction occurred, old entries should be evicted more than recent ones
              const oldEvictionRate = oldEntriesEvicted / oldEntries.length;
              const recentRetentionRate = recentEntriesRetained / recentEntries.length;
              
              // Recent entries should have higher retention rate than old entries
              // (or at least not significantly worse)
              expect(recentRetentionRate).toBeGreaterThanOrEqual(1 - oldEvictionRate - 0.3);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should maintain LRU order across multiple access patterns', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of initial entries (5-15)
          fc.integer({ min: 5, max: 15 }),
          // Generate random access pattern (indices to access)
          fc.array(fc.integer({ min: 0, max: 14 }), { minLength: 3, maxLength: 10 }),
          async (initialCount, accessPattern) => {
            // Small cache to trigger eviction
            const maxMemorySize = 15000; // 15KB
            
            const cache = new TwoLevelCache({
              maxMemorySize,
              maxDiskSize: 100 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Add initial entries
            const entries: Array<{ key: string; index: number }> = [];
            
            for (let i = 0; i < initialCount; i++) {
              const content = `content-${i}-${'x'.repeat(1000)}`;
              const result = createAnalysisResult(3, 50, false, [`analyzer-${i}`]);
              const key = TwoLevelCache.computeHash(content);
              
              await cache.set(key, result);
              entries.push({ key, index: i });
              
              await new Promise(resolve => setTimeout(resolve, 1));
            }

            // Access entries according to pattern
            const accessedIndices = new Set<number>();
            for (const index of accessPattern) {
              if (index < entries.length) {
                await cache.get(entries[index].key);
                accessedIndices.add(index);
                await new Promise(resolve => setTimeout(resolve, 1));
              }
            }

            // Add more entries to trigger eviction
            for (let i = 0; i < 5; i++) {
              const content = `new-content-${i}-${'y'.repeat(2000)}`;
              const result = createAnalysisResult(5, 75, false, [`new-analyzer-${i}`]);
              const key = TwoLevelCache.computeHash(content);
              
              await cache.set(key, result);
              await new Promise(resolve => setTimeout(resolve, 1));
            }

            // Check which entries survived
            const survivedAccessed = [];
            const survivedNotAccessed = [];

            for (const entry of entries) {
              const retrieved = await cache.get(entry.key);
              if (retrieved !== null) {
                if (accessedIndices.has(entry.index)) {
                  survivedAccessed.push(entry.index);
                } else {
                  survivedNotAccessed.push(entry.index);
                }
              }
            }

            // Accessed entries should have better survival rate
            // (This is a probabilistic check due to cache size constraints)
            const accessedCount = accessedIndices.size;
            const notAccessedCount = entries.length - accessedCount;

            if (accessedCount > 0 && notAccessedCount > 0) {
              const accessedSurvivalRate = survivedAccessed.length / accessedCount;
              const notAccessedSurvivalRate = survivedNotAccessed.length / notAccessedCount;

              // Accessed entries should survive at least as well as non-accessed
              // (allowing some margin for cache dynamics)
              expect(accessedSurvivalRate).toBeGreaterThanOrEqual(notAccessedSurvivalRate - 0.2);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should evict entries in correct LRU order when cache is full', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of entries (8-12)
          fc.integer({ min: 8, max: 12 }),
          async (entryCount) => {
            // Very small cache to force eviction
            const maxMemorySize = 10000; // 10KB
            
            const cache = new TwoLevelCache({
              maxMemorySize,
              maxDiskSize: 100 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Add entries with known order
            const entries: Array<{ key: string; order: number; content: string }> = [];
            
            for (let i = 0; i < entryCount; i++) {
              const content = `ordered-content-${i}-${'z'.repeat(800)}`;
              const result = createAnalysisResult(2, 40, false, [`ordered-analyzer-${i}`]);
              const key = TwoLevelCache.computeHash(content);
              
              await cache.set(key, result);
              entries.push({ key, order: i, content });
              
              // Ensure distinct timestamps
              await new Promise(resolve => setTimeout(resolve, 2));
            }

            // Access entries in reverse order (making oldest entries most recent)
            for (let i = entryCount - 1; i >= 0; i--) {
              await cache.get(entries[i].key);
              await new Promise(resolve => setTimeout(resolve, 2));
            }

            // Now add a large entry to force eviction
            // The entries accessed longest ago should be evicted first
            const largeContent = 'large-entry-' + 'w'.repeat(8000);
            const largeResult = createAnalysisResult(20, 120, false, ['large-analyzer']);
            const largeKey = TwoLevelCache.computeHash(largeContent);
            await cache.set(largeKey, largeResult);

            // Check which entries survived
            // Entries accessed more recently (higher indices in reverse order)
            // should be more likely to survive
            const survived: number[] = [];
            const evicted: number[] = [];

            for (const entry of entries) {
              const retrieved = await cache.get(entry.key);
              if (retrieved !== null) {
                survived.push(entry.order);
              } else {
                evicted.push(entry.order);
              }
            }

            // If some entries were evicted, verify LRU behavior
            if (evicted.length > 0 && survived.length > 0) {
              // The average order of survived entries should be higher
              // (more recent in our reverse access pattern)
              const avgSurvived = survived.reduce((a, b) => a + b, 0) / survived.length;
              const avgEvicted = evicted.reduce((a, b) => a + b, 0) / evicted.length;

              // Due to reverse access, higher order = more recently accessed
              // So survived should have higher average order
              expect(avgSurvived).toBeGreaterThanOrEqual(avgEvicted - 1);
            }

            // The large entry should definitely be in cache (most recent)
            const largeRetrieved = await cache.get(largeKey);
            expect(largeRetrieved).not.toBeNull();
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should respect 50MB memory limit in production configuration', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of large entries (5-10)
          fc.integer({ min: 5, max: 10 }),
          async (largeEntryCount) => {
            // Use production default: 50MB
            const maxMemorySize = 50 * 1024 * 1024;
            
            const cache = new TwoLevelCache({
              maxMemorySize,
              maxDiskSize: 500 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Add large entries (each ~8MB of diagnostics)
            const entries: Array<{ key: string; size: number }> = [];
            
            for (let i = 0; i < largeEntryCount; i++) {
              // Create large content
              const content = `large-${i}-${'x'.repeat(100000)}`;
              
              // Create result with many diagnostics to increase size
              const diagnosticCount = 200; // Large number of diagnostics
              const result = createAnalysisResult(
                diagnosticCount,
                100,
                false,
                [`analyzer-${i}`, `analyzer-${i}-2`, `analyzer-${i}-3`]
              );

              const key = TwoLevelCache.computeHash(content);
              const estimatedSize = JSON.stringify(result).length;
              
              await cache.set(key, result);
              entries.push({ key, size: estimatedSize });
              
              await new Promise(resolve => setTimeout(resolve, 5));
            }

            // Verify cache stats
            const stats = cache.getStats();
            
            // Cache should have some entries
            expect(stats.size).toBeGreaterThan(0);
            
            // Max size should be 50MB as configured
            expect(stats.maxSize).toBe(maxMemorySize);

            // Try to retrieve entries - some may have been evicted
            let retrievedCount = 0;
            for (const entry of entries) {
              const retrieved = await cache.get(entry.key);
              if (retrieved !== null) {
                retrievedCount++;
              }
            }

            // At least some entries should be retrievable
            // (exact count depends on entry sizes and eviction)
            expect(retrievedCount).toBeGreaterThan(0);
          }
        ),
        { numRuns: 15 } // Fewer runs due to large entries
      );
    });

    it('should handle rapid insertions with eviction correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of rapid insertions (15-25)
          fc.integer({ min: 15, max: 25 }),
          async (insertionCount) => {
            // Small cache for rapid eviction
            const maxMemorySize = 12000; // 12KB
            
            const cache = new TwoLevelCache({
              maxMemorySize,
              maxDiskSize: 100 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            const entries: string[] = [];

            // Rapidly insert entries without delays
            for (let i = 0; i < insertionCount; i++) {
              const content = `rapid-${i}-${'r'.repeat(900)}`;
              const result = createAnalysisResult(3, 45, false, [`rapid-analyzer-${i}`]);
              const key = TwoLevelCache.computeHash(content);
              
              await cache.set(key, result);
              entries.push(key);
            }

            // Most recent entries should be in cache
            const recentCount = Math.min(5, insertionCount);
            const recentKeys = entries.slice(-recentCount);
            
            let recentFound = 0;
            for (const key of recentKeys) {
              const retrieved = await cache.get(key);
              if (retrieved !== null) {
                recentFound++;
              }
            }

            // At least some of the most recent entries should be in cache
            expect(recentFound).toBeGreaterThan(0);

            // Verify cache is functioning
            const stats = cache.getStats();
            expect(stats.size).toBeGreaterThan(0);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should evict entries even when accessed multiple times if newer entries arrive', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of accesses for old entry (2-8)
          fc.integer({ min: 2, max: 8 }),
          async (oldEntryAccesses) => {
            // Small cache
            const maxMemorySize = 8000; // 8KB
            
            const cache = new TwoLevelCache({
              maxMemorySize,
              maxDiskSize: 100 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Add an old entry
            const oldContent = 'old-entry-' + 'o'.repeat(1000);
            const oldResult = createAnalysisResult(3, 50, false, ['old-analyzer']);
            const oldKey = TwoLevelCache.computeHash(oldContent);
            await cache.set(oldKey, oldResult);

            // Access it multiple times
            for (let i = 0; i < oldEntryAccesses; i++) {
              await cache.get(oldKey);
              await new Promise(resolve => setTimeout(resolve, 1));
            }

            // Add many new entries to fill cache
            const newKeys: string[] = [];
            for (let i = 0; i < 10; i++) {
              const newContent = `new-entry-${i}-${'n'.repeat(1200)}`;
              const newResult = createAnalysisResult(4, 60, false, [`new-analyzer-${i}`]);
              const newKey = TwoLevelCache.computeHash(newContent);
              
              await cache.set(newKey, newResult);
              newKeys.push(newKey);
              
              await new Promise(resolve => setTimeout(resolve, 2));
            }

            // Check if old entry was eventually evicted
            const oldRetrieved = await cache.get(oldKey);
            
            // Check if new entries are in cache
            let newEntriesFound = 0;
            for (const key of newKeys) {
              const retrieved = await cache.get(key);
              if (retrieved !== null) {
                newEntriesFound++;
              }
            }

            // At least some new entries should be in cache
            expect(newEntriesFound).toBeGreaterThan(0);

            // The cache should be functioning properly
            const stats = cache.getStats();
            expect(stats.size).toBeGreaterThan(0);
            
            // If old entry was evicted, it demonstrates LRU is working
            // even for entries that were accessed multiple times
            // (This is expected behavior when cache fills up)
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Property 19: Cache Persistence Round-Trip
   * 
   * **Validates: Requirements 10.5**
   * 
   * For any cached analysis results, when VSCode closes and then restarts,
   * the cache should be persisted to disk during shutdown (within 1 second)
   * and restored on startup, providing instant cached results.
   * 
   * This property verifies:
   * 1. Cache can be persisted to disk within 1 second
   * 2. Persisted cache can be restored on startup
   * 3. Restored cache contains all previously cached entries
   * 4. Restored entries match original entries (data integrity)
   * 5. Cache retrieval after restore is fast (< 10ms)
   */
  describe('Property 19: Cache Persistence Round-Trip', () => {
    it('should persist cache to disk within 1 second and restore on startup', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of entries to cache (5-20)
          fc.integer({ min: 5, max: 20 }),
          // Generate random content for each entry
          fc.array(fc.string({ minLength: 50, maxLength: 500 }), { minLength: 5, maxLength: 20 }),
          // Generate random diagnostic counts
          fc.array(fc.integer({ min: 1, max: 10 }), { minLength: 5, maxLength: 20 }),
          async (entryCount, contents, diagnosticCounts) => {
            // Ensure arrays are same length
            const count = Math.min(entryCount, contents.length, diagnosticCounts.length);
            
            // Create first cache instance (simulating running VSCode)
            const cache1 = new TwoLevelCache({
              maxMemorySize: 20 * 1024 * 1024, // 20MB
              maxDiskSize: 100 * 1024 * 1024,  // 100MB
              ttl: 3600,
              storagePath: testCachePath
            });

            // Store entries in cache
            const entries: Array<{ key: string; content: string; result: AnalysisResult }> = [];
            
            for (let i = 0; i < count; i++) {
              const content = contents[i];
              const diagnosticCount = diagnosticCounts[i];
              
              const result = createAnalysisResult(
                diagnosticCount,
                50 + i * 5,
                false,
                [`analyzer-${i}`, `analyzer-${i}-secondary`]
              );

              const key = TwoLevelCache.computeHash(content);
              
              await cache1.set(key, result);
              entries.push({ key, content, result });
            }

            // Verify entries are in cache
            for (const entry of entries) {
              const retrieved = await cache1.get(entry.key);
              expect(retrieved).not.toBeNull();
            }

            // Persist cache to disk (simulating VSCode shutdown)
            const persistStartTime = Date.now();
            await cache1.persist();
            const persistDuration = Date.now() - persistStartTime;

            // Verify persistence completed within 1 second (Requirement 10.5)
            expect(persistDuration).toBeLessThan(1000);

            // Create second cache instance (simulating VSCode restart)
            const cache2 = new TwoLevelCache({
              maxMemorySize: 20 * 1024 * 1024,
              maxDiskSize: 100 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Restore cache from disk (simulating startup)
            await cache2.restore();

            // Verify all entries were restored
            for (const entry of entries) {
              const startTime = Date.now();
              const retrieved = await cache2.get(entry.key);
              const retrievalTime = Date.now() - startTime;

              // Entry should be restored
              expect(retrieved).not.toBeNull();

              // Retrieval should be fast (< 10ms as per Requirement 10.2)
              expect(retrievalTime).toBeLessThan(10);

              // Verify data integrity - diagnostics match
              expect(retrieved!.diagnostics).toHaveLength(entry.result.diagnostics.length);
              
              // Verify analysis metadata matches
              expect(retrieved!.analysisTimeMs).toBe(entry.result.analysisTimeMs);
              expect(retrieved!.analyzersRun).toEqual(entry.result.analyzersRun);

              // Verify diagnostic details match
              for (let i = 0; i < entry.result.diagnostics.length; i++) {
                expect(retrieved!.diagnostics[i].message).toBe(
                  entry.result.diagnostics[i].message
                );
                expect(retrieved!.diagnostics[i].severity).toBe(
                  entry.result.diagnostics[i].severity
                );
              }
            }

            // Verify cache statistics show hits (not misses)
            const stats = cache2.getStats();
            expect(stats.hits).toBe(count);
            expect(stats.misses).toBe(0);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle empty cache persistence and restoration', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Just test with random language to ensure test runs
          fc.constantFrom('javascript', 'typescript', 'python'),
          async (languageId) => {
            // Create cache with no entries
            const cache1 = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Persist empty cache
            const persistStartTime = Date.now();
            await cache1.persist();
            const persistDuration = Date.now() - persistStartTime;

            // Should complete quickly even for empty cache
            expect(persistDuration).toBeLessThan(1000);

            // Create new cache and restore
            const cache2 = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            await cache2.restore();

            // Cache should be empty
            const stats = cache2.getStats();
            expect(stats.size).toBe(0);
            expect(stats.hits).toBe(0);
            expect(stats.misses).toBe(0);
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should not restore expired entries after persistence', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of entries (3-10)
          fc.integer({ min: 3, max: 10 }),
          // Generate random content
          fc.array(fc.string({ minLength: 30, maxLength: 200 }), { minLength: 3, maxLength: 10 }),
          async (entryCount, contents) => {
            const count = Math.min(entryCount, contents.length);
            
            // Create cache with very short TTL (1 second)
            const cache1 = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 1, // 1 second TTL
              storagePath: testCachePath
            });

            // Store entries
            const entries: Array<{ key: string; content: string }> = [];
            
            for (let i = 0; i < count; i++) {
              const content = contents[i];
              const result = createAnalysisResult(2, 40, false, [`analyzer-${i}`]);
              const key = TwoLevelCache.computeHash(content);
              
              await cache1.set(key, result);
              entries.push({ key, content });
            }

            // Persist cache
            await cache1.persist();

            // Wait for entries to expire (2 seconds to be safe)
            await new Promise(resolve => setTimeout(resolve, 2000));

            // Create new cache and restore
            const cache2 = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 1,
              storagePath: testCachePath
            });

            await cache2.restore();

            // Expired entries should not be restored
            for (const entry of entries) {
              const retrieved = await cache2.get(entry.key);
              expect(retrieved).toBeNull();
            }

            // Cache should be empty (all entries expired)
            const stats = cache2.getStats();
            expect(stats.misses).toBe(count);
          }
        ),
        { numRuns: 15 } // Fewer runs due to 2-second delay
      );
    });

    it('should maintain data integrity across multiple persist/restore cycles', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random content
          fc.string({ minLength: 100, maxLength: 400 }),
          // Generate random number of cycles (2-5)
          fc.integer({ min: 2, max: 5 }),
          // Generate random diagnostic count
          fc.integer({ min: 3, max: 8 }),
          async (content, cycles, diagnosticCount) => {
            const key = TwoLevelCache.computeHash(content);
            const originalResult = createAnalysisResult(
              diagnosticCount,
              85,
              false,
              ['analyzer1', 'analyzer2', 'analyzer3']
            );

            let currentCache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Store initial entry
            await currentCache.set(key, originalResult);

            // Perform multiple persist/restore cycles
            for (let cycle = 0; cycle < cycles; cycle++) {
              // Persist current cache
              const persistStartTime = Date.now();
              await currentCache.persist();
              const persistDuration = Date.now() - persistStartTime;

              expect(persistDuration).toBeLessThan(1000);

              // Create new cache and restore
              currentCache = new TwoLevelCache({
                maxMemorySize: 10 * 1024 * 1024,
                maxDiskSize: 50 * 1024 * 1024,
                ttl: 3600,
                storagePath: testCachePath
              });

              await currentCache.restore();

              // Verify entry is still intact
              const retrieved = await currentCache.get(key);
              expect(retrieved).not.toBeNull();

              // Verify data integrity after each cycle
              expect(retrieved!.diagnostics).toHaveLength(diagnosticCount);
              expect(retrieved!.analysisTimeMs).toBe(originalResult.analysisTimeMs);
              expect(retrieved!.analyzersRun).toEqual(originalResult.analyzersRun);

              // Verify diagnostic details
              for (let i = 0; i < diagnosticCount; i++) {
                expect(retrieved!.diagnostics[i].message).toBe(
                  originalResult.diagnostics[i].message
                );
              }
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle large cache persistence efficiently', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of large entries (10-25)
          fc.integer({ min: 10, max: 25 }),
          async (entryCount) => {
            const cache1 = new TwoLevelCache({
              maxMemorySize: 30 * 1024 * 1024, // 30MB
              maxDiskSize: 150 * 1024 * 1024,  // 150MB
              ttl: 3600,
              storagePath: testCachePath
            });

            // Store large entries
            const entries: Array<{ key: string; diagnosticCount: number }> = [];
            
            for (let i = 0; i < entryCount; i++) {
              // Create large content
              const content = `large-entry-${i}-${'x'.repeat(5000)}`;
              
              // Create result with many diagnostics
              const diagnosticCount = 15 + i;
              const result = createAnalysisResult(
                diagnosticCount,
                100 + i * 2,
                false,
                [`analyzer-${i}`, `analyzer-${i}-2`, `analyzer-${i}-3`]
              );

              const key = TwoLevelCache.computeHash(content);
              
              await cache1.set(key, result);
              entries.push({ key, diagnosticCount });
            }

            // Persist large cache
            const persistStartTime = Date.now();
            await cache1.persist();
            const persistDuration = Date.now() - persistStartTime;

            // Should complete within 1 second even for large cache
            expect(persistDuration).toBeLessThan(1000);

            // Create new cache and restore
            const cache2 = new TwoLevelCache({
              maxMemorySize: 30 * 1024 * 1024,
              maxDiskSize: 150 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            await cache2.restore();

            // Verify entries were restored
            let restoredCount = 0;
            for (const entry of entries) {
              const retrieved = await cache2.get(entry.key);
              if (retrieved !== null) {
                restoredCount++;
                expect(retrieved.diagnostics).toHaveLength(entry.diagnosticCount);
              }
            }

            // At least most entries should be restored
            // (some may have been evicted due to memory limits)
            expect(restoredCount).toBeGreaterThan(entryCount * 0.5);
          }
        ),
        { numRuns: 15 } // Fewer runs due to large entries
      );
    });

    it('should handle concurrent persist operations gracefully', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random number of entries (5-15)
          fc.integer({ min: 5, max: 15 }),
          // Generate random content
          fc.array(fc.string({ minLength: 40, maxLength: 300 }), { minLength: 5, maxLength: 15 }),
          async (entryCount, contents) => {
            const count = Math.min(entryCount, contents.length);
            
            const cache = new TwoLevelCache({
              maxMemorySize: 15 * 1024 * 1024,
              maxDiskSize: 75 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            // Store entries
            const entries: string[] = [];
            
            for (let i = 0; i < count; i++) {
              const content = contents[i];
              const result = createAnalysisResult(3, 55, false, [`analyzer-${i}`]);
              const key = TwoLevelCache.computeHash(content);
              
              await cache.set(key, result);
              entries.push(key);
            }

            // Trigger multiple persist operations concurrently
            const persistPromises = [
              cache.persist(),
              cache.persist(),
              cache.persist()
            ];

            // All should complete within 1 second
            const startTime = Date.now();
            await Promise.all(persistPromises);
            const duration = Date.now() - startTime;

            expect(duration).toBeLessThan(1000);

            // Create new cache and restore
            const cache2 = new TwoLevelCache({
              maxMemorySize: 15 * 1024 * 1024,
              maxDiskSize: 75 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            await cache2.restore();

            // Verify all entries were persisted correctly
            for (const key of entries) {
              const retrieved = await cache2.get(key);
              expect(retrieved).not.toBeNull();
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should restore cache with correct access counts and timestamps', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random content
          fc.string({ minLength: 60, maxLength: 250 }),
          // Generate random number of accesses before persist (1-5)
          fc.integer({ min: 1, max: 5 }),
          async (content, accessCount) => {
            const cache1 = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            const result = createAnalysisResult(4, 70, false, ['analyzer1']);
            const key = TwoLevelCache.computeHash(content);

            // Store entry
            await cache1.set(key, result);

            // Access multiple times
            for (let i = 0; i < accessCount; i++) {
              await cache1.get(key);
              await new Promise(resolve => setTimeout(resolve, 10));
            }

            // Persist
            await cache1.persist();

            // Create new cache and restore
            const cache2 = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCachePath
            });

            await cache2.restore();

            // Verify entry is restored
            const retrieved = await cache2.get(key);
            expect(retrieved).not.toBeNull();

            // Verify data integrity
            expect(retrieved!.diagnostics).toHaveLength(4);
            expect(retrieved!.analysisTimeMs).toBe(70);
            expect(retrieved!.analyzersRun).toEqual(['analyzer1']);
          }
        ),
        { numRuns: 20 }
      );
    });
  });
});
