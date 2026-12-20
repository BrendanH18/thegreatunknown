# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Use GitHub's **Private Vulnerability Reporting** feature when available under
**Security → Advisories → Report a vulnerability**. Keep save files, session
tokens, private bucket URLs, credentials and player identifiers out of reports,
public logs and screenshots. Use synthetic data for reproductions.

Please include:

- A clear description of the issue and its potential impact.
- Reproduction steps, proof of concept, or affected file paths.
- Browser, OS, and commit SHA (if applicable).

## Scope

The browser game supports local guest play. An optional same-origin service
adds Clerk sign-in and private cloud saves. The following areas are in scope.

- Session verification, account separation, stale writes and unexpected access
  to private objects, metadata or cached API responses.

- Cross-site scripting (XSS) or unsafe HTML/script injection in UI or save-file handling.
- Content Security Policy (CSP) or cross-origin isolation (`COOP`/`COEP`) bypasses.
- Supply-chain or dependency vulnerabilities affecting the shipped bundle or CI workflows.

## Response

Once public reporting is active, reports will be acknowledged within 7 days, and confirmed issues
will be patched on `main` before public disclosure.
