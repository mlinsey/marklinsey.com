import copy
import json
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import build  # noqa: E402


@pytest.fixture
def site():
    return json.loads((ROOT / "data" / "projects.json").read_text())


def test_real_site_is_valid_and_built(site):
    build.validate_site(site)
    assert build.stale_files(build.build_outputs()) == []


class PageResources(HTMLParser):
    """The link/script URLs a page loads, and the CSS in its <style> blocks and style attributes."""

    def __init__(self, text):
        super().__init__()
        self.urls, self.css, self.in_style = [], [], False
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if tag in ("link", "script") and name in ("href", "src") and value is not None:
                self.urls.append(value)
            if name == "style" and value:
                self.css.append(value)
        self.in_style = tag == "style"

    def handle_endtag(self, tag):
        self.in_style = False

    def handle_data(self, data):
        if self.in_style:
            self.css.append(data)


def assert_css_is_local(css, base, where):
    assert "@import" not in css.lower(), where
    for _, url in re.findall(r"url\(\s*(['\"]?)(.*?)\1\s*\)", css, flags=re.I):
        assert (base / url).is_file(), f"{where}: {url} is missing"


def test_page_assets_are_self_hosted():
    # Scripts, styles and fonts are local. js/pageview.js sends its events to PostHog.
    pages = [*ROOT.glob("*.html"), *(ROOT / "blog").glob("*.html")]
    for page in pages:
        found = PageResources(page.read_text())
        for url in found.urls:
            asset = urlsplit(url)
            assert not asset.scheme and not asset.netloc, f"{page.name}: external resource {url}"
            path = (page.parent / asset.path).resolve()
            assert path.is_relative_to(ROOT) and path.is_file(), f"{page.name}: {url} is not a file in the repo"
        for css in found.css:
            assert_css_is_local(css, page.parent, page.name)
    for sheet in (ROOT / "css").glob("*.css"):
        assert_css_is_local(sheet.read_text(), sheet.parent, sheet.name)


# .gitattributes hides this file's diff from git and the model reviewers,
# so it may hold only WebP data URIs: nothing in it can run.
PAINTED_ART = re.compile(
    rb"// Painted environment textures embedded for local-file WebGL playback\.\n"
    rb"window\.TsukiArt = \{\n"
    rb'(?:  [a-z][a-z0-9]*: "data:image/webp;base64,[A-Za-z0-9+/]+={0,2}",\n)+'
    rb"\};\n"
)


def test_painted_art_is_only_webp_data():
    art = (ROOT / "assets" / "tsuki-art.js").read_bytes()
    assert PAINTED_ART.fullmatch(art), 'assets/tsuki-art.js may hold only `name: "data:image/webp;base64,...",` lines'


PUBLIC_LANDMARKS = [
    "ownthread",
    "lantern-reader",
    "lantern-podcasts",
    "beanmap",
    "ebb",
    "crossboard",
    "tsukiland",
    "launchmas",
    "bench",
]


def test_visible_landmarks_match_public_lineup(site):
    assert [mark["id"] for mark in build.visible_landmarks(site)] == PUBLIC_LANDMARKS
    # Hidden projects remain in data/projects.json so their source and scenery stay preserved.
    assert len(site["landmarks"]) == 17
    hidden_ids = {mark["id"] for mark in build.hidden_landmarks(site)}
    assert {"mockfinch", "likeso"} <= hidden_ids


def test_preview_data_contains_only_hidden_landmarks_with_referrers(site):
    script = "global.window = {}; require('./js/preview-data.js'); console.log(JSON.stringify(window.SITE_PREVIEW))"
    preview = json.loads(subprocess.check_output(["node", "-e", script], cwd=ROOT))
    assert [m["id"] for m in preview["landmarks"]] == [m["id"] for m in build.hidden_landmarks(site)]
    assert all(m.get("hidden") is True for m in preview["landmarks"])
    commander = next(m for m in preview["landmarks"] if m["id"] == "commander")
    assert commander["links"][0]["url"] == build.add_referrer("https://commander-aizh.onrender.com/")
    assert len(preview["posts"]) == len(build.load_posts())

    plots_script = "global.window = {}; require('./js/tsuki-plots.js'); console.log(JSON.stringify(window.TsukiPlots.entries))"
    entries = json.loads(subprocess.check_output(["node", "-e", plots_script], cwd=ROOT))
    for hidden_id in ("mockfinch", "likeso"):
        assert hidden_id not in entries
        mark = next(m for m in preview["landmarks"] if m["id"] == hidden_id)
        assert mark["town"]["area"] and mark["town"]["accent"] and mark["town"]["blurb"]
        assert mark["town"]["thought"] and mark["town"]["activity"]


