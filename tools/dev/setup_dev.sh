#!/usr/bin/env bash
# Builds the stats data a test run needs, the same way the nightly workflow does. ~10-20 minutes.
#   bash tools/dev/setup_dev.sh   → data in /home/claude/nfl/data, symlinked as ./data for browser tests
set -euo pipefail
cd "$(dirname "$0")/../.."
pip install -q --break-system-packages pandas pyarrow >/dev/null 2>&1 || pip install -q pandas pyarrow
mkdir -p /home/claude/nfl
python3 tools/build_data.py --out /home/claude/nfl/data --cache /home/claude/nfl/cache 2>&1 | tail -5
echo "data ready: $(ls /home/claude/nfl/data | tr '\n' ' ')"
