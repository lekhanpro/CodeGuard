# Contributing

Bug reports about wrong or missed findings are the most useful contribution. Include the
smallest piece of code that shows the problem.

## Working on the code

You need Node.js 22 or later.

```bash
npm ci
npm run watch     # recompile on change
code --extensionDevelopmentPath="$PWD"   # try the extension in a new window
npm run lint
npm test
npm run bench     # timings for large files
```

The tests replace the `vscode` module with `src/__mocks__/vscode.ts`. Some of them start the
real worker thread from `dist/`, which is why `npm test` compiles first.

## How it fits together

| Path | Purpose |
|------|---------|
| `src/extension.ts` | Activation, document listeners and commands |
| `src/engine/WorkerThreadManager.ts` | Starts the worker thread and replaces it if it crashes or hangs |
| `src/engine/AnalysisWorker.ts` | Runs in the worker thread: the engine, the cache and all analysers |
| `src/analyzers/SourceText.ts` | Separates code from strings and comments |
| `src/analyzers/*` | The four groups of rules |
| `src/diagnostics/rules.ts` | Severity settings and `.codeguardignore` |
| `src/ai/*` | *Fix with AI* and the provider clients |

Code that runs in the worker must not import `vscode`: VS Code does not provide that module
to worker threads. Use the types in `src/types/diagnostics.ts`.

## Changing a rule

1. Add the code that should be flagged, and similar code that should not, to
   `src/analyzers/samples.test.ts`.
2. Change the analyser. Match against `source.bare`, in which strings and comments are blank.
3. Increase `RULES_VERSION` in `src/engine/AnalysisEngine.ts`, so that cached results are not reused.
4. For a new rule, add it to the table in `CONFIGURATION.md`.

Command ids, setting names and rule ids are used in people's settings, so do not rename them.

## Releasing

1. Update the version in `package.json` and `CHANGELOG.md`.
2. Run `npm run package`, unzip the `.vsix` outside the repository and run
   `node scripts/check-package.js <folder>/extension`. CI does the same.
3. Install the `.vsix` in VS Code and open a file.
4. Publish with `npx vsce publish`.
