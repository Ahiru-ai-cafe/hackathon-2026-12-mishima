import argparse
import os
import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote

SKIP = ('docs/', 'tests/', 'gakkou/', '.github/')
NOTICE = 'キーを発行元で無効にしてください。ファイルから消しても履歴に残ります。'
SECRET = re.compile(
    r'AIza[\w-]{35}|(?<![\w-])sk-[\w-]{20,}|gh[pousr]_[\w]{20,}|github_pat_\w{20,}|'
    r'(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[\w-]{10,}|'
    r'-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----', re.ASCII)
EMAIL = re.compile(r'[\w.+-]@([\w.-]+\.[a-z]{2,})', re.I | re.ASCII)
PHONE = re.compile(r'(?<!\d)0\d{1,4}[- ]?\d{1,4}[- ]?\d{4}(?!\d)')


def git(*args):
    return subprocess.check_output(['git', *args], stderr=subprocess.DEVNULL)


def files(base=None):
    args = ['ls-files', '-z']
    if base and re.fullmatch('[a-fA-F0-9]{4,64}', base) and base.strip('0'):
        try:
            sha = git('rev-parse', '--verify', base + '^{commit}').decode().strip()
            args = ['diff', '--no-renames', '--name-only', '-z', '--diff-filter=AMT', sha + '..HEAD']
        except subprocess.CalledProcessError:
            pass
    for name in git(*args).decode().split('\0'):
        p = Path(name)
        if name and not name.startswith(SKIP) and p.is_file() and not any(
                x.is_symlink() for x in (p, *p.parents)):
            yield p


def short(source):
    return len(re.sub(r'[\s\ufeff]', '', source)) < 200


class Links(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.static = set()
        self.missing = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'a' and 'work' in (a.get('class') or '').split():
            self.static.add(Path(unquote(a.get('href') or '').lstrip('/')))
        if self.path == Path('index.html'):
            return
        for key, url in attrs:
            if key not in ('href', 'src') or not url:
                continue
            url = url.strip()
            if re.match(r'^(?:[a-z][\w+.-]*:|/|#)', url, re.I) or '${' in url or '{{' in url:
                continue
            target = unquote(re.split('[?#]', url)[0])
            if not target or target.startswith('/'):
                continue
            p = Path(os.path.normpath(self.path.parent / target))
            try:
                if '..' not in p.parts and not any(x.is_symlink() for x in (p, *p.parents)):
                    if p.is_file() or (p / 'index.html').is_file():
                        continue
            except (OSError, ValueError):
                pass
            self.missing.append(self.getpos()[0])


def findings(p, source):
    for n, line in enumerate(source.splitlines(), 1):
        if SECRET.search(line):
            yield 'error', n, '秘密情報の可能性があります。' + NOTICE
        if any(d.lower() not in ('example.com', 'example.jp', 'example.org', 'users.noreply.github.com')
               for d in EMAIL.findall(line)):
            yield 'warning', n, 'メールアドレスの可能性があります。'
        for tel in PHONE.findall(line):
            digits = re.sub(r'\D', '', tel)
            if len(digits) in (10, 11) and '000' not in digits and not digits.endswith('12345678'):
                yield 'warning', n, '電話番号の可能性があります。'
                break
    if p.suffix.lower() == '.html':
        if short(source):
            yield 'warning', 1, '空白を除くと200文字未満です。'
        parser = Links(p)
        try:
            parser.feed(source)
            parser.close()
        except (AssertionError, ValueError):
            yield 'warning', 1, 'HTMLを解析できませんでした。'
        for n in parser.missing:
            yield 'warning', n, 'リンク先がありません。'


def escape(s):
    return ''.join('%%%02X' % ord(c) if c in '%\r\n:,' else c for c in str(s))


def cell(s):
    return ''.join(c if c.isalnum() or c in './- 。' else f'&#{ord(c)};' for c in str(s))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base')
    rows = ['|ファイル|行|点検結果|', '|---|---|---|']
    failed = False
    for p in files(parser.parse_args().base):
        if str(p) in ('README.md', 'index.html', 'sakuhin.json'):
            continue
        if p.suffix.lower() not in ('', '.html', '.js', '.css', '.json', '.md', '.txt') or p.stat().st_size > 2*1024**2:
            continue
        for level, n, msg in findings(p, p.read_text('utf8', errors='replace')):
            failed |= level == 'error'
            print(f'::{level} file={escape(p)},line={n}::{escape(msg)}')
            rows.append(f'|{cell(p)}|{n}|{level} {cell(msg)}|')
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf8') as out:
            print('\n'.join(rows) if len(rows) > 2 else '点検で問題は見つかりませんでした。', file=out)
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
