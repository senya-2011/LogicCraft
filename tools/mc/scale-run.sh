#!/bin/bash
# runs build/mc-probe-nl-scale.mjs (PLACE=grid) on each netlist with a time limit; JSON + peak memory in build/scale/<name>.log
#   [PFOPTS='{"gridSlot":6}' TAG=s6] tools/mc/scale-run.sh <limit-seconds> build/mc-nl/a.json build/mc-nl/b.json ...
cd "$(dirname "$0")/../.." || exit 1
mkdir -p build/scale
lim=$1
shift
for f in "$@"; do
  n=$(basename "$f" .json)
  log=build/scale/$n${TAG:+.$TAG}.log
  echo "start $(date +%T) load $(sysctl -n vm.loadavg)" >"$log"
  PLACE=grid /usr/bin/time -l perl -e 'alarm shift; exec @ARGV' "$lim" node --max-old-space-size=16384 build/mc-probe-nl-scale.mjs "$f" >>"$log" 2>&1
  echo "exit $? end $(date +%T) load $(sysctl -n vm.loadavg)" >>"$log"
done
