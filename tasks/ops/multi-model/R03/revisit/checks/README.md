# V03 recheck replay

The helpers are plain text to keep them outside the project's test discovery. They use the game's Vitest fixtures, replace display and storage for the module runs and load the local star catalogue. The steering inputs are scripted. Use an isolated Boat copy at `~/tgu` with the candidate, project dependencies and the `6950336a` source in `~/prior` alongside it. The scripts use the Boat home directory `/home/user`.

From the candidate root, with these files available, prepare the temporary test directory and generate the independent estimates.

```sh
checks=tasks/ops/multi-model/R03/revisit/checks
mkdir -p v03 ~/recheck
cp "$checks/check.ts.txt" v03/check.ts
cp "$checks/remote.ts.txt" v03/remote.ts
cp "$checks/study.test.ts.txt" v03/study.test.ts
for group in flight approach return tilt
do
  cat "$checks/common.txt" "$checks/$group.txt" > "v03/$group.test.ts"
done
pnpm exec vitest run --config v03/check.ts v03/study.test.ts
```

For the following runs, the named seed and body correspond to the generated `start` system. A zero-based body index of `p1` means World 2. The approach rows take a style, extra hover seconds, optional delay at Cut and optional latitude. The stock upgrade case stages the starting wallet. The return helper retains the first two jumps and transfer on 10 and 263. Other seeds stop after service.

```sh
FLY=291:p3:normal:15,291:p3:stockup:0,2:p1:normal:0,43:p1:normal:0,126:p1:normal:0,149:p1:normal:0,149:p4:normal:0 pnpm exec vitest run --config v03/check.ts v03/approach.test.ts
FLY=10:p1:normal:0:.5,263:p1:normal:0:.5 DAY=0 pnpm exec vitest run --config v03/check.ts v03/return.test.ts
FLY=263:p1:normal:0:.5 DAY=360 pnpm exec vitest run --config v03/check.ts v03/return.test.ts
pnpm exec vitest run --config v03/check.ts v03/tilt.test.ts
LEG=28:p5:0:3:sb:0,22:p2:0:3:paid:0,37:p1:0:3:paid:0,52:p6:0:3:sb:0 pnpm exec vitest run --config v03/check.ts v03/flight.test.ts
```

The last helper takes seed, body, starting longitude, engine level, mode and cut speed. Zero picks an apoapsis about 2.4 km above the terrain bound. The orbital sample starts at 21 km. I also tried an explicit 390 m/s cut on seed 28 and ran separate 60 km trials. The helper rehearses the braking trajectory over local terrain. It can stop early on a bad site or insufficient fuel. **Count only lines with “Report filed”**. A completed Vitest invocation alone does not indicate a successful flight.

In [hidden.csv](hidden.csv) the first 40 rows by random rank in each mode are the sample. Three fuel columns are optimistic model outputs after braking, upon reaching service, and after a manual ascent, with blank cells where the model found no positive margin. Only Sandbox credits a free refill. The final columns record the actual 21 km trials. “Unconfirmed” includes failures to find safe pads. “Untested” means the independent estimate did not select the world for a flight.
