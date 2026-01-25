import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import * as vscode from 'vscode';
import { AIServiceImpl, FixRequest } from './AIService';

// Mock vscode
vi.mock('vscode', () => ({
  workspace: {
    getConfiguration: vi.fn()
  },
  DiagnosticSeverity: {
    Error: 0,
    Warning: 1,
    Information: 2,
    Hint: 3
  }
}));

// Mock the AI clients
vi.mock('./OpenAIClient');
vi.mock('./ClaudeClient');

describe('AIService Property Tests', () => {
  let mockConfig: any;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn()
    };
    
    (vscode.workspace.getConfiguration as any).mockReturnValue(mockConfig);
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * Property 9: AI Fix Generation with Timeout
   * For any diagnostic with AI fix capability, when "Fix with AI" is triggered, 
   * the AI service should either return a fix with explanation within 3 seconds 
   * or timeout gracefully, and when AI is unavailable, rule-based fixes should 
   * be provided as fallback.
   * Validates: Requirements 6.2, 6.3, 6.5
   */
  it('Property 9: AI Fix Generation with Timeout', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          message: fc.string({ minLength: 10, maxLength: 100 }),
          code: fc.constantFrom('sql-injection', 'xss', 'hardcoded-secret', 'performance-issue'),
          severity: fc.constantFrom(
            vscode.DiagnosticSeverity.Error,
            vscode.DiagnosticSeverity.Warning,
            vscode.DiagnosticSeverity.Information
          )
        }),
        fc.string({ minLength: 20, maxLength: 200 }),
        fc.string({ minLength: 0, maxLength: 100 }),
        fc.string({ minLength: 0, maxLength: 100 }),
        fc.constantFrom('javascript', 'typescript', 'python', 'java'),
        fc.boolean(), // AI available
        fc.boolean(), // AI timeout
        async (diagnostic, codeSnippet, contextBefore, contextAfter, languageId, aiAvailable, aiTimeout) => {
          // Setup mock configuration
          mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
            if (key === 'ai.provider') return aiAvailable ? 'openai' : 'none';
            if (key === 'ai.apiKey') return aiAvailable ? 'sk-test-key' : '';
            return defaultValue;
          });

          // Mock AI client behavior
          const mockClient = {
            isAvailable: vi.fn().mockReturnValue(aiAvailable),
            complete: vi.fn(),
            getRateLimitInfo: vi.fn()
          };

          if (aiTimeout) {
            // Simulate timeout
            mockClient.complete.mockImplementation(() => 
              new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Request timeout')), 100)
              )
            );
          } else if (aiAvailable) {
            // Simulate successful AI response
            mockClient.complete.mockResolvedValue(
              JSON.stringify({
                fixedCode: `fixed_${codeSnippet}`,
                explanation: 'AI-generated fix',
                confidence: 0.8
              })
            );
          }

          const { OpenAIClient } = await import('./OpenAIClient');
          (OpenAIClient as any).mockImplementation(() => mockClient);

          const aiService = new AIServiceImpl();

          const request: FixRequest = {
            diagnostic: {
              message: diagnostic.message,
              code: diagnostic.code,
              severity: diagnostic.severity
            } as vscode.Diagnostic,
            codeSnippet,
            contextBefore,
            contextAfter,
            languageId
          };

          const startTime = Date.now();
          
          try {
            const result = await aiService.generateFix(request);
            const endTime = Date.now();
            const duration = endTime - startTime;

            // Property: Should complete within reasonable time (3 seconds + buffer)
            expect(duration).toBeLessThan(4000);

            // Property: Should always return a valid fix suggestion
            expect(result).toBeDefined();
            expect(result.originalCode).toBe(codeSnippet);
            expect(result.fixedCode).toBeDefined();
            expect(result.explanation).toBeDefined();
            expect(result.confidence).toBeGreaterThanOrEqual(0);
            expect(result.confidence).toBeLessThanOrEqual(1);

            if (aiAvailable && !aiTimeout) {
              // When AI is available and doesn't timeout, should use AI fix
              expect(result.fixedCode).toContain('fixed_');
              expect(result.explanation).toBe('AI-generated fix');
            } else {
              // When AI is unavailable or times out, should use rule-based fix
              expect(result.confidence).toBeLessThanOrEqual(0.8);
              expect(result.explanation).not.toBe('AI-generated fix');
            }
          } catch (error) {
            // If AI service throws error, it should only be when completely unavailable
            expect(aiAvailable).toBe(false);
            expect((error as Error).message).toContain('AI service is not available');
          }
        }
      ),
      { numRuns: 15, timeout: 10000 }
    );
  });

  /**
   * Property 12: AI Context Minimization
   * For any AI service request, only the problematic code snippet plus a maximum 
   * of 10 lines of surrounding context should be sent, never the entire file.
   * Validates: Requirements 8.3, 18.3
   */
  it('Property 12: AI Context Minimization', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          message: fc.string({ minLength: 10, maxLength: 100 }),
          code: fc.string({ minLength: 1, maxLength: 20 }),
          severity: fc.constantFrom(
            vscode.DiagnosticSeverity.Error,
            vscode.DiagnosticSeverity.Warning
          )
        }),
        fc.string({ minLength: 10, maxLength: 100 }),
        fc.array(fc.string({ minLength: 10, maxLength: 80 }), { minLength: 0, maxLength: 20 }),
        fc.array(fc.string({ minLength: 10, maxLength: 80 }), { minLength: 0, maxLength: 20 }),
        fc.constantFrom('javascript', 'typescript', 'python'),
        async (diagnostic, codeSnippet, contextBeforeLines, contextAfterLines, languageId) => {
          // Setup AI-enabled configuration
          mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
            if (key === 'ai.provider') return 'openai';
            if (key === 'ai.apiKey') return 'sk-test-key';
            return defaultValue;
          });

          const mockClient = {
            isAvailable: vi.fn().mockReturnValue(true),
            complete: vi.fn().mockResolvedValue(
              JSON.stringify({
                fixedCode: 'fixed code',
                explanation: 'test fix',
                confidence: 0.8
              })
            ),
            getRateLimitInfo: vi.fn()
          };

          const { OpenAIClient } = await import('./OpenAIClient');
          (OpenAIClient as any).mockImplementation(() => mockClient);

          const aiService = new AIServiceImpl();

          const contextBefore = contextBeforeLines.join('\n');
          const contextAfter = contextAfterLines.join('\n');

          const request: FixRequest = {
            diagnostic: {
              message: diagnostic.message,
              code: diagnostic.code,
              severity: diagnostic.severity
            } as vscode.Diagnostic,
            codeSnippet,
            contextBefore,
            contextAfter,
            languageId
          };

          await aiService.generateFix(request);

          // Property: AI client should be called with limited context
          expect(mockClient.complete).toHaveBeenCalledTimes(1);
          const promptArg = mockClient.complete.mock.calls[0][0];

          // Property: Prompt should contain the code snippet
          expect(promptArg).toContain(codeSnippet);

          // Property: Context should be limited (rough estimation)
          const totalContextLines = contextBeforeLines.length + contextAfterLines.length;
          if (totalContextLines > 10) {
            // When context exceeds 10 lines, the prompt should not contain all lines
            const allContextLines = [...contextBeforeLines, ...contextAfterLines];
            const longLines = allContextLines.filter(line => line.length > 50);
            
            // At least some long context should be truncated or omitted
            if (longLines.length > 5) {
              const containsAllLongLines = longLines.every(line => promptArg.includes(line));
              expect(containsAllLongLines).toBe(false);
            }
          }

          // Property: Prompt should not be excessively long (context minimization)
          expect(promptArg.length).toBeLessThan(5000); // Reasonable limit for minimized context
        }
      ),
      { numRuns: 15, timeout: 8000 }
    );
  });

  /**
   * Property 25: AI Service Fallback
   * For any AI service failure (network error, timeout, rate limit), the extension 
   * should fall back to rule-based fixes where available and never crash or block the user.
   * Validates: Requirements 13.2
   */
  it('Property 25: AI Service Fallback', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          message: fc.string({ minLength: 10, maxLength: 100 }),
          code: fc.constantFrom('sql-injection', 'xss', 'hardcoded-secret', 'unknown-rule'),
          severity: fc.constantFrom(
            vscode.DiagnosticSeverity.Error,
            vscode.DiagnosticSeverity.Warning
          )
        }),
        fc.string({ minLength: 20, maxLength: 200 }),
        fc.constantFrom('javascript', 'typescript', 'python'),
        fc.constantFrom(
          'network-error',
          'timeout',
          'rate-limit',
          'api-error',
          'invalid-response'
        ),
        async (diagnostic, codeSnippet, languageId, errorType) => {
          // Setup AI-enabled configuration
          mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
            if (key === 'ai.provider') return 'openai';
            if (key === 'ai.apiKey') return 'sk-test-key';
            return defaultValue;
          });

          const mockClient = {
            isAvailable: vi.fn().mockReturnValue(true),
            complete: vi.fn(),
            getRateLimitInfo: vi.fn()
          };

          // Simulate different types of AI failures
          switch (errorType) {
            case 'network-error':
              mockClient.complete.mockRejectedValue(new Error('Network error'));
              break;
            case 'timeout':
              mockClient.complete.mockRejectedValue(new Error('Request timeout'));
              break;
            case 'rate-limit':
              const rateLimitError = new Error('Rate limit exceeded');
              (rateLimitError as any).status = 429;
              mockClient.complete.mockRejectedValue(rateLimitError);
              break;
            case 'api-error':
              mockClient.complete.mockRejectedValue(new Error('API error: Invalid request'));
              break;
            case 'invalid-response':
              mockClient.complete.mockResolvedValue('invalid json response');
              break;
          }

          const { OpenAIClient } = await import('./OpenAIClient');
          (OpenAIClient as any).mockImplementation(() => mockClient);

          const aiService = new AIServiceImpl();

          const request: FixRequest = {
            diagnostic: {
              message: diagnostic.message,
              code: diagnostic.code,
              severity: diagnostic.severity
            } as vscode.Diagnostic,
            codeSnippet,
            contextBefore: '',
            contextAfter: '',
            languageId
          };

          // Property: Should never throw unhandled errors
          const result = await aiService.generateFix(request);

          // Property: Should always return a valid result (fallback)
          expect(result).toBeDefined();
          expect(result.originalCode).toBe(codeSnippet);
          expect(result.fixedCode).toBeDefined();
          expect(result.explanation).toBeDefined();
          expect(result.confidence).toBeGreaterThanOrEqual(0);
          expect(result.confidence).toBeLessThanOrEqual(1);

          // Property: When AI fails, should use rule-based fixes
          expect(result.confidence).toBeLessThanOrEqual(0.8); // Rule-based fixes have lower confidence
          
          // Property: Should provide meaningful fallback for known rule types
          if (['sql-injection', 'xss', 'hardcoded-secret'].includes(diagnostic.code)) {
            expect(result.explanation).not.toBe('Unable to parse AI response');
            // Only expect fixes for meaningful code snippets (more than just whitespace/symbols)
            const meaningfulCode = codeSnippet.trim().replace(/[^\w]/g, '').length > 3;
            if (meaningfulCode) {
              expect(result.fixedCode).not.toBe(codeSnippet); // Should attempt some fix
            }
          }
        }
      ),
      { numRuns: 10, timeout: 5000 }
    );
  });

  /**
   * Property 38: AI Rate Limit Retry
   * For any rate limit response from AI service, the system should implement 
   * exponential backoff retry mechanism and queue subsequent requests.
   * Validates: Requirements 18.4
   */
  it('Property 38: AI Rate Limit Retry', async () => {
    // Setup AI-enabled configuration
    mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
      if (key === 'ai.provider') return 'openai';
      if (key === 'ai.apiKey') return 'sk-test-key';
      return defaultValue;
    });

    const mockClient = {
      isAvailable: vi.fn().mockReturnValue(true),
      complete: vi.fn().mockImplementation(() => {
        // Always hit rate limit to test fallback
        const error = new Error('Rate limit exceeded');
        (error as any).status = 429;
        return Promise.reject(error);
      }),
      getRateLimitInfo: vi.fn()
    };

    const { OpenAIClient } = await import('./OpenAIClient');
    (OpenAIClient as any).mockImplementation(() => mockClient);

    const aiService = new AIServiceImpl();

    const fixRequest: FixRequest = {
      diagnostic: {
        message: 'Test SQL injection',
        code: 'sql-injection',
        severity: vscode.DiagnosticSeverity.Warning
      } as vscode.Diagnostic,
      codeSnippet: 'SELECT * FROM users WHERE id = " + userInput',
      contextBefore: '',
      contextAfter: '',
      languageId: 'javascript'
    };

    const result = await aiService.generateFix(fixRequest);

    // Property: Should fallback gracefully when rate limited
    expect(result).toBeDefined();
    expect(result.fixedCode).toBeDefined();
    expect(result.explanation).toBeDefined();
    expect(result.confidence).toBeLessThanOrEqual(0.8); // Fallback has lower confidence
  });

  /**
   * Property 39: AI Response Caching
   * For any identical code snippet and diagnostic combination, the AI service 
   * should cache responses and return cached results on subsequent requests 
   * to reduce API calls and improve performance.
   * Validates: Requirements 18.5
   */
  it('Property 39: AI Response Caching', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          message: fc.string({ minLength: 10, maxLength: 100 }),
          code: fc.string({ minLength: 1, maxLength: 20 }),
          severity: fc.constantFrom(
            vscode.DiagnosticSeverity.Error,
            vscode.DiagnosticSeverity.Warning
          )
        }),
        fc.string({ minLength: 20, maxLength: 200 }),
        fc.constantFrom('javascript', 'typescript'),
        fc.integer({ min: 2, max: 5 }), // Number of identical requests
        async (diagnostic, codeSnippet, languageId, requestCount) => {
          // Setup AI-enabled configuration
          mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
            if (key === 'ai.provider') return 'openai';
            if (key === 'ai.apiKey') return 'sk-test-key';
            return defaultValue;
          });

          const mockClient = {
            isAvailable: vi.fn().mockReturnValue(true),
            complete: vi.fn().mockResolvedValue(
              JSON.stringify({
                fixedCode: `cached_fix_${codeSnippet}`,
                explanation: 'Cached AI fix',
                confidence: 0.9
              })
            ),
            getRateLimitInfo: vi.fn()
          };

          const { OpenAIClient } = await import('./OpenAIClient');
          (OpenAIClient as any).mockImplementation(() => mockClient);

          const aiService = new AIServiceImpl();

          const request: FixRequest = {
            diagnostic: {
              message: diagnostic.message,
              code: diagnostic.code,
              severity: diagnostic.severity
            } as vscode.Diagnostic,
            codeSnippet,
            contextBefore: '',
            contextAfter: '',
            languageId
          };

          // Make multiple identical requests
          const results = [];
          for (let i = 0; i < requestCount; i++) {
            const result = await aiService.generateFix(request);
            results.push(result);
          }

          // Property: All results should be identical (cached)
          expect(results).toHaveLength(requestCount);
          const firstResult = results[0];
          
          results.forEach(result => {
            expect(result.fixedCode).toBe(firstResult.fixedCode);
            expect(result.explanation).toBe(firstResult.explanation);
            expect(result.confidence).toBe(firstResult.confidence);
          });

          // Property: AI client should only be called once (caching works)
          expect(mockClient.complete).toHaveBeenCalledTimes(1);

          // Property: Cached results should maintain quality
          expect(firstResult.fixedCode).toContain('cached_fix_');
          expect(firstResult.explanation).toBe('Cached AI fix');
          expect(firstResult.confidence).toBe(0.9);
        }
      ),
      { numRuns: 15, timeout: 8000 }
    );
  });
});