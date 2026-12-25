/**
 * Core type definitions for CodeGuard
 * 
 * This file contains all shared interfaces and types used throughout the extension.
 */

import { Diagnostic, DiagnosticSeverity } from './diagnostics';

/**
 * Analysis request containing file information
 */
export interface AnalysisRequest {
  fileUri: string;
  content: string;
  languageId: string;
  version: number;
  /** Names of the analysers to run. All of them when omitted. */
  analyzers?: string[];
}

/**
 * Analysis result containing diagnostics and metadata
 */
export interface AnalysisResult {
  diagnostics: Diagnostic[];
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
 * Configuration for individual analyzers
 */
export interface AnalyzerConfig {
  enabled: boolean;
  severity: Record<string, DiagnosticSeverity>;
  customRules?: Record<string, unknown>;
}

/**
 * Base interface for all analyzers
 */
export interface Analyzer {
  readonly name: string;
  readonly supportedLanguages: string[];
  
  analyze(context: AnalysisContext): Promise<Diagnostic[]>;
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
 * Ignore rule for .codeguardignore
 */
export interface IgnoreRule {
  ruleId: string;
  filePattern?: string;
  lineNumber?: number;
  reason?: string;
  createdAt?: number;
}

/**
 * .codeguardignore file structure
 */
export interface IgnoreFile {
  version: string;
  rules: IgnoreRule[];
}
