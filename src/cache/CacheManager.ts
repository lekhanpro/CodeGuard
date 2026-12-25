/**
 * CacheManager - Two-level cache implementation (memory + disk)
 * 
 * Implements a high-performance caching system with:
 * - In-memory LRU cache (50MB default limit)
 * - SQLite disk cache (500MB default limit)
 * - Cache statistics tracking (hits, misses, hit rate)
 * - Cache persistence on shutdown
 * 
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5
 */

import { LRUCache } from 'lru-cache';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AnalysisResult, CacheStats, CacheEntry } from '../types';
import { ResourceMonitor } from '../engine/ResourceMonitor';

/**
 * Cache manager interface
 */
export interface CacheManager {
  get(key: string): Promise<AnalysisResult | null>;
  set(key: string, value: AnalysisResult, ttl?: number): Promise<void>;
  invalidate(key: string): Promise<void>;
  clear(): Promise<void>;
  getStats(): CacheStats;
  persist(): Promise<void>;
  restore(): Promise<void>;
}

/**
 * Options for cache configuration
 */
export interface CacheOptions {
  maxMemorySize?: number; // in bytes
  maxDiskSize?: number; // in bytes
  ttl?: number; // in seconds
  storagePath?: string;
}

/**
 * Two-level cache implementation with memory (LRU) and disk (SQLite) layers
 */
export class TwoLevelCache implements CacheManager {
  private memoryCache: LRUCache<string, CacheEntry>;
  /** Undefined when no storage folder was given or it cannot be written to. */
  private diskCache: DiskCache | undefined;
  private stats: {
    hits: number;
    misses: number;
  };
  private maxMemorySize: number;
  private maxDiskSize: number;
  private defaultTTL: number;
  private resourceMonitor: ResourceMonitor;

  constructor(options: CacheOptions = {}) {
    this.maxMemorySize = options.maxMemorySize ?? 50 * 1024 * 1024; // 50MB default
    this.maxDiskSize = options.maxDiskSize ?? 500 * 1024 * 1024; // 500MB default
    this.defaultTTL = options.ttl ?? 3600; // 1 hour default
    
    // Get resource monitor instance
    this.resourceMonitor = ResourceMonitor.getInstance();

    // Initialize memory cache with LRU eviction
    this.memoryCache = new LRUCache<string, CacheEntry>({
      max: 1000, // Max number of entries
      maxSize: this.maxMemorySize,
      sizeCalculation: (entry) => this.calculateEntrySize(entry)
    });

    // Initialize disk cache
    this.diskCache = openDiskCache(options.storagePath, this.maxDiskSize);

    // Initialize statistics
    this.stats = {
      hits: 0,
      misses: 0
    };
  }

  /**
   * Get a cached result by key
   * Checks memory first, then disk, promoting disk hits to memory
   * 
   * Returns null if cache is disabled due to resource limits
   */
  async get(key: string): Promise<AnalysisResult | null> {
    // Check if cache is disabled due to resource limits
    if (this.resourceMonitor.isCacheDisabled()) {
      return null;
    }
    
    // Try memory cache first
    const memoryEntry = this.memoryCache.get(key);
    if (memoryEntry) {
      // Check if entry is still valid (not expired)
      if (this.isEntryValid(memoryEntry)) {
        this.stats.hits++;
        memoryEntry.accessCount++;
        return memoryEntry.value;
      } else {
        // Entry expired, remove it
        this.memoryCache.delete(key);
      }
    }

    // Try disk cache second
    const diskEntry = await this.diskCache?.get(key);
    if (diskEntry) {
      // Check if entry is still valid
      if (this.isEntryValid(diskEntry)) {
        this.stats.hits++;
        diskEntry.accessCount++;
        
        // Promote to memory cache
        this.memoryCache.set(key, diskEntry);
        
        return diskEntry.value;
      } else {
        // Entry expired, remove it
        await this.diskCache?.delete(key);
      }
    }

    // Cache miss
    this.stats.misses++;
    return null;
  }

