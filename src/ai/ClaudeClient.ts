import { AIClient, CompletionOptions, RateLimitInfo } from './AIService';
import { PrivacyMonitor } from '../privacy/PrivacyMonitor';

export class ClaudeClient implements AIClient {
  private apiKey: string;
  private model: string;
  private baseUrl = 'https://api.anthropic.com/v1';
  private privacyMonitor: PrivacyMonitor;
  private rateLimitInfo: RateLimitInfo = {
    remaining: 1000,
    resetTime: Date.now() + 60000,
    limit: 1000
  };

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
    this.privacyMonitor = PrivacyMonitor.getInstance();
  }

  public isAvailable(): boolean {
    return !!this.apiKey && this.apiKey.trim().length > 0;
  }

  public async complete(prompt: string, options: CompletionOptions = {}): Promise<string> {
    if (!this.isAvailable()) {
      throw new Error('Claude API key not configured');
    }

    const url = `${this.baseUrl}/messages`;
    
    // Validate request with privacy monitor
    const containsCode = prompt.includes('```') || prompt.includes('code');
    if (!this.privacyMonitor.validateRequest(url, 'POST', 'ai-fix', containsCode)) {
      throw new Error('Network request blocked by privacy settings');
    }

    const requestBody = {
      model: this.model,
      max_tokens: options.maxTokens || 1000,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ],
      system: 'You are a helpful code quality assistant that provides accurate, concise fixes and explanations.'
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeout || 60000);

    try {
      // Record the request
      this.privacyMonitor.recordRequest(url, 'POST', 'ai-fix', containsCode);
      
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
          'User-Agent': 'CodeGuard-VSCode-Extension/1.0.0'
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response) {
        // Update rate limit info from headers
        this.updateRateLimitInfo(response.headers);

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({})) as { error?: { message?: string } };
          throw new Error(`Claude API error: ${response.status} - ${errorData.error?.message || response.statusText}`);
        }

        const data = await response.json() as { content?: Array<{ type: string; text: string }> };
        
        if (!data.content || data.content.length === 0) {
          throw new Error('No content returned from Claude API');
        }

        // Claude returns content as an array of content blocks
        const textContent = data.content
          .filter(block => block.type === 'text')
          .map(block => block.text)
          .join('');

        return textContent.trim();
      } else {
        throw new Error('No response received from Claude API');
      }
    } catch (error) {
      clearTimeout(timeoutId);
      
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          throw new Error('Claude API request timed out', { cause: error });
        }
        throw error;
      }
      
      throw new Error('Unknown error occurred while calling Claude API', { cause: error });
    }
  }

  public getRateLimitInfo(): RateLimitInfo {
    return { ...this.rateLimitInfo };
  }

  private updateRateLimitInfo(headers: Headers): void {
    const remaining = headers.get('anthropic-ratelimit-requests-remaining');
    const limit = headers.get('anthropic-ratelimit-requests-limit');
    const resetTime = headers.get('anthropic-ratelimit-requests-reset');

    if (remaining) {
      this.rateLimitInfo.remaining = parseInt(remaining, 10);
    }
    
    if (limit) {
      this.rateLimitInfo.limit = parseInt(limit, 10);
    }
    
    if (resetTime) {
      // Claude provides reset time as ISO string
      this.rateLimitInfo.resetTime = new Date(resetTime).getTime();
    }
  }
}