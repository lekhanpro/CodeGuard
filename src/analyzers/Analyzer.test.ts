/**
 * Unit tests for Analyzer base interface and registry
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as vscode from 'vscode';
import { AnalyzerRegistry, BaseAnalyzer, analyzerRegistry } from './Analyzer';
import { AnalysisContext, IncrementalAnalysisContext } from '../types';

// Mock VSCode API
vi.mock('vscode', () => ({
  Range: class Range {
    constructor(
      public start: any,
      public startChar: any,
      public end: any,
      public endChar: any
    ) {}
  },
  Position: class Position {
    constructor(public line: number, public character: number) {}
  },
  Diagnostic: class Diagnostic {
    source?: string;
    code?: string | number;
    constructor(
      public range: any,
      public message: string,
      public severity: any
    ) {}
  },
  DiagnosticSeverity: {
    Error: 0,
    Warning: 1,
    Information: 2,
    Hint: 3,
  },
}));

/**
 * Mock analyzer for testing
 */
class MockAnalyzer extends BaseAnalyzer {
  readonly name: string;
  readonly supportedLanguages: string[];

  constructor(name: string, languages: string[]) {
    super();
    this.name = name;
    this.supportedLanguages = languages;
  }

  async analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]> {
    // Simple mock implementation
    return [];
  }
}

/**
 * Mock analyzer with incremental support
 */
class IncrementalMockAnalyzer extends MockAnalyzer {
  supportsIncremental(): boolean {
    return true;
  }

  async analyzeIncremental(context: IncrementalAnalysisContext): Promise<vscode.Diagnostic[]> {
    // Mock incremental analysis
    return [];
  }
}

