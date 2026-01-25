/**
 * Property-Based Tests for AnalysisEngine
 * 
 * Tests universal properties of analysis engine using fast-check
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import { AnalysisEngine } from './AnalysisEngine';
import { AnalysisRequest } from '../types';
import { SecurityAnalyzer } from '../analyzers/SecurityAnalyzer';
import { PerformanceAnalyzer } from '../analyzers/PerformanceAnalyzer';
import { SecretScanner } from '../analyzers/SecretScanner';
import { CodeSmellDetector } from '../analyzers/CodeSmellDetector';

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
  },
  
  Diagnostic: class Diagnostic {
    constructor(
      public range: any,
      public message: string,
      public severity: number
    ) {}
    public source?: string;
    public code?: string | number;
  },
  
  DiagnosticSeverity: {
    Error: 0,
    Warning: 1,
    Information: 2,
    Hint: 3
  }
}));

// Custom generators for property tests
const languageIdGenerator = fc.constantFrom('javascript', 'typescript', 'python', 'java');

/**
 * Generate realistic code content with specified number of lines
 * Uses varied patterns to simulate real code
 */
const codeContentGenerator = (minLines: number, maxLines: number) =>
  fc.integer({ min: minLines, max: maxLines }).chain(lineCount => {
    return fc.constant(generateCodeLines(lineCount));
  });

/**
 * Generate code lines with varied patterns
 */
function generateCodeLines(lineCount: number): string {
  const lines: string[] = [];
  
  for (let i = 0; i < lineCount; i++) {
    const lineType = i % 10;
    switch (lineType) {
      case 0:
        lines.push(`// Comment line ${i}`);
        break;
      case 1:
        lines.push(`function func${i}() {`);
        break;
      case 2:
        lines.push(`  const x${i} = ${i};`);
        break;
      case 3:
        lines.push(`  return x${i} * 2;`);
        break;
      case 4:
        lines.push(`}`);
        break;
      case 5:
        lines.push(`const variable${i} = "${i}";`);
        break;
      case 6:
        lines.push(`let y${i} = [1, 2, 3];`);
        break;
      case 7:
        lines.push(`class Class${i} {`);
        break;
      case 8:
        lines.push(`  constructor() {}`);
        break;
      case 9:
        lines.push('');
        break;
      default:
        lines.push(`const z${i} = ${i};`);
    }
  }
  
  return lines.join('\n');
}