@pytest.mark.parametrize(("project", "product_url"), [
    ("ownthread", "https://www.ownthread.com"),
    ("beanmap", "https://espressomap.app/"),
    ("ebb", "https://ebbscale.com"),
    ("crossboard", "https://crossboardgame.com/"),
    ("commander", "https://commander-aizh.onrender.com/"),
    ("bench", "https://ownbench-app.onrender.com/"),
])
def test_launched_project_links_to_its_public_product(site, project, product_url):
    landmark = next(mark for mark in site["landmarks"] if mark["id"] == project)
    assert landmark["status"] == "live"
    assert landmark["links"][0]["url"] == product_url


def test_every_landmark_has_town_copy_and_building(site):
    script = "global.window = {}; require('./js/tsuki-plots.js'); console.log(JSON.stringify(window.TsukiPlots.entries))"
    entries = json.loads(subprocess.check_output(["node", "-e", script], cwd=ROOT))
    ids = {mark["id"] for mark in site["landmarks"]}
    for mark in site["landmarks"]:
        if mark["id"] in entries:
            assert entries[mark["id"]][0] == mark["name"], (
                f"Name mismatch for {mark['id']!r}: projects.json has {mark['name']!r}, tsuki-plots.js has {entries[mark['id']][0]!r}"
            )
        else:
            town = mark.get("town") or {}
            assert town.get("area") and town.get("accent") and town.get("blurb"), (
                f"Missing town copy for {mark['id']!r} in js/tsuki-plots.js or data/projects.json"
            )

    town_src = (ROOT / "js" / "tsuki-town.js").read_text()
    for landmark_id in sorted(ids):
        token = f"'{landmark_id}'(" if "-" in landmark_id else f"{landmark_id}("
        assert token in town_src, f"Missing town builder for {landmark_id!r} in js/tsuki-town.js"


def test_list_page_contains_visible_projects_only(site):
    list_html = (ROOT / "list.html").read_text()
    for mark in site["landmarks"]:
        if mark.get("hidden") or mark["id"] == "blog":
            assert f'href="index.html#{mark["id"]}"' not in list_html
            assert f"<h3>{mark['name']} " not in list_html
            continue
        assert mark["name"] in list_html
        for item in mark.get("items", []):
            assert item["name"] in list_html
    for post in build.load_posts():
        if post["placeholder"]:
            assert post["title"] not in list_html
        else:
            assert post["title"] in list_html
    assert (
        list_html.index("<h2>Main Street <small>startup ideas</small></h2>")
        < list_html.index("<h3>Ownthread ")
        < list_html.index("<h3>Lantern Reader ")
        < list_html.index("<h3>Lantern Podcasts ")
        < list_html.index("<h2>Brookside <small>personal software</small></h2>")
        < list_html.index("<h3>Espresso Map ")
        < list_html.index("<h3>Ebb ")
        < list_html.index("<h2>Workshop Row <small>fun stuff</small></h2>")
        < list_html.index("<h3>Crossboard ")
        < list_html.index("<h3>TsukiLand ")
        < list_html.index("<h3>Launchmas ")
        < list_html.index("<h3>Ownbench ")
    )


def test_cv_bullets_cover_the_directory(site):
    cv = build.render_cv(site)
    projects = cv.split('<ul class="cv-projects">')[1].split("</ul>")[0]
    marks = [mark for mark in build.visible_landmarks(site) if mark["id"] != "blog"]
    assert projects.count("<li>") == len(marks)
    cv_destinations = {"tsukiland": "https://marklinsey.com/", "launchmas": "https://launchmas.com/"}
    for mark in marks:
        url = mark["links"][0]["url"] if mark.get("links") else f"index.html#{mark['id']}"
        assert build.render_link(mark["name"], cv_destinations.get(mark["id"], url)) in projects
        for item in mark.get("items", []):
            assert item["name"] in projects
    for mark in site["landmarks"]:
        if mark.get("hidden"):
            assert f">{mark['name']}" not in projects
            assert f'index.html#{mark["id"]}' not in projects
    assert "The Gazette" not in projects
    # Employment history stays separate from the filtered project list.
    assert "Lantern &amp; Ownthread" in cv


