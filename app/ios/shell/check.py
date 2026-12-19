import re, sys, pathlib, json, plistlib
app=pathlib.Path(sys.argv[1])
config=json.loads((app/'capacitor.config.json').read_text())
info=plistlib.loads((app/'Info.plist').read_bytes())
assert config['appId']==info['CFBundleIdentifier'] and config['appName']==info['CFBundleDisplayName']
assert info['GIDClientID'] != info['GIDServerClientID']
assert info['GIDClientID'].endswith('.apps.googleusercontent.com')
assert '.'.join(reversed(info['GIDClientID'].split('.'))) in info['CFBundleURLTypes'][0]['CFBundleURLSchemes']
access = plistlib.loads((app/'PrivacyInfo.xcprivacy').read_bytes())['NSPrivacyAccessedAPITypes']
assert any(item['NSPrivacyAccessedAPIType']=='NSPrivacyAccessedAPICategoryUserDefaults'
           and 'CA92.1' in item['NSPrivacyAccessedAPITypeReasons'] for item in access)
widget = app/'PlugIns/FlowDayWidget.appex'
if config['appId'] == 'zone.mindflow.flowday':
    assert widget.is_dir(), widget
    for resource in ('Art/dingmao.jpg', 'pillars.json', 'Nunito.ttf'):
        assert (widget/resource).is_file(), resource
else:
    assert not widget.exists(), widget
for f in app.rglob('*'):
    if f.is_file():
        assert not re.search(rb'/fleet/|/Users/',f.name.encode()+f.read_bytes(),re.I), f
        if f.parent == app/'public': assert f.stat().st_size==0, f
print(config['appId'],config['appName'],config['server']['url'],'OK')
