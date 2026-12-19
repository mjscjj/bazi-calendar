#!/bin/bash
# Run on a booted iPhone simulator. No files are added to the Release targets.
set -euo pipefail
: "${SIM:?set SIM to a booted simulator UDID}"
cd "$(dirname "$0")/../.."
src=shell/ios/App/FlowDayWidget
out=../../design/widget-renders
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
app=$tmp/Render.app
id=zone.mindflow.flowday.localrender
mkdir -p "$app" "$out"
cp -R "$src"/{Art,pillars.json,Nunito.ttf} "$app/"
plutil -create xml1 "$app/Info.plist"
for pair in "CFBundleIdentifier $id" 'CFBundleExecutable Render' 'CFBundleName Render' 'CFBundlePackageType APPL' 'CFBundleVersion 1' 'CFBundleShortVersionString 1.0'; do
    plutil -insert "${pair%% *}" -string "${pair#* }" "$app/Info.plist"
done
plutil -insert UIAppFonts -json '["Nunito.ttf"]' "$app/Info.plist"
plutil -insert UILaunchScreen -json '{}' "$app/Info.plist"
for lang in en zh; do
    curl -fsS https://flowday.mindflow.zone/api/us/widget-data -H 'content-type: application/json' \
        -d '{"birth":{"date":"1992-03-14","cal":"solar"},"tz":"America/New_York","lang":"'"$lang"'"}' > "$app/$lang.json"
done
# WidgetKit supplies read-only family and background values in its host.
# Inject the family in the temporary copy and paint the backdrop in Render.swift.
sed -e '/^@main$/d' -e 's/@Environment(\\.widgetFamily) private var family/var family: WidgetFamily = .systemSmall/' \
    -e 's/containerBackground(for: .widget) { dark ? FD.paperDark : FD.paper }/self.background(dark ? FD.paperDark : FD.paper)/' \
    -e '/\.containerBackground(for: .widget) { Color.clear }/d' \
    "$src/FlowDayWidget.swift" > "$tmp/Views.swift"
xcrun --sdk iphonesimulator swiftc -target arm64-apple-ios18.0-simulator \
    -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" \
    "$src/WidgetData.swift" "$tmp/Views.swift" tests/widget-render/Render.swift -o "$app/Render"
codesign -s - "$app"
xcrun simctl install "$SIM" "$app"
docs="$(xcrun simctl get_app_container "$SIM" "$id" data)/Documents"
for lang in en zh; do
    SIMCTL_CHILD_TZ=America/New_York xcrun simctl launch --console "$SIM" "$id" -AppleLanguages "($lang)"
    files=("$docs/$lang-"*.png)
    [[ ${#files[@]} == 18 ]]
    cp "${files[@]}" "$out/"
done
xcrun simctl uninstall "$SIM" "$id"
