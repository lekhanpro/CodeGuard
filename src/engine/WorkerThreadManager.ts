/**
 * Worker Thread Manager
 * 
 * This module manages the worker thread lifecycle and provides a clean
 * interface for communicating with the analysis worker.
 * 
 * Requirements: 9.4, 13.5
 */

import { Worker } from 'worker_threads';
import * as path from 'path';
import * as vscode from 'vscode';
import { AnalysisRequest, AnalysisResult, IncrementalAnalysisRequest } from '../types';
import { 
  WorkerMessageType, 
  WorkerRequest, 
  WorkerResponse,
  SerializableDiagnostic,
  SerializableAnalysisResult
} from './AnalysisWorker';

/**
 * Convert serializable diagnostic to vscode diagnostic
 */
function deserializeDiagnostic(serialized: SerializableDiagnostic): vscode.Diagnostic {
  const range = new vscode.Range(
    new vscode.Position(serialized.range.start.line, serialized.range.start.character),
    new vscode.Position(serialized.range.end.line, serialized.range.end.character)
  );
  
  const diagnostic = new vscode.Diagnostic(
    range,
    serialized.message,
    serialized.severity
  );
  
  diagnostic.source = serialized.source;
  if (serialized.code !== undefined) {
    diagnostic.code = serialized.code;
  }
  
  return diagnostic;
}

/**
 * Convert serializable analysis result to vscode analysis result
 */
function deserializeAnalysisResult(serialized: SerializableAnalysisResult): AnalysisResult {
  return {
    diagnostics: serialized.diagnostics.map(deserializeDiagnostic),
    analysisTimeMs: serialized.analysisTimeMs,
    cacheHit: serialized.cacheHit,
    analyzersRun: serialized.analyzersRun
  };
}

/**
 * Manager for the analysis worker thread
 * 
 * This class:
 * - Creates and manages the worker thread lifecycle
 * - Provides a promise-based API for worker communication
 * - Handles worker errors and restarts
 * - Ensures the main thread remains non-blocking
 */
export class WorkerThreadManager {
  private worker: Worker | null = null;
  private pendingRequests: Map<string, {
    resolve: (result: AnalysisResult | any) => void;
    reject: (error: Error) => void;
  }> = new Map();
  private requestIdCounter = 0;
  private readonly workerPath: string;
  private readonly timeoutMs: number;
  private isShuttingDown = false;

  /**
   * Create a new WorkerThreadManager
   * 
   * @param timeoutMs - Maximum time in milliseconds for each analyzer (default: 5000ms)
   */
  constructor(timeoutMs: number = 5000) {
    this.timeoutMs = timeoutMs;
    // Worker file path - compiled to dist/engine/AnalysisWorker.js
    // In production, __dirname will be dist/engine, so AnalysisWorker.js is in the same directory
    // In tests, we need to point to the compiled version
    const isDist = __dirname.includes('dist');
    this.workerPath = isDist 
      ? path.join(__dirname, 'AnalysisWorker.js')
      : path.join(__dirname, '../../dist/engine/AnalysisWorker.js');
  }

