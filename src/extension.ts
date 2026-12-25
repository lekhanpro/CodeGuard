/**
 * CodeGuard extension entry point: activation, document listeners and commands.
 */

import * as vscode from 'vscode';
import { ConfigurationManager } from './config/ConfigurationManager';
import { DiagnosticManager } from './diagnostics/DiagnosticManager';
import { IGNORE_FILE, isIgnored, loadIgnoreRules, relativePath, severityOverrides } from './diagnostics/rules';
import { CodeActionProvider } from './providers/CodeActionProvider';
import { StatusBarProvider } from './providers/StatusBarProvider';
import { WorkerThreadManager } from './engine/WorkerThreadManager';
import { PrivacyMonitor } from './privacy/PrivacyMonitor';
import { fixWithAI } from './ai/fixWithAI';
import { CodeGuardConfig, IgnoreRule } from './types';
import { disposeLog, ISSUES_URL, log } from './utils/log';

/** VS Code language id -> language the analysers understand. */
const LANGUAGES: Record<string, string> = {
  javascript: 'javascript',
  javascriptreact: 'javascript',
  typescript: 'typescript',
  typescriptreact: 'typescript',
  python: 'python',
  java: 'java'
};

/** Files on disk and unsaved files, but not the read-only copies shown in diffs. */
const SCHEMES = ['file', 'untitled'];

const ANALYZER_NAMES: Record<keyof CodeGuardConfig['analyzers'], string> = {
  security: 'security',
  performance: 'performance',
  secrets: 'secrets',
  codeSmells: 'code-smells'
};

let extension: CodeGuardExtension | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  try {
    extension = new CodeGuardExtension(context);
    extension.start();
  } catch (error) {
    log().error('Activation failed:', error as Error);
    vscode.window.showErrorMessage(
      `CodeGuard: Failed to activate - ${messageOf(error)}`,
      'View Output',
      'Report Issue'
    ).then(action => {
      if (action === 'View Output') {
        log().show();
      } else if (action === 'Report Issue') {
        vscode.env.openExternal(vscode.Uri.parse(ISSUES_URL));
      }
    });
    throw error;
  }
}

/** VS Code waits for this, so the analysis cache is saved before the window closes. */
export async function deactivate(): Promise<void> {
  await extension?.dispose();
  extension = undefined;
  disposeLog();
}

class CodeGuardExtension {
  private readonly config = new ConfigurationManager();
  private readonly diagnostics: DiagnosticManager;
  private readonly statusBar: StatusBarProvider;
  private readonly codeActions: CodeActionProvider;
  private worker: WorkerThreadManager;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private failureShown = false;

  constructor(private readonly context: vscode.ExtensionContext) {
    const config = this.config.getConfig();
    this.diagnostics = new DiagnosticManager(() => this.statusBar?.update());
    this.statusBar = new StatusBarProvider(this.diagnostics);
    this.codeActions = new CodeActionProvider(config.ai.enabled);
    this.worker = this.createWorker(config);
    this.applyPrivacy(config);
  }

