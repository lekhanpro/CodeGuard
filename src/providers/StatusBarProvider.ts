/**
 * StatusBarProvider - Displays issue count in VSCode status bar
 * 
 * This module handles:
 * - Display total issue count grouped by severity (errors, warnings, info)
 * - Update status bar on diagnostic changes
 * - Click handler to open Problems panel
 * 
 * Requirements: 11.1
 */

import * as vscode from 'vscode';
import { DiagnosticManager } from '../diagnostics/DiagnosticManager';

/**
 * Severity counts for status bar display
 */
interface SeverityCounts {
  errors: number;
  warnings: number;
  info: number;
}

/**
 * Manages the status bar item for CodeGuard
 * 
 * The StatusBarProvider displays a summary of all diagnostics
 * across all open files, grouped by severity. Clicking the
 * status bar item opens the Problems panel.
 */
export class StatusBarProvider {
  private statusBarItem: vscode.StatusBarItem;
  private diagnosticManager: DiagnosticManager;

  /**
   * Creates a new StatusBarProvider
   * 
   * @param diagnosticManager - The diagnostic manager to monitor
   */
  constructor(diagnosticManager: DiagnosticManager) {
    this.diagnosticManager = diagnosticManager;
    
    // Create status bar item on the right side with high priority
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    
    // Set up click handler to open Problems panel
    this.statusBarItem.command = 'workbench.actions.view.problems';
    this.statusBarItem.tooltip = 'CodeGuard: Click to open Problems panel';
    
    // Initial update
    this.update();
    
    // Show the status bar item
    this.statusBarItem.show();
  }

  /**
   * Update the status bar display
   * 
   * This method counts all diagnostics by severity and updates
   * the status bar text to show the counts.
   * 
   * Requirement: 11.1 - Display total issue count by severity
   */
  update(): void {
    const counts = this.countDiagnosticsBySeverity();
    const totalIssues = counts.errors + counts.warnings + counts.info;

    if (totalIssues === 0) {
      // No issues - show a clean state with positive feedback
      this.statusBarItem.text = '$(check) CodeGuard: All Clear';
      this.statusBarItem.tooltip = 'CodeGuard: No issues detected ✓\nClick to open Problems panel';
      this.statusBarItem.backgroundColor = undefined;
      this.statusBarItem.color = new vscode.ThemeColor('statusBarItem.prominentForeground');
    } else {
      // Build status text with severity counts and better formatting
      const parts: string[] = [];
      
      if (counts.errors > 0) {
        parts.push(`$(error) ${counts.errors}`);
      }
      
      if (counts.warnings > 0) {
        parts.push(`$(warning) ${counts.warnings}`);
      }
      
      if (counts.info > 0) {
        parts.push(`$(info) ${counts.info}`);
      }
      
      this.statusBarItem.text = `$(shield) CodeGuard: ${parts.join('  ')}`;
      
      // Build tooltip with detailed counts and helpful message
      const tooltipParts: string[] = ['CodeGuard Analysis Results:'];
      tooltipParts.push(''); // Empty line for spacing
      
      if (counts.errors > 0) {
        tooltipParts.push(`  ❌ ${counts.errors} error${counts.errors !== 1 ? 's' : ''} — Fix before deploying`);
      }
      if (counts.warnings > 0) {
        tooltipParts.push(`  ⚠️  ${counts.warnings} warning${counts.warnings !== 1 ? 's' : ''} — Should be addressed`);
      }
      if (counts.info > 0) {
        tooltipParts.push(`  ℹ️  ${counts.info} suggestion${counts.info !== 1 ? 's' : ''} — Optional improvements`);
      }
      
      tooltipParts.push(''); // Empty line for spacing
      tooltipParts.push('💡 Click to open Problems panel');
      tooltipParts.push('⌨️  Press Ctrl+Shift+M (Cmd+Shift+M on Mac)');
      
      this.statusBarItem.tooltip = tooltipParts.join('\n');
      
      // Set background color and text color based on severity
      if (counts.errors > 0) {
        this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
        this.statusBarItem.color = new vscode.ThemeColor('statusBarItem.errorForeground');
      } else if (counts.warnings > 0) {
        this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        this.statusBarItem.color = new vscode.ThemeColor('statusBarItem.warningForeground');
      } else {
        this.statusBarItem.backgroundColor = undefined;
        this.statusBarItem.color = undefined;
      }
    }
  }

  /**
   * Count diagnostics by severity
   * 
   * Iterates through all diagnostics from all files and counts
   * them by severity level.
   * 
   * @returns Counts of errors, warnings, and info diagnostics
   */
  private countDiagnosticsBySeverity(): SeverityCounts {
    const counts: SeverityCounts = {
      errors: 0,
      warnings: 0,
      info: 0
    };

    // Get all diagnostics from the diagnostic manager
    const allDiagnostics = this.diagnosticManager.getAllDiagnostics();

    // Count by severity
    for (const [, diagnostics] of allDiagnostics) {
      for (const diagnostic of diagnostics) {
        switch (diagnostic.severity) {
          case vscode.DiagnosticSeverity.Error:
            counts.errors++;
            break;
          case vscode.DiagnosticSeverity.Warning:
            counts.warnings++;
            break;
          case vscode.DiagnosticSeverity.Information:
          case vscode.DiagnosticSeverity.Hint:
            counts.info++;
            break;
        }
      }
    }

    return counts;
  }

  /**
   * Dispose of the status bar provider
   * 
   * Cleans up resources and removes the status bar item
   */
  dispose(): void {
    this.statusBarItem.dispose();
  }
}
