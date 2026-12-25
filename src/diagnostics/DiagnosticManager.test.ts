import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as vscode from 'vscode';
import { DiagnosticManager } from './DiagnosticManager';

const { testing } = vscode as unknown as typeof import('../__mocks__/vscode');

const a = vscode.Uri.file('/a.ts');
const b = vscode.Uri.file('/b.ts');
const issue = (message: string): vscode.Diagnostic =>
  new vscode.Diagnostic(new vscode.Range(0, 0, 0, 1), message, vscode.DiagnosticSeverity.Error);

describe('DiagnosticManager', () => {
  let manager: DiagnosticManager;
  const onChange = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    testing.reset();
    onChange.mockClear();
    manager = new DiagnosticManager(onChange);
  });
  afterEach(() => vi.useRealTimers());

  const shown = (uri: vscode.Uri): string[] | undefined => testing.diagnostics.get(uri.toString())?.map(d => d.message);

  it('shows the latest of several quick updates, within 50ms', () => {
    manager.updateDiagnostics(a, [issue('old')]);
    manager.updateDiagnostics(a, [issue('new')]);
    expect(shown(a)).toBeUndefined();
    vi.advanceTimersByTime(50);
    expect(shown(a)).toEqual(['new']);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps the previous diagnostics until new ones arrive', () => {
    manager.updateDiagnostics(a, [issue('one')]);
    vi.advanceTimersByTime(5000);
    expect(shown(a)).toEqual(['one']);
    manager.updateDiagnostics(a, []);
    vi.advanceTimersByTime(50);
    expect(shown(a)).toEqual([]);
  });

  it('includes pending updates when read', () => {
    manager.updateDiagnostics(a, [issue('one')]);
    manager.flush();
    manager.updateDiagnostics(a, [issue('two')]);
    manager.updateDiagnostics(b, [issue('three')]);
    expect(manager.getDiagnostics(a).map(d => d.message)).toEqual(['two']);
    expect(manager.getAllDiagnostics().map(([uri, list]) => [uri.toString(), list[0].message]))
      .toEqual([['/a.ts', 'two'], ['/b.ts', 'three']]);
  });

  it('drops pending updates when cleared', () => {
    manager.updateDiagnostics(a, [issue('one')]);
    manager.updateDiagnostics(b, [issue('two')]);
    manager.clearDiagnostics(a);
    vi.advanceTimersByTime(50);
    expect([shown(a), shown(b)]).toEqual([undefined, ['two']]);
    manager.updateDiagnostics(a, [issue('one')]);
    manager.clearAll();
    vi.advanceTimersByTime(50);
    expect([shown(a), shown(b)]).toEqual([undefined, undefined]);
  });

  it('does nothing after being disposed', () => {
    manager.updateDiagnostics(a, [issue('one')]);
    manager.dispose();
    vi.advanceTimersByTime(50);
    expect(shown(a)).toBeUndefined();
  });
});
