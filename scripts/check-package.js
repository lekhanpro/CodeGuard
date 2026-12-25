/**
 * Loads an unpacked .vsix the way VS Code does and checks that it finds an issue.
 *
 *   node scripts/check-package.js <folder containing package.json and dist/>
 *
 * `vscode` is replaced by a small stub in this thread only. The worker thread
 * gets no stub, because VS Code does not provide the module there either. Run
 * it on a folder outside the repository, so that a dependency missing from the
 * package is not picked up from the repository's own node_modules.
 */

const assert = require('assert');
const Module = require('module');
const path = require('path');

const root = path.resolve(process.argv[2]);
const found = new Map();
const nothing = () => ({ dispose() {} });

class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
class Diagnostic { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } }

const document = {
  uri: { scheme: 'file', fsPath: '/a.js', toString: () => 'file:///a.js' },
  fileName: '/a.js',
  languageId: 'javascript',
  version: 1,
  isClosed: false,
  getText: () => 'db.query("SELECT * FROM users WHERE id = " + userId);'
};

const vscode = {
  Position, Range, Diagnostic,
  ThemeColor: class {},
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  ConfigurationTarget: { Global: 1, Workspace: 2 },
  StatusBarAlignment: { Right: 2 },
  CodeActionKind: { QuickFix: 'quickfix' },
  commands: { registerCommand: nothing },
  languages: {
    registerCodeActionsProvider: nothing,
    createDiagnosticCollection: () => ({
      set: (uri, diagnostics) => found.set(uri.toString(), diagnostics),
      get: uri => found.get(uri.toString()),
      forEach: callback => found.forEach((diagnostics, uri) => callback(uri, diagnostics)),
      dispose() {}
    })
  },
  window: {
    createStatusBarItem: () => ({ show() {}, dispose() {} }),
    createOutputChannel: () => ({ debug() {}, warn: console.warn, error: console.error, dispose() {} }),
    showErrorMessage: async message => { throw new Error(message); }
  },
  workspace: {
    textDocuments: [document],
    getConfiguration: () => ({ inspect: () => undefined }),
    getWorkspaceFolder: () => undefined,
    onDidChangeConfiguration: nothing,
    onDidChangeTextDocument: nothing,
    onDidOpenTextDocument: nothing,
    onDidCloseTextDocument: nothing,
    onDidSaveTextDocument: nothing
  }
};

const load = Module._load;
Module._load = (request, ...rest) => (request === 'vscode' ? vscode : load(request, ...rest));

(async () => {
  const manifest = require(path.join(root, 'package.json'));
  require('fs').accessSync(path.join(root, manifest.icon));
  const extension = require(path.join(root, manifest.main));
  await extension.activate({ subscriptions: [] });
  for (let waited = 0; !found.size && waited < 10000; waited += 50) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.deepStrictEqual([...found.values()].flat().map(diagnostic => diagnostic.code), ['sql-injection']);
  await extension.deactivate();
  console.log(`${manifest.publisher}.${manifest.name} ${manifest.version}: activates and reports issues`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
