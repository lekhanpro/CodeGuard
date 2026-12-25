/**
 * Runs the whole extension against the mocked VS Code API and the real,
 * compiled worker thread.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { activate, deactivate } from './extension';
import manifest from '../package.json';

// The parts of the mock that the real module does not have.
const { testing } = vscode as unknown as typeof import('./__mocks__/vscode');

let folder: string;
let subscriptions: vscode.Disposable[];
const context = (): vscode.ExtensionContext => ({
  subscriptions,
  globalStorageUri: vscode.Uri.file(path.join(folder, 'storage'))
}) as unknown as vscode.ExtensionContext;

function open(name: string, languageId: string, text: string, scheme = 'file'): any {
  const file = path.join(folder, name);
  const document = {
    uri: Object.assign(vscode.Uri.file(file), { scheme }),
    fileName: file,
    languageId,
    version: 1,
    isClosed: false,
    text,
    getText: () => document.text
  };
  vscode.workspace.textDocuments.push(document as never);
  testing.emitters.open.fire(document);
  return document;
}

function type(document: any, text: string): void {
  document.text = text;
  document.version++;
  testing.emitters.change.fire({ document, contentChanges: [{}] });
}

const codes = (document: any): unknown[] | undefined =>
  testing.diagnostics.get(document.uri.toString())?.map(diagnostic => diagnostic.code);

const run = (command: string, ...args: unknown[]): Promise<unknown> => testing.commands.get(command)!(...args);

describe('extension', () => {
  beforeEach(() => {
    testing.reset();
    subscriptions = [];
    testing.settings = { debounceMs: 20 };
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'codeguard-extension-'));
    (vscode.workspace as any).workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
  });

  afterEach(async () => {
    // As VS Code does when it unloads an extension.
    await deactivate();
    subscriptions.forEach(subscription => subscription.dispose());
    vi.unstubAllGlobals();
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it('registers every command in the manifest, and no others', async () => {
    await activate(context());
    expect([...testing.commands.keys()].sort())
      .toEqual(manifest.contributes.commands.map(({ command }) => command).sort());
  });

  it('activates for every language it analyses', async () => {
    await activate(context());
    for (const event of manifest.activationEvents) {
      const language = event.replace('onLanguage:', '');
      const document = open(`sample.${language}`, language, 'API_KEY = "k3Jx9QpL2vRt7WmZ4nBc8YhD"');
      await vi.waitFor(() => expect(codes(document)).toEqual(['generic-api-key']), 5000);
    }
  });

  it('analyses files that are already open, new files and edits', async () => {
    const first = open('a.js', 'javascript', 'eval(x);');
    await activate(context());
    await vi.waitFor(() => expect(codes(first)).toEqual(['unsafe-deserialization']), 5000);
    expect(testing.statusBar.text).toContain('$(warning) 1');

    const second = open('b.js', 'javascript', 'ok();');
    await vi.waitFor(() => expect(codes(second)).toEqual([]), 5000);

    // Edits to two files within one debounce period must both be analysed.
    type(first, 'ok();');
    type(second, 'eval(y);');
    await vi.waitFor(() => {
      expect(codes(first)).toEqual([]);
      expect(codes(second)).toEqual(['unsafe-deserialization']);
    }, 5000);
  });

  it('leaves other languages, diff views and closed files alone', async () => {
    await activate(context());
    const css = open('a.css', 'css', 'eval(x)');
    const diff = open('b.js', 'javascript', 'eval(x);', 'git');
    const closed = open('c.js', 'javascript', 'eval(x);');
    closed.isClosed = true;
    testing.emitters.close.fire(closed);
    const last = open('d.js', 'javascript', 'eval(x);');
    await vi.waitFor(() => expect(codes(last)).toHaveLength(1), 5000);
    expect([codes(css), codes(diff), codes(closed)]).toEqual([undefined, undefined, undefined]);
  });

  it('applies settings, .codeguardrc.json severities and changes to them', async () => {
    fs.writeFileSync(path.join(folder, '.codeguardrc.json'), JSON.stringify({
      analyzers: { security: { severity: { 'unsafe-deserialization': 'error', xss: 'hint' } }, nonsense: { enabled: 1 } }
    }));
    testing.settings['analyzers.secrets.enabled'] = false;
    const document = open('a.js', 'javascript', 'eval(x); a.innerHTML = b;\nconst apiKey = "k3Jx9QpL2vRt7WmZ4nBc8YhD";');
    await activate(context());
    await vi.waitFor(() => expect(codes(document)).toEqual(['xss-vulnerability', 'unsafe-deserialization']), 5000);
    expect(testing.diagnostics.get(document.uri.toString())!.map(d => d.severity)).toEqual([3, 0]);

    await vscode.workspace.getConfiguration().update('analyzers.secrets.enabled', true);
    await vi.waitFor(() => expect(codes(document)).toContain('generic-api-key'), 5000);
  });

  it('clears findings when switched off and restores them when switched on', async () => {
    const document = open('a.js', 'javascript', 'eval(x);');
    await activate(context());
    await vi.waitFor(() => expect(codes(document)).toHaveLength(1), 5000);
    await run('codeguard.toggleEnabled');
    expect(codes(document)).toBeUndefined();
    await run('codeguard.toggleEnabled');
    await vi.waitFor(() => expect(codes(document)).toHaveLength(1), 5000);
  });

  it('hides an issue after "Ignore this issue"', async () => {
    const document = open('a.js', 'javascript', 'eval(x);\neval(y);');
    await activate(context());
    await vi.waitFor(() => expect(codes(document)).toHaveLength(2), 5000);
    const [first] = testing.diagnostics.get(document.uri.toString())!;
    await run('codeguard.ignoreIssue', document, first);
    await vi.waitFor(() => expect(codes(document)).toHaveLength(1), 5000);
    expect(testing.diagnostics.get(document.uri.toString())![0].range.start.line).toBe(1);
  });

  it('reports the result of the analyse command', async () => {
    await activate(context());
    await run('codeguard.analyzeFile');
    expect(testing.messages.at(-1)).toContain('No active editor');
    const document = open('a.js', 'javascript', 'el.innerHTML = x;');
    (vscode.window as any).activeTextEditor = { document };
    await run('codeguard.analyzeFile');
    expect(testing.messages.at(-1)).toBe('CodeGuard: Found 1 issue (1 error, 0 warnings)');
  });

  describe('Fix with AI', () => {
    const line = 'const apiKey = "k3Jx9QpL2vRt7WmZ4nBc8YhD";';
    const reply = (fixedCode: string): ReturnType<typeof vi.fn> =>
      vi.fn(async () => Response.json({ response: `Sure:\n\`\`\`json\n${JSON.stringify({ fixedCode, explanation: 'why' })}\n\`\`\`` }));
    const prepare = async (fetchMock: ReturnType<typeof vi.fn>): Promise<[any, unknown]> => {
      vi.stubGlobal('fetch', fetchMock);
      Object.assign(testing.settings, { 'ai.enabled': true, 'ai.provider': 'ollama', 'ai.model': 'codellama' });
      const document = open('a.js', 'javascript', `const secret = "${'a1B2c3D4e5F6g7H8i9J0'}";\neval(x);\n${line}`);
      await activate(context());
      await vi.waitFor(() => expect(codes(document)).toHaveLength(3), 5000);
      return [document, testing.diagnostics.get(document.uri.toString())!.find(d => d.code === 'unsafe-deserialization')];
    };

    it('sends the line with secrets hidden and applies the accepted fix', async () => {
      const fetchMock = reply('JSON.parse(x);');
      const [document, diagnostic] = await prepare(fetchMock);
      testing.answer = 'Apply';
      await run('codeguard.fixWithAI', document, diagnostic);
      const [url, request] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe('http://localhost:11434/api/generate');
      expect(request.body).toContain('eval(x);');
      expect(request.body).toContain('[REDACTED]');
      expect(request.body).not.toMatch(/k3Jx9QpL|a1B2c3D4/);
      expect(testing.edits).toMatchObject([{ text: 'JSON.parse(x);', range: { start: { line: 1, character: 0 }, end: { line: 1, character: 8 } } }]);
    });

    it('changes nothing when declined, when the file has changed, or when network use is off', async () => {
      const fetchMock = reply('JSON.parse(x);');
      const [document, diagnostic] = await prepare(fetchMock);
      await run('codeguard.fixWithAI', document, diagnostic);
      testing.answer = 'Apply';
      fetchMock.mockImplementationOnce(async () => {
        document.version++;
        return Response.json({ response: '{"fixedCode":"x"}' });
      });
      await run('codeguard.fixWithAI', document, diagnostic);
      expect(testing.messages.at(-1)).toContain('file changed');
      await vscode.workspace.getConfiguration().update('privacy.disableNetworkFeatures', true);
      await run('codeguard.fixWithAI', document, diagnostic);
      expect(testing.messages.at(-1)).toContain('disableNetworkFeatures');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(testing.edits).toEqual([]);
    });
  });
});
