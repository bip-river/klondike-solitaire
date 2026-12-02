#!/bin/sh
# Prove a change leaves the game behaving exactly as before.
# Plays the same seeded scenarios against a git revision (default: origin/main) and against your working
# folder (or another revision, given as AFTER=<revision>), then compares the two traces.
# Exit code 0 means every shared scenario matched byte for byte.
#
# Usage: tools/equivalence/check.sh [base-revision] [scenario-name-filter]
#        AFTER=HEAD tools/equivalence/check.sh origin/main
set -eu
BASE=${1:-origin/main}
FILTER=${2:-}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(git -C "$HERE" rev-parse --show-toplevel)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/before" "$WORK/after"
git -C "$ROOT" archive "$BASE" | tar -x -C "$WORK/before"
if [ -n "${AFTER:-}" ]; then
  git -C "$ROOT" archive "$AFTER" | tar -x -C "$WORK/after"
  AFTER_NAME=$AFTER
else
  # Snapshot the working folder first, so edits made while this runs can't leak into the comparison.
  (cd "$ROOT" && tar --exclude=.git -cf - .) | tar -x -C "$WORK/after"
  AFTER_NAME="working folder"
fi
echo "Before: $BASE"
node "$HERE/run.js" "$WORK/before" "$WORK/before.json" $FILTER
echo "After: $AFTER_NAME"
node "$HERE/run.js" "$WORK/after" "$WORK/after.json" $FILTER
node "$HERE/compare.js" "$WORK/before.json" "$WORK/after.json"
