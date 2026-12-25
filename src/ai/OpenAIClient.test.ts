import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OpenAIClient } from './OpenAIClient';

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('OpenAIClient', () => {
  let client: OpenAIClient;

  beforeEach(() => {
    client = new OpenAIClient('sk-test-key', 'gpt-4');
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('isAvailable', () => {
    it('should return true when API key is provided', () => {
      expect(client.isAvailable()).toBe(true);
    });

    it('should return false when API key is empty', () => {
      const emptyClient = new OpenAIClient('', 'gpt-4');
      expect(emptyClient.isAvailable()).toBe(false);
    });

    it('should return false when API key is whitespace', () => {
      const whitespaceClient = new OpenAIClient('   ', 'gpt-4');
      expect(whitespaceClient.isAvailable()).toBe(false);
    });
  });

  describe('complete', () => {
    it('should make successful API call and return completion', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers({
          'x-ratelimit-remaining-requests': '999',
          'x-ratelimit-limit-requests': '1000',
          'x-ratelimit-reset-requests': '60000ms'
        }),
        json: vi.fn().mockResolvedValue({
          choices: [
            {
              message: {
                content: 'This is a test completion response.'
              }
            }
          ]
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      const result = await client.complete('Test prompt', {
        maxTokens: 500,
        temperature: 0.2,
        timeout: 5000
      });

      expect(result).toBe('This is a test completion response.');
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.openai.com/v1/chat/completions',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
            'Authorization': 'Bearer sk-test-key',
            'User-Agent': 'CodeGuard-VSCode-Extension/1.0.0'
          }),
          body: expect.stringContaining('"model":"gpt-4"')
        })
      );
    });

    it('should handle API errors gracefully', async () => {
      const mockResponse = {
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        headers: new Headers(),
        json: vi.fn().mockResolvedValue({
          error: {
            message: 'Invalid request format'
          }
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      await expect(client.complete('Test prompt')).rejects.toThrow(
        'OpenAI API error: 400 - Invalid request format'
      );
    });

    it('should handle network errors', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));

      await expect(client.complete('Test prompt')).rejects.toThrow('Network error');
    });

    it('should handle timeout', async () => {
      // Mock AbortController behavior
      mockFetch.mockImplementation(() => {
        const error = new Error('The operation was aborted');
        error.name = 'AbortError';
        return Promise.reject(error);
      });

      await expect(client.complete('Test prompt', { timeout: 1000 })).rejects.toThrow(
        'OpenAI API request timed out'
      );
    });

    it('should handle empty choices response', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: vi.fn().mockResolvedValue({
          choices: []
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      await expect(client.complete('Test prompt')).rejects.toThrow(
        'No completion choices returned from OpenAI API'
      );
    });

    it('should throw error when API key is not available', async () => {
      const unavailableClient = new OpenAIClient('');

      await expect(unavailableClient.complete('Test prompt')).rejects.toThrow(
        'OpenAI API key not configured'
      );
    });

    it('should use default options when not provided', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: vi.fn().mockResolvedValue({
          choices: [{ message: { content: 'Response' } }]
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      await client.complete('Test prompt');

      const callArgs = mockFetch.mock.calls[0];
      const requestBody = JSON.parse(callArgs[1].body);

      expect(requestBody.max_completion_tokens).toBe(1000);
      expect(requestBody.temperature).toBeUndefined();
    });

    it('should update rate limit info from response headers', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers({
          'x-ratelimit-remaining-requests': '500',
          'x-ratelimit-limit-requests': '1000',
          'x-ratelimit-reset-requests': '30000ms'
        }),
        json: vi.fn().mockResolvedValue({
          choices: [{ message: { content: 'Response' } }]
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      await client.complete('Test prompt');

      const rateLimitInfo = client.getRateLimitInfo();
      expect(rateLimitInfo.remaining).toBe(500);
      expect(rateLimitInfo.limit).toBe(1000);
      expect(rateLimitInfo.resetTime).toBeGreaterThan(Date.now());
    });
  });

  describe('getRateLimitInfo', () => {
    it('should return rate limit information', () => {
      const rateLimitInfo = client.getRateLimitInfo();

      expect(rateLimitInfo).toHaveProperty('remaining');
      expect(rateLimitInfo).toHaveProperty('resetTime');
      expect(rateLimitInfo).toHaveProperty('limit');
      expect(typeof rateLimitInfo.remaining).toBe('number');
      expect(typeof rateLimitInfo.resetTime).toBe('number');
      expect(typeof rateLimitInfo.limit).toBe('number');
    });

    it('should return a copy of rate limit info', () => {
      const rateLimitInfo1 = client.getRateLimitInfo();
      const rateLimitInfo2 = client.getRateLimitInfo();

      expect(rateLimitInfo1).not.toBe(rateLimitInfo2);
      expect(rateLimitInfo1).toEqual(rateLimitInfo2);
    });
  });
});