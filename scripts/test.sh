#!/usr/bin/env bash
# Full test run from a clean database.
#
# The suites mutate seeded data — items get claimed and recovered — so they are
# only meaningful against a fresh fixture. PGlite also allows one process at a
# time, which is why the server is stopped before the reset and started after.
set -euo pipefail
cd "$(dirname "$0")/.."

cleanup() { pkill -f "next start" 2>/dev/null || true; }
trap cleanup EXIT
cleanup
sleep 1

echo "==> pure checks"
npx tsx scripts/risk.ts

echo "==> resetting database"
npx tsx scripts/reset.ts
npx tsx scripts/push.ts
npx tsx scripts/seed.ts

echo "==> building"
npx next build >/dev/null

echo "==> starting server"
npx next start -p 3000 > /tmp/stray-test-server.log 2>&1 &
for _ in $(seq 1 40); do
  curl -s -o /dev/null http://localhost:3000/ 2>/dev/null && break
  sleep 1
done

fail=0
for suite in e2e e2e2 e2e3 e2e5 e2e6; do
  echo
  echo "==> $suite"
  npx tsx "scripts/$suite.ts" || fail=1
done

# The time-based suite talks to the database directly, so the server has to let
# go of it first (PGlite is single-process).
echo
echo "==> e2e4 (server stopped)"
cleanup
sleep 1
npx tsx scripts/e2e4.ts || fail=1

echo
if [ "$fail" -eq 0 ]; then echo "ALL SUITES PASSED"; else echo "SUITES FAILED"; fi
exit "$fail"
