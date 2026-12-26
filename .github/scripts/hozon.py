import json
import os
import sys
from pathlib import Path

from tenken import Links, escape, files, short

DEST = Path('gakkou')


def pending():
    index = Links(Path('index.html'))
    if Path('index.html').is_file():
        index.feed(Path('index.html').read_text('utf8'))
    skip = index.static | {Path(x) for x in ('index.html', 'miina/attenndance2.html', 'miina/oshirase2.html')}
    works = {}
    for p in files():
        if p.suffix != '.html' or p in skip or short(p.read_text('utf8', errors='replace')):
            continue
        key = str(p).removeprefix('apps/').removesuffix('/index.html').removesuffix('.html')
        name = key.replace('/', '-') + '.jpg'
        if not os.path.lexists(DEST / name):
            works.setdefault(name, str(p))
    return works


def save(folder):
    if folder.is_symlink() or DEST.is_symlink() or not folder.is_dir():
        print('::warning::写真フォルダを使用できません。')
        return
    allowed = pending()
    count = 0
    for p in folder.iterdir():
        try:
            if count < 30 and p.name in allowed and not p.is_symlink() and p.is_file():
                with p.open('rb') as src:
                    data = src.read(1024**2 + 1)
                if data.startswith(b'\xff\xd8\xff') and len(data) <= 1024**2:
                    DEST.mkdir(exist_ok=True)
                    with (DEST / p.name).open('xb') as dst:
                        dst.write(data)
                    count += 1
                    continue
        except OSError:
            pass
        print(f'::warning file={escape(p.name)}::写真を保存しませんでした。')


if __name__ == '__main__':
    if sys.argv[1] == '--list':
        print(json.dumps(pending()))
    else:
        save(Path(sys.argv[1]))
