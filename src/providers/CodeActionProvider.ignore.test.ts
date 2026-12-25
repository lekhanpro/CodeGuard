/**
 * Property-based tests for CodeActionProvider Ignore Action Persistence
 * Feature: codeguard, Property 33: Ignore Action Persistence
 * 
 * **Validates: Requirements 15.3, 17.4**
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fc from 'fast-check';
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { CodeActionProvider } from './CodeActionProvider';
import { IgnoreFile } from '../types';

/**
 * Property 33: Ignore Action Persistence
 * 
 * For any diagnostic, when a user selects "Ignore this issue", the rule should be
 * added to .codeguardignore file, and future analyses should not report that
 * specific issue at that location.
 */

describe('CodeActionProvider - Ignore Action Persistence', () => {
  let tempDir: string;
  let workspaceUri: vscode.Uri;

  beforeEach(() => {
    // Create a temporary directory for testing
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeguard-test-'));
    workspaceUri = vscode.Uri.file(tempDir);
  });

  afterEach(() => {
    // Clean up temporary directory
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  /**
   * Property 33: Ignore Action Persistence
   * 
   * This property test validates that ignore actions are properly persisted
   * to the .codeguardignore file and can be retrieved.
   */
  describe('Property 33: Ignore Action Persistence', () => {
    it('should persist ignore rules to .codeguardignore file (Requirements 15.3, 17.4)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            code: fc.oneof(
              fc.constant('sql-injection'),
              fc.constant('xss'),
              fc.constant('command-injection'),
              fc.constant('path-traversal'),
              fc.constant('secret-detected'),
              fc.constant('performance-issue'),
              fc.constant('code-smell')
            ),
            message: fc.string({ minLength: 10, maxLength: 100 }),
            severity: fc.constantFrom(
              vscode.DiagnosticSeverity.Error,
              vscode.DiagnosticSeverity.Warning,
              vscode.DiagnosticSeverity.Information
            ),
            fileName: fc.oneof(
              fc.constant('test.ts'),
              fc.constant('app.js'),
              fc.constant('main.py'),
              fc.constant('App.java')
            ),
            lineNumber: fc.integer({ min: 1, max: 1000 })
          }),
          async (diagnosticProps) => {
            fs.rmSync(path.join(tempDir, '.codeguardignore'), { force: true });
            // Create test file
            const testFilePath = path.join(tempDir, diagnosticProps.fileName);
            fs.writeFileSync(testFilePath, 'const x = 1;\n'.repeat(diagnosticProps.lineNumber + 10));

            // Create diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(diagnosticProps.lineNumber - 1, 0),
                new vscode.Position(diagnosticProps.lineNumber - 1, 10)
              ),
              diagnosticProps.message,
              diagnosticProps.severity
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            // Create mock document
            const mockDocument = {
              uri: vscode.Uri.file(testFilePath),
              languageId: 'typescript',
              version: 1,
              getText: () => fs.readFileSync(testFilePath, 'utf-8'),
              lineAt: (line: number) => ({ text: 'const x = 1;' })
            } as any;

            // Mock workspace folder
            const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
            (vscode.workspace as any).getWorkspaceFolder = () => ({
              uri: workspaceUri,
              name: 'test-workspace',
              index: 0
            });

            try {
              // Execute ignore action
              await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

              // Verify .codeguardignore file was created
              const ignoreFilePath = path.join(tempDir, '.codeguardignore');
              expect(fs.existsSync(ignoreFilePath)).toBe(true);

              // Read and parse ignore file
              const ignoreFileContent = fs.readFileSync(ignoreFilePath, 'utf-8');
              const ignoreFile: IgnoreFile = JSON.parse(ignoreFileContent);

              // Property: Ignore file MUST have correct structure
              expect(ignoreFile.version).toBe('1.0');
              expect(Array.isArray(ignoreFile.rules)).toBe(true);
              expect(ignoreFile.rules.length).toBeGreaterThan(0);

              // Property: Rule MUST be persisted with correct properties
              const rule = ignoreFile.rules.find(
                r =>
                  r.ruleId === diagnosticProps.code &&
                  r.filePattern === diagnosticProps.fileName &&
                  r.lineNumber === diagnosticProps.lineNumber
              );

              expect(rule).toBeDefined();
              expect(rule?.ruleId).toBe(diagnosticProps.code);
              expect(rule?.filePattern).toBe(diagnosticProps.fileName);
              expect(rule?.lineNumber).toBe(diagnosticProps.lineNumber);
              expect(rule?.createdAt).toBeDefined();
              expect(typeof rule?.createdAt).toBe('number');
              expect(rule!.createdAt).toBeGreaterThan(0);
            } finally {
              // Restore original function
              (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
            }
          }
        ),
        { numRuns: 20 }
      );
    });

    it('should not create duplicate ignore rules (Requirement 15.3)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            code: fc.constant('sql-injection'),
            message: fc.string({ minLength: 10, maxLength: 50 }),
            fileName: fc.constant('test.ts'),
            lineNumber: fc.integer({ min: 1, max: 100 })
          }),
          async (diagnosticProps) => {
            fs.rmSync(path.join(tempDir, '.codeguardignore'), { force: true });
            // Create test file
            const testFilePath = path.join(tempDir, diagnosticProps.fileName);
            fs.writeFileSync(testFilePath, 'const x = 1;\n'.repeat(diagnosticProps.lineNumber + 10));

            // Create diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(diagnosticProps.lineNumber - 1, 0),
                new vscode.Position(diagnosticProps.lineNumber - 1, 10)
              ),
              diagnosticProps.message,
              vscode.DiagnosticSeverity.Error
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            // Create mock document
            const mockDocument = {
              uri: vscode.Uri.file(testFilePath),
              languageId: 'typescript',
              version: 1,
              getText: () => fs.readFileSync(testFilePath, 'utf-8'),
              lineAt: (line: number) => ({ text: 'const x = 1;' })
            } as any;

            // Mock workspace folder
            const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
            (vscode.workspace as any).getWorkspaceFolder = () => ({
              uri: workspaceUri,
              name: 'test-workspace',
              index: 0
            });

            try {
              // Execute ignore action twice
              await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);
              await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

              // Read ignore file
              const ignoreFilePath = path.join(tempDir, '.codeguardignore');
              const ignoreFileContent = fs.readFileSync(ignoreFilePath, 'utf-8');
              const ignoreFile: IgnoreFile = JSON.parse(ignoreFileContent);

              // Property: Should only have ONE rule for the same diagnostic
              const matchingRules = ignoreFile.rules.filter(
                r =>
                  r.ruleId === diagnosticProps.code &&
                  r.filePattern === diagnosticProps.fileName &&
                  r.lineNumber === diagnosticProps.lineNumber
              );

              expect(matchingRules.length).toBe(1);
            } finally {
              // Restore original function
              (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
            }
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should append to existing .codeguardignore file (Requirement 17.4)', async () => {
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
              fileName: fc.constant('test.ts'),
              lineNumber: fc.integer({ min: 1, max: 100 })
            }),
            { minLength: 2, maxLength: 5 }
          ),
          async (diagnosticSpecs) => {
            fs.rmSync(path.join(tempDir, '.codeguardignore'), { force: true });
            // Ensure unique line numbers
            const uniqueSpecs = diagnosticSpecs.filter(
              (spec, index, self) =>
                index === self.findIndex(s => s.lineNumber === spec.lineNumber)
            );

            if (uniqueSpecs.length < 2) {
              return; // Skip if we don't have at least 2 unique specs
            }

            // Create test file
            const testFilePath = path.join(tempDir, 'test.ts');
            const maxLine = Math.max(...uniqueSpecs.map(s => s.lineNumber));
            fs.writeFileSync(testFilePath, 'const x = 1;\n'.repeat(maxLine + 10));

            // Mock workspace folder
            const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
            (vscode.workspace as any).getWorkspaceFolder = () => ({
              uri: workspaceUri,
              name: 'test-workspace',
              index: 0
            });

            try {
              // Execute ignore action for each diagnostic
              for (const spec of uniqueSpecs) {
                const diagnostic = new vscode.Diagnostic(
                  new vscode.Range(
                    new vscode.Position(spec.lineNumber - 1, 0),
                    new vscode.Position(spec.lineNumber - 1, 10)
                  ),
                  spec.message,
                  vscode.DiagnosticSeverity.Error
                );
                diagnostic.source = 'codeguard';
                diagnostic.code = spec.code;

                const mockDocument = {
                  uri: vscode.Uri.file(testFilePath),
                  languageId: 'typescript',
                  version: 1,
                  getText: () => fs.readFileSync(testFilePath, 'utf-8'),
                  lineAt: (line: number) => ({ text: 'const x = 1;' })
                } as any;

                await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);
              }

              // Read ignore file
              const ignoreFilePath = path.join(tempDir, '.codeguardignore');
              const ignoreFileContent = fs.readFileSync(ignoreFilePath, 'utf-8');
              const ignoreFile: IgnoreFile = JSON.parse(ignoreFileContent);

              // Property: All rules MUST be present in the file
              expect(ignoreFile.rules.length).toBe(uniqueSpecs.length);

              for (const spec of uniqueSpecs) {
                const rule = ignoreFile.rules.find(
                  r =>
                    r.ruleId === spec.code &&
                    r.filePattern === spec.fileName &&
                    r.lineNumber === spec.lineNumber
                );
                expect(rule).toBeDefined();
              }
            } finally {
              // Restore original function
              (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
            }
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should handle relative file paths correctly (Requirement 17.4)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            code: fc.constant('xss'),
            message: fc.string({ minLength: 10, maxLength: 50 }),
            subdirs: fc.array(fc.constantFrom('src', 'lib', 'utils', 'components'), {
              minLength: 0,
              maxLength: 3
            }),
            fileName: fc.constantFrom('test.ts', 'app.js', 'main.py'),
            lineNumber: fc.integer({ min: 1, max: 50 })
          }),
          async (diagnosticProps) => {
            fs.rmSync(path.join(tempDir, '.codeguardignore'), { force: true });
            // Create subdirectories
            let currentDir = tempDir;
            for (const subdir of diagnosticProps.subdirs) {
              currentDir = path.join(currentDir, subdir);
              if (!fs.existsSync(currentDir)) {
                fs.mkdirSync(currentDir, { recursive: true });
              }
            }

            // Create test file in subdirectory
            const testFilePath = path.join(currentDir, diagnosticProps.fileName);
            fs.writeFileSync(testFilePath, 'const x = 1;\n'.repeat(diagnosticProps.lineNumber + 10));

            // Create diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(diagnosticProps.lineNumber - 1, 0),
                new vscode.Position(diagnosticProps.lineNumber - 1, 10)
              ),
              diagnosticProps.message,
              vscode.DiagnosticSeverity.Error
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = diagnosticProps.code;

            // Create mock document
            const mockDocument = {
              uri: vscode.Uri.file(testFilePath),
              languageId: 'typescript',
              version: 1,
              getText: () => fs.readFileSync(testFilePath, 'utf-8'),
              lineAt: (line: number) => ({ text: 'const x = 1;' })
            } as any;

            // Mock workspace folder
            const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
            (vscode.workspace as any).getWorkspaceFolder = () => ({
              uri: workspaceUri,
              name: 'test-workspace',
              index: 0
            });

            try {
              // Execute ignore action
              await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

              // Read ignore file
              const ignoreFilePath = path.join(tempDir, '.codeguardignore');
              const ignoreFileContent = fs.readFileSync(ignoreFilePath, 'utf-8');
              const ignoreFile: IgnoreFile = JSON.parse(ignoreFileContent);

              // Property: File pattern MUST be relative to workspace root
              const expectedRelativePath = path.join(
                ...diagnosticProps.subdirs,
                diagnosticProps.fileName
              );

              const rule = ignoreFile.rules.find(r => r.ruleId === diagnosticProps.code);
              expect(rule).toBeDefined();
              expect(rule?.filePattern).toBe(expectedRelativePath);
            } finally {
              // Restore original function
              (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
            }
          }
        ),
        { numRuns: 15 }
      );
    });

    it('should preserve existing rules when adding new ones (Requirement 17.4)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            existingRules: fc.array(
              fc.record({
                ruleId: fc.constantFrom('sql-injection', 'xss', 'secret-detected'),
                filePattern: fc.constant('existing.ts'),
                lineNumber: fc.integer({ min: 1, max: 50 })
              }),
              { minLength: 1, maxLength: 3 }
            ),
            newRule: fc.record({
              code: fc.constant('command-injection'),
              message: fc.string({ minLength: 10, maxLength: 50 }),
              fileName: fc.constant('new.ts'),
              lineNumber: fc.integer({ min: 51, max: 100 })
            })
          }),
          async ({ existingRules, newRule }) => {
            fs.rmSync(path.join(tempDir, '.codeguardignore'), { force: true });
            // Create existing .codeguardignore file
            const ignoreFilePath = path.join(tempDir, '.codeguardignore');
            const existingIgnoreFile: IgnoreFile = {
              version: '1.0',
              rules: existingRules.map(r => ({
                ruleId: r.ruleId,
                filePattern: r.filePattern,
                lineNumber: r.lineNumber,
                createdAt: Date.now() - 1000
              }))
            };
            fs.writeFileSync(ignoreFilePath, JSON.stringify(existingIgnoreFile, null, 2));

            // Create test file for new rule
            const testFilePath = path.join(tempDir, newRule.fileName);
            fs.writeFileSync(testFilePath, 'const x = 1;\n'.repeat(newRule.lineNumber + 10));

            // Create diagnostic
            const diagnostic = new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(newRule.lineNumber - 1, 0),
                new vscode.Position(newRule.lineNumber - 1, 10)
              ),
              newRule.message,
              vscode.DiagnosticSeverity.Error
            );
            diagnostic.source = 'codeguard';
            diagnostic.code = newRule.code;

            // Create mock document
            const mockDocument = {
              uri: vscode.Uri.file(testFilePath),
              languageId: 'typescript',
              version: 1,
              getText: () => fs.readFileSync(testFilePath, 'utf-8'),
              lineAt: (line: number) => ({ text: 'const x = 1;' })
            } as any;

            // Mock workspace folder
            const originalGetWorkspaceFolder = vscode.workspace.getWorkspaceFolder;
            (vscode.workspace as any).getWorkspaceFolder = () => ({
              uri: workspaceUri,
              name: 'test-workspace',
              index: 0
            });

            try {
              // Execute ignore action
              await CodeActionProvider.executeIgnoreAction(mockDocument, diagnostic);

              // Read updated ignore file
              const ignoreFileContent = fs.readFileSync(ignoreFilePath, 'utf-8');
              const ignoreFile: IgnoreFile = JSON.parse(ignoreFileContent);

              // Property: All existing rules MUST be preserved
              expect(ignoreFile.rules.length).toBe(existingRules.length + 1);

              for (const existingRule of existingRules) {
                const rule = ignoreFile.rules.find(
                  r =>
                    r.ruleId === existingRule.ruleId &&
                    r.filePattern === existingRule.filePattern &&
                    r.lineNumber === existingRule.lineNumber
                );
                expect(rule).toBeDefined();
              }

              // Property: New rule MUST be added
              const newRuleInFile = ignoreFile.rules.find(
                r =>
                  r.ruleId === newRule.code &&
                  r.filePattern === newRule.fileName &&
                  r.lineNumber === newRule.lineNumber
              );
              expect(newRuleInFile).toBeDefined();
            } finally {
              // Restore original function
              (vscode.workspace as any).getWorkspaceFolder = originalGetWorkspaceFolder;
            }
          }
        ),
        { numRuns: 15 }
      );
    });
  });
});
