# I110 · Orbital foundations

Base 9fe8ed8. The first merge takes A006, including A005. The only
conflicts were records. The M0 operations list and progress text fully
contain the earlier snapshots. Keep M0's newer queue and log, then add
the outstanding verdicts. The next two merges have no manual resolution.

| Approved input | Source |
| --- | --- |
| A005 and A006 contracts and cards | 2e94863 and c3f3c33 |
| C101 clock, frames, independent streams | e89cdc3 |
| C103 J2000 model and sidereal fit | 0064c69 |
| C104 propagation and diagnostics | ebe33e5 |
| C204 ephemeris | 5774aba |
| C201 controls | 4a062e4 |
| C102 precision viewport | 5822a32 |
| C106 thrust | a862cfd |
| C107 survey and persistence | 0b5ff32 |
| C109 sound | 4c65070 |

After the standard gates in the review request, run the following in Boat.

```sh
python3 -B src/physics/oracle.py
node --expose-gc src/physics/ephemeris.probe.mjs
node src/core/controls.probe.mjs
node src/render/probe.mjs
node src/render/precision/probe.mjs
node src/game/probe.mjs
node src/audio/probe.mjs
node tests/host-https.ts --local
```

Retain the log in artifacts/ops/foundation and captures from the probes.
The entry still requests the empty scene. The rendering module now contains
the precision path, so compare the pixels and lifecycle. Do not expect its
chunk hash to match M0. No distribution of Earth, catalogue or WASM files.
The public preview stays at its reviewed version until a flight release.

This is a component integration. It does not connect the stepper, cutoff
timing, controller, diagnostics, charts or terrain. No M1 claim. The input
and orbit probes do not test physical controllers or native Apple GPUs.
