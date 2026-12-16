import re, sys, pathlib, json, plistlib
app=pathlib.Path(sys.argv[1])
config=json.loads((app/'capacitor.config.json').read_text())
info=plistlib.loads((app/'Info.plist').read_bytes())
assert config['appId']==info['CFBundleIdentifier'] and config['appName']==info['CFBundleDisplayName']
for f in app.rglob('*'):
    if f.is_file():
        assert not re.search(rb'/fleet/|/Users/',f.name.encode()+f.read_bytes(),re.I), f
        if f.parent == app/'public': assert f.stat().st_size==0, f
print(config['appId'],config['appName'],config['server']['url'],'OK')
