# Review log

Approval tags identify the exact tree reviewed. Summaries enter the next
reviewed change so that recording a verdict cannot alter the approved tree.

| ID | Branch | Verdict | Round | Summary |
| --- | --- | --- | --- | --- |
| A001 | feat/ops/architecture | REQUEST_CHANGES | 1 | 49c5b17. Trial propulsion, common presentation time, poles, frame resolver, worker ownership, key isolation, scope. |
| A002 | feat/ops/flight-cards | REQUEST_CHANGES | 1 | 9229289. Device criteria, mismatched cards and contracts, overlapping W2 scope. |
| A001 | feat/ops/architecture | APPROVE | 2 | b4d175f. Seven findings resolved. Strict checks and five WebGL2 readbacks passed. Clarify star, belt and orientation oracles before M2. |
| A002 | feat/ops/flight-cards | REQUEST_CHANGES | 2 | 4480821. Define reproducible scenes and a rule for frame quantization at nominal refresh. |
| F010 | feat/w10/tooling | APPROVE | 1 | b9599b0 vs 4480821. Fresh install, build, two unit and ten HTTP/browser checks. Headers, link refusal and exposed paths checked. CI access unresolved. |
| F002 | feat/w2/empty | REQUEST_CHANGES | 1 | 60d77a6. Confirmed white Chrome error surface washed out the loss message. Add active, suspended and unsupported-state evidence. |
| A002 | feat/ops/flight-cards | APPROVE | 3 | 1f05d6a. Versioned flight scenarios and refresh limitations. Keep missing measurements open. |
| A003 | feat/ops/flight-boundaries | REQUEST_CHANGES | 1 | 1dbfb78. Relative control actions, closed keys, replay boundaries and typed worker entries required. |
| A004 | feat/ops/preview-notices | REQUEST_CHANGES | 1 | d84845a. Provide accessible license links, explicit UTF-8 and an automated fidelity check. |
| F002 | feat/w2/empty | APPROVE | 2 | 116e835. Chrome loss and suspension now legible. Three software render paths clean. Repeat context-loss paths in CI. |
| A003 | feat/ops/flight-boundaries | APPROVE | 2 | 08c3ecd. Closed bindings, relative commands, replay phases, terrain level samples and worker paths verified. |
| A004 | feat/ops/preview-notices | APPROVE | 2 | 0e1c1e0. Visible UTF-8 license copies exact in dev and preview with and without scripts. F011 must check public bytes. |
| C101 | feat/w1/clock | REQUEST_CHANGES | 1 | b59efd6. Distinct roots produced identical first-byte fork streams. All paths shared one short sequence. Correct and recheck. |
| C103 | feat/w3/sol | REQUEST_CHANGES | 1 | 35176eb. Some osculating elements drift relative to synchronous rotations. Fit mean rates and verify all periods and long-term locks. |
| C104 | feat/w4/conics | REQUEST_CHANGES | 1 | 045ddd0. Allocation evidence sensitive to object layout. Document and reprobe it. Include tiny hyperbolic anomalies. |
| F011 | feat/w10/host | APPROVE | 1 | 51f91f7. Static response isolation, worker, cleanup, header, license and loopback TLS evidence verified. Public HTTPS tested independently after approval. |
| M000 | feat/ops/m0-evidence | APPROVE | 1 | 40f48c7. The four images reproduced, and the public build matched the approved release bytes. |
| M0 | main | BLOCK | 1 | CI was unregistered. M000 also requested automated assertions on pixels, recovery and disposal. |
| F012 | feat/ops/ci-graphics | APPROVE | 1 | ff5ad42. Positive and negative graphics, lifecycle, TLS and hosted evidence passed. |
| M0 | main | APPROVE | 2 | Condition met by fast-forward to ff5ad42. All six public files and four captures reproduced. Boat Actions green on this SHA. |
| C310 | feat/w10/flight-host | APPROVE | 1 | 3025578. Restricted hosting and lifecycle tests. Retain visible credits and recheck the final flight assets before release. |