  start(): void {
    const { workspace, languages } = vscode;
    const selector = Object.keys(LANGUAGES).flatMap(language => SCHEMES.map(scheme => ({ language, scheme })));

    this.context.subscriptions.push(
      languages.registerCodeActionsProvider(selector, this.codeActions, {
        providedCodeActionKinds: [vscode.CodeActionKind.QuickFix]
      }),
      workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
        if (contentChanges.length > 0) {
          this.schedule(document);
        }
      }),
      workspace.onDidOpenTextDocument(document => this.analyzeInBackground(document)),
      workspace.onDidCloseTextDocument(document => {
        this.cancel(document);
        this.diagnostics.clearDiagnostics(document.uri);
      }),
      workspace.onDidSaveTextDocument(document => {
        if (document.fileName.endsWith(IGNORE_FILE)) {
          this.analyzeOpenDocuments();
        }
      }),
      this.config.watchConfig(config => this.onConfigChanged(config)),
      ...this.registerCommands()
    );
    this.analyzeOpenDocuments();
  }

  async dispose(): Promise<void> {
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
    this.config.dispose();
    this.statusBar.dispose();
    this.diagnostics.dispose();
    await this.worker.shutdown();
  }

  // --- Analysis ---------------------------------------------------------------

  private canAnalyze(document: vscode.TextDocument): boolean {
    return document.languageId in LANGUAGES && SCHEMES.includes(document.uri.scheme);
  }

  /** Analyse once typing pauses. Each document has its own timer. */
  private schedule(document: vscode.TextDocument): void {
    if (!this.canAnalyze(document) || !this.config.getConfig().enabled) {
      return;
    }
    this.cancel(document);
    const key = document.uri.toString();
    this.timers.set(key, setTimeout(() => {
      this.timers.delete(key);
      this.analyzeInBackground(document);
    }, this.config.getConfig().debounceMs));
  }

  private cancel(document: vscode.TextDocument): void {
    const key = document.uri.toString();
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
  }

  private analyzeOpenDocuments(): void {
    vscode.workspace.textDocuments.forEach(document => this.analyzeInBackground(document));
  }

  private analyzeInBackground(document: vscode.TextDocument): void {
    if (!this.canAnalyze(document) || !this.config.getConfig().enabled) {
      return;
    }
    this.analyze(document).catch(error => {
      log().error(`Could not analyse ${document.uri.toString()}:`, error);
      // Say so once; repeating it on every keystroke would only get in the way.
      if (!this.failureShown) {
        this.failureShown = true;
        this.showFailure(error);
      }
    });
  }

  /** Analyse a document and show the result, unless it changed or closed in the meantime. */
  private async analyze(document: vscode.TextDocument): Promise<void> {
    const config = this.config.getConfig();
    const version = document.version;
    const worker = this.worker;
    let result;
    try {
      result = await worker.analyze({
        fileUri: document.uri.toString(),
        content: document.getText(),
        languageId: LANGUAGES[document.languageId],
        version,
        analyzers: (Object.keys(ANALYZER_NAMES) as Array<keyof typeof ANALYZER_NAMES>)
          .filter(key => config.analyzers[key].enabled)
          .map(key => ANALYZER_NAMES[key])
      });
    } catch (error) {
      if (worker !== this.worker) {
        return; // Replaced after a settings change, which analyses everything again.
      }
      throw error;
    }
    if (document.isClosed || document.version !== version || config !== this.config.getConfig()) {
      return;
    }

    const { folder, rules } = this.ignoreRulesFor(document);
    const overrides = severityOverrides(config);
    const shown = result.diagnostics.filter(diagnostic => {
      diagnostic.severity = overrides.get(String(diagnostic.code)) ?? diagnostic.severity;
      return !folder || !isIgnored(diagnostic, relativePath(folder, document.uri.fsPath), rules);
    });
    this.diagnostics.updateDiagnostics(document.uri, shown);
    log().debug(`${document.uri.toString()}: ${shown.length} issues in ${result.analysisTimeMs}ms`);
  }

  private ignoreRulesFor(document: vscode.TextDocument): { folder?: string; rules: IgnoreRule[] } {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
    if (!folder) {
      return { rules: [] };
    }
    try {
      return { folder, rules: loadIgnoreRules(folder) };
    } catch (error) {
      log().warn(`${IGNORE_FILE} is not valid JSON, so its rules are not applied:`, error);
      return { folder, rules: [] };
    }
  }

  // --- Settings ---------------------------------------------------------------

  private createWorker(config: CodeGuardConfig): WorkerThreadManager {
    return new WorkerThreadManager({
      timeoutMs: config.maxAnalysisTimeMs,
      storagePath: this.context.globalStorageUri
        ? vscode.Uri.joinPath(this.context.globalStorageUri, 'cache').fsPath
        : undefined,
      cache: config.cache
    });
  }

  private applyPrivacy(config: CodeGuardConfig): void {
    PrivacyMonitor.getInstance().updateSettings(
      config.privacy.disableNetworkFeatures,
      config.privacy.disableTelemetry
    );
  }

  private onConfigChanged(config: CodeGuardConfig): void {
    this.applyPrivacy(config);
    this.codeActions.setAIEnabled(config.ai.enabled);

    // The time limit and cache sizes are fixed when a worker starts.
    const previous = this.worker;
    this.worker = this.createWorker(config);
    void previous.shutdown();

    if (config.enabled) {
      this.analyzeOpenDocuments();
    } else {
      this.timers.forEach(timer => clearTimeout(timer));
      this.timers.clear();
      this.diagnostics.clearAll();
    }
  }

  // --- Commands ---------------------------------------------------------------

  private registerCommands(): vscode.Disposable[] {
    const { registerCommand } = vscode.commands;
    return [
      registerCommand('codeguard.analyzeFile', () => this.analyzeActiveFile()),
      registerCommand('codeguard.fixWithAI', (document: vscode.TextDocument, diagnostic: vscode.Diagnostic) =>
        fixWithAI(document, diagnostic, this.config.getConfig())),
      registerCommand('codeguard.explainIssue', (diagnostic: vscode.Diagnostic) =>
        CodeActionProvider.executeExplainAction(diagnostic, this.context)),
      registerCommand('codeguard.ignoreIssue', async (document: vscode.TextDocument, diagnostic: vscode.Diagnostic) => {
        await CodeActionProvider.executeIgnoreAction(document, diagnostic);
        this.analyzeInBackground(document);
      }),
      registerCommand('codeguard.clearDiagnostics', () => {
        this.diagnostics.clearAll();
        vscode.window.showInformationMessage('CodeGuard: All diagnostics cleared');
      }),
      registerCommand('codeguard.toggleEnabled', async () => {
        const enabled = !this.config.getConfig().enabled;
        await vscode.workspace.getConfiguration('codeguard')
          .update('enabled', enabled, vscode.ConfigurationTarget.Global);
        if (this.config.getConfig().enabled === enabled) {
          vscode.window.showInformationMessage(`CodeGuard: Analysis ${enabled ? 'enabled' : 'disabled'}`);
        } else {
          vscode.window.showWarningMessage(
            'CodeGuard: This workspace sets "enabled" itself, in its settings or .codeguardrc.json, which takes priority.'
          );
        }
      })
    ];
  }

  private async analyzeActiveFile(): Promise<void> {
    const document = vscode.window.activeTextEditor?.document;
    if (!document) {
      vscode.window.showInformationMessage('CodeGuard: No active editor found. Please open a file to analyze.');
      return;
    }
    if (!this.canAnalyze(document)) {
      vscode.window.showInformationMessage(
        `CodeGuard: Language "${document.languageId}" is not supported. Supported languages: JavaScript, TypeScript, Python, Java.`
      );
      return;
    }

    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'CodeGuard: Analyzing...' },
        () => this.analyze(document)
      );
    } catch (error) {
      log().error('Analysis failed:', error as Error);
      this.showFailure(error);
      return;
    }

    const found = this.diagnostics.getDiagnostics(document.uri);
    if (found.length === 0) {
      vscode.window.showInformationMessage('CodeGuard: No issues found.');
      return;
    }
    const count = (severity: vscode.DiagnosticSeverity, noun: string): string => {
      const total = found.filter(diagnostic => diagnostic.severity === severity).length;
      return `${total} ${noun}${total === 1 ? '' : 's'}`;
    };
    const action = await vscode.window.showInformationMessage(
      `CodeGuard: Found ${found.length} issue${found.length === 1 ? '' : 's'} ` +
      `(${count(vscode.DiagnosticSeverity.Error, 'error')}, ${count(vscode.DiagnosticSeverity.Warning, 'warning')})`,
      'View Problems'
    );
    if (action === 'View Problems') {
      vscode.commands.executeCommand('workbench.actions.view.problems');
    }
  }

  private showFailure(error: unknown): void {
    vscode.window.showErrorMessage(`CodeGuard: Analysis failed - ${messageOf(error)}`, 'View Output').then(action => {
      if (action === 'View Output') {
        log().show();
      }
    });
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
