#!/bin/bash
# Rebuild the sculpted copy. The approved source is only read; output must start with _claude_.
set -eu
cd "$(dirname "$0")/.."
mkdir -p .cache; export TMPDIR="$PWD/.cache"
# Optional, untracked: machine paths (BLENDER, RIG_DIR).
if [ -f scripts/paths.local ]; then . scripts/paths.local; fi
B=${BLENDER:-blender}
D=${RIG_DIR:-.}
"$B" -b --factory-startup -noaudio --disable-autoexec "${SOURCE:-$D/David_Rig_04.blend}" --python-exit-code 1 -P scripts/sculpt/build.py -- "${SCULPT:-$D/_claude_David_Rig_05.blend}" "$@"
