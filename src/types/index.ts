/**
 * Core type definitions for CodeGuard
 * 
 * This file contains all shared interfaces and types used throughout the extension.
 */

import * as vscode from 'vscode';

/**
 * Analysis request containing file information
 */
export interface AnalysisRequest {
  fileUri: string;
  content: string;
  languageId: string;
  version: number;
}

/**
 * Incremental analysis request with change information
 */
export interface IncrementalAnalysisRequest extends AnalysisRequest {
  changes: vscode.TextDocumentContentChangeEvent[];
  previousVersion: number;
}

/**
 * Analysis result containing diagnostics and metadata
 */
export interface AnalysisResult {
  diagnostics: vscode.Diagnostic[];
  analysisTimeMs: number;
  cacheHit: boolean;
  analyzersRun: string[];
}

/**
 * Context provided to analyzers during analysis
 */
export interface AnalysisContext {
  fileUri: string;
  content: string;
  languageId: string;
  config: AnalyzerConfig;
}

/**
 * Context for incremental analysis
 */
export interface IncrementalAnalysisContext extends AnalysisContext {
  affectedRanges: vscode.Range[];
}

/**
 * Configuration for individual analyzers
 */
export interface AnalyzerConfig {
  enabled: boolean;
  severity: Record<string, vscode.DiagnosticSeverity>;
  customRules?: Record<string, unknown>;
}

/**
 * Base interface for all analyzers
 */
export interface Analyzer {
  readonly name: string;
  readonly supportedLanguages: string[];
  
  analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]>;
  supportsIncremental(): boolean;
  analyzeIncremental?(context: IncrementalAnalysisContext): Promise<vscode.Diagnostic[]>;
}

/**
 * Complete CodeGuard configuration
 */
export interface CodeGuardConfig {
  enabled: boolean;
  debounceMs: number;
  maxAnalysisTimeMs: number;
  
  analyzers: {
    security: AnalyzerConfig;
    performance: AnalyzerConfig;
    secrets: AnalyzerConfig;
    codeSmells: AnalyzerConfig;
  };
  
  ai: {
    enabled: boolean;
    provider: 'openai' | 'claude' | 'ollama' | 'none';
    apiKey?: string;
    model?: string;
    maxTokens: number;
  };
  
  cache: {
    enabled: boolean;
    maxMemoryMB: number;
    maxDiskMB: number;
    ttlSeconds: number;
  };
  
  privacy: {
    disableNetworkFeatures: boolean;
    disableTelemetry: boolean;
  };
}

/**
 * Cache statistics
 */
export interface CacheStats {
  hits: number;
  misses: number;
  hitRate: number;
  size: number;
  maxSize: number;
}

/**
 * Cache entry with metadata
 */
export interface CacheEntry {
  key: string;
  value: AnalysisResult;
  timestamp: number;
  ttl: number;
  accessCount: number;
}

/**
 * AI fix request
 */
export interface FixRequest {
  diagnostic: vscode.Diagnostic;
  codeSnippet: string;
  contextBefore: string;
  contextAfter: string;
  languageId: string;
}

/**
 * AI fix suggestion
 */
export interface FixSuggestion {
  originalCode: string;
  fixedCode: string;
  explanation: string;
  confidence: number;
  alternativeFixes?: AlternativeFix[];
}

/**
 * Alternative fix option
 */
export interface AlternativeFix {
  code: string;
  explanation: string;
  confidence: number;
}

/**
 * Ignore rule for .codeguardignore
 */
export interface IgnoreRule {
  ruleId: string;
  filePattern?: string;
  lineNumber?: number;
  reason?: string;
  createdAt: number;
}

/**
 * .codeguardignore file structure
 */
export interface IgnoreFile {
  version: string;
  rules: IgnoreRule[];
}
