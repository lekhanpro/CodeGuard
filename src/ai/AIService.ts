import * as vscode from 'vscode';
import { OpenAIClient } from './OpenAIClient';
import { ClaudeClient } from './ClaudeClient';
import { PrivacyMonitor } from '../privacy/PrivacyMonitor';

export interface FixRequest {
  diagnostic: vscode.Diagnostic;
  codeSnippet: string;
  contextBefore: string;
  contextAfter: string;
  languageId: string;
}

export interface FixSuggestion {
  originalCode: string;
  fixedCode: string;
  explanation: string;
  confidence: number;
  alternativeFixes?: AlternativeFix[];
}

export interface AlternativeFix {
  code: string;
  explanation: string;
  confidence: number;
}

export interface CompletionOptions {
  maxTokens?: number;
  temperature?: number;
  timeout?: number;
}

export interface RateLimitInfo {
  remaining: number;
  resetTime: number;
  limit: number;
}

export interface AIClient {
  complete(prompt: string, options: CompletionOptions): Promise<string>;
  getRateLimitInfo(): RateLimitInfo;
  isAvailable(): boolean;
}

export interface AIService {
  generateFix(request: FixRequest): Promise<FixSuggestion>;
  explainIssue(diagnostic: vscode.Diagnostic, context: string): Promise<string>;
  isAvailable(): boolean;
}

export class AIServiceImpl implements AIService {
  private client: AIClient | null = null;
  private cache = new Map<string, FixSuggestion>();
  private privacyMonitor: PrivacyMonitor;

  constructor() {
    this.privacyMonitor = PrivacyMonitor.getInstance();
    this.initializeClient();
  }

  private initializeClient(): void {
    const config = vscode.workspace.getConfiguration('codeguard');
    const aiProvider = config.get<string>('ai.provider', 'none');
    const apiKey = config.get<string>('ai.apiKey');

    if (!apiKey || aiProvider === 'none') {
      this.client = null;
      return;
    }

    switch (aiProvider) {
      case 'openai':
        this.client = new OpenAIClient(apiKey, config.get<string>('ai.model', 'gpt-4'));
        break;
      case 'claude':
        this.client = new ClaudeClient(apiKey, config.get<string>('ai.model', 'claude-3-sonnet-20240229'));
        break;
      default:
        this.client = null;
    }
  }

  public isAvailable(): boolean {
    // Check if network is allowed
    if (!this.privacyMonitor.isNetworkAllowed()) {
      return false;
    }
    
    return this.client !== null && this.client.isAvailable();
  }

  public async generateFix(request: FixRequest): Promise<FixSuggestion> {
    if (!this.isAvailable()) {
      throw new Error('AI service is not available');
    }

    // Check cache first
    const cacheKey = this.getCacheKey(request);
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const prompt = this.buildFixPrompt(request);
    
    try {
      const response = await this.executeWithRateLimit(() => 
        this.client!.complete(prompt, { 
          maxTokens: 1000, 
          temperature: 0.1,
          timeout: 3000 
        })
      );

      const suggestion = this.parseFixResponse(response, request);
      
      // If parsing failed, use rule-based fix instead
      if (suggestion.explanation === 'Unable to parse AI response') {
        return this.generateRuleBasedFix(request);
      }
      
      // Cache the result
      this.cache.set(cacheKey, suggestion);
      
      return suggestion;
    } catch (error) {
      // Fallback to rule-based fixes
      return this.generateRuleBasedFix(request);
    }
  }

  public async explainIssue(diagnostic: vscode.Diagnostic, context: string): Promise<string> {
    if (!this.isAvailable()) {
      return this.generateRuleBasedExplanation(diagnostic);
    }

    const prompt = this.buildExplanationPrompt(diagnostic, context);
    
    try {
      return await this.executeWithRateLimit(() => 
        this.client!.complete(prompt, { 
          maxTokens: 500, 
          temperature: 0.2,
          timeout: 3000 
        })
      );
    } catch (error) {
      return this.generateRuleBasedExplanation(diagnostic);
    }
  }

  private getCacheKey(request: FixRequest): string {
    return `${request.diagnostic.code}_${request.codeSnippet}_${request.languageId}`;
  }

  private buildFixPrompt(request: FixRequest): string {
    return `You are a code quality assistant. Fix the following ${request.languageId} code issue.

Issue: ${request.diagnostic.message}
Severity: ${this.getSeverityString(request.diagnostic.severity)}

Code with issue:
\`\`\`${request.languageId}
${request.contextBefore}
>>> ${request.codeSnippet} <<<
${request.contextAfter}
\`\`\`

Provide:
1. Fixed code (only the problematic section)
2. Brief explanation of the fix
3. Why this fix is better

Format your response as JSON:
{
  "fixedCode": "...",
  "explanation": "...",
  "confidence": 0.0-1.0
}`;
  }

  private buildExplanationPrompt(diagnostic: vscode.Diagnostic, context: string): string {
    return `Explain this code issue in simple terms:

Issue: ${diagnostic.message}
Code context: ${context}

Provide a clear, concise explanation of:
1. What the problem is
2. Why it's problematic
3. How to fix it generally`;
  }

  private parseFixResponse(response: string, request: FixRequest): FixSuggestion {
    try {
      const parsed = JSON.parse(response);
      return {
        originalCode: request.codeSnippet,
        fixedCode: parsed.fixedCode || request.codeSnippet,
        explanation: parsed.explanation || 'AI-generated fix',
        confidence: Math.max(0, Math.min(1, parsed.confidence || 0.5))
      };
    } catch (error) {
      // Fallback parsing
      return {
        originalCode: request.codeSnippet,
        fixedCode: request.codeSnippet,
        explanation: 'Unable to parse AI response',
        confidence: 0.1
      };
    }
  }

  private generateRuleBasedFix(request: FixRequest): FixSuggestion {
    const ruleId = request.diagnostic.code?.toString() || '';
    
    // Simple rule-based fixes for common issues
    let fixedCode = request.codeSnippet;
    let explanation = 'Rule-based fix applied';
    
    // Only apply fixes if the code snippet has meaningful content
    if (request.codeSnippet.trim().length > 5) {
      if (ruleId.includes('sql-injection')) {
        // Try multiple SQL injection patterns
        if (request.codeSnippet.includes('+')) {
          fixedCode = request.codeSnippet.replace(/\+\s*[^;,)]+/, ', ?');
        } else if (request.codeSnippet.includes('SELECT') || request.codeSnippet.includes('INSERT')) {
          fixedCode = `${request.codeSnippet.substring(0, Math.min(20, request.codeSnippet.length))}..., ?`;
        } else {
          fixedCode = 'query(?, [userInput])';
        }
        explanation = 'Use parameterized queries instead of string concatenation';
      } else if (ruleId.includes('xss')) {
        if (request.codeSnippet.includes('innerHTML')) {
          fixedCode = request.codeSnippet.replace(/innerHTML\s*=/, 'textContent =');
        } else {
          fixedCode = 'element.textContent = sanitizedInput';
        }
        explanation = 'Use textContent instead of innerHTML to prevent XSS';
      } else if (ruleId.includes('hardcoded-secret')) {
        if (/['"`][^'"`]{8,}['"`]/.test(request.codeSnippet)) {
          fixedCode = request.codeSnippet.replace(/['"`][^'"`]{8,}['"`]/, 'process.env.SECRET_KEY');
        } else {
          fixedCode = 'const secret = process.env.SECRET_KEY';
        }
        explanation = 'Use environment variables instead of hardcoded secrets';
      }
    }

    return {
      originalCode: request.codeSnippet,
      fixedCode,
      explanation,
      confidence: 0.7
    };
  }

  private generateRuleBasedExplanation(diagnostic: vscode.Diagnostic): string {
    const message = diagnostic.message;
    const ruleId = diagnostic.code?.toString() || '';

    if (ruleId.includes('sql-injection')) {
      return 'This code is vulnerable to SQL injection attacks. Use parameterized queries or prepared statements instead of concatenating user input directly into SQL strings.';
    } else if (ruleId.includes('xss')) {
      return 'This code is vulnerable to Cross-Site Scripting (XSS) attacks. Avoid inserting untrusted data directly into HTML. Use proper escaping or safer methods like textContent.';
    } else if (ruleId.includes('hardcoded-secret')) {
      return 'Hardcoded secrets in source code are a security risk. Store sensitive information in environment variables or secure configuration files.';
    }

    return `Code quality issue: ${message}. Consider reviewing and improving this code section.`;
  }

  private getSeverityString(severity: vscode.DiagnosticSeverity | undefined): string {
    switch (severity) {
      case vscode.DiagnosticSeverity.Error: return 'Error';
      case vscode.DiagnosticSeverity.Warning: return 'Warning';
      case vscode.DiagnosticSeverity.Information: return 'Info';
      case vscode.DiagnosticSeverity.Hint: return 'Hint';
      default: return 'Unknown';
    }
  }

  private async executeWithRateLimit<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (this.isRateLimitError(error)) {
        // Simple delay and single retry for rate limits
        await new Promise(resolve => setTimeout(resolve, 1000));
        try {
          return await operation();
        } catch (retryError) {
          // If retry fails, let it bubble up to fallback logic
          throw retryError;
        }
      } else {
        throw error;
      }
    }
  }

  private isRateLimitError(error: any): boolean {
    return error?.status === 429 || 
           error?.message?.includes('rate limit') ||
           error?.message?.includes('quota exceeded');
  }
}