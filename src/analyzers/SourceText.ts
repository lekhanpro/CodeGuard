/**
 * Splits source code into code, strings and comments.
 *
 * The analysers match patterns against text. Matching the raw text reports
 * issues inside comments and string contents, and counts braces that are not
 * really there, so they work on the two views built here instead. Both views
 * have exactly the same length and line breaks as the original, which means
 * any offset can be used with any of them.
 */

import { Range } from '../types/diagnostics';

export interface StringLiteral {
  /** Offset of the opening quote, or of the prefix in Python (`f"..."`). */
  start: number;
  /** Offset just past the closing quote. */
  end: number;
  contentStart: number;
  contentEnd: number;
  /** Contains `${...}` (JavaScript) or `{...}` in an f-string (Python). */
  interpolated: boolean;
  /** A tagged template such as sql`...`, which passes values separately. */
  tagged: boolean;
}

export interface Span {
  start: number;
  end: number;
}

const REGEX_CAN_FOLLOW = /(?:^|[=(,:;[!&|?{}+\-*%~^<>]|\b(?:return|typeof|case|in|of|delete|void|throw|new|else|do))\s*$/;
const CLOSERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

export class SourceText {
  /** Comments replaced by spaces. */
  readonly code: string;
  /** Comments and string contents replaced by spaces. Interpolated code is kept. */
  readonly bare: string;
  readonly strings: StringLiteral[] = [];
  readonly lines: string[];
  readonly bareLines: string[];
  readonly isPython: boolean;
  private readonly lineStarts: number[] = [0];
  private readonly stringStarts: Map<number, StringLiteral>;

  constructor(readonly content: string, readonly languageId: string) {
    this.isPython = languageId === 'python';
    const code = content.split('');
    const bare = content.split('');
    this.scan(code, bare);
    this.code = code.join('');
    this.bare = bare.join('');
    this.lines = this.code.split('\n');
    this.bareLines = this.bare.split('\n');
    for (let i = 0; i < content.length; i++) {
      if (content[i] === '\n') {
        this.lineStarts.push(i + 1);
      }
    }
    this.strings.sort((a, b) => a.start - b.start);
    this.stringStarts = new Map(this.strings.map(literal => [literal.start, literal]));
  }

  lineOf(offset: number): number {
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.lineStarts[middle] <= offset) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return low;
  }

  lineStart(line: number): number {
    return this.lineStarts[line];
  }

  range(start: number, end: number): Range {
    const startLine = this.lineOf(start);
    const endLine = this.lineOf(end);
    return new Range(startLine, start - this.lineStarts[startLine], endLine, end - this.lineStarts[endLine]);
  }

  indentOf(line: number): number {
    const text = this.bareLines[line];
    return text.length - text.trimStart().length;
  }

  skipSpace(offset: number): number {
    while (offset < this.bare.length && /\s/.test(this.bare[offset])) {
      offset++;
    }
    return offset;
  }

  /** Offset of the bracket closing the one at `open`, or the end of the text. */
  closing(open: number): number {
    const opener = this.bare[open];
    const closer = CLOSERS[opener];
    let depth = 0;
    for (let i = open; i < this.bare.length; i++) {
      if (this.bare[i] === opener) {
        depth++;
      } else if (this.bare[i] === closer && --depth === 0) {
        return i;
      }
    }
    return this.bare.length;
  }

  /** The arguments of the call or parameter list whose `(` is at `open`. */
  args(open: number): Span[] {
    const close = this.closing(open);
    const spans: Span[] = [];
    let start = open + 1;
    let depth = 0;
    for (let i = open + 1; i <= close; i++) {
      const char = this.bare[i];
      if (i === close || (char === ',' && depth === 0)) {
        if (this.code.slice(start, i).trim()) {
          spans.push({ start, end: i });
        }
        start = i + 1;
      } else if (char === '(' || char === '[' || char === '{' || (char === '<' && this.opensTypeArguments(i))) {
        depth++;
      } else if (char === ')' || char === ']' || char === '}' || (char === '>' && depth > 0 && this.bare[i - 1] !== '=')) {
        depth--;
      }
    }
    return spans;
  }

  /** End of the expression starting at `start`: a `;`, an unmatched closer, `,` or a finished line. */
  expressionEnd(start: number, stopAtComma = false, stopAtPlus = false): number {
    let depth = 0;
    for (let i = start; i < this.bare.length; i++) {
      const char = this.bare[i];
      if (char === '(' || char === '[' || char === '{') {
        depth++;
      } else if (char === ')' || char === ']' || char === '}') {
        if (--depth < 0) {
          return i;
        }
      } else if (depth === 0 && (char === ';' || (char === ',' && stopAtComma) || (char === '+' && stopAtPlus))) {
        return i;
      } else if (depth === 0 && char === '\n') {
        const before = this.bare.slice(Math.max(start, i - 200), i).trimEnd();
        const continues = before === '' || /[+\-*%&|?:=(,\\.]$/.test(before);
        const nextContinues = !this.isPython && /^[+.?:&|]/.test(this.bare.slice(this.skipSpace(i), this.skipSpace(i) + 1));
        if (!continues && !nextContinues && !this.insideString(i)) {
          return i;
        }
      }
    }
    return this.bare.length;
  }

  stringAt(offset: number): StringLiteral | undefined {
    return this.stringStarts.get(offset);
  }

  stringsIn(span: Span): StringLiteral[] {
    return this.strings.filter(literal => literal.start >= span.start && literal.end <= span.end);
  }

  /**
   * Last line of the block opened by the statement at `offset`.
   * `callback` is for calls such as `.map(x => { ... })`, whose body is inside the parentheses.
   */
  blockEndLine(offset: number, callback = false): number {
    if (this.isPython) {
      return this.pythonBlockEnd(offset);
    }
    if (callback) {
      return this.lineOf(this.closing(this.bare.indexOf('(', offset)));
    }
    const body = this.bodyStart(offset);
    if (body !== undefined) {
      return this.lineOf(this.closing(body));
    }
    const open = this.bare.indexOf('(', offset);
    const from = open === -1 ? offset : Math.min(this.closing(open) + 1, this.bare.length);
    return this.lineOf(this.expressionEnd(this.skipSpace(from)));
  }

  /** Offset of the `{` opening the body of the function or statement at `offset`, if it has one. */
  bodyStart(offset: number): number | undefined {
    let i = offset;
    while (i < this.bare.length) {
      const char = this.bare[i];
      if (char === '(') {
        i = this.closing(i) + 1;
        continue;
      }
      if (char === ';') {
        return undefined;
      }
      if (char === '{') {
        // Skip object types in a return annotation, as in `(): Promise<{ id: string }> {`.
        if (/[<:|&,]\s*$/.test(this.bare.slice(Math.max(0, i - 20), i))) {
          i = this.closing(i) + 1;
          continue;
        }
        return i;
      }
      if (char === '\n' && this.expressionStartsNewStatement(offset, i)) {
        return undefined;
      }
      i++;
    }
    return undefined;
  }

  private expressionStartsNewStatement(start: number, newline: number): boolean {
    const next = this.bare[this.skipSpace(newline)];
    const before = this.bare.slice(start, newline).trimEnd();
    // `) throws X` and `) : Type` continue onto the brace; a finished arrow expression does not.
    return next !== '{' && /=>[^{]+$/.test(before);
  }

  private pythonBlockEnd(offset: number): number {
    const startLine = this.lineOf(offset);
    const indent = this.indentOf(startLine);
    let depth = 0;
    let last = startLine;
    for (let line = startLine; line < this.bareLines.length; line++) {
      const text = this.bareLines[line];
      if (line > startLine && depth <= 0 && text.trim() !== '') {
        if (this.indentOf(line) <= indent) {
          return last;
        }
      }
      if (text.trim() !== '') {
        last = line;
      }
      for (const char of text) {
        if (char === '(' || char === '[' || char === '{') {
          depth++;
        } else if (char === ')' || char === ']' || char === '}') {
          depth--;
        }
      }
    }
    return last;
  }

  private opensTypeArguments(offset: number): boolean {
    return /[A-Za-z_$][\w$]*$/.test(this.bare.slice(Math.max(0, offset - 40), offset)) &&
      /^<[\w$\s,.?[\]<>|&{}:;'"]*>/.test(this.bare.slice(offset, offset + 200));
  }

  private insideString(offset: number): boolean {
    let low = 0;
    let high = this.strings.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const literal = this.strings[middle];
      if (offset < literal.start) {
        high = middle - 1;
      } else if (offset >= literal.end) {
        low = middle + 1;
      } else {
        return true;
      }
    }
    return false;
  }

  private scan(code: string[], bare: string[]): void {
    const text = this.content;
    const isJs = this.languageId === 'javascript' || this.languageId === 'typescript';
    const blank = (target: string[], from: number, to: number): void => {
      for (let i = from; i < to; i++) {
        if (target[i] !== '\n' && target[i] !== '\r') {
          target[i] = ' ';
        }
      }
    };
    const comment = (from: number, to: number): number => {
      blank(code, from, to);
      blank(bare, from, to);
      return to;
    };
    const lineEnd = (from: number): number => {
      const end = text.indexOf('\n', from);
      return end === -1 ? text.length : end;
    };

    /** Scan code from `i`; with `untilBrace`, stop at the `}` that ends an interpolation. */
    const scanCode = (i: number, untilBrace: boolean): number => {
      let depth = 0;
      while (i < text.length) {
        const char = text[i];
        if (untilBrace && char === '}' && depth-- === 0) {
          return i;
        }
        if (untilBrace && char === '{') {
          depth++;
        }

        if (this.isPython ? char === '#' : char === '/' && text[i + 1] === '/') {
          i = comment(i, lineEnd(i));
        } else if (!this.isPython && char === '/' && text[i + 1] === '*') {
          const end = text.indexOf('*/', i + 2);
          i = comment(i, end === -1 ? text.length : end + 2);
        } else if (char === '"' || char === '\'' || (isJs && char === '`')) {
          i = scanString(i);
        } else if (isJs && char === '/' && REGEX_CAN_FOLLOW.test(bare.slice(Math.max(0, i - 40), i).join(''))) {
          i = scanRegex(i);
        } else {
          i++;
        }
      }
      return i;
    };

    const scanRegex = (start: number): number => {
      let inClass = false;
      for (let i = start + 1; i < text.length && text[i] !== '\n'; i++) {
        if (text[i] === '\\') {
          i++;
        } else if (text[i] === '[') {
          inClass = true;
        } else if (text[i] === ']') {
          inClass = false;
        } else if (text[i] === '/' && !inClass) {
          blank(bare, start + 1, i);
          return i + 1;
        }
      }
      return start + 1;
    };

    const scanString = (quoteAt: number): number => {
      const quote = text[quoteAt];
      const triple = !isJs && text.startsWith(quote.repeat(3), quoteAt);
      const delimiter = triple ? quote.repeat(3) : quote;
      const multiline = triple || quote === '`';
      const prefix = this.isPython ? /(?<![\w])[rbuf]{1,2}$/i.exec(text.slice(Math.max(0, quoteAt - 3), quoteAt))?.[0] ?? '' : '';
      const interpolates = quote === '`' || /f/i.test(prefix);
      const contentStart = quoteAt + delimiter.length;
      let interpolated = false;
      let i = contentStart;
      let blankFrom = contentStart;

      while (i < text.length && !text.startsWith(delimiter, i)) {
        if (text[i] === '\\') {
          i += 2;
        } else if (text[i] === '\n' && !multiline) {
          break;
        } else if (interpolates && (quote === '`' ? text.startsWith('${', i) : text[i] === '{' && text[i + 1] !== '{')) {
          interpolated = true;
          blank(bare, blankFrom, i);
          i = Math.min(scanCode(i + (quote === '`' ? 2 : 1), true) + 1, text.length);
          blankFrom = i;
        } else {
          i += interpolates && quote !== '`' && text.startsWith('{{', i) ? 2 : 1;
        }
      }
      i = Math.min(i, text.length);
      blank(bare, blankFrom, i);

      const end = text.startsWith(delimiter, i) ? i + delimiter.length : i;
      const before = bare.slice(Math.max(0, quoteAt - 40), quoteAt).join('');
      this.strings.push({
        start: quoteAt - prefix.length,
        end,
        contentStart,
        contentEnd: i,
        interpolated,
        tagged: quote === '`' && /[\w$)\]>]$/.test(before) &&
          !/\b(?:return|typeof|case|in|of|throw|await|yield|default|else)$/.test(before)
      });
      // An unterminated string stops at the end of its line; always move forward.
      return Math.max(end, quoteAt + 1);
    };

    scanCode(0, false);
  }
}
