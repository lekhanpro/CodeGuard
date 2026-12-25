/**
 * Plain diagnostic types used by the analysis code.
 *
 * Analysis runs in a worker thread, where the `vscode` module does not exist,
 * so nothing the worker loads may import it. These classes mirror the parts of
 * the VS Code API the analysers need; the extension host converts the results
 * to real `vscode.Diagnostic` objects.
 */

export enum DiagnosticSeverity {
  Error = 0,
  Warning = 1,
  Information = 2,
  Hint = 3
}

export class Position {
  constructor(public readonly line: number, public readonly character: number) {}
}

export class Range {
  readonly start: Position;
  readonly end: Position;

  constructor(start: Position, end: Position);
  constructor(startLine: number, startCharacter: number, endLine: number, endCharacter: number);
  constructor(a: Position | number, b: Position | number, c?: number, d?: number) {
    if (typeof a === 'number') {
      this.start = new Position(a, b as number);
      this.end = new Position(c!, d!);
    } else {
      this.start = a;
      this.end = b as Position;
    }
  }

  contains(other: Position | Range): boolean {
    if (other instanceof Range) {
      return this.contains(other.start) && this.contains(other.end);
    }
    const afterStart = other.line > this.start.line ||
      (other.line === this.start.line && other.character >= this.start.character);
    const beforeEnd = other.line < this.end.line ||
      (other.line === this.end.line && other.character <= this.end.character);
    return afterStart && beforeEnd;
  }
}

export class Diagnostic {
  source?: string;
  code?: string | number;

  constructor(
    public range: Range,
    public message: string,
    public severity: DiagnosticSeverity = DiagnosticSeverity.Error
  ) {}
}
