/**
 * Unit tests for CodeActionProvider
 * 
 * Tests specific examples and edge cases for code actions:
 * - "Fix with AI" action creation
 * - "Ignore" action and .codeguardignore file creation
 * - "Explain" action and webview display
 * 
 * Requirements: 17.1, 17.2, 17.3, 17.4, 17.5
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { CodeActionProvider } from './CodeActionProvider';

describe('CodeActionProvider - Unit Tests', () => {
  let provider: CodeActionProvider;
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeguard-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('"Fix with AI" action creation (Requirement 17.1)', () => {
    it('should create "Fix with AI" action when AI is enabled', () => {
      provider = new CodeActionProvider(true);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'SQL injection vulnerability detected',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'sql-injection';

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      expect(actions).toBeDefined();
      expect(Array.isArray(actions)).toBe(true);

      const fixAction = (actions as vscode.CodeAction[]).find(a =>
        a.title.includes('Fix with AI')
      );

      expect(fixAction).toBeDefined();
      expect(fixAction?.title).toBe('✨ Fix with AI (Intelligent)');
      expect(fixAction?.kind).toBe(vscode.CodeActionKind.QuickFix);
      expect(fixAction?.isPreferred).toBe(true);
      expect(fixAction?.command?.command).toBe('codeguard.fixWithAI');
      expect(fixAction?.diagnostics).toContain(diagnostic);
    });

    it('should NOT create "Fix with AI" action when AI is disabled', () => {
      provider = new CodeActionProvider(false);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'XSS vulnerability detected',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'xss';

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      expect(actions).toBeDefined();
      expect(Array.isArray(actions)).toBe(true);

      const fixAction = (actions as vscode.CodeAction[]).find(a =>
        a.title.includes('Fix with AI')
      );

      expect(fixAction).toBeUndefined();
    });

    it('should pass correct arguments to Fix with AI command', () => {
      provider = new CodeActionProvider(true);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(5, 10, 5, 20),
        'Command injection detected',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'command-injection';

      const mockDocument = {
        uri: vscode.Uri.file('/test/app.js'),
        languageId: 'javascript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      const fixAction = (actions as vscode.CodeAction[]).find(a =>
        a.title.includes('Fix with AI')
      );

      expect(fixAction?.command?.arguments).toEqual([mockDocument, diagnostic]);
    });
  });

  describe('"Ignore this issue" action creation (Requirement 17.2)', () => {
    it('should create "Ignore this issue" action', () => {
      provider = new CodeActionProvider(true);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Secret detected',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'secret-detected';

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      const ignoreAction = (actions as vscode.CodeAction[]).find(a =>
        a.title.includes('Ignore this issue')
      );

      expect(ignoreAction).toBeDefined();
      expect(ignoreAction?.title).toBe('🚫 Ignore this issue (Add to .codeguardignore)');
      expect(ignoreAction?.kind).toBe(vscode.CodeActionKind.QuickFix);
      expect(ignoreAction?.command?.command).toBe('codeguard.ignoreIssue');
      expect(ignoreAction?.diagnostics).toContain(diagnostic);
    });

    it('should create ignore action even when AI is disabled', () => {
      provider = new CodeActionProvider(false);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Performance issue',
        vscode.DiagnosticSeverity.Warning
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'performance-issue';

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      const ignoreAction = (actions as vscode.CodeAction[]).find(a =>
        a.title.includes('Ignore this issue')
      );

      expect(ignoreAction).toBeDefined();
    });
  });

  describe('"Explain this issue" action creation (Requirement 17.3)', () => {
    it('should create "Explain this issue" action', () => {
      provider = new CodeActionProvider(true);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Code smell detected',
        vscode.DiagnosticSeverity.Information
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'code-smell';

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      const explainAction = (actions as vscode.CodeAction[]).find(a =>
        a.title.includes('Explain this issue')
      );

      expect(explainAction).toBeDefined();
      expect(explainAction?.title).toBe('📖 Explain this issue (View documentation)');
      expect(explainAction?.kind).toBe(vscode.CodeActionKind.QuickFix);
      expect(explainAction?.command?.command).toBe('codeguard.explainIssue');
      expect(explainAction?.diagnostics).toContain(diagnostic);
    });

    it('should create explain action even when AI is disabled', () => {
      provider = new CodeActionProvider(false);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Path traversal vulnerability',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'path-traversal';

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      const explainAction = (actions as vscode.CodeAction[]).find(a =>
        a.title.includes('Explain this issue')
      );

      expect(explainAction).toBeDefined();
    });
  });

  describe('.codeguardignore file creation (Requirement 17.4)', () => {
    it('should create .codeguardignore file when it does not exist', async () => {
      const testFilePath = path.join(tempDir, 'test.ts');
      fs.writeFileSync(testFilePath, 'const x = 1;');

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'SQL injection',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'sql-injection';

      const mockDocument = {
        uri: vscode.Uri.file(testFilePath),
        languageId: 'typescript',
        version: 1
      } as any;

      // Mock workspace folder
      const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
      (vscode.workspace as any).getWorkspaceFolder = () => ({
        uri: vscode.Uri.file(tempDir),
        name: 'test-workspace',
        index: 0
      });

      try {
        await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

        const ignoreFilePath = path.join(tempDir, '.codeguardignore');
        expect(fs.existsSync(ignoreFilePath)).toBe(true);

        const content = JSON.parse(fs.readFileSync(ignoreFilePath, 'utf-8'));
        expect(content.version).toBe('1.0');
        expect(content.rules).toHaveLength(1);
        expect(content.rules[0].ruleId).toBe('sql-injection');
        expect(content.rules[0].filePattern).toBe('test.ts');
        expect(content.rules[0].lineNumber).toBe(1);
      } finally {
        (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
      }
    });

    it('should append to existing .codeguardignore file', async () => {
      // Create existing ignore file
      const ignoreFilePath = path.join(tempDir, '.codeguardignore');
      const existingContent = {
        version: '1.0',
        rules: [
          {
            ruleId: 'xss',
            filePattern: 'old.ts',
            lineNumber: 5,
            createdAt: Date.now() - 1000
          }
        ]
      };
      fs.writeFileSync(ignoreFilePath, JSON.stringify(existingContent, null, 2));

      const testFilePath = path.join(tempDir, 'new.ts');
      fs.writeFileSync(testFilePath, 'const x = 1;');

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(2, 0, 2, 10),
        'Command injection',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'command-injection';

      const mockDocument = {
        uri: vscode.Uri.file(testFilePath),
        languageId: 'typescript',
        version: 1
      } as any;

      // Mock workspace folder
      const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
      (vscode.workspace as any).getWorkspaceFolder = () => ({
        uri: vscode.Uri.file(tempDir),
        name: 'test-workspace',
        index: 0
      });

      try {
        await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

        const content = JSON.parse(fs.readFileSync(ignoreFilePath, 'utf-8'));
        expect(content.rules).toHaveLength(2);
        expect(content.rules[0].ruleId).toBe('xss');
        expect(content.rules[1].ruleId).toBe('command-injection');
      } finally {
        (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
      }
    });

    it('should not create duplicate rules', async () => {
      const testFilePath = path.join(tempDir, 'test.ts');
      fs.writeFileSync(testFilePath, 'const x = 1;');

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Secret detected',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'secret-detected';

      const mockDocument = {
        uri: vscode.Uri.file(testFilePath),
        languageId: 'typescript',
        version: 1
      } as any;

      // Mock workspace folder
      const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
      (vscode.workspace as any).getWorkspaceFolder = () => ({
        uri: vscode.Uri.file(tempDir),
        name: 'test-workspace',
        index: 0
      });

      try {
        // Execute twice
        await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);
        await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

        const ignoreFilePath = path.join(tempDir, '.codeguardignore');
        const content = JSON.parse(fs.readFileSync(ignoreFilePath, 'utf-8'));
        
        // Should only have one rule
        expect(content.rules).toHaveLength(1);
      } finally {
        (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
      }
    });

    it('should handle files in subdirectories', async () => {
      const subdir = path.join(tempDir, 'src', 'components');
      fs.mkdirSync(subdir, { recursive: true });

      const testFilePath = path.join(subdir, 'Button.tsx');
      fs.writeFileSync(testFilePath, 'const x = 1;');

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'XSS vulnerability',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'xss';

      const mockDocument = {
        uri: vscode.Uri.file(testFilePath),
        languageId: 'typescript',
        version: 1
      } as any;

      // Mock workspace folder
      const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
      (vscode.workspace as any).getWorkspaceFolder = () => ({
        uri: vscode.Uri.file(tempDir),
        name: 'test-workspace',
        index: 0
      });

      try {
        await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

        const ignoreFilePath = path.join(tempDir, '.codeguardignore');
        const content = JSON.parse(fs.readFileSync(ignoreFilePath, 'utf-8'));
        
        expect(content.rules[0].filePattern).toBe(path.join('src', 'components', 'Button.tsx'));
      } finally {
        (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
      }
    });
  });

  describe('Webview display for explanations (Requirement 17.5)', () => {
    it('should generate explanation for SQL injection', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'SQL injection vulnerability',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'sql-injection';

      // Access private method via type assertion for testing
      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);

      expect(explanation.title).toBe('SQL Injection Vulnerability');
      expect(explanation.description).toContain('SQL injection');
      expect(explanation.impact).toContain('High');
      expect(explanation.howToFix).toContain('parameterized');
      expect(explanation.examples.bad).toContain('SELECT');
      expect(explanation.examples.good).toContain('prepare');
      expect(explanation.references.length).toBeGreaterThan(0);
    });

    it('should generate explanation for XSS', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'XSS vulnerability',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'xss-vulnerability';

      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);

      expect(explanation.title).toBe('Cross-Site Scripting (XSS) Vulnerability');
      expect(explanation.description).toContain('XSS');
      expect(explanation.examples.bad).toContain('innerHTML');
      expect(explanation.examples.good).toContain('textContent');
    });

    it('should generate explanation for command injection', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Command injection',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'command-injection';

      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);

      expect(explanation.title).toBe('Command Injection Vulnerability');
      expect(explanation.impact).toContain('Critical');
      expect(explanation.examples.bad).toContain('exec');
    });

    it('should generate explanation for path traversal', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Path traversal',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'path-traversal';

      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);

      expect(explanation.title).toBe('Path Traversal Vulnerability');
      expect(explanation.howToFix).toContain('basename');
    });

    it('should generate explanation for unsafe deserialization', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Unsafe deserialization',
        vscode.DiagnosticSeverity.Warning
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'unsafe-deserialization';

      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);

      expect(explanation.title).toBe('Unsafe Deserialization');
      expect(explanation.examples.bad).toContain('eval');
      expect(explanation.examples.good).toContain('JSON.parse');
    });

    it('should generate default explanation for unknown codes', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Unknown issue',
        vscode.DiagnosticSeverity.Information
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'unknown-code';

      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);

      expect(explanation.title).toBe('Unknown issue');
      expect(explanation.description).toContain('unknown-code');
    });

    it('should generate valid HTML for webview', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'SQL injection',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'sql-injection';

      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);
      const html = (CodeActionProvider as any).getWebviewContent(diagnostic, explanation);

      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('<html');
      expect(html).toContain('SQL Injection Vulnerability');
      expect(html).toContain('Description');
      expect(html).toContain('Impact');
      expect(html).toContain('How to Fix');
      expect(html).toContain('Examples');
      expect(html).toContain('Vulnerable Code');
      expect(html).toContain('Secure Code');
      expect(html).toContain('References');
    });

    it('should escape HTML in code examples', () => {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        '<img src=x onerror=alert(1)>',
        vscode.DiagnosticSeverity.Error
      );
      diagnostic.source = 'codeguard';
      diagnostic.code = 'unknown-code';

      const explanation = (CodeActionProvider as any).generateExplanation(diagnostic);
      const html = (CodeActionProvider as any).getWebviewContent(diagnostic, explanation);

      expect(html).toContain('&lt;img src=x');
      expect(html).not.toContain('<img');
      expect(html).toContain("default-src 'none'");
    });
  });

  describe('Edge cases', () => {
    it('should handle diagnostics without code', () => {
      provider = new CodeActionProvider(true);

      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Generic issue',
        vscode.DiagnosticSeverity.Warning
      );
      diagnostic.source = 'codeguard';
      // No code set

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [diagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        diagnostic.range,
        context,
        {} as vscode.CancellationToken
      );

      expect(actions).toBeDefined();
      expect(Array.isArray(actions)).toBe(true);
      expect((actions as vscode.CodeAction[]).length).toBe(3);
    });

    it('should handle empty diagnostic list', () => {
      provider = new CodeActionProvider(true);

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        new vscode.Range(0, 0, 0, 10),
        context,
        {} as vscode.CancellationToken
      );

      expect(actions).toBeDefined();
      expect(Array.isArray(actions)).toBe(true);
      expect((actions as vscode.CodeAction[]).length).toBe(0);
    });

    it('should only process CodeGuard diagnostics', () => {
      provider = new CodeActionProvider(true);

      const codeguardDiagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'CodeGuard issue',
        vscode.DiagnosticSeverity.Error
      );
      codeguardDiagnostic.source = 'codeguard';

      const eslintDiagnostic = new vscode.Diagnostic(
        new vscode.Range(1, 0, 1, 10),
        'ESLint issue',
        vscode.DiagnosticSeverity.Warning
      );
      eslintDiagnostic.source = 'eslint';

      const mockDocument = {
        uri: vscode.Uri.file('/test/file.ts'),
        languageId: 'typescript',
        version: 1
      } as any;

      const context: vscode.CodeActionContext = {
        diagnostics: [codeguardDiagnostic, eslintDiagnostic],
        only: undefined,
        triggerKind: vscode.CodeActionTriggerKind.Automatic
      };

      const actions = provider.provideCodeActions(
        mockDocument,
        new vscode.Range(0, 0, 1, 10),
        context,
        {} as vscode.CancellationToken
      );

      // Should only have 3 actions (for the CodeGuard diagnostic)
      expect((actions as vscode.CodeAction[]).length).toBe(3);
    });
  });
});