def test_blog_button_waits_for_a_real_post(tmp_path):
    (tmp_path / "posts").mkdir()
    for directory in ["assets", "data"]:
        (tmp_path / directory).symlink_to(ROOT / directory)
    home = tmp_path / "index.html"
    home.write_text((ROOT / "index.html").read_text())
    post = tmp_path / "posts" / "entry.md"
    text = "---\ntitle: Hello\ndate: 2026-01-02\nsummary: A note.\n"
    for flag, visible in [("placeholder: true\n", False), ("", True), ("placeholder: True\n", False)]:
        post.write_text(text + flag + "---\n\nMy post.")
        pages = build.build_outputs(tmp_path)
        assert ('id="blog-link" hidden' not in pages[home]) is visible
        assert ('href="blog/index.html"' in pages[tmp_path / "list.html"]) is visible
        assert ('"slug"' not in pages[tmp_path / "js" / "data.js"])
        assert ("blog/entry.html" in pages[tmp_path / "js" / "data.js"]) is visible
        home.write_text(pages[home])


def test_generated_pages_escape_post_and_project_text():
    hostile = '"><script>alert(1)</script> & co'
    post = {"slug": "a-post", "title": hostile, "date": "2026-01-02", "summary": hostile, "body": "<p>Hi</p>"}
    mark = {
        "id": "x", "name": hostile, "blurb": hostile, "district": "main", "status": "live",
        "links": [{"label": hostile, "url": "https://example.com/?q=" + hostile}],
        "items": [{"name": hostile, "blurb": hostile, "url": "https://example.com/?q=" + hostile}],
    }
    pages = [build.render_post(post), build.render_blog_index([post]), build.render_list({"landmarks": [mark]}, [post])]
    # The CV's one script is the visit counter.
    pages.append(build.render_cv({"landmarks": [mark]}).replace('<script async src="js/pageview.js"></script>', "", 1))
    for page in pages:
        assert "<script" not in page
        assert '"&gt;' not in page  # a quote left raw would end the attribute early
        assert "&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; co" in page


@pytest.mark.parametrize(
    "change, message",
    [
        (lambda m: m.update(district="abyss"), "unknown district"),
        (lambda m: m.update(status="vaporware"), "unknown status"),
        (lambda m: m.update(cv_url="javascript:alert(1)"), "must be https"),
        (lambda m: m.update(links=[{"label": "x", "url": "http://insecure.example"}]), "must be https"),
        (lambda m: m.update(links=[{"label": "x", "url": "index.html"}]), "must be https"),
        (lambda m: m.update(links=[{"label": "x", "url": "javascript:alert(1)"}]), "must be https"),
        (lambda m: m.update(links=[{"label": "x", "url": "JAVASCRIPT:alert(1)"}]), "must be https"),
        (lambda m: m.update(links=[{"label": "x", "url": " javascript:alert(1)"}]), "must be https"),
        (lambda m: m.update(items=[{"name": "n", "blurb": "b", "url": "data:text/html,<script>alert(1)</script>"}]), "must be https"),
        (lambda m: m.update(links=[{"label": "x", "url": "blog/no-such-post.html"}]), "no blog page"),
        (lambda m: m.update(links=[{"label": "x", "url": "blog/https://example.com"}]), "no blog page"),
        (lambda m: m.update(items=[{"name": "n", "blurb": "b", "url": "blog/no-such-post.html"}]), "no blog page"),
        (lambda m: m.update(blurb=" "), "missing blurb"),
        (lambda m: m.update(id="Not A Slug"), "lowercase-with-dashes"),
        (lambda m: m.update(id="ownthread\n"), "lowercase-with-dashes"),
        (lambda m: m.update(links=[{"label": {"text": "x"}, "url": "https://example.com"}]), "link: missing label"),
        (lambda m: m.update(items=[{"name": " ", "blurb": "b"}]), "item: missing name"),
        (lambda m: m.update(hidden="true"), "hidden must be true or false"),
        (lambda m: m.update(town="nope"), "town must be an object"),
        (lambda m: m.update(town={"area": "A", "accent": "#fff"}), "town: missing blurb"),
        (lambda m: m.update(town={"area": "A", "accent": "#fff", "blurb": "B", "thought": " "}), "town: missing thought"),
        # In js/data.js "__proto__" sets the prototype, so values under it would skip validation.
        (lambda m: m.update({"__proto__": {"links": [{"label": "x", "url": "javascript:alert(1)"}]}}), "__proto__"),
        (lambda m: m.update(items=[{"name": "n", "blurb": "b", "__proto__": {"url": "javascript:alert(1)"}}]), "__proto__"),
    ],
)
def test_bad_landmarks_are_rejected(site, change, message):
    broken = copy.deepcopy(site)
    change(broken["landmarks"][0])
    with pytest.raises(build.SiteError, match=message):
        build.validate_site(broken)


