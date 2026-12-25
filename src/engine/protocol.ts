/**
 * Messages exchanged between the extension host and the analysis worker.
 *
 * Kept apart from AnalysisWorker.ts so that the extension host can import the
 * types without loading the analysis engine into its own thread.
 */

import { Range, Position } from '../types/diagnostics';
import { AnalysisRequest, AnalysisResult } from '../types';

export interface CacheSettings {
  enabled: boolean;
  maxMemoryMB: number;
  maxDiskMB: number;
  ttlSeconds: number;
}

/** Passed to the worker as `workerData`. */
export interface WorkerOptions {
  timeoutMs: number;
  /** Folder for the disk cache. Without it, results are cached in memory only. */
  storagePath?: string;
  cache?: CacheSettings;
}

/** `Diagnostic` after structured cloning, which drops class prototypes. */
export interface SerializableDiagnostic {
  range: { start: Pick<Position, 'line' | 'character'>; end: Pick<Range['end'], 'line' | 'character'> };
  severity: number;
  message: string;
  source?: string;
  code?: string | number;
}

export type SerializableAnalysisResult = Omit<AnalysisResult, 'diagnostics'> & {
  diagnostics: SerializableDiagnostic[];
};

export enum WorkerMessageType {
  ANALYZE = 'analyze',
  INVALIDATE_CACHE = 'invalidateCache',
  CLEAR_CACHE = 'clearCache',
  GET_CACHE_STATS = 'getCacheStats',
  PERSIST_CACHE = 'persistCache',
  SHUTDOWN = 'shutdown'
}

export interface WorkerRequest {
  id: string;
  type: WorkerMessageType;
  payload?: AnalysisRequest | string;
}

export interface WorkerResponse {
  id: string;
  success: boolean;
  result?: unknown;
  error?: string;
}
