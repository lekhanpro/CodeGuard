/**
 * HoverProvider - Shows detailed diagnostic information on hover
 * 
 * This module handles:
 * - Show detailed explanation for diagnostics on hover
 * - Include severity, rule ID, and fix options in hover content
 * - Format hover content with markdown
 * 
 * Requirements: 11.2
 */

import * as vscode from 'vscode';
import { DiagnosticManager } from '../diagnostics/DiagnosticManager';

/**
 * Provides hover information for CodeGuard diagnostics
 * 
 * When a user hovers over a diagnostic, this provider displays
 * detailed information including the explanation, severity,
 * rule ID, and available fix options.
 */
export class HoverProvider implements vscode.HoverProvider {
  private diagnosticManager: DiagnosticManager;

  /**
   * Creates a new HoverProvider
   * 
   * @param diagnosticManager - The diagnostic manager to query for diagnostics
   */
  constructor(diagnosticManager: DiagnosticManager) {
    this.diagnosticManager = diagnosticManager;
  }

  /**
   * Provide hover information for a position in a document
   * 
   * This method checks if there are any CodeGuard diagnostics at the
   * hover position and returns detailed information about them.
   * 
   * Requirement: 11.2 - Show detailed explanation and fix options on hover
   * 
   * @param document - The document being hovered over
   * @param position - The position of the hover
   * @param token - Cancellation token
   * @returns Hover information or null if no diagnostics at position
   */
  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.Hover> {
    // Get diagnostics for this document
    const diagnostics = this.diagnosticManager.getDiagnostics(document.uri);

    // Find diagnostics at the hover position
    const relevantDiagnostics = diagnostics.filter(diagnostic => 
      diagnostic.range.contains(position) && 
      diagnostic.source === 'codeguard'
    );

    // No CodeGuard diagnostics at this position
    if (relevantDiagnostics.length === 0) {
      return null;
    }

    // Build hover content for all diagnostics at this position
    const hoverContent = this.buildHoverContent(relevantDiagnostics);

    // Return hover with the diagnostic range
    return new vscode.Hover(
      hoverContent,
      relevantDiagnostics[0].range
    );
  }

  /**
   * Build markdown hover content for diagnostics
   * 
   * Creates formatted markdown content that includes:
   * - Severity icon and level
   * - Rule ID
   * - Detailed explanation
   * - Available fix options
   * 
   * @param diagnostics - The diagnostics to display
   * @returns Markdown string array for hover content
   */
  private buildHoverContent(diagnostics: vscode.Diagnostic[]): vscode.MarkdownString[] {
    const content: vscode.MarkdownString[] = [];

    for (const diagnostic of diagnostics) {
      const markdown = new vscode.MarkdownString();
      markdown.isTrusted = true;
      markdown.supportHtml = true;

      // Add severity with icon and enhanced styling
      const severityInfo = this.getSeverityInfo(diagnostic.severity);
      markdown.appendMarkdown(`### ${severityInfo.icon} **${severityInfo.label}**\n\n`);

      // Add rule ID with better formatting
      if (diagnostic.code) {
        markdown.appendMarkdown(`**Rule:** \`${diagnostic.code}\` | **Source:** CodeGuard\n\n`);
      }

      // Add the diagnostic message with improved formatting
      markdown.appendMarkdown(`${diagnostic.message}\n\n`);

      // Add quick action hints with keyboard shortcuts
      markdown.appendMarkdown(`---\n\n`);
      markdown.appendMarkdown(`**Quick Actions:**\n\n`);
      markdown.appendMarkdown(`- 💡 **Quick Fix** — Press \`Ctrl+.\` or \`Cmd+.\`\n`);
      markdown.appendMarkdown(`- 🤖 **Fix with AI** — Intelligent automated fix\n`);
      markdown.appendMarkdown(`- 🚫 **Ignore this issue** — Add to .codeguardignore\n`);
      markdown.appendMarkdown(`- 📖 **Explain this issue** — View detailed documentation\n\n`);
      
      // Add helpful tip based on severity
      const tip = this.getSeverityTip(diagnostic.severity);
      if (tip) {
        markdown.appendMarkdown(`💡 **Tip:** ${tip}\n\n`);
      }

      // Add related information if available with better formatting
      if (diagnostic.relatedInformation && diagnostic.relatedInformation.length > 0) {
        markdown.appendMarkdown(`---\n\n`);
        markdown.appendMarkdown(`**Related Locations:**\n\n`);
        
        for (const info of diagnostic.relatedInformation) {
          const fileName = info.location.uri.fsPath.split(/[\\/]/).pop() || 'unknown';
          const line = info.location.range.start.line + 1;
          markdown.appendMarkdown(`- 📍 **${fileName}:${line}** — ${info.message}\n`);
        }
      }

      content.push(markdown);
    }

    return content;
  }

  /**
   * Get helpful tip based on severity
   * 
   * @param severity - The diagnostic severity
   * @returns Helpful tip or null
   */
  private getSeverityTip(severity: vscode.DiagnosticSeverity | undefined): string | null {
    switch (severity) {
      case vscode.DiagnosticSeverity.Error:
        return 'This issue should be fixed before deploying to production.';
      case vscode.DiagnosticSeverity.Warning:
        return 'Consider addressing this issue to improve code quality.';
      case vscode.DiagnosticSeverity.Information:
        return 'This is a suggestion to improve your code.';
      case vscode.DiagnosticSeverity.Hint:
        return 'This is an optional improvement you might consider.';
      default:
        return null;
    }
  }

  /**
   * Get severity display information
   * 
   * Maps VSCode diagnostic severity to display icons and labels
   * 
   * @param severity - The diagnostic severity
   * @returns Icon and label for the severity
   */
  private getSeverityInfo(severity: vscode.DiagnosticSeverity | undefined): { icon: string; label: string } {
    switch (severity) {
      case vscode.DiagnosticSeverity.Error:
        return { icon: '❌', label: 'Error' };
      case vscode.DiagnosticSeverity.Warning:
        return { icon: '⚠️', label: 'Warning' };
      case vscode.DiagnosticSeverity.Information:
        return { icon: 'ℹ️', label: 'Information' };
      case vscode.DiagnosticSeverity.Hint:
        return { icon: '💡', label: 'Hint' };
      default:
        return { icon: '📝', label: 'Issue' };
    }
  }

  /**
   * Dispose of the hover provider
   * 
   * Cleans up any resources used by the provider
   */
  dispose(): void {
    // No resources to clean up currently
  }
}
