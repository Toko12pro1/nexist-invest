#!/usr/bin/env bash
# Runs every pgTAP file in supabase/tests with plain psql and turns each failure
# into a GitHub annotation titled with the test file:
#   * every "not ok" line, with pgTAP's "# have / want" diagnostics underneath it;
#   * every SQL ERROR (a broken test or an exception nobody expected);
#   * a file that stopped before finish() (no "1..N" plan line).
# `supabase test db` runs the same files through pg_prove, but its summary does
# not show the failing lines; this script does. Exits 1 if anything failed.
#
# Needs DB_URL (postgresql://...) pointing at the local database.

set -uo pipefail
: "${DB_URL:?set DB_URL to the local database URL}"

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
. "$here/lib.sh"
cd "$root"

if ! psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c 'create extension if not exists pgtap with schema extensions'; then
  annotate "pgTAP" "could not create the pgtap extension"
  annotate_flush
  exit 1
fi

files=0
tests=0
failed_tests=0
failed_files=0

for file in supabase/tests/*.sql; do
  files=$((files + 1))
  output=$(psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 -f "$file" 2>&1)
  rc=$?

  echo "::group::$file"
  printf '%s\n' "$output"
  echo "::endgroup::"

  file_failed=0
  pending=""
  saw_plan=0

  flush_pending() {
    if [ -n "$pending" ]; then
      annotate "$file" "$pending"
      pending=""
    fi
  }

  while IFS= read -r line; do
    case "$line" in
      "not ok "*)
        flush_pending
        pending=$line
        tests=$((tests + 1))
        failed_tests=$((failed_tests + 1))
        file_failed=1
        ;;
      "ok "*)
        flush_pending
        tests=$((tests + 1))
        ;;
      "1.."*)
        flush_pending
        saw_plan=1
        ;;
      "#"*)
        if [ -n "$pending" ]; then pending+=$'\n'"$line"; fi
        ;;
      *"ERROR:"*|*"FATAL:"*|*"psql: error"*)
        flush_pending
        annotate "$file" "$line"
        file_failed=1
        ;;
    esac
  done <<< "$output"
  flush_pending

  if [ "$rc" -ne 0 ] && [ "$file_failed" -eq 0 ]; then
    annotate "$file" "psql exited with code $rc"
    file_failed=1
  fi
  if [ "$saw_plan" -eq 0 ]; then
    annotate "$file" "the file stopped before select * from finish(): no plan line, so the tests after the stop never ran"
    file_failed=1
  fi
  if [ "$file_failed" -ne 0 ]; then
    failed_files=$((failed_files + 1))
    echo "FAILED: $file"
  else
    echo "passed: $file"
  fi
done

echo
echo "pgTAP: $files files, $tests tests, $failed_tests failed tests, $failed_files failed files"
annotate_flush

if [ "$files" -eq 0 ]; then
  annotate "pgTAP" "no test files found in supabase/tests"
  annotate_flush
  exit 1
fi
[ "$failed_files" -eq 0 ]
