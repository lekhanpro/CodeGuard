/**
 * Analysis Worker Thread
 * 
 * This module runs in a worker thread to perform CPU-intensive analysis
 * without blocking the VSCode UI thread.
 * 
 * Requirements: 9.4, 13.5
 */

import { parentPort, workerData } from 'worker_threads';
import { AnalysisEngine } from './AnalysisEngine';
import { SecurityAnalyzer } from '../analyzers/SecurityAnalyzer';
import { SecretScanner } from '../analyzers/SecretScanner';
import { PerformanceAnalyzer } from '../analyzers/PerformanceAnalyzer';
import { CodeSmellDetector } from '../analyzers/CodeSmellDetector';

/**
 * Serializable diagnostic (without vscode types)
 */
export interface SerializableDiagnostic {
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  };
  severity: number;
  message: string;
  source: string;
  code?: string | number;
}

/**
 * Serializable analysis request
 */
export interface SerializableAnalysisRequest {
  fileUri: string;
  content: string;
  languageId: string;
  version: number;
}

/**
 * Serializable incremental analysis request
 */
export interface SerializableIncrementalAnalysisRequest extends SerializableAnalysisRequest {
  changes: Array<{
    range: {
      start: { line: number; character: number };
      end: { line: number; character: number };
    };
    rangeOffset: number;
    rangeLength: number;
    text: string;
  }>;
  previousVersion: number;
}

/**
 * Serializable analysis result
 */
export interface SerializableAnalysisResult {
  diagnostics: SerializableDiagnostic[];
  analysisTimeMs: number;
  cacheHit: boolean;
  analyzersRun: string[];
}

/**
 * Message types for worker thread communication
 */
export enum WorkerMessageType {
  ANALYZE = 'analyze',
  ANALYZE_INCREMENTAL = 'analyzeIncremental',
  INVALIDATE_CACHE = 'invalidateCache',
  CLEAR_CACHE = 'clearCache',
  GET_CACHE_STATS = 'getCacheStats',
  PERSIST_CACHE = 'persistCache',
  RESTORE_CACHE = 'restoreCache',
  SHUTDOWN = 'shutdown'
}

/**
 * Message sent from main thread to worker
 */
export interface WorkerRequest {
  id: string;
  type: WorkerMessageType;
  payload?: SerializableAnalysisRequest | SerializableIncrementalAnalysisRequest | string;
}

/**
 * Response sent from worker to main thread
 */
export interface WorkerResponse {
  id: string;
  success: boolean;
  result?: SerializableAnalysisResult | { size: number; incremental: { syntaxTrees: number; dependencies: number } };
  error?: string;
}

/**
 * Convert vscode diagnostic to serializable format
 */
function serializeDiagnostic(diagnostic: any): SerializableDiagnostic {
  return {
    range: {
      start: {
        line: diagnostic.range.start.line,
        character: diagnostic.range.start.character
      },
      end: {
        line: diagnostic.range.end.line,
        character: diagnostic.range.end.character
      }
    },
    severity: diagnostic.severity,
    message: diagnostic.message,
    source: diagnostic.source,
    code: diagnostic.code
  };
}

/**
 * Initialize the analysis engine with all analyzers
 */
function initializeEngine(): AnalysisEngine {
  const engine = new AnalysisEngine(workerData?.timeoutMs || 5000);
  
  // Register all analyzers
  engine.registerAnalyzer(new SecurityAnalyzer());
  engine.registerAnalyzer(new SecretScanner());
  engine.registerAnalyzer(new PerformanceAnalyzer());
  engine.registerAnalyzer(new CodeSmellDetector());
  
  return engine;
}

/**
 * Main worker thread execution
 */
if (parentPort) {
  const engine = initializeEngine();
  
  // Handle messages from main thread
  parentPort.on('message', async (request: WorkerRequest) => {
    try {
      let result: SerializableAnalysisResult | { size: number; incremental: { syntaxTrees: number; dependencies: number } } | undefined;
      
      switch (request.type) {
        case WorkerMessageType.ANALYZE: {
          const analysisRequest = request.payload as SerializableAnalysisRequest;
          const analysisResult = await engine.analyze(analysisRequest);
          
          // Serialize diagnostics
          result = {
            diagnostics: analysisResult.diagnostics.map(serializeDiagnostic),
            analysisTimeMs: analysisResult.analysisTimeMs,
            cacheHit: analysisResult.cacheHit,
            analyzersRun: analysisResult.analyzersRun
          };
          break;
        }
          
        case WorkerMessageType.ANALYZE_INCREMENTAL: {
          const incrementalRequest = request.payload as SerializableIncrementalAnalysisRequest;
          const analysisResult = await engine.analyzeIncremental(incrementalRequest as any);
          
          // Serialize diagnostics
          result = {
            diagnostics: analysisResult.diagnostics.map(serializeDiagnostic),
            analysisTimeMs: analysisResult.analysisTimeMs,
            cacheHit: analysisResult.cacheHit,
            analyzersRun: analysisResult.analyzersRun
          };
          break;
        }
          
        case WorkerMessageType.INVALIDATE_CACHE:
          await engine.invalidateCache(request.payload as string);
          break;
          
        case WorkerMessageType.CLEAR_CACHE:
          await engine.clearCache();
          break;
          
        case WorkerMessageType.GET_CACHE_STATS:
          result = engine.getCacheStats();
          break;
          
        case WorkerMessageType.PERSIST_CACHE:
          await engine.persistCache();
          break;
          
        case WorkerMessageType.RESTORE_CACHE:
          await engine.restoreCache();
          break;
          
        case WorkerMessageType.SHUTDOWN:
          // Persist cache before shutdown
          await engine.persistCache();
          process.exit(0);
          break;
          
        default:
          throw new Error(`Unknown message type: ${request.type}`);
      }
      
      // Send success response
      const response: WorkerResponse = {
        id: request.id,
        success: true,
        result
      };
      parentPort!.postMessage(response);
      
    } catch (error) {
      // Send error response
      const response: WorkerResponse = {
        id: request.id,
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
      parentPort!.postMessage(response);
    }
  });
  
  // Handle worker thread errors
  parentPort.on('error', (error) => {
    console.error('Worker thread error:', error);
  });
  
  console.log('Analysis worker thread initialized');
} else {
  console.error('Worker thread started without parentPort');
}
