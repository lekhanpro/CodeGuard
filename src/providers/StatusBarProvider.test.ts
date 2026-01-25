/**
 * Tests for StatusBarProvider
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StatusBarProvider } from './StatusBarProvider';
import { DiagnosticManager } from '../diagnostics/DiagnosticManager';
import * as vscode from 'vscode';
import fc from 'fast-check';

// Mock VSCode API
vi.mock('vscode', () => {
  const mockStatusBarItem = {
    text: '',
    tooltip: '',
    command: '',
    backgroundColor: undefined as vscode.ThemeColor | undefined,
    show: vi.fn(),
    hide: vi.fn(),
    dispose: vi.fn(),
  };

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
    window: {
      createStatusBarItem: vi.fn(() => mockStatusBarItem),
    },
    Uri: {
      file: vi.fn((path: string) => ({ fsPath: path, toString: () => path })),
      parse: vi.fn((path: string) => ({ fsPath: path, toString: () => path })),
    },
    StatusBarAlignment: {
      Left: 1,
      Right: 2,
    },
    DiagnosticSeverity: {
      Error: 0,
      Warning: 1,
      Information: 2,
      Hint: 3,
    },
    ThemeColor: vi.fn((id: string) => ({ id })),
  };
});

describe('StatusBarProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should create status bar item on initialization', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new StatusBarProvider(diagnosticManager);

    expect(vscode.window.createStatusBarItem).toHaveBeenCalledWith(
      vscode.StatusBarAlignment.Right,
      100
    );

    const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
    expect(statusBarItem.show).toHaveBeenCalled();
    expect(statusBarItem.command).toBe('workbench.actions.view.problems');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should show clean state when no diagnostics', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new StatusBarProvider(diagnosticManager);

    const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
    
    expect(statusBarItem.text).toContain('CodeGuard');
    expect(statusBarItem.text).toContain('$(check)');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should display error count', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new StatusBarProvider(diagnosticManager);

    // Add some diagnostics
    const uri = vscode.Uri.file('/test/file.ts');
    const diagnostics = [
      { message: 'Error 1', severity: vscode.DiagnosticSeverity.Error } as vscode.Diagnostic,
      { message: 'Error 2', severity: vscode.DiagnosticSeverity.Error } as vscode.Diagnostic,
    ];

    diagnosticManager.updateDiagnostics(uri, diagnostics);
    provider.update();

    const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
    
    expect(statusBarItem.text).toContain('$(error)');
    expect(statusBarItem.text).toContain('2');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should display warning count', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new StatusBarProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const diagnostics = [
      { message: 'Warning 1', severity: vscode.DiagnosticSeverity.Warning } as vscode.Diagnostic,
    ];

    diagnosticManager.updateDiagnostics(uri, diagnostics);
    provider.update();

    const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
    
    expect(statusBarItem.text).toContain('$(warning)');
    expect(statusBarItem.text).toContain('1');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should display info count', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new StatusBarProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const diagnostics = [
      { message: 'Info 1', severity: vscode.DiagnosticSeverity.Information } as vscode.Diagnostic,
      { message: 'Hint 1', severity: vscode.DiagnosticSeverity.Hint } as vscode.Diagnostic,
    ];

    diagnosticManager.updateDiagnostics(uri, diagnostics);
    provider.update();

    const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
    
    expect(statusBarItem.text).toContain('$(info)');
    expect(statusBarItem.text).toContain('2');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should display mixed severity counts', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new StatusBarProvider(diagnosticManager);

    const uri = vscode.Uri.file('/test/file.ts');
    const diagnostics = [
      { message: 'Error 1', severity: vscode.DiagnosticSeverity.Error } as vscode.Diagnostic,
      { message: 'Warning 1', severity: vscode.DiagnosticSeverity.Warning } as vscode.Diagnostic,
      { message: 'Warning 2', severity: vscode.DiagnosticSeverity.Warning } as vscode.Diagnostic,
      { message: 'Info 1', severity: vscode.DiagnosticSeverity.Information } as vscode.Diagnostic,
    ];

    diagnosticManager.updateDiagnostics(uri, diagnostics);
    provider.update();

    const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
    
    expect(statusBarItem.text).toContain('$(error)');
    expect(statusBarItem.text).toContain('1');
    expect(statusBarItem.text).toContain('$(warning)');
    expect(statusBarItem.text).toContain('2');
    expect(statusBarItem.text).toContain('$(info)');
    expect(statusBarItem.text).toContain('1');

    provider.dispose();
    diagnosticManager.dispose();
  });

  it('should dispose of status bar item', () => {
    const diagnosticManager = new DiagnosticManager();
    const provider = new StatusBarProvider(diagnosticManager);

    provider.dispose();

    const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
    expect(statusBarItem.dispose).toHaveBeenCalled();

    diagnosticManager.dispose();
  });
});

describe('Property Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Property 20: Status Bar Issue Count Accuracy
   * **Validates: Requirements 11.1**
   * 
   * For any set of diagnostics across all open files, the status bar should display 
   * the total count of issues grouped by severity (errors, warnings, info) and the 
   * count should update immediately when diagnostics change.
   */
  it('Property 20: status bar should accurately count issues by severity', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random number of files
        fc.integer({ min: 1, max: 10 }),
        // Generate random diagnostics for each file
        fc.array(
          fc.record({
            // File path
            path: fc.string({ minLength: 5, maxLength: 50 }).map(s => `/test/${s}.ts`),
            // Diagnostics for this file
            diagnostics: fc.array(
              fc.record({
                message: fc.string({ minLength: 5, maxLength: 100 }),
                severity: fc.constantFrom(
                  vscode.DiagnosticSeverity.Error,
                  vscode.DiagnosticSeverity.Warning,
                  vscode.DiagnosticSeverity.Information,
                  vscode.DiagnosticSeverity.Hint
                ),
              }),
              { minLength: 0, maxLength: 20 }
            ),
          }),
          { minLength: 1, maxLength: 10 }
        ),
        async (numFiles, filesData) => {
          const diagnosticManager = new DiagnosticManager();
          const provider = new StatusBarProvider(diagnosticManager);

          // Calculate expected counts
          let expectedErrors = 0;
          let expectedWarnings = 0;
          let expectedInfo = 0;

          // Add diagnostics for each file
          for (const fileData of filesData.slice(0, numFiles)) {
            const uri = vscode.Uri.file(fileData.path);
            const diagnostics: vscode.Diagnostic[] = fileData.diagnostics.map(d => {
              // Count expected values
              switch (d.severity) {
                case vscode.DiagnosticSeverity.Error:
                  expectedErrors++;
                  break;
                case vscode.DiagnosticSeverity.Warning:
                  expectedWarnings++;
                  break;
                case vscode.DiagnosticSeverity.Information:
                case vscode.DiagnosticSeverity.Hint:
                  expectedInfo++;
                  break;
              }

              return {
                message: d.message,
                severity: d.severity,
              } as vscode.Diagnostic;
            });

            diagnosticManager.updateDiagnostics(uri, diagnostics);
          }

          // Flush pending updates so status bar can read them
          diagnosticManager.flush();

          // Update the status bar
          provider.update();

          // Get the status bar item
          const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;

          // Property: Status bar should accurately reflect the counts
          const totalIssues = expectedErrors + expectedWarnings + expectedInfo;

          if (totalIssues === 0) {
            // Should show clean state
            expect(statusBarItem.text).toContain('$(check)');
            expect(statusBarItem.text).toContain('CodeGuard');
          } else {
            // Should show counts
            expect(statusBarItem.text).toContain('CodeGuard');

            if (expectedErrors > 0) {
              expect(statusBarItem.text).toContain('$(error)');
              expect(statusBarItem.text).toContain(expectedErrors.toString());
            }

            if (expectedWarnings > 0) {
              expect(statusBarItem.text).toContain('$(warning)');
              expect(statusBarItem.text).toContain(expectedWarnings.toString());
            }

            if (expectedInfo > 0) {
              expect(statusBarItem.text).toContain('$(info)');
              expect(statusBarItem.text).toContain(expectedInfo.toString());
            }
          }

          // Property: Tooltip should contain detailed counts
          const tooltip = statusBarItem.tooltip as string;
          expect(tooltip).toBeDefined();
          
          if (totalIssues > 0) {
            expect(tooltip).toContain('CodeGuard Analysis Results');
            
            if (expectedErrors > 0) {
              expect(tooltip).toContain(`${expectedErrors} error`);
            }
            
            if (expectedWarnings > 0) {
              expect(tooltip).toContain(`${expectedWarnings} warning`);
            }
            
            if (expectedInfo > 0) {
              expect(tooltip).toContain(`${expectedInfo} suggestion`);
            }
          }

          // Property: Background color should reflect severity
          if (expectedErrors > 0) {
            expect(statusBarItem.backgroundColor).toBeDefined();
            expect((statusBarItem.backgroundColor as any)?.id).toBe('statusBarItem.errorBackground');
          } else if (expectedWarnings > 0) {
            expect(statusBarItem.backgroundColor).toBeDefined();
            expect((statusBarItem.backgroundColor as any)?.id).toBe('statusBarItem.warningBackground');
          } else if (totalIssues === 0) {
            expect(statusBarItem.backgroundColor).toBeUndefined();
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
   * Property 20 (Part 2): Status bar should update immediately when diagnostics change
   * **Validates: Requirements 11.1**
   * 
   * This test verifies that the status bar updates reflect changes to diagnostics
   * immediately when update() is called.
   */
  it('Property 20: status bar should update immediately when diagnostics change', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate initial diagnostics
        fc.array(
          fc.record({
            message: fc.string({ minLength: 5, maxLength: 50 }),
            severity: fc.constantFrom(
              vscode.DiagnosticSeverity.Error,
              vscode.DiagnosticSeverity.Warning,
              vscode.DiagnosticSeverity.Information
            ),
          }),
          { minLength: 1, maxLength: 10 }
        ),
        // Generate updated diagnostics
        fc.array(
          fc.record({
            message: fc.string({ minLength: 5, maxLength: 50 }),
            severity: fc.constantFrom(
              vscode.DiagnosticSeverity.Error,
              vscode.DiagnosticSeverity.Warning,
              vscode.DiagnosticSeverity.Information
            ),
          }),
          { minLength: 0, maxLength: 10 }
        ),
        async (initialDiagData, updatedDiagData) => {
          const diagnosticManager = new DiagnosticManager();
          const provider = new StatusBarProvider(diagnosticManager);
          const uri = vscode.Uri.file('/test/file.ts');

          // Set initial diagnostics
          const initialDiagnostics: vscode.Diagnostic[] = initialDiagData.map(d => ({
            message: d.message,
            severity: d.severity,
          } as vscode.Diagnostic));

          diagnosticManager.updateDiagnostics(uri, initialDiagnostics);
          provider.update();

          // Get initial status bar state
          const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;
          const initialText = statusBarItem.text;

          // Count initial diagnostics
          const initialErrors = initialDiagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Error).length;
          const initialWarnings = initialDiagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Warning).length;
          const initialInfo = initialDiagnostics.filter(
            d => d.severity === vscode.DiagnosticSeverity.Information || d.severity === vscode.DiagnosticSeverity.Hint
          ).length;

          // Update diagnostics
          const updatedDiagnostics: vscode.Diagnostic[] = updatedDiagData.map(d => ({
            message: d.message,
            severity: d.severity,
          } as vscode.Diagnostic));

          diagnosticManager.updateDiagnostics(uri, updatedDiagnostics);
          provider.update();

          // Get updated status bar state
          const updatedText = statusBarItem.text;

          // Count updated diagnostics
          const updatedErrors = updatedDiagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Error).length;
          const updatedWarnings = updatedDiagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Warning).length;
          const updatedInfo = updatedDiagnostics.filter(
            d => d.severity === vscode.DiagnosticSeverity.Information || d.severity === vscode.DiagnosticSeverity.Hint
          ).length;

          // Property: Status bar should reflect the updated counts
          if (updatedErrors > 0) {
            expect(updatedText).toContain('$(error)');
            expect(updatedText).toContain(updatedErrors.toString());
          }

          if (updatedWarnings > 0) {
            expect(updatedText).toContain('$(warning)');
            expect(updatedText).toContain(updatedWarnings.toString());
          }

          if (updatedInfo > 0) {
            expect(updatedText).toContain('$(info)');
            expect(updatedText).toContain(updatedInfo.toString());
          }

          // Property: If counts changed, the text should be different
          const countsChanged = 
            initialErrors !== updatedErrors ||
            initialWarnings !== updatedWarnings ||
            initialInfo !== updatedInfo;

          if (countsChanged) {
            expect(updatedText).not.toBe(initialText);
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
   * Property 20 (Part 3): Status bar should aggregate diagnostics across multiple files
   * **Validates: Requirements 11.1**
   * 
   * This test verifies that the status bar correctly aggregates diagnostics
   * from multiple files.
   */
  it('Property 20: status bar should aggregate diagnostics across multiple files', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate multiple files with diagnostics
        fc.array(
          fc.record({
            path: fc.string({ minLength: 5, maxLength: 30 }).map(s => `/test/${s}.ts`),
            errors: fc.integer({ min: 0, max: 5 }),
            warnings: fc.integer({ min: 0, max: 5 }),
            info: fc.integer({ min: 0, max: 5 }),
          }),
          { minLength: 1, maxLength: 5 }
        ),
        async (filesData) => {
          const diagnosticManager = new DiagnosticManager();
          const provider = new StatusBarProvider(diagnosticManager);

          let totalErrors = 0;
          let totalWarnings = 0;
          let totalInfo = 0;

          // Add diagnostics for each file
          for (const fileData of filesData) {
            const uri = vscode.Uri.file(fileData.path);
            const diagnostics: vscode.Diagnostic[] = [];

            // Add errors
            for (let i = 0; i < fileData.errors; i++) {
              diagnostics.push({
                message: `Error ${i}`,
                severity: vscode.DiagnosticSeverity.Error,
              } as vscode.Diagnostic);
              totalErrors++;
            }

            // Add warnings
            for (let i = 0; i < fileData.warnings; i++) {
              diagnostics.push({
                message: `Warning ${i}`,
                severity: vscode.DiagnosticSeverity.Warning,
              } as vscode.Diagnostic);
              totalWarnings++;
            }

            // Add info
            for (let i = 0; i < fileData.info; i++) {
              diagnostics.push({
                message: `Info ${i}`,
                severity: vscode.DiagnosticSeverity.Information,
              } as vscode.Diagnostic);
              totalInfo++;
            }

            diagnosticManager.updateDiagnostics(uri, diagnostics);
          }

          // Update the status bar
          provider.update();

          // Get the status bar item
          const statusBarItem = (vscode.window.createStatusBarItem as ReturnType<typeof vi.fn>).mock.results[0].value;

          // Property: Status bar should show aggregated counts from all files
          const totalIssues = totalErrors + totalWarnings + totalInfo;

          if (totalIssues === 0) {
            expect(statusBarItem.text).toContain('$(check)');
          } else {
            if (totalErrors > 0) {
              expect(statusBarItem.text).toContain('$(error)');
              expect(statusBarItem.text).toContain(totalErrors.toString());
            }

            if (totalWarnings > 0) {
              expect(statusBarItem.text).toContain('$(warning)');
              expect(statusBarItem.text).toContain(totalWarnings.toString());
            }

            if (totalInfo > 0) {
              expect(statusBarItem.text).toContain('$(info)');
              expect(statusBarItem.text).toContain(totalInfo.toString());
            }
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