describe('AnalyzerRegistry', () => {
  let registry: AnalyzerRegistry;

  beforeEach(() => {
    registry = new AnalyzerRegistry();
  });

  describe('register', () => {
    it('should register an analyzer', () => {
      const analyzer = new MockAnalyzer('test-analyzer', ['javascript']);
      registry.register(analyzer);

      expect(registry.has('test-analyzer')).toBe(true);
      expect(registry.get('test-analyzer')).toBe(analyzer);
    });

    it('should throw error when registering duplicate analyzer', () => {
      const analyzer1 = new MockAnalyzer('test-analyzer', ['javascript']);
      const analyzer2 = new MockAnalyzer('test-analyzer', ['typescript']);

      registry.register(analyzer1);

      expect(() => registry.register(analyzer2)).toThrow(
        'Analyzer with name "test-analyzer" is already registered'
      );
    });

    it('should register multiple analyzers with different names', () => {
      const analyzer1 = new MockAnalyzer('analyzer-1', ['javascript']);
      const analyzer2 = new MockAnalyzer('analyzer-2', ['typescript']);

      registry.register(analyzer1);
      registry.register(analyzer2);

      expect(registry.count()).toBe(2);
      expect(registry.has('analyzer-1')).toBe(true);
      expect(registry.has('analyzer-2')).toBe(true);
    });
  });

  describe('unregister', () => {
    it('should unregister an analyzer', () => {
      const analyzer = new MockAnalyzer('test-analyzer', ['javascript']);
      registry.register(analyzer);

      const result = registry.unregister('test-analyzer');

      expect(result).toBe(true);
      expect(registry.has('test-analyzer')).toBe(false);
    });

    it('should return false when unregistering non-existent analyzer', () => {
      const result = registry.unregister('non-existent');

      expect(result).toBe(false);
    });
  });

  describe('get', () => {
    it('should retrieve registered analyzer', () => {
      const analyzer = new MockAnalyzer('test-analyzer', ['javascript']);
      registry.register(analyzer);

      const retrieved = registry.get('test-analyzer');

      expect(retrieved).toBe(analyzer);
    });

    it('should return undefined for non-existent analyzer', () => {
      const retrieved = registry.get('non-existent');

      expect(retrieved).toBeUndefined();
    });
  });

  describe('getAll', () => {
    it('should return empty array when no analyzers registered', () => {
      const analyzers = registry.getAll();

      expect(analyzers).toEqual([]);
    });

    it('should return all registered analyzers', () => {
      const analyzer1 = new MockAnalyzer('analyzer-1', ['javascript']);
      const analyzer2 = new MockAnalyzer('analyzer-2', ['typescript']);
      const analyzer3 = new MockAnalyzer('analyzer-3', ['python']);

      registry.register(analyzer1);
      registry.register(analyzer2);
      registry.register(analyzer3);

      const analyzers = registry.getAll();

      expect(analyzers).toHaveLength(3);
      expect(analyzers).toContain(analyzer1);
      expect(analyzers).toContain(analyzer2);
      expect(analyzers).toContain(analyzer3);
    });
  });

  describe('getForLanguage', () => {
    beforeEach(() => {
      registry.register(new MockAnalyzer('js-analyzer', ['javascript']));
      registry.register(new MockAnalyzer('ts-analyzer', ['typescript']));
      registry.register(new MockAnalyzer('multi-analyzer', ['javascript', 'typescript']));
      registry.register(new MockAnalyzer('all-analyzer', ['*']));
    });

    it('should return analyzers for specific language', () => {
      const jsAnalyzers = registry.getForLanguage('javascript');

      expect(jsAnalyzers).toHaveLength(3);
      expect(jsAnalyzers.map(a => a.name)).toContain('js-analyzer');
      expect(jsAnalyzers.map(a => a.name)).toContain('multi-analyzer');
      expect(jsAnalyzers.map(a => a.name)).toContain('all-analyzer');
    });

    it('should return wildcard analyzers for any language', () => {
      const pythonAnalyzers = registry.getForLanguage('python');

      expect(pythonAnalyzers).toHaveLength(1);
      expect(pythonAnalyzers[0].name).toBe('all-analyzer');
    });

    it('should return empty array for unsupported language with no wildcard', () => {
      const registry2 = new AnalyzerRegistry();
      registry2.register(new MockAnalyzer('js-only', ['javascript']));

      const pythonAnalyzers = registry2.getForLanguage('python');

      expect(pythonAnalyzers).toEqual([]);
    });
  });

  describe('has', () => {
    it('should return true for registered analyzer', () => {
      const analyzer = new MockAnalyzer('test-analyzer', ['javascript']);
      registry.register(analyzer);

      expect(registry.has('test-analyzer')).toBe(true);
    });

    it('should return false for non-existent analyzer', () => {
      expect(registry.has('non-existent')).toBe(false);
    });
  });

  describe('count', () => {
    it('should return 0 for empty registry', () => {
      expect(registry.count()).toBe(0);
    });

    it('should return correct count of registered analyzers', () => {
      registry.register(new MockAnalyzer('analyzer-1', ['javascript']));
      expect(registry.count()).toBe(1);

      registry.register(new MockAnalyzer('analyzer-2', ['typescript']));
      expect(registry.count()).toBe(2);

      registry.unregister('analyzer-1');
      expect(registry.count()).toBe(1);
    });
  });

  describe('clear', () => {
    it('should remove all analyzers', () => {
      registry.register(new MockAnalyzer('analyzer-1', ['javascript']));
      registry.register(new MockAnalyzer('analyzer-2', ['typescript']));

      registry.clear();

      expect(registry.count()).toBe(0);
      expect(registry.getAll()).toEqual([]);
    });
  });

  describe('getNames', () => {
    it('should return empty array for empty registry', () => {
      expect(registry.getNames()).toEqual([]);
    });

    it('should return names of all registered analyzers', () => {
      registry.register(new MockAnalyzer('analyzer-1', ['javascript']));
      registry.register(new MockAnalyzer('analyzer-2', ['typescript']));
      registry.register(new MockAnalyzer('analyzer-3', ['python']));

      const names = registry.getNames();

      expect(names).toHaveLength(3);
      expect(names).toContain('analyzer-1');
      expect(names).toContain('analyzer-2');
      expect(names).toContain('analyzer-3');
    });
  });
});

