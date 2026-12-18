#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${SIM:?Set SIM to a dedicated iOS simulator UDID}"
mkdir -p logs evidence
xcodebuild -project tests/storekit/StoreKitHarness.xcodeproj -scheme StoreKitHarness \
    -destination "id=$SIM" -derivedDataPath build/storekit \
    -resultBundlePath "evidence/storekit-$(date +%s).xcresult" \
    ARCHS=arm64 ONLY_ACTIVE_ARCH=YES -parallel-testing-enabled NO test > logs/storekit.log 2>&1
