/**
 * AI fix suggestions from OpenAI, Claude or a local Ollama server.
 */

import { CodeGuardConfig } from '../types';
import { OpenAIClient } from './OpenAIClient';
import { ClaudeClient } from './ClaudeClient';
import { OllamaClient } from './OllamaClient';

export interface FixRequest {
  issue: string;
  /** The lines to replace. */
  code: string;
  contextBefore: string;
  contextAfter: string;
  languageId: string;
}

export interface FixSuggestion {
  fixedCode: string;
  explanation: string;
}

export interface CompletionOptions {
  maxTokens?: number;
  timeout?: number;
}

export interface RateLimitInfo {
  remaining: number;
  resetTime: number;
  limit: number;
}

export interface AIClient {
  complete(prompt: string, options?: CompletionOptions): Promise<string>;
}

/** Create the client chosen in the settings, or explain which setting is missing. */
export function createClient(ai: CodeGuardConfig['ai']): AIClient {
  if (ai.provider === 'none') {
    throw new Error('Choose a provider in the codeguard.ai.provider setting first.');
  }
  const model = ai.model?.trim();
  if (!model) {
    throw new Error('Set the model to use in the codeguard.ai.model setting first.');
  }
  if (ai.provider === 'ollama') {
    return new OllamaClient(model);
  }
  const apiKey = ai.apiKey?.trim();
  if (!apiKey) {
    throw new Error('Set your API key in the codeguard.ai.apiKey setting first.');
  }
  return ai.provider === 'openai' ? new OpenAIClient(apiKey, model) : new ClaudeClient(apiKey, model);
}

export async function generateFix(client: AIClient, request: FixRequest, maxTokens: number): Promise<FixSuggestion> {
  return parseFix(await client.complete(buildPrompt(request), { maxTokens }));
}

function buildPrompt(request: FixRequest): string {
  return `Fix this issue in ${request.languageId} code: ${request.issue}

Lines before, for context only:
<before>
${request.contextBefore}
</before>

Lines to replace:
<code>
${request.code}
</code>

Lines after, for context only:
<after>
${request.contextAfter}
</after>

Reply with JSON only, in this form:
{"fixedCode": "the replacement for the lines in <code>, keeping their indentation", "explanation": "one or two sentences"}`;
}

export function parseFix(response: string): FixSuggestion {
  // Models often wrap JSON in a code fence or a sentence.
  const start = response.indexOf('{');
  const end = response.lastIndexOf('}');
  let parsed: Partial<FixSuggestion> | undefined;
  try {
    parsed = JSON.parse(response.slice(start, end + 1));
  } catch {
    // Reported below.
  }
  if (typeof parsed?.fixedCode !== 'string') {
    throw new Error('The AI provider did not return a usable fix. Try again or use another model.');
  }
  return {
    fixedCode: parsed.fixedCode,
    explanation: typeof parsed.explanation === 'string' ? parsed.explanation : ''
  };
}
