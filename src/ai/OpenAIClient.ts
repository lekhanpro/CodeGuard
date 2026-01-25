import { AIClient, CompletionOptions, RateLimitInfo } from './AIService';
import { PrivacyMonitor } from '../privacy/PrivacyMonitor';

export class OpenAIClient implements AIClient {
  private apiKey: string;
  private model: string;
  private baseUrl = 'https://api.openai.com/v1';
  private privacyMonitor: PrivacyMonitor;
  private rateLimitInfo: RateLimitInfo = {
    remaining: 1000,
    resetTime: Date.now() + 60000,
    limit: 1000
  };

  constructor(apiKey: string, model: string = 'gpt-4') {
    this.apiKey = apiKey;
    this.model = model;
    this.privacyMonitor = PrivacyMonitor.getInstance();
  }

  public isAvailable(): boolean {
    return !!this.apiKey && this.apiKey.trim().length > 0;
  }

  public async complete(prompt: string, options: CompletionOptions = {}): Promise<string> {
    if (!this.isAvailable()) {
      throw new Error('OpenAI API key not configured');
    }

    const url = `${this.baseUrl}/chat/completions`;
    
    // Validate request with privacy monitor
    const containsCode = prompt.includes('```') || prompt.includes('code');
    if (!this.privacyMonitor.validateRequest(url, 'POST', 'ai-fix', containsCode)) {
      throw new Error('Network request blocked by privacy settings');
    }

    const requestBody = {
      model: this.model,
      messages: [
        {
          role: 'system',
          content: 'You are a helpful code quality assistant that provides accurate, concise fixes and explanations.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      max_tokens: options.maxTokens || 1000,
      temperature: options.temperature || 0.1,
      top_p: 1,
      frequency_penalty: 0,
      presence_penalty: 0
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeout || 3000);

    try {
      // Record the request
      this.privacyMonitor.recordRequest(url, 'POST', 'ai-fix', containsCode);
      
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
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
          const errorData = await response.json().catch(() => ({})) as any;
          throw new Error(`OpenAI API error: ${response.status} - ${errorData.error?.message || response.statusText}`);
        }

        const data = await response.json() as any;
        
        if (!data.choices || data.choices.length === 0) {
          throw new Error('No completion choices returned from OpenAI API');
        }

        return data.choices[0].message.content.trim();
      } else {
        throw new Error('No response received from OpenAI API');
      }
    } catch (error) {
      clearTimeout(timeoutId);
      
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          throw new Error('OpenAI API request timed out');
        }
        throw error;
      }
      
      throw new Error('Unknown error occurred while calling OpenAI API');
    }
  }

  public getRateLimitInfo(): RateLimitInfo {
    return { ...this.rateLimitInfo };
  }

  private updateRateLimitInfo(headers: Headers): void {
    const remaining = headers.get('x-ratelimit-remaining-requests');
    const limit = headers.get('x-ratelimit-limit-requests');
    const resetTime = headers.get('x-ratelimit-reset-requests');

    if (remaining) {
      this.rateLimitInfo.remaining = parseInt(remaining, 10);
    }
    
    if (limit) {
      this.rateLimitInfo.limit = parseInt(limit, 10);
    }
    
    if (resetTime) {
      // OpenAI provides reset time in various formats, handle common ones
      const resetValue = resetTime.includes('ms') 
        ? parseInt(resetTime.replace('ms', ''), 10)
        : parseInt(resetTime, 10) * 1000;
      this.rateLimitInfo.resetTime = Date.now() + resetValue;
    }
  }
}