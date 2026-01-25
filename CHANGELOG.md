# Changelog

All notable changes to the CodeGuard extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

[0.1.1]: https://github.com/lekhanpro/CodeGuard/releases/tag/v0.1.1
[0.1.0]: https://github.com/lekhanpro/CodeGuard/releases/tag/v0.1.0
