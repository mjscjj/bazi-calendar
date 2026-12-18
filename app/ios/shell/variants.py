"""Generate the Chinese Xcode project from the US shell. Run after cap sync ios."""
import json, plistlib, shutil
from pathlib import Path
base = Path("ios/App")
dest = Path("ios-cn/App")
config = json.loads((base/"App/capacitor.config.json").read_text())
us_id = config["appId"]
config.update(appId=us_id+".cn", appName="Flow Day 中文")
config["server"]["url"] = "https://flowday-sg.mindflow.zone/"
if dest.exists():
    # Replace the generated local package link before copying the tree.
    (dest/"CapApp-SPM/symlinks/capacitor-ios").unlink(missing_ok=True)
shutil.copytree(base, dest, dirs_exist_ok=True, symlinks=True,
                ignore=shutil.ignore_patterns("xcuserdata", "project.xcworkspace", ".build"))
(dest/"App/capacitor.config.json").write_text(json.dumps(config, ensure_ascii=False, indent=2)+"\n")
info = dest/"App/Info.plist"
plist = plistlib.loads(info.read_bytes())
plist["CFBundleDisplayName"] = config["appName"]
plist["GIDClientID"] = "63077910385-21cv3hk93nmvpshsi7rev420ungojqdd.apps.googleusercontent.com"
plist["CFBundleURLTypes"][0]["CFBundleURLSchemes"] = [".".join(reversed(plist["GIDClientID"].split(".")))]
info.write_bytes(plistlib.dumps(plist))
project = dest/"App.xcodeproj/project.pbxproj"
key = f"PRODUCT_BUNDLE_IDENTIFIER = {us_id};"
data = project.read_text()
assert data.count(key) == 2
# Sign in with Apple is enabled only for the US App ID; do not provision the CN App.
data = data.replace("\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n", "")
(dest/"App/App.entitlements").unlink(missing_ok=True)
project.write_text(data.replace(key, f"PRODUCT_BUNDLE_IDENTIFIER = {config['appId']};"))
