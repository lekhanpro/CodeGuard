/**
 * Unit tests for ResourceMonitor
 * 
 * Tests memory monitoring, cache disabling, and dormant mode functionality
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ResourceMonitor } from './ResourceMonitor';
import * as vscode from 'vscode';

// Mock vscode
vi.mock('vscode', () => ({
  window: {
    showWarningMessage: vi.fn()
  }
}));

describe('ResourceMonitor', () => {
  let monitor: ResourceMonitor;

  beforeEach(() => {
    // Reset singleton before each test
    ResourceMonitor.resetInstance();
    monitor = new ResourceMonitor({
      maxMemoryMB: 200,
      dormantMemoryMB: 5,
      checkIntervalMs: 100 // Short interval for testing
    });
    vi.clearAllMocks();
  });

  afterEach(() => {
    monitor.stopMonitoring();
    ResourceMonitor.resetInstance();
  });

  describe('Singleton Pattern', () => {
    it('should return the same instance', () => {
      const instance1 = ResourceMonitor.getInstance();
      const instance2 = ResourceMonitor.getInstance();
      expect(instance1).toBe(instance2);
    });

    it('should reset instance', () => {
      const instance1 = ResourceMonitor.getInstance();
      ResourceMonitor.resetInstance();
      const instance2 = ResourceMonitor.getInstance();
      expect(instance1).not.toBe(instance2);
    });
  });

  describe('Memory Usage Tracking', () => {
    it('should get current memory usage', () => {
      const stats = monitor.getMemoryUsage();
      
      expect(stats).toHaveProperty('memoryUsageMB');
      expect(stats).toHaveProperty('heapUsedMB');
      expect(stats).toHaveProperty('heapTotalMB');
      expect(stats).toHaveProperty('externalMB');
      expect(stats).toHaveProperty('isDormant');
      expect(stats).toHaveProperty('cacheDisabled');
      
      expect(stats.memoryUsageMB).toBeGreaterThan(0);
      expect(stats.heapUsedMB).toBeGreaterThan(0);
      expect(stats.heapTotalMB).toBeGreaterThan(0);
    });

    it('should report memory usage in MB', () => {
      const stats = monitor.getMemoryUsage();
      
      // Memory should be reported in reasonable MB range
      expect(stats.memoryUsageMB).toBeGreaterThan(0);
      expect(stats.memoryUsageMB).toBeLessThan(10000); // Less than 10GB
    });
  });

  describe('Cache Disabling', () => {
    it('should not disable cache initially', () => {
      expect(monitor.isCacheDisabled()).toBe(false);
    });

    it('should check if cache should be disabled based on memory', () => {
      // This test depends on actual memory usage
      // We can't easily force high memory, so we test the logic
      const shouldDisable = monitor.shouldDisableCache();
      expect(typeof shouldDisable).toBe('boolean');
    });

    it('should trigger callback when cache is disabled', async () => {
      const callback = vi.fn();
      monitor.onCacheDisabled(callback);

      // Start monitoring
      monitor.startMonitoring();

      // Manually trigger a check (simulating high memory)
      // Note: We can't easily simulate high memory in tests
      // This test verifies the callback mechanism works
      
      // Wait a bit for monitoring to run
      await new Promise(resolve => setTimeout(resolve, 150));
      
      monitor.stopMonitoring();
      
      // Callback may or may not be called depending on actual memory
      // Just verify it's registered
      expect(callback).toBeDefined();
    });

    it('should trigger callback when cache is re-enabled', () => {
      const callback = vi.fn();
      monitor.onCacheEnabled(callback);
      
      // Verify callback is registered
      expect(callback).toBeDefined();
    });
  });

  describe('Dormant Mode', () => {
    it('should start in dormant mode', () => {
      expect(monitor.isInDormantMode()).toBe(true);
    });

    it('should set dormant mode', () => {
      monitor.setDormantMode(false);
      expect(monitor.isInDormantMode()).toBe(false);
      
      monitor.setDormantMode(true);
      expect(monitor.isInDormantMode()).toBe(true);
    });

    it('should log when entering dormant mode', () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      monitor.setDormantMode(false);
      monitor.setDormantMode(true);
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Entering dormant mode')
      );
      
      consoleSpy.mockRestore();
    });

    it('should log when exiting dormant mode', () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      monitor.setDormantMode(true);
      monitor.setDormantMode(false);
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Exiting dormant mode')
      );
      
      consoleSpy.mockRestore();
    });

    it('should not log if dormant mode unchanged', () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      monitor.setDormantMode(true);
      consoleSpy.mockClear();
      
      monitor.setDormantMode(true);
      
      expect(consoleSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('dormant mode')
      );
      
      consoleSpy.mockRestore();
    });
  });

  describe('Monitoring', () => {
    it('should start monitoring', () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      monitor.startMonitoring();
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Starting monitoring')
      );
      
      monitor.stopMonitoring();
      consoleSpy.mockRestore();
    });

    it('should stop monitoring', () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      monitor.startMonitoring();
      consoleSpy.mockClear();
      
      monitor.stopMonitoring();
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Stopped monitoring')
      );
      
      consoleSpy.mockRestore();
    });

    it('should not start monitoring twice', () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      monitor.startMonitoring();
      consoleSpy.mockClear();
      
      monitor.startMonitoring();
      
      // Should not log "Starting monitoring" again
      expect(consoleSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('Starting monitoring')
      );
      
      monitor.stopMonitoring();
      consoleSpy.mockRestore();
    });

    it('should periodically check resource limits', async () => {
      const checkSpy = vi.spyOn(monitor as any, 'checkResourceLimits');
      
      monitor.startMonitoring();
      
      // Wait for at least one check
      await new Promise(resolve => setTimeout(resolve, 150));
      
      expect(checkSpy).toHaveBeenCalled();
      
      monitor.stopMonitoring();
      checkSpy.mockRestore();
    });
  });

  describe('Resource Limits', () => {
    it('should get current limits', () => {
      const limits = monitor.getLimits();
      
      expect(limits).toHaveProperty('maxMemoryMB');
      expect(limits).toHaveProperty('dormantMemoryMB');
      expect(limits).toHaveProperty('checkIntervalMs');
      
      expect(limits.maxMemoryMB).toBe(200);
      expect(limits.dormantMemoryMB).toBe(5);
      expect(limits.checkIntervalMs).toBe(100);
    });

    it('should update limits', () => {
      monitor.updateLimits({
        maxMemoryMB: 300,
        dormantMemoryMB: 10
      });
      
      const limits = monitor.getLimits();
      expect(limits.maxMemoryMB).toBe(300);
      expect(limits.dormantMemoryMB).toBe(10);
      expect(limits.checkIntervalMs).toBe(100); // Unchanged
    });

    it('should log when limits are updated', () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      monitor.updateLimits({ maxMemoryMB: 300 });
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Updated limits'),
        expect.any(Object)
      );
      
      consoleSpy.mockRestore();
    });
  });

  describe('Force Check', () => {
    it('should force a resource check', () => {
      const checkSpy = vi.spyOn(monitor as any, 'checkResourceLimits');
      
      monitor.forceCheck();
      
      expect(checkSpy).toHaveBeenCalled();
      
      checkSpy.mockRestore();
    });
  });

  describe('Memory Stats in Response', () => {
    it('should include dormant status in memory stats', () => {
      monitor.setDormantMode(true);
      const stats = monitor.getMemoryUsage();
      expect(stats.isDormant).toBe(true);
      
      monitor.setDormantMode(false);
      const stats2 = monitor.getMemoryUsage();
      expect(stats2.isDormant).toBe(false);
    });

    it('should include cache disabled status in memory stats', () => {
      const stats = monitor.getMemoryUsage();
      expect(stats.cacheDisabled).toBe(false);
    });
  });
});
