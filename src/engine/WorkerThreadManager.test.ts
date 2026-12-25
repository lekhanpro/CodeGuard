/**
 * Unit tests for WorkerThreadManager
 * 
 * Tests the worker thread manager's ability to:
 * - Initialize and manage worker threads
 * - Send requests and receive responses
 * - Handle worker errors and restarts
 * - Shutdown gracefully
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { WorkerThreadManager } from './WorkerThreadManager';
import { AnalysisRequest } from '../types';

describe('WorkerThreadManager', () => {
  let manager: WorkerThreadManager;

  beforeEach(async () => {
    manager = new WorkerThreadManager(5000);
  });

  afterEach(async () => {
    if (manager && manager.isInitialized()) {
      await manager.shutdown();
    }
  });

  describe('Initialization', () => {
    it('should initialize worker thread', async () => {
      await manager.initialize();
      expect(manager.isInitialized()).toBe(true);
    });

    it('should not reinitialize if already initialized', async () => {
      await manager.initialize();
      const firstInit = manager.isInitialized();
      await manager.initialize();
      const secondInit = manager.isInitialized();
      
      expect(firstInit).toBe(true);
      expect(secondInit).toBe(true);
    });
  });

  describe('Analysis', () => {
    it('should analyze code through worker thread', async () => {
      await manager.initialize();
      
      const request: AnalysisRequest = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await manager.analyze(request);
      
      expect(result).toBeDefined();
      expect(result.diagnostics).toBeDefined();
      expect(Array.isArray(result.diagnostics)).toBe(true);
      expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);
      expect(typeof result.cacheHit).toBe('boolean');
      expect(Array.isArray(result.analyzersRun)).toBe(true);
    });

    it('should auto-initialize if not initialized', async () => {
      const request: AnalysisRequest = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const result = await manager.analyze(request);
      
      expect(result).toBeDefined();
      expect(manager.isInitialized()).toBe(true);
    });

    it('should detect security issues through worker', async () => {
      await manager.initialize();
      
      const request: AnalysisRequest = {
        fileUri: 'test.js',
        content: 'const query = "SELECT * FROM users WHERE id = " + userId;',
        languageId: 'javascript',
        version: 1
      };

      const result = await manager.analyze(request);
      
      expect(result.diagnostics.length).toBeGreaterThan(0);
      expect(result.diagnostics[0].message).toContain('SQL injection');
    });

    it('should cache results across multiple analyses', async () => {
      await manager.initialize();
      
      const request: AnalysisRequest = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      // First analysis - cache miss
      const result1 = await manager.analyze(request);
      expect(result1.cacheHit).toBe(false);

      // Second analysis - cache hit
      const result2 = await manager.analyze(request);
      expect(result2.cacheHit).toBe(true);
      
      // Results should be identical
      expect(result2.diagnostics).toEqual(result1.diagnostics);
    });
  });

  describe('Cache Management', () => {
    it('should invalidate cache for specific file', async () => {
      await manager.initialize();
      
      const request: AnalysisRequest = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      // First analysis - cache miss
      const result1 = await manager.analyze(request);
      expect(result1.cacheHit).toBe(false);

      // Second analysis - cache hit
      const result2 = await manager.analyze(request);
      expect(result2.cacheHit).toBe(true);

      // Invalidate cache
      await manager.invalidateCache('test.js');

      // Third analysis - cache miss again
      const result3 = await manager.analyze(request);
      expect(result3.cacheHit).toBe(false);
    });

    it('should clear all cache', async () => {
      await manager.initialize();
      
      const request1: AnalysisRequest = {
        fileUri: 'test1.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      const request2: AnalysisRequest = {
        fileUri: 'test2.js',
        content: 'const y = 2;',
        languageId: 'javascript',
        version: 1
      };

      // Analyze both files
      await manager.analyze(request1);
      await manager.analyze(request2);

      // Both should be cached
      const result1 = await manager.analyze(request1);
      const result2 = await manager.analyze(request2);
      expect(result1.cacheHit).toBe(true);
      expect(result2.cacheHit).toBe(true);

      // Clear all cache
      await manager.clearCache();

      // Both should be cache misses
      const result3 = await manager.analyze(request1);
      const result4 = await manager.analyze(request2);
      expect(result3.cacheHit).toBe(false);
      expect(result4.cacheHit).toBe(false);
    });

    it('should get cache statistics', async () => {
      await manager.initialize();
      
      const stats = await manager.getCacheStats();
      
      expect(stats).toBeDefined();
      expect(typeof stats.size).toBe('number');
    });
  });

  describe('Shutdown', () => {
    it('should shutdown worker thread gracefully', async () => {
      await manager.initialize();
      expect(manager.isInitialized()).toBe(true);

      await manager.shutdown();
      expect(manager.isInitialized()).toBe(false);
    });

    it('should handle shutdown when not initialized', async () => {
      // Should not throw
      await expect(manager.shutdown()).resolves.not.toThrow();
    });

    it('should reject pending requests on shutdown', async () => {
      await manager.initialize();
      
      const request: AnalysisRequest = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        version: 1
      };

      // Start analysis but shutdown immediately
      const rejected = expect(manager.analyze(request)).rejects.toThrow();
      await manager.shutdown();
      await rejected;
    });
  });

  describe('Error Handling', () => {
    it('should handle analysis errors gracefully', async () => {
      await manager.initialize();
      
      // Send invalid request (this should be handled by worker)
      const request: any = {
        fileUri: null,
        content: null,
        languageId: null,
        version: null
      };

      await expect(manager.analyze(request)).rejects.toThrow();

      // The worker survives a bad request.
      const result = await manager.analyze({ fileUri: 'a.js', content: 'eval(x);', languageId: 'javascript', version: 1 });
      expect(result.diagnostics).toHaveLength(1);
    });
  });

  describe('Recovery', () => {
    const request: AnalysisRequest = { fileUri: 'a.js', content: 'eval(x);', languageId: 'javascript', version: 1 };
    let folder: string;
    beforeEach(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), 'codeguard-worker-')); });
    afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));
    const workerFile = (code: string): string => {
      const file = path.join(folder, 'worker.js');
      fs.writeFileSync(file, code);
      return file;
    };

    it('gives up after three crashes in a row instead of restarting forever', async () => {
      const crashing = new WorkerThreadManager(1000, workerFile('throw new Error("broken");'));
      for (let i = 0; i < 3; i++) {
        await expect(crashing.analyze(request)).rejects.toThrow('broken');
      }
      await expect(crashing.analyze(request)).rejects.toThrow('keeps failing');
    });

    it('replaces a worker that stops responding', async () => {
      const stuck = new WorkerThreadManager(-4800, workerFile('require("worker_threads").parentPort.on("message", () => {});'));
      await expect(stuck.analyze(request)).rejects.toThrow('did not respond');
      expect(stuck.isInitialized()).toBe(false);
    });

    it('keeps results on disk between sessions', async () => {
      const storagePath = fs.mkdtempSync(path.join(os.tmpdir(), 'codeguard-cache-'));
      const first = new WorkerThreadManager({ timeoutMs: 5000, storagePath });
      expect((await first.analyze(request)).cacheHit).toBe(false);
      await first.shutdown();
      const second = new WorkerThreadManager({ timeoutMs: 5000, storagePath });
      expect((await second.analyze(request)).cacheHit).toBe(true);
      // A different choice of analysers must not reuse that result.
      expect((await second.analyze({ ...request, analyzers: ['secrets'] })).diagnostics).toHaveLength(0);
      await second.shutdown();
      fs.rmSync(storagePath, { recursive: true });
    });
  });

  describe('Parallel Requests', () => {
    it('should handle multiple parallel requests', async () => {
      await manager.initialize();
      
      const requests: AnalysisRequest[] = [
        {
          fileUri: 'test1.js',
          content: 'const x = 1;',
          languageId: 'javascript',
          version: 1
        },
        {
          fileUri: 'test2.js',
          content: 'const y = 2;',
          languageId: 'javascript',
          version: 1
        },
        {
          fileUri: 'test3.js',
          content: 'const z = 3;',
          languageId: 'javascript',
          version: 1
        }
      ];

      // Send all requests in parallel
      const results = await Promise.all(
        requests.map(req => manager.analyze(req))
      );

      // All should complete successfully
      expect(results).toHaveLength(3);
      results.forEach(result => {
        expect(result).toBeDefined();
        expect(result.diagnostics).toBeDefined();
      });
    });
  });
});
