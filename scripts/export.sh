#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p .cache public
export TMPDIR="$PWD/.cache"
# Optional, untracked: machine paths (BLENDER, RIG_DIR).
if [ -f scripts/paths.local ]; then . scripts/paths.local; fi
B=${BLENDER:-blender}
S=${SOURCE:-${RIG_DIR:-.}/_claude_David_Rig_05.blend}
"$B" -b --factory-startup -noaudio --disable-autoexec "$S" --python-exit-code 1 -P scripts/export.py
node scripts/pack.mjs
node scripts/check-glb.mjs || true
