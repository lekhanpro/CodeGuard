/**
 * CodeActionProvider - Provides quick fixes and actions for diagnostics
 * 
 * This module handles:
 * - "Fix with AI" action for all diagnostics (when AI enabled)
 * - "Ignore this issue" action for all diagnostics
 * - "Explain this issue" action for all diagnostics
 * - Writing to .codeguardignore file for ignore actions
 * - Showing documentation webview for explain actions
 * 
 * Requirements: 6.1, 11.3, 17.1, 17.2, 17.3, 17.4, 17.5
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { IgnoreFile, IgnoreRule } from '../types';

/**
 * Provides code actions for CodeGuard diagnostics
 * 
 * The CodeActionProvider offers quick fixes and actions that users can
 * take to address or manage diagnostics in their code.
 */
export class CodeActionProvider implements vscode.CodeActionProvider {
  private aiEnabled: boolean;

  /**
   * Creates a new CodeActionProvider
   * 
   * @param aiEnabled - Whether AI features are enabled
   */
  constructor(aiEnabled: boolean = false) {
    this.aiEnabled = aiEnabled;
  }

  /**
   * Update AI enabled status
   * 
   * @param enabled - Whether AI features are enabled
   */
  setAIEnabled(enabled: boolean): void {
    this.aiEnabled = enabled;
  }

