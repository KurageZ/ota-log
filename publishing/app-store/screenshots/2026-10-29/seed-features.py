from pathlib import Path
import json, sqlite3, subprocess, shutil, uuid

root = Path(__file__).resolve().parent
udid = '23F9DD87-A613-40C3-980B-5B72250364B0'
devices = json.loads(subprocess.check_output(['xcrun', 'simctl', 'list', 'devices', '--json']))
device = next(d for group in devices['devices'].values() for d in group if d['udid'] == udid)
assert device['name'] == 'ota-log Store iPhone demo 2026-10-29'
container = Path(subprocess.check_output(['xcrun', 'simctl', 'get_app_container', udid, 'com.otalog.app.dev', 'data'], text=True).strip())
db = sqlite3.connect(container / 'Documents/SQLite/ota.db')
db.execute('PRAGMA foreign_keys=ON')
assert db.execute('SELECT COUNT(*) FROM artist_collections').fetchone()[0] == 0
group = db.execute("SELECT id FROM artists WHERE name = '星屑通信'").fetchone()[0]
collection = str(uuid.uuid4())
stamp = '2026-10-29T09:41:00+08:00'
with db:
    db.execute('INSERT INTO artist_collections VALUES (?, ?, ?, ?)', (collection, '星屑通信 · 回忆集', stamp, stamp))
    db.execute('INSERT INTO artist_collection_artists VALUES (?, ?)', (collection, group))
    assert db.execute('PRAGMA foreign_key_check').fetchall() == []
    assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
db.close()
prefs_path = container/'Library/Application Support/com.otalog.app.dev/RCTAsyncLocalStorage_V1/manifest.json'
prefs = json.loads(prefs_path.read_text())
poses = []
for name in ('cheki-haru', 'cheki-mio', 'cheki-rin', 'haru2', 'mio2', 'rin2'):
    source = root/'assets'/f'{name}.png'
    filename = f'cheki_pose_{uuid.uuid4()}.png'
    shutil.copy2(source, container/'Documents'/filename)
    properties = subprocess.check_output(['sips', '-g', 'pixelWidth', '-g', 'pixelHeight', str(source)], text=True)
    dimensions = {line.strip().split(': ')[0]: int(line.strip().split(': ')[1]) for line in properties.splitlines()[1:]}
    width, height = dimensions['pixelWidth'], dimensions['pixelHeight']
    poses.append({'id':str(uuid.uuid4()), 'filename':filename, 'width':width, 'height':height})
prefs['ota-log.cheki-poses.v1'] = json.dumps(poses, ensure_ascii=False)
prefs_path.write_text(json.dumps(prefs, ensure_ascii=False))
(root/'qa'/'features.json').write_text(json.dumps({'collection':collection, 'poses':len(poses)}, ensure_ascii=False, indent=2))
print(collection)
