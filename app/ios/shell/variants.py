"""Generate the Chinese Xcode project from the US shell. Run after cap sync ios."""
import json, plistlib, shutil, re, subprocess
from pathlib import Path
base = Path("ios/App")
dest = Path("ios-cn/App")
# The CN shell keeps its version; purchases exist only in the US shell.
cn_project = dest/"App.xcodeproj/project.pbxproj"
cn_data = cn_project.read_text() if cn_project.exists() else ""
cn_version = re.search(r"MARKETING_VERSION = ([^;]+);", cn_data)
cn_build = re.search(r"CURRENT_PROJECT_VERSION = ([^;]+);", cn_data)
config = json.loads((base/"App/capacitor.config.json").read_text())
us_id = config["appId"]
config.update(appId=us_id+".cn", appName="Flow Day 中文")
config["server"]["url"] = "https://flowday-sg.mindflow.zone/"
if dest.exists():
    # Replace the generated local package link before copying the tree.
    (dest/"CapApp-SPM/symlinks/capacitor-ios").unlink(missing_ok=True)
shutil.copytree(base, dest, dirs_exist_ok=True, symlinks=True,
                ignore=shutil.ignore_patterns("FlowDayWidget", "xcuserdata", "project.xcworkspace", ".build"))
(dest/"App/capacitor.config.json").write_text(json.dumps(config, ensure_ascii=False, indent=2)+"\n")
info = dest/"App/Info.plist"
plist = plistlib.loads(info.read_bytes())
plist["CFBundleDisplayName"] = config["appName"]
plist["GIDClientID"] = "63077910385-21cv3hk93nmvpshsi7rev420ungojqdd.apps.googleusercontent.com"
plist["CFBundleURLTypes"][0]["CFBundleURLSchemes"] = [".".join(reversed(plist["GIDClientID"].split(".")))]
info.write_bytes(plistlib.dumps(plist))
project = dest/"App.xcodeproj/project.pbxproj"
subprocess.run(["ruby", "add-widget-target.rb", "--remove-cn"], check=True)
key = f"PRODUCT_BUNDLE_IDENTIFIER = {us_id};"
data = project.read_text()
assert data.count(key) == 2
# Sign in with Apple is enabled only for the US App ID; do not provision the CN App.
data = data.replace("\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n", "")
(dest/"App/App.entitlements").unlink(missing_ok=True)
data = data.replace(key, f"PRODUCT_BUNDLE_IDENTIFIER = {config['appId']};")
if cn_version and cn_build:
    data = re.sub(r"MARKETING_VERSION = [^;]+;", f"MARKETING_VERSION = {cn_version[1]};", data)
    data = re.sub(r"CURRENT_PROJECT_VERSION = [^;]+;", f"CURRENT_PROJECT_VERSION = {cn_build[1]};", data)
# Do not compile or register the purchase plugin in the CN shell.
data = "\n".join(line for line in data.split("\n") if "FD139200000000000000000" not in line)
project.write_text(data)
(dest/"App/FlowDayPurchase.swift").unlink(missing_ok=True)
controller = dest/"App/CapacitorView.swift"
controller.write_text(re.sub(r'        if Bundle.main.bundleIdentifier == "zone.mindflow.flowday",\n.*?        }\n', '', controller.read_text(), count=1, flags=re.S))