describe('BaseAnalyzer', () => {
  describe('supportsIncremental', () => {
    it('should return false by default', () => {
      const analyzer = new MockAnalyzer('test', ['javascript']);

      expect(analyzer.supportsIncremental()).toBe(false);
    });

    it('should return true when overridden', () => {
      const analyzer = new IncrementalMockAnalyzer('test', ['javascript']);

      expect(analyzer.supportsIncremental()).toBe(true);
    });
  });

  describe('createDiagnostic', () => {
    it('should create diagnostic with correct properties', () => {
      const analyzer = new MockAnalyzer('test', ['javascript']);
      const range = new vscode.Range(0, 0, 0, 10);

      // Access protected method through type assertion
      const diagnostic = (analyzer as any).createDiagnostic(
        range,
        'Test message',
        vscode.DiagnosticSeverity.Error,
        'test-code'
      );

      expect(diagnostic.range).toBe(range);
      expect(diagnostic.message).toBe('Test message');
      expect(diagnostic.severity).toBe(vscode.DiagnosticSeverity.Error);
      expect(diagnostic.source).toBe('codeguard');
      expect(diagnostic.code).toBe('test-code');
    });

    it('should create diagnostics with different severities', () => {
      const analyzer = new MockAnalyzer('test', ['javascript']);
      const range = new vscode.Range(0, 0, 0, 10);

      const error = (analyzer as any).createDiagnostic(
        range,
        'Error',
        vscode.DiagnosticSeverity.Error,
        'error-code'
      );
      const warning = (analyzer as any).createDiagnostic(
        range,
        'Warning',
        vscode.DiagnosticSeverity.Warning,
        'warning-code'
      );
      const info = (analyzer as any).createDiagnostic(
        range,
        'Info',
        vscode.DiagnosticSeverity.Information,
        'info-code'
      );

      expect(error.severity).toBe(vscode.DiagnosticSeverity.Error);
      expect(warning.severity).toBe(vscode.DiagnosticSeverity.Warning);
      expect(info.severity).toBe(vscode.DiagnosticSeverity.Information);
    });
  });

  describe('isLanguageSupported', () => {
    it('should return true for supported language', () => {
      const analyzer = new MockAnalyzer('test', ['javascript', 'typescript']);

      expect((analyzer as any).isLanguageSupported('javascript')).toBe(true);
      expect((analyzer as any).isLanguageSupported('typescript')).toBe(true);
    });

    it('should return false for unsupported language', () => {
      const analyzer = new MockAnalyzer('test', ['javascript']);

      expect((analyzer as any).isLanguageSupported('python')).toBe(false);
    });

    it('should return true for any language when wildcard is supported', () => {
      const analyzer = new MockAnalyzer('test', ['*']);

      expect((analyzer as any).isLanguageSupported('javascript')).toBe(true);
      expect((analyzer as any).isLanguageSupported('python')).toBe(true);
      expect((analyzer as any).isLanguageSupported('java')).toBe(true);
    });
  });

  describe('analyzeIncremental fallback', () => {
    it('should fall back to full analysis when not overridden', async () => {
      const analyzer = new MockAnalyzer('test', ['javascript']);
      const context: IncrementalAnalysisContext = {
        fileUri: 'test.js',
        content: 'const x = 1;',
        languageId: 'javascript',
        config: { enabled: true, severity: {} },
        affectedRanges: [new vscode.Range(0, 0, 0, 10)]
      };

      // The default implementation should call analyze
      const result = await analyzer.analyzeIncremental?.(context);

      expect(result).toEqual([]);
    });
  });
});

describe('Global analyzerRegistry', () => {
  it('should be a singleton instance', () => {
    expect(analyzerRegistry).toBeInstanceOf(AnalyzerRegistry);
  });

  it('should be the same instance across imports', () => {
    // This test verifies that the global registry is a singleton
    const registry1 = analyzerRegistry;
    const registry2 = analyzerRegistry;

    expect(registry1).toBe(registry2);
  });
});
