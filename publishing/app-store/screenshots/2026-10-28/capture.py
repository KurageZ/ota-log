"""Open a route, then capture only after checking readiness in Device Hub.

Usage: python capture.py open outer 01-home
       python capture.py capture outer 01-home
Switch the physical pose in Device Hub before changing display groups.
"""
from pathlib import Path
import json
import subprocess
import sys

root = Path(__file__).resolve().parent
action, display, name = sys.argv[1:]
assert action in ('open', 'capture')
assert display in ('outer', 'inner')
seed = json.loads((root/'qa/duo-seed.json').read_text())
udid = seed['udid']
assert udid == 'C4AD63B8-3334-4A79-982F-D7A1BBCAD00C'
devices = json.loads(subprocess.check_output(['xcrun','simctl','list','devices','--json']))
actual = next(d for group in devices['devices'].values() for d in group if d['udid'] == udid)
assert actual['name'].startswith('ota-log Store ')
routes = {'01-home':'', '02-cheki':'cheki', '03-event':'events/'+seed['event'], '04-artist':'artists/'+seed['oshi'], '05-calendar':'calendar', '06-stats':'stats?preset=year'}
assert name in routes
if action == 'open':
    subprocess.run(['xcrun','simctl','openurl',udid,'otalog-dev://'+routes[name]],check=True)
else:
    output = root/'raw'/display/(name+'.png')
    subprocess.run(['xcrun','simctl','io',udid,'screenshot','--display='+('primary' if display == 'outer' else 'primary-1'),str(output)],check=True)
    print(output)
