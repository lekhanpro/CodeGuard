/**
 * Owns the analysis worker thread: starts it, sends it requests, and replaces
 * it when it crashes or stops responding.
 */

import { Worker } from 'worker_threads';
import * as path from 'path';
import * as vscode from 'vscode';
import { AnalysisRequest, AnalysisResult } from '../types';
import {
  SerializableAnalysisResult,
  SerializableDiagnostic,
  WorkerMessageType,
  WorkerOptions,
  WorkerRequest,
  WorkerResponse
} from './protocol';

/** Analysis as seen by the extension host, with real VS Code diagnostics. */
export type HostAnalysisResult = Omit<AnalysisResult, 'diagnostics'> & {
  diagnostics: vscode.Diagnostic[];
};

interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/** Extra time allowed for the worker to start and load its cache. */
const STARTUP_ALLOWANCE_MS = 5000;
const SHUTDOWN_TIMEOUT_MS = 2000;
/** Crashes in a row, with no successful reply between them, before giving up. */
const MAX_CONSECUTIVE_FAILURES = 3;

function toVSCodeDiagnostic(plain: SerializableDiagnostic): vscode.Diagnostic {
  const { start, end } = plain.range;
  const diagnostic = new vscode.Diagnostic(
    new vscode.Range(
      new vscode.Position(start.line, start.character),
      new vscode.Position(end.line, end.character)
    ),
    plain.message,
    plain.severity
  );
  diagnostic.source = plain.source;
  if (plain.code !== undefined) {
    diagnostic.code = plain.code;
  }
  return diagnostic;
}

export class WorkerThreadManager {
  private worker: Worker | null = null;
  private pendingRequests = new Map<string, PendingRequest>();
  private requestIdCounter = 0;
  private consecutiveFailures = 0;
  private isShuttingDown = false;
  private readonly options: WorkerOptions;
  private readonly workerPath: string;

  constructor(options: number | WorkerOptions = 5000, workerPath?: string) {
    this.options = typeof options === 'number' ? { timeoutMs: options } : options;
    // The compiled worker sits beside this file. Tests run from src/, so point them at dist/.
    this.workerPath = workerPath ?? (path.extname(__filename) === '.ts'
      ? path.join(__dirname, '../../dist/engine/AnalysisWorker.js')
      : path.join(__dirname, 'AnalysisWorker.js'));
  }

  async initialize(): Promise<void> {
    if (this.worker) {
      return;
    }
    if (this.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      throw new Error('the analysis worker keeps failing; reload the window to try again');
    }

    this.isShuttingDown = false;
    const worker = new Worker(this.workerPath, { workerData: this.options });
    this.worker = worker;
    // Do not keep the process alive for an idle worker.
    worker.unref();

    let crash: Error | undefined;
    worker.on('message', (response: WorkerResponse) => this.handleResponse(response));
    worker.on('error', error => {
      crash = error instanceof Error ? error : new Error(String(error));
    });
    // 'exit' always follows 'error', so cleaning up here covers both.
    worker.on('exit', code => {
      if (this.worker === worker) {
        this.consecutiveFailures++;
        this.discardWorker(crash ? `Worker error: ${crash.message}` : `Worker exited with code ${code}`);
      }
    });
  }

  async analyze(request: AnalysisRequest): Promise<HostAnalysisResult> {
    const result = await this.sendRequest<SerializableAnalysisResult>(WorkerMessageType.ANALYZE, request);
    return { ...result, diagnostics: result.diagnostics.map(toVSCodeDiagnostic) };
  }

  async invalidateCache(fileUri: string): Promise<void> {
    await this.sendRequest<void>(WorkerMessageType.INVALIDATE_CACHE, fileUri);
  }

  async clearCache(): Promise<void> {
    await this.sendRequest<void>(WorkerMessageType.CLEAR_CACHE);
  }

  async getCacheStats(): Promise<{ size: number }> {
    return this.sendRequest(WorkerMessageType.GET_CACHE_STATS);
  }

  async persistCache(): Promise<void> {
    await this.sendRequest<void>(WorkerMessageType.PERSIST_CACHE);
  }

  /** Save the cache, then stop the thread. Never waits longer than two seconds. */
  async shutdown(): Promise<void> {
    const worker = this.worker;
    if (!worker || this.isShuttingDown) {
      return;
    }

    this.isShuttingDown = true;
    this.rejectPending('Worker thread shut down');
    try {
      await this.post<void>(worker, WorkerMessageType.SHUTDOWN, undefined, SHUTDOWN_TIMEOUT_MS);
    } catch (error) {
      console.warn('CodeGuard: the analysis cache may not have been saved:', error);
    }
    await this.discardWorker('Worker thread shut down');
  }

  isInitialized(): boolean {
    return this.worker !== null;
  }

  private async sendRequest<T>(type: WorkerMessageType, payload?: WorkerRequest['payload']): Promise<T> {
    if (this.isShuttingDown && this.worker) {
      throw new Error('Worker thread is shutting down');
    }
    await this.initialize();
    return this.post<T>(this.worker!, type, payload, this.options.timeoutMs + STARTUP_ALLOWANCE_MS);
  }

  private post<T>(
    worker: Worker,
    type: WorkerMessageType,
    payload: WorkerRequest['payload'],
    timeoutMs: number
  ): Promise<T> {
    const id = `req-${this.requestIdCounter++}`;
    return new Promise<T>((resolve, reject) => {
      // The analysers are synchronous, so a stuck one can only be stopped from outside.
      const timer = setTimeout(() => {
        void this.discardWorker(`Analysis worker did not respond within ${timeoutMs}ms`);
      }, timeoutMs);
      this.pendingRequests.set(id, { resolve: resolve as (result: unknown) => void, reject, timer });
      const request: WorkerRequest = { id, type, payload };
      worker.postMessage(request);
    });
  }

  private handleResponse(response: WorkerResponse): void {
    const pending = this.pendingRequests.get(response.id);
    if (!pending) {
      return;
    }
    this.consecutiveFailures = 0;
    this.pendingRequests.delete(response.id);
    clearTimeout(pending.timer);
    if (response.success) {
      pending.resolve(response.result);
    } else {
      pending.reject(new Error(response.error || 'Unknown worker error'));
    }
  }

  /** Forget the current worker; the next request starts a new one. */
  private async discardWorker(reason: string): Promise<void> {
    const worker = this.worker;
    this.worker = null;
    this.rejectPending(reason);
    await worker?.terminate();
  }

  private rejectPending(reason: string): void {
    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
    this.pendingRequests.clear();
  }
}
