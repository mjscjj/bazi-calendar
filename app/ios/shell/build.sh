#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
: "${SIM:?set SIM to the iOS simulator UDID}"
python3 variants.py
for region in us cn; do
    project=ios
    if [[ "$region" == cn ]]; then project=ios-cn; fi
    out="$PWD/../build/$region"
    xcodebuild -project "$project/App/App.xcodeproj" -scheme App -configuration Release -destination "id=$SIM" -derivedDataPath "$out" build > "../logs/$region.log" 2>&1 || { tail -40 "../logs/$region.log"; exit 1; }
    python3 check.py "$out/Build/Products/Release-iphonesimulator/App.app"
done
for region in us cn; do
    xcrun simctl install "$SIM" "../build/$region/Build/Products/Release-iphonesimulator/App.app"
done
