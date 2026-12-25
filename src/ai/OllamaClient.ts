/**
 * Client for an Ollama server on this machine.
 */

import { AIClient, CompletionOptions } from './AIService';
import { PrivacyMonitor } from '../privacy/PrivacyMonitor';

const URL = 'http://localhost:11434/api/generate';

export class OllamaClient implements AIClient {
  constructor(private readonly model: string) {}

  async complete(prompt: string, options: CompletionOptions = {}): Promise<string> {
    const privacyMonitor = PrivacyMonitor.getInstance();
    if (!privacyMonitor.validateRequest(URL, 'POST', 'ai-fix', true)) {
      throw new Error('Network request blocked by privacy settings');
    }
    privacyMonitor.recordRequest(URL, 'POST', 'ai-fix', true);

    let response: Response;
    try {
      response = await fetch(URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          prompt,
          stream: false,
          options: { num_predict: options.maxTokens ?? 1000 }
        }),
        // A local model may have to be loaded from disk first.
        signal: AbortSignal.timeout(options.timeout ?? 120000)
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new Error('Ollama request timed out', { cause: error });
      }
      throw new Error('Could not reach Ollama at http://localhost:11434. Is it running?', { cause: error });
    }

    const data = await response.json().catch(() => ({})) as { response?: string; error?: string };
    if (!response.ok) {
      throw new Error(`Ollama error: ${response.status} - ${data.error ?? response.statusText}`);
    }
    if (!data.response) {
      throw new Error('Ollama returned an empty response');
    }
    return data.response.trim();
  }
}
