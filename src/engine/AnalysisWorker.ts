/**
 * Analysis worker thread entry point.
 *
 * Runs the analysers away from the extension host's main thread. The `vscode`
 * module is not available here, so nothing imported from this file may use it.
 */

import { parentPort, workerData } from 'worker_threads';
import { AnalysisEngine } from './AnalysisEngine';
import { ResourceMonitor } from './ResourceMonitor';
import { WorkerMessageType, WorkerOptions, WorkerRequest, WorkerResponse } from './protocol';
import { AnalysisRequest } from '../types';
import { SecurityAnalyzer } from '../analyzers/SecurityAnalyzer';
import { SecretScanner } from '../analyzers/SecretScanner';
import { PerformanceAnalyzer } from '../analyzers/PerformanceAnalyzer';
import { CodeSmellDetector } from '../analyzers/CodeSmellDetector';

function createEngine(options: Partial<WorkerOptions>): AnalysisEngine {
  const engine = new AnalysisEngine(options.timeoutMs ?? 5000, options.storagePath, options.cache);
  engine.registerAnalyzer(new SecurityAnalyzer());
  engine.registerAnalyzer(new SecretScanner());
  engine.registerAnalyzer(new PerformanceAnalyzer());
  engine.registerAnalyzer(new CodeSmellDetector());
  return engine;
}

async function handle(engine: AnalysisEngine, request: WorkerRequest): Promise<unknown> {
  switch (request.type) {
    case WorkerMessageType.ANALYZE:
      return engine.analyze(request.payload as AnalysisRequest);
    case WorkerMessageType.INVALIDATE_CACHE:
      return engine.invalidateCache(request.payload as string);
    case WorkerMessageType.CLEAR_CACHE:
      return engine.clearCache();
    case WorkerMessageType.GET_CACHE_STATS:
      return engine.getCacheStats();
    case WorkerMessageType.PERSIST_CACHE:
    case WorkerMessageType.SHUTDOWN:
      // On shutdown the extension host terminates the thread once this reply arrives.
      return engine.persistCache();
    default:
      throw new Error(`Unknown message type: ${request.type}`);
  }
}

if (parentPort) {
  const port = parentPort;
  const engine = createEngine((workerData ?? {}) as Partial<WorkerOptions>);

  // Inside a worker, heap figures cover this thread only, not the whole extension host.
  const monitor = ResourceMonitor.getInstance();
  monitor.setDormantMode(false);
  monitor.startMonitoring();

  const restored = engine.restoreCache().catch(error => {
    console.error('CodeGuard: could not restore the analysis cache:', error);
  });

  port.on('message', async (request: WorkerRequest) => {
    let response: WorkerResponse;
    try {
      await restored;
      response = { id: request.id, success: true, result: await handle(engine, request) };
    } catch (error) {
      response = {
        id: request.id,
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
    port.postMessage(response);
  });
}
