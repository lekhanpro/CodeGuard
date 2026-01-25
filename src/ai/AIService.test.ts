import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as vscode from 'vscode';
import { AIServiceImpl, FixRequest } from './AIService';
import { OpenAIClient } from './OpenAIClient';
import { ClaudeClient } from './ClaudeClient';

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

describe('AIService', () => {
  let aiService: AIServiceImpl;
  let mockConfig: any;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn()
    };
    
    (vscode.workspace.getConfiguration as any).mockReturnValue(mockConfig);
    
    // Reset mocks
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with no client when AI is disabled', () => {
      mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
        if (key === 'ai.provider') return 'none';
        if (key === 'ai.apiKey') return '';
        return defaultValue;
      });

      aiService = new AIServiceImpl();
      expect(aiService.isAvailable()).toBe(false);
    });

    it('should initialize OpenAI client when configured', () => {
      mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
        if (key === 'ai.provider') return 'openai';
        if (key === 'ai.apiKey') return 'sk-test-key';
        if (key === 'ai.model') return 'gpt-4';
        return defaultValue;
      });

      const mockOpenAIClient = {
        isAvailable: vi.fn().mockReturnValue(true),
        complete: vi.fn(),
        getRateLimitInfo: vi.fn()
      };
      
      (OpenAIClient as any).mockImplementation(() => mockOpenAIClient);

      aiService = new AIServiceImpl();
      expect(OpenAIClient).toHaveBeenCalledWith('sk-test-key', 'gpt-4');
      expect(aiService.isAvailable()).toBe(true);
    });

    it('should initialize Claude client when configured', () => {
      mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
        if (key === 'ai.provider') return 'claude';
        if (key === 'ai.apiKey') return 'sk-ant-test-key';
        if (key === 'ai.model') return 'claude-3-sonnet-20240229';
        return defaultValue;
      });

      const mockClaudeClient = {
        isAvailable: vi.fn().mockReturnValue(true),
        complete: vi.fn(),
        getRateLimitInfo: vi.fn()
      };
      
      (ClaudeClient as any).mockImplementation(() => mockClaudeClient);

      aiService = new AIServiceImpl();
      expect(ClaudeClient).toHaveBeenCalledWith('sk-ant-test-key', 'claude-3-sonnet-20240229');
      expect(aiService.isAvailable()).toBe(true);
    });
  });

  describe('generateFix', () => {
    beforeEach(() => {
      mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
        if (key === 'ai.provider') return 'openai';
        if (key === 'ai.apiKey') return 'sk-test-key';
        return defaultValue;
      });
    });

    it('should generate AI fix when available', async () => {
      const mockClient = {
        isAvailable: vi.fn().mockReturnValue(true),
        complete: vi.fn().mockResolvedValue('{"fixedCode": "const result = query(?, [userInput]);", "explanation": "Use parameterized query", "confidence": 0.9}'),
        getRateLimitInfo: vi.fn()
      };
      
      (OpenAIClient as any).mockImplementation(() => mockClient);

      aiService = new AIServiceImpl();

      const request: FixRequest = {
        diagnostic: {
          message: 'SQL injection vulnerability',
          code: 'sql-injection',
          severity: vscode.DiagnosticSeverity.Error
        } as vscode.Diagnostic,
        codeSnippet: 'const result = query("SELECT * FROM users WHERE id = " + userInput);',
        contextBefore: 'function getUser(userInput) {',
        contextAfter: '  return result;\n}',
        languageId: 'javascript'
      };

      const result = await aiService.generateFix(request);

      expect(result.fixedCode).toBe('const result = query(?, [userInput]);');
      expect(result.explanation).toBe('Use parameterized query');
      expect(result.confidence).toBe(0.9);
      expect(mockClient.complete).toHaveBeenCalledWith(
        expect.stringContaining('SQL injection vulnerability'),
        expect.objectContaining({ maxTokens: 1000, temperature: 0.1, timeout: 3000 })
      );
    });

    it('should fallback to rule-based fix when AI fails', async () => {
      const mockClient = {
        isAvailable: vi.fn().mockReturnValue(true),
        complete: vi.fn().mockRejectedValue(new Error('API error')),
        getRateLimitInfo: vi.fn()
      };
      
      (OpenAIClient as any).mockImplementation(() => mockClient);

      aiService = new AIServiceImpl();

      const request: FixRequest = {
        diagnostic: {
          message: 'SQL injection vulnerability',
          code: 'sql-injection',
          severity: vscode.DiagnosticSeverity.Error
        } as vscode.Diagnostic,
        codeSnippet: 'const result = query("SELECT * FROM users WHERE id = " + userInput);',
        contextBefore: '',
        contextAfter: '',
        languageId: 'javascript'
      };

      const result = await aiService.generateFix(request);

      expect(result.fixedCode).toContain(', ?');
      expect(result.explanation).toBe('Use parameterized queries instead of string concatenation');
      expect(result.confidence).toBe(0.7);
    });

    it('should cache AI responses', async () => {
      const mockClient = {
        isAvailable: vi.fn().mockReturnValue(true),
        complete: vi.fn().mockResolvedValue('{"fixedCode": "fixed", "explanation": "test", "confidence": 0.8}'),
        getRateLimitInfo: vi.fn()
      };
      
      (OpenAIClient as any).mockImplementation(() => mockClient);

      aiService = new AIServiceImpl();

      const request: FixRequest = {
        diagnostic: {
          message: 'Test issue',
          code: 'test-rule',
          severity: vscode.DiagnosticSeverity.Warning
        } as vscode.Diagnostic,
        codeSnippet: 'test code',
        contextBefore: '',
        contextAfter: '',
        languageId: 'javascript'
      };

      // First call
      await aiService.generateFix(request);
      expect(mockClient.complete).toHaveBeenCalledTimes(1);

      // Second call should use cache
      await aiService.generateFix(request);
      expect(mockClient.complete).toHaveBeenCalledTimes(1);
    });

    it('should throw error when AI service is not available', async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'ai.provider') return 'none';
        return '';
      });

      aiService = new AIServiceImpl();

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
    });
  });

  describe('explainIssue', () => {
    beforeEach(() => {
      mockConfig.get.mockImplementation((key: string, defaultValue?: any) => {
        if (key === 'ai.provider') return 'openai';
        if (key === 'ai.apiKey') return 'sk-test-key';
        return defaultValue;
      });
    });

    it('should generate AI explanation when available', async () => {
      const mockClient = {
        isAvailable: vi.fn().mockReturnValue(true),
        complete: vi.fn().mockResolvedValue('This is a SQL injection vulnerability that occurs when...'),
        getRateLimitInfo: vi.fn()
      };
      
      (OpenAIClient as any).mockImplementation(() => mockClient);

      aiService = new AIServiceImpl();

      const diagnostic = {
        message: 'SQL injection vulnerability',
        code: 'sql-injection'
      } as vscode.Diagnostic;

      const result = await aiService.explainIssue(diagnostic, 'const query = "SELECT * FROM users WHERE id = " + userInput;');

      expect(result).toBe('This is a SQL injection vulnerability that occurs when...');
      expect(mockClient.complete).toHaveBeenCalledWith(
        expect.stringContaining('SQL injection vulnerability'),
        expect.objectContaining({ maxTokens: 500, temperature: 0.2, timeout: 3000 })
      );
    });

    it('should fallback to rule-based explanation when AI fails', async () => {
      const mockClient = {
        isAvailable: vi.fn().mockReturnValue(true),
        complete: vi.fn().mockRejectedValue(new Error('API error')),
        getRateLimitInfo: vi.fn()
      };
      
      (OpenAIClient as any).mockImplementation(() => mockClient);

      aiService = new AIServiceImpl();

      const diagnostic = {
        message: 'SQL injection vulnerability',
        code: 'sql-injection'
      } as vscode.Diagnostic;

      const result = await aiService.explainIssue(diagnostic, 'test context');

      expect(result).toContain('SQL injection attacks');
      expect(result).toContain('parameterized queries');
    });

    it('should provide rule-based explanation when AI is not available', async () => {
      mockConfig.get.mockImplementation((key: string) => {
        if (key === 'ai.provider') return 'none';
        return '';
      });

      aiService = new AIServiceImpl();

      const diagnostic = {
        message: 'XSS vulnerability',
        code: 'xss'
      } as vscode.Diagnostic;

      const result = await aiService.explainIssue(diagnostic, 'test context');

      expect(result).toContain('Cross-Site Scripting');
      expect(result).toContain('textContent');
    });
  });
});