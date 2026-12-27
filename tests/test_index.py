from html.parser import HTMLParser
from pathlib import Path
import subprocess
import unittest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "index.html").read_text(encoding="utf-8")


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.work_images = []
        self.work_links = []
        self.in_work = False
        self.sources = []
        self.scripts = []
        self.in_script = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a":
            self.links.append(attrs["href"])
            self.in_work = "work" in attrs.get("class", "").split()
            if self.in_work:
                self.work_links.append(attrs["href"])
                self.work_images.append([])
        if self.in_work and tag == "img":
            self.work_images[-1].append(attrs["src"])
        if "src" in attrs:
            self.sources.append((tag, attrs["src"]))
        if tag == "script":
            self.in_script = True

    def handle_data(self, data):
        if self.in_script:
            self.scripts.append(data)

    def handle_endtag(self, tag):
        if tag == "a":
            self.in_work = False
        if tag == "script":
            self.in_script = False


class IndexTests(unittest.TestCase):
    def setUp(self):
        self.page = Page()
        self.page.feed(HTML)

    def test_works(self):
        expected = ["apps/honemi1226/index.html", "apps/takakka/index.html",
                    "miina/jazz/jazz-lead-sheet.html"]
        expected.extend(f"miina/{name}.html" for name in
                        "attenndance bento gazou map oshirase sigen tenki yoyaku".split())
        links = [url for url in self.page.links if not urlsplit(url).scheme]
        self.assertCountEqual(links, expected)
        for path in links:
            self.assertTrue((ROOT / path).is_file(), path)

    def test_external_works(self):
        expected = [
            "https://claude.ai/artifact/GurPAkA5G8YxVHaPedxS5P?v=2",
            "https://chiaki940.github.io/tea-website/",
            "https://akikomlky.github.io/sadou/",
            "https://numakita-bayashi.github.io/numakita-bayashi/",
            "https://script.google.com/macros/s/AKfycbyjmsPfNVJ8CWLPcBA5L5HJDs_ZQvzvF4ShVSVV2LtLXSflULyJ8g1AjbbBcLsDhVZE/exec",
            "https://morikawa001.github.io/ashita-no-shiori/index.html?v=boundaries",
            "https://sanpo-quest-4827.pages.dev/",
            "https://nagakurashoten.github.io/izuppo-site/#/spot/261",
        ]
        external = [url for url in self.page.work_links
                    if urlsplit(url).scheme or urlsplit(url).netloc]
        self.assertEqual(external, expected)
        for url in external:
            self.assertEqual(urlsplit(url).scheme, "https", url)

    def test_work_images(self):
        for href, images in zip(self.page.work_links, self.page.work_images):
            self.assertTrue(images, href)
            for src in images:
                self.assertTrue((ROOT / src).is_file(), src)

    def test_duplicates(self):
        for url in self.page.links:
            self.assertFalse(urlsplit(url).path.endswith(
                ("miina/attenndance2.html", "miina/oshirase2.html")))

    def test_sources(self):
        for tag, url in self.page.sources:
            self.assertNotEqual(tag, "script")
            self.assertFalse(urlsplit(url).scheme or urlsplit(url).netloc, url)

    def test_markup(self):
        for token in ("innerHTML", "{{", "{%"):
            self.assertNotIn(token, HTML, token)

    def test_javascript(self):
        self.assertTrue(self.page.scripts)
        for script in self.page.scripts:
            subprocess.run(["node", "--check"], input=script, text=True, check=True)
