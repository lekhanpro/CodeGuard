import { describe, it, expect, vi, afterEach } from 'vitest';
import { createClient, generateFix, parseFix } from './AIService';
import { OpenAIClient } from './OpenAIClient';
import { ClaudeClient } from './ClaudeClient';
import { OllamaClient } from './OllamaClient';

const settings = { enabled: true, maxTokens: 1000, model: 'some-model', apiKey: 'key' };

describe('createClient', () => {
  it('creates the client for each provider', () => {
    expect(createClient({ ...settings, provider: 'openai' })).toBeInstanceOf(OpenAIClient);
    expect(createClient({ ...settings, provider: 'claude' })).toBeInstanceOf(ClaudeClient);
    expect(createClient({ ...settings, provider: 'ollama', apiKey: '' })).toBeInstanceOf(OllamaClient);
  });

  it('names the setting that is missing', () => {
    expect(() => createClient({ ...settings, provider: 'none' })).toThrow('codeguard.ai.provider');
    expect(() => createClient({ ...settings, provider: 'openai', apiKey: ' ' })).toThrow('codeguard.ai.apiKey');
    expect(() => createClient({ ...settings, provider: 'ollama', model: '' })).toThrow('codeguard.ai.model');
  });
});

describe('generateFix', () => {
  it('passes the code, context and token limit on', async () => {
    const complete = vi.fn(async () => '{"fixedCode":"b","explanation":"c"}');
    const request = { issue: 'ISSUE', code: 'CODE', contextBefore: 'BEFORE', contextAfter: 'AFTER', languageId: 'python' };
    expect(await generateFix({ complete }, request, 77)).toEqual({ fixedCode: 'b', explanation: 'c' });
    const [prompt, options] = complete.mock.calls[0] as unknown as [string, unknown];
    expect(prompt).toMatch(/python[\s\S]*ISSUE[\s\S]*BEFORE[\s\S]*CODE[\s\S]*AFTER/);
    expect(options).toEqual({ maxTokens: 77 });
  });

  it('reads JSON inside a code fence and rejects anything else', () => {
    expect(parseFix('```json\n{"fixedCode": ""}\n```')).toEqual({ fixedCode: '', explanation: '' });
    for (const bad of ['', 'no', '{"explanation":"x"}', '{broken}']) {
      expect(() => parseFix(bad)).toThrow('usable fix');
    }
  });
});

describe('OllamaClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns the response text', async () => {
    const fetchMock = vi.fn(async () => Response.json({ response: ' hi ' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await new OllamaClient('m').complete('p', { maxTokens: 5 })).toBe('hi');
    const [, request] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(request.body as string)).toEqual({ model: 'm', prompt: 'p', stream: false, options: { num_predict: 5 } });
  });

  it('explains failures', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('fetch failed'); });
    await expect(new OllamaClient('m').complete('p')).rejects.toThrow('Is it running?');
    vi.stubGlobal('fetch', async () => Response.json({ error: 'model not found' }, { status: 404 }));
    await expect(new OllamaClient('m').complete('p')).rejects.toThrow('404 - model not found');
  });
});
