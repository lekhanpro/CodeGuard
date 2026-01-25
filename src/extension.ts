/**
 * CodeGuard VSCode Extension Entry Point
 * 
 * This is the main entry point for the CodeGuard extension.
 * It handles extension activation, deactivation, and lifecycle management.
 * 
 * Requirements: 16.1, 16.2, 16.4, 16.5
 */

import * as vscode from 'vscode';
import { ConfigurationManager } from './config/ConfigurationManager';
import { DiagnosticManager } from './diagnostics/DiagnosticManager';
import { CodeActionProvider } from './providers/CodeActionProvider';
import { WorkerThreadManager } from './engine/WorkerThreadManager';
import { debounceAsync } from './utils/debounce';
import { PrivacyMonitor } from './privacy/PrivacyMonitor';
import { ResourceMonitor } from './engine/ResourceMonitor';

// Global state for the extension
let configManager: ConfigurationManager | undefined;
let diagnosticManager: DiagnosticManager | undefined;
let codeActionProvider: CodeActionProvider | undefined;
let workerManager: WorkerThreadManager | undefined;
let resourceMonitor: ResourceMonitor | undefined;
const documentChangeListeners: Map<string, vscode.Disposable> = new Map();

/**
 * Extension activation function
 * Called when the extension is activated (on opening supported file types)
 * 
 * @param context - VSCode extension context
 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const activationStart = Date.now();
  console.log('CodeGuard extension is now activating...');

  try {
    // Initialize configuration manager
    configManager = new ConfigurationManager();
    const config = configManager.getConfig();
    console.log('Configuration loaded:', { 
      enabled: config.enabled, 
      debounceMs: config.debounceMs 
    });

    // Initialize privacy monitor with configuration
    const privacyMonitor = PrivacyMonitor.getInstance();
    privacyMonitor.updateSettings(
      config.privacy.disableNetworkFeatures,
      config.privacy.disableTelemetry
    );
    console.log('Privacy monitor initialized:', {
      networkEnabled: !config.privacy.disableNetworkFeatures,
      telemetryEnabled: !config.privacy.disableTelemetry
    });

    // Initialize resource monitor
    resourceMonitor = ResourceMonitor.getInstance();
    resourceMonitor.updateLimits({
      maxMemoryMB: 200,
      dormantMemoryMB: 5,
      checkIntervalMs: 5000
    });
    
    // Register callbacks for cache control
    resourceMonitor.onCacheDisabled(() => {
      console.log('ResourceMonitor: Cache disabled due to high memory usage');
      // Cache manager will automatically skip caching when resource monitor reports disabled
    });
    
    resourceMonitor.onCacheEnabled(() => {
      console.log('ResourceMonitor: Cache re-enabled, memory usage normalized');
    });
    
    // Start resource monitoring
    resourceMonitor.startMonitoring();
    console.log('Resource monitor initialized and started');
    
    // Set initial dormant mode (no files open yet)
    updateDormantMode();


    // Initialize worker thread manager
    workerManager = new WorkerThreadManager(config.maxAnalysisTimeMs);
    await workerManager.initialize();
    console.log('Worker thread manager initialized');

    // Initialize diagnostic collection
    diagnosticManager = new DiagnosticManager();
    console.log('Diagnostic manager initialized');

    // Initialize code action provider
    codeActionProvider = new CodeActionProvider(config.ai.enabled);
    const codeActionDisposable = vscode.languages.registerCodeActionsProvider(
      [
        { language: 'javascript', scheme: 'file' },
        { language: 'typescript', scheme: 'file' },
        { language: 'python', scheme: 'file' },
        { language: 'java', scheme: 'file' }
      ],
      codeActionProvider,
      {
        providedCodeActionKinds: [vscode.CodeActionKind.QuickFix]
      }
    );
    context.subscriptions.push(codeActionDisposable);
    console.log('Code action provider registered');

    // Register document change listeners with debounce
    if (config.enabled) {
      registerDocumentChangeListeners(config.debounceMs);
      console.log(`Document change listeners registered with ${config.debounceMs}ms debounce`);
    }

    // Watch for configuration changes
    const configWatcher = configManager.watchConfig((newConfig) => {
      console.log('Configuration changed, updating listeners...');
      
      // Update privacy monitor settings
      const privacyMonitor = PrivacyMonitor.getInstance();
      privacyMonitor.updateSettings(
        newConfig.privacy.disableNetworkFeatures,
        newConfig.privacy.disableTelemetry
      );
      
      // Update code action provider AI status
      if (codeActionProvider) {
        codeActionProvider.setAIEnabled(newConfig.ai.enabled);
      }
      
      // Re-register document listeners with new debounce value
      if (newConfig.enabled) {
        registerDocumentChangeListeners(newConfig.debounceMs);
      } else {
        // Disable listeners if extension is disabled
        disposeDocumentChangeListeners();
      }
    });
    context.subscriptions.push(configWatcher);

    // Register command palette commands
    registerCommands(context);
    console.log('Commands registered');

    // Add diagnostic manager to subscriptions for cleanup
    context.subscriptions.push({
      dispose: () => {
        diagnosticManager?.dispose();
      }
    });

    // Add worker manager to subscriptions for cleanup
    context.subscriptions.push({
      dispose: async () => {
        if (workerManager) {
          await workerManager.shutdown();
        }
      }
    });

    const activationTime = Date.now() - activationStart;
    console.log(`CodeGuard extension activated successfully in ${activationTime}ms`);
    
    // Show activation message if it took longer than expected
    if (activationTime > 500) {
      console.warn(`Extension activation took ${activationTime}ms (expected <500ms)`);
      vscode.window.showWarningMessage(
        `CodeGuard: Activation took ${activationTime}ms (slower than expected). This may affect performance.`,
        'View Output',
        'Report Issue'
      ).then(action => {
        if (action === 'View Output') {
          vscode.commands.executeCommand('workbench.action.output.toggleOutput');
        } else if (action === 'Report Issue') {
          vscode.env.openExternal(vscode.Uri.parse('https://github.com/codeguard/issues'));
        }
      });
    } else {
      // Show brief success message in status bar
      vscode.window.setStatusBarMessage('$(check) CodeGuard activated successfully', 3000);
    }
  } catch (error) {
    console.error('Failed to activate CodeGuard extension:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    vscode.window.showErrorMessage(
      `CodeGuard: Failed to activate - ${errorMessage}`,
      'View Output',
      'Report Issue',
      'Retry'
    ).then(action => {
      if (action === 'View Output') {
        vscode.commands.executeCommand('workbench.action.output.toggleOutput');
      } else if (action === 'Report Issue') {
        vscode.env.openExternal(vscode.Uri.parse('https://github.com/codeguard/issues'));
      } else if (action === 'Retry') {
        // Reload window to retry activation
        vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    });
    throw error;
  }
}

/**
 * Register document change listeners with debounce mechanism
 * 
 * @param debounceMs - Debounce delay in milliseconds
 */
