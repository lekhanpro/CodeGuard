import * as vscode from 'vscode';

let channel: vscode.LogOutputChannel | undefined;

/** The "CodeGuard" channel in the Output panel. */
export function log(): vscode.LogOutputChannel {
  channel ??= vscode.window.createOutputChannel('CodeGuard', { log: true });
  return channel;
}

export function disposeLog(): void {
  channel?.dispose();
  channel = undefined;
}

export const ISSUES_URL = 'https://github.com/lekhanpro/CodeGuard/issues';
