# RunPod GPU work

The lead owns the single project budget across all tasks, branches and
sessions. The US$9.57 ceiling includes setup, compute, storage, failed attempts
and teardown. A new key or a higher account balance never resets the ceiling.
The game has no runtime dependency on RunPod.

Plan for $2.00 of profiling, $2.50 of Earth cloud and atmosphere work,
$2.00 of spacecraft and terrain baking, $1.50 of lensing and nebula trials
and $1.57 of overhead and contingency. Leave unused credit available.

## Before renting a GPU

1. Rehearse the job on Boat. Pin the revision, stage only the required build
   or assets and prepare a short command, output checks and cleanup. Keep
   credentials, repository history and player data off the Pod. Use a dedicated
   [restricted key](https://docs.runpod.io/get-started/credentials) on pi5
   with Pods read/write, Billing read and Catalog read. Never print API
   headers or raw responses.
2. Check prepaid credit, Auto-Pay off, no postpaid charges and the live
   [Pod and storage prices](https://docs.runpod.io/pods/pricing). The v2
   [balance check](https://docs.runpod.io/api-reference-v2/billing/get-the-account-balance)
   reports credit and billing mode. Verify Auto-Pay separately. Use one
   on-demand GPU at a time with a temporary container disk and no persistent
   volumes. Set volumeInGb to zero, omit network volumes and verify both
   conditions in the response. Stop alone can leave billable storage.
   Leave unrelated account resources untouched.
3. Use a single ledger in the lead's primary checkout under
   `artifacts/ops/runpod/`. Before launch, record a unique job name, task,
   UTC start and deadline, rates, previous spend and reservation. Include the
   entire timed run, disk and a margin for shutdown delay. Round costs up. Keep the
   reservation within both available prepaid credit and the unspent project
   budget. Reconcile missing or open entries against provider billing before
   starting another job. Record settled totals and evidence in PROGRESS.md.

## Run and clean up

Use the [v2 lifecycle controls](https://docs.runpod.io/pods/pod-lifecycle).
Supply an absolute UTC `stopAt` at creation and set `restarts.policy` to
`NEVER`. Keep the Pod unlocked. Check the returned deadline and configuration.
If creation times out, reconcile by unique job name before any retry.
Terminate immediately on a mismatch, failure or cancellation. Export and
verify results before the deadline because stopping wipes the temporary disk.
Use a one-time SSH public key. Pull the files directly from pi5 and check
hashes. Keep the private key and all control API calls on pi5. Remove the
one-time private key after deletion. At the end of the project arrange
revocation of the dedicated provider key with the owner.
Terminate on success as soon as results are safe. Verify deletion and check
for remaining charges. Keep the reservation until costs are accounted for.

## First profiling run

Start with Earth orbit and first engine ignition in the flight build. Check
the browser's actual graphics backend and GPU activity under load. End the
run early on software fallback. Save the build revision, browser, adapter,
resolution, cold and warm frame times, screenshots and any missing counters.
Report Linux NVIDIA results separately from owner-run Apple device evidence.
Use the existing diagnostics and keep the same measurement criteria.
