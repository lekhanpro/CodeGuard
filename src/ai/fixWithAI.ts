/**
 * The "Fix with AI" quick fix: ask the provider, show the suggestion, and
 * change the file only when the user accepts it.
 */

import * as vscode from 'vscode';
import { CodeGuardConfig } from '../types';
import { SecretScanner, REDACTED } from '../analyzers/SecretScanner';
import { PrivacyMonitor } from '../privacy/PrivacyMonitor';
import { createClient, generateFix } from './AIService';

const CONTEXT_LINES = 10;

export async function fixWithAI(
  document: vscode.TextDocument,
  diagnostic: vscode.Diagnostic,
  config: CodeGuardConfig
): Promise<void> {
  try {
    if (!config.ai.enabled) {
      throw new Error('Turn on the codeguard.ai.enabled setting first.');
    }
    if (!PrivacyMonitor.getInstance().isNetworkAllowed()) {
      throw new Error('AI fixes are off because codeguard.privacy.disableNetworkFeatures is on.');
    }
    const client = createClient(config.ai);

    const version = document.version;
    const lines = document.getText().split(/\r?\n/);
    // Secrets never leave the machine, not even the one being fixed.
    const safeLines = new SecretScanner().redact(lines.join('\n')).split('\n');
    const first = diagnostic.range.start.line;
    const last = Math.min(diagnostic.range.end.line, lines.length - 1);

    const fix = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'CodeGuard: Asking for a fix...' },
      () => generateFix(client, {
        issue: diagnostic.message,
        code: safeLines.slice(first, last + 1).join('\n'),
        contextBefore: safeLines.slice(Math.max(0, first - CONTEXT_LINES), first).join('\n'),
        contextAfter: safeLines.slice(last + 1, last + 1 + CONTEXT_LINES).join('\n'),
        languageId: document.languageId
      }, config.ai.maxTokens)
    );
    if (fix.fixedCode.includes(REDACTED)) {
      throw new Error('The suggested fix still contains a hidden secret, so it cannot be applied. Move the secret out of the code by hand.');
    }

    const answer = await vscode.window.showInformationMessage(
      'Apply this fix?',
      { modal: true, detail: `${fix.fixedCode}\n\n${fix.explanation}` },
      'Apply'
    );
    if (answer !== 'Apply') {
      return;
    }
    if (document.version !== version) {
      throw new Error('The file changed while the fix was being prepared. Try again.');
    }

    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      document.uri,
      new vscode.Range(new vscode.Position(first, 0), new vscode.Position(last, lines[last].length)),
      fix.fixedCode
    );
    await vscode.workspace.applyEdit(edit);
  } catch (error) {
    vscode.window.showErrorMessage(`CodeGuard: ${error instanceof Error ? error.message : String(error)}`);
  }
}