function registerDocumentChangeListeners(debounceMs: number): void {
  // Dispose existing listeners first
  disposeDocumentChangeListeners();

  // Create debounced analysis function
  const debouncedAnalyze = debounceAsync(async (document: vscode.TextDocument) => {
    await analyzeDocument(document);
  }, debounceMs);

  // Register listener for document changes
  const changeListener = vscode.workspace.onDidChangeTextDocument((event) => {
    const document = event.document;
    
    // Only analyze supported file types
    if (isSupportedLanguage(document.languageId)) {
      debouncedAnalyze(document);
    }
  });

  // Register listener for document open
  const openListener = vscode.workspace.onDidOpenTextDocument((document) => {
    // Update dormant mode when document opens
    updateDormantMode();
    
    // Analyze immediately when document is opened
    if (isSupportedLanguage(document.languageId)) {
      analyzeDocument(document).catch((error) => {
        console.error('Error analyzing document on open:', error);
      });
    }
  });

  // Register listener for document close (clear diagnostics)
  const closeListener = vscode.workspace.onDidCloseTextDocument((document) => {
    if (diagnosticManager && isSupportedLanguage(document.languageId)) {
      diagnosticManager.clearDiagnostics(document.uri);
    }
    
    // Update dormant mode when document closes
    updateDormantMode();
  });

  // Store listeners for cleanup
  documentChangeListeners.set('change', changeListener);
  documentChangeListeners.set('open', openListener);
  documentChangeListeners.set('close', closeListener);

  // Analyze all currently open documents
  for (const document of vscode.workspace.textDocuments) {
    if (isSupportedLanguage(document.languageId)) {
      analyzeDocument(document).catch((error) => {
        console.error('Error analyzing open document:', error);
      });
    }
  }
}

/**
 * Dispose of all document change listeners
 */
function disposeDocumentChangeListeners(): void {
  for (const listener of documentChangeListeners.values()) {
    listener.dispose();
  }
  documentChangeListeners.clear();
}

/**
 * Check if a language is supported by CodeGuard
 * 
 * @param languageId - VSCode language identifier
 * @returns True if the language is supported
 */
function isSupportedLanguage(languageId: string): boolean {
  const supportedLanguages = ['javascript', 'typescript', 'python', 'java'];
  return supportedLanguages.includes(languageId);
}

/**
 * Update dormant mode based on open documents
 * 
 * Enters dormant mode when no supported files are open
 * Exits dormant mode when at least one supported file is open
 */