  /**
   * Store a result in both memory and disk caches
   * 
   * Skips caching if disabled due to resource limits
   */
  async set(key: string, value: AnalysisResult, ttl?: number): Promise<void> {
    // Skip caching if disabled due to resource limits
    if (this.resourceMonitor.isCacheDisabled()) {
      return;
    }
    
    const entry: CacheEntry = {
      key,
      value,
      timestamp: Date.now(),
      ttl: ttl ?? this.defaultTTL,
      accessCount: 1
    };

    // Store in memory cache
    this.memoryCache.set(key, entry);

    // Store in disk cache asynchronously
    await this.diskCache?.set(key, entry);
  }

  /**
   * Invalidate a cache entry (remove from both levels)
   */
  async invalidate(key: string): Promise<void> {
    this.memoryCache.delete(key);
    await this.diskCache?.delete(key);
  }

  /**
   * Clear all cache entries
   */
  async clear(): Promise<void> {
    this.memoryCache.clear();
    await this.diskCache?.clear();
    this.stats.hits = 0;
    this.stats.misses = 0;
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const totalRequests = this.stats.hits + this.stats.misses;
    const hitRate = totalRequests > 0 ? this.stats.hits / totalRequests : 0;

    return {
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate,
      size: this.memoryCache.size,
      maxSize: this.maxMemorySize
    };
  }

  /**
   * Persist memory cache to disk (called on shutdown)
   */
  async persist(): Promise<void> {
    const entries = Array.from(this.memoryCache.entries());
    
    for (const [key, entry] of entries) {
      await this.diskCache?.set(key, entry);
    }
  }

  /**
   * Restore cache from disk (called on startup)
   */
  async restore(): Promise<void> {
    const entries = (await this.diskCache?.getAll()) ?? [];
    
    for (const entry of entries) {
      // Only restore valid entries
      if (this.isEntryValid(entry)) {
        this.memoryCache.set(entry.key, entry);
      } else {
        // Remove expired entries
        await this.diskCache?.delete(entry.key);
      }
    }
  }

  /**
   * Check if a cache entry is still valid (not expired)
   */
  private isEntryValid(entry: CacheEntry): boolean {
    const now = Date.now();
    const age = (now - entry.timestamp) / 1000; // age in seconds
    return age < entry.ttl;
  }

  /**
   * Calculate the size of a cache entry in bytes
   */
  private calculateEntrySize(entry: CacheEntry): number {
    // Rough estimation of entry size
    const jsonString = JSON.stringify(entry);
    return Buffer.byteLength(jsonString, 'utf8');
  }

  /**
   * Compute content hash for cache key generation
   */
  static computeHash(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }
}

function openDiskCache(storagePath: string | undefined, maxSize: number): DiskCache | undefined {
  if (!storagePath) {
    return undefined;
  }
  try {
    return new DiskCache(storagePath, maxSize);
  } catch (error) {
    console.error('CodeGuard: disk cache unavailable, caching in memory only:', error);
    return undefined;
  }
}

/**
 * Disk cache implementation using JSON files
 * (In production, this would use SQLite via better-sqlite3)
 */
class DiskCache {
  private storagePath: string;
  private maxSize: number;
  private indexPath: string;
  private index: Map<string, { size: number; timestamp: number }>;

  constructor(storagePath: string, maxSize: number) {
    this.storagePath = storagePath;
    this.maxSize = maxSize;
    this.indexPath = path.join(storagePath, 'index.json');
    this.index = new Map();

    // Ensure storage directory exists
    this.ensureStorageDirectory();
    
    // Load index
    this.loadIndex();
    this.removeStrayFiles();
  }

  /**
   * Get an entry from disk cache
   */
  async get(key: string): Promise<CacheEntry | null> {
    try {
      const filePath = this.getFilePath(key);
      
      if (!fs.existsSync(filePath)) {
        return null;
      }

      const data = await fs.promises.readFile(filePath, 'utf8');
      const entry = JSON.parse(data) as CacheEntry;
      
      return entry;
    } catch (error) {
      console.error('Failed to read from disk cache:', error);
      return null;
    }
  }

  /**
   * Store an entry in disk cache
   */
  async set(key: string, entry: CacheEntry): Promise<void> {
    try {
      const filePath = this.getFilePath(key);
      const data = JSON.stringify(entry);
      const size = Buffer.byteLength(data, 'utf8');

      // Check if we need to evict entries to make space
      await this.ensureSpace(size);

      // Write to disk
      await fs.promises.writeFile(filePath, data, 'utf8');

      // Update index
      this.index.set(key, { size, timestamp: entry.timestamp });
      await this.saveIndex();
    } catch (error) {
      console.error('Failed to write to disk cache:', error);
    }
  }

