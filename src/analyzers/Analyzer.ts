/**
 * Base Analyzer Interface and Registry
 * 
 * This module provides the base interface for all analyzers and a registry
 * for dynamic analyzer loading and management.
 * 
 * Requirements: 9.1, 9.2, 9.3
 */

import * as vscode from 'vscode';
import { Analyzer, AnalysisContext, AnalysisResult, IncrementalAnalysisContext } from '../types';

/**
 * Re-export core analyzer types for convenience
 */
export { Analyzer, AnalysisContext, AnalysisResult, IncrementalAnalysisContext };

/**
 * Analyzer Registry for dynamic analyzer loading and management
 * 
 * The registry allows analyzers to be registered, retrieved, and managed
 * dynamically. This enables parallel execution and fault isolation.
 */
export class AnalyzerRegistry {
  private analyzers: Map<string, Analyzer> = new Map();

  /**
   * Register an analyzer with the registry
   * 
   * @param analyzer - The analyzer to register
   * @throws Error if an analyzer with the same name is already registered
   */
  register(analyzer: Analyzer): void {
    if (this.analyzers.has(analyzer.name)) {
      throw new Error(`Analyzer with name "${analyzer.name}" is already registered`);
    }
    this.analyzers.set(analyzer.name, analyzer);
  }

  /**
   * Unregister an analyzer from the registry
   * 
   * @param name - The name of the analyzer to unregister
   * @returns true if the analyzer was unregistered, false if it wasn't found
   */
  unregister(name: string): boolean {
    return this.analyzers.delete(name);
  }

  /**
   * Get an analyzer by name
   * 
   * @param name - The name of the analyzer to retrieve
   * @returns The analyzer, or undefined if not found
   */
  get(name: string): Analyzer | undefined {
    return this.analyzers.get(name);
  }

  /**
   * Get all registered analyzers
   * 
   * @returns Array of all registered analyzers
   */
  getAll(): Analyzer[] {
    return Array.from(this.analyzers.values());
  }

  /**
   * Get analyzers that support a specific language
   * 
   * @param languageId - The language ID to filter by
   * @returns Array of analyzers that support the language
   */
  getForLanguage(languageId: string): Analyzer[] {
    return this.getAll().filter(analyzer => 
      analyzer.supportedLanguages.includes(languageId) ||
      analyzer.supportedLanguages.includes('*') // Support wildcard for all languages
    );
  }

  /**
   * Check if an analyzer is registered
   * 
   * @param name - The name of the analyzer to check
   * @returns true if the analyzer is registered, false otherwise
   */
  has(name: string): boolean {
    return this.analyzers.has(name);
  }

  /**
   * Get the count of registered analyzers
   * 
   * @returns The number of registered analyzers
   */
  count(): number {
    return this.analyzers.size;
  }

  /**
   * Clear all registered analyzers
   */
  clear(): void {
    this.analyzers.clear();
  }

  /**
   * Get names of all registered analyzers
   * 
   * @returns Array of analyzer names
   */
  getNames(): string[] {
    return Array.from(this.analyzers.keys());
  }
}

/**
 * Global analyzer registry instance
 * 
 * This singleton instance is used throughout the extension to manage analyzers.
 */
export const analyzerRegistry = new AnalyzerRegistry();

/**
 * Base abstract class for implementing analyzers
 * 
 * This class provides a convenient base implementation that can be extended
 * by concrete analyzer implementations.
 */
export abstract class BaseAnalyzer implements Analyzer {
  abstract readonly name: string;
  abstract readonly supportedLanguages: string[];

  /**
   * Analyze the provided context and return diagnostics
   * 
   * @param context - The analysis context
   * @returns Array of diagnostics found during analysis
   */
  abstract analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]>;

  /**
   * Check if this analyzer supports incremental analysis
   * 
   * @returns true if incremental analysis is supported, false otherwise
   */
  supportsIncremental(): boolean {
    return false;
  }

  /**
   * Perform incremental analysis (optional)
   * 
   * @param context - The incremental analysis context
   * @returns Array of diagnostics found during analysis
   */
  async analyzeIncremental?(context: IncrementalAnalysisContext): Promise<vscode.Diagnostic[]> {
    // Default implementation falls back to full analysis
    return this.analyze(context);
  }

  /**
   * Helper method to create a diagnostic
   * 
   * @param range - The range where the issue was found
   * @param message - The diagnostic message
   * @param severity - The severity level
   * @param code - The diagnostic code/rule ID
   * @returns A VSCode diagnostic object
   */
  protected createDiagnostic(
    range: vscode.Range,
    message: string,
    severity: vscode.DiagnosticSeverity,
    code: string
  ): vscode.Diagnostic {
    const diagnostic = new vscode.Diagnostic(range, message, severity);
    diagnostic.source = 'codeguard';
    diagnostic.code = code;
    return diagnostic;
  }

  /**
   * Helper method to check if a language is supported
   * 
   * @param languageId - The language ID to check
   * @returns true if the language is supported, false otherwise
   */
  protected isLanguageSupported(languageId: string): boolean {
    return this.supportedLanguages.includes(languageId) || 
           this.supportedLanguages.includes('*');
  }
}
