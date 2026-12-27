#!/bin/sh
# Runs every test file at the same time, each with its own time limit in seconds.
cd "$(dirname "$0")/.." || exit 1
out=$(mktemp -d); fail=0
for f in test/*.test.mjs; do n=$(basename "$f" .test.mjs); ( perl -e 'alarm shift; exec @ARGV' "${LIMIT:-120}" node --test "$f" > "$out/$n" 2>&1; echo $? > "$out/$n.code" ) & done
wait
for c in "$out"/*.code; do n=$(basename "$c" .code)
  printf '%-10s %s passed, %s failed%s\n' "$n" "$(grep -E '^# pass' "$out/$n" | tr -dc 0-9)" "$(grep -E '^# fail' "$out/$n" | tr -dc 0-9)" "$([ "$(cat "$c")" -gt 128 ] && echo ' (stopped at the time limit)')"
  [ "$(cat "$c")" = 0 ] || { fail=1; grep -E "^not ok|^ +(error|expected|actual|operator):|^ +[+-] |AssertionError|Error:" "$out/$n" | head -40; }
done
rm -r "$out"; exit $fail
