#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p .cache public
export TMPDIR="$PWD/.cache"
B=${BLENDER:-/Volumes/Workspace/Applications/Blender.app/Contents/MacOS/Blender}
S=${SOURCE:-/Volumes/Workspace/Blender/Human/Night_Pilot_2026-12-11/_claude_David_Rig_05.blend}
"$B" -b --factory-startup -noaudio --disable-autoexec "$S" --python-exit-code 1 -P scripts/export.py
node scripts/pack.mjs
node scripts/check-glb.mjs || true