function updateDormantMode(): void {
  if (!resourceMonitor) {
    return;
  }
  
  // Check if any supported files are open
  const hasSupportedFiles = vscode.workspace.textDocuments.some(doc => 
    isSupportedLanguage(doc.languageId)
  );
  
  // Set dormant mode (true if no supported files)
  resourceMonitor.setDormantMode(!hasSupportedFiles);
}

/**
 * Analyze a document and update diagnostics
 * 
 * @param document - Document to analyze
 */
async function analyzeDocument(document: vscode.TextDocument): Promise<void> {
  if (!diagnosticManager || !configManager || !workerManager) {
    console.warn('CodeGuard: Cannot analyze - managers not initialized');
    return;
  }

  const config = configManager.getConfig();
  if (!config.enabled) {
    console.log('CodeGuard: Analysis skipped - extension is disabled');
    return;
  }

  try {
    console.log(`Analyzing document: ${document.uri.fsPath}`);
    
    // Get privacy monitor and record network request count before analysis
    const privacyMonitor = PrivacyMonitor.getInstance();
    const requestCountBefore = privacyMonitor.getNetworkRequests().length;
    
    // Call analysis engine in worker thread
    const result = await workerManager.analyze({
      fileUri: document.uri.toString(),
      content: document.getText(),
      languageId: document.languageId,
      version: document.version
    });
    
    // Verify that no network requests were made during static analysis
    const isLocalAnalysis = privacyMonitor.verifyLocalAnalysis(requestCountBefore);
    if (!isLocalAnalysis) {
      console.error('WARNING: Network requests detected during static analysis! This violates privacy requirement 8.1');
      vscode.window.showWarningMessage(
        'CodeGuard: Unexpected network activity detected during analysis. Please report this issue.',
        'Report Issue'
      ).then(action => {
        if (action === 'Report Issue') {
          vscode.env.openExternal(vscode.Uri.parse('https://github.com/codeguard/issues'));
        }
      });
    }
    
    // Update diagnostics with results from worker thread
    diagnosticManager.updateDiagnostics(document.uri, result.diagnostics);
    
    console.log(`Analysis complete: ${result.diagnostics.length} issues found in ${result.analysisTimeMs}ms (cache hit: ${result.cacheHit})`);
    
    // Warn if analysis took too long
    if (result.analysisTimeMs > 100 && document.lineCount < 1000) {
      console.warn(`Analysis took ${result.analysisTimeMs}ms for ${document.lineCount} lines (expected <100ms for files under 1000 lines)`);
    }
  } catch (error) {
    console.error('Error during document analysis:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    // Show user-friendly error message
    vscode.window.showErrorMessage(
      `CodeGuard: Analysis failed - ${errorMessage}`,
      'View Output',
      'Retry',
      'Disable'
    ).then(action => {
      if (action === 'View Output') {
        vscode.commands.executeCommand('workbench.action.output.toggleOutput');
      } else if (action === 'Retry') {
        analyzeDocument(document).catch(err => {
          console.error('Retry failed:', err);
        });
      } else if (action === 'Disable') {
        vscode.workspace.getConfiguration('codeguard').update('enabled', false, true);
      }
    });
  }
}

/**
 * Register command palette commands
 * 
 * @param context - Extension context
 */
function registerCommands(context: vscode.ExtensionContext): void {
  // Command: Analyze current file
  const analyzeCommand = vscode.commands.registerCommand('codeguard.analyzeFile', async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showInformationMessage('CodeGuard: No active editor found. Please open a file to analyze.');
      return;
    }

    if (!isSupportedLanguage(editor.document.languageId)) {
      vscode.window.showInformationMessage(
        `CodeGuard: Language "${editor.document.languageId}" is not supported. Supported languages: JavaScript, TypeScript, Python, Java.`,
        'View Documentation'
      ).then(action => {
        if (action === 'View Documentation') {
          vscode.env.openExternal(vscode.Uri.parse('https://github.com/codeguard/docs'));
        }
      });
      return;
    }

    // Show progress notification
    await vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification,
      title: 'CodeGuard',
      cancellable: false
    }, async (progress) => {
      progress.report({ message: 'Analyzing file...' });
      await analyzeDocument(editor.document);
      progress.report({ message: 'Analysis complete!' });
      
      // Small delay to show completion message
      await new Promise(resolve => setTimeout(resolve, 500));
    });

    // Get diagnostic count for feedback
    if (diagnosticManager) {
      const diagnostics = diagnosticManager.getDiagnostics(editor.document.uri);
      const errorCount = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Error).length;
      const warningCount = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Warning).length;
      
      if (diagnostics.length === 0) {
        vscode.window.showInformationMessage('✓ CodeGuard: No issues found! Your code looks great.');
      } else {
        vscode.window.showInformationMessage(
          `CodeGuard: Found ${diagnostics.length} issue${diagnostics.length !== 1 ? 's' : ''} (${errorCount} error${errorCount !== 1 ? 's' : ''}, ${warningCount} warning${warningCount !== 1 ? 's' : ''})`,
          'View Problems'
        ).then(action => {
          if (action === 'View Problems') {
            vscode.commands.executeCommand('workbench.actions.view.problems');
          }
        });
      }
    }
  });
  context.subscriptions.push(analyzeCommand);

  // Command: Fix with AI
  const fixCommand = vscode.commands.registerCommand(
    'codeguard.fixWithAI',
    async (_document: vscode.TextDocument, _diagnostic: vscode.Diagnostic) => {
      // TODO: Implement AI fix in future task (Task 16)
      vscode.window.showInformationMessage(
        'CodeGuard: AI fix feature will be implemented in Task 16. For now, this is a placeholder.',
        'Learn More'
      ).then(action => {
        if (action === 'Learn More') {
          vscode.env.openExternal(vscode.Uri.parse('https://github.com/codeguard/docs/ai-features'));
        }
      });
    }
  );
  context.subscriptions.push(fixCommand);

  // Command: Explain issue
  const explainCommand = vscode.commands.registerCommand(
    'codeguard.explainIssue',
    async (diagnostic: vscode.Diagnostic) => {
      await CodeActionProvider.executeExplainAction(diagnostic, context);
    }
  );
  context.subscriptions.push(explainCommand);

  // Command: Ignore issue
  const ignoreCommand = vscode.commands.registerCommand(
    'codeguard.ignoreIssue',
    async (document: vscode.TextDocument, diagnostic: vscode.Diagnostic) => {
      await CodeActionProvider.executeIgnoreAction(document, diagnostic);
    }
  );
  context.subscriptions.push(ignoreCommand);

  // Command: Clear all diagnostics
  const clearCommand = vscode.commands.registerCommand('codeguard.clearDiagnostics', () => {
    if (diagnosticManager) {
      diagnosticManager.clearAll();
      vscode.window.showInformationMessage('✓ CodeGuard: All diagnostics cleared');
    }
  });
  context.subscriptions.push(clearCommand);

  // Command: Toggle enabled/disabled
  const toggleCommand = vscode.commands.registerCommand('codeguard.toggleEnabled', async () => {
    if (!configManager) {
      return;
    }

    const config = configManager.getConfig();
    const newEnabled = !config.enabled;
    
    // Update configuration
    await vscode.workspace.getConfiguration('codeguard').update('enabled', newEnabled, true);
    
    // Show feedback
    if (newEnabled) {
      vscode.window.showInformationMessage('✓ CodeGuard: Analysis enabled');
    } else {
      vscode.window.showInformationMessage('CodeGuard: Analysis disabled');
      // Clear all diagnostics when disabled
      if (diagnosticManager) {
        diagnosticManager.clearAll();
      }
    }
  });
  context.subscriptions.push(toggleCommand);
}

