# Smart Code Analyzer (CodeGuard)

[![CI](https://github.com/lekhanpro/CodeGuard/actions/workflows/ci.yml/badge.svg)](https://github.com/lekhanpro/CodeGuard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A VS Code extension that points out security holes, leaked secrets, performance
problems and code smells in JavaScript, TypeScript, Python and Java while you type.
The analysis runs on your machine, in a background thread.

Install it from the [Marketplace](https://marketplace.visualstudio.com/items?itemName=LekhanHR.codeguard-analyzer),
or with `code --install-extension LekhanHR.codeguard-analyzer`, then open a supported file.
Issues appear as underlines, in the Problems panel and as a count in the status bar.

## What it finds

| Area | Rules |
|------|-------|
| Security | SQL injection, XSS (JavaScript and TypeScript only), command injection, path traversal, unsafe deserialization and `eval` |
| Secrets | AWS, GitHub, Slack, Stripe and Google keys, private keys, JWTs, database URLs with passwords, hardcoded passwords, API keys and tokens |
| Performance | Loops nested three deep, blocking calls in async functions, listeners, timers and files that are never released, string building in loops, values rebuilt on every React render |
| Code smells | Functions over 50 lines, complexity over 10, more than 5 parameters, nesting over 4 levels, repeated blocks of more than 6 lines |

```js
const query = "SELECT * FROM users WHERE id = " + userId;   // sql-injection
db.query("SELECT * FROM users WHERE id = ?", [userId]);     // fine

const { file } = req.params;
fs.readFile(file, done);                                    // dataflow-path-traversal
fs.readFile(path.basename(file), done);                     // fine
```

Every rule id is listed in [CONFIGURATION.md](CONFIGURATION.md#rules).

CodeGuard matches patterns in the text of one file at a time. It does not build a syntax
tree, know types or follow values between files, so it will miss some problems and
sometimes flag safe code. Use it alongside review and a full security scanner, not instead of them.

## Using it

| Command | Shortcut |
|---------|----------|
| CodeGuard: Analyze Current File | `Ctrl+Shift+G` / `Cmd+Shift+G` |
| CodeGuard: Toggle Analysis On/Off | `Ctrl+Shift+Alt+G` / `Cmd+Shift+Alt+G` |
| CodeGuard: Clear All Diagnostics | |

The quick fix menu (`Ctrl+.` / `Cmd+.`) on an issue offers:

- **Ignore this issue** adds the rule, file and line to `.codeguardignore` in the workspace.
- **Explain this issue** opens a page about it. The security rules include examples and links.
- **Fix with AI** appears when AI fixes are turned on.

Turn whole groups of rules on or off in the settings under *CodeGuard*. To share settings
with a team, or to change a rule's severity, add a `.codeguardrc.json`; see [CONFIGURATION.md](CONFIGURATION.md).

## AI fixes (optional, off by default)

Set `codeguard.ai.enabled` to `true`, then choose a provider and a model that you have access to:

| `codeguard.ai.provider` | Also needed |
|-------------------------|-------------|
| `ollama` | `codeguard.ai.model`, and [Ollama](https://ollama.com) running on `localhost:11434` |
| `openai` or `claude` | `codeguard.ai.model` and `codeguard.ai.apiKey` |

CodeGuard shows the suggested code and changes your file only when you choose *Apply*.

## Privacy

- Analysis never uses the network, and there is no telemetry.
- *Fix with AI* sends the flagged lines, the issue text and up to 10 lines either side to
  the provider you chose, each time you use it. Secrets that CodeGuard recognises are
  replaced with `[REDACTED]` first.
- `codeguard.privacy.disableNetworkFeatures` blocks AI fixes completely.
- Results and file paths, but not source code, are cached in VS Code's storage folder for this extension.
- API keys are kept in your VS Code settings file as plain text.

## Development

Needs Node.js 22 or later.

```bash
npm ci
npm run lint
npm test          # compiles, then runs the unit tests against a mock of the vscode module
npm run package   # builds the .vsix
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the code fits together, and
[CHANGELOG.md](CHANGELOG.md) for what has changed. Please report wrong or missing
findings, with a short code sample, in the [issue tracker](https://github.com/lekhanpro/CodeGuard/issues).

## License

[MIT](LICENSE)
