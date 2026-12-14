import { readFileSync } from 'node:fs'

// F012 job 151239460737. Only accept an index mismatch during apt update,
// before package installation. Any other output (including sfw) fails closed.
const lines = readFileSync(process.argv[2]!, 'utf8').split(/\r?\n/)
const mismatch =
  /^E: Failed to fetch https:\/\/packages\.sury\.org\/php\/dists\/noble\/main\/binary-amd64\/Packages\.xz\s+File has unexpected size \(\d+ != \d+\)\. Mirror sync in progress\?(?: \[IP: [\da-f:.]+ \d+\])?$/
const expected = [
  /^Installing dependencies\.\.\.$/,
  /^Switching to root user to install dependencies\.\.\.$/,
  /^(Get|Hit):\d+ \S+ .+$/,
  /^Err:\d+ https:\/\/packages\.sury\.org\/php noble\/main amd64 Packages$/,
  /^File has unexpected size \(\d+ != \d+\)\. Mirror sync in progress\?(?: \[IP: [\da-f:.]+ \d+\])?$/,
  /^Hashes of expected file:$/,
  /^- (Filesize|SHA256|SHA1|MD5Sum):[\da-f]+( \[weak\])?$/,
  /^Release file created at: .+$/,
  /^Fetched [\d,.]+ [kMG]?B in .+$/,
  /^Reading package lists\.\.\.$/,
  /^E: Some index files failed to download\. They have been ignored, or old ones used instead\.$/,
  /^Failed to install browsers$/,
  /^Error: Installation process exited with code: 100$/,
  mismatch,
]
if (
  !lines.includes('Installing dependencies...') ||
  lines.some((line) => /sfw|firewall/i.test(line)) ||
  lines.filter((line) => mismatch.test(line)).length !== 1 ||
  !lines.includes('Error: Installation process exited with code: 100') ||
  lines.some((line) => line.trim() && !expected.some((pattern) => pattern.test(line.trim())))
)
  process.exitCode = 1
