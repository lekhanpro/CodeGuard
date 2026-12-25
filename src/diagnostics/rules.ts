/**
 * Applies the user's severity settings and .codeguardignore rules to findings.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { CodeGuardConfig, IgnoreRule } from '../types';

export const IGNORE_FILE = '.codeguardignore';

const SEVERITIES: Record<string, vscode.DiagnosticSeverity> = { error: 0, warning: 1, info: 2, information: 2, hint: 3 };

/** Shorter names accepted in settings, which the documentation has always used. */
const ALIASES: Record<string, string> = { xss: 'xss-vulnerability' };

export function severityOverrides(config: CodeGuardConfig): Map<string, vscode.DiagnosticSeverity> {
  const overrides = new Map<string, vscode.DiagnosticSeverity>();
  for (const analyzer of Object.values(config.analyzers)) {
    for (const [rule, value] of Object.entries(analyzer.severity)) {
      const severity = typeof value === 'string' ? SEVERITIES[(value as string).toLowerCase()] : value;
      if (severity !== undefined && severity >= 0 && severity <= 3) {
        overrides.set(ALIASES[rule] ?? rule, severity);
      }
    }
  }
  return overrides;
}

/** Read a folder's ignore rules. A missing file means no rules; a broken one throws. */
export function loadIgnoreRules(folder: string): IgnoreRule[] {
  let content: string;
  try {
    content = fs.readFileSync(path.join(folder, IGNORE_FILE), 'utf-8');
  } catch {
    return [];
  }
  const rules: unknown = JSON.parse(content)?.rules;
  return Array.isArray(rules) ? rules.filter(rule => typeof rule?.ruleId === 'string') : [];
}

/** Workspace-relative path with forward slashes, so that ignore files work on every system. */
export function relativePath(folder: string, file: string): string {
  return path.relative(folder, file).split(path.sep).join('/');
}

/** `*` and `?` stay within one folder; `**` spans folders. */
export function matchesPattern(file: string, pattern: string): boolean {
  const source = pattern
    .replace(/\\/g, '/')
    .replace(/\*\*\/|\*\*|\*|\?|[.+^${}()|[\]]/g, token => {
      switch (token) {
        case '**/': return '(?:.*/)?';
        case '**': return '.*';
        case '*': return '[^/]*';
        case '?': return '[^/]';
        default: return `\\${token}`;
      }
    });
  return new RegExp(`^${source}$`).test(file);
}

export function isIgnored(diagnostic: vscode.Diagnostic, file: string, rules: IgnoreRule[]): boolean {
  return rules.some(rule =>
    (ALIASES[rule.ruleId] ?? rule.ruleId) === diagnostic.code &&
    (rule.filePattern === undefined || matchesPattern(file, rule.filePattern)) &&
    (rule.lineNumber === undefined || rule.lineNumber === diagnostic.range.start.line + 1));
}