  /**
   * Provide code actions for diagnostics
   * 
   * This method is called by VSCode when the user requests code actions
   * (e.g., via the lightbulb menu or Ctrl+.)
   * 
   * Requirements:
   * - 11.3: Offer Code_Actions (Fix, Ignore, Explain)
   * - 17.1: Provide "Fix with AI" Code_Action
   * - 17.2: Provide "Ignore this issue" Code_Action
   * - 17.3: Provide "Explain this issue" Code_Action
   * 
   * @param document - The document in which the command was invoked
   * @param range - The range for which the command was invoked
   * @param context - Context carrying additional information
   * @param token - A cancellation token
   * @returns Array of code actions
   */
  provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    _token: vscode.CancellationToken
  ): vscode.ProviderResult<(vscode.CodeAction | vscode.Command)[]> {
    const actions: vscode.CodeAction[] = [];

    // Process each diagnostic in the context
    for (const diagnostic of context.diagnostics) {
      // Only handle CodeGuard diagnostics
      if (diagnostic.source !== 'codeguard') {
        continue;
      }

      // Add "Fix with AI" action if AI is enabled
      if (this.aiEnabled) {
        const fixAction = this.createFixWithAIAction(document, diagnostic);
        actions.push(fixAction);
      }

      // Add "Ignore this issue" action
      const ignoreAction = this.createIgnoreAction(document, diagnostic);
      actions.push(ignoreAction);

      // Add "Explain this issue" action
      const explainAction = this.createExplainAction(diagnostic);
      actions.push(explainAction);
    }

    return actions;
  }

  /**
   * Create "Fix with AI" code action
   * 
   * Requirement: 17.1 - Provide "Fix with AI" Code_Action
   * 
   * @param document - The document containing the diagnostic
   * @param diagnostic - The diagnostic to fix
   * @returns Code action for AI fix
   */
  private createFixWithAIAction(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic
  ): vscode.CodeAction {
    const action = new vscode.CodeAction(
      '✨ Fix with AI (Intelligent)',
      vscode.CodeActionKind.QuickFix
    );
    
    action.diagnostics = [diagnostic];
    action.isPreferred = true; // Make this the default action
    
    // Set command to execute
    action.command = {
      command: 'codeguard.fixWithAI',
      title: 'Fix with AI',
      arguments: [document, diagnostic],
      tooltip: 'Generate an intelligent fix using AI analysis'
    };

    return action;
  }

  /**
   * Create "Ignore this issue" code action
   * 
   * Requirements:
   * - 17.2: Provide "Ignore this issue" Code_Action
   * - 17.4: Add issue to .codeguardignore
   * 
   * @param document - The document containing the diagnostic
   * @param diagnostic - The diagnostic to ignore
   * @returns Code action for ignoring the issue
   */
  private createIgnoreAction(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic
  ): vscode.CodeAction {
    const action = new vscode.CodeAction(
      '🚫 Ignore this issue (Add to .codeguardignore)',
      vscode.CodeActionKind.QuickFix
    );
    
    action.diagnostics = [diagnostic];
    
    // Set command to execute
    action.command = {
      command: 'codeguard.ignoreIssue',
      title: 'Ignore this issue',
      arguments: [document, diagnostic],
      tooltip: 'Add this issue to .codeguardignore file'
    };

    return action;
  }

  /**
   * Create "Explain this issue" code action
   * 
   * Requirements:
   * - 17.3: Provide "Explain this issue" Code_Action
   * - 17.5: Show detailed documentation in webview
   * 
   * @param diagnostic - The diagnostic to explain
   * @returns Code action for explaining the issue
   */
  private createExplainAction(
    diagnostic: vscode.Diagnostic
  ): vscode.CodeAction {
    const action = new vscode.CodeAction(
      '📖 Explain this issue (View documentation)',
      vscode.CodeActionKind.QuickFix
    );
    
    action.diagnostics = [diagnostic];
    
    // Set command to execute
    action.command = {
      command: 'codeguard.explainIssue',
      title: 'Explain this issue',
      arguments: [diagnostic],
      tooltip: 'View detailed explanation and examples'
    };

    return action;
  }

  /**
   * Execute ignore action - add rule to .codeguardignore file
   * 
   * Requirement: 17.4 - Add issue to .codeguardignore
   * 
   * @param document - The document containing the diagnostic
   * @param diagnostic - The diagnostic to ignore
   */
  static async executeIgnoreAction(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic
  ): Promise<void> {
    try {
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
      if (!workspaceFolder) {
        vscode.window.showErrorMessage(
          'CodeGuard: Cannot add ignore rule - No workspace folder found. Please open a folder or workspace first.',
          'Open Folder'
        ).then(action => {
          if (action === 'Open Folder') {
            vscode.commands.executeCommand('vscode.openFolder');
          }
        });
        return;
      }

      const ignoreFilePath = path.join(
        workspaceFolder.uri.fsPath,
        '.codeguardignore'
      );

      // Load existing ignore file or create new one
      let ignoreFile: IgnoreFile;
      if (fs.existsSync(ignoreFilePath)) {
        const content = fs.readFileSync(ignoreFilePath, 'utf-8');
        try {
          ignoreFile = JSON.parse(content);
        } catch (parseError) {
          vscode.window.showErrorMessage(
            'CodeGuard: Failed to parse .codeguardignore file. The file may be corrupted.',
            'View File',
            'Create New'
          ).then(action => {
            if (action === 'View File') {
              vscode.workspace.openTextDocument(ignoreFilePath).then(doc => {
                vscode.window.showTextDocument(doc);
              });
            } else if (action === 'Create New') {
              // Backup old file and create new one
              fs.renameSync(ignoreFilePath, `${ignoreFilePath}.backup`);
              ignoreFile = { version: '1.0', rules: [] };
              fs.writeFileSync(ignoreFilePath, JSON.stringify(ignoreFile, null, 2), 'utf-8');
            }
          });
          return;
        }
      } else {
        ignoreFile = {
          version: '1.0',
          rules: []
        };
      }

      // Create new ignore rule
      const relativePath = path.relative(
        workspaceFolder.uri.fsPath,
        document.uri.fsPath
      );

      const newRule: IgnoreRule = {
        ruleId: String(diagnostic.code || 'unknown'),
        filePattern: relativePath,
        lineNumber: diagnostic.range.start.line + 1, // Convert to 1-based
        createdAt: Date.now()
      };

      // Check if rule already exists
      const existingRule = ignoreFile.rules.find(
        rule =>
          rule.ruleId === newRule.ruleId &&
          rule.filePattern === newRule.filePattern &&
          rule.lineNumber === newRule.lineNumber
      );

      if (existingRule) {
        vscode.window.showInformationMessage(
          `CodeGuard: This issue is already ignored (rule: ${newRule.ruleId} at line ${newRule.lineNumber})`,
          'View .codeguardignore'
        ).then(action => {
          if (action === 'View .codeguardignore') {
            vscode.workspace.openTextDocument(ignoreFilePath).then(doc => {
              vscode.window.showTextDocument(doc);
            });
          }
        });
        return;
      }

      // Add rule and save
      ignoreFile.rules.push(newRule);
      fs.writeFileSync(
        ignoreFilePath,
        JSON.stringify(ignoreFile, null, 2),
        'utf-8'
      );

      vscode.window.showInformationMessage(
        `✓ CodeGuard: Ignore rule added successfully (${newRule.ruleId} at line ${newRule.lineNumber})`,
        'View File',
        'Dismiss'
      ).then(action => {
        if (action === 'View File') {
          vscode.workspace.openTextDocument(ignoreFilePath).then(doc => {
            vscode.window.showTextDocument(doc, { preview: false });
          });
        }
      });
    } catch (error) {
      console.error('Error adding ignore rule:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      vscode.window.showErrorMessage(
        `CodeGuard: Failed to add ignore rule - ${errorMessage}`,
        'View Output',
        'Report Issue'
      ).then(action => {
        if (action === 'View Output') {
          vscode.commands.executeCommand('workbench.action.output.toggleOutput');
        } else if (action === 'Report Issue') {
          vscode.env.openExternal(vscode.Uri.parse('https://github.com/codeguard/issues'));
        }
      });
    }
  }

  /**
   * Execute explain action - show documentation webview
   * 
   * Requirement: 17.5 - Show detailed documentation in webview
   * 
   * @param diagnostic - The diagnostic to explain
   * @param context - Extension context for webview resources
   */
  static async executeExplainAction(
    diagnostic: vscode.Diagnostic,
    _context: vscode.ExtensionContext
  ): Promise<void> {
    try {
      // Create and show webview panel
      const panel = vscode.window.createWebviewPanel(
        'codeguardExplanation',
        `CodeGuard: ${diagnostic.code || 'Issue'} Explanation`,
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          localResourceRoots: [],
          retainContextWhenHidden: true
        }
      );

      // Generate explanation content
      const explanation = CodeActionProvider.generateExplanation(diagnostic);

      // Set webview HTML content
      panel.webview.html = CodeActionProvider.getWebviewContent(
        diagnostic,
        explanation
      );
      
      // Show success message
      vscode.window.setStatusBarMessage('$(book) CodeGuard: Explanation opened', 3000);
    } catch (error) {
      console.error('Error showing explanation:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      vscode.window.showErrorMessage(
        `CodeGuard: Failed to show explanation - ${errorMessage}`,
        'View Output',
        'Try Again'
      ).then(action => {
        if (action === 'View Output') {
          vscode.commands.executeCommand('workbench.action.output.toggleOutput');
        } else if (action === 'Try Again') {
          CodeActionProvider.executeExplainAction(diagnostic, _context);
        }
      });
    }
  }

  /**
   * Generate detailed explanation for a diagnostic
   * 
   * @param diagnostic - The diagnostic to explain
   * @returns Detailed explanation object
   */
  private static generateExplanation(diagnostic: vscode.Diagnostic): {
    title: string;
    description: string;
    impact: string;
    howToFix: string;
    examples: { bad: string; good: string };
    references: string[];
  } {
    const code = String(diagnostic.code || 'unknown');

    // Generate explanation based on diagnostic code
    // This is a simplified version - in production, this would be more comprehensive
    const explanations: Record<string, any> = {
      'sql-injection': {
        title: 'SQL Injection Vulnerability',
        description:
          'SQL injection occurs when user input is directly concatenated into SQL queries without proper sanitization or parameterization. This allows attackers to manipulate the query and potentially access, modify, or delete data.',
        impact:
          'High - Attackers can read sensitive data, modify or delete data, bypass authentication, or execute administrative operations on the database.',
        howToFix:
          'Use parameterized queries or prepared statements instead of string concatenation. Never trust user input directly in SQL queries.',
        examples: {
          bad: `const query = "SELECT * FROM users WHERE id = " + userId;`,
          good: `const query = db.prepare("SELECT * FROM users WHERE id = ?").bind(userId);`
        },
        references: [
          'https://owasp.org/www-community/attacks/SQL_Injection',
          'https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html'
        ]
      },
      'xss': {
        title: 'Cross-Site Scripting (XSS) Vulnerability',
        description:
          'XSS vulnerabilities occur when user input is inserted into HTML without proper escaping, allowing attackers to inject malicious scripts that execute in other users\' browsers.',
        impact:
          'High - Attackers can steal session cookies, redirect users to malicious sites, modify page content, or perform actions on behalf of the user.',
        howToFix:
          'Use textContent instead of innerHTML for user-generated content, or properly sanitize and escape HTML before insertion.',
        examples: {
          bad: `element.innerHTML = userInput;`,
          good: `element.textContent = userInput;`
        },
        references: [
          'https://owasp.org/www-community/attacks/xss/',
          'https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html'
        ]
      },
      'command-injection': {
        title: 'Command Injection Vulnerability',
        description:
          'Command injection occurs when user input is passed to system shell commands without proper validation, allowing attackers to execute arbitrary commands on the server.',
        impact:
          'Critical - Attackers can execute arbitrary system commands, potentially gaining full control of the server, accessing sensitive files, or compromising the entire system.',
        howToFix:
          'Avoid using shell commands with user input. If necessary, use parameterized APIs, validate and sanitize input strictly, or use allowlists for permitted values.',
        examples: {
          bad: `exec('ls ' + userInput);`,
          good: `execFile('ls', [userInput]);`
        },
        references: [
          'https://owasp.org/www-community/attacks/Command_Injection',
          'https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html'
        ]
      },
      'path-traversal': {
        title: 'Path Traversal Vulnerability',
        description:
          'Path traversal vulnerabilities occur when user input is used to construct file paths without proper validation, allowing attackers to access files outside the intended directory.',
        impact:
          'High - Attackers can read sensitive files, access configuration files, or potentially execute code by accessing system files.',
        howToFix:
          'Validate and sanitize file paths, use path.basename() to extract only the filename, or maintain an allowlist of permitted files.',
        examples: {
          bad: `fs.readFile('/uploads/' + filename);`,
          good: `fs.readFile(path.join('/uploads', path.basename(filename)));`
        },
        references: [
          'https://owasp.org/www-community/attacks/Path_Traversal',
          'https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html'
        ]
      },
      'unsafe-deserialization': {
        title: 'Unsafe Deserialization',
        description:
          'Unsafe deserialization occurs when untrusted data is deserialized without validation, potentially allowing attackers to execute arbitrary code or manipulate application logic.',
        impact:
          'High - Attackers can execute arbitrary code, bypass authentication, or manipulate application state.',
        howToFix:
          'Avoid deserializing untrusted data. Use safe data formats like JSON, validate data structure before deserialization, or implement integrity checks.',
        examples: {
          bad: `const obj = eval(userData);`,
          good: `const obj = JSON.parse(userData);`
        },
        references: [
          'https://owasp.org/www-community/vulnerabilities/Deserialization_of_untrusted_data',
          'https://cheatsheetseries.owasp.org/cheatsheets/Deserialization_Cheat_Sheet.html'
        ]
      }
    };

    // Return explanation or default
    return (
      explanations[code] || {
        title: diagnostic.message,
        description: 'This issue was detected by CodeGuard analysis.',
        impact: 'The severity of this issue is: ' + this.getSeverityText(diagnostic.severity),
        howToFix: 'Review the code and apply appropriate fixes based on the issue type.',
        examples: {
          bad: 'No example available',
          good: 'No example available'
        },
        references: []
      }
    );
  }

  /**
   * Get human-readable severity text
   * 
   * @param severity - Diagnostic severity
   * @returns Severity text
   */
  private static getSeverityText(severity: vscode.DiagnosticSeverity | undefined): string {
    switch (severity) {
      case vscode.DiagnosticSeverity.Error:
        return 'Error';
      case vscode.DiagnosticSeverity.Warning:
        return 'Warning';
      case vscode.DiagnosticSeverity.Information:
        return 'Information';
      case vscode.DiagnosticSeverity.Hint:
        return 'Hint';
      default:
        return 'Unknown';
    }
  }

  /**
   * Generate HTML content for explanation webview
   * 
   * @param diagnostic - The diagnostic being explained
   * @param explanation - The explanation content
   * @returns HTML string for webview
   */
  private static getWebviewContent(
    diagnostic: vscode.Diagnostic,
    explanation: any
  ): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CodeGuard Explanation</title>
    <style>
        body {
            font-family: var(--vscode-font-family);
            color: var(--vscode-foreground);
            background-color: var(--vscode-editor-background);
            padding: 20px;
            line-height: 1.6;
        }
        h1 {
            color: var(--vscode-textLink-foreground);
            border-bottom: 2px solid var(--vscode-textLink-foreground);
            padding-bottom: 10px;
        }
        h2 {
            color: var(--vscode-textLink-foreground);
            margin-top: 30px;
        }
        .severity {
            display: inline-block;
            padding: 4px 12px;
            border-radius: 4px;
            font-weight: bold;
            margin-bottom: 20px;
        }
        .severity-error {
            background-color: var(--vscode-inputValidation-errorBackground);
            color: var(--vscode-inputValidation-errorForeground);
        }
        .severity-warning {
            background-color: var(--vscode-inputValidation-warningBackground);
            color: var(--vscode-inputValidation-warningForeground);
        }
        .severity-info {
            background-color: var(--vscode-inputValidation-infoBackground);
            color: var(--vscode-inputValidation-infoForeground);
        }
        .code-block {
            background-color: var(--vscode-textBlockQuote-background);
            border-left: 4px solid var(--vscode-textBlockQuote-border);
            padding: 15px;
            margin: 15px 0;
            font-family: var(--vscode-editor-font-family);
            overflow-x: auto;
        }
        .bad-example {
            border-left-color: var(--vscode-inputValidation-errorBorder);
        }
        .good-example {
            border-left-color: #4ec9b0;
        }
        .code-label {
            font-weight: bold;
            margin-bottom: 8px;
        }
        .bad-label {
            color: var(--vscode-inputValidation-errorForeground);
        }
        .good-label {
            color: #4ec9b0;
        }
        ul {
            padding-left: 20px;
        }
        a {
            color: var(--vscode-textLink-foreground);
            text-decoration: none;
        }
        a:hover {
            text-decoration: underline;
        }
        .section {
            margin-bottom: 30px;
        }
    </style>
