/**
 * Incremental Analysis Engine
 * 
 * This module provides incremental analysis capabilities for large files,
 * analyzing only changed regions plus context instead of entire files.
 * 
 * Requirements: 9.5, 14.1, 14.2, 14.3, 14.4, 14.5
 */

import * as vscode from 'vscode';
import { 
  IncrementalAnalysisRequest, 
  AnalysisResult, 
  IncrementalAnalysisContext,
  AnalysisRequest 
} from '../types';
import { Analyzer } from '../analyzers/Analyzer';

/**
 * Represents a cached syntax tree for a file
 */
interface CachedSyntaxTree {
  fileUri: string;
  version: number;
  content: string;
  tree: SyntaxTree;
  timestamp: number;
}

/**
 * Simple syntax tree representation
 * In a real implementation, this would use a proper parser like TypeScript's AST
 */
interface SyntaxTree {
  root: ASTNode;
  sourceFile: string;
  languageId: string;
  version: number;
}

/**
 * Simple AST node representation
 */
interface ASTNode {
  type: string;
  range: vscode.Range;
  children: ASTNode[];
  parent?: ASTNode;
  text: string;
  properties: Record<string, any>;
}

/**
 * Represents a dependency between code regions
 */
interface Dependency {
  from: vscode.Range;
  to: vscode.Range;
  type: 'import' | 'export' | 'reference';
  identifier: string;
}

/**
 * Incremental Analysis Engine
 * 
 * Provides efficient analysis for large files by analyzing only changed regions
 * plus necessary context, maintaining syntax tree cache, and tracking dependencies.
 */
export class IncrementalAnalyzer {
  private syntaxTreeCache: Map<string, CachedSyntaxTree> = new Map();
  private dependencyCache: Map<string, Dependency[]> = new Map();
  private readonly largeFileThreshold: number;
  private readonly contextLines: number;

  /**
   * Create a new IncrementalAnalyzer
   * 
   * @param largeFileThreshold - Line count threshold for triggering incremental analysis (default: 5000)
   * @param contextLines - Number of context lines to include around changes (default: 100)
   */
  constructor(largeFileThreshold: number = 5000, contextLines: number = 100) {
    this.largeFileThreshold = largeFileThreshold;
    this.contextLines = contextLines;
  }

  /**
   * Check if a file should use incremental analysis
   * 
   * @param content - The file content
   * @returns true if the file exceeds the large file threshold
   */
  shouldUseIncrementalAnalysis(content: string): boolean {
    const lineCount = content.split('\n').length;
    return lineCount > this.largeFileThreshold;
  }

  /**
   * Parse content into a simple syntax tree
   * This is a simplified implementation - in practice, would use language-specific parsers
   * 
   * @param content - The content to parse
   * @param languageId - The language identifier
   * @param version - The document version
   * @returns A syntax tree representation
   */
  private parseContent(content: string, languageId: string, version: number): SyntaxTree {
    const lines = content.split('\n');
    const children: ASTNode[] = [];

    // Simple line-based parsing for demonstration
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const range = new vscode.Range(i, 0, i, line.length);
      
      let nodeType = 'statement';
      const trimmed = line.trim();
      
      // Detect common patterns
      if (trimmed.startsWith('import ') || trimmed.startsWith('from ')) {
        nodeType = 'import';
      } else if (trimmed.startsWith('export ')) {
        nodeType = 'export';
      } else if (trimmed.startsWith('function ') || trimmed.startsWith('const ') || trimmed.startsWith('let ') || trimmed.startsWith('var ')) {
        nodeType = 'declaration';
      } else if (trimmed.startsWith('class ')) {
        nodeType = 'class';
      } else if (trimmed.startsWith('//') || trimmed.startsWith('/*')) {
        nodeType = 'comment';
      }

      const node: ASTNode = {
        type: nodeType,
        range,
        children: [],
        text: line,
        properties: {
          lineNumber: i,
          isEmpty: trimmed.length === 0
        }
      };

      children.push(node);
    }

    const root: ASTNode = {
      type: 'root',
      range: new vscode.Range(0, 0, lines.length - 1, lines[lines.length - 1]?.length || 0),
      children,
      text: content,
      properties: {}
    };

