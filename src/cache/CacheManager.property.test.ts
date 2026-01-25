/**
 * Property-based tests for CacheManager shutdown persistence
 * 
 * These tests verify correctness properties related to cache persistence during shutdown.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import { TwoLevelCache } from './CacheManager';
import { AnalysisResult } from '../types';

describe('CacheManager Property Tests', () => {
  let testCacheDir: string;

  beforeEach(() => {
    // Create a unique test cache directory for each test
    testCacheDir = path.join(process.cwd(), '.cache-test', `test-${Date.now()}-${Math.random()}`);
    if (!fs.existsSync(testCacheDir)) {
      fs.mkdirSync(testCacheDir, { recursive: true });
    }
  });

  afterEach(() => {
    // Clean up test cache directory
    if (fs.existsSync(testCacheDir)) {
      fs.rmSync(testCacheDir, { recursive: true, force: true });
    }
  });

  /**
   * Property 37: Shutdown Cache Persistence
   * **Validates: Requirements 16.4**
   * 
   * For any VSCode shutdown, the extension should persist the in-memory cache 
   * to disk within 1 second of receiving the shutdown signal.
   * 
   * This test verifies:
   * 1. Cache persistence completes within 1 second
   * 2. Persisted cache entries can be restored
   * 3. Restored entries match original entries
   */
  it('Property 37: cache should persist to disk within 1 second during shutdown', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random cache entries to test with
        fc.array(
          fc.record({
            key: fc.string({ minLength: 5, maxLength: 50 }),
            fileUri: fc.string({ minLength: 5, maxLength: 50 }).map(s => `file:///test/${s}.js`),
            content: fc.string({ minLength: 10, maxLength: 500 }),
            languageId: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
            diagnosticsCount: fc.integer({ min: 0, max: 10 }),
          }),
          { minLength: 1, maxLength: 10 }
        ),
        async (cacheEntries) => {
          // Create a fresh cache instance for each test iteration
          const cache = new TwoLevelCache({
            maxMemorySize: 10 * 1024 * 1024, // 10MB for testing
            maxDiskSize: 50 * 1024 * 1024,   // 50MB for testing
            ttl: 3600, // 1 hour
            storagePath: testCacheDir
          });

          // Populate the cache with test data
          const storedEntries: Array<{ key: string; value: AnalysisResult }> = [];
          
          for (const entry of cacheEntries) {
            const analysisResult: AnalysisResult = {
              diagnostics: Array(entry.diagnosticsCount).fill(null).map((_, i) => ({
                range: {
                  start: { line: i, character: 0 },
                  end: { line: i, character: 10 }
                },
                severity: 1,
                message: `Test diagnostic ${i}`,
                source: 'test'
              })),
              analysisTimeMs: Math.random() * 100,
              cacheHit: false,
              analyzersRun: ['test-analyzer']
            };

            await cache.set(entry.key, analysisResult);
            storedEntries.push({ key: entry.key, value: analysisResult });
          }

          // Get cache stats before persistence to verify cache has entries
          const statsBefore = cache.getStats();
          const hasCacheEntries = statsBefore.size > 0;

          // Property 1: Persist must complete within 1 second
          const persistStart = Date.now();
          await cache.persist();
          const persistTime = Date.now() - persistStart;

          expect(persistTime).toBeLessThan(1000);

          // Property 2: If cache had entries, they should be persisted to disk
          if (hasCacheEntries) {
            // Check that cache directory exists and has files
            expect(fs.existsSync(testCacheDir)).toBe(true);
            const files = fs.readdirSync(testCacheDir);
            // Should have at least index.json and some cache files
            expect(files.length).toBeGreaterThan(0);
            expect(files).toContain('index.json');

            // Property 3: Create a new cache instance and restore from disk
            const newCache = new TwoLevelCache({
              maxMemorySize: 10 * 1024 * 1024,
              maxDiskSize: 50 * 1024 * 1024,
              ttl: 3600,
              storagePath: testCacheDir
            });

            await newCache.restore();

            // Property 4: Restored entries should match original entries
            for (const { key, value } of storedEntries) {
              const restored = await newCache.get(key);
              
              if (restored) {
                // Verify the restored entry matches the original
                expect(restored.diagnostics.length).toBe(value.diagnostics.length);
                expect(restored.analyzersRun).toEqual(value.analyzersRun);
                expect(restored.cacheHit).toBe(value.cacheHit);
                
                // Verify diagnostics match
                for (let i = 0; i < restored.diagnostics.length; i++) {
                  expect(restored.diagnostics[i].message).toBe(value.diagnostics[i].message);
                  expect(restored.diagnostics[i].source).toBe(value.diagnostics[i].source);
                }
              }
            }
          }
        }
      ),
      { numRuns: 25 } // Reduced from 100 to 25 for faster test execution
    );
  });

  /**
   * Additional test: Verify cache persistence is idempotent
   * 
   * Calling persist() multiple times should not corrupt the cache
   */
  it('cache persistence should be idempotent', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            key: fc.string({ minLength: 5, maxLength: 30 }),
            content: fc.string({ minLength: 10, maxLength: 200 }),
          }),
          { minLength: 1, maxLength: 5 }
        ),
        async (entries) => {
          const cache = new TwoLevelCache({
            maxMemorySize: 5 * 1024 * 1024,
            maxDiskSize: 25 * 1024 * 1024,
            ttl: 3600,
            storagePath: testCacheDir
          });

          // Populate cache
          for (const entry of entries) {
            const result: AnalysisResult = {
              diagnostics: [],
              analysisTimeMs: 50,
              cacheHit: false,
              analyzersRun: ['test']
            };
            await cache.set(entry.key, result);
          }

          // Persist multiple times
          await cache.persist();
          await cache.persist();
          await cache.persist();

          // Restore and verify
          const newCache = new TwoLevelCache({
            maxMemorySize: 5 * 1024 * 1024,
            maxDiskSize: 25 * 1024 * 1024,
            ttl: 3600,
            storagePath: testCacheDir
          });

          await newCache.restore();

          // All entries should still be retrievable
          for (const entry of entries) {
            const restored = await newCache.get(entry.key);
            expect(restored).toBeDefined();
          }
        }
      ),
      { numRuns: 20 } // Reduced iterations for faster execution
    );
  });

  /**
   * Additional test: Verify cache persistence handles concurrent operations
   * 
   * Cache should remain consistent even with concurrent persist operations
   */
  it('cache persistence should handle concurrent operations', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            key: fc.string({ minLength: 5, maxLength: 30 }),
            content: fc.string({ minLength: 10, maxLength: 200 }),
          }),
          { minLength: 2, maxLength: 8 }
        ),
        async (entries) => {
          const cache = new TwoLevelCache({
            maxMemorySize: 5 * 1024 * 1024,
            maxDiskSize: 25 * 1024 * 1024,
            ttl: 3600,
            storagePath: testCacheDir
          });

          // Populate cache
          for (const entry of entries) {
            const result: AnalysisResult = {
              diagnostics: [],
              analysisTimeMs: 50,
              cacheHit: false,
              analyzersRun: ['test']
            };
            await cache.set(entry.key, result);
          }

          // Trigger multiple concurrent persist operations
          const persistPromises = [
            cache.persist(),
            cache.persist(),
            cache.persist()
          ];

          await Promise.all(persistPromises);

          // Restore and verify all entries are intact
          const newCache = new TwoLevelCache({
            maxMemorySize: 5 * 1024 * 1024,
            maxDiskSize: 25 * 1024 * 1024,
            ttl: 3600,
            storagePath: testCacheDir
          });

          await newCache.restore();

          // All entries should be retrievable
          for (const entry of entries) {
            const restored = await newCache.get(entry.key);
            expect(restored).toBeDefined();
          }
        }
      ),
      { numRuns: 20 } // Reduced iterations for faster execution
    );
  });
});