/**
 * Extension deactivation function
 * Called when the extension is deactivated or VSCode is closing
 * 
 * Ensures proper cleanup and cache persistence
 */
export async function deactivate(): Promise<void> {
  const deactivationStart = Date.now();
  console.log('CodeGuard extension is deactivating...');

  try {
    // Dispose document change listeners
    disposeDocumentChangeListeners();

    // Stop resource monitoring
    if (resourceMonitor) {
      resourceMonitor.stopMonitoring();
      resourceMonitor = undefined;
    }

    // Shutdown worker thread
    if (workerManager) {
      await workerManager.shutdown();
      workerManager = undefined;
    }

    // Dispose diagnostic manager
    if (diagnosticManager) {
      diagnosticManager.dispose();
      diagnosticManager = undefined;
    }

    // Clear configuration manager
    configManager = undefined;

    const deactivationTime = Date.now() - deactivationStart;
    console.log(`CodeGuard extension deactivated successfully in ${deactivationTime}ms`);
    
    // Warn if deactivation took longer than expected
    if (deactivationTime > 1000) {
      console.warn(`Extension deactivation took ${deactivationTime}ms (expected <1000ms)`);
    }
  } catch (error) {
    console.error('Error during CodeGuard deactivation:', error);
  }
}

// Export managers for testing
export function getConfigManager(): ConfigurationManager | undefined {
  return configManager;
}

export function getDiagnosticManager(): DiagnosticManager | undefined {
  return diagnosticManager;
}

export function getWorkerManager(): WorkerThreadManager | undefined {
  return workerManager;
}

export function getResourceMonitor(): ResourceMonitor | undefined {
  return resourceMonitor;
}