  /**
   * Initialize the worker thread
   * 
   * @returns Promise that resolves when worker is ready
   */
  async initialize(): Promise<void> {
    if (this.worker) {
      return; // Already initialized
    }

    return new Promise((resolve, reject) => {
      try {
        // Create worker thread
        this.worker = new Worker(this.workerPath, {
          workerData: { timeoutMs: this.timeoutMs }
        });

        // Handle messages from worker
        this.worker.on('message', (response: WorkerResponse) => {
          this.handleWorkerResponse(response);
        });

        // Handle worker errors
        this.worker.on('error', (error) => {
          console.error('Worker thread error:', error);
          this.handleWorkerError(error);
        });

        // Handle worker exit
        this.worker.on('exit', (code) => {
          if (!this.isShuttingDown && code !== 0) {
            console.error(`Worker thread exited with code ${code}`);
            this.handleWorkerExit(code);
          }
        });

        // Worker is ready
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Handle response from worker thread
   * 
   * @param response - Response from worker
   */
  private handleWorkerResponse(response: WorkerResponse): void {
    const pending = this.pendingRequests.get(response.id);
    if (!pending) {
      console.warn(`Received response for unknown request: ${response.id}`);
      return;
    }

    this.pendingRequests.delete(response.id);

    if (response.success) {
      pending.resolve(response.result);
    } else {
      pending.reject(new Error(response.error || 'Unknown worker error'));
    }
  }

  /**
   * Handle worker thread error
   * 
   * @param error - Error from worker
   */
  private handleWorkerError(error: Error): void {
    // Reject all pending requests
    for (const [id, pending] of this.pendingRequests.entries()) {
      pending.reject(new Error(`Worker error: ${error.message}`));
      this.pendingRequests.delete(id);
    }

    // Attempt to restart worker if not shutting down
    if (!this.isShuttingDown) {
      console.log('Attempting to restart worker thread...');
      this.worker = null;
      this.initialize().catch((err) => {
        console.error('Failed to restart worker:', err);
      });
    }
  }

  /**
   * Handle worker thread exit
   * 
   * @param code - Exit code
   */
  private handleWorkerExit(code: number): void {
    // Reject all pending requests
    for (const [id, pending] of this.pendingRequests.entries()) {
      pending.reject(new Error(`Worker exited with code ${code}`));
      this.pendingRequests.delete(id);
    }

    // Attempt to restart worker if not shutting down
    if (!this.isShuttingDown) {
      console.log('Attempting to restart worker thread...');
      this.worker = null;
      this.initialize().catch((err) => {
        console.error('Failed to restart worker:', err);
      });
    }
  }

  /**
   * Send a request to the worker thread
   * 
   * @param type - Message type
   * @param payload - Request payload
   * @returns Promise that resolves with the result
   */
  private async sendRequest<T>(type: WorkerMessageType, payload?: any): Promise<T> {
    if (!this.worker) {
      await this.initialize();
    }

    if (!this.worker) {
      throw new Error('Worker thread not initialized');
    }

    // Generate unique request ID
    const id = `req-${this.requestIdCounter++}`;

    // Create promise for response
    const promise = new Promise<T>((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
    });

    // Send request to worker
    const request: WorkerRequest = {
      id,
      type,
      payload
    };
    this.worker.postMessage(request);

    return promise;
  }

  /**
   * Analyze code using the worker thread
   * 
   * @param request - Analysis request
   * @returns Promise that resolves with analysis result
   */
  async analyze(request: AnalysisRequest): Promise<AnalysisResult> {
    const serializedResult = await this.sendRequest<SerializableAnalysisResult>(
      WorkerMessageType.ANALYZE, 
      request
    );
    return deserializeAnalysisResult(serializedResult);
  }

  /**
   * Analyze code using incremental analysis in the worker thread
   * 
   * @param request - Incremental analysis request
   * @returns Promise that resolves with analysis result
   */
  async analyzeIncremental(request: IncrementalAnalysisRequest): Promise<AnalysisResult> {
    const serializedResult = await this.sendRequest<SerializableAnalysisResult>(
      WorkerMessageType.ANALYZE_INCREMENTAL, 
      request
    );
    return deserializeAnalysisResult(serializedResult);
  }

  /**
   * Invalidate cache for a specific file URI
   * 
   * @param fileUri - File URI to invalidate
   */
  async invalidateCache(fileUri: string): Promise<void> {
    await this.sendRequest<void>(WorkerMessageType.INVALIDATE_CACHE, fileUri);
  }

  /**
   * Clear all cached results
   */
  async clearCache(): Promise<void> {
    await this.sendRequest<void>(WorkerMessageType.CLEAR_CACHE);
  }

  /**
   * Get cache statistics
   * 
   * @returns Cache statistics
   */
  async getCacheStats(): Promise<{ size: number; incremental: { syntaxTrees: number; dependencies: number } }> {
    return this.sendRequest(WorkerMessageType.GET_CACHE_STATS);
  }

  /**
   * Persist cache to disk
   * 
   * @returns Promise that resolves when cache is persisted
   */
  async persistCache(): Promise<void> {
    return this.sendRequest<void>(WorkerMessageType.PERSIST_CACHE);
  }

  /**
   * Restore cache from disk
   * 
   * @returns Promise that resolves when cache is restored
   */
  async restoreCache(): Promise<void> {
    return this.sendRequest<void>(WorkerMessageType.RESTORE_CACHE);
  }

  /**
   * Shutdown the worker thread
   * 
   * @returns Promise that resolves when worker is terminated
   */
  async shutdown(): Promise<void> {
    if (!this.worker) {
      return;
    }

    this.isShuttingDown = true;

    try {
      // Send shutdown message to worker (which will persist cache before exiting)
      await this.sendRequest<void>(WorkerMessageType.SHUTDOWN);
    } catch (error) {
      // Ignore errors during shutdown
      console.warn('Error during worker shutdown:', error);
    }

    // Terminate worker
    await this.worker.terminate();
    this.worker = null;

    // Reject any remaining pending requests
    for (const [id, pending] of this.pendingRequests.entries()) {
      pending.reject(new Error('Worker thread shut down'));
      this.pendingRequests.delete(id);
    }
  }

  /**
   * Check if worker is initialized
   * 
   * @returns True if worker is initialized
   */
  isInitialized(): boolean {
    return this.worker !== null;
  }
}
