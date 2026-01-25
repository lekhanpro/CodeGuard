/**
 * Property-based tests for CodeActionProvider
 * Feature: codeguard, Property 22: Code Action Availability
 * 
 * **Validates: Requirements 11.3, 17.1, 17.2, 17.3**
 */

import { describe, it, expect, beforeEach } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import { CodeActionProvider } from './CodeActionProvider';

/**
 * Property 22: Code Action Availability
 * 
 * For any diagnostic, the extension should provide all three code actions:
 * - "Fix with AI" (when AI is enabled)
 * - "Ignore this issue"
 * - "Explain this issue"
 */

describe('CodeActionProvider - Property Tests', () => {
  /**
   * Property 22: Code Action Availability
   * 
   * This property test validates that all required code actions are available
   * for any CodeGuard diagnostic.
   */
  describe('Property 22: Code Action Availability', () => {
    it('should provide all three code actions when AI is enabled (Requirements 11.3, 17.1, 17.2, 17.3)', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random diagnostic properties
          fc.record({
            code: fc.oneof(
              fc.constant('sql-injection'),
              fc.constant('xss'),
              fc.constant('command-injection'),
              fc.constant('path-traversal'),
              fc.constant('unsafe-deserialization'),
              fc.constant('secret-detected'),
              fc.constant('performance-issue'),
              fc.constant('code-smell')
            ),
            message: fc.string({ minLength: 10, maxLength: 100 }),
            severity: fc.constantFrom(
              vscode.DiagnosticSeverity.Error,
              vscode.DiagnosticSeverity.Warning,
              vscode.DiagnosticSeverity.Information,
              vscode.DiagnosticSeverity.Hint
            ),
            startLine: fc.integer({ min: 0, max: 1000 }),
            startChar: fc.integer({ min: 0, max: 100 }),
            endLine: fc.integer({ min: 0, max: 1000 }),
            endChar: fc.integer({ min: 0, max: 100 })
          }),
          async (diagnosticProps) => {
            // Ensure end position is after start position
            const startLine = diagnosticProps.startLine;
            const endLine = Math.max(diagnosticProps.startLine, diagnosticProps.endLine);
            const startChar = diagnosticProps.startChar;
            const endChar = endLine === startLine 
              ? Math.max(startChar, diagnosticProps.endChar)
              : diagnosticProps.endChar;

            // Create a CodeGuard diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(startLine, startChar),
                new vscode.Position(endLine, endChar)
              ),
              diagnosticProps.message,
              diagnosticProps.severity
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            // Create provider with AI enabled
            const provider = new CodeActionProvider(true);

            // Create mock document and context
            const mockDocument = {
              uri: vscode.Uri.file('/test/file.ts'),
              languageId: 'typescript',
              version: 1,
              getText: () => 'const x = 1;',
              lineAt: () => ({ text: 'const x = 1;' })
            } as any;

            const context: vscode.CodeActionContext = {
              diagnostics: [diagnostic],
              only: undefined,
              triggerKind: vscode.CodeActionTriggerKind.Automatic
            };

            const range = diagnostic.range;

            // Get code actions
            const actions = provider.provideCodeActions(
              mockDocument,
              range,
              context,
              {} as vscode.CancellationToken
            );

            // Property: All three code actions MUST be provided when AI is enabled
            expect(actions).toBeDefined();
            expect(Array.isArray(actions)).toBe(true);
            
            if (Array.isArray(actions)) {
              expect(actions.length).toBe(3);

              // Check for "Fix with AI" action
              const fixAction = actions.find(a => 
                a instanceof vscode.CodeAction && 
                a.title.includes('Fix with AI')
              );
              expect(fixAction).toBeDefined();
              expect(fixAction?.kind).toBe(vscode.CodeActionKind.QuickFix);
              expect(fixAction?.command?.command).toBe('codeguard.fixWithAI');

              // Check for "Ignore this issue" action
              const ignoreAction = actions.find(a => 
                a instanceof vscode.CodeAction && 
                a.title.includes('Ignore this issue')
              );
              expect(ignoreAction).toBeDefined();
              expect(ignoreAction?.kind).toBe(vscode.CodeActionKind.QuickFix);
              expect(ignoreAction?.command?.command).toBe('codeguard.ignoreIssue');

              // Check for "Explain this issue" action
              const explainAction = actions.find(a => 
                a instanceof vscode.CodeAction && 
                a.title.includes('Explain this issue')
              );
              expect(explainAction).toBeDefined();
              expect(explainAction?.kind).toBe(vscode.CodeActionKind.QuickFix);
              expect(explainAction?.command?.command).toBe('codeguard.explainIssue');
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should provide only Ignore and Explain actions when AI is disabled (Requirements 11.3, 17.2, 17.3)', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate random diagnostic properties
          fc.record({
            code: fc.oneof(
              fc.constant('sql-injection'),
              fc.constant('xss'),
              fc.constant('secret-detected')
            ),
            message: fc.string({ minLength: 10, maxLength: 100 }),
            severity: fc.constantFrom(
              vscode.DiagnosticSeverity.Error,
              vscode.DiagnosticSeverity.Warning
            ),
            startLine: fc.integer({ min: 0, max: 100 }),
            startChar: fc.integer({ min: 0, max: 50 })
          }),
          async (diagnosticProps) => {
            // Create a CodeGuard diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(diagnosticProps.startLine, diagnosticProps.startChar),
                new vscode.Position(diagnosticProps.startLine, diagnosticProps.startChar + 10)
              ),
              diagnosticProps.message,
              diagnosticProps.severity
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            // Create provider with AI disabled
            const provider = new CodeActionProvider(false);

            // Create mock document and context
            const mockDocument = {
              uri: vscode.Uri.file('/test/file.ts'),
              languageId: 'typescript',
              version: 1,
              getText: () => 'const x = 1;',
              lineAt: () => ({ text: 'const x = 1;' })
            } as any;

            const context: vscode.CodeActionContext = {
              diagnostics: [diagnostic],
              only: undefined,
              triggerKind: vscode.CodeActionTriggerKind.Automatic
            };

            const range = diagnostic.range;

            // Get code actions
            const actions = provider.provideCodeActions(
              mockDocument,
              range,
              context,
              {} as vscode.CancellationToken
            );

            // Property: Only Ignore and Explain actions MUST be provided when AI is disabled
            expect(actions).toBeDefined();
            expect(Array.isArray(actions)).toBe(true);
            
            if (Array.isArray(actions)) {
              expect(actions.length).toBe(2);

              // Should NOT have "Fix with AI" action
              const fixAction = actions.find(a => 
                a instanceof vscode.CodeAction && 
                a.title.includes('Fix with AI')
              );
              expect(fixAction).toBeUndefined();

              // Should have "Ignore this issue" action
              const ignoreAction = actions.find(a => 
                a instanceof vscode.CodeAction && 
                a.title.includes('Ignore this issue')
              );
              expect(ignoreAction).toBeDefined();

              // Should have "Explain this issue" action
              const explainAction = actions.find(a => 
                a instanceof vscode.CodeAction && 
                a.title.includes('Explain this issue')
              );
              expect(explainAction).toBeDefined();
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should not provide actions for non-CodeGuard diagnostics', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            source: fc.constantFrom('eslint', 'typescript', 'python', 'other'),
            message: fc.string({ minLength: 10, maxLength: 100 }),
            severity: fc.constantFrom(
              vscode.DiagnosticSeverity.Error,
              vscode.DiagnosticSeverity.Warning
            )
          }),
          async (diagnosticProps) => {
            // Create a non-CodeGuard diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(0, 0),
                new vscode.Position(0, 10)
              ),
              diagnosticProps.message,
              diagnosticProps.severity
            );
            diagnostic.source = diagnosticProps.source;

            // Create provider with AI enabled
            const provider = new CodeActionProvider(true);

            // Create mock document and context
            const mockDocument = {
              uri: vscode.Uri.file('/test/file.ts'),
              languageId: 'typescript',
              version: 1,
              getText: () => 'const x = 1;',
              lineAt: () => ({ text: 'const x = 1;' })
            } as any;

            const context: vscode.CodeActionContext = {
              diagnostics: [diagnostic],
              only: undefined,
              triggerKind: vscode.CodeActionTriggerKind.Automatic
            };

            const range = diagnostic.range;

            // Get code actions
            const actions = provider.provideCodeActions(
              mockDocument,
              range,
              context,
              {} as vscode.CancellationToken
            );

            // Property: No actions should be provided for non-CodeGuard diagnostics
            expect(actions).toBeDefined();
            expect(Array.isArray(actions)).toBe(true);
            
            if (Array.isArray(actions)) {
              expect(actions.length).toBe(0);
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should handle multiple diagnostics in context', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              code: fc.oneof(
                fc.constant('sql-injection'),
                fc.constant('xss'),
                fc.constant('secret-detected')
              ),
              message: fc.string({ minLength: 10, maxLength: 50 }),
              line: fc.integer({ min: 0, max: 50 })
            }),
            { minLength: 1, maxLength: 5 }
          ),
          async (diagnosticSpecs) => {
            // Create multiple CodeGuard diagnostics
            const diagnostics = diagnosticSpecs.map((spec, index) => {
              const diagnostic = new vscode.Diagnostic(
                new vscode.Range(
                  new vscode.Position(spec.line, 0),
                  new vscode.Position(spec.line, 10)
                ),
                spec.message,
                vscode.DiagnosticSeverity.Error
              );
              diagnostic.source = 'codeguard';
              diagnostic.code = spec.code;
              return diagnostic;
            });

            // Create provider with AI enabled
            const provider = new CodeActionProvider(true);

            // Create mock document and context
            const mockDocument = {
              uri: vscode.Uri.file('/test/file.ts'),
              languageId: 'typescript',
              version: 1,
              getText: () => 'const x = 1;',
              lineAt: () => ({ text: 'const x = 1;' })
            } as any;

            const context: vscode.CodeActionContext = {
              diagnostics: diagnostics,
              only: undefined,
              triggerKind: vscode.CodeActionTriggerKind.Automatic
            };

            const range = new vscode.Range(
              new vscode.Position(0, 0),
              new vscode.Position(100, 0)
            );

            // Get code actions
            const actions = provider.provideCodeActions(
              mockDocument,
              range,
              context,
              {} as vscode.CancellationToken
            );

            // Property: Should provide 3 actions per diagnostic
            expect(actions).toBeDefined();
            expect(Array.isArray(actions)).toBe(true);
            
            if (Array.isArray(actions)) {
              expect(actions.length).toBe(diagnostics.length * 3);
            }
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should update AI availability dynamically', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            code: fc.constant('sql-injection'),
            message: fc.string({ minLength: 10, maxLength: 50 })
          }),
          async (diagnosticProps) => {
            // Create a CodeGuard diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(0, 0),
                new vscode.Position(0, 10)
              ),
              diagnosticProps.message,
              vscode.DiagnosticSeverity.Error
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            // Create provider with AI disabled initially
            const provider = new CodeActionProvider(false);

            // Create mock document and context
            const mockDocument = {
              uri: vscode.Uri.file('/test/file.ts'),
              languageId: 'typescript',
              version: 1,
              getText: () => 'const x = 1;',
              lineAt: () => ({ text: 'const x = 1;' })
            } as any;

            const context: vscode.CodeActionContext = {
              diagnostics: [diagnostic],
              only: undefined,
              triggerKind: vscode.CodeActionTriggerKind.Automatic
            };

            const range = diagnostic.range;

            // Get actions with AI disabled
            const actionsDisabled = provider.provideCodeActions(
              mockDocument,
              range,
              context,
              {} as vscode.CancellationToken
            );

            expect(Array.isArray(actionsDisabled)).toBe(true);
            if (Array.isArray(actionsDisabled)) {
              expect(actionsDisabled.length).toBe(2); // Only Ignore and Explain
            }

            // Enable AI
            provider.setAIEnabled(true);

            // Get actions with AI enabled
            const actionsEnabled = provider.provideCodeActions(
              mockDocument,
              range,
              context,
              {} as vscode.CancellationToken
            );

            // Property: Should now provide 3 actions including Fix with AI
            expect(Array.isArray(actionsEnabled)).toBe(true);
            if (Array.isArray(actionsEnabled)) {
              expect(actionsEnabled.length).toBe(3);
              
              const fixAction = actionsEnabled.find(a => 
                a instanceof vscode.CodeAction && 
                a.title.includes('Fix with AI')
              );
              expect(fixAction).toBeDefined();
            }
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  /**
   * Additional property: Code actions should have correct metadata
   */
  describe('Property: Code Action Metadata', () => {
    it('should set correct action kind for all actions', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            code: fc.constant('xss'),
            message: fc.string({ minLength: 10, maxLength: 50 })
          }),
          async (diagnosticProps) => {
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(0, 0),
                new vscode.Position(0, 10)
              ),
              diagnosticProps.message,
              vscode.DiagnosticSeverity.Error
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            const provider = new CodeActionProvider(true);

            const mockDocument = {
              uri: vscode.Uri.file('/test/file.ts'),
              languageId: 'typescript',
              version: 1,
              getText: () => 'const x = 1;',
              lineAt: () => ({ text: 'const x = 1;' })
            } as any;

            const context: vscode.CodeActionContext = {
              diagnostics: [diagnostic],
              only: undefined,
              triggerKind: vscode.CodeActionTriggerKind.Automatic
            };

            const actions = provider.provideCodeActions(
              mockDocument,
              diagnostic.range,
              context,
              {} as vscode.CancellationToken
            );

            // Property: All actions MUST have QuickFix kind
            expect(Array.isArray(actions)).toBe(true);
            if (Array.isArray(actions)) {
              for (const action of actions) {
                if (action instanceof vscode.CodeAction) {
                  expect(action.kind).toBe(vscode.CodeActionKind.QuickFix);
                }
              }
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should associate actions with their diagnostics', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            code: fc.constant('command-injection'),
            message: fc.string({ minLength: 10, maxLength: 50 })
          }),
          async (diagnosticProps) => {
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(0, 0),
                new vscode.Position(0, 10)
              ),
              diagnosticProps.message,
              vscode.DiagnosticSeverity.Error
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            const provider = new CodeActionProvider(true);

            const mockDocument = {
              uri: vscode.Uri.file('/test/file.ts'),
              languageId: 'typescript',
              version: 1,
              getText: () => 'const x = 1;',
              lineAt: () => ({ text: 'const x = 1;' })
            } as any;

            const context: vscode.CodeActionContext = {
              diagnostics: [diagnostic],
              only: undefined,
              triggerKind: vscode.CodeActionTriggerKind.Automatic
            };

            const actions = provider.provideCodeActions(
              mockDocument,
              diagnostic.range,
              context,
              {} as vscode.CancellationToken
            );

            // Property: All actions MUST be associated with the diagnostic
            expect(Array.isArray(actions)).toBe(true);
            if (Array.isArray(actions)) {
              for (const action of actions) {
                if (action instanceof vscode.CodeAction) {
                  expect(action.diagnostics).toBeDefined();
                  expect(action.diagnostics).toContain(diagnostic);
                }
              }
            }
          }
        ),
        { numRuns: 20 }
      );
    });
  });
});
