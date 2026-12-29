#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
mode="${1:-}"
if (( $# )); then shift; fi
case "$mode" in
  web) if (( $# )); then echo 'Use pnpm check:all for Playwright options' >&2; exit 2; fi ;;
  all) ;;
  *) echo 'Usage: check_web_quality.sh web|all [Playwright options]' >&2; exit 2 ;;
esac

if ! command -v rg >/dev/null; then
  echo 'Install ripgrep to run the source checks.' >&2
  exit 1
fi

pnpm lint:emoji
pnpm lint:web-surface
pnpm exec eslint apps/web/src e2e playwright.config.ts stylelint.config.mjs --no-fix --max-warnings=0
pnpm lint:css
pnpm --dir apps/web check-types
pnpm exec tsc -p e2e
pnpm --dir apps/web test

if [[ "$mode" == all ]]; then
  if [[ -n "${RUST_WORKSPACE:-}${DAENEXT_ROOT:-}" ]]; then
    pnpm check:protocol-fixtures
  else
    echo 'Skipping protocol fixtures. Set RUST_WORKSPACE or DAENEXT_ROOT to include them.'
  fi
  VITE_MOCK_MODE=false pnpm build
  pnpm exec playwright test "$@"
fi