def test_links_to_generated_post_pages_are_accepted(site):
    slug = build.load_posts()[0]["slug"]
    site["landmarks"][0]["links"] = [
        {"label": "x", "url": f"blog/{slug}.html"},
        {"label": "y", "url": "list.html"},
        {"label": "CV", "url": "cv.html"},
    ]
    site["landmarks"][0]["items"] = [{"name": "n", "blurb": "b", "url": f"blog/{slug}.html"}]
    build.validate_site(site)


def test_duplicate_ids_are_rejected(site):
    site["landmarks"].append(copy.deepcopy(site["landmarks"][0]))
    with pytest.raises(build.SiteError, match="duplicate id"):
        build.validate_site(site)


def test_post_front_matter_and_markdown(tmp_path):
    post = tmp_path / "a-post.md"
    post.write_text("---\ntitle: A post\ndate: 2026-01-02\nsummary: Short.\n---\n\nHello *there*.\n")
    parsed = build.parse_post(post)
    assert parsed["slug"] == "a-post"
    assert parsed["date"] == "2026-01-02"
    assert "<em>there</em>" in parsed["body"]


@pytest.mark.parametrize(
    "text, message",
    [
        ("no front matter", "front matter block"),
        ("---\ntitle: T\ndate: 2026-01-02\n---\nbody", "needs summary"),
        ("---\ntitle: T\ndate: tomorrow\nsummary: S\n---\nbody", "YYYY-MM-DD"),
        ("---\ntitle: T\ndate: 2026-01-02\nsummary: S\n---\n<BASE target=\"_blank\">", "<base> element"),
        ("---\ntitle: T\ndate: 2026-01-02\nsummary: S\n---\n<div>\n<base", "<base> element"),
    ],
)
def test_bad_posts_are_rejected(tmp_path, text, message):
    post = tmp_path / "a-post.md"
    post.write_text(text)
    with pytest.raises(build.SiteError, match=message):
        build.parse_post(post)


def test_base_card_is_not_a_base_element(tmp_path):
    post = tmp_path / "a-post.md"
    post.write_text("---\ntitle: T\ndate: 2026-01-02\nsummary: S\n---\n<base-card>hi</base-card>")
    assert "<base-card>" in build.parse_post(post)["body"]


def test_generated_pages_cannot_run_script(site):
    # Markdown passes raw HTML through, so every page build.py writes forbids inline script, plugins and <base>.
    # Only the CV may load a script file, for the visit counter.
    cv = build.render_cv(site).split("</head>")[0]
    assert """content="script-src 'self'; connect-src https://us.i.posthog.com; object-src 'none'; base-uri 'none'">""" in cv
    head = build.page("T", "d", "").split("</head>")[0]
    assert "<script" not in head
    assert """<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; base-uri 'none'">""" in head


def test_post_file_name_must_be_exactly_a_slug(tmp_path):
    # A pattern ending in $ also matches before a trailing newline.
    post = tmp_path / "a-post\n.md"
    post.write_text("---\ntitle: T\ndate: 2026-01-02\nsummary: S\n---\nbody")
    with pytest.raises(build.SiteError, match="lowercase-with-dashes"):
        build.parse_post(post)


