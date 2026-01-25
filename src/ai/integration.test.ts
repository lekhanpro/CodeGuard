import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
  },
  Range: class Range {
    constructor(
      public startLine: number,
      public startCharacter: number,
      public endLine: number,
      public endCharacter: number
    ) {}
  }
}));

// Mock fetch for real API simulation
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('AI Service Integration Tests', () => {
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

  it('should work end-to-end with OpenAI when user provides API key', async () => {
    // Simulate user configuration
    mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
      if (key === 'ai.provider') return 'openai';
      if (key === 'ai.apiKey') return 'sk-test-key-12345';
      if (key === 'ai.model') return 'gpt-4';
      return defaultValue;
    });

    // Mock successful OpenAI API response
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'x-ratelimit-remaining-requests': '999',
        'x-ratelimit-limit-requests': '1000'
      }),
      json: vi.fn().mockResolvedValue({
        choices: [
          {
            message: {
              content: JSON.stringify({
                fixedCode: 'const result = db.query("SELECT * FROM users WHERE id = ?", [userInput]);',
                explanation: 'Use parameterized queries to prevent SQL injection attacks. This separates the SQL code from the data, making it impossible for user input to be interpreted as SQL commands.',
                confidence: 0.95
              })
            }
          }
        ]
      })
    });

    const aiService = new AIServiceImpl();

    // Verify service is available
    expect(aiService.isAvailable()).toBe(true);

    // Test fix generation for SQL injection
    const request: FixRequest = {
      diagnostic: {
        message: 'Potential SQL injection vulnerability detected',
        code: 'sql-injection',
        severity: vscode.DiagnosticSeverity.Error,
        range: new vscode.Range(0, 0, 0, 50),
        source: 'codeguard'
      } as vscode.Diagnostic,
      codeSnippet: 'const result = db.query("SELECT * FROM users WHERE id = " + userInput);',
      contextBefore: 'function getUser(userInput) {',
      contextAfter: '  return result;\n}',
      languageId: 'javascript'
    };

    const result = await aiService.generateFix(request);

    // Verify the fix
    expect(result).toBeDefined();
    expect(result.originalCode).toBe(request.codeSnippet);
    expect(result.fixedCode).toContain('?');
    expect(result.fixedCode).toContain('[userInput]');
    expect(result.explanation).toContain('parameterized queries');
    expect(result.confidence).toBeGreaterThan(0.9);

    // Verify API was called correctly
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.openai.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Authorization': 'Bearer sk-test-key-12345',
          'Content-Type': 'application/json'
        })
      })
    );

    const requestBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(requestBody.model).toBe('gpt-4');
    expect(requestBody.messages[1].content).toContain('SQL injection vulnerability');
    expect(requestBody.messages[1].content).toContain(request.codeSnippet);
  });

  it('should work end-to-end with Claude when user provides API key', async () => {
    // Simulate user configuration for Claude
    mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
      if (key === 'ai.provider') return 'claude';
      if (key === 'ai.apiKey') return 'sk-ant-test-key-12345';
      if (key === 'ai.model') return 'claude-3-sonnet-20240229';
      return defaultValue;
    });

    // Mock successful Claude API response
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'anthropic-ratelimit-requests-remaining': '999',
        'anthropic-ratelimit-requests-limit': '1000'
      }),
      json: vi.fn().mockResolvedValue({
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              fixedCode: 'element.textContent = userInput;',
              explanation: 'Use textContent instead of innerHTML to prevent XSS attacks. textContent treats the input as plain text rather than HTML, preventing script execution.',
              confidence: 0.92
            })
          }
        ]
      })
    });

    const aiService = new AIServiceImpl();

    // Verify service is available
    expect(aiService.isAvailable()).toBe(true);

    // Test fix generation for XSS
    const request: FixRequest = {
      diagnostic: {
        message: 'Potential XSS vulnerability detected',
        code: 'xss',
        severity: vscode.DiagnosticSeverity.Error,
        range: new vscode.Range(0, 0, 0, 30),
        source: 'codeguard'
      } as vscode.Diagnostic,
      codeSnippet: 'element.innerHTML = userInput;',
      contextBefore: 'function updateContent(userInput) {',
      contextAfter: '}',
      languageId: 'javascript'
    };

    const result = await aiService.generateFix(request);

    // Verify the fix
    expect(result).toBeDefined();
    expect(result.originalCode).toBe(request.codeSnippet);
    expect(result.fixedCode).toContain('textContent');
    expect(result.explanation).toContain('XSS');
    expect(result.confidence).toBeGreaterThan(0.9);

    // Verify API was called correctly
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-api-key': 'sk-ant-test-key-12345',
          'Content-Type': 'application/json',
          'anthropic-version': '2023-06-01'
        })
      })
    );

    const requestBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(requestBody.model).toBe('claude-3-sonnet-20240229');
    expect(requestBody.messages[0].content).toContain('XSS vulnerability');
  });

  it('should fallback gracefully when API key is invalid', async () => {
    // Simulate user configuration with invalid key
    mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
      if (key === 'ai.provider') return 'openai';
      if (key === 'ai.apiKey') return 'invalid-key';
      return defaultValue;
    });

    // Mock API error response
    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
      json: vi.fn().mockResolvedValue({
        error: {
          message: 'Invalid API key'
        }
      })
    });

    const aiService = new AIServiceImpl();

    const request: FixRequest = {
      diagnostic: {
        message: 'Hardcoded secret detected',
        code: 'hardcoded-secret',
        severity: vscode.DiagnosticSeverity.Error
      } as vscode.Diagnostic,
      codeSnippet: 'const apiKey = "sk-1234567890abcdef";',
      contextBefore: '',
      contextAfter: '',
      languageId: 'javascript'
    };

    const result = await aiService.generateFix(request);

    // Should fallback to rule-based fix
    expect(result).toBeDefined();
    expect(result.fixedCode).toContain('process.env');
    expect(result.explanation).toContain('environment variables');
    expect(result.confidence).toBe(0.7); // Rule-based confidence
  });

  it('should work without AI when disabled', async () => {
    // Simulate AI disabled configuration
    mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
      if (key === 'ai.provider') return 'none';
      if (key === 'ai.apiKey') return '';
      return defaultValue;
    });

    const aiService = new AIServiceImpl();

    // Verify service is not available
    expect(aiService.isAvailable()).toBe(false);

    // Should throw error when trying to generate fix
    const request: FixRequest = {
      diagnostic: {
        message: 'Test issue',
        code: 'test-rule'
      } as vscode.Diagnostic,
      codeSnippet: 'test code',
      contextBefore: '',
      contextAfter: '',
      languageId: 'javascript'
    };

    await expect(aiService.generateFix(request)).rejects.toThrow('AI service is not available');

    // But explanation should still work with rule-based fallback
    const explanation = await aiService.explainIssue(
      { message: 'Test issue', code: 'sql-injection' } as vscode.Diagnostic,
      'test context'
    );

    expect(explanation).toContain('SQL injection');
  });
});