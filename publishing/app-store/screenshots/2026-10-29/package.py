from pathlib import Path
from PIL import Image
import hashlib, json, zipfile

root = Path(__file__).resolve().parent
ready = root/'ready/zh-Hans/iphone'
names = ['01-tags', '02-poses', '03-batch']
records = []
archive = root/'ota-log-2.2.0-iphone-demo.zip'
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as package:
    for name in names:
        path = ready/(name+'.png')
        with Image.open(path) as image:
            assert image.size == (1320, 2868)
            image.convert('RGB').save(path, format='PNG')
        with Image.open(path) as image:
            image.verify()
        with Image.open(path) as image:
            assert image.mode == 'RGB' and image.size == (1320, 2868)
        digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
        records.append({'name': name, 'size': [1320,2868], 'mode': 'RGB', 'sha256':digest(path), 'raw_sha256':digest(root/'raw/iphone'/(name+'.png'))})
        package.write(path, path.name)
with zipfile.ZipFile(archive) as package:
    assert package.testzip() is None
    assert package.namelist() == [name+'.png' for name in names]
(root/'qa/validation.json').write_text(json.dumps(records, indent=2))
print(archive)
