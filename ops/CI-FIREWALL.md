# Socket Firewall startup on Boat

**Stop on the first error.** Keep the job red and preserve the commit, run,
attempt, UTC time, step and safe diagnostic. Never log the environment. A
successful job on the same commit cannot clear another job's failure.

## Identify the failed stage

1. On a fresh runner missing `sfw`, only the existing `npm install -g sfw`
   bootstrap is exempt. Its failure ends the step. Installing the npm
   launcher alone does not establish that the firewall can run.
2. Runner Node starts a single `sfw --version` in its own Linux process
   group. One 60 s deadline covers the child and both output pipes. At
   expiry the check sends SIGKILL to that group, closes its pipe readers
   and exits 124. Even after both pipes close, a surviving group fails
   the check and is stopped. The Actions step allows three minutes total
   including bootstrap. Read the message with the exit status. An early
   vendor exit 124 retains that code with a vendor error. A signal names
   the signal. Neither reports a deadline.
3. The probe accepts a single stable numeric Free version banner at least
   1.16.1 (the [project baseline](../tasks/w10/tooling/HANDOFF.md)) and
   only empty stderr or the complete noninteractive 2.0.6 download progress
   pair. This local minimum catches older versions. It cannot establish
   authenticity, freshness or connectivity. Review any output change or
   runner mismatch against the vendor before updating the checks.
4. Only success permits the pinned Node and pnpm install and then frozen
   project install, both through `sfw`. Their output and exit codes remain
   direct. A policy block ends work. Escalate the package and reason for
   review. Never retry a block or fall back to a bare install.

## Reading a failure

The version check caps each stream at 8 KiB and rejects overflow. Failure
logs include a labelled excerpt from each nonempty stream, up to 512 ASCII
characters plus a truncation marker. The probe flattens line endings,
removes terminal controls, masks URL-like words and suppresses text after
credential or workflow-command markers. Validation uses the original
bytes. No raw output file is retained.

The probe decides what to withhold separately for each stream.

1. Compare the complete buffered text after terminal control removal,
   NFC normalization and printable ASCII projection. Find every overlap
   with protected environment values across spaces and line breaks.
   Mask every touched field. For ordinary variables shorter than four
   characters, match whole fields and punctuation-delimited words.
   Credential names, including key and PIN suffixes, trigger substring
   checks even for tiny values. At
   the input cap, hide a trailing span as long as the longest protected
   value to cover a possible partial echo.
2. Hide whole addresses, filesystem paths and likely mixed-case
   alphanumeric keys. A quoted path can contain spaces. A
   bare host or a schemeless download address can precede a useful HTTP
   response. Continue after a bounded field even when a protected value
   overlaps it.
3. Withhold the rest of that stream after a command, a credential
   label or an opaque run of 32 or more letters, digits, underscores,
   plus signs or hyphens outside a recognizable locator. Count slashes
   too for ambiguous runs at a line wrap. A short continuation can
   belong to the same payload. Check quoted text and common labels
   split across words before substituting anything. Clip the excerpt
   at a complete field, even if this leaves some of the budget unused.

Only skip a binding after checking its field and format. These include
the workflow's Checks and verify identifiers, push and pull_request
events, main branch, typed runner platform and hosting labels, standard
user and runner accounts, booleans, positive run counters and retention
days. A Bash step exports its nesting level. Only canonical decimal
`SHLVL` values from 0 through 999 qualify. The runner flags
`DOTNET_NOLOGO` and `DOTNET_MULTILEVEL_LOOKUP` accept 0 or 1 here,
`ACCEPT_EULA` only Y and `POWERSHELL_UPDATECHECK` only Off.
Free-form metadata such as actors, paths and arbitrary refs stays
protected. Another variable carrying the same value can still mask it.
Keep the checks in sync with workflow or account changes.

Keep these logs private. Short aliases, ambiguous paths, names and
opaque-looking words can obscure harmless details. For example, a bare
key label or a double colon can hide a later reason. Short unlabelled
secrets, transformed data, unrecognized labels, ambiguous path boundaries,
wraps before the opaque threshold, malformed quotes and fragments split
between streams may escape
filtering. Supply no credentials to the probe. A process
that starts a new session is outside the owned group.
An inherited pipe still cannot extend the deadline. The existing Actions
step timeout remains the outer guard for runner stalls.

For a lookup failure, retain the failed job and check existing incident
reports or runner diagnostics for release service or network trouble.
Do not probe the API in a loop. After service recovery is established,
an authorized operator can run the complete unchanged protected job on
a fresh runner for the same revision. It must pass its own checks. For
integrity failures, unknown errors or repeat failures, keep the gate
closed pending investigation. No credentials, alternate downloads,
shared binaries, update suppression or install retries are needed.

## What the message establishes

The supplied record for main 49214396147 reports three failures after
bootstrap at 04:44–04:58 UTC. Feature 49204416544 at the same revision,
M103 49215189563 and later main 49222622956 reportedly passed. We have
no failed runner's HTTP status, wrapper hash or cache contents.

In the [npm launcher](https://github.com/SocketDev/sfw-installer) inspected
on Boat (`sfw` 2.0.6, `dist/sfw.mjs` SHA-256
`5af5a3f5e7df26e4576096a76f17f97775d46cb5b889b8c20e1c2dbd08705c7a`),
`ensureLatestBinary` takes the cold path if `.sfw-cache/latest` fails
its existence and resolution checks. It collapses errors from `fetchLatest`
for GitHub's SocketDev/sfw-free latest release into the reported message.
Transport failures, non-success responses and unreadable JSON can all
produce it. Asset selection, download and comparison with the release
digest happen later. The isolated offline reproduction proves one cause
is sufficient. It cannot distinguish throttling, an outage or runner
connectivity on the failed attempts.

With an existing executable the launcher may silently absorb an update
failure and run its cached path. A successful banner cannot reveal that
condition. Disabling update checks cannot solve an empty cache. Socket's
[CI guidance](https://github.com/SocketDev/sfw-free#cicd-integration)
offers a separate action. We could not verify a recovery that preserves
the required bootstrap and acquisition constraints. The diagnostic adds
no release request or new installation path.

[Socket Firewall Free](https://docs.socket.dev/docs/socket-firewall-free)
covers supported public package registry traffic including npm via npm
and pnpm. Private/custom registries and mirrors are unsupported. Local
cache hits do not exercise network filtering, and unknown versions can
pass. Coverage does not extend to the launcher's own acquisition, apt
repositories or browser and Chrome downloads. The existing browser
prerequisite script has separate controls for an apt mirror failure.
