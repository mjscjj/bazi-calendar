#!/usr/bin/env python3
"""Run and capture UI checks against the dedicated Flow Day Android emulator."""
import argparse
import os
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

SDK = Path(os.environ.get('ANDROID_HOME', '/opt/homebrew/share/android-commandlinetools'))
ADB = [str(SDK / 'platform-tools' / 'adb'), '-s', os.environ.get('FLOWDAY_SERIAL', 'emulator-5568')]
ROOT = Path(__file__).resolve().parent.parent


def adb(*args):
    return subprocess.check_output([*ADB, *args])


def get_nodes():
    adb('shell', 'uiautomator', 'dump', '/sdcard/flowday-ui.xml')
    return list(ET.fromstring(adb('shell', 'cat', '/sdcard/flowday-ui.xml')).iter('node'))


def labels(node):
    return [node.get(field) for field in ('text', 'content-desc', 'resource-id') if node.get(field)]


def screenshot(name):
    if not re.fullmatch(r'[a-zA-Z0-9_-]+', name):
        raise SystemExit('Use a plain screenshot name')
    path = ROOT / 'evidence' / (name + '.png')
    path.parent.mkdir(exist_ok=True)
    path.write_bytes(adb('exec-out', 'screencap', '-p'))
    print(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['tree', 'tap', 'match', 'text', 'shot', 'adb'])
    parser.add_argument('arguments', nargs='*')
    args = parser.parse_args()
    if args.command == 'adb':
        sys.stdout.buffer.write(adb(*args.arguments))
    elif args.command == 'shot':
        screenshot(args.arguments[0])
    elif args.command == 'tap':
        adb('shell', 'input', 'tap', *args.arguments)
    elif args.command == 'text':
        adb('shell', 'input', 'text', args.arguments[0].replace(' ', '%s'))
    else:
        nodes = get_nodes()
        if args.command == 'tree':
            for node in nodes:
                if labels(node):
                    print(node.get('bounds'), node.get('class').split('.')[-1], ' | '.join(labels(node)))
        else:
            pattern = re.compile(args.arguments[0], flags=re.IGNORECASE)
            matches = [n for n in nodes if any(pattern.fullmatch(x) for x in labels(n))]
            idx = int(args.arguments[1]) if len(args.arguments) > 1 else 0
            if not matches or len(matches) <= idx:
                raise SystemExit(f'No visible match: {pattern.pattern}')
            x1, y1, x2, y2 = map(int, re.findall(r'\d+', matches[idx].get('bounds')))
            adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))


if __name__ == '__main__':
    main()
