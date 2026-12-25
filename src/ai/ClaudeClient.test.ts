import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ClaudeClient } from './ClaudeClient';

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('ClaudeClient', () => {
  let client: ClaudeClient;

  beforeEach(() => {
    client = new ClaudeClient('sk-ant-test-key', 'claude-3-sonnet-20240229');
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
      const emptyClient = new ClaudeClient('', 'claude-3-sonnet-20240229');
      expect(emptyClient.isAvailable()).toBe(false);
    });

    it('should return false when API key is whitespace', () => {
      const whitespaceClient = new ClaudeClient('   ', 'claude-3-sonnet-20240229');
      expect(whitespaceClient.isAvailable()).toBe(false);
    });
  });

  describe('complete', () => {
    it('should make successful API call and return completion', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers({
          'anthropic-ratelimit-requests-remaining': '999',
          'anthropic-ratelimit-requests-limit': '1000',
          'anthropic-ratelimit-requests-reset': new Date(Date.now() + 60000).toISOString()
        }),
        json: vi.fn().mockResolvedValue({
          content: [
            {
              type: 'text',
              text: 'This is a test completion response from Claude.'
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

      expect(result).toBe('This is a test completion response from Claude.');
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.anthropic.com/v1/messages',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
            'x-api-key': 'sk-ant-test-key',
            'anthropic-version': '2023-06-01',
            'User-Agent': 'CodeGuard-VSCode-Extension/1.0.0'
          }),
          body: expect.stringContaining('"model":"claude-3-sonnet-20240229"')
        })
      );
    });

    it('should handle multiple text content blocks', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: vi.fn().mockResolvedValue({
          content: [
            {
              type: 'text',
              text: 'First part of response. '
            },
            {
              type: 'text',
              text: 'Second part of response.'
            }
          ]
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      const result = await client.complete('Test prompt');

      expect(result).toBe('First part of response. Second part of response.');
    });

    it('should filter out non-text content blocks', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: vi.fn().mockResolvedValue({
          content: [
            {
              type: 'text',
              text: 'Text content only.'
            },
            {
              type: 'image',
              data: 'base64imagedata'
            }
          ]
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      const result = await client.complete('Test prompt');

      expect(result).toBe('Text content only.');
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
        'Claude API error: 400 - Invalid request format'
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
        'Claude API request timed out'
      );
    });

    it('should handle empty content response', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: vi.fn().mockResolvedValue({
          content: []
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      await expect(client.complete('Test prompt')).rejects.toThrow(
        'No content returned from Claude API'
      );
    });

    it('should throw error when API key is not available', async () => {
      const unavailableClient = new ClaudeClient('');

      await expect(unavailableClient.complete('Test prompt')).rejects.toThrow(
        'Claude API key not configured'
      );
    });

    it('should use default options when not provided', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: vi.fn().mockResolvedValue({
          content: [{ type: 'text', text: 'Response' }]
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      await client.complete('Test prompt');

      const callArgs = mockFetch.mock.calls[0];
      const requestBody = JSON.parse(callArgs[1].body);

      expect(requestBody.max_tokens).toBe(1000);
      expect(requestBody.temperature).toBeUndefined();
    });

    it('should update rate limit info from response headers', async () => {
      const resetTime = new Date(Date.now() + 30000).toISOString();
      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers({
          'anthropic-ratelimit-requests-remaining': '500',
          'anthropic-ratelimit-requests-limit': '1000',
          'anthropic-ratelimit-requests-reset': resetTime
        }),
        json: vi.fn().mockResolvedValue({
          content: [{ type: 'text', text: 'Response' }]
        })
      };

      mockFetch.mockResolvedValue(mockResponse);

      await client.complete('Test prompt');

      const rateLimitInfo = client.getRateLimitInfo();
      expect(rateLimitInfo.remaining).toBe(500);
      expect(rateLimitInfo.limit).toBe(1000);
      expect(rateLimitInfo.resetTime).toBe(new Date(resetTime).getTime());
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