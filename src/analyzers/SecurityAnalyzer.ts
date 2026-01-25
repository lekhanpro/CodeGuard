/**
 * Security Analyzer
 * 
 * Detects security vulnerabilities using pattern matching and data flow analysis.
 * Supports SQL injection, XSS, command injection, path traversal, and unsafe
 * deserialization detection across JavaScript, TypeScript, Python, and Java.
 * 
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 15.1
 */

import * as vscode from 'vscode';
import { BaseAnalyzer } from './Analyzer';
import { AnalysisContext } from '../types';

/**
 * Vulnerability pattern definition
 */
interface VulnerabilityPattern {
  id: string;
  name: string;
  severity: vscode.DiagnosticSeverity;
  languages: string[];
  patterns: RegExp[];
  dataFlowRequired: boolean;
  description: string;
}

/**
 * Taint tracking for data flow analysis
 */
interface TaintSource {
  name: string;
  pattern: RegExp;
}

interface TaintSink {
  name: string;
  pattern: RegExp;
  vulnerability: string;
}

/**
 * Security Analyzer implementation
 * 
 * Detects common security vulnerabilities across multiple languages
 * using pattern matching and basic data flow analysis.
 */
export class SecurityAnalyzer extends BaseAnalyzer {
  readonly name = 'security';
  readonly supportedLanguages = ['javascript', 'typescript', 'python', 'java'];

  private vulnerabilityPatterns: VulnerabilityPattern[];
  private taintSources: TaintSource[];
  private taintSinks: TaintSink[];

  constructor() {
    super();
    this.vulnerabilityPatterns = this.initializePatterns();
    this.taintSources = this.initializeTaintSources();
    this.taintSinks = this.initializeTaintSinks();
  }

  /**
   * Analyze code for security vulnerabilities
   * 
   * @param context - Analysis context
   * @returns Array of diagnostics for detected vulnerabilities
   */
  async analyze(context: AnalysisContext): Promise<vscode.Diagnostic[]> {
    if (!this.isLanguageSupported(context.languageId)) {
      return [];
    }

    const diagnostics: vscode.Diagnostic[] = [];
    const lines = context.content.split('\n');

    // Pattern-based detection
    for (const pattern of this.vulnerabilityPatterns) {
      if (!pattern.languages.includes(context.languageId)) {
        continue;
      }

      const patternDiagnostics = this.detectPattern(
        pattern,
        lines,
        context.languageId
      );
      diagnostics.push(...patternDiagnostics);
    }

    // Data flow analysis for taint tracking
    if (context.config.enabled) {
      const dataFlowDiagnostics = this.performDataFlowAnalysis(
        lines,
        context
      );
      diagnostics.push(...dataFlowDiagnostics);
    }

    return diagnostics;
  }

  /**
   * Detect SQL injection vulnerabilities
   * 
   * Looks for string concatenation or template literals used in SQL queries
   * without proper parameterization.
   */
  private detectSQLInjection(
    lines: string[],
    languageId: string
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match: RegExpMatchArray | null = null;

      // JavaScript/TypeScript patterns
      if (languageId === 'javascript' || languageId === 'typescript') {
        // String concatenation in SQL
        const sqlConcatPattern = /(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE).*\+\s*[\w.[\]]+/i;
        // Template literals in SQL
        const sqlTemplatePattern = /(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE).*\$\{[\w.[\]]+\}/i;
        
        match = line.match(sqlConcatPattern) || line.match(sqlTemplatePattern);
      }

      // Python patterns
      if (languageId === 'python') {
        // String formatting in SQL
        const sqlFormatPattern = /(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE).*(%s|%d|\.format\(|f["'])/i;
        // String concatenation in SQL
        const sqlConcatPattern = /(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE).*\+\s*[\w.[\]]+/i;
        
        match = line.match(sqlFormatPattern) || line.match(sqlConcatPattern);
      }

      // Java patterns
      if (languageId === 'java') {
        // String concatenation in SQL
        const sqlConcatPattern = /(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE).*\+\s*[\w.[\]]+/i;
        
        match = line.match(sqlConcatPattern);
      }

      if (match) {
        const startChar = match.index || 0;
        const endChar = startChar + match[0].length;
        const range = new vscode.Range(i, startChar, i, endChar);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            'Potential SQL injection vulnerability: Use parameterized queries instead of string concatenation',
            vscode.DiagnosticSeverity.Error,
            'sql-injection'
          )
        );
      }
    }

    return diagnostics;
  }

  /**
   * Detect XSS (Cross-Site Scripting) vulnerabilities
   * 
   * Looks for unescaped user input being inserted into HTML contexts.
   */
  private detectXSS(
    lines: string[],
    languageId: string
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    // Only applicable to JavaScript/TypeScript
    if (languageId !== 'javascript' && languageId !== 'typescript') {
      return diagnostics;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      // innerHTML with variable assignment
      const innerHTMLPattern = /\.innerHTML\s*=\s*(?!['"`])[^;]+/;
      // outerHTML with variable assignment
      const outerHTMLPattern = /\.outerHTML\s*=\s*(?!['"`])[^;]+/;
      // document.write with variable
      const documentWritePattern = /document\.write\([^'"]+\)/;
      // insertAdjacentHTML with variable
      const insertAdjacentPattern = /\.insertAdjacentHTML\([^,]+,\s*(?!['"`])[^)]+\)/;
      
      const match = line.match(innerHTMLPattern) || 
                    line.match(outerHTMLPattern) ||
                    line.match(documentWritePattern) ||
                    line.match(insertAdjacentPattern);

      if (match) {
        const startChar = match.index || 0;
        const endChar = startChar + match[0].length;
        const range = new vscode.Range(i, startChar, i, endChar);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            'Potential XSS vulnerability: Sanitize user input before inserting into HTML',
            vscode.DiagnosticSeverity.Error,
            'xss-vulnerability'
          )
        );
      }
    }

    return diagnostics;
  }

  /**
   * Detect command injection vulnerabilities
   * 
   * Looks for user input being passed to shell command execution functions.
   */
  private detectCommandInjection(
    lines: string[],
    languageId: string
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match: RegExpMatchArray | null = null;

      // JavaScript/TypeScript patterns
      if (languageId === 'javascript' || languageId === 'typescript') {
        // exec with string concatenation or template literal
        const execPattern = /(exec|execSync)\s*\(\s*[`'"].*(\+|\$\{)/;
        // spawn/fork with shell option and concatenation
        const spawnPattern = /(spawn|fork)\s*\([^)]*shell\s*:\s*true[^)]*\)/;
        
        match = line.match(execPattern) || line.match(spawnPattern);
      }

      // Python patterns
      if (languageId === 'python') {
        // os.system with string formatting or concatenation
        const osSystemPattern = /os\.system\s*\([^)]*(\+|%s|%d|\.format\(|f["'])/;
        // subprocess with shell=True and concatenation
        const subprocessPattern = /subprocess\.(call|run|Popen)\s*\([^)]*shell\s*=\s*True[^)]*\)/;
        
        match = line.match(osSystemPattern) || line.match(subprocessPattern);
      }

      // Java patterns
      if (languageId === 'java') {
        // Runtime.exec with concatenation
        const runtimeExecPattern = /Runtime\.getRuntime\(\)\.exec\s*\([^)]*\+/;
        // ProcessBuilder with concatenation
        const processBuilderPattern = /new\s+ProcessBuilder\s*\([^)]*\+/;
        
        match = line.match(runtimeExecPattern) || line.match(processBuilderPattern);
      }

      if (match) {
        const startChar = match.index || 0;
        const endChar = startChar + match[0].length;
        const range = new vscode.Range(i, startChar, i, endChar);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            'Potential command injection vulnerability: Avoid passing user input to shell commands',
            vscode.DiagnosticSeverity.Error,
            'command-injection'
          )
        );
      }
    }

    return diagnostics;
  }

  /**
   * Detect path traversal vulnerabilities
   * 
   * Looks for user input being used in file path operations without validation.
   */
  private detectPathTraversal(
    lines: string[],
    languageId: string
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match: RegExpMatchArray | null = null;

      // JavaScript/TypeScript patterns
      if (languageId === 'javascript' || languageId === 'typescript') {
        // fs operations with concatenation
        const fsPattern = /fs\.(readFile|writeFile|readFileSync|writeFileSync|unlink|unlinkSync|open|openSync)\s*\([^)]*(\+|\$\{)/;
        // path.join with user input (less dangerous but still worth checking)
        const pathJoinPattern = /path\.join\s*\([^)]*(\+|\$\{)/;
        
        match = line.match(fsPattern) || line.match(pathJoinPattern);
      }

      // Python patterns
      if (languageId === 'python') {
        // open() with string formatting
        const openPattern = /open\s*\([^)]*(%s|%d|\.format\(|f["']|\+)/;
        // os.path operations with concatenation
        const osPathPattern = /os\.path\.(join|exists|isfile|isdir)\s*\([^)]*(\+|%s|%d|\.format\(|f["'])/;
        
        match = line.match(openPattern) || line.match(osPathPattern);
      }

      // Java patterns
      if (languageId === 'java') {
        // File operations with concatenation
        const filePattern = /new\s+File\s*\([^)]*\+/;
        // FileInputStream/FileOutputStream with concatenation
        const streamPattern = /new\s+(FileInputStream|FileOutputStream|FileReader|FileWriter)\s*\([^)]*\+/;
        
        match = line.match(filePattern) || line.match(streamPattern);
      }

      if (match) {
        const startChar = match.index || 0;
        const endChar = startChar + match[0].length;
        const range = new vscode.Range(i, startChar, i, endChar);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            'Potential path traversal vulnerability: Validate and sanitize file paths from user input',
            vscode.DiagnosticSeverity.Error,
            'path-traversal'
          )
        );
      }
    }

    return diagnostics;
  }

  /**
   * Detect unsafe deserialization vulnerabilities
   * 
   * Looks for deserialization of untrusted data.
   */
  private detectUnsafeDeserialization(
    lines: string[],
    languageId: string
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match: RegExpMatchArray | null = null;

      // JavaScript/TypeScript patterns
      if (languageId === 'javascript' || languageId === 'typescript') {
        // eval() usage
        const evalPattern = /\beval\s*\(/;
        // JSON.parse without try-catch (less critical)
        const jsonParsePattern = /JSON\.parse\s*\([^)]*\)/;
        // Function constructor
        const functionPattern = /new\s+Function\s*\(/;
        
        match = line.match(evalPattern) || line.match(functionPattern);
        
        // Only flag JSON.parse if it's parsing user input (heuristic)
        if (!match && line.match(jsonParsePattern)) {
          if (line.includes('req.body') || line.includes('request.') || 
              line.includes('input') || line.includes('params')) {
            match = line.match(jsonParsePattern);
          }
        }
      }

      // Python patterns
      if (languageId === 'python') {
        // pickle.loads (unsafe)
        const picklePattern = /pickle\.(loads|load)\s*\(/;
        // eval() usage
        const evalPattern = /\beval\s*\(/;
        // exec() usage
        const execPattern = /\bexec\s*\(/;
        // yaml.load without safe loader
        const yamlPattern = /yaml\.load\s*\([^)]*\)/;
        
        match = line.match(picklePattern) || line.match(evalPattern) || 
                line.match(execPattern) || line.match(yamlPattern);
      }

      // Java patterns
      if (languageId === 'java') {
        // ObjectInputStream.readObject() - can be on same line or separate
        const objectInputPattern = /(?:ObjectInputStream|ois|ois\w*)\.readObject\s*\(/;
        // XMLDecoder
        const xmlDecoderPattern = /new\s+XMLDecoder\s*\(/;
        
        match = line.match(objectInputPattern) || line.match(xmlDecoderPattern);
      }

      if (match) {
        const startChar = match.index || 0;
        const endChar = startChar + match[0].length;
        const range = new vscode.Range(i, startChar, i, endChar);
        
        diagnostics.push(
          this.createDiagnostic(
            range,
            'Potential unsafe deserialization: Avoid deserializing untrusted data',
            vscode.DiagnosticSeverity.Warning,
            'unsafe-deserialization'
          )
        );
      }
    }

    return diagnostics;
  }

  /**
   * Initialize vulnerability patterns
   */
  private initializePatterns(): VulnerabilityPattern[] {
    return [
      {
        id: 'sql-injection',
        name: 'SQL Injection',
        severity: vscode.DiagnosticSeverity.Error,
        languages: ['javascript', 'typescript', 'python', 'java'],
        patterns: [
          /(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE).*\+/i,
          /(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE).*\$\{/i,
        ],
        dataFlowRequired: true,
        description: 'SQL query constructed with string concatenation'
      },
      {
        id: 'xss-vulnerability',
        name: 'Cross-Site Scripting (XSS)',
        severity: vscode.DiagnosticSeverity.Error,
        languages: ['javascript', 'typescript'],
        patterns: [
          /\.innerHTML\s*=/,
          /\.outerHTML\s*=/,
          /document\.write\(/,
        ],
        dataFlowRequired: true,
        description: 'Unescaped content inserted into HTML'
      },
      {
        id: 'command-injection',
        name: 'Command Injection',
        severity: vscode.DiagnosticSeverity.Error,
        languages: ['javascript', 'typescript', 'python', 'java'],
        patterns: [
          /(exec|execSync|spawn|fork)\s*\(/,
          /os\.system\s*\(/,
          /subprocess\./,
        ],
        dataFlowRequired: true,
        description: 'User input passed to shell command'
      },
      {
        id: 'path-traversal',
        name: 'Path Traversal',
        severity: vscode.DiagnosticSeverity.Error,
        languages: ['javascript', 'typescript', 'python', 'java'],
        patterns: [
          /fs\.(readFile|writeFile|unlink|open)/,
          /open\s*\(/,
          /new\s+File\s*\(/,
        ],
        dataFlowRequired: true,
        description: 'User input used in file path operations'
      },
      {
        id: 'unsafe-deserialization',
        name: 'Unsafe Deserialization',
        severity: vscode.DiagnosticSeverity.Warning,
        languages: ['javascript', 'typescript', 'python', 'java'],
        patterns: [
          /\beval\s*\(/,
          /pickle\.(loads|load)/,
          /ObjectInputStream.*\.readObject/,
        ],
        dataFlowRequired: false,
        description: 'Deserialization of untrusted data'
      }
    ];
  }

  /**
   * Initialize taint sources (user input origins)
   */
  private initializeTaintSources(): TaintSource[] {
    return [
      { name: 'request-body', pattern: /req\.body|request\.body/i },
      { name: 'request-params', pattern: /req\.params|request\.params|req\.query|request\.query/i },
      { name: 'user-input', pattern: /input|userInput|userData/i },
      { name: 'form-data', pattern: /formData|form\./i },
      { name: 'url-params', pattern: /params\.|query\./i },
      { name: 'argv', pattern: /process\.argv|sys\.argv/i },
    ];
  }

  /**
   * Initialize taint sinks (dangerous operations)
   */
  private initializeTaintSinks(): TaintSink[] {
    return [
      { name: 'sql-query', pattern: /(SELECT|INSERT|UPDATE|DELETE)/i, vulnerability: 'sql-injection' },
      { name: 'html-insertion', pattern: /\.innerHTML|\.outerHTML|document\.write/i, vulnerability: 'xss-vulnerability' },
      { name: 'command-exec', pattern: /(exec|spawn|system|Popen)/i, vulnerability: 'command-injection' },
      { name: 'file-operation', pattern: /(readFile|writeFile|open|File\()/i, vulnerability: 'path-traversal' },
    ];
  }

  /**
   * Detect patterns in code
   */
  private detectPattern(
    pattern: VulnerabilityPattern,
    lines: string[],
    languageId: string
  ): vscode.Diagnostic[] {
    // Use specialized detection methods
    switch (pattern.id) {
      case 'sql-injection':
        return this.detectSQLInjection(lines, languageId);
      case 'xss-vulnerability':
        return this.detectXSS(lines, languageId);
      case 'command-injection':
        return this.detectCommandInjection(lines, languageId);
      case 'path-traversal':
        return this.detectPathTraversal(lines, languageId);
      case 'unsafe-deserialization':
        return this.detectUnsafeDeserialization(lines, languageId);
      default:
        return [];
    }
  }

  /**
   * Perform basic data flow analysis for taint tracking
   * 
   * This is a simplified implementation that tracks variable assignments
   * from taint sources to taint sinks within the same file.
   */
  private performDataFlowAnalysis(
    lines: string[],
    _context: AnalysisContext
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    const taintedVariables = new Set<string>();

    // First pass: identify tainted variables (from user input)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      for (const source of this.taintSources) {
        if (source.pattern.test(line)) {
          // Extract variable name from assignment
          const assignmentMatch = line.match(/(?:const|let|var|)\s*(\w+)\s*=/);
          if (assignmentMatch) {
            taintedVariables.add(assignmentMatch[1]);
          }
        }
      }
    }

    // Second pass: check if tainted variables flow to dangerous sinks
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      for (const sink of this.taintSinks) {
        if (sink.pattern.test(line)) {
          // Check if any tainted variable is used in this line
          for (const taintedVar of taintedVariables) {
            const varPattern = new RegExp(`\\b${taintedVar}\\b`);
            if (varPattern.test(line)) {
              const match = line.match(sink.pattern);
              if (match) {
                const startChar = match.index || 0;
                const endChar = startChar + match[0].length;
                const range = new vscode.Range(i, startChar, i, endChar);
                
                diagnostics.push(
                  this.createDiagnostic(
                    range,
                    `Data flow analysis: Tainted variable '${taintedVar}' flows to ${sink.name}`,
                    vscode.DiagnosticSeverity.Warning,
                    `dataflow-${sink.vulnerability}`
                  )
                );
              }
            }
          }
        }
      }
    }

    return diagnostics;
  }
}