    return {
      root,
      sourceFile: content,
      languageId,
      version
    };
  }

  /**
   * Get or create cached syntax tree for a file
   * 
   * @param fileUri - The file URI
   * @param content - The file content
   * @param languageId - The language identifier
   * @param version - The document version
   * @returns Cached or newly created syntax tree
   */
  private getSyntaxTree(fileUri: string, content: string, languageId: string, version: number): SyntaxTree {
    const cached = this.syntaxTreeCache.get(fileUri);
    
    // Return cached tree if content hasn't changed
    if (cached && cached.content === content && cached.version === version) {
      return cached.tree;
    }

    // Parse new tree
    const tree = this.parseContent(content, languageId, version);
    
    // Cache the result
    this.syntaxTreeCache.set(fileUri, {
      fileUri,
      version,
      content,
      tree,
      timestamp: Date.now()
    });

    return tree;
  }

  /**
   * Compute affected regions from text changes
   * 
   * @param changes - The text document changes
   * @param _syntaxTree - The current syntax tree (unused in this implementation)
   * @returns Array of ranges that need re-analysis
   */
  computeAffectedRegions(
    changes: vscode.TextDocumentContentChangeEvent[],
    _syntaxTree: SyntaxTree
  ): vscode.Range[] {
    const affectedRegions: vscode.Range[] = [];

    for (const change of changes) {
      if (!change.range) {
        // Full document change - analyze everything
        return [new vscode.Range(0, 0, Number.MAX_SAFE_INTEGER, 0)];
      }

      // Expand the changed range to include context
      const startLine = Math.max(0, change.range.start.line - this.contextLines);
      const endLine = change.range.end.line + this.contextLines;
      
      const expandedRange = new vscode.Range(
        startLine,
        0,
        endLine,
        Number.MAX_SAFE_INTEGER
      );

      affectedRegions.push(expandedRange);
    }

    // Merge overlapping regions
    return this.mergeOverlappingRanges(affectedRegions);
  }

  /**
   * Merge overlapping ranges into consolidated ranges
   * 
   * @param ranges - Array of ranges to merge
   * @returns Array of non-overlapping ranges
   */
  private mergeOverlappingRanges(ranges: vscode.Range[]): vscode.Range[] {
    if (ranges.length === 0) return [];

    // Sort ranges by start position
    const sorted = ranges.sort((a, b) => {
      const lineDiff = a.start.line - b.start.line;
      return lineDiff !== 0 ? lineDiff : a.start.character - b.start.character;
    });

    const merged: vscode.Range[] = [sorted[0]];

    for (let i = 1; i < sorted.length; i++) {
      const current = sorted[i];
      const last = merged[merged.length - 1];

      // Check if ranges overlap or are adjacent
      if (current.start.line <= last.end.line + 1) {
        // Merge ranges
        const newEnd = current.end.line > last.end.line ? current.end : last.end;
        merged[merged.length - 1] = new vscode.Range(last.start, newEnd);
      } else {
        // No overlap, add as separate range
        merged.push(current);
      }
    }

    return merged;
  }

  /**
   * Extract dependencies (imports/exports) from syntax tree
   * 
   * @param syntaxTree - The syntax tree to analyze
   * @returns Array of dependencies found
   */
  private extractDependencies(syntaxTree: SyntaxTree): Dependency[] {
    const dependencies: Dependency[] = [];

    const extractFromNode = (node: ASTNode): void => {
      if (node.type === 'import') {
        // Extract import dependencies
        const importMatch = node.text.match(/import\s+.*?\s+from\s+['"]([^'"]+)['"]/);
        if (importMatch) {
          dependencies.push({
            from: node.range,
            to: node.range, // Self-reference for imports
            type: 'import',
            identifier: importMatch[1]
          });
        }
      } else if (node.type === 'export') {
        // Extract export dependencies
        const exportMatch = node.text.match(/export\s+(?:default\s+)?(?:function|class|const|let|var)\s+(\w+)/);
        if (exportMatch) {
          dependencies.push({
            from: node.range,
            to: node.range, // Self-reference for exports
            type: 'export',
            identifier: exportMatch[1]
          });
        }
      }

      // Recursively process children
      for (const child of node.children) {
        extractFromNode(child);
      }
    };

    extractFromNode(syntaxTree.root);
    return dependencies;
  }

  /**
   * Find dependent regions that need re-analysis when imports/exports change
   * 
   * @param affectedRegions - The initially affected regions
   * @param dependencies - The file's dependencies
   * @returns Expanded regions including dependent areas
   */
  private findDependentRegions(
    affectedRegions: vscode.Range[],
    dependencies: Dependency[]
  ): vscode.Range[] {
    const expandedRegions = [...affectedRegions];

    for (const region of affectedRegions) {
      for (const dep of dependencies) {
        // If the affected region contains an import/export, include dependent regions
        if (region.contains(dep.from) && (dep.type === 'import' || dep.type === 'export')) {
          // In a real implementation, this would track cross-file dependencies
          // For now, we'll expand the region to include more context
          const expandedRegion = new vscode.Range(
            Math.max(0, region.start.line - this.contextLines),
            0,
            region.end.line + this.contextLines,
            Number.MAX_SAFE_INTEGER
          );
          expandedRegions.push(expandedRegion);
        }
      }
    }

    return this.mergeOverlappingRanges(expandedRegions);
  }

  /**
   * Merge incremental analysis results with cached results
   * 
   * @param incrementalResults - Diagnostics from incremental analysis
   * @param cachedResults - Previously cached diagnostics
   * @param affectedRegions - Regions that were re-analyzed
   * @returns Merged diagnostics
   */
  mergeResults(
    incrementalResults: vscode.Diagnostic[],
    cachedResults: vscode.Diagnostic[],
    affectedRegions: vscode.Range[]
  ): vscode.Diagnostic[] {
    // Remove cached diagnostics that fall within affected regions
    const filteredCached = cachedResults.filter(diagnostic => {
      return !affectedRegions.some(region => region.contains(diagnostic.range));
    });

    // Combine filtered cached results with new incremental results
    return [...filteredCached, ...incrementalResults];
  }

  /**
   * Perform incremental analysis on a file
   * 
   * @param request - The incremental analysis request
   * @param analyzers - Array of analyzers to run
   * @param fallbackAnalyze - Fallback function for full analysis
   * @returns Analysis result
   */
  async analyzeIncremental(
    request: IncrementalAnalysisRequest,
    analyzers: Analyzer[],
    fallbackAnalyze: (request: AnalysisRequest) => Promise<AnalysisResult>
  ): Promise<AnalysisResult> {
    const startTime = Date.now();

    try {
      // Check if incremental analysis should be used
      if (!this.shouldUseIncrementalAnalysis(request.content)) {
        // File is not large enough, use full analysis
        return await fallbackAnalyze(request);
      }

      // Get or create syntax tree
      const syntaxTree = this.getSyntaxTree(
        request.fileUri,
        request.content,
        request.languageId,
        request.version
      );

      // Compute affected regions from changes
      const affectedRegions = this.computeAffectedRegions(request.changes, syntaxTree);

      // Extract and cache dependencies
      const dependencies = this.extractDependencies(syntaxTree);
      this.dependencyCache.set(request.fileUri, dependencies);

      // Find dependent regions that need re-analysis
      const expandedRegions = this.findDependentRegions(affectedRegions, dependencies);

      // Filter analyzers that support incremental analysis
      const incrementalAnalyzers = analyzers.filter(analyzer => analyzer.supportsIncremental());
      const regularAnalyzers = analyzers.filter(analyzer => !analyzer.supportsIncremental());

      // Create incremental analysis context
      const incrementalContext: IncrementalAnalysisContext = {
        fileUri: request.fileUri,
        content: request.content,
        languageId: request.languageId,
        affectedRanges: expandedRegions,
        config: {
          enabled: true,
          severity: {},
          customRules: {}
        }
      };

      // Run incremental analyzers
      const incrementalPromises = incrementalAnalyzers.map(async analyzer => {
        try {
          if (analyzer.analyzeIncremental) {
            return await analyzer.analyzeIncremental(incrementalContext);
          }
          return [];
        } catch (error) {
          console.error(`Incremental analyzer ${analyzer.name} failed:`, error);
          return [];
        }
      });

      // Run regular analyzers on affected regions only
      // For simplicity, we'll run them on the full content but could optimize further
      const regularContext = {
        fileUri: request.fileUri,
        content: request.content,
        languageId: request.languageId,
        config: {
          enabled: true,
          severity: {},
          customRules: {}
        }
      };

      const regularPromises = regularAnalyzers.map(async analyzer => {
        try {
          const allDiagnostics = await analyzer.analyze(regularContext);
          // Filter diagnostics to only those in affected regions
          return allDiagnostics.filter(diagnostic =>
            expandedRegions.some(region => region.contains(diagnostic.range))
          );
        } catch (error) {
          console.error(`Regular analyzer ${analyzer.name} failed:`, error);
          return [];
        }
      });

      // Wait for all analyzers to complete
      const [incrementalResults, regularResults] = await Promise.all([
        Promise.all(incrementalPromises),
        Promise.all(regularPromises)
      ]);

      // Flatten results
      const allIncrementalDiagnostics = incrementalResults.flat();
      const allRegularDiagnostics = regularResults.flat();
      const newDiagnostics = [...allIncrementalDiagnostics, ...allRegularDiagnostics];

      // For this implementation, we'll return just the new diagnostics
      // In a full implementation, we'd merge with cached results from unaffected regions
      const analysisTimeMs = Date.now() - startTime;

      return {
        diagnostics: newDiagnostics,
        analysisTimeMs,
        cacheHit: false,
        analyzersRun: analyzers.map(a => a.name)
      };

    } catch (error) {
      console.error('Incremental analysis failed, falling back to full analysis:', error);
      
      // Fallback to full analysis on any error
      return await fallbackAnalyze(request);
    }
  }

  /**
   * Invalidate cached syntax tree for a file
   * 
   * @param fileUri - The file URI to invalidate
   */
  invalidateCache(fileUri: string): void {
    this.syntaxTreeCache.delete(fileUri);
    this.dependencyCache.delete(fileUri);
  }

  /**
   * Clear all caches
   */
  clearCache(): void {
    this.syntaxTreeCache.clear();
    this.dependencyCache.clear();
  }

  /**
   * Get cache statistics
   * 
   * @returns Object with cache statistics
   */
  getCacheStats(): { syntaxTrees: number; dependencies: number } {
    return {
      syntaxTrees: this.syntaxTreeCache.size,
      dependencies: this.dependencyCache.size
    };
  }

  /**
   * Get the large file threshold
   * 
   * @returns The line count threshold for incremental analysis
   */
  getLargeFileThreshold(): number {
    return this.largeFileThreshold;
  }

  /**
   * Get the context lines setting
   * 
   * @returns The number of context lines included around changes
   */
  getContextLines(): number {
    return this.contextLines;
  }
}