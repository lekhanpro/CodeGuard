/**
 * Tests for HoverProvider
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HoverProvider } from './HoverProvider';
import { DiagnosticManager } from '../diagnostics/DiagnosticManager';
import * as vscode from 'vscode';
import fc from 'fast-check';

// Mock VSCode API
vi.mock('vscode', () => {
  const mockDiagnosticCollection = {
    set: vi.fn(),
    delete: vi.fn(),
    clear: vi.fn(),
    forEach: vi.fn(),
    get: vi.fn(() => []),
    has: vi.fn(),
    dispose: vi.fn(),
  };

  return {
    languages: {
      createDiagnosticCollection: vi.fn(() => mockDiagnosticCollection),
    },
    Uri: {
      file: vi.fn((path: string) => ({ 
        fsPath: path, 
        toString: () => path,
        scheme: 'file',
        authority: '',
        path: path,
        query: '',
        fragment: '',
        with: vi.fn(),
        toJSON: vi.fn(),
      })),
      parse: vi.fn((path: string) => ({ 
        fsPath: path, 
        toString: () => path,
        scheme: 'file',
        authority: '',
        path: path,
        query: '',
        fragment: '',
        with: vi.fn(),
        toJSON: vi.fn(),
      })),
    },
    Position: class Position {
      constructor(public line: number, public character: number) {}
      isAfter() { return false; }
      isAfterOrEqual() { return false; }
      isBefore() { return false; }
      isBeforeOrEqual() { return false; }
      isEqual() { return false; }
      compareTo() { return 0; }
      translate() { return this; }
      with() { return this; }
    },
    Range: class Range {
      constructor(
        public start: vscode.Position,
        public end: vscode.Position
      ) {}
      contains(positionOrRange: vscode.Position | vscode.Range): boolean {
        if (positionOrRange instanceof Position) {
          const pos = positionOrRange;
          return (
            pos.line >= this.start.line &&
            pos.line <= this.end.line &&
            (pos.line !== this.start.line || pos.character >= this.start.character) &&
            (pos.line !== this.end.line || pos.character <= this.end.character)
          );
        }
        return false;
      }
      intersection() { return undefined; }
      union() { return this; }
      isEmpty: false;
      isSingleLine: false;
      isEqual() { return false; }
      with() { return this; }
    },
    DiagnosticSeverity: {
      Error: 0,
      Warning: 1,
      Information: 2,
      Hint: 3,
    },
    Hover: class Hover {
      constructor(
        public contents: vscode.MarkdownString | vscode.MarkdownString[],
        public range?: vscode.Range
      ) {}
    },
    MarkdownString: class MarkdownString {
      value: string = '';
      isTrusted?: boolean;
      supportHtml?: boolean;
      supportThemeIcons?: boolean;
      baseUri?: vscode.Uri;

      constructor(value?: string) {
        if (value) {
          this.value = value;
        }
      }

      appendText(value: string): vscode.MarkdownString {
        this.value += value;
        return this;
      }

      appendMarkdown(value: string): vscode.MarkdownString {
        this.value += value;
        return this;
      }

      appendCodeblock(value: string, language?: string): vscode.MarkdownString {
        this.value += `\`\`\`${language || ''}\n${value}\n\`\`\`\n`;
        return this;
      }
    },
  };
});

const { Position, Range, DiagnosticSeverity, Hover, MarkdownString } = vscode;

describe('HoverProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return null when no diagnostics at position', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const document = {
      uri: vscode.Uri.file('/test/file.ts'),
    } as vscode.TextDocument;

    const position = new Position(0, 0);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken);

    expect(hover).toBeNull();

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should return hover for diagnostic at position', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const document = { uri } as vscode.TextDocument;

    // Add a diagnostic
    const diagnostic: vscode.Diagnostic = {
      range: new Range(new Position(0, 0), new Position(0, 10)),
      message: 'Test error message',
      severity: DiagnosticSeverity.Error,
      source: 'codeguard',
      code: 'test-rule',
    } as vscode.Diagnostic;

    diagnosticManager.updateDiagnostics(uri, [diagnostic]);

    // Hover at the diagnostic position
    const position = new Position(0, 5);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken);

    expect(hover).not.toBeNull();
    expect(hover).toBeInstanceOf(Hover);

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should include severity in hover content', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const document = { uri } as vscode.TextDocument;

    const diagnostic: vscode.Diagnostic = {
      range: new Range(new Position(0, 0), new Position(0, 10)),
      message: 'Test error',
      severity: DiagnosticSeverity.Error,
      source: 'codeguard',
      code: 'test-rule',
    } as vscode.Diagnostic;

    diagnosticManager.updateDiagnostics(uri, [diagnostic]);

    const position = new Position(0, 5);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken) as vscode.Hover;

    expect(hover).not.toBeNull();
    
    const content = Array.isArray(hover.contents) ? hover.contents[0] : hover.contents;
    const markdown = content as vscode.MarkdownString;
    
    expect(markdown.value).toContain('Error');
    expect(markdown.value).toContain('❌');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should include rule ID in hover content', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const document = { uri } as vscode.TextDocument;

    const diagnostic: vscode.Diagnostic = {
      range: new Range(new Position(0, 0), new Position(0, 10)),
      message: 'Test error',
      severity: DiagnosticSeverity.Error,
      source: 'codeguard',
      code: 'sql-injection',
    } as vscode.Diagnostic;

    diagnosticManager.updateDiagnostics(uri, [diagnostic]);

    const position = new Position(0, 5);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken) as vscode.Hover;

    expect(hover).not.toBeNull();
    
    const content = Array.isArray(hover.contents) ? hover.contents[0] : hover.contents;
    const markdown = content as vscode.MarkdownString;
    
    expect(markdown.value).toContain('Rule:');
    expect(markdown.value).toContain('sql-injection');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should include diagnostic message in hover content', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const document = { uri } as vscode.TextDocument;

    const diagnostic: vscode.Diagnostic = {
      range: new Range(new Position(0, 0), new Position(0, 10)),
      message: 'Potential SQL injection vulnerability detected',
      severity: DiagnosticSeverity.Error,
      source: 'codeguard',
      code: 'sql-injection',
    } as vscode.Diagnostic;

    diagnosticManager.updateDiagnostics(uri, [diagnostic]);

    const position = new Position(0, 5);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken) as vscode.Hover;

    expect(hover).not.toBeNull();
    
    const content = Array.isArray(hover.contents) ? hover.contents[0] : hover.contents;
    const markdown = content as vscode.MarkdownString;
    
    expect(markdown.value).toContain('Potential SQL injection vulnerability detected');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should include fix options in hover content', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const document = { uri } as vscode.TextDocument;

    const diagnostic: vscode.Diagnostic = {
      range: new Range(new Position(0, 0), new Position(0, 10)),
      message: 'Test error',
      severity: DiagnosticSeverity.Error,
      source: 'codeguard',
      code: 'test-rule',
    } as vscode.Diagnostic;

    diagnosticManager.updateDiagnostics(uri, [diagnostic]);

    const position = new Position(0, 5);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken) as vscode.Hover;

    expect(hover).not.toBeNull();
    
    const content = Array.isArray(hover.contents) ? hover.contents[0] : hover.contents;
    const markdown = content as vscode.MarkdownString;
    
    expect(markdown.value).toContain('Quick Actions');
    expect(markdown.value).toContain('Quick Fix');
    expect(markdown.value).toContain('Fix with AI');
    expect(markdown.value).toContain('Ignore this issue');
    expect(markdown.value).toContain('Explain this issue');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should ignore non-codeguard diagnostics', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const document = { uri } as vscode.TextDocument;

    // Add a diagnostic from a different source
    const diagnostic: vscode.Diagnostic = {
      range: new Range(new Position(0, 0), new Position(0, 10)),
      message: 'Test error',
      severity: DiagnosticSeverity.Error,
      source: 'typescript',
      code: 'ts-error',
    } as vscode.Diagnostic;

    diagnosticManager.updateDiagnostics(uri, [diagnostic]);

    const position = new Position(0, 5);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken);

    // Should return null because the diagnostic is not from codeguard
    expect(hover).toBeNull();

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should handle multiple diagnostics at same position', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new HoverProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const document = { uri } as vscode.TextDocument;

    const diagnostics: vscode.Diagnostic[] = [
      {
        range: new Range(new Position(0, 0), new Position(0, 10)),
        message: 'Error 1',
        severity: DiagnosticSeverity.Error,
        source: 'codeguard',
        code: 'rule-1',
      } as vscode.Diagnostic,
      {
        range: new Range(new Position(0, 0), new Position(0, 10)),
        message: 'Warning 1',
        severity: DiagnosticSeverity.Warning,
        source: 'codeguard',
        code: 'rule-2',
      } as vscode.Diagnostic,
    ];

    diagnosticManager.updateDiagnostics(uri, diagnostics);

    const position = new Position(0, 5);
    const hover = provider.provideHover(document, position, {} as vscode.CancellationToken) as vscode.Hover;

    expect(hover).not.toBeNull();
    expect(Array.isArray(hover.contents)).toBe(true);
    expect((hover.contents as vscode.MarkdownString[]).length).toBe(2);

    provider.dispose();
    diagnosticManager.dispose();
  });
});

describe('Property Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Property 21: Hover Provider Content Completeness
   * **Validates: Requirements 11.2**
   * 
   * For any diagnostic, when a user hovers over it, the hover content should include 
   * the detailed explanation, severity, rule ID, and available fix options.
   */
  it('Property 21: hover content should include all required information', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random diagnostics
        fc.array(
          fc.record({
            line: fc.integer({ min: 0, max: 100 }),
            startChar: fc.integer({ min: 0, max: 80 }),
            endChar: fc.integer({ min: 0, max: 80 }),
            message: fc.string({ minLength: 10, maxLength: 200 }),
            severity: fc.constantFrom(
              DiagnosticSeverity.Error,
              DiagnosticSeverity.Warning,
              DiagnosticSeverity.Information,
              DiagnosticSeverity.Hint
            ),
            code: fc.string({ minLength: 3, maxLength: 30 }),
            hasRelatedInfo: fc.boolean(),
          }),
          { minLength: 1, maxLength: 5 }
        ),
        async (diagnosticsData) => {
          const diagnosticManager = new DiagnosticManager();
          const provider = new HoverProvider(diagnosticManager);

          const uri = vscode.Uri.file('/test/file.ts');
          const document = { uri } as vscode.TextDocument;

          // Create diagnostics
          const diagnostics: vscode.Diagnostic[] = diagnosticsData.map(d => {
            const startChar = Math.min(d.startChar, d.endChar);
            const endChar = Math.max(d.startChar, d.endChar);
            
            const diagnostic: vscode.Diagnostic = {
              range: new Range(
                new Position(d.line, startChar),
                new Position(d.line, endChar)
              ),
              message: d.message,
              severity: d.severity,
              source: 'codeguard',
              code: d.code,
            } as vscode.Diagnostic;

            // Add related information if specified
            if (d.hasRelatedInfo) {
              diagnostic.relatedInformation = [
                {
                  location: {
                    uri: vscode.Uri.file('/test/related.ts'),
                    range: new Range(new Position(0, 0), new Position(0, 10)),
                  },
                  message: 'Related information',
                } as vscode.DiagnosticRelatedInformation,
              ];
            }

            return diagnostic;
          });

          diagnosticManager.updateDiagnostics(uri, diagnostics);

          // Test hover at each diagnostic position
          for (let i = 0; i < diagnostics.length; i++) {
            const diagnostic = diagnostics[i];
            const diagData = diagnosticsData[i];
            
            // Hover at the middle of the diagnostic range
            const position = new Position(
              diagnostic.range.start.line,
              Math.floor((diagnostic.range.start.character + diagnostic.range.end.character) / 2)
            );

            const hover = provider.provideHover(
              document,
              position,
              {} as vscode.CancellationToken
            ) as vscode.Hover;

            // Property: Hover should be provided for diagnostics
            expect(hover).not.toBeNull();
            expect(hover).toBeInstanceOf(Hover);

            // Get the hover content
            const contents = Array.isArray(hover.contents) ? hover.contents : [hover.contents];
            expect(contents.length).toBeGreaterThan(0);

            // Find the content for this specific diagnostic
            const content = contents[0] as vscode.MarkdownString;
            expect(content).toBeInstanceOf(MarkdownString);

            const markdownValue = content.value;

            // Property: Hover content must include severity
            expect(markdownValue).toBeTruthy();
            
            // Check for severity label
            const severityLabels = ['Error', 'Warning', 'Information', 'Hint'];
            const hasSeverityLabel = severityLabels.some(label => markdownValue.includes(label));
            expect(hasSeverityLabel).toBe(true);

            // Check for severity icon
            const severityIcons = ['❌', '⚠️', 'ℹ️', '💡'];
            const hasSeverityIcon = severityIcons.some(icon => markdownValue.includes(icon));
            expect(hasSeverityIcon).toBe(true);

            // Property: Hover content must include rule ID
            expect(markdownValue).toContain('Rule:');
            expect(markdownValue).toContain(diagData.code);

            // Property: Hover content must include detailed explanation (message)
            expect(markdownValue).toContain(diagData.message);

            // Property: Hover content must include available fix options
            expect(markdownValue).toContain('Quick Actions');
            expect(markdownValue).toContain('Quick Fix');
            expect(markdownValue).toContain('Fix with AI');
            expect(markdownValue).toContain('Ignore this issue');
            expect(markdownValue).toContain('Explain this issue');

            // Property: If diagnostic has related information, it should be included
            if (diagData.hasRelatedInfo) {
              expect(markdownValue).toContain('Related Locations');
            }

            // Property: Hover range should match diagnostic range
            expect(hover.range).toBeDefined();
            expect(hover.range?.start.line).toBe(diagnostic.range.start.line);
            expect(hover.range?.start.character).toBe(diagnostic.range.start.character);
            expect(hover.range?.end.line).toBe(diagnostic.range.end.line);
            expect(hover.range?.end.character).toBe(diagnostic.range.end.character);
          }

          // Clean up
          provider.dispose();
          diagnosticManager.dispose();
        }
      ),
      { numRuns: 20 }
    );
  });

  /**
   * Property 21 (Part 2): Hover should only show for positions within diagnostic range
   * **Validates: Requirements 11.2**
   * 
   * This test verifies that hover information is only shown when the cursor
   * is within the diagnostic range, not outside it.
   */
  it('Property 21: hover should only appear within diagnostic range', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate diagnostic position
        fc.record({
          line: fc.integer({ min: 0, max: 50 }),
          startChar: fc.integer({ min: 0, max: 40 }),
          length: fc.integer({ min: 5, max: 20 }),
          message: fc.string({ minLength: 10, maxLength: 100 }),
          code: fc.string({ minLength: 3, maxLength: 20 }),
        }),
        // Generate hover position
        fc.record({
          line: fc.integer({ min: 0, max: 50 }),
          character: fc.integer({ min: 0, max: 80 }),
        }),
        async (diagData, hoverPos) => {
          const diagnosticManager = new DiagnosticManager();
          const provider = new HoverProvider(diagnosticManager);

          const uri = vscode.Uri.file('/test/file.ts');
          const document = { uri } as vscode.TextDocument;

          // Create diagnostic
          const endChar = diagData.startChar + diagData.length;
          const diagnostic: vscode.Diagnostic = {
            range: new Range(
              new Position(diagData.line, diagData.startChar),
              new Position(diagData.line, endChar)
            ),
            message: diagData.message,
            severity: DiagnosticSeverity.Error,
            source: 'codeguard',
            code: diagData.code,
          } as vscode.Diagnostic;

          diagnosticManager.updateDiagnostics(uri, [diagnostic]);

          // Test hover at the specified position
          const position = new Position(hoverPos.line, hoverPos.character);
          const hover = provider.provideHover(
            document,
            position,
            {} as vscode.CancellationToken
          );

          // Property: Hover should only be provided if position is within diagnostic range
          const isWithinRange = 
            hoverPos.line === diagData.line &&
            hoverPos.character >= diagData.startChar &&
            hoverPos.character <= endChar;

          if (isWithinRange) {
            // Should have hover
            expect(hover).not.toBeNull();
            if (hover) {
              expect(hover).toBeInstanceOf(Hover);
            }
          } else {
            // Should not have hover
            expect(hover).toBeNull();
          }

          // Clean up
          provider.dispose();
          diagnosticManager.dispose();
        }
      ),
      { numRuns: 20 }
    );
  });

  /**
   * Property 21 (Part 3): Hover should handle multiple diagnostics at same position
   * **Validates: Requirements 11.2**
   * 
   * This test verifies that when multiple diagnostics overlap at the same position,
   * all of them are included in the hover content with complete information.
   */
  it('Property 21: hover should show all diagnostics at overlapping positions', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate multiple diagnostics at the same position
        fc.integer({ min: 1, max: 5 }).chain(numDiags =>
          fc.tuple(
            fc.constant(numDiags),
            fc.record({
              line: fc.integer({ min: 0, max: 50 }),
              startChar: fc.integer({ min: 0, max: 40 }),
              endChar: fc.integer({ min: 0, max: 80 }),
            }),
            fc.array(
              fc.record({
                message: fc.string({ minLength: 10, maxLength: 100 }),
                severity: fc.constantFrom(
                  DiagnosticSeverity.Error,
                  DiagnosticSeverity.Warning,
                  DiagnosticSeverity.Information
                ),
                code: fc.string({ minLength: 3, maxLength: 20 }),
              }),
              { minLength: numDiags, maxLength: numDiags }
            )
          )
        ),
        async ([numDiags, rangeData, diagsData]) => {
          const diagnosticManager = new DiagnosticManager();
          const provider = new HoverProvider(diagnosticManager);

          const uri = vscode.Uri.file('/test/file.ts');
          const document = { uri } as vscode.TextDocument;

          const startChar = Math.min(rangeData.startChar, rangeData.endChar);
          const endChar = Math.max(rangeData.startChar, rangeData.endChar);

          // Create multiple diagnostics at the same position
          const diagnostics: vscode.Diagnostic[] = diagsData.map(d => ({
            range: new Range(
              new Position(rangeData.line, startChar),
              new Position(rangeData.line, endChar)
            ),
            message: d.message,
            severity: d.severity,
            source: 'codeguard',
            code: d.code,
          } as vscode.Diagnostic));

          diagnosticManager.updateDiagnostics(uri, diagnostics);

          // Hover at the middle of the range
          const position = new Position(
            rangeData.line,
            Math.floor((startChar + endChar) / 2)
          );

          const hover = provider.provideHover(
            document,
            position,
            {} as vscode.CancellationToken
          ) as vscode.Hover;

          // Property: Hover should be provided
          expect(hover).not.toBeNull();
          expect(hover).toBeInstanceOf(Hover);

          // Property: All diagnostics should be included in hover content
          const contents = Array.isArray(hover.contents) ? hover.contents : [hover.contents];
          expect(contents.length).toBe(numDiags);

          // Property: Each diagnostic should have complete information
          for (let i = 0; i < numDiags; i++) {
            const content = contents[i] as vscode.MarkdownString;
            const diagData = diagsData[i];

            expect(content).toBeInstanceOf(MarkdownString);
            const markdownValue = content.value;

            // Must include severity
            const severityLabels = ['Error', 'Warning', 'Information'];
            const hasSeverityLabel = severityLabels.some(label => markdownValue.includes(label));
            expect(hasSeverityLabel).toBe(true);

            // Must include rule ID
            expect(markdownValue).toContain('Rule:');
            expect(markdownValue).toContain(diagData.code);

            // Must include message
            expect(markdownValue).toContain(diagData.message);

            // Must include fix options
            expect(markdownValue).toContain('Quick Actions');
          }

          // Clean up
          provider.dispose();
          diagnosticManager.dispose();
        }
      ),
      { numRuns: 20 }
    );
  });
});