  /**
   * Delete an entry from disk cache
   */
  async delete(key: string): Promise<void> {
    try {
      const filePath = this.getFilePath(key);
      
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
      }

      this.index.delete(key);
      await this.saveIndex();
    } catch (error) {
      console.error('Failed to delete from disk cache:', error);
    }
  }

  /**
   * Clear all entries from disk cache
   */
  async clear(): Promise<void> {
    try {
      // Remove all cache files
      const files = await fs.promises.readdir(this.storagePath);
      
      for (const file of files) {
        if (file !== 'index.json') {
          await fs.promises.unlink(path.join(this.storagePath, file));
        }
      }

      // Clear index
      this.index.clear();
      await this.saveIndex();
    } catch (error) {
      console.error('Failed to clear disk cache:', error);
    }
  }

  /**
   * Get all entries from disk cache
   */
  async getAll(): Promise<CacheEntry[]> {
    const entries: CacheEntry[] = [];

    try {
      for (const key of this.index.keys()) {
        const entry = await this.get(key);
        if (entry) {
          entries.push(entry);
        }
      }
    } catch (error) {
      console.error('Failed to get all entries from disk cache:', error);
    }

    return entries;
  }

  /**
   * Ensure storage directory exists
   */
  private ensureStorageDirectory(): void {
    if (!fs.existsSync(this.storagePath)) {
      fs.mkdirSync(this.storagePath, { recursive: true });
    }
  }

  /** Several windows share the folder, and the last to save the index can leave out others' files. */
  private removeStrayFiles(): void {
    const known = new Set([this.indexPath, ...[...this.index.keys()].map(key => this.getFilePath(key))]);
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    for (const name of fs.readdirSync(this.storagePath)) {
      const file = path.join(this.storagePath, name);
      if (name.endsWith('.json') && !known.has(file) && fs.statSync(file).mtimeMs < dayAgo) {
        fs.unlinkSync(file);
      }
    }
  }

  /**
   * Load index from disk
   */
  private loadIndex(): void {
    try {
      if (fs.existsSync(this.indexPath)) {
        const data = fs.readFileSync(this.indexPath, 'utf8');
        const indexData = JSON.parse(data);
        this.index = new Map(Object.entries(indexData));
      }
    } catch (error) {
      console.error('Failed to load disk cache index:', error);
      this.index = new Map();
    }
  }

  /**
   * Save index to disk
   */
  private async saveIndex(): Promise<void> {
    try {
      const indexData = Object.fromEntries(this.index);
      await fs.promises.writeFile(
        this.indexPath,
        JSON.stringify(indexData, null, 2),
        'utf8'
      );
    } catch (error) {
      console.error('Failed to save disk cache index:', error);
    }
  }

  /**
   * Get file path for a cache key
   */
  private getFilePath(key: string): string {
    // Use hash of key as filename to avoid filesystem issues
    const hash = crypto.createHash('md5').update(key).digest('hex');
    return path.join(this.storagePath, `${hash}.json`);
  }

  /**
   * Calculate total size of disk cache
   */
  private getTotalSize(): number {
    let total = 0;
    for (const { size } of this.index.values()) {
      total += size;
    }
    return total;
  }

  /**
   * Ensure there's enough space for a new entry
   * Evicts LRU entries if necessary
   */
  private async ensureSpace(requiredSize: number): Promise<void> {
    let currentSize = this.getTotalSize();

    // If adding this entry would exceed max size, evict old entries
    while (currentSize + requiredSize > this.maxSize && this.index.size > 0) {
      // Find least recently used entry (oldest timestamp)
      let oldestKey: string | null = null;
      let oldestTimestamp = Infinity;

      for (const [key, { timestamp }] of this.index.entries()) {
        if (timestamp < oldestTimestamp) {
          oldestTimestamp = timestamp;
          oldestKey = key;
        }
      }

      if (oldestKey) {
        const entrySize = this.index.get(oldestKey)?.size ?? 0;
        await this.delete(oldestKey);
        currentSize -= entrySize;
      } else {
        break;
      }
    }
  }
}