def test_posts_are_listed_newest_first(tmp_path):
    (tmp_path / "posts").mkdir()
    for slug, day in [("old", "2025-01-01"), ("new", "2026-06-01")]:
        (tmp_path / "posts" / f"{slug}.md").write_text(f"---\ntitle: {slug}\ndate: {day}\nsummary: s\n---\nbody")
    assert [p["slug"] for p in build.load_posts(tmp_path)] == ["new", "old"]


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("https://www.ownthread.com", "https://www.ownthread.com/?utm_source=marklinsey.com&utm_medium=referral"),
        ("https://espressomap.app/", "https://espressomap.app/?utm_source=marklinsey.com&utm_medium=referral"),
        (
            "https://example.com/demo?tab=1#top",
            "https://example.com/demo?tab=1&utm_source=marklinsey.com&utm_medium=referral#top",
        ),
        (
            "https://example.com/?a=1&",
            "https://example.com/?a=1&utm_source=marklinsey.com&utm_medium=referral",
        ),
        (
            "https://example.com/?UTM_SOURCE=custom",
            "https://example.com/?UTM_SOURCE=custom&utm_medium=referral",
        ),
        ("https://github.com/mlinsey/marklinsey.com", "https://github.com/mlinsey/marklinsey.com"),
        ("https://gist.github.com/mlinsey", "https://gist.github.com/mlinsey"),
        ("https://www.linkedin.com/in/mark-linsey-a38b773/", "https://www.linkedin.com/in/mark-linsey-a38b773/"),
        ("https://x.com/mlinsey", "https://x.com/mlinsey"),
        ("https://marklinsey.com/cv.html", "https://marklinsey.com/cv.html"),
        ("blog/index.html", "blog/index.html"),
        ("mailto:hello@marklinsey.com", "mailto:hello@marklinsey.com"),
    ],
)
def test_add_referrer_tags_project_links_only(raw, expected):
    assert build.add_referrer(raw) == expected
    assert build.add_referrer(expected) == expected


def test_all_hidden_landmarks_are_rejected(site):
    for mark in site["landmarks"]:
        mark["hidden"] = True
    with pytest.raises(build.SiteError, match="no visible landmarks"):
        build.validate_site(site)


def test_outbound_project_links_carry_referrer_and_policy(site):
    visible_urls = [
        link["url"]
        for mark in build.visible_landmarks(site)
        for link in mark.get("links", [])
        if link["url"].startswith("https://") and "github.com" not in link["url"]
    ]
    assert len(visible_urls) == 7

    data_js = (ROOT / "js" / "data.js").read_text()
    list_html = (ROOT / "list.html").read_text()
    cv_html = (ROOT / "cv.html").read_text()
    cv_projects = cv_html.split('<ul class="cv-projects">')[1].split("</ul>")[0]
    for url in visible_urls:
        tagged = build.add_referrer(url)
        assert "utm_source=marklinsey.com" in tagged
        assert "utm_medium=referral" in tagged
        assert tagged in data_js
        assert tagged.replace("&", "&amp;") in list_html
        assert tagged.replace("&", "&amp;") in cv_projects

    # Hidden landmarks do not leak into js/data.js, list.html or cv.html#projects.
    for mark in site["landmarks"]:
        if mark.get("hidden"):
            assert f'"id": "{mark["id"]}"' not in data_js
            assert f'href="index.html#{mark["id"]}"' not in list_html
            assert f'index.html#{mark["id"]}' not in cv_projects

    # GitHub links stay untagged, and outbound links keep Referer intact (no noreferrer).
    assert "github.com/mlinsey/marklinsey.com?" not in data_js
    assert "github.com/mlinsey/Fairy-Stockfish?" not in data_js
    assert "noreferrer" not in list_html
    assert "noreferrer" not in cv_html

    # Prose project links in data/cv.html carry referrer params.
    cv_source = (ROOT / "data" / "cv.html").read_text()
    for prose_host in (
        "https://lanternreader.com/",
        "https://www.lanternpodcasts.com/",
        "https://www.ownthread.com/",
    ):
        assert f'{prose_host}?utm_source=marklinsey.com&amp;utm_medium=referral' in cv_source

    pages = [*ROOT.glob("*.html"), *(ROOT / "blog").glob("*.html")]
    for page_path in pages:
        assert '<meta name="referrer" content="strict-origin-when-cross-origin">' in page_path.read_text(), page_path.name


def test_crossboard_copy_includes_checkers(site):
    crossboard = next(mark for mark in site["landmarks"] if mark["id"] == "crossboard")
    assert "checkers" in crossboard["summary"].lower()
    assert "checkers" in crossboard["blurb"].lower()
    assert "checkers" in (ROOT / "js" / "data.js").read_text().lower()
    assert "checkers" in (ROOT / "list.html").read_text().lower()
    assert "checkers" in (ROOT / "cv.html").read_text().lower()
    plots_script = "global.window = {}; require('./js/tsuki-plots.js'); console.log(JSON.stringify(window.TsukiPlots.entries.crossboard))"
    entry = json.loads(subprocess.check_output(["node", "-e", plots_script], cwd=ROOT))
    assert "rabbit" in entry[3].lower() and "checkers" in entry[3].lower()
