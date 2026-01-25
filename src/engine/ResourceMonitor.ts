/**
 * Resource Monitor
 * 
 * Monitors system resource usage (memory) and enforces limits to prevent
 * the extension from consuming excessive resources.
 * 
 * Requirements: 13.4, 16.3
 */

import * as vscode from 'vscode';

/**
 * Resource usage statistics
 */
export interface ResourceStats {
  memoryUsageMB: number;
  heapUsedMB: number;
  heapTotalMB: number;
  externalMB: number;
  isDormant: boolean;
  cacheDisabled: boolean;
}

/**
 * Resource limit thresholds
 */
export interface ResourceLimits {
  maxMemoryMB: number;        // Maximum memory before disabling cache (default: 200MB)
  dormantMemoryMB: number;    // Target memory in dormant mode (default: 5MB)
  checkIntervalMs: number;    // How often to check memory (default: 5000ms)
}

/**
 * Resource monitor that tracks memory usage and enforces limits
 */
export class ResourceMonitor {
  private static instance: ResourceMonitor | null = null;
  
  private limits: ResourceLimits;
  private cacheDisabled: boolean = false;
  private isDormant: boolean = true;
  private checkInterval: NodeJS.Timeout | null = null;
  private warningShown: boolean = false;
  private onCacheDisabledCallback?: () => void;
  private onCacheEnabledCallback?: () => void;

  /**
   * Create a new ResourceMonitor
   * 
   * @param limits - Resource limit configuration
   */
  constructor(limits: Partial<ResourceLimits> = {}) {
    this.limits = {
      maxMemoryMB: limits.maxMemoryMB ?? 200,
      dormantMemoryMB: limits.dormantMemoryMB ?? 5,
      checkIntervalMs: limits.checkIntervalMs ?? 5000
    };
  }

  /**
   * Get singleton instance of ResourceMonitor
   * 
   * @returns The singleton instance
   */
  static getInstance(): ResourceMonitor {
    if (!ResourceMonitor.instance) {
      ResourceMonitor.instance = new ResourceMonitor();
    }
    return ResourceMonitor.instance;
  }

  /**
   * Reset singleton instance (for testing)
   */
  static resetInstance(): void {
    if (ResourceMonitor.instance) {
      ResourceMonitor.instance.stopMonitoring();
      ResourceMonitor.instance = null;
    }
  }

  /**
   * Get current memory usage in MB
   * 
   * @returns Memory usage statistics
   */
  getMemoryUsage(): ResourceStats {
    const usage = process.memoryUsage();
    
    return {
      memoryUsageMB: usage.heapUsed / (1024 * 1024),
      heapUsedMB: usage.heapUsed / (1024 * 1024),
      heapTotalMB: usage.heapTotal / (1024 * 1024),
      externalMB: usage.external / (1024 * 1024),
      isDormant: this.isDormant,
      cacheDisabled: this.cacheDisabled
    };
  }

  /**
   * Check if cache should be disabled due to high memory usage
   * 
   * @returns True if cache should be disabled
   */
  shouldDisableCache(): boolean {
    const stats = this.getMemoryUsage();
    return stats.memoryUsageMB > this.limits.maxMemoryMB;
  }

  /**
   * Check if extension is in dormant mode (low memory usage)
   * 
   * @returns True if in dormant mode
   */
  isInDormantMode(): boolean {
    return this.isDormant;
  }

  /**
   * Set dormant mode status
   * 
   * @param dormant - True to enter dormant mode, false to exit
   */
  setDormantMode(dormant: boolean): void {
    if (this.isDormant !== dormant) {
      this.isDormant = dormant;
      console.log(`ResourceMonitor: ${dormant ? 'Entering' : 'Exiting'} dormant mode`);
      
      if (dormant) {
        // In dormant mode, try to minimize memory usage
        this.optimizeMemory();
      }
    }
  }

  /**
   * Check if cache is currently disabled
   * 
   * @returns True if cache is disabled
   */
  isCacheDisabled(): boolean {
    return this.cacheDisabled;
  }

  /**
   * Register callback for when cache is disabled
   * 
   * @param callback - Function to call when cache is disabled
   */
  onCacheDisabled(callback: () => void): void {
    this.onCacheDisabledCallback = callback;
  }

  /**
   * Register callback for when cache is re-enabled
   * 
   * @param callback - Function to call when cache is re-enabled
   */
  onCacheEnabled(callback: () => void): void {
    this.onCacheEnabledCallback = callback;
  }

