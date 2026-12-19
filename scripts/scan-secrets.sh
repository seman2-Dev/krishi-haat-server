#!/usr/bin/env bash
# Heuristic secret scan of the working tree AND full git history. Fails (exit 1) on a hit.
# Not a replacement for a dedicated scanner, but catches the common key shapes and committed .env files.
set -u
cd "$(dirname "$0")/.."
PATTERN='(AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|ghp_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{40,}|sk-[A-Za-z0-9]{32,}|xox[baprs]-[0-9A-Za-z-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|mongodb(\+srv)?://[^[:space:]:@/]+:[^[:space:]@]+@|(SECRET|PASSWORD|API_KEY|TOKEN|STORE_PASSWORD)[A-Z_]*[[:space:]]*[=:][[:space:]]*["'"'"']?[A-Za-z0-9+/_-]{16,})'
fail=0
ALLOW="scripts/secret-scan-allowlist.txt"
# filter: drop hits that contain an allow-listed fake string
filter() { grep -v -F -f <(grep -v '^#' "$ALLOW" | grep -v '^$') ; }
echo "== working tree =="
if grep -rEn --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude=package-lock.json --exclude=scan-secrets.sh --exclude=secret-scan-allowlist.txt "$PATTERN" . | filter ; then fail=1; fi
echo "== tracked/committed .env or key files (history) =="
if git log --all --name-only --pretty=format: | grep -Ev '^$' | sort -u | grep -E '(^|/)\.env($|\.)|\.pem$|\.key$' | grep -v '\.env\.example$'; then fail=1; fi
echo "== git history content =="
if git log --all -p --no-color -- . ':(exclude)package-lock.json' ':(exclude)scripts/scan-secrets.sh' ':(exclude)scripts/secret-scan-allowlist.txt' | grep -En "$PATTERN" | filter ; then fail=1; fi
if [ "$fail" -ne 0 ]; then echo "SECRET SCAN: FAILED"; exit 1; fi
echo "SECRET SCAN: clean"
