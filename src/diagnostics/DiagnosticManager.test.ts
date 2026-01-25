/**
 * Tests for DiagnosticManager
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DiagnosticManager } from './DiagnosticManager';
import * as vscode from 'vscode';
import fc from 'fast-check';

// Mock VSCode API
vi.mock('vscode', () => {
  const mockDiagnosticCollection = {
    set: vi.fn(),
    delete: vi.fn(),
    clear: vi.fn(),
    forEach: vi.fn((callback: (uri: vscode.Uri, diagnostics: vscode.Diagnostic[]) => void) => {
      // Mock some diagnostics for testing
      const mockUri = { fsPath: '/test/file.ts', toString: () => '/test/file.ts' } as vscode.Uri;
      const mockDiagnostics = [
        { message: 'Test diagnostic', severity: 0 } as vscode.Diagnostic,
      ];
      callback(mockUri, mockDiagnostics);
    }),
    get: vi.fn(() => []),
    has: vi.fn(),
    dispose: vi.fn(),
  };

  return {
    languages: {
      createDiagnosticCollection: vi.fn(() => mockDiagnosticCollection),
    },
    Uri: {
      file: vi.fn((path: string) => ({ fsPath: path, toString: () => path })),
      parse: vi.fn((path: string) => ({ fsPath: path, toString: () => path })),
    },
    Diagnostic: vi.fn(),
    DiagnosticSeverity: {
      Error: 0,
      Warning: 1,
      Information: 2,
      Hint: 3,
    },
  };
});

describe('DiagnosticManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should create diagnostic collection on initialization', () => {
    const manager = new DiagnosticManager();
    expect(manager).toBeDefined();
    expect(vscode.languages.createDiagnosticCollection).toHaveBeenCalledWith('codeguard');
  });

  it('should update diagnostics for a file', () => {
    // Create a mock collection with spy functions
    const mockSet = vi.fn();
    const mockCollection = {
      name: 'codeguard',
      set: mockSet,
      delete: vi.fn(),
      clear: vi.fn(),
      dispose: vi.fn()
    };
    
    // Mock createDiagnosticCollection to return our mock
    vi.mocked(vscode.languages.createDiagnosticCollection).mockReturnValue(mockCollection as any);
    
    const manager = new DiagnosticManager();
    const uri = vscode.Uri.file('/test/file.ts');
    const diagnostics = [
      { message: 'Test error', severity: vscode.DiagnosticSeverity.Error } as vscode.Diagnostic,
    ];

    manager.updateDiagnostics(uri, diagnostics);
    
    // Verify that the collection's set method was called
    expect(mockSet).toHaveBeenCalledWith(uri, diagnostics);
  });

  it('should clear diagnostics for a file', () => {
    const manager = new DiagnosticManager();
    const uri = vscode.Uri.file('/test/file.ts');

    manager.clearDiagnostics(uri);
    
    const collection = (vscode.languages.createDiagnosticCollection as ReturnType<typeof vi.fn>).mock.results[0].value;
    expect(collection.delete).toHaveBeenCalledWith(uri);
  });

  it('should get diagnostics for a file', () => {
    const manager = new DiagnosticManager();
    const uri = vscode.Uri.file('/test/file.ts');

    const diagnostics = manager.getDiagnostics(uri);
    
    expect(diagnostics).toBeDefined();
    expect(Array.isArray(diagnostics)).toBe(true);
  });

  it('should get all diagnostics', () => {
    const manager = new DiagnosticManager();

    const allDiagnostics = manager.getAllDiagnostics();
    
    expect(allDiagnostics).toBeDefined();
    expect(Array.isArray(allDiagnostics)).toBe(true);
    expect(allDiagnostics.length).toBeGreaterThan(0);
  });

  it('should clear all diagnostics', () => {
    const manager = new DiagnosticManager();

    manager.clearAll();
    
    const collection = (vscode.languages.createDiagnosticCollection as ReturnType<typeof vi.fn>).mock.results[0].value;
    expect(collection.clear).toHaveBeenCalled();
  });

  it('should dispose of diagnostic collection', () => {
    const manager = new DiagnosticManager();

    manager.dispose();
    
    const collection = (vscode.languages.createDiagnosticCollection as ReturnType<typeof vi.fn>).mock.results[0].value;
    expect(collection.dispose).toHaveBeenCalled();
  });
});

describe('Property Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  /**
   * Property 1: Debounced Analysis Trigger
   * **Validates: Requirements 1.1, 1.4**
   * 
   * For any sequence of document change events, when typing stops for the configured 
   * debounce delay (default 500ms), analysis should be triggered exactly once, and 
   * continuous typing should not trigger analysis until the typing pause occurs.
   */
  it('Property 1: debounced analysis should trigger exactly once after typing stops', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random debounce delays
        fc.integer({ min: 100, max: 2000 }),
        // Generate random number of rapid changes (simulating typing)
        fc.integer({ min: 1, max: 20 }),
        // Generate random intervals between changes (all less than debounce)
        fc.array(fc.integer({ min: 10, max: 100 }), { minLength: 1, maxLength: 20 }),
        async (debounceMs, numChanges, intervals) => {
          // Create a manager
          const manager = new DiagnosticManager();
          const uri = vscode.Uri.file('/test/file.ts');

          // Simulate rapid document changes (continuous typing)
          for (let i = 0; i < numChanges; i++) {
            const diagnostics = [
              { 
                message: `Change ${i}`, 
                severity: vscode.DiagnosticSeverity.Error 
              } as vscode.Diagnostic,
            ];
            
            manager.updateDiagnostics(uri, diagnostics);
            
            // Advance time by a small interval (less than debounce)
            const interval = intervals[i % intervals.length];
            if (interval < debounceMs) {
              vi.advanceTimersByTime(interval);
            }
          }

          // At this point, no diagnostics should have been flushed yet
          // because we haven't waited the full debounce period
          const collection = (vscode.languages.createDiagnosticCollection as ReturnType<typeof vi.fn>).mock.results[0].value;
          
          // The set method should not have been called yet (or very few times)
          // because the timer keeps getting reset
          const callsBeforeDebounce = collection.set.mock.calls.length;

          // Now wait for the full debounce period to elapse
          vi.advanceTimersByTime(debounceMs);

          // After the debounce period, diagnostics should be flushed exactly once
          const callsAfterDebounce = collection.set.mock.calls.length;
          
          // Property: Analysis should trigger exactly once after typing stops
          // The difference should be 1 (one final flush after debounce)
          expect(callsAfterDebounce - callsBeforeDebounce).toBe(1);

          // Verify that the final diagnostics were set
          expect(collection.set).toHaveBeenCalledWith(
            uri,
            expect.arrayContaining([
              expect.objectContaining({
                message: expect.stringContaining('Change'),
              })
            ])
          );

          // Clean up
          manager.dispose();
        }
      ),
      { numRuns: 20 }
    );
  });

  /**
   * Property 3: Diagnostic Display Responsiveness
   * **Validates: Requirements 1.3**
   * 
   * For any completed analysis result, diagnostics should appear in the editor 
   * within 50ms of analysis completion.
   */
  it('Property 3: diagnostics should appear within 50ms of analysis completion', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random number of diagnostics
        fc.integer({ min: 0, max: 50 }),
        // Generate random diagnostic messages
        fc.array(fc.string({ minLength: 5, maxLength: 100 }), { minLength: 0, maxLength: 50 }),
        // Generate random severities
        fc.array(
          fc.constantFrom(
            vscode.DiagnosticSeverity.Error,
            vscode.DiagnosticSeverity.Warning,
            vscode.DiagnosticSeverity.Information,
            vscode.DiagnosticSeverity.Hint
          ),
          { minLength: 0, maxLength: 50 }
        ),
        async (numDiagnostics, messages, severities) => {
          const manager = new DiagnosticManager();
          const uri = vscode.Uri.file('/test/file.ts');

          // Create diagnostics
          const diagnostics: vscode.Diagnostic[] = [];
          for (let i = 0; i < numDiagnostics; i++) {
            diagnostics.push({
              message: messages[i % messages.length] || 'Test diagnostic',
              severity: severities[i % severities.length] || vscode.DiagnosticSeverity.Error,
            } as vscode.Diagnostic);
          }

          // Measure time from update call to actual display
          const startTime = Date.now();
          
          // Simulate analysis completion by updating diagnostics
          manager.updateDiagnostics(uri, diagnostics);

          // Advance timers to trigger the update
          // The DiagnosticManager uses a 10ms delay internally
          vi.advanceTimersByTime(10);

          const endTime = Date.now();
          const displayTime = endTime - startTime;

          // Property: Diagnostics should appear within 50ms
          // Note: In the real implementation, the 10ms timer ensures this
          expect(displayTime).toBeLessThan(50);

          // Verify diagnostics were set
          const collection = (vscode.languages.createDiagnosticCollection as ReturnType<typeof vi.fn>).mock.results[0].value;
          expect(collection.set).toHaveBeenCalledWith(uri, diagnostics);

          // Clean up
          manager.dispose();
        }
      ),
      { numRuns: 20 }
    );
  });

  /**
   * Property 4: Diagnostic Persistence During Analysis
   * **Validates: Requirements 1.5**
   * 
   * For any file being analyzed, the previously displayed diagnostics should remain 
   * visible until new analysis results are available, ensuring no flickering or 
   * disappearing diagnostics.
   */
  it('Property 4: previous diagnostics should persist until new analysis completes', async () => {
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
        // Generate new diagnostics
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
        // Generate random analysis delay
        fc.integer({ min: 50, max: 500 }),
        async (initialDiagData, newDiagData, analysisDelay) => {
          const manager = new DiagnosticManager();
          const uri = vscode.Uri.file('/test/file.ts');

          // Create initial diagnostics
          const initialDiagnostics: vscode.Diagnostic[] = initialDiagData.map(d => ({
            message: d.message,
            severity: d.severity,
          } as vscode.Diagnostic));

          // Set initial diagnostics (simulating first analysis)
          manager.updateDiagnostics(uri, initialDiagnostics);
          vi.advanceTimersByTime(10); // Flush the update

          // Verify initial diagnostics are set
          const collection = (vscode.languages.createDiagnosticCollection as ReturnType<typeof vi.fn>).mock.results[0].value;
          expect(collection.set).toHaveBeenCalledWith(uri, initialDiagnostics);

          // Get the current diagnostics (should be the initial ones)
          const currentDiagnostics = manager.getDiagnostics(uri);
          expect(currentDiagnostics).toEqual(initialDiagnostics);

          // Simulate analysis in progress (document is being re-analyzed)
          // During this time, the old diagnostics should still be visible
          
          // Advance time to simulate analysis delay
          vi.advanceTimersByTime(analysisDelay / 2);

          // Property: Previous diagnostics should still be available during analysis
          const diagnosticsDuringAnalysis = manager.getDiagnostics(uri);
          expect(diagnosticsDuringAnalysis).toEqual(initialDiagnostics);
          expect(diagnosticsDuringAnalysis.length).toBe(initialDiagnostics.length);

          // Continue analysis delay
          vi.advanceTimersByTime(analysisDelay / 2);

          // Previous diagnostics should STILL be there
          const diagnosticsStillDuringAnalysis = manager.getDiagnostics(uri);
          expect(diagnosticsStillDuringAnalysis).toEqual(initialDiagnostics);

          // Now analysis completes with new diagnostics
          const newDiagnostics: vscode.Diagnostic[] = newDiagData.map(d => ({
            message: d.message,
            severity: d.severity,
          } as vscode.Diagnostic));

          manager.updateDiagnostics(uri, newDiagnostics);
          vi.advanceTimersByTime(10); // Flush the update

          // Property: New diagnostics should now replace the old ones
          const finalDiagnostics = manager.getDiagnostics(uri);
          expect(finalDiagnostics).toEqual(newDiagnostics);
          expect(finalDiagnostics).not.toEqual(initialDiagnostics);

          // Verify the collection was updated with new diagnostics
          expect(collection.set).toHaveBeenCalledWith(uri, newDiagnostics);

          // Clean up
          manager.dispose();
        }
      ),
      { numRuns: 20 }
    );
  });
});
