# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Once this repository is public, report vulnerabilities privately through GitHub's **Private
Vulnerability Reporting** feature (`Security` -> `Advisories` -> `Report a vulnerability`), which
will be enabled at public cutover. While the repository remains private, it is owner-maintained only
and does not accept external reports.

Please include:

- A clear description of the issue and its potential impact.
- Reproduction steps, proof of concept, or affected file paths.
- Browser, OS, and commit SHA (if applicable).

## Scope

The Great Unknown is a client-side browser application with no backend server or user accounts.
In-scope reports include:

- Cross-site scripting (XSS) or unsafe HTML/script injection in UI or save-file handling.
- Content Security Policy (CSP) or cross-origin isolation (`COOP`/`COEP`) bypasses.
- Supply-chain or dependency vulnerabilities affecting the shipped bundle or CI workflows.

## Response

Once public reporting is active, reports will be acknowledged within 7 days, and confirmed issues
will be patched on `main` before public disclosure.
