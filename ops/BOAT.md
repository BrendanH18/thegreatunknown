# Boat quick reference

Verified on pi5 (Linux aarch64), Boat 1.0.151 and Claude Code 2.1.346.
See the [quickstart](https://docs.boat.dev/quickstart) and
[CLI reference](https://docs.boat.dev/cli-reference). Use IDs from
`boat list --label project=tgu` in scripts. Names are labels for humans.
Redirected CLI output defaults to JSON. Do not copy tokens or desktop links
into this repository.

```sh
boat status --check
boat limits --all
boat list --label project=tgu
boat new --name tgu-base --label project=tgu --no-env --ttl 1800
boat exec "$id" --timeout 600 --stream 'cd ~/tgu && git rev-parse HEAD'
boat ssh "$id" 'git --version'
boat scp -r "$id":/home/user/captures/ "artifacts/$stream/$task/"
boat stop "$id" --exact
boat snapshot latest "$id"
boat fork "$base" --no-env --keep-files --label project=tgu --ttl 1800 --wait
boat exec "$id" 'rm -f ~/.ssh/tgu_write ~/.ssh/tgu_write.pub && test ! -e ~/.ssh/tgu_write'
boat rename "$id" "tgu-run-$stream"
boat info "$id"
boat extend "$id" --ttl 1200
boat resume "$id" --ttl 1800
boat exec "$id" --detach 'cd ~/tgu && pnpm run preview'
boat exec "$id" --status "$pid"
boat host "$id" 4173 --public --title thegreatunknown
boat desktop "$id"
boat exec "$id" --kill "$pid"
boat stop "$id"
boat delete "$retired_id" --yes
boat ci --repo BrendanH18/thegreatunknown
```

Only the base starts fresh. Use the stopped snapshot for forks. A normal
stop keeps files for 14 days. Keep the base private, with no account
environment or AI login. Keep only the project SSH identity. Stop or delete
finished forks immediately. Check the integration snapshot before risky
changes. A resumed disk needs its service restarted. Host only the static
production output. Check COOP, COEP and crossOriginIsolated over HTTPS.

In a new sandbox lacking Socket Firewall, first use `npm install -g sfw`.
Run `sfw pnpm install --frozen-lockfile` inside Boat. Wrap other package
fetches at the point of execution. A firewall failure stops that install.

The Pi reviewer uses Claude Code. The local CLI equivalent of the Fable
session configuration is `claude --model claude-fable-5-2 --effort high
--print`. The T3 Claude provider uses the same model ID and effort. Reviewers
read the isolated checkout and run commands only in their review fork.

## Base recipe

Use the VM's Node 24, pnpm, Bun, git, rustc and ffmpeg. After bootstrap,
provision with the following commands in the VM.

```sh
sfw npm install -g playwright@1.66.0 typescript@7.0.2
sfw playwright install --with-deps chromium webkit firefox
command -v google-chrome || sfw playwright install chrome
sfw playwright install msedge
sfw rustup target add wasm32-unknown-unknown
sfw cargo install wasm-pack --version 0.15.1 --locked --jobs 3
ln -s "$HOME/.cargo/bin/wasm-pack" "$HOME/.local/bin/wasm-pack"
```

[Socket Firewall Free](https://docs.socket.dev/docs/socket-firewall-free)
covers npm, pnpm and Cargo public registry traffic. Browser CDNs, OS packages
including the Microsoft repository, and rustup toolchain downloads are outside
that coverage even with the wrapper. Generate an Ed25519 project key inside
the private VM, pin the [published GitHub host key](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints)
and register only the public half for read-only fetches. Keep a separate,
encrypted write identity on the stopped base only. The unlock secret stays
on the Pi. Remove that encrypted identity immediately on every fork, before
any review, workload or hosting. Never share snapshots. Retire both key
registrations with the project. Before public hosting isolate the static
output from all credentials, processes and repository files.

Use `NODE_PATH="$(npm root -g)" node ops/probe.cjs` in the VM for WebGL2
readback. For explicit software WebGPU testing on a trustworthy origin
use Chromium with `--enable-unsafe-webgpu --enable-features=Vulkan
--use-webgpu-adapter=swiftshader`. Check the actual backend and pixels.
Never report software-adapter timings as native GPU measurements.
