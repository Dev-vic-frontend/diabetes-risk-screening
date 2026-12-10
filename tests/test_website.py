"""Static checks on the website in web/: pages are well-formed, links resolve,
scripts parse, and no secret keys are shipped to the browser."""
import base64
import re
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parent.parent / "web"
PAGES = sorted(WEB.glob("*.html"))
SCRIPTS = sorted(p for p in WEB.glob("*.js"))


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs, self.meta, self.ids = [], {}, []
        self.title = ""
        self.lang = None
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html":
            self.lang = a.get("lang")
        if tag == "title":
            self._in_title = True
        if tag == "meta" and "name" in a:
            self.meta[a["name"]] = a.get("content", "")
        if "id" in a:
            self.ids.append(a["id"])
        for attr in ("href", "src"):
            if a.get(attr):
                self.refs.append(a[attr])

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def parse(page):
    p = PageParser()
    p.feed(page.read_text(encoding="utf-8"))
    return p


def test_there_are_pages():
    names = {p.name for p in PAGES}
    assert {"index.html", "check.html", "login.html", "model.html", "privacy.html"} <= names


@pytest.mark.parametrize("page", PAGES, ids=lambda p: p.name)
def test_page_basics(page):
    p = parse(page)
    assert p.lang == "en"
    assert p.title.strip(), "missing <title>"
    assert p.meta.get("viewport"), "missing viewport meta (needed for phones)"
    assert len(p.meta.get("description", "")) >= 40, "missing or too-short meta description"


@pytest.mark.parametrize("page", PAGES, ids=lambda p: p.name)
def test_no_duplicate_ids(page):
    ids = parse(page).ids
    dupes = {i for i in ids if ids.count(i) > 1}
    assert not dupes, f"duplicate ids: {dupes}"


@pytest.mark.parametrize("page", PAGES, ids=lambda p: p.name)
def test_local_links_exist(page):
    """Every local file a page links to must exist (external URLs are skipped)."""
    missing = []
    for ref in parse(page).refs:
        if re.match(r"^(https?:|mailto:|tel:|#|data:|javascript:)", ref):
            continue
        target = ref.split("#")[0].split("?")[0]
        if not target:
            continue
        path = WEB / target
        # Vercel serves "/check" from check.html (cleanUrls).
        if not (path.exists() or path.with_suffix(".html").exists()):
            missing.append(ref)
    assert not missing, f"broken local links: {missing}"


def test_check_page_requires_sign_in():
    html = (WEB / "check.html").read_text(encoding="utf-8")
    assert 'class="gate-locked"' in html
    assert "auth.js" in html and "has_security_answers" in html


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")
@pytest.mark.parametrize("script", SCRIPTS, ids=lambda p: p.name)
def test_javascript_parses(script):
    result = subprocess.run(["node", "--check", str(script)], capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def test_no_secret_keys_in_website():
    """Only the public (publishable/anon) Supabase key may be in the browser code."""
    forbidden = [r"sb_secret_[A-Za-z0-9_-]{10,}", r"-----BEGIN [A-Z ]*PRIVATE KEY"]
    hits = []
    for f in WEB.rglob("*"):
        if f.is_file() and f.suffix in {".html", ".js", ".json", ".css"}:
            text = f.read_text(encoding="utf-8", errors="ignore")
            hits += [f"{f.name}: {pat}" for pat in forbidden if re.search(pat, text)]
            # Legacy Supabase keys are JWTs; the secret one carries role=service_role.
            for token in re.findall(r"eyJ[A-Za-z0-9_-]+\.(eyJ[A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+", text):
                payload = base64.urlsafe_b64decode(token + "=" * (-len(token) % 4))
                if b"service_role" in payload:
                    hits.append(f"{f.name}: service_role JWT")
    assert not hits, f"possible secrets: {hits}"
