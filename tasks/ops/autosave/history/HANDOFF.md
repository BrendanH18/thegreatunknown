# Earlier cloud saves · 26 December 2026

Built on `678e2be5`. Send the normal authenticated archive PUT to
`/api/saves/{mode}/earlier` with the quoted head in `If-Match`. Supply
`X-Save-History` as all one to three IDs in returned order, separated by
commas without spaces. Set `X-Save-Position` to `1` or `2`, at most the
list length. The receipt describes the inserted version. The head stays
at index zero. Use list order because `savedAt` remains the upload time.

Malformed history or position returns 400. A missing or invalid head
precondition returns 428. Stale history returns 409 before object upload
or under the PostgreSQL slot lock. Retry a lost response with the same
key, digest, parent, history and position. As with ordinary saves, the
receipt is replayable while retained. The extra fields stay private in
the existing JSONB entry. No schema or archive migration is needed.

On Boat `bx_s9td3xd9`, all three TypeScript targets, scoped ESLint and
Prettier passed. The cloud, retirement and archive transfer suites passed
40 tests in memory with one database-only skip and 41 on disposable
PostgreSQL 16. A separate loopback race with one key returned 200 and 409
for different positions and two identical receipts for matching writes.
The sweep removed four obsolete objects, kept three live versions and
removed those three after retirement. Tests used a local bucket fixture.
Boat confirmed a verified snapshot and shutdown at 21:00:15 UTC.
See the [integration handoff](../HANDOFF.md) for browser verification.
