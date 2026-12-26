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
   volumes. In v2 request only temporary `disk` and omit `mounts`. Require zero
   persistent disk and no network or global volumes in the response. Never
   substitute a v1 field for these checks. Stop alone can leave billable storage.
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

`ops/gpu_pilot.py` holds the shared accounting and lifecycle checks.
The G003 to G007 sections record a client that was removed after its
last attempt, including its `launch`, `audit` and `reconcile` actions and
the sealed archive rehearsal. Do not run those commands.

## G003 operator checklist

Only the lead runs the local control client from the primary checkout.
The shared ledger is `artifacts/ops/runpod/ledger.json`. Initialize a
new project with an empty array once, only after reconciling the account
and the progress record. Never replace a missing ledger with an empty
one on a subsequent run. Never put the key or the ledger in Git.

Check Auto-Pay and the current temporary disk rate before launch.
The client reads the operator key only on stdin from local credential
decryption with shell tracing off. Use isolated Python, `-I`. The
single action is `launch --prepaid-autopay-off --disk-rate-checked`.
The other action, `reconcile`, resolves a prior lease and its bill,
without a new launch. Do not pass tokens on the command line. The
job allows 12 minutes and reserves another 5 for shutdown. No software
or package installation occurs on the Pod. The one-time direct SSH
connection uses a private known-hosts file and trusts only its first
host key at the returned public address. No forwarding is allowed.

The client holds the reservation until two matching billing reads and
at least two hours after confirmed deletion. The previous ledger must
still be checked against final provider charges. This one-pilot client
covers only profiling. Use a separately reviewed revision with the same
ledger for other purposes. Reconcile manually after any outage or
ambiguous identity before changing the ledger. A ledger discrepancy
must block all spending.

## G004 single follow-up

The second attempt uses the C1301 offline bundle at 1348cf3. It requires
the first G003 rental in the same ledger, the same evidence directory,
a settled charge greater than zero and a new matching provider read.
Any previous G004 entry blocks another launch. Use the same two actions
as G003. The prior pair of matching usage reports and the two-hour delay
remain mandatory. Reconcile only from the current client so a previous
version cannot miss a later reservation.

Check the sealed bundle on Boat, including negative controls, before use.
The operator also checks its length and SHA-256 before provisioning, then
the remote archive and extracted manifest before any workload runs.
On the Pod run only the offline flight, immediately retrieve checksummed
results even on failure, then delete and check the Pod has vanished.
Both the original controls and a second check of the hardware summary,
viewport and two image headers must pass. A missing driver or a refused
browser configuration is diagnostic evidence only. Never speculatively
retry. Preserve the full charged interval and mark unresolved GPU timing.

## G005 hardware fallback

The lead may try one C1701 bundle from `8d79e13` after the two closed
trials. The previous sections describe the launch history. Only the
newest client may act. It checks all three task, revision and archive
identities in order, as applicable, against the same evidence tree.
Launch requires exactly two previous jobs, two distinct Pod identities,
confirmed deletion and a fresh match for each final charge including
disk, compute and time. G005 consumes the remaining attempt even on a
failed POST. Do not delete, replace or reorder ledger entries.

Use the same launch and reconciliation commands. First run
`python3 -IB ops/test_gpu_pilot.py` and the C1701 CPU controls in Boat.
The operator checks the C1701 tar and manifest against the pinned
digests. Never send the extracted CPU rehearsal directory to the Pod.
The sealed archive lacks both SwiftShader files.

WebGPU has priority. WebGL2 qualifies only after two recognized
adapter refusals, with NVIDIA evidence in the actual flight canvas,
stable GPU process, open NVIDIA control and card devices, draw calls,
and hardware counters rising during both burns. For either backend,
check the exact build, 2560 × 1440 drawing size, isolated page, three
Earth uploads, trusted controls, falling fuel, five rendering phases
and both flight images. Inspect the returned PNGs on the lead side.
Retain a failure summary even on a refusal. Record cold readiness in
milliseconds relative to navigation and distinguish submitted work from
a measured GPU duration. A missing device timer stays unknown.

## G005 outcome · 14 December 2026 UTC

The sealed C1701 hardware run was refused by the inventory check.
The archive and operator log occupied the same directory as the
verified files. The lead preserved the failure summary, terminated
the resource and confirmed deletion. The flight never started.
Keep the G005 reservation until its bill is matched. Do not repeat
the old launch sequence. G006 isolates the transfer and result paths
and must rehearse the actual launch in Boat without credentials.
A successful rehearsal alone does not start a paid job.

## G006 offline transport rehearsal

The transfer envelope holds flight.tgz and run.log. Extract into a new
payload directory under that envelope and run from there. Keep the
unmodified C1701 inventory checks and read only its results-hardware
directory. Preserve a valid refusal summary on failure. Reject a missing,
duplicate, malformed or oversized receipt or incomplete file. The remote
shell reads one extra byte to detect truncation. It accepts up to 1 KiB
for CHECKSUMS and 16 MiB for each named result.

