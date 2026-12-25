import { describe, it, expect, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import fc from 'fast-check';
import { StatusBarProvider } from './StatusBarProvider';
import { DiagnosticManager } from '../diagnostics/DiagnosticManager';

const { testing } = vscode as unknown as typeof import('../__mocks__/vscode');

const issues = (severities: number[]): vscode.Diagnostic[] =>
  severities.map(severity => new vscode.Diagnostic(new vscode.Range(0, 0, 0, 1), 'x', severity));

describe('StatusBarProvider', () => {
  beforeEach(() => testing.reset());

  it('counts issues by severity across files', () => {
    fc.assert(fc.property(fc.array(fc.array(fc.constantFrom(0, 1, 2, 3))), files => {
      testing.reset();
      const manager = new DiagnosticManager();
      const provider = new StatusBarProvider(manager);
      files.forEach((severities, i) => manager.updateDiagnostics(vscode.Uri.file(`/${i}.ts`), issues(severities)));
      provider.update();

      const all = files.flat();
      const count = (...wanted: number[]): number => all.filter(severity => wanted.includes(severity)).length;
      const parts = [['error', count(0)], ['warning', count(1)], ['info', count(2, 3)]]
        .filter(([, total]) => total).map(([name, total]) => `$(${name}) ${total}`);
      expect(testing.statusBar.text).toBe(all.length === 0
        ? '$(check) CodeGuard: All Clear'
        : `$(shield) CodeGuard: ${parts.join('  ')}`);
      manager.dispose();
    }));
  });

  it('colours the item by the worst severity', () => {
    const manager = new DiagnosticManager();
    const provider = new StatusBarProvider(manager);
    const colour = (severities: number[]): string | undefined => {
      manager.updateDiagnostics(vscode.Uri.file('/a.ts'), issues(severities));
      provider.update();
      return testing.statusBar.backgroundColor?.id;
    };
    expect(colour([2, 1, 0])).toBe('statusBarItem.errorBackground');
    expect(colour([2, 1])).toBe('statusBarItem.warningBackground');
    expect(colour([2])).toBeUndefined();
    expect(testing.statusBar.command).toBe('workbench.actions.view.problems');
    manager.dispose();
  });
});
