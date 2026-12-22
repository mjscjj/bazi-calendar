#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
node_modules/.bin/capacitor-assets generate --ios --logoSplashScale 0.375 \
    --iconBackgroundColor '#FBF4EA' --iconBackgroundColorDark '#FBF4EA' \
    --splashBackgroundColor '#FBF4EA' --splashBackgroundColorDark '#FBF4EA'
# Keep the generated 384 px mark, not the 2732 px canvas. UIKit draws the
# background and positions the same 128 pt image on every screen size.
for scale in 1 2 3; do
    for file in ios/App/App/Assets.xcassets/Splash.imageset/Default@"${scale}"x~universal~anyany*.png; do
        sips --cropToHeightWidth 384 384 "$file" >/dev/null
        sips --resampleHeightWidth "$((128 * scale))" "$((128 * scale))" "$file" >/dev/null
    done
done
node round-splash.mjs
