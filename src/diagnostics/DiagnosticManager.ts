/**
 * DiagnosticManager - Manages VSCode diagnostic collection and updates
 * 
 * This module handles:
 * - VSCode diagnostic collection management
 * - Debounced diagnostic updates (500ms after typing stops)
 * - Diagnostic persistence during analysis
 * - Diagnostic clearing on file close
 * 
 * Requirements: 1.1, 1.3, 1.4, 1.5
 */

import * as vscode from 'vscode';

/**
 * Manages VSCode diagnostics for CodeGuard
 * 
 * The DiagnosticManager provides a centralized interface for managing
 * diagnostics across all analyzed files. It ensures diagnostics are
 * displayed consistently and efficiently.
 */
export class DiagnosticManager {
  private collection: vscode.DiagnosticCollection;
  private pendingUpdates: Map<string, vscode.Diagnostic[]> = new Map();
  private updateTimers: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Creates a new DiagnosticManager
   * Initializes the VSCode diagnostic collection
   */
  /** @param onChange - Called after the shown diagnostics change */
  constructor(private readonly onChange: () => void = () => {}) {
    this.collection = vscode.languages.createDiagnosticCollection('codeguard');
  }

  /**
   * Update diagnostics for a file
   * 
   * This method updates the diagnostics displayed in VSCode for a specific file.
   * Updates are debounced to avoid flickering during rapid changes.
   * 
   * Requirements:
   * - 1.3: Display diagnostics within 50ms of analysis completion
   * - 1.5: Maintain previous diagnostics until new analysis completes
   * 
   * @param uri - The file URI
   * @param diagnostics - Array of diagnostics to display
   */
  updateDiagnostics(uri: vscode.Uri, diagnostics: vscode.Diagnostic[]): void {
    const uriString = uri.toString();

    // Store pending diagnostics
    this.pendingUpdates.set(uriString, diagnostics);

    // Clear any existing timer for this file
    const existingTimer = this.updateTimers.get(uriString);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Set new timer for debounced update
    // Note: For immediate updates (like after analysis completes), 
    // we use a very short delay to batch rapid updates while still
    // meeting the 50ms requirement
    const timer = setTimeout(() => {
      const pending = this.pendingUpdates.get(uriString);
      if (pending !== undefined) {
        // Actually update the diagnostic collection
        this.collection.set(uri, pending);
        this.pendingUpdates.delete(uriString);
        this.onChange();
      }
      this.updateTimers.delete(uriString);
    }, 10); // 10ms delay to batch rapid updates while meeting 50ms requirement

    this.updateTimers.set(uriString, timer);
  }

  /**
   * Clear diagnostics for a specific file
   * 
   * This is typically called when a file is closed or when
   * we want to remove all diagnostics for a file.
   * 
   * Requirement: 1.5 - Clear diagnostics on file close
   * 
   * @param uri - The file URI
   */
  clearDiagnostics(uri: vscode.Uri): void {
    const uriString = uri.toString();

    // Clear any pending updates
    this.pendingUpdates.delete(uriString);

    // Clear any pending timers
    const timer = this.updateTimers.get(uriString);
    if (timer) {
      clearTimeout(timer);
      this.updateTimers.delete(uriString);
    }

    // Remove diagnostics from collection
    this.collection.delete(uri);
    this.onChange();
  }

  /**
   * Get diagnostics for a specific file
   * 
   * @param uri - The file URI
   * @returns Array of diagnostics for the file
   */
  getDiagnostics(uri: vscode.Uri): readonly vscode.Diagnostic[] {
    const uriString = uri.toString();

    // Check if there are pending updates first
    const pending = this.pendingUpdates.get(uriString);
    if (pending !== undefined) {
      return pending;
    }

    // Otherwise get from collection
    return this.collection.get(uri) || [];
  }

  /**
   * Get all diagnostics across all files
   * 
   * @returns Array of [Uri, Diagnostic[]] tuples
   */
  getAllDiagnostics(): [vscode.Uri, readonly vscode.Diagnostic[]][] {
    const result: [vscode.Uri, readonly vscode.Diagnostic[]][] = [];

    // Get diagnostics from collection
    this.collection.forEach((uri, diagnostics) => {
      result.push([uri, diagnostics]);
    });

    // Add any pending updates that haven't been flushed yet
    Array.from(this.pendingUpdates.entries()).forEach(([uriString, diagnostics]) => {
      const uri = vscode.Uri.parse(uriString);
      // Check if this URI is already in the result
      const existingIndex = result.findIndex(([u]) => u.toString() === uriString);
      if (existingIndex >= 0) {
        // Replace with pending diagnostics (they're more recent)
        result[existingIndex] = [uri, diagnostics];
      } else {
        // Add new entry
        result.push([uri, diagnostics]);
      }
    });

    return result;
  }

  /**
   * Clear all diagnostics
   * 
   * Removes all diagnostics from all files
   */
  clearAll(): void {
    // Clear all pending updates
    this.pendingUpdates.clear();

    // Clear all timers
    Array.from(this.updateTimers.values()).forEach(timer => {
      clearTimeout(timer);
    });
    this.updateTimers.clear();

    // Clear the collection
    this.collection.clear();
    this.onChange();
  }

  /**
   * Dispose of the diagnostic manager
   * 
   * Cleans up resources and disposes of the diagnostic collection
   */
  dispose(): void {
    // Clear all pending timers
    Array.from(this.updateTimers.values()).forEach(timer => {
      clearTimeout(timer);
    });
    this.updateTimers.clear();

    // Clear pending updates
    this.pendingUpdates.clear();

    // Dispose of the collection
    this.collection.dispose();
  }

  /**
   * Flush all pending diagnostic updates immediately
   * 
   * This is useful for testing or when we need to ensure
   * all diagnostics are displayed immediately
   */
  flush(): void {
    // Process all pending updates immediately
    Array.from(this.pendingUpdates.entries()).forEach(([uriString, diagnostics]) => {
      const uri = vscode.Uri.parse(uriString);
      this.collection.set(uri, diagnostics);
    });

    // Clear pending updates and timers
    this.pendingUpdates.clear();
    Array.from(this.updateTimers.values()).forEach(timer => {
      clearTimeout(timer);
    });
    this.updateTimers.clear();
  }
}
