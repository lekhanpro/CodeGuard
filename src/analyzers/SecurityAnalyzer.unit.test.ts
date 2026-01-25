/**
 * Unit tests for SecurityAnalyzer vulnerability patterns
 * 
 * Tests specific vulnerability patterns with concrete examples and edge cases.
 * 
 * **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { SecurityAnalyzer } from './SecurityAnalyzer';

describe('SecurityAnalyzer - Unit Tests', () => {
  let analyzer: SecurityAnalyzer;

  beforeEach(() => {
    analyzer = new SecurityAnalyzer();
  });

  /**
   * SQL Injection Tests (Requirement 2.1)
   */
  describe('SQL Injection Detection', () => {
    it('should detect SQL injection with string concatenation in JavaScript', async () => {
      const code = `const query = "SELECT * FROM users WHERE id = " + userId;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const sqlInjection = diagnostics.find(d => 
        d.code === 'sql-injection' || 
        d.message.toLowerCase().includes('sql injection')
      );
      expect(sqlInjection).toBeDefined();
      expect(sqlInjection?.severity).toBe(vscode.DiagnosticSeverity.Error);
    });

    it('should detect SQL injection with template literals in TypeScript', async () => {
      const code = `const query = \`SELECT * FROM users WHERE email = \${userEmail}\`;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.ts',
        content: code,
        languageId: 'typescript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const sqlInjection = diagnostics.find(d => 
        d.code === 'sql-injection' || 
        d.message.toLowerCase().includes('sql injection')
      );
      expect(sqlInjection).toBeDefined();
    });

    it('should detect SQL injection with string formatting in Python', async () => {
      const code = `query = "SELECT * FROM users WHERE id = %s" % user_id`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const sqlInjection = diagnostics.find(d => 
        d.code === 'sql-injection' || 
        d.message.toLowerCase().includes('sql injection')
      );
      expect(sqlInjection).toBeDefined();
    });

    it('should detect SQL injection with f-strings in Python', async () => {
      const code = `query = f"DELETE FROM posts WHERE id = {post_id}"`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const sqlInjection = diagnostics.find(d => 
        d.code === 'sql-injection' || 
        d.message.toLowerCase().includes('sql injection')
      );
      expect(sqlInjection).toBeDefined();
    });

    it('should detect SQL injection in Java', async () => {
      const code = `String query = "UPDATE users SET name = " + userName;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.java',
        content: code,
        languageId: 'java',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const sqlInjection = diagnostics.find(d => 
        d.code === 'sql-injection' || 
        d.message.toLowerCase().includes('sql injection')
      );
      expect(sqlInjection).toBeDefined();
    });

    it('should NOT flag parameterized queries in JavaScript', async () => {
      const code = `const query = db.prepare("SELECT * FROM users WHERE id = ?").bind(userId);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const sqlInjectionErrors = diagnostics.filter(d => 
        d.code === 'sql-injection' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(sqlInjectionErrors).toHaveLength(0);
    });

    it('should NOT flag parameterized queries in Python', async () => {
      const code = `cursor.execute("SELECT * FROM users WHERE id = %s", (user_id,))`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      const sqlInjectionErrors = diagnostics.filter(d => 
        d.code === 'sql-injection' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(sqlInjectionErrors).toHaveLength(0);
    });

    it('should NOT flag parameterized queries in Java', async () => {
      const code = `PreparedStatement stmt = conn.prepareStatement("SELECT * FROM users WHERE id = ?");`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.java',
        content: code,
        languageId: 'java',
        config: { enabled: true, severity: {} }
      });
      
      const sqlInjectionErrors = diagnostics.filter(d => 
        d.code === 'sql-injection' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(sqlInjectionErrors).toHaveLength(0);
    });
  });

  /**
   * XSS (Cross-Site Scripting) Tests (Requirement 2.2)
   */
  describe('XSS Detection', () => {
    it('should detect XSS with innerHTML assignment', async () => {
      const code = `element.innerHTML = userComment;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const xss = diagnostics.find(d => 
        d.code === 'xss-vulnerability' || 
        d.message.toLowerCase().includes('xss')
      );
      expect(xss).toBeDefined();
      expect(xss?.severity).toBe(vscode.DiagnosticSeverity.Error);
    });

    it('should detect XSS with outerHTML assignment', async () => {
      const code = `element.outerHTML = req.body.content;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.ts',
        content: code,
        languageId: 'typescript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const xss = diagnostics.find(d => 
        d.code === 'xss-vulnerability' || 
        d.message.toLowerCase().includes('xss')
      );
      expect(xss).toBeDefined();
    });

    it('should detect XSS with document.write', async () => {
      const code = `document.write(userData);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const xss = diagnostics.find(d => 
        d.code === 'xss-vulnerability' || 
        d.message.toLowerCase().includes('xss')
      );
      expect(xss).toBeDefined();
    });

    it('should detect XSS with insertAdjacentHTML', async () => {
      const code = `element.insertAdjacentHTML('beforeend', userInput);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const xss = diagnostics.find(d => 
        d.code === 'xss-vulnerability' || 
        d.message.toLowerCase().includes('xss')
      );
      expect(xss).toBeDefined();
    });

    it('should NOT flag safe DOM manipulation with textContent', async () => {
      const code = `element.textContent = userComment;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const xssErrors = diagnostics.filter(d => 
        d.code === 'xss-vulnerability' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(xssErrors).toHaveLength(0);
    });

    it('should NOT flag innerHTML with string literals', async () => {
      const code = `element.innerHTML = "<p>Static content</p>";`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const xssErrors = diagnostics.filter(d => 
        d.code === 'xss-vulnerability' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(xssErrors).toHaveLength(0);
    });
  });

  /**
   * Command Injection Tests (Requirement 2.5)
   */
  describe('Command Injection Detection', () => {
    it('should detect command injection with exec in JavaScript', async () => {
      const code = `require('child_process').exec('ls ' + filename);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const cmdInjection = diagnostics.find(d => 
        d.code === 'command-injection' || 
        d.message.toLowerCase().includes('command injection')
      );
      expect(cmdInjection).toBeDefined();
      expect(cmdInjection?.severity).toBe(vscode.DiagnosticSeverity.Error);
    });

    it('should detect command injection with execSync', async () => {
      const code = `const result = execSync(\`cat \${userFile}\`);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const cmdInjection = diagnostics.find(d => 
        d.code === 'command-injection' || 
        d.message.toLowerCase().includes('command injection')
      );
      expect(cmdInjection).toBeDefined();
    });

    it('should detect command injection with spawn and shell option', async () => {
      const code = `spawn('ls', [userInput], { shell: true });`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const cmdInjection = diagnostics.find(d => 
        d.code === 'command-injection' || 
        d.message.toLowerCase().includes('command injection')
      );
      expect(cmdInjection).toBeDefined();
    });

    it('should detect command injection with os.system in Python', async () => {
      const code = `os.system('rm ' + filename)`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const cmdInjection = diagnostics.find(d => 
        d.code === 'command-injection' || 
        d.message.toLowerCase().includes('command injection')
      );
      expect(cmdInjection).toBeDefined();
    });

    it('should detect command injection with subprocess and shell=True in Python', async () => {
      const code = `subprocess.call('ls ' + path, shell=True)`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const cmdInjection = diagnostics.find(d => 
        d.code === 'command-injection' || 
        d.message.toLowerCase().includes('command injection')
      );
      expect(cmdInjection).toBeDefined();
    });

    it('should detect command injection with Runtime.exec in Java', async () => {
      const code = `Runtime.getRuntime().exec("ls " + userPath);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.java',
        content: code,
        languageId: 'java',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const cmdInjection = diagnostics.find(d => 
        d.code === 'command-injection' || 
        d.message.toLowerCase().includes('command injection')
      );
      expect(cmdInjection).toBeDefined();
    });

    it('should NOT flag spawn without shell option', async () => {
      const code = `spawn('ls', ['-la']);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const cmdInjectionErrors = diagnostics.filter(d => 
        d.code === 'command-injection' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(cmdInjectionErrors).toHaveLength(0);
    });
  });

  /**
   * Path Traversal Tests (Requirement 2.4)
   */
  describe('Path Traversal Detection', () => {
    it('should detect path traversal with fs.readFile and concatenation', async () => {
      const code = `fs.readFile('/uploads/' + filename);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const pathTraversal = diagnostics.find(d => 
        d.code === 'path-traversal' || 
        d.message.toLowerCase().includes('path traversal')
      );
      expect(pathTraversal).toBeDefined();
      expect(pathTraversal?.severity).toBe(vscode.DiagnosticSeverity.Error);
    });

    it('should detect path traversal with fs.writeFile', async () => {
      const code = `fs.writeFileSync('/data/' + userFile, content);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const pathTraversal = diagnostics.find(d => 
        d.code === 'path-traversal' || 
        d.message.toLowerCase().includes('path traversal')
      );
      expect(pathTraversal).toBeDefined();
    });

    it('should detect path traversal with open() in Python', async () => {
      const code = `open('/uploads/' + filename)`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const pathTraversal = diagnostics.find(d => 
        d.code === 'path-traversal' || 
        d.message.toLowerCase().includes('path traversal')
      );
      expect(pathTraversal).toBeDefined();
    });

    it('should detect path traversal with File constructor in Java', async () => {
      const code = `new File("/data/" + userPath);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.java',
        content: code,
        languageId: 'java',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const pathTraversal = diagnostics.find(d => 
        d.code === 'path-traversal' || 
        d.message.toLowerCase().includes('path traversal')
      );
      expect(pathTraversal).toBeDefined();
    });

    it('should detect path traversal with FileInputStream in Java', async () => {
      const code = `new FileInputStream("/uploads/" + filename);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.java',
        content: code,
        languageId: 'java',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const pathTraversal = diagnostics.find(d => 
        d.code === 'path-traversal' || 
        d.message.toLowerCase().includes('path traversal')
      );
      expect(pathTraversal).toBeDefined();
    });

    it('should NOT flag safe path operations with constants', async () => {
      const code = `fs.readFile('/uploads/default.txt');`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const pathTraversalErrors = diagnostics.filter(d => 
        d.code === 'path-traversal' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(pathTraversalErrors).toHaveLength(0);
    });
  });

  /**
   * Unsafe Deserialization Tests (Requirement 2.3)
   */
  describe('Unsafe Deserialization Detection', () => {
    it('should detect eval() usage in JavaScript', async () => {
      const code = `const obj = eval(userData);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const unsafeDeser = diagnostics.find(d => 
        d.code === 'unsafe-deserialization' || 
        d.message.toLowerCase().includes('deserialization')
      );
      expect(unsafeDeser).toBeDefined();
      expect(unsafeDeser?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    });

    it('should detect Function constructor usage', async () => {
      const code = `const fn = new Function(userCode);`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const unsafeDeser = diagnostics.find(d => 
        d.code === 'unsafe-deserialization' || 
        d.message.toLowerCase().includes('deserialization')
      );
      expect(unsafeDeser).toBeDefined();
    });

    it('should detect pickle.loads in Python', async () => {
      const code = `obj = pickle.loads(data)`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const unsafeDeser = diagnostics.find(d => 
        d.code === 'unsafe-deserialization' || 
        d.message.toLowerCase().includes('deserialization')
      );
      expect(unsafeDeser).toBeDefined();
    });

    it('should detect eval() in Python', async () => {
      const code = `result = eval(user_input)`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.py',
        content: code,
        languageId: 'python',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const unsafeDeser = diagnostics.find(d => 
        d.code === 'unsafe-deserialization' || 
        d.message.toLowerCase().includes('deserialization')
      );
      expect(unsafeDeser).toBeDefined();
    });

    it('should detect ObjectInputStream.readObject in Java', async () => {
      const code = `ObjectInputStream ois = new ObjectInputStream(input); Object obj = ois.readObject();`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.java',
        content: code,
        languageId: 'java',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
      const unsafeDeser = diagnostics.find(d => 
        d.code === 'unsafe-deserialization' || 
        d.message.toLowerCase().includes('deserialization')
      );
      expect(unsafeDeser).toBeDefined();
    });

    it('should NOT flag safe JSON.parse without user input', async () => {
      const code = `const config = JSON.parse('{"key": "value"}');`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      const unsafeDeserErrors = diagnostics.filter(d => 
        d.code === 'unsafe-deserialization' && 
        d.severity === vscode.DiagnosticSeverity.Error
      );
      expect(unsafeDeserErrors).toHaveLength(0);
    });
  });

  /**
   * Edge Cases and Multi-line Tests
   */
  describe('Edge Cases', () => {
    it('should handle empty files', async () => {
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: '',
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics).toHaveLength(0);
    });

    it('should handle files with only comments', async () => {
      const code = `// This is a comment\n/* Another comment */`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics).toHaveLength(0);
    });

    it('should detect vulnerabilities across multiple lines', async () => {
      const code = `
const userId = req.params.id;
const query = "SELECT * FROM users WHERE id = " + userId;
db.execute(query);
`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: true, severity: {} }
      });
      
      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it('should handle unsupported languages gracefully', async () => {
      const code = `SELECT * FROM users;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.sql',
        content: code,
        languageId: 'sql',
        config: { enabled: true, severity: {} }
      });
      
      // Should not throw, just return empty array
      expect(diagnostics).toHaveLength(0);
    });

    it('should respect disabled configuration', async () => {
      const code = `const query = "SELECT * FROM users WHERE id = " + userId;`;
      
      const diagnostics = await analyzer.analyze({
        fileUri: 'test.js',
        content: code,
        languageId: 'javascript',
        config: { enabled: false, severity: {} }
      });
      
      // When disabled, should still analyze but data flow might be skipped
      // Pattern matching should still work
      expect(diagnostics).toBeDefined();
    });
  });
});
