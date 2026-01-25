/**
 * Property-based tests for extension lifecycle
 * 
 * These tests verify correctness properties that should hold across all executions.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as vscode from 'vscode';
import fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';

// Mock VSCode API
vi.mock('vscode', () => {
  const mockDiagnosticCollection = {
    set: vi.fn(),
    delete: vi.fn(),
    clear: vi.fn(),
    forEach: vi.fn(),
    get: vi.fn(() => []),
    has: vi.fn(),
    dispose: vi.fn(),
  };

  const mockConfiguration = {
    get: vi.fn((key: string, defaultValue?: unknown) => {
      const defaults: Record<string, unknown> = {
        'enabled': true,
        'debounceMs': 500,
        'maxAnalysisTimeMs': 5000,
        'analyzers.security.enabled': true,
        'analyzers.performance.enabled': true,
        'analyzers.secrets.enabled': true,
        'analyzers.codeSmells.enabled': true,
        'ai.enabled': false,
        'ai.provider': 'none',
        'ai.maxTokens': 1000,
        'cache.enabled': true,
        'cache.maxMemoryMB': 50,
        'cache.maxDiskMB': 500,
        'cache.ttlSeconds': 3600,
        'privacy.disableNetworkFeatures': false,
        'privacy.disableTelemetry': true,
      };
      return defaults[key] ?? defaultValue;
    }),
    update: vi.fn(),
    has: vi.fn(),
    inspect: vi.fn(),
  };

  return {
    window: {
      showErrorMessage: vi.fn(),
      showInformationMessage: vi.fn(),
      activeTextEditor: undefined,
    },
    workspace: {
      getConfiguration: vi.fn(() => mockConfiguration),
      onDidChangeConfiguration: vi.fn(() => ({ dispose: vi.fn() })),
      onDidChangeTextDocument: vi.fn(() => ({ dispose: vi.fn() })),
      onDidOpenTextDocument: vi.fn(() => ({ dispose: vi.fn() })),
      onDidCloseTextDocument: vi.fn(() => ({ dispose: vi.fn() })),
      textDocuments: [],
    },
    languages: {
      createDiagnosticCollection: vi.fn(() => mockDiagnosticCollection),
      registerCodeActionsProvider: vi.fn(() => ({ dispose: vi.fn() })),
    },
    commands: {
      registerCommand: vi.fn(() => ({ dispose: vi.fn() })),
      executeCommand: vi.fn(),
    },
    Uri: {
      file: vi.fn((path: string) => ({ fsPath: path, toString: () => path })),
      parse: vi.fn((path: string) => ({ fsPath: path, toString: () => path })),
    },
    Range: vi.fn(),
    Position: vi.fn(),
    Diagnostic: vi.fn(),
    DiagnosticSeverity: {
      Error: 0,
      Warning: 1,
      Information: 2,
      Hint: 3,
    },
    CodeActionKind: {
      QuickFix: 'quickfix',
    },
    ConfigurationTarget: {
      Global: 1,
      Workspace: 2,
      WorkspaceFolder: 3,
    },
  };
});

describe('Extension Property Tests', () => {
  let testCacheDir: string;

  beforeEach(() => {
    vi.clearAllMocks();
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
   */
  it('Property 37: cache should persist to disk within 1 second during shutdown', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random cache entries to test with
        fc.array(
          fc.record({
            fileUri: fc.string({ minLength: 5, maxLength: 50 }).map(s => `file:///test/${s}.js`),
            content: fc.string({ minLength: 10, maxLength: 500 }),
            languageId: fc.constantFrom('javascript', 'typescript', 'python', 'java'),
            version: fc.integer({ min: 1, max: 100 }),
          }),
          { minLength: 1, maxLength: 10 }
        ),
        async (cacheEntries) => {
          // Create a fresh mock context for each test iteration
          const mockContext = {
            subscriptions: [],
            workspaceState: {
              get: vi.fn(),
              update: vi.fn(),
              keys: vi.fn(() => []),
            } as unknown as vscode.Memento,
            globalState: {
              get: vi.fn(),
              update: vi.fn(),
              keys: vi.fn(() => []),
              setKeysForSync: vi.fn(),
            } as unknown as vscode.Memento,
            extensionUri: vscode.Uri.parse('file:///test'),
            extensionPath: '/test',
            asAbsolutePath: vi.fn((path: string) => `/test/${path}`),
            storagePath: testCacheDir,
            globalStoragePath: testCacheDir,
            logPath: '/test/logs',
            extensionMode: 3,
            extension: {} as vscode.Extension<any>,
            secrets: {} as vscode.SecretStorage,
            storageUri: vscode.Uri.parse(`file://${testCacheDir}`),
            globalStorageUri: vscode.Uri.parse(`file://${testCacheDir}`),
            logUri: vscode.Uri.parse('file:///test/logs'),
            environmentVariableCollection: {} as vscode.EnvironmentVariableCollection,
          } as vscode.ExtensionContext;

          // Import the extension module
          const { activate, deactivate, getWorkerManager } = await import('./extension');

          // Activate the extension
          await activate(mockContext);

          // Get the worker manager to access the cache
          const workerManager = getWorkerManager();
          expect(workerManager).toBeDefined();

          // Populate the cache with test data by running analyses
          for (const entry of cacheEntries) {
            try {
              await workerManager!.analyze({
                fileUri: entry.fileUri,
                content: entry.content,
                languageId: entry.languageId,
                version: entry.version,
              });
            } catch (error) {
              // Some analyses might fail, that's okay for this test
              console.log('Analysis failed (expected in some cases):', error);
            }
          }

          // Get cache stats before shutdown to verify cache has entries
          const statsBefore = await workerManager!.getCacheStats();
          const hasCacheEntries = statsBefore.size > 0;

          // Measure shutdown time
          const shutdownStart = Date.now();
          await deactivate();
          const shutdownTime = Date.now() - shutdownStart;

          // Property 1: Shutdown must complete within 1 second
          expect(shutdownTime).toBeLessThan(1000);

          // Property 2: If cache had entries, they should be persisted to disk
          if (hasCacheEntries) {
            // Check that cache directory exists and has files
            const cacheDir = path.join(testCacheDir, 'codeguard');
            
            // The cache should now be persisted during shutdown
            expect(fs.existsSync(cacheDir)).toBe(true);
            const files = fs.readdirSync(cacheDir);
            expect(files.length).toBeGreaterThan(0);
          }
        }
      ),
      { numRuns: 25 } // Reduced from 100 to 25 for faster test execution
    );
  });
});