  /**
   * Start monitoring resource usage
   * 
   * Periodically checks memory usage and enforces limits
   */
  startMonitoring(): void {
    if (this.checkInterval) {
      return; // Already monitoring
    }

    console.log(`ResourceMonitor: Starting monitoring (max memory: ${this.limits.maxMemoryMB}MB)`);

    this.checkInterval = setInterval(() => {
      this.checkResourceLimits();
    }, this.limits.checkIntervalMs);
  }

  /**
   * Stop monitoring resource usage
   */
  stopMonitoring(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
      console.log('ResourceMonitor: Stopped monitoring');
    }
  }

  /**
   * Check resource limits and take action if exceeded
   */
  private checkResourceLimits(): void {
    const stats = this.getMemoryUsage();
    
    // Check if memory exceeds limit
    if (stats.memoryUsageMB > this.limits.maxMemoryMB) {
      if (!this.cacheDisabled) {
        console.warn(`ResourceMonitor: Memory usage (${stats.memoryUsageMB.toFixed(2)}MB) exceeds limit (${this.limits.maxMemoryMB}MB)`);
        this.disableCache();
      }
    } else {
      // Memory is below limit, re-enable cache if it was disabled
      if (this.cacheDisabled) {
        console.log(`ResourceMonitor: Memory usage (${stats.memoryUsageMB.toFixed(2)}MB) back below limit, re-enabling cache`);
        this.enableCache();
      }
    }

    // Check dormant mode memory target
    if (this.isDormant && stats.memoryUsageMB > this.limits.dormantMemoryMB) {
      console.log(`ResourceMonitor: Dormant mode memory (${stats.memoryUsageMB.toFixed(2)}MB) exceeds target (${this.limits.dormantMemoryMB}MB)`);
      this.optimizeMemory();
    }
  }

  /**
   * Disable cache due to high memory usage
   */
  private disableCache(): void {
    this.cacheDisabled = true;
    
    // Show warning to user (only once per session)
    if (!this.warningShown) {
      this.warningShown = true;
      vscode.window.showWarningMessage(
        `CodeGuard: High memory usage detected (${this.getMemoryUsage().memoryUsageMB.toFixed(0)}MB). ` +
        'Caching has been disabled to reduce memory consumption. Performance may be affected.',
        'OK'
      );
    }

    // Trigger callback
    if (this.onCacheDisabledCallback) {
      this.onCacheDisabledCallback();
    }

    // Try to free memory
    this.optimizeMemory();
  }

  /**
   * Re-enable cache when memory usage drops
   */
  private enableCache(): void {
    this.cacheDisabled = false;
    this.warningShown = false; // Reset warning flag
    
    // Trigger callback
    if (this.onCacheEnabledCallback) {
      this.onCacheEnabledCallback();
    }
  }

  /**
   * Optimize memory usage by triggering garbage collection
   * 
   * Note: This requires Node.js to be run with --expose-gc flag
   * In production, this is a hint to the runtime to free memory
   */
  private optimizeMemory(): void {
    // Force garbage collection if available
    if (global.gc) {
      console.log('ResourceMonitor: Triggering garbage collection');
      global.gc();
    } else {
      // If GC is not exposed, we can't force it, but we can log
      console.log('ResourceMonitor: Garbage collection not available (run with --expose-gc to enable)');
    }
  }

  /**
   * Get current resource limits
   * 
   * @returns Current resource limits
   */
  getLimits(): ResourceLimits {
    return { ...this.limits };
  }

  /**
   * Update resource limits
   * 
   * @param limits - New resource limits (partial updates supported)
   */
  updateLimits(limits: Partial<ResourceLimits>): void {
    // Only update fields that are explicitly provided (not undefined)
    if (limits.maxMemoryMB !== undefined) {
      this.limits.maxMemoryMB = limits.maxMemoryMB;
    }
    if (limits.dormantMemoryMB !== undefined) {
      this.limits.dormantMemoryMB = limits.dormantMemoryMB;
    }
    if (limits.checkIntervalMs !== undefined) {
      this.limits.checkIntervalMs = limits.checkIntervalMs;
    }
    console.log('ResourceMonitor: Updated limits', this.limits);
  }

  /**
   * Force a resource check (for testing)
   */
  forceCheck(): void {
    this.checkResourceLimits();
  }
}
