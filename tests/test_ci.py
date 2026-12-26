import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parents[1] / '.github/scripts'
JPEG = b'\xff\xd8\xfftest'


class CI(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.summary = self.root / 'summary.log'
        self.git('init', '-q')
        self.git('config', 'user.name', 'Test')
        self.git('config', 'user.email', 'test@example.org')

    def git(self, *args):
        return subprocess.check_output(['git', *args], cwd=self.root, text=True).strip()

    def put(self, path, text='あ' * 200):
        p = self.root / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf8')
        self.git('add', '--', path)

    def script(self, name, *args, code=0):
        result = subprocess.run([sys.executable, SCRIPTS / name, *args], cwd=self.root,
                                env=dict(os.environ, GITHUB_STEP_SUMMARY=str(self.summary)),
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, code, result.stderr)
        return result.stdout + result.stderr

    def test_works(self):
        self.put('index.html', '<a href="miina/jazz/song.html" class="work other">')
        for path in ['apps/x/index.html', 'apps/x/二作目.html', '日本語.html',
                     'miina/attenndance2.html', 'miina/oshirase2.html', 'miina/jazz/song.html',
                     'docs/a.html', 'tests/a.html', '.github/a.html', 'gakkou/a.html']:
            self.put(path)
        self.put('short.html', '  あ\n' * 199)
        (self.root / 'untracked.html').write_text('a' * 200)
        self.assertEqual(json.loads(self.script('hozon.py', '--list')), {
            'x.jpg': 'apps/x/index.html', 'x-二作目.jpg': 'apps/x/二作目.html',
            '日本語.jpg': '日本語.html'})

    def test_secrets(self):
        keys = ['AIza' + 'q'*35, 'sk-' + 'p'*32, 'sk-ant-' + 'a'*32,
                'ghp_' + 'y'*36, 'github_pat_' + 'b'*82, 'AKIA' + 'A'*16,
                'xoxb-' + '9'*24, '-----BEGIN ' + 'PRIVATE KEY-----']
        self.put('apps/%,:\n|<b>.js', '\n'.join(keys))
        out = self.script('tenken.py', code=1)
        self.assertEqual(out.count('::error '), len(keys))
        self.assertIn('%25%2C%3A%0A', out)
        report = self.summary.read_text()
        self.assertNotIn('|<b>', report)
        self.assertIn('発行元で無効', report)
        for key in keys:
            self.assertNotIn(key, out + report)

    def test_links_and_samples(self):
        self.put('apps/作品/index.html')
        self.put('apps/test.html', '''
          <a href="%E4%BD%9C%E5%93%81/?a#b">作品</a>
          <script>let a = '<img src="fake">'</script>
          <img src="${url}"><a href="{{url}}"><a href="/root"><a href="#top">
          <img src="https://example.org/a"><img src="missing">
          a@example.com a@example.jp a@example.org a@users.noreply.github.com
          000-2222-3333 090-1234-5678
          <p class="task-list-item-container-wide">''')
        self.put('small.html', '短い')
        out = self.script('tenken.py')
        self.assertEqual(out.count('::warning'), 2, out)
        self.assertIn('リンク先', out)
        self.assertIn('200文字', out)
        self.assertNotIn('missing', out)

    def test_base(self):
        self.put('old', 'sk-' + 'k'*30)
        self.git('commit', '-qm', 'base')
        base = self.git('rev-parse', 'HEAD')
        self.put('new.txt', 'a@sample.net 090-2468-1357')
        self.git('commit', '-qm', 'next')
        out = self.script('tenken.py', '--base', base)
        self.assertEqual(out.count('::warning'), 2)
        for invalid in ['0'*40, 'f'*40]:
            self.assertIn('file=old', self.script('tenken.py', '--base', invalid, code=1))

    def test_save(self):
        for name in ['猫', 'link', 'bad', 'old', 'large']:
            self.put('apps/' + name + '.html')
        self.put('gakkou/old.jpg', 'original')
        folder = self.root / 'in'
        folder.mkdir()
        for name in ['猫', 'old', 'unknown']:
            (folder / (name + '.jpg')).write_bytes(JPEG)
        (folder / 'link.jpg').symlink_to(folder / '猫.jpg')
        (folder / 'bad.jpg').write_bytes(b'png')
        (folder / 'large.jpg').write_bytes(JPEG + bytes(1024**2))
        self.assertEqual(self.script('hozon.py', folder).count('::warning'), 5)
        self.assertEqual({p.name: p.read_bytes() for p in (self.root / 'gakkou').iterdir()},
                         {'猫.jpg': JPEG, 'old.jpg': b'original'})

    def test_node(self):
        subprocess.run(['node', '--check', SCRIPTS / 'satsuei.mjs'], check=True)


if __name__ == '__main__':
    unittest.main()
