/**
 * Integration tests for AnalysisEngine with IncrementalAnalyzer
 * 
 * Tests the integration between AnalysisEngine and IncrementalAnalyzer
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as vscode from 'vscode';
import { AnalysisEngine } from './AnalysisEngine';
import { IncrementalAnalysisRequest } from '../types';
import { Analyzer } from '../analyzers/Analyzer';

// Mock VSCode API
vi.mock('vscode', () => ({
  Range: class Range {
    public start: { line: number; character: number };
    public end: { line: number; character: number };
    
    constructor(
      startLine: number,
      startCharacter: number,
      endLine: number,
      endCharacter: number
    ) {
      this.start = { line: startLine, character: startCharacter };
      this.end = { line: endLine, character: endCharacter };
    }
    
    contains(range: any): boolean {
      if (range.start && range.end) {
        return (
          this.start.line <= range.start.line &&
          this.end.line >= range.end.line &&
          (this.start.line < range.start.line || this.start.character <= range.start.character) &&
          (this.end.line > range.end.line || this.end.character >= range.end.character)
        );
      }
      return false;
    }
  },
  
  Diagnostic: class Diagnostic {
    constructor(
      public range: any,
      public message: string,
      public severity: number
    ) {}
  },
  
  DiagnosticSeverity: {
    Error: 0,
    Warning: 1,
    Information: 2,
    Hint: 3
  }
}));

// Mock analyzer for testing
class MockIncrementalAnalyzer implements Analyzer {
  readonly name = 'mock-incremental';
  readonly supportedLanguages = ['javascript', 'typescript'];

  async analyze(): Promise<vscode.Diagnostic[]> {
    return [
      new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 10),
        'Mock full analysis diagnostic',
        vscode.DiagnosticSeverity.Warning
      )
    ];
  }

  supportsIncremental(): boolean {
    return true;
  }

  async analyzeIncremental(): Promise<vscode.Diagnostic[]> {
    return [
      new vscode.Diagnostic(
        new vscode.Range(1, 0, 1, 10),
        'Mock incremental diagnostic',
        vscode.DiagnosticSeverity.Information
      )
    ];
  }
}

describe('AnalysisEngine with IncrementalAnalyzer', () => {
  let engine: AnalysisEngine;

  beforeEach(() => {
    engine = new AnalysisEngine();
    engine.registerAnalyzer(new MockIncrementalAnalyzer());
  });

  describe('analyzeIncremental', () => {
    it('should use regular analysis for small files', async () => {
      const request: IncrementalAnalysisRequest = {
        fileUri: 'test://small.js',
        content: 'const x = 1;\nconst y = 2;',
        languageId: 'javascript',
        version: 1,
        changes: [
          {
            range: new vscode.Range(0, 0, 0, 5),
            rangeLength: 5,
            text: 'let x'
          }
        ],
        previousVersion: 0
      };

      const result = await engine.analyzeIncremental(request);
      
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0].message).toBe('Mock full analysis diagnostic');
      expect(result.analyzersRun).toContain('mock-incremental');
    });

    it('should use incremental analysis for large files', async () => {
      const largeContent = Array(6000).fill('const x = 1;').join('\n');
      const request: IncrementalAnalysisRequest = {
        fileUri: 'test://large.js',
        content: largeContent,
        languageId: 'javascript',
        version: 1,
        changes: [
          {
            range: new vscode.Range(100, 0, 100, 5),
            rangeLength: 5,
            text: 'let y'
          }
        ],
        previousVersion: 0
      };

      const result = await engine.analyzeIncremental(request);
      
      expect(result.diagnostics.length).toBeGreaterThan(0);
      expect(result.analyzersRun).toContain('mock-incremental');
    });

    it('should handle cache invalidation correctly', async () => {
      const fileUri = 'test://cache.js';
      const content = Array(6000).fill('const x = 1;').join('\n');
      
      const request: IncrementalAnalysisRequest = {
        fileUri,
        content,
        languageId: 'javascript',
        version: 1,
        changes: [],
        previousVersion: 0
      };

      // First analysis
      await engine.analyzeIncremental(request);
      
      // Invalidate cache
      engine.invalidateCache(fileUri);
      
      // Second analysis should work without issues
      const result = await engine.analyzeIncremental(request);
      expect(result).toBeDefined();
      expect(result.analyzersRun).toContain('mock-incremental');
    });

    it('should provide correct cache statistics', () => {
      const stats = engine.getCacheStats();
      
      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('incremental');
      expect(stats.incremental).toHaveProperty('syntaxTrees');
      expect(stats.incremental).toHaveProperty('dependencies');
      expect(typeof stats.size).toBe('number');
      expect(typeof stats.incremental.syntaxTrees).toBe('number');
      expect(typeof stats.incremental.dependencies).toBe('number');
    });

    it('should provide access to incremental analyzer', () => {
      const incrementalAnalyzer = engine.getIncrementalAnalyzer();
      
      expect(incrementalAnalyzer).toBeDefined();
      expect(incrementalAnalyzer.getLargeFileThreshold()).toBe(5000);
      expect(incrementalAnalyzer.getContextLines()).toBe(100);
    });
  });

  describe('cache management integration', () => {
    it('should clear both regular and incremental caches', () => {
      engine.clearCache();
      
      const stats = engine.getCacheStats();
      expect(stats.size).toBe(0);
      expect(stats.incremental.syntaxTrees).toBe(0);
      expect(stats.incremental.dependencies).toBe(0);
    });
  });
});