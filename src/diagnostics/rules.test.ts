import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { isIgnored, loadIgnoreRules, matchesPattern } from './rules';

describe('ignore rules', () => {
  it.each([
    ['src/a.js', 'src/a.js', true],
    ['src/a.js', 'src/*.js', true],
    ['src/legacy/x/a.js', 'src/legacy/**', true],
    ['src/x/a.test.js', '**/*.test.js', true],
    ['a.test.js', '**/*.test.js', true],
    ['src/x/a.js', 'src/*.js', false],
    ['src/aXjs', 'src/a.js', false],
    ['src/a.js', 'src\\a.js', true],
    ['src/a(1).js', 'src/a(1).js', true]
  ])('%s against %s is %s', (file, pattern, expected) => {
    expect(matchesPattern(file, pattern)).toBe(expected);
  });

  it('matches by rule, file and line, where given', () => {
    const issue = new vscode.Diagnostic(new vscode.Range(4, 0, 4, 1), 'm');
    issue.code = 'xss-vulnerability';
    const ignored = (rule: object): boolean => isIgnored(issue, 'a.js', [rule as never]);
    expect(ignored({ ruleId: 'xss' })).toBe(true);
    expect(ignored({ ruleId: 'xss-vulnerability', filePattern: 'a.js', lineNumber: 5 })).toBe(true);
    expect(ignored({ ruleId: 'xss-vulnerability', lineNumber: 4 })).toBe(false);
    expect(ignored({ ruleId: 'xss-vulnerability', filePattern: 'b.js' })).toBe(false);
    expect(ignored({ ruleId: 'sql-injection' })).toBe(false);
  });

  it('copes with missing and malformed files', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'codeguard-rules-'));
    const write = (text: string): void => fs.writeFileSync(path.join(folder, '.codeguardignore'), text);
    expect(loadIgnoreRules(folder)).toEqual([]);
    write('{"rules": [{"ruleId": "a"}, null, {"x": 1}]}');
    expect(loadIgnoreRules(folder)).toEqual([{ ruleId: 'a' }]);
    write('{"rules": 5}');
    expect(loadIgnoreRules(folder)).toEqual([]);
    write('{');
    expect(() => loadIgnoreRules(folder)).toThrow();
    fs.rmSync(folder, { recursive: true });
  });
});
