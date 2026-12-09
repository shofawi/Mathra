#!/usr/bin/env bash
# Unified strict verification gate for Mathra.
# Runs Rust unit + PBT + hardening + adversarial + IPC tests,
# Python 351-check Differential Oracle, Frontend unit/SVG/WCAG tests,
# TypeScript/Vite build, and optional headless Chromium UI smoke benchmark.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

FAST_MODE=0
if [[ "${1:-}" == "--fast" ]]; then
  FAST_MODE=1
fi

echo "=== [1/6] Rust mathra-core unit, PBT, step-consistency, metamorphic & adversarial tests ==="
cargo test -p mathra-core --offline

echo ""
echo "=== [2/6] Tauri IPC contract tests ==="
cargo test -p mathra-app --lib ipc_contract_tests --offline

echo ""
echo "=== [3/6] Independent Python Differential Oracle (583 cross-checks, 13 domains) ==="
python3 scripts/verify_differential_oracle.py

echo ""
echo "=== [4/6] Frontend Unit, Strict SVG XML & 360-deg WCAG Contrast tests ==="
npm --prefix app run test:unit

echo ""
echo "=== [5/6] TypeScript typecheck & Vite production build ==="
npm --prefix app run build

if [[ "$FAST_MODE" -eq 0 ]]; then
  echo ""
  echo "=== [6/6] Headless Chromium UI Smoke & Performance Benchmark ==="
  npm --prefix app run smoke
else
  echo ""
  echo "=== [6/6] Skipped browser smoke test (--fast mode) ==="
fi

echo ""
echo "ALL MATHRA STRICT VERIFICATION GATES PASSED."
