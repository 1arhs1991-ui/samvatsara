#!/usr/bin/env bash
set -euo pipefail

# Optional helper to vendor Astronomy Engine locally so the PWA works 100% offline
# on the very first load with zero CDN requests.
mkdir -p "$(dirname "$0")/../vendor"
curl -fsSL \
  "https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js" \
  -o "$(dirname "$0")/../vendor/astronomy.browser.min.js"

echo "Saved vendor/astronomy.browser.min.js ($(wc -c < "$(dirname "$0")/../vendor/astronomy.browser.min.js") bytes)"
