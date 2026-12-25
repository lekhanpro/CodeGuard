# Configuration

Settings come from four places. Later ones win:

1. Defaults
2. VS Code user settings
3. VS Code workspace settings
4. `.codeguardrc.json` in the first workspace folder

One exception: when `privacy.disableNetworkFeatures` is on anywhere, a later source cannot turn it off.

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `codeguard.enabled` | `true` | Enable/disable CodeGuard analysis |
| `codeguard.debounceMs` | `500` | Delay in milliseconds before triggering analysis after typing stops |
| `codeguard.maxAnalysisTimeMs` | `5000` | Maximum time in milliseconds for analysing one file before it is abandoned |
| `codeguard.analyzers.security.enabled` | `true` | Enable security vulnerability detection |
| `codeguard.analyzers.performance.enabled` | `true` | Enable performance issue detection |
| `codeguard.analyzers.secrets.enabled` | `true` | Enable secret scanning |
| `codeguard.analyzers.codeSmells.enabled` | `true` | Enable code smell detection |
| `codeguard.ai.enabled` | `false` | Offer a "Fix with AI" quick fix. The flagged line and up to 10 lines either side are sent to the chosen provider when you use it. |
| `codeguard.ai.provider` | `"none"` | AI service provider for fix suggestions |
| `codeguard.ai.apiKey` | `""` | API key for OpenAI or Claude. Not needed for Ollama. Stored in plain text in your settings file. |
| `codeguard.ai.model` | `""` | Model name to request from the AI provider, for example codellama for Ollama. Required for AI fixes. |
| `codeguard.ai.maxTokens` | `1000` | Maximum tokens for AI responses |
| `codeguard.cache.enabled` | `true` | Enable result caching |
| `codeguard.cache.maxMemoryMB` | `50` | Maximum memory cache size in MB |
| `codeguard.cache.maxDiskMB` | `500` | Maximum disk cache size in MB |
| `codeguard.cache.ttlSeconds` | `3600` | Cache entry time-to-live in seconds |
| `codeguard.privacy.disableNetworkFeatures` | `false` | Block all network requests, which disables AI fixes. A workspace file cannot turn this back off. |
| `codeguard.privacy.disableTelemetry` | `true` | Reserved. CodeGuard collects no telemetry, so this setting has no effect. |

## .codeguardrc.json

The same settings without the `codeguard.` prefix, as nested objects. This file can also
change the severity of any rule to `error`, `warning`, `info` or `hint`:

```json
{
  "debounceMs": 1000,
  "analyzers": {
    "performance": { "enabled": false },
    "codeSmells": {
      "severity": { "long-function": "hint", "high-complexity": "info" }
    }
  }
}
```

Unknown names and values of the wrong type are skipped. Do not put an API key in this
file if you commit it.

## .codeguardignore

*Ignore this issue* writes this file, and you can edit it by hand. An issue is hidden when
every field that a rule gives matches. `ruleId` is required.

```json
{
  "version": "1.0",
  "rules": [
    { "ruleId": "sql-injection", "filePattern": "src/legacy/**", "reason": "Being replaced" },
    { "ruleId": "long-function", "filePattern": "src/parser.js", "lineNumber": 42 },
    { "ruleId": "duplicate-code" }
  ]
}
```

`filePattern` is relative to the workspace folder. `*` and `?` match within one folder and
`**` matches across folders. A rule with a `lineNumber` stops matching when code above it is
added or removed.

## Rules

| Rule | Group | Default |
|------|-------|---------|
| `sql-injection` | `security` | error |
| `xss-vulnerability` (or `xss`) | `security` | error |
| `command-injection` | `security` | error |
| `path-traversal` | `security` | error |
| `unsafe-deserialization` | `security` | warning |
| `dataflow-sql-injection`, `dataflow-command-injection`, `dataflow-path-traversal` | `security` | warning |
| `private-key` | `secrets` | error |
| `aws-access-key`, `aws-secret-key` | `secrets` | error |
| `github-token`, `slack-token`, `stripe-key` | `secrets` | error |
| `password-assignment`, `connection-string` | `secrets` | error |
| `google-api-key`, `jwt-token`, `oauth-token`, `generic-api-key`, `generic-secret` | `secrets` | warning |
| `nested-loops`, `blocking-operation`, `memory-leak` | `performance` | warning |
| `inefficient-string`, `unnecessary-recomputation` | `performance` | info |
| `high-complexity`, `deep-nesting` | `codeSmells` | warning |
| `long-function`, `too-many-params`, `duplicate-code` | `codeSmells` | info |

The `dataflow-*` rules report values from user input, such as `req.query` or
`request.args`, that reach a dangerous call through variables in the same file.

## Problems

- **Nothing is reported.** Check that `codeguard.enabled` is on and that the language in the
  bottom right corner is JavaScript, TypeScript, Python or Java. Errors are written to the
  *CodeGuard* channel in the Output panel.
- **A finding is wrong.** Ignore it from the quick fix menu, and please
  [report it](https://github.com/lekhanpro/CodeGuard/issues) with the line of code.
- **AI fixes fail.** The message says what is missing. For Ollama, check that `ollama list`
  shows the model named in `codeguard.ai.model`.
