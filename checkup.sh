#!/usr/bin/env bash
# All checks for the site: generated files are current, data is valid, JS parses,
# and commit identity follows the repository rule.
set -euo pipefail
cd "$(dirname "$0")"

REQUIRED_EMAIL="kurage@superfastjellyfish.org"

uv run build.py --check
shasum -a 256 --check --quiet js/vendor/SHA256SUMS
uv run --with pytest --with numpy --with 'markdown>=3.6' pytest -q tests
for file in js/*.js server/*.mjs; do
  node --check "$file"
done

node --test tests/contact.test.mjs

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  local_email="$(git config --get user.email || true)"
  hooks_path="$(git config --get core.hooksPath || true)"
  if [[ "$local_email" != "$REQUIRED_EMAIL" ]]; then
    echo "error: git user.email is '${local_email:-unset}', expected '$REQUIRED_EMAIL' (run: git config user.email '$REQUIRED_EMAIL')" >&2
    exit 1
  fi
  if [[ "$hooks_path" != ".githooks" ]]; then
    echo "error: git core.hooksPath is '${hooks_path:-unset}', expected '.githooks' (run: git config core.hooksPath .githooks)" >&2
    exit 1
  fi
  if git rev-parse --verify HEAD >/dev/null 2>&1; then
    # GitHub Pages wrote this one CNAME delete/recreate pair on main as Mark.
    # Match complete object IDs so no new commit can inherit the exception.
    bad_commits="$(git log --format=$'%H\t%ae\t%ce' | awk -F'\t' -v req="$REQUIRED_EMAIL" '
      $1 == "6c9c3066113492044ac4b9541a2a7d86a3f26838" { next }
      $1 == "e1df5f9a869e4467c821b431e7416fe4731ed2f9" { next }
      $2 != req || ($3 != req && $3 != "noreply@github.com")')"
    if [[ -n "$bad_commits" ]]; then
      echo "error: found commits not authored as <$REQUIRED_EMAIL>:" >&2
      echo "$bad_commits" >&2
      exit 1
    fi
  fi
fi

echo "checkup: ok"
