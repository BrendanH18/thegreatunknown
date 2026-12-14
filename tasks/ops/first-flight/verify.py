"""Check release inputs from a full repository on Boat. No network access."""
import csv
from functools import lru_cache
from pathlib import Path
import subprocess


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


@lru_cache(None)
def tree(revision):
    rows = git("ls-tree", "-r", revision).splitlines()
    return {s.split("\t", 1)[1]: tuple(s.split("\t", 1)[0].split()) for s in rows}


base = "f6d9bfb213dbab7b6f0f0472a0d0870893197772"
git("merge-base", "--is-ancestor", base, "HEAD")
before, current = tree(base), tree("HEAD")
deleted = set(before) - set(current)
if deleted:
    raise ValueError(("removed from base", sorted(deleted)))
manifest = Path(__file__).with_name("sources.tsv")
with manifest.open(encoding="utf-8") as source:
    supplied = list(csv.DictReader(source, delimiter="\t"))
seen = set()
for row in supplied:
    path, rev, blob = row["path"], row["revision"], row["blob"]
    if path in seen or not blob or len(rev) != 40:
        raise ValueError(("duplicate or incomplete row", row))
    if current.get(path) != tree(rev).get(path) or current[path][1:] != ("blob", blob):
        raise ValueError(("source mismatch", row))
    seen.add(path)
integration = {
    "src/flight/view.ts",
    "PLAN.md", "PROGRESS.md", "INTERFACES.md", "DECISIONS.md", "README.md",
    "reviews/LOG.md", "reviews/QUEUE.md", "reviews/requests/I111.md",
    "ops/SANDBOXES.md", "tasks/ops/first-flight.md",
    "tasks/ops/first-flight/sources.tsv", "tasks/ops/first-flight/verify.py",
    "tasks/ops/first-flight/HANDOFF.md",
}
changed = {key for key in current if current[key] != before.get(key)}
if changed - integration != seen:
    raise ValueError(("unmapped changes", sorted((changed - integration) ^ seen)))
print(f"{len(seen)} exact source blobs, no removals")
print("Review these integration changes independently")
print("\n".join(sorted(integration & changed)))
print(git("diff", "3cf1cc6", "HEAD", "--", "src/flight/view.ts"))