</head>
<body>
    <h1>${explanation.title}</h1>
    
    <div class="severity severity-${this.getSeverityClass(diagnostic.severity)}">
        ${this.getSeverityText(diagnostic.severity)}
    </div>

    <div class="section">
        <h2>📋 Description</h2>
        <p>${explanation.description}</p>
    </div>

    <div class="section">
        <h2>⚠️ Impact</h2>
        <p>${explanation.impact}</p>
    </div>

    <div class="section">
        <h2>🔧 How to Fix</h2>
        <p>${explanation.howToFix}</p>
    </div>

    <div class="section">
        <h2>💡 Examples</h2>
        
        <div class="code-label bad-label">❌ Vulnerable Code:</div>
        <div class="code-block bad-example">
            <pre><code>${this.escapeHtml(explanation.examples.bad)}</code></pre>
        </div>

        <div class="code-label good-label">✅ Secure Code:</div>
        <div class="code-block good-example">
            <pre><code>${this.escapeHtml(explanation.examples.good)}</code></pre>
        </div>
    </div>

    ${
      explanation.references.length > 0
        ? `
    <div class="section">
        <h2>📚 References</h2>
        <ul>
            ${explanation.references.map((ref: string) => `<li><a href="${ref}" target="_blank">${ref}</a></li>`).join('\n')}
        </ul>
    </div>
    `
        : ''
    }
</body>
</html>`;
  }

  /**
   * Get CSS class for severity
   * 
   * @param severity - Diagnostic severity
   * @returns CSS class name
   */
  private static getSeverityClass(severity: vscode.DiagnosticSeverity | undefined): string {
    switch (severity) {
      case vscode.DiagnosticSeverity.Error:
        return 'error';
      case vscode.DiagnosticSeverity.Warning:
        return 'warning';
      default:
        return 'info';
    }
  }

  /**
   * Escape HTML special characters
   * 
   * @param text - Text to escape
   * @returns Escaped text
   */
  private static escapeHtml(text: string): string {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
  }
}
