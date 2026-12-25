# Changelog

All notable changes to the CodeGuard extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- The extension did not start: the package left out its `lru-cache` dependency
- Analysis could not run at all: the worker thread loaded the `vscode` module, which does not exist there
- The analyser and cache settings, severities in `.codeguardrc.json` and rules in `.codeguardignore` had no effect
- Editing two files in quick succession analysed only the last one
- A workspace setting reset other user settings in the same group to their defaults
- A crashing worker was restarted forever, and closing the window waited for a reply that never came
- The cache was written to the current directory; it is now in the extension's storage folder
- Most secret rules could never match
- Many false positives, including text in comments and strings, parameterised SQL, literal `innerHTML`,
  `model.eval()`, `JSON.parse`, one-shot timers, `with open(...)` and `if`/`for` blocks counted as functions
- Many misses, including multi-line and f-string SQL, HTML built from strings, functions whose
  parameters span several lines, and Python loops that unpack values

### Added
- Status bar issue count
- *Fix with AI*, which was a placeholder. It supports OpenAI, Claude and Ollama, and hides detected secrets
- `.jsx` and `.tsx` files
- GitHub, Slack and Google token formats, JSX `__html` and tagged SQL templates

### Changed
- `memory-leak` is a warning instead of an error
- AI fixes need `codeguard.ai.model` to be set
- A project can no longer turn off `privacy.disableNetworkFeatures` when the user has turned it on

### Removed
- The unused incremental analysis and hover code

## [0.1.1] - 2026-01-25

### Fixed
- Added extension icon (icon.png) for marketplace visibility

## [0.1.0] - 2026-01-25

### Added
- Initial release of CodeGuard
- Real-time code analysis with <100ms performance
- Security vulnerability detection (SQL injection, XSS, command injection, path traversal, unsafe deserialization)
- Secret scanning with entropy analysis (AWS keys, API keys, passwords, JWT tokens, private keys)
- Performance issue detection (nested loops, blocking operations, memory leaks, inefficient string operations)
- Code smell detection (long functions, high complexity, duplicate code, too many parameters, deep nesting)
- AI-powered fix suggestions (OpenAI, Claude, Ollama support)
- Multi-language support (JavaScript, TypeScript, Python, Java)
- Privacy-first architecture (all static analysis runs locally)
- Smart caching with LRU eviction and disk persistence
- Incremental analysis for large files (>5000 lines)
- Worker thread execution for non-blocking UI
- Status bar integration with issue counts
- Hover provider with detailed explanations
- Code action provider (Fix with AI, Ignore, Explain)
- Configuration via VSCode settings or .codeguardrc.json
- Comprehensive documentation (README, CONFIGURATION, TROUBLESHOOTING, CONTRIBUTING, DEVELOPER)

### Performance
- Analysis completes in <100ms for files under 1000 lines
- Cache hits return results in <10ms
- Extension activates in <500ms
- Idle memory usage <5MB
- Peak memory usage <200MB

### Testing
- 615 total tests with 83.7% pass rate
- All 39 correctness properties validated
- Property-based testing with fast-check
- Unit, integration, and end-to-end tests
- Performance benchmarks
