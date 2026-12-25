/**
 * Stand-in for the `vscode` module, used by the unit tests.
 *
 * It keeps just enough state (listeners, commands, diagnostics, settings) to
 * run the whole extension. Tests drive it through `testing`.
 */

export { DiagnosticSeverity, Position, Range, Diagnostic } from '../types/diagnostics';
import { Diagnostic, Range } from '../types/diagnostics';

type Listener = (event: any) => unknown;
type Disposable = { dispose(): void };

class Emitter {
  private listeners = new Set<Listener>();
  readonly event = (listener: Listener): Disposable => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };
  fire(event?: any): void {
    this.listeners.forEach(listener => listener(event));
  }
}

const emitters = {
  change: new Emitter(),
  open: new Emitter(),
  close: new Emitter(),
  save: new Emitter(),
  config: new Emitter()
};

export const testing = {
  emitters,
  commands: new Map<string, (...args: any[]) => any>(),
  diagnostics: new Map<string, Diagnostic[]>(),
  settings: {} as Record<string, unknown>,
  messages: [] as string[],
  /** Button pressed on the next messages. */
  answer: undefined as string | undefined,
  edits: [] as Array<{ range: Range; text: string }>,
  statusBar: { text: '' } as any,
  reset(): void {
    testing.commands.clear();
    testing.diagnostics.clear();
    testing.settings = {};
    testing.messages = [];
    testing.answer = undefined;
    testing.edits = [];
    workspace.textDocuments = [];
    workspace.workspaceFolders = undefined;
    window.activeTextEditor = undefined;
  }
};

const show = (message: string): Promise<string | undefined> => {
  testing.messages.push(message);
  return Promise.resolve(testing.answer);
};

export class Uri {
  constructor(public fsPath: string, public scheme = 'file') {}
  static file(path: string): Uri {
    return new Uri(path);
  }
  static parse(value: string): Uri {
    return new Uri(value);
  }
  static joinPath(base: Uri, ...parts: string[]): Uri {
    return new Uri([base.fsPath, ...parts].join('/'));
  }
  toString(): string {
    return this.fsPath;
  }
}

export enum CodeActionKind {
  QuickFix = 'quickfix'
}

export enum CodeActionTriggerKind {
  Automatic = 1,
  Manual = 2
}

export enum StatusBarAlignment {
  Left = 1,
  Right = 2
}

export enum ProgressLocation {
  Window = 10,
  Notification = 15
}

export enum ConfigurationTarget {
  Global = 1,
  Workspace = 2,
  WorkspaceFolder = 3
}

export enum ViewColumn {
  Beside = -2
}

export class ThemeColor {
  constructor(public id: string) {}
}

export class RelativePattern {
  constructor(public base: unknown, public pattern: string) {}
}

export class WorkspaceEdit {
  replace(_uri: Uri, range: Range, text: string): void {
    testing.edits.push({ range, text });
  }
}

export class CodeAction {
  diagnostics?: Diagnostic[];
  command?: any;
  edit?: any;

  constructor(public title: string, public kind?: CodeActionKind) {}
}

export const languages = {
  createDiagnosticCollection: (name: string) => {
    const entries = testing.diagnostics;
    return {
      name,
      set: (uri: Uri, diagnostics: Diagnostic[]) => void entries.set(uri.toString(), diagnostics),
      get: (uri: Uri) => entries.get(uri.toString()),
      forEach: (callback: (uri: Uri, diagnostics: Diagnostic[]) => void) =>
        entries.forEach((diagnostics, uri) => callback(Uri.parse(uri), diagnostics)),
      delete: (uri: Uri) => void entries.delete(uri.toString()),
      clear: () => entries.clear(),
      dispose: () => entries.clear()
    };
  },
  registerCodeActionsProvider: () => ({ dispose: () => {} })
};

export const workspace = {
  getConfiguration: () => ({
    get: (key: string, fallback?: unknown) => testing.settings[key] ?? fallback,
    inspect: (key: string) => ({ globalValue: testing.settings[key] }),
    update: (key: string, value: unknown) => {
      testing.settings[key] = value;
      emitters.config.fire({ affectsConfiguration: () => true });
      return Promise.resolve();
    }
  }),
  onDidChangeConfiguration: emitters.config.event,
  onDidChangeTextDocument: emitters.change.event,
  onDidOpenTextDocument: emitters.open.event,
  onDidCloseTextDocument: emitters.close.event,
  onDidSaveTextDocument: emitters.save.event,
  createFileSystemWatcher: () => ({
    onDidChange: () => {},
    onDidCreate: () => {},
    onDidDelete: () => {},
    dispose: () => {}
  }),
  getWorkspaceFolder: (_uri: Uri): any => workspace.workspaceFolders?.[0],
  applyEdit: () => Promise.resolve(true),
  textDocuments: [] as any[],
  workspaceFolders: undefined as any[] | undefined
};

export const window = {
  createStatusBarItem: () => Object.assign(testing.statusBar, { show: () => {}, hide: () => {}, dispose: () => {} }),
  createOutputChannel: () => ({
    show: () => {},
    dispose: () => {},
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  }),
  createWebviewPanel: (): any => ({ webview: { html: '' } }),
  setStatusBarMessage: () => ({ dispose: () => {} }),
  showInformationMessage: show,
  showWarningMessage: show,
  showErrorMessage: show,
  withProgress: (_options: unknown, task: () => Promise<unknown>) => task(),
  activeTextEditor: undefined as any
};

export const commands = {
  registerCommand: (id: string, handler: (...args: any[]) => any) => {
    testing.commands.set(id, handler);
    return { dispose: () => testing.commands.delete(id) };
  },
  executeCommand: (id: string, ...args: any[]) => Promise.resolve(testing.commands.get(id)?.(...args))
};

export const env = { openExternal: () => Promise.resolve(true) };
