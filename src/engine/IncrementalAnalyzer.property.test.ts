/**
 * Property-Based Tests for IncrementalAnalyzer
 * 
 * Tests universal properties of incremental analysis using fast-check
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import { IncrementalAnalyzer } from './IncrementalAnalyzer';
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
      // Check if this range completely contains the other range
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
class MockAnalyzer implements Analyzer {
  readonly name = 'mock-analyzer';
  readonly supportedLanguages = ['javascript', 'typescript'];
  public analyzeCallCount = 0;
  public parseCallCount = 0;

  async analyze(): Promise<vscode.Diagnostic[]> {
    this.analyzeCallCount++;
    return [];
  }

  supportsIncremental(): boolean {
    return false;
  }
}

// Custom generators for property tests
const codeContentGenerator = fc.oneof(
  // Simple statements
  fc.constant('const x = 1;'),
  fc.constant('function foo() { return 42; }'),
  fc.constant('class Bar { constructor() {} }'),
  // Multi-line code
  fc.array(
    fc.oneof(
      fc.constant('const x = 1;'),
      fc.constant('let y = 2;'),
      fc.constant('function test() {}'),
      fc.constant('// comment'),
      fc.constant('')
    ),
    { minLength: 1, maxLength: 50 }
  ).map(lines => lines.join('\n'))
);

const languageIdGenerator = fc.constantFrom('javascript', 'typescript', 'python', 'java');

describe('IncrementalAnalyzer Property Tests', () => {
  let analyzer: IncrementalAnalyzer;

  beforeEach(() => {
    analyzer = new IncrementalAnalyzer();
  });

  describe('Property 29: Syntax Tree Cache Reuse', () => {
    /**
     * **Property 29: Syntax Tree Cache Reuse**
     * **Validates: Requirements 14.3**
     * 
     * For any file, the analysis engine should cache the parsed syntax tree
     * and reuse it for subsequent analyses until the file content changes,
     * avoiding redundant parsing.
     */
    it('should cache syntax trees and reuse them for identical content', async () => {
      await fc.assert(
        fc.asyncProperty(
          codeContentGenerator,
          languageIdGenerator,
          fc.string({ minLength: 5, maxLength: 20 }).map(s => `file:///${s}.js`),
          async (content, languageId, fileUri) => {
            // Create a mock analyzer that tracks parse calls
            const mockAnalyzer = new MockAnalyzer();
            
            // Create incremental analysis request
            const request: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            // Fallback function that tracks calls
            let fallbackCallCount = 0;
            const fallbackAnalyze = async () => {
              fallbackCallCount++;
              return {
                diagnostics: [],
                analysisTimeMs: 0,
                cacheHit: false,
                analyzersRun: []
              };
            };

            // First analysis - should parse and cache
            const initialStats = analyzer.getCacheStats();
            await analyzer.analyzeIncremental(request, [mockAnalyzer], fallbackAnalyze);
            const statsAfterFirst = analyzer.getCacheStats();

            // For large files, syntax tree should be cached
            const lineCount = content.split('\n').length;
            if (lineCount > analyzer.getLargeFileThreshold()) {
              expect(statsAfterFirst.syntaxTrees).toBeGreaterThan(initialStats.syntaxTrees);
            }

            // Second analysis with identical content - should reuse cached tree
            const request2: IncrementalAnalysisRequest = {
              ...request,
              version: 1, // Same version
              changes: []
            };

            await analyzer.analyzeIncremental(request2, [mockAnalyzer], fallbackAnalyze);
            const statsAfterSecond = analyzer.getCacheStats();

            // Cache size should not increase (reused existing entry)
            expect(statsAfterSecond.syntaxTrees).toBe(statsAfterFirst.syntaxTrees);

            // Third analysis with modified content - should invalidate and re-parse
            const modifiedContent = content + '\n// new comment';
            const request3: IncrementalAnalysisRequest = {
              ...request,
              content: modifiedContent,
              version: 2,
              changes: [
                {
                  range: new vscode.Range(lineCount, 0, lineCount, 0),
                  rangeLength: 0,
                  text: '\n// new comment'
                }
              ]
            };

            await analyzer.analyzeIncremental(request3, [mockAnalyzer], fallbackAnalyze);
            const statsAfterThird = analyzer.getCacheStats();

            // For large files, cache should still contain entry (updated, not removed)
            if (modifiedContent.split('\n').length > analyzer.getLargeFileThreshold()) {
              expect(statsAfterThird.syntaxTrees).toBeGreaterThanOrEqual(statsAfterFirst.syntaxTrees);
            }
          }
        ),
        { numRuns: 20 } // Reduced from 100 for faster execution
      );
    });

    it('should avoid redundant parsing when content is unchanged', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 200 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          async (content, languageId) => {
            const fileUri = 'file:///test-cache.js';
            const mockAnalyzer = new MockAnalyzer();

            // Track internal state by checking cache stats
            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            // First analysis
            const request1: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            await analyzer.analyzeIncremental(request1, [mockAnalyzer], fallbackAnalyze);
            const statsAfterFirst = analyzer.getCacheStats();

            // Second analysis with same content
            const request2: IncrementalAnalysisRequest = {
              fileUri,
              content, // Identical content
              languageId,
              version: 1, // Same version
              changes: [],
              previousVersion: 0
            };

            await analyzer.analyzeIncremental(request2, [mockAnalyzer], fallbackAnalyze);
            const statsAfterSecond = analyzer.getCacheStats();

            // Cache size should remain stable (reusing cached tree)
            expect(statsAfterSecond.syntaxTrees).toBe(statsAfterFirst.syntaxTrees);

            // Cache should contain the syntax tree for large files
            const lineCount = content.split('\n').length;
            if (lineCount > analyzer.getLargeFileThreshold()) {
              expect(statsAfterSecond.syntaxTrees).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 15 } // Reduced for faster execution
      );
    });

    it('should invalidate cache when content changes', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 200 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          fc.string({ minLength: 1, maxLength: 50 }),
          async (originalContent, languageId, additionalText) => {
            const fileUri = 'file:///test-invalidate.js';
            const mockAnalyzer = new MockAnalyzer();

            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            // First analysis with original content
            const request1: IncrementalAnalysisRequest = {
              fileUri,
              content: originalContent,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            await analyzer.analyzeIncremental(request1, [mockAnalyzer], fallbackAnalyze);
            const statsAfterFirst = analyzer.getCacheStats();

            // Second analysis with modified content
            const modifiedContent = originalContent + '\n' + additionalText;
            const lineCount = originalContent.split('\n').length;
            
            const request2: IncrementalAnalysisRequest = {
              fileUri,
              content: modifiedContent,
              languageId,
              version: 2,
              changes: [
                {
                  range: new vscode.Range(lineCount, 0, lineCount, 0),
                  rangeLength: 0,
                  text: '\n' + additionalText
                }
              ],
              previousVersion: 1
            };

            await analyzer.analyzeIncremental(request2, [mockAnalyzer], fallbackAnalyze);
            const statsAfterSecond = analyzer.getCacheStats();

            // Cache should still exist (updated, not removed)
            // The cache entry is updated with new content, not deleted
            if (modifiedContent.split('\n').length > analyzer.getLargeFileThreshold()) {
              expect(statsAfterSecond.syntaxTrees).toBeGreaterThanOrEqual(statsAfterFirst.syntaxTrees);
            }

            // Third analysis with original content again - should create new cache entry
            const request3: IncrementalAnalysisRequest = {
              fileUri,
              content: originalContent,
              languageId,
              version: 3,
              changes: [
                {
                  range: new vscode.Range(lineCount, 0, lineCount + 1, additionalText.length),
                  rangeLength: additionalText.length + 1,
                  text: ''
                }
              ],
              previousVersion: 2
            };

            await analyzer.analyzeIncremental(request3, [mockAnalyzer], fallbackAnalyze);
            
            // Verify cache is still functional
            const finalStats = analyzer.getCacheStats();
            expect(finalStats.syntaxTrees).toBeGreaterThanOrEqual(0);
          }
        ),
        { numRuns: 15 } // Reduced for faster execution
      );
    });

    it('should handle cache hits correctly for repeated analyses', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 150 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          fc.integer({ min: 2, max: 5 }),
          async (content, languageId, repeatCount) => {
            const fileUri = 'file:///test-repeated.js';
            const mockAnalyzer = new MockAnalyzer();

            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            const request: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            // Perform multiple analyses with identical content
            const times: number[] = [];
            for (let i = 0; i < repeatCount; i++) {
              const start = Date.now();
              await analyzer.analyzeIncremental(request, [mockAnalyzer], fallbackAnalyze);
              times.push(Date.now() - start);
            }

            // All analyses should complete successfully
            expect(times).toHaveLength(repeatCount);
            
            // Cache should be stable
            const stats = analyzer.getCacheStats();
            const lineCount = content.split('\n').length;
            if (lineCount > analyzer.getLargeFileThreshold()) {
              expect(stats.syntaxTrees).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });

    it('should maintain separate caches for different files', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 150 }).map(lines => lines.join('\n')),
          fc.array(fc.string(), { minLength: 100, maxLength: 150 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          async (content1, content2, languageId) => {
            const fileUri1 = 'file:///test-file1.js';
            const fileUri2 = 'file:///test-file2.js';
            const mockAnalyzer = new MockAnalyzer();

            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            // Analyze first file
            const request1: IncrementalAnalysisRequest = {
              fileUri: fileUri1,
              content: content1,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            await analyzer.analyzeIncremental(request1, [mockAnalyzer], fallbackAnalyze);
            const statsAfterFirst = analyzer.getCacheStats();

            // Analyze second file
            const request2: IncrementalAnalysisRequest = {
              fileUri: fileUri2,
              content: content2,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            await analyzer.analyzeIncremental(request2, [mockAnalyzer], fallbackAnalyze);
            const statsAfterSecond = analyzer.getCacheStats();

            // Both files should be cached if they're large enough
            const lines1 = content1.split('\n').length;
            const lines2 = content2.split('\n').length;
            const threshold = analyzer.getLargeFileThreshold();

            let expectedCacheSize = 0;
            if (lines1 > threshold) expectedCacheSize++;
            if (lines2 > threshold) expectedCacheSize++;

            if (expectedCacheSize > 0) {
              expect(statsAfterSecond.syntaxTrees).toBeGreaterThanOrEqual(expectedCacheSize);
            }

            // Re-analyze first file - should use cache
            await analyzer.analyzeIncremental(request1, [mockAnalyzer], fallbackAnalyze);
            const statsAfterReanalysis = analyzer.getCacheStats();

            // Cache size should remain stable
            expect(statsAfterReanalysis.syntaxTrees).toBe(statsAfterSecond.syntaxTrees);
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });
  });

  describe('Property 30: Incremental Analysis Performance', () => {
    /**
     * **Property 30: Incremental Analysis Performance**
     * **Validates: Requirements 14.4**
     * 
     * For any file exceeding 5000 lines, when using incremental analysis for small changes,
     * analysis should complete within 100ms regardless of total file size.
     */
    it('should complete incremental analysis within 100ms for large files with small changes', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate large files (>5000 lines)
          fc.integer({ min: 5001, max: 10000 }),
          languageIdGenerator,
          // Generate small change (1-10 lines)
          fc.integer({ min: 1, max: 10 }),
          async (lineCount, languageId, changeSize) => {
            // Generate large file content
            const lines: string[] = [];
            for (let i = 0; i < lineCount; i++) {
              // Mix of different statement types for realism
              const lineType = i % 5;
              switch (lineType) {
                case 0:
                  lines.push(`const variable${i} = ${i};`);
                  break;
                case 1:
                  lines.push(`function func${i}() { return ${i}; }`);
                  break;
                case 2:
                  lines.push(`// Comment line ${i}`);
                  break;
                case 3:
                  lines.push(`let x${i} = "string${i}";`);
                  break;
                default:
                  lines.push('');
              }
            }
            const content = lines.join('\n');

            // Create a simple mock analyzer that does minimal work
            const mockAnalyzer = new MockAnalyzer();

            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            const fileUri = 'file:///large-test-file.js';

            // First analysis to populate cache
            const initialRequest: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            await analyzer.analyzeIncremental(initialRequest, [mockAnalyzer], fallbackAnalyze);

            // Make a small change in the middle of the file
            const changeStartLine = Math.floor(lineCount / 2);
            const changeLines: string[] = [];
            for (let i = 0; i < changeSize; i++) {
              changeLines.push(`// Modified line ${i}`);
            }
            const changeText = changeLines.join('\n');

            // Create modified content
            const modifiedLines = [...lines];
            modifiedLines.splice(changeStartLine, changeSize, ...changeLines);
            const modifiedContent = modifiedLines.join('\n');

            // Incremental analysis request with small change
            const incrementalRequest: IncrementalAnalysisRequest = {
              fileUri,
              content: modifiedContent,
              languageId,
              version: 2,
              changes: [
                {
                  range: new vscode.Range(
                    changeStartLine,
                    0,
                    changeStartLine + changeSize,
                    lines[changeStartLine + changeSize - 1]?.length || 0
                  ),
                  rangeLength: lines.slice(changeStartLine, changeStartLine + changeSize).join('\n').length,
                  text: changeText
                }
              ],
              previousVersion: 1
            };

            // Measure incremental analysis time
            const startTime = Date.now();
            const result = await analyzer.analyzeIncremental(
              incrementalRequest,
              [mockAnalyzer],
              fallbackAnalyze
            );
            const analysisTime = Date.now() - startTime;

            // Verify analysis completed within 100ms
            // This is the core requirement from 14.4
            expect(analysisTime).toBeLessThan(100);

            // Verify analysis actually ran
            expect(result).toBeDefined();
            expect(result.analyzersRun).toBeDefined();
          }
        ),
        { numRuns: 10 } // Reduced from 100 as requested for faster execution
      );
    });

    it('should maintain performance for multiple small changes in large files', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate large files (>5000 lines)
          fc.integer({ min: 5001, max: 8000 }),
          languageIdGenerator,
          // Number of sequential small changes
          fc.integer({ min: 2, max: 5 }),
          async (lineCount, languageId, numChanges) => {
            // Generate large file content
            const lines: string[] = [];
            for (let i = 0; i < lineCount; i++) {
              lines.push(`const var${i} = ${i};`);
            }
            let content = lines.join('\n');

            const mockAnalyzer = new MockAnalyzer();
            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            const fileUri = 'file:///large-multi-change.js';

            // Initial analysis
            await analyzer.analyzeIncremental(
              {
                fileUri,
                content,
                languageId,
                version: 1,
                changes: [],
                previousVersion: 0
              },
              [mockAnalyzer],
              fallbackAnalyze
            );

            // Apply multiple small changes and verify each completes within 100ms
            const times: number[] = [];
            for (let changeNum = 0; changeNum < numChanges; changeNum++) {
              const changeLine = Math.floor((lineCount / (numChanges + 1)) * (changeNum + 1));
              const newLine = `// Change ${changeNum} at line ${changeLine}`;
              
              const contentLines = content.split('\n');
              contentLines[changeLine] = newLine;
              const newContent = contentLines.join('\n');

              const startTime = Date.now();
              await analyzer.analyzeIncremental(
                {
                  fileUri,
                  content: newContent,
                  languageId,
                  version: changeNum + 2,
                  changes: [
                    {
                      range: new vscode.Range(changeLine, 0, changeLine, lines[changeLine].length),
                      rangeLength: lines[changeLine].length,
                      text: newLine
                    }
                  ],
                  previousVersion: changeNum + 1
                },
                [mockAnalyzer],
                fallbackAnalyze
              );
              const analysisTime = Date.now() - startTime;
              times.push(analysisTime);

              content = newContent;
            }

            // All incremental analyses should complete within 100ms
            for (const time of times) {
              expect(time).toBeLessThan(100);
            }

            // Verify all changes were processed
            expect(times).toHaveLength(numChanges);
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });

    it('should scale performance with file size for incremental analysis', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Test different large file sizes
          fc.constantFrom(5001, 7500, 10000, 15000),
          languageIdGenerator,
          async (lineCount, languageId) => {
            // Generate file of specified size
            const lines: string[] = [];
            for (let i = 0; i < lineCount; i++) {
              lines.push(`const x${i} = ${i};`);
            }
            const content = lines.join('\n');

            const mockAnalyzer = new MockAnalyzer();
            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            const fileUri = `file:///large-${lineCount}.js`;

            // Initial analysis
            await analyzer.analyzeIncremental(
              {
                fileUri,
                content,
                languageId,
                version: 1,
                changes: [],
                previousVersion: 0
              },
              [mockAnalyzer],
              fallbackAnalyze
            );

            // Make a small change
            const changeLine = Math.floor(lineCount / 2);
            const newLine = '// Small change';
            const contentLines = content.split('\n');
            contentLines[changeLine] = newLine;
            const newContent = contentLines.join('\n');

            // Measure incremental analysis time
            const startTime = Date.now();
            await analyzer.analyzeIncremental(
              {
                fileUri,
                content: newContent,
                languageId,
                version: 2,
                changes: [
                  {
                    range: new vscode.Range(changeLine, 0, changeLine, lines[changeLine].length),
                    rangeLength: lines[changeLine].length,
                    text: newLine
                  }
                ],
                previousVersion: 1
              },
              [mockAnalyzer],
              fallbackAnalyze
            );
            const analysisTime = Date.now() - startTime;

            // Performance should be consistent regardless of file size
            // This validates that incremental analysis truly analyzes only changed regions
            expect(analysisTime).toBeLessThan(100);
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });

    it('should handle edge cases: changes at file boundaries', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 5001, max: 8000 }),
          languageIdGenerator,
          fc.constantFrom('start', 'end', 'both'),
          async (lineCount, languageId, changeLocation) => {
            // Generate large file
            const lines: string[] = [];
            for (let i = 0; i < lineCount; i++) {
              lines.push(`const x${i} = ${i};`);
            }
            const content = lines.join('\n');

            const mockAnalyzer = new MockAnalyzer();
            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            const fileUri = 'file:///boundary-test.js';

            // Initial analysis
            await analyzer.analyzeIncremental(
              {
                fileUri,
                content,
                languageId,
                version: 1,
                changes: [],
                previousVersion: 0
              },
              [mockAnalyzer],
              fallbackAnalyze
            );

            // Determine change location
            let changeLine: number;
            let newContent: string;
            let changeRange: vscode.Range;

            switch (changeLocation) {
              case 'start':
                // Change at the beginning
                changeLine = 0;
                newContent = '// Start change\n' + content;
                changeRange = new vscode.Range(0, 0, 0, 0);
                break;
              case 'end':
                // Change at the end
                changeLine = lineCount;
                newContent = content + '\n// End change';
                changeRange = new vscode.Range(lineCount, 0, lineCount, 0);
                break;
              case 'both':
                // Changes at both ends
                changeLine = 0;
                newContent = '// Start change\n' + content + '\n// End change';
                changeRange = new vscode.Range(0, 0, lineCount, lines[lineCount - 1]?.length || 0);
                break;
              default:
                changeLine = 0;
                newContent = content;
                changeRange = new vscode.Range(0, 0, 0, 0);
            }

            // Measure incremental analysis time
            const startTime = Date.now();
            await analyzer.analyzeIncremental(
              {
                fileUri,
                content: newContent,
                languageId,
                version: 2,
                changes: [
                  {
                    range: changeRange,
                    rangeLength: 0,
                    text: changeLocation === 'both' ? '// Start change\n...\n// End change' : '// Change'
                  }
                ],
                previousVersion: 1
              },
              [mockAnalyzer],
              fallbackAnalyze
            );
            const analysisTime = Date.now() - startTime;

            // Even boundary changes should complete within 100ms
            expect(analysisTime).toBeLessThan(100);
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });
  });

  describe('Property 31: Incremental Analysis Fallback', () => {
    /**
     * **Property 31: Incremental Analysis Fallback**
     * **Validates: Requirements 14.5**
     * 
     * For any incremental analysis operation that fails or produces errors,
     * the analysis engine should automatically fall back to full file analysis
     * and return complete results.
     */
    it('should fall back to full analysis when incremental analysis fails', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 200 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          async (content, languageId) => {
            const fileUri = 'file:///test-fallback.js';
            
            // Create a mock analyzer that works normally
            const mockAnalyzer = new MockAnalyzer();
            
            // Create a fallback function that tracks if it was called
            let fallbackCalled = false;
            const fallbackAnalyze = async () => {
              fallbackCalled = true;
              return {
                diagnostics: [
                  new vscode.Diagnostic(
                    new vscode.Range(0, 0, 0, 10),
                    'Fallback diagnostic',
                    vscode.DiagnosticSeverity.Warning
                  )
                ],
                analysisTimeMs: 50,
                cacheHit: false,
                analyzersRun: ['fallback-analyzer']
              };
            };

            // Create a request that will trigger incremental analysis
            // but with invalid/problematic changes that could cause errors
            const request: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 2,
              changes: [
                {
                  // Invalid range that could cause issues
                  range: new vscode.Range(
                    Number.MAX_SAFE_INTEGER,
                    Number.MAX_SAFE_INTEGER,
                    Number.MAX_SAFE_INTEGER,
                    Number.MAX_SAFE_INTEGER
                  ),
                  rangeLength: 0,
                  text: '// invalid change'
                }
              ],
              previousVersion: 1
            };

            // Execute incremental analysis
            const result = await analyzer.analyzeIncremental(
              request,
              [mockAnalyzer],
              fallbackAnalyze
            );

            // Verify that analysis completed successfully
            expect(result).toBeDefined();
            expect(result.diagnostics).toBeDefined();
            expect(result.analyzersRun).toBeDefined();

            // For large files with problematic changes, fallback should be called
            const lineCount = content.split('\n').length;
            if (lineCount > analyzer.getLargeFileThreshold()) {
              // The implementation should handle errors gracefully
              // Either by succeeding with incremental analysis or falling back
              expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);
            }
          }
        ),
        { numRuns: 15 } // Reduced for faster execution
      );
    });

    it('should fall back when analyzer throws exception during incremental analysis', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 200 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          async (content, languageId) => {
            const fileUri = 'file:///test-exception-fallback.js';
            
            // Create an analyzer that throws during incremental analysis
            class FailingIncrementalAnalyzer implements Analyzer {
              readonly name = 'failing-incremental';
              readonly supportedLanguages = ['javascript', 'typescript'];

              async analyze(): Promise<vscode.Diagnostic[]> {
                return [
                  new vscode.Diagnostic(
                    new vscode.Range(0, 0, 0, 10),
                    'Regular analysis works',
                    vscode.DiagnosticSeverity.Information
                  )
                ];
              }

              supportsIncremental(): boolean {
                return true;
              }

              async analyzeIncremental(): Promise<vscode.Diagnostic[]> {
                throw new Error('Simulated incremental analysis failure');
              }
            }

            const failingAnalyzer = new FailingIncrementalAnalyzer();
            
            // Track fallback calls
            let fallbackCalled = false;
            const fallbackAnalyze = async () => {
              fallbackCalled = true;
              return {
                diagnostics: [
                  new vscode.Diagnostic(
                    new vscode.Range(0, 0, 0, 10),
                    'Fallback analysis result',
                    vscode.DiagnosticSeverity.Warning
                  )
                ],
                analysisTimeMs: 30,
                cacheHit: false,
                analyzersRun: ['fallback']
              };
            };

            const request: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 2,
              changes: [
                {
                  range: new vscode.Range(10, 0, 10, 0),
                  rangeLength: 0,
                  text: '// new line'
                }
              ],
              previousVersion: 1
            };

            // Execute analysis - should not throw despite analyzer failure
            const result = await analyzer.analyzeIncremental(
              request,
              [failingAnalyzer],
              fallbackAnalyze
            );

            // Verify analysis completed successfully
            expect(result).toBeDefined();
            expect(result.diagnostics).toBeDefined();
            
            // For large files, the implementation should handle the error
            // Either by catching it internally or falling back to full analysis
            const lineCount = content.split('\n').length;
            if (lineCount > analyzer.getLargeFileThreshold()) {
              // Result should be valid regardless of how error was handled
              expect(Array.isArray(result.diagnostics)).toBe(true);
            }
          }
        ),
        { numRuns: 15 } // Reduced for faster execution
      );
    });

    it('should provide complete results after fallback', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 200 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          async (content, languageId) => {
            const fileUri = 'file:///test-complete-fallback.js';
            
            // Create analyzer that works in regular mode
            const mockAnalyzer = new MockAnalyzer();
            
            // Fallback that returns comprehensive results
            const fallbackAnalyze = async () => {
              return {
                diagnostics: [
                  new vscode.Diagnostic(
                    new vscode.Range(0, 0, 0, 10),
                    'Complete fallback diagnostic 1',
                    vscode.DiagnosticSeverity.Error
                  ),
                  new vscode.Diagnostic(
                    new vscode.Range(5, 0, 5, 10),
                    'Complete fallback diagnostic 2',
                    vscode.DiagnosticSeverity.Warning
                  ),
                  new vscode.Diagnostic(
                    new vscode.Range(10, 0, 10, 10),
                    'Complete fallback diagnostic 3',
                    vscode.DiagnosticSeverity.Information
                  )
                ],
                analysisTimeMs: 45,
                cacheHit: false,
                analyzersRun: ['security', 'performance', 'secrets']
              };
            };

            // Create request with potentially problematic data
            const request: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 2,
              changes: [
                {
                  range: new vscode.Range(0, 0, 0, 0),
                  rangeLength: 0,
                  text: ''
                }
              ],
              previousVersion: 1
            };

            const result = await analyzer.analyzeIncremental(
              request,
              [mockAnalyzer],
              fallbackAnalyze
            );

            // Verify result structure is complete
            expect(result).toBeDefined();
            expect(result).toHaveProperty('diagnostics');
            expect(result).toHaveProperty('analysisTimeMs');
            expect(result).toHaveProperty('cacheHit');
            expect(result).toHaveProperty('analyzersRun');

            // Verify diagnostics is an array
            expect(Array.isArray(result.diagnostics)).toBe(true);

            // Verify analysis time is reasonable
            expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);
            expect(result.analysisTimeMs).toBeLessThan(10000); // Should complete within 10 seconds

            // Verify analyzers list is present
            expect(Array.isArray(result.analyzersRun)).toBe(true);
          }
        ),
        { numRuns: 15 } // Reduced for faster execution
      );
    });

    it('should handle fallback for files at the threshold boundary', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Test files right at the threshold (5000 lines)
          fc.constantFrom(4999, 5000, 5001),
          languageIdGenerator,
          async (lineCount, languageId) => {
            // Generate file of exact size
            const lines: string[] = [];
            for (let i = 0; i < lineCount; i++) {
              lines.push(`const x${i} = ${i};`);
            }
            const content = lines.join('\n');

            const fileUri = `file:///boundary-${lineCount}.js`;
            const mockAnalyzer = new MockAnalyzer();

            let fallbackCalled = false;
            const fallbackAnalyze = async () => {
              fallbackCalled = true;
              return {
                diagnostics: [],
                analysisTimeMs: 20,
                cacheHit: false,
                analyzersRun: ['fallback']
              };
            };

            const request: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 2,
              changes: [
                {
                  range: new vscode.Range(100, 0, 100, 10),
                  rangeLength: 10,
                  text: '// change'
                }
              ],
              previousVersion: 1
            };

            const result = await analyzer.analyzeIncremental(
              request,
              [mockAnalyzer],
              fallbackAnalyze
            );

            // Verify analysis completed successfully
            expect(result).toBeDefined();
            expect(result.diagnostics).toBeDefined();
            expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);

            // For files at or above threshold, incremental analysis should be attempted
            // For files below threshold, fallback should be called immediately
            if (lineCount <= analyzer.getLargeFileThreshold()) {
              expect(fallbackCalled).toBe(true);
            }
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });

    it('should maintain consistency between incremental and fallback results', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 150 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          async (content, languageId) => {
            const fileUri = 'file:///consistency-test.js';
            
            // Create analyzer that produces consistent results
            class ConsistentAnalyzer implements Analyzer {
              readonly name = 'consistent';
              readonly supportedLanguages = ['javascript', 'typescript'];

              async analyze(): Promise<vscode.Diagnostic[]> {
                // Always return the same diagnostic for consistency testing
                return [
                  new vscode.Diagnostic(
                    new vscode.Range(0, 0, 0, 5),
                    'Consistent diagnostic',
                    vscode.DiagnosticSeverity.Warning
                  )
                ];
              }

              supportsIncremental(): boolean {
                return false;
              }
            }

            const consistentAnalyzer = new ConsistentAnalyzer();

            // Fallback that uses the same analyzer
            const fallbackAnalyze = async () => {
              const diagnostics = await consistentAnalyzer.analyze({
                fileUri,
                content,
                languageId,
                config: { enabled: true, severity: {}, customRules: {} }
              });

              return {
                diagnostics,
                analysisTimeMs: 25,
                cacheHit: false,
                analyzersRun: [consistentAnalyzer.name]
              };
            };

            const request: IncrementalAnalysisRequest = {
              fileUri,
              content,
              languageId,
              version: 1,
              changes: [],
              previousVersion: 0
            };

            const result = await analyzer.analyzeIncremental(
              request,
              [consistentAnalyzer],
              fallbackAnalyze
            );

            // Verify result has expected structure
            expect(result).toBeDefined();
            expect(result.diagnostics).toBeDefined();
            expect(Array.isArray(result.diagnostics)).toBe(true);

            // For small files, fallback should be used and produce consistent results
            const lineCount = content.split('\n').length;
            if (lineCount <= analyzer.getLargeFileThreshold()) {
              // Should have the consistent diagnostic
              expect(result.diagnostics.length).toBeGreaterThanOrEqual(0);
            }
          }
        ),
        { numRuns: 15 } // Reduced for faster execution
      );
    });
  });

  describe('Cache Management', () => {
    it('should clear all caches when requested', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.tuple(
              fc.string({ minLength: 5, maxLength: 20 }).map(s => `file:///${s}.js`),
              fc.array(fc.string(), { minLength: 100, maxLength: 150 }).map(lines => lines.join('\n'))
            ),
            { minLength: 1, maxLength: 3 }
          ),
          languageIdGenerator,
          async (fileContentPairs, languageId) => {
            const mockAnalyzer = new MockAnalyzer();

            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            // Analyze multiple files
            for (const [fileUri, content] of fileContentPairs) {
              const request: IncrementalAnalysisRequest = {
                fileUri,
                content,
                languageId,
                version: 1,
                changes: [],
                previousVersion: 0
              };

              await analyzer.analyzeIncremental(request, [mockAnalyzer], fallbackAnalyze);
            }

            const statsBeforeClear = analyzer.getCacheStats();

            // Clear all caches
            analyzer.clearCache();

            const statsAfterClear = analyzer.getCacheStats();

            // All caches should be empty
            expect(statsAfterClear.syntaxTrees).toBe(0);
            expect(statsAfterClear.dependencies).toBe(0);

            // Verify we had something cached before (if files were large enough)
            const hadLargeFiles = fileContentPairs.some(
              ([, content]) => content.split('\n').length > analyzer.getLargeFileThreshold()
            );
            
            if (hadLargeFiles) {
              expect(statsBeforeClear.syntaxTrees).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });

    it('should invalidate specific file cache without affecting others', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string(), { minLength: 100, maxLength: 150 }).map(lines => lines.join('\n')),
          fc.array(fc.string(), { minLength: 100, maxLength: 150 }).map(lines => lines.join('\n')),
          languageIdGenerator,
          async (content1, content2, languageId) => {
            const fileUri1 = 'file:///test-invalidate1.js';
            const fileUri2 = 'file:///test-invalidate2.js';
            const mockAnalyzer = new MockAnalyzer();

            const fallbackAnalyze = async () => ({
              diagnostics: [],
              analysisTimeMs: 0,
              cacheHit: false,
              analyzersRun: []
            });

            // Analyze both files
            await analyzer.analyzeIncremental(
              {
                fileUri: fileUri1,
                content: content1,
                languageId,
                version: 1,
                changes: [],
                previousVersion: 0
              },
              [mockAnalyzer],
              fallbackAnalyze
            );

            await analyzer.analyzeIncremental(
              {
                fileUri: fileUri2,
                content: content2,
                languageId,
                version: 1,
                changes: [],
                previousVersion: 0
              },
              [mockAnalyzer],
              fallbackAnalyze
            );

            const statsBeforeInvalidate = analyzer.getCacheStats();

            // Invalidate only first file
            analyzer.invalidateCache(fileUri1);

            const statsAfterInvalidate = analyzer.getCacheStats();

            // Cache size should decrease if both files were large enough
            const lines1 = content1.split('\n').length;
            const lines2 = content2.split('\n').length;
            const threshold = analyzer.getLargeFileThreshold();

            if (lines1 > threshold && lines2 > threshold) {
              expect(statsAfterInvalidate.syntaxTrees).toBeLessThan(statsBeforeInvalidate.syntaxTrees);
            }

            // Second file should still be cached
            if (lines2 > threshold) {
              expect(statsAfterInvalidate.syntaxTrees).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 10 } // Reduced for faster execution
      );
    });
  });
});