Run the following in a CPU Boat checkout with the sealed G005 archive
already present. The environment variable selects a local file. SSH is
replaced by a local shell for this test. The provider is a fixture.

```sh
TGU_SEALED_ARCHIVE="$HOME/flight-8d79e13.tar.gz" python3 -IB ops/test_gpu_pilot.py -v
```

The expected hardware refusal here is missing-icd. A manifest refusal
means that the deployment layout or its contents are still wrong.
Mocked flight evidence tests transport only. It cannot qualify a device.

The existing ledger permits no fourth launch. After settlement the lead
can use the existing private input method with the audit subcommand
to recheck all three receipts against billing, without writing the
ledger or requesting a rental. Reject a missing or duplicate identity,
a changed charge, an unconfirmed deletion or an exceeded allowance.
Leave credits unused unless a separate supervised trial is authorized.

## G007 · Supervised flight with the G006 transport

This client supersedes earlier launch commands for one supervised
attempt at profiling the same C1701 flight. Only the lead operates
it. Use the same credential on stdin and the same locked ledger.
No interactive account changes. Before starting, run the G006 tests
and CPU refusal in Boat. Verify no outstanding job and reconcile
all three settled bills with `audit`. Confirm prepaid billing, Auto-Pay
off, current [temporary disk rate](https://docs.runpod.io/pods/pricing)
and [lifecycle settings](https://docs.runpod.io/pods/pod-lifecycle).

The action is now
`launch --prepaid-autopay-off --disk-rate-checked --supervised-g007`.
A previous success or any fourth ledger entry prevents launch.
Keep the 720 s provider deadline, 300 s accounting margin, 20 GB
temporary disk and $0.89/h ceiling. With $0.10 per GB per month,
the maximum new reservation is $0.26, within the $2 profiling
allowance and $9.57 lifetime limit. Verify the returned settings
before transfer. Match both Pod ID and generated name immediately
before deletion. Do not touch any other Pod.

An interrupted or refused run still consumes the attempt. Use
`reconcile` for its deletion and final charge. Retain the reservation
until two matching reads at least two hours after deletion, then
run `audit`. Preserve the original results, absence of counters and
any hardware refusals. No provider credentials in Boat or on the Pod.

## M7 and M8 · New supervised work, 16 December 2026

The owner approved supervised offline CUDA baking followed by measured
NVIDIA profiling. A maximum of US$8.00 of new spend is available across
all of these jobs. Also enforce the original US$9.57 lifetime cap including
all prior charges. Reserve at least US$1.50 of live credit for VoxelCraft.
Do not operate or report any unrelated account resources. Plan up to $2
each for the ship and Earth, $1.50 for the disc, $1.50 for hardware timing
and $1 for overhead within that limit. Prefer one short session for the
bakes if this reduces cost. Return any unused credit to the common pool.

The G007 single-run client remains sealed. Audit all four prior entries
before extending the ledger for new work. Rehearse the new lifecycle
checks offline on Boat. Keep the Pi-only controller and key separate.
Recheck prepaid credit, Auto-Pay disabled and live pricing before any
launch. Require a fresh unique name, temporary disk only, explicit UTC
stopAt and NEVER restarts at creation. Recheck identity and settings
before upload. Pull and verify bounded outputs, terminate immediately and
confirm deletion. No secrets or repository transfer to a GPU. Charge
failed jobs against the same ceilings. Only the lead may operate them.
Record the generated data, inputs and provenance before distribution.

## G008 · one supervised bake

Use the reviewed `ops/gpu_bake.py` with the existing ledger and lock.
Rehearse `python3 -IB ops/test_gpu_bake.py` on Boat first, with the
Git objects for 7086fd59. This exercises the execution and export path
using each generator's CPU mode. The SSH input is restricted to six
hash-pinned blobs, one CUDA program and its offline verifier per job.
Use the same operator pipe as the previous jobs. The arguments are
`audit`, `launch --prepaid-autopay-off --disk-rate-checked --supervised-g008`,
and `reconcile`. A single launch attempt consumes the reservation, even
on interruption. Reconcile only from a matching or newer controller.
The session allows at most 12 minutes and 5 minutes of billing margin,
20 GB temporary disk and a reservation of at most US$0.35. A bill must
include the storage and agree across the two-hour settlement interval.
Recheck every downloaded file with its verifier on Boat before use.
Do not make the release depend on a running Pod or a token.

### G008 outcome, December 16, 2026

The supervised launch at 19:09:43 UTC passed the device, toolkit, transfer
and export checks. The RTX 4090 produced three files with a total of
1,998,904 bytes. The temporary Pod was deleted at 19:10:32 UTC.
The lead's first reconciliation retained the $0.26 hold. Compare matching
GPU and storage bills after 21:10:32 UTC before any new launch. The
first four jobs account for $0.053607748239301146 of prior spend.
The local ledger is authoritative. Do not publish provider identifiers.

## December 16 · Settlement and profiling status

G008 settled at 21:10:34 UTC after two matching reads. Compute was
$0.011157633736729622 and storage was zero. The five settled jobs cost
$0.064765381976030768. The owner limited new work to $8.00 within
the lifetime cap and reserved $1.50 of shared credit for another project.

G009 was a separate request to profile the real NVIDIA flight. The
[operation record](https://github.com/BrendanH18/thegreatunknown/blob/feat/ops/working-flight/tasks/ops/g009.md)
and its reviewed controller stay on the coordination branch. The one
request at 21:10:56 UTC returned HTTP 400 without a Pod ID. Repeated
inventory checks found no corresponding Pod. No data was sent. Keep
the $0.26 reservation pending reconciliation. There is no hardware
timing result and no second G009 request is authorised.

## G011 · Autopilot profile, December 18, 2026

The owner allowed a few runs for the autopilot within US$4.00, inside the
lifetime cap. One job ran. It reused the G010 rules: one RTX 4090, 20 GB of
temporary disk, no mounts, a 720 s provider stop, a $0.26 hold and a single
attempt. An Opus 5.5 review first asked for changes to the profiler, then
approved the pinned bytes. The audit before launch matched all prior bills.
The published disk rate was $0.10 per GB per month. The API does not report
Auto-Pay. The flag rests on the owner's confirmation of December 16.

The launch at 08:39:51 UTC passed the device, transfer and export checks.
The Pod's deletion was verified at 08:42:09 UTC. Its results are in the
[autopilot handoff](../tasks/ops/autopilot/HANDOFF.md). The controller,
reviews and raw evidence stay beside the private ledger.

Two matching bills, at 10:42 and 11:06 UTC, settled it at
$0.03312167746480554 for 133 s. Seven paid jobs have now cost
$0.120734100928530095 in all.

## Flight performance · 19 December 2026

The owner allows RunPod for hardware profiling in the performance work
starting from `1d4c8030`. Keep the existing prepaid limits and the other
project's reserve. Only the lead may operate the provider. Compare the
same production routes and graphics settings on one GPU if the billing,
lifecycle, rehearsal and audit checks above can be met.

### G012 · Opening and burn comparison

The lead ran one sealed pair on December 19, 2026. The reviewed package
`2ef2c835` paired `1d4c8030` with `04c408be` on one RTX 4090 at
2560 × 1440. Creation was at 07:14:22 UTC with automatic stop at
07:26:22. Both profiles passed independent result verification,
including the Observatory stage. Deletion was verified at 07:16:43.
The first positive bill covered only 104.064 seconds. Reads at 09:16
and 09:17 UTC agreed on 135.714 seconds and $0.033782997517846525,
including $0.00023148150648921728 in disk charges. The eight settled
jobs cost $0.154517098446376620 in total.

### G013 · Flight after queue and frame changes

The lead ran one independently approved comparison of `1d4c8030`
and `c9b0e492`. The SHA-256 prefixes are `26d26cc1` for the archive
and `3863bc3f` for its manifest. The earlier packages for `d870691f` and
`a21004c4` were never sent. The audit matched all eight earlier
charges and the G009 refusal. The live balance was prepaid. The
Auto-Pay check relies on the owner's December 16 confirmation, as
the balance API still omits this field.

The [temporary disk rate](https://docs.runpod.io/pods/pricing) was
$0.10 per GB per month. One RTX 4090 at $0.89 per hour was confirmed
at 09:17:26 UTC with a 20 GB temporary disk, no mounts, no restarts,
a $0.26 reservation and automatic stop at 09:29:26 UTC. The lead
exported both runs and verified deletion at 09:19:38 UTC. Itemized
reads at 10:21 and 11:19 UTC agreed on 127.000 seconds and
$0.031397223472595215, all for compute. The second read was more
than two hours after verified deletion. G012 and G013 together cost
$0.065180220990441740. The follow-up audit matched all nine paid
jobs and the G009 refusal. Lifetime spending was $0.185914321918971835.
Both performance reservations are settled.

### G014 · Orbital light

The lead compared `5b9eecbe` and `f92ccd5c` with one reviewed
observer. The first archive stayed offline. The second, SHA-256
prefix `e0dd551e` with manifest `066ec1b6`, passed independent
reproduction and both software rehearsals before launch. The
prepaid audit matched the nine earlier jobs and the G009 refusal.
The owner's December 16 Auto-Pay confirmation still applies.

The single RTX 4090 was created at 22:41:14 UTC on December 19 with
automatic stop at 22:53:14, $0.89 per hour, a 20 GB temporary disk,
no mounts and no restarts. Both sites completed flight and Observatory
checks. The lead retrieved the exports and verified deletion at
22:43:40 UTC. Itemized reads at 00:05 and 00:43 UTC on December 20
agreed on 141.325 seconds and $0.03493868187069893, all compute.
The second read was more than two hours after verified deletion.
The $0.26 reservation is settled. A fresh audit matched all ten
paid jobs and the G009 refusal, for lifetime spending of
$0.220853003789670765. See the [measured comparison](../tasks/ops/orbital-light/results/HARDWARE.md).