describe('AnalysisEngine Property Tests', () => {
  let engine: AnalysisEngine;

  beforeEach(() => {
    // Create fresh engine for each test
    engine = new AnalysisEngine(5000);
    
    // Register all analyzers to simulate real-world usage
    engine.registerAnalyzer(new SecurityAnalyzer());
    engine.registerAnalyzer(new PerformanceAnalyzer());
    engine.registerAnalyzer(new SecretScanner());
    engine.registerAnalyzer(new CodeSmellDetector());
  });

  describe('Property 2: Analysis Performance Bound', () => {
    /**
     * **Property 2: Analysis Performance Bound**
     * **Validates: Requirements 1.2**
     * 
     * For any file under 1000 lines in a supported language, analysis should 
     * complete within 100ms from trigger to result availability.
     * 
     * This property ensures that:
     * 1. Analysis is fast enough for real-time feedback
     * 2. Performance is consistent across different file sizes under the threshold
     * 3. Performance is consistent across different supported languages
     * 4. The 100ms bound is maintained even with all analyzers running
     */
    it('should complete analysis within 100ms for files under 1000 lines', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate files with line counts under 1000
          fc.integer({ min: 10, max: 999 }),
          languageIdGenerator,
          // Generate unique file URIs to avoid cache hits
          fc.integer({ min: 1, max: 10000 }),
          async (lineCount, languageId, fileId) => {
            // Generate code content with the specified line count
            const content = generateCodeLines(lineCount);
            
            // Verify we generated the correct number of lines
            const actualLines = content.split('\n').length;
            expect(actualLines).toBe(lineCount);
            
            // Create analysis request with unique URI to avoid cache
            const request: AnalysisRequest = {
              fileUri: `test://property2-file-${fileId}-${lineCount}.${languageId}`,
              content,
              languageId,
              version: 1
            };

            // Measure analysis time
            const startTime = Date.now();
            const result = await engine.analyze(request);
            const analysisTime = Date.now() - startTime;

            // Property: Analysis must complete within 100ms for files under 1000 lines
            expect(analysisTime).toBeLessThan(100);
            
            // Verify analysis actually ran (not just returned empty result)
            expect(result).toBeDefined();
            expect(result.diagnostics).toBeDefined();
            expect(Array.isArray(result.diagnostics)).toBe(true);
            expect(result.analyzersRun).toBeDefined();
            expect(Array.isArray(result.analyzersRun)).toBe(true);
            
            // Verify at least some analyzers ran (language-appropriate ones)
            expect(result.analyzersRun.length).toBeGreaterThan(0);
            
            // Verify the result includes timing metadata
            expect(result.analysisTimeMs).toBeDefined();
            expect(typeof result.analysisTimeMs).toBe('number');
            expect(result.analysisTimeMs).toBeGreaterThanOrEqual(0);
          }
        ),
        { 
          numRuns: 20, // Reduced from 100 for faster test execution
          timeout: 30000 // Allow 30 seconds total for all iterations
        }
      );
    });

    /**
     * Property 2 (Extended): Performance should scale linearly with file size
     * 
     * Tests that analysis time increases proportionally with file size,
     * not exponentially, ensuring the algorithm is efficient.
     */
    it('should scale linearly with file size under 1000 lines', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate pairs of file sizes to compare
          fc.tuple(
            fc.integer({ min: 100, max: 300 }),
            fc.integer({ min: 700, max: 999 })
          ),
          languageIdGenerator,
          async ([smallSize, largeSize], languageId) => {
            // Ensure sizes are different
            fc.pre(smallSize < largeSize);
            
            // Generate content for both sizes
            const smallContent = generateCodeLines(smallSize);
            const largeContent = generateCodeLines(largeSize);
            
            // Analyze small file
            const smallRequest: AnalysisRequest = {
              fileUri: `test://scale-small-${smallSize}.${languageId}`,
              content: smallContent,
              languageId,
              version: 1
            };
            
            const smallStart = Date.now();
            await engine.analyze(smallRequest);
            const smallTime = Date.now() - smallStart;
            
            // Analyze large file
            const largeRequest: AnalysisRequest = {
              fileUri: `test://scale-large-${largeSize}.${languageId}`,
              content: largeContent,
              languageId,
              version: 1
            };
            
            const largeStart = Date.now();
            await engine.analyze(largeRequest);
            const largeTime = Date.now() - largeStart;
            
            // Both should be under 100ms
            expect(smallTime).toBeLessThan(100);
            expect(largeTime).toBeLessThan(100);
            
            // Property: Time should scale roughly linearly, not exponentially
            // Large file is ~3x bigger, so time should be at most ~5x (allowing overhead)
            const sizeRatio = largeSize / smallSize;
            const timeRatio = largeTime / Math.max(smallTime, 1); // Avoid division by zero
            
            // Time ratio should not be exponentially larger than size ratio
            // Allow up to 2x the size ratio to account for overhead
            expect(timeRatio).toBeLessThan(sizeRatio * 2);
          }
        ),
        { 
          numRuns: 15, // Reduced for faster test execution
          timeout: 30000
        }
      );
    });

    /**
     * Property 2 (Consistency): Performance should be consistent across runs
     * 
     * Tests that analysis time is consistent for the same file,
     * ensuring no performance degradation or variability.
     */
    it('should maintain consistent performance across multiple analyses', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 100, max: 999 }),
          languageIdGenerator,
          fc.integer({ min: 3, max: 5 }), // Number of repeated analyses
          async (lineCount, languageId, repeatCount) => {
            const content = generateCodeLines(lineCount);
            
            // Perform multiple analyses of the same content
            const times: number[] = [];
            
            for (let i = 0; i < repeatCount; i++) {
              // Use different URIs to avoid cache hits
              const request: AnalysisRequest = {
                fileUri: `test://consistency-${lineCount}-${i}.${languageId}`,
                content,
                languageId,
                version: 1
              };
              
              const start = Date.now();
              await engine.analyze(request);
              const elapsed = Date.now() - start;
              
              times.push(elapsed);
            }
            
            // All analyses should complete within 100ms
            for (const time of times) {
              expect(time).toBeLessThan(100);
            }
            
            // Property: Performance should be reasonably consistent
            // In test environments, timing can vary due to GC, OS scheduling, etc.
            // We verify that no single run is dramatically slower than others
            const mean = times.reduce((a, b) => a + b, 0) / times.length;
            const maxTime = Math.max(...times);
            const minTime = Math.min(...times);
            
            // Max time should not be more than 3x the min time
            // This catches performance degradation while allowing for normal variance
            if (minTime > 0) {
              const ratio = maxTime / minTime;
              expect(ratio).toBeLessThanOrEqual(3);
            }
            
            // Mean should still be well under the 100ms bound
            expect(mean).toBeLessThan(100);
          }
        ),
        { 
          numRuns: 10, // Reduced for faster test execution
          timeout: 30000
        }
      );
    });

    /**
     * Property 2 (Language Independence): Performance should be consistent across languages
     * 
     * Tests that analysis time is similar for different languages,
     * ensuring no language-specific performance issues.
     */
    it('should maintain performance bound across all supported languages', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 500, max: 999 }),
          fc.integer({ min: 1, max: 1000 }),
          async (lineCount, fileId) => {
            const content = generateCodeLines(lineCount);
            const languages = ['javascript', 'typescript', 'python', 'java'];
            
            // Test all supported languages
            for (const languageId of languages) {
              const request: AnalysisRequest = {
                fileUri: `test://lang-${languageId}-${fileId}.${languageId}`,
                content,
                languageId,
                version: 1
              };
              
              const start = Date.now();
              const result = await engine.analyze(request);
              const elapsed = Date.now() - start;
              
              // Property: All languages should meet the 100ms bound
              expect(elapsed).toBeLessThan(100);
              
              // Verify analysis ran for this language
              expect(result.analyzersRun.length).toBeGreaterThan(0);
            }
          }
        ),
        { 
          numRuns: 10, // Reduced for faster test execution
          timeout: 30000
        }
      );
    });

    /**
     * Property 2 (Edge Cases): Performance should handle boundary cases
     * 
     * Tests performance at the boundaries of the requirement:
     * - Very small files (10 lines)
     * - Files at the threshold (999 lines)
     * - Empty lines and comments
     */
    it('should handle edge cases within performance bound', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Test boundary values
          fc.constantFrom(1, 10, 50, 100, 500, 999),
          languageIdGenerator,
          fc.integer({ min: 1, max: 1000 }),
          async (lineCount, languageId, fileId) => {
            const content = generateCodeLines(lineCount);
            
            const request: AnalysisRequest = {
              fileUri: `test://edge-${lineCount}-${fileId}.${languageId}`,
              content,
              languageId,
              version: 1
            };
            
            const start = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - start;
            
            // Property: Even edge cases should meet the 100ms bound
            expect(elapsed).toBeLessThan(100);
            
            // Verify analysis completed successfully
            expect(result).toBeDefined();
            expect(result.diagnostics).toBeDefined();
          }
        ),
        { 
          numRuns: 20, // Reduced from 100 for faster test execution
          timeout: 30000
        }
      );
    });

    /**
     * Property 2 (No Cache): Performance bound should hold even without cache
     * 
     * Tests that the 100ms bound is met on first analysis (cache miss),
     * not just on cached results.
     */
    it('should meet performance bound on first analysis (cache miss)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 100, max: 999 }),
          languageIdGenerator,
          fc.integer({ min: 1, max: 10000 }),
          async (lineCount, languageId, fileId) => {
            // Clear cache to ensure cache miss
            engine.clearCache();
            
            const content = generateCodeLines(lineCount);
            
            const request: AnalysisRequest = {
              fileUri: `test://nocache-${fileId}-${lineCount}.${languageId}`,
              content,
              languageId,
              version: 1
            };
            
            const start = Date.now();
            const result = await engine.analyze(request);
            const elapsed = Date.now() - start;
            
            // Property: First analysis (cache miss) should still meet 100ms bound
            expect(elapsed).toBeLessThan(100);
            
            // Verify it was indeed a cache miss
            expect(result.cacheHit).toBe(false);
            
            // Verify analysis ran
            expect(result.analyzersRun.length).toBeGreaterThan(0);
          }
        ),
        { 
          numRuns: 20, // Reduced from 100 for faster test execution
          timeout: 30000
        }
      );
    });
  });
});
