# /// script
# requires-python = ">=3.11"
# dependencies = ["markdown>=3.6"]
# ///
"""Build the generated parts of the site.

Sources: data/projects.json, data/cv.html and posts/*.md.
Outputs: Blog button visibility in index.html, js/data.js, js/preview-data.js,
cv.html, list.html, blog/index.html, blog/<slug>.html,
assets/tsuki-file.js and assets/town-file.js.

    uv run build.py          # write the outputs
    uv run build.py --check  # validate, and fail if the outputs are stale
"""

from __future__ import annotations

import base64
import html
import json
import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import markdown

ROOT = Path(__file__).parent
DISTRICTS = (
    ("main", "Main Street", "startup ideas"),
    ("brookside", "Brookside", "personal software"),
    ("workshop", "Workshop Row", "fun stuff"),
)
DISTRICT_IDS = {key for key, _, _ in DISTRICTS}
STATUSES = {"live", "active", "log"}
STATUS_LABELS = {"live": "Live", "active": "Active", "log": "Blog"}
SLUG = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
REFERRER_PARAMS = (
    ("utm_source", "marklinsey.com"),
    ("utm_medium", "referral"),
)
SKIP_REFERRER_HOSTS = {
    "github.com",
    "x.com",
    "twitter.com",
    "linkedin.com",
    "marklinsey.com",
}


def add_referrer(url: str) -> str:
    """Attach UTM referrer parameters to outbound project site links."""
    if not url.startswith(("https://", "http://")):
        return url
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    if host in SKIP_REFERRER_HOSTS or any(host.endswith(f".{skip}") for skip in SKIP_REFERRER_HOSTS):
        return url
    existing = {key.lower() for key, _ in parse_qsl(parts.query, keep_blank_values=True)}
    extra = urlencode([(key, value) for key, value in REFERRER_PARAMS if key not in existing])
    if not extra:
        return url
    base_query = parts.query.rstrip("&")
    query = f"{base_query}&{extra}" if base_query else extra
    return urlunsplit((parts.scheme, parts.netloc, parts.path or "/", query, parts.fragment))


class SiteError(Exception):
    """The site's source data is invalid."""


def check_url(url: object, where: str, generated_pages: set[str]) -> None:
    # An allow-list: the town and list.html put these URLs straight into href.
    if not isinstance(url, str) or not url:
        raise SiteError(f"{where}: missing url")
    if url.startswith(("https://", "mailto:")) or url in generated_pages:
        return
    if url.startswith("blog/"):
        raise SiteError(f"{where}: {url!r} is no blog page this build generates")
    raise SiteError(f"{where}: {url!r} must be https://, mailto: or a page this build generates")


def generated_page_urls(posts: list[dict]) -> set[str]:
    return {"list.html", "cv.html", "blog/index.html"} | {f"blog/{post['slug']}.html" for post in posts}


def reject_proto_keys(value: object) -> None:
    # js/data.js is a JS object literal, where a "__proto__" key sets the prototype instead of
    # adding a field, so values under it would reach the page without being validated.
    if isinstance(value, dict):
        if "__proto__" in value:
            raise SiteError('"__proto__" cannot be a key in data/projects.json')
        value = list(value.values())
    if isinstance(value, list):
        for child in value:
            reject_proto_keys(child)


def visible_landmarks(site: dict) -> list[dict]:
    return [mark for mark in site.get("landmarks", []) if not mark.get("hidden")]


def hidden_landmarks(site: dict) -> list[dict]:
    return [mark for mark in site.get("landmarks", []) if mark.get("hidden")]


def published_posts(posts: list[dict]) -> list[dict]:
    return [post for post in posts if not post.get("placeholder")]


def validate_site(site: dict, root: Path = ROOT, generated_pages: set[str] | None = None) -> None:
    reject_proto_keys(site)
    if generated_pages is None:
        generated_pages = generated_page_urls(load_posts(root))
    seen: set[str] = set()
    for mark in site.get("landmarks", []):
        where = f"landmark {mark.get('id', '?')!r}"
        require_text(mark, ("id", "name", "blurb"), where)
        if "summary" in mark:
            require_text(mark, ("summary",), where)
        if "cv_url" in mark:
            check_url(mark["cv_url"], where, generated_pages)
        if "town" in mark:
            town = mark["town"]
            if not isinstance(town, dict):
                raise SiteError(f"{where}: town must be an object")
            require_text(town, ("area", "accent", "blurb"), f"{where} town")
            for optional_key in ("thought", "activity"):
                if optional_key in town:
                    require_text(town, (optional_key,), f"{where} town")
        if "hidden" in mark and not isinstance(mark["hidden"], bool):
            raise SiteError(f"{where}: hidden must be true or false")
        if not SLUG.fullmatch(mark["id"]):
            raise SiteError(f"{where}: id must be lowercase-with-dashes")
        if mark["id"] in seen:
            raise SiteError(f"{where}: duplicate id")
        seen.add(mark["id"])
        if mark.get("district") not in DISTRICT_IDS:
            raise SiteError(f"{where}: unknown district {mark.get('district')!r}")
        if mark.get("status") not in STATUSES:
            raise SiteError(f"{where}: unknown status {mark.get('status')!r}")
        for link in mark.get("links", []):
            require_text(link, ("label",), f"{where} link")
            check_url(link.get("url"), where, generated_pages)
        for item in mark.get("items", []):
            require_text(item, ("name", "blurb"), f"{where} item")
            if "url" in item:
                check_url(item["url"], where, generated_pages)
    if not seen:
        raise SiteError("no landmarks")
    if not visible_landmarks(site):
        raise SiteError("no visible landmarks")


def require_text(thing: dict, keys: tuple[str, ...], where: str) -> None:
    for key in keys:
        if not isinstance(thing.get(key), str) or not thing[key].strip():
            raise SiteError(f"{where}: missing {key}")


def parse_post(path: Path) -> dict:
    text = path.read_text()
    match = re.match(r"^---\n(.*?)\n---\n(.*)$", text, flags=re.S)
    if not match:
        raise SiteError(f"{path.name}: needs a '---' front matter block")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if not line.strip():
            continue
        key, sep, value = line.partition(":")
        if not sep:
            raise SiteError(f"{path.name}: bad front matter line {line!r}")
        meta[key.strip()] = value.strip()
    for key in ("title", "date", "summary"):
        if not meta.get(key):
            raise SiteError(f"{path.name}: front matter needs {key}")
    try:
        day = date.fromisoformat(meta["date"])
    except ValueError as error:
        raise SiteError(f"{path.name}: date must be YYYY-MM-DD") from error
    if not SLUG.fullmatch(path.stem):
        raise SiteError(f"{path.name}: file name must be lowercase-with-dashes")
    body = markdown.markdown(match.group(2), extensions=["fenced_code", "smarty"])
    # The page's CSP blocks a <base> href but not its target, which would retarget every link.
    # Match where an HTML tokenizer ends the tag name (whitespace, /, > or the end of the body),
    # so <base-card> passes. <base> in a comment is still refused: comment parsing has bypasses.
    if re.search(r"<base(?![^\t\n\f\r />])", body, flags=re.I):
        raise SiteError(f"{path.name}: posts cannot contain a <base> element")
    return {
        "slug": path.stem,
        "title": meta["title"],
        "date": day.isoformat(),
        "summary": meta["summary"],
        "body": body,
        "placeholder": meta.get("placeholder", "").lower() == "true",
    }


def load_posts(root: Path = ROOT) -> list[dict]:
    posts = [parse_post(path) for path in sorted((root / "posts").glob("*.md"))]
    return sorted(posts, key=lambda post: (post["date"], post["slug"]), reverse=True)


def page(title: str, description: str, body: str, *, root_prefix: str = "../", footer: str | None = None,
         counted: bool = False) -> str:
    foot = footer or (
        f'<a href="{root_prefix}index.html">Back to TsukiLand</a>'
        f' · <a href="{root_prefix}blog/index.html">The Gazette</a>'
        f' · <a href="{root_prefix}list.html">Plain list of projects</a>'
    )
    # Only a counted page runs script: the visit counter in js/pageview.js.
    policy = "script-src 'self'; connect-src https://us.i.posthog.com" if counted else "script-src 'none'"
    counter = f'\n  <script async src="{root_prefix}js/pageview.js"></script>' if counted else ""
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="{policy}; object-src 'none'; base-uri 'none'">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html.escape(title)}</title>
  <meta name="description" content="{html.escape(description, quote=True)}">
  <link rel="icon" href="{root_prefix}assets/icon.svg">
  <link rel="stylesheet" href="{root_prefix}css/site.css">{counter}
</head>
<body>
  <main class="paper">
{body}
    <p class="paper-foot">{foot}</p>
  </main>
</body>
</html>
"""


def render_link(label: str, url: str) -> str:
    url = add_referrer(url)
    external = url.startswith(("https://", "http://"))
    attrs = f'href="{html.escape(url, quote=True)}"'
    if external:
        attrs += ' target="_blank" rel="noopener"'
    suffix = ' <span class="ext" aria-hidden="true">↗</span>' if external else ""
    return f"<a {attrs}>{html.escape(label)}{suffix}</a>"


def render_post(post: dict) -> str:
    body = f"""    <header class="paper-head">
      <p class="paper-kicker"><a href="index.html">The Gazette</a></p>
      <h1>{html.escape(post['title'])}</h1>
      <p class="post-date"><time datetime="{post['date']}">{post['date']}</time></p>
    </header>
    <article class="prose">
{post['body']}
    </article>"""
    return page(f"{post['title']} · TsukiLand", post["summary"], body)


def render_blog_index(posts: list[dict]) -> str:
    entries = "\n".join(
        f"""        <li class="entry">
          <h3><a href="{post['slug']}.html">{html.escape(post['title'])}</a></h3>
          <p><time datetime="{post['date']}">{post['date']}</time> · {html.escape(post['summary'])}</p>
        </li>"""
        for post in posts
    )
    body = f"""    <header class="paper-head">
      <p class="paper-kicker">TsukiLand press</p>
      <h1>The Gazette</h1>
      <p class="paper-lede">Mark Linsey's blog.</p>
    </header>
    <section class="zone-list">
      <ul class="entries">
{entries}
      </ul>
    </section>"""
    return page("The Gazette · TsukiLand", "Mark Linsey's blog.", body)


def render_list(site: dict, posts: list[dict]) -> str:
    visible = visible_landmarks(site)
    public_posts = published_posts(posts)
    sections: list[str] = []
    for district_id, heading, sub in DISTRICTS:
        rows: list[str] = []
        for mark in visible:
            if mark["district"] != district_id or mark["id"] == "blog":
                continue
            tag = f'<span class="tag tag-{mark["status"]}">{html.escape(STATUS_LABELS[mark["status"]])}</span>'
            links = mark.get("links", [])
            town_link = {"label": "Visit in town", "url": f"index.html#{mark['id']}"}
            all_links = [*links, town_link]
            links_html = " ".join(render_link(l["label"], l["url"]) for l in all_links)
            items_html = ""
            if mark.get("items"):
                sub_rows = "\n".join(
                    f"""            <li><strong>{html.escape(item['name'])}</strong> — {html.escape(item['blurb'])}{(' ' + render_link('Link', item['url'])) if item.get('url') else ''}</li>"""
                    for item in mark["items"]
                )
                items_html = f'\n          <ul class="sub-entries">\n{sub_rows}\n          </ul>'
            rows.append(
                f"""        <li class="entry">
          <h3>{html.escape(mark['name'])} {tag}</h3>
          <p>{html.escape(mark['blurb'])}</p>{items_html}
          <p class="entry-links">{links_html}</p>
        </li>"""
            )
        if not rows:
            continue
        sections.append(
            f"""    <section class="zone-list">
      <h2>{html.escape(heading)} <small>{html.escape(sub)}</small></h2>
      <ul class="entries">
{chr(10).join(rows)}
      </ul>
    </section>"""
        )

    if public_posts:
        post_rows = "\n".join(
            f"""        <li class="entry">
          <h3><a href="blog/{post['slug']}.html">{html.escape(post['title'])}</a></h3>
          <p><time datetime="{post['date']}">{post['date']}</time> · {html.escape(post['summary'])}</p>
        </li>"""
            for post in public_posts
        )
        sections.append(
            f"""    <section class="zone-list">
      <h2>The Gazette <small>notes and dispatches</small></h2>
      <ul class="entries">
{post_rows}
      </ul>
    </section>"""
        )

    body = f"""    <header class="paper-head">
      <p class="paper-kicker">Town directory</p>
      <h1>TsukiLand</h1>
      <p class="paper-lede">Mark Linsey's projects, without the walking. <a href="index.html">Explore the town with Tsuki</a></p>
    </header>
{chr(10).join(sections)}"""
    footer = (
        '<a href="index.html">Explore TsukiLand</a> · <a href="cv.html">CV</a>'
        ' · <a href="contact.html">Contact Mark</a>'
        + (' · <a href="blog/index.html">The Gazette</a>' if public_posts else '')
    )
    return page(
        "Directory · TsukiLand",
        "Plain list of Mark Linsey's projects in TsukiLand.",
        body,
        root_prefix="",
        footer=footer,
    )


def render_cv(site: dict, root: Path = ROOT) -> str:
    rows = []
    for mark in visible_landmarks(site):
        if mark["id"] == "blog":
            continue
        town = f"index.html#{mark['id']}"
        url = mark.get("cv_url") or (mark["links"][0]["url"] if mark.get("links") else town)
        name = render_link(mark["name"], url)
        summary = html.escape(mark.get("summary", mark["blurb"]))
        courses = ""
        if mark.get("items"):
            items = ", ".join(
                render_link(item["name"], item["url"]) if item.get("url") else html.escape(item["name"])
                for item in mark["items"]
            )
            courses = f' <span>({items})</span>'
        rows.append(f"        <li>{name} — {summary}{courses}</li>")
    body = (root / "data" / "cv.html").read_text().rstrip() + f"""
    <section id="projects" class="cv-section">
      <h2>Projects</h2>
      <ul class="cv-projects">
{chr(10).join(rows)}
      </ul>
    </section>"""
    return page(
        "Mark Linsey · CV",
        "Mark Linsey’s work in software, from Crowdbooster and Google to Lantern and Ownthread, and a list of projects.",
        body,
        root_prefix="",
        footer='<a href="contact.html">Contact Mark</a> · <a href="index.html">Back to TsukiLand</a>',
        counted=True,
    )


def build_outputs(root: Path = ROOT) -> dict[Path, str]:
    site = json.loads((root / "data" / "projects.json").read_text())
    posts = load_posts(root)
    validate_site(site, root, generated_page_urls(posts))
    for mark in site["landmarks"]:
        for link in mark.get("links", []):
            link["url"] = add_referrer(link["url"])
        for item in mark.get("items", []):
            if "url" in item:
                item["url"] = add_referrer(item["url"])
    # Keep the handwritten homepage intact except for this one attribute.
    # The link must work before the game loads, including with JavaScript off.
    public_posts = published_posts(posts)
    hidden = "" if public_posts else " hidden"
    homepage, matches = re.subn(
        r'id="blog-link"(?: hidden)?', f'id="blog-link"{hidden}', (root / "index.html").read_text()
    )
    if matches != 1:
        raise SiteError('index.html needs one id="blog-link"')
    public_site = {
        "landmarks": visible_landmarks(site),
        "posts": [
            {"title": p["title"], "date": p["date"], "summary": p["summary"], "url": f"blog/{p['slug']}.html"}
            for p in public_posts
        ],
    }
    preview_site = {
        "landmarks": hidden_landmarks(site),
        "posts": [
            {"title": p["title"], "date": p["date"], "summary": p["summary"], "url": f"blog/{p['slug']}.html"}
            for p in posts
        ],
    }
    data = json.dumps(public_site, indent=2, ensure_ascii=False)
    preview_data = json.dumps(preview_site, indent=2, ensure_ascii=False)
    outputs = {
        root / "js" / "data.js": f"// Generated by build.py from data/projects.json and posts/. Do not edit.\nwindow.SITE = {data};\n",
        root / "js" / "preview-data.js": f"// Generated by build.py from hidden landmarks in data/projects.json. Loaded only for secret ?preview= URLs. Do not edit.\nwindow.SITE_PREVIEW = {preview_data};\n",
        root / "list.html": render_list(site, posts),
        root / "cv.html": render_cv(site, root),
        root / "index.html": homepage,
        root / "blog" / "index.html": render_blog_index(posts),
    }
    for name, key in [("tsuki", "TsukiModelBytes"), ("town", "TownModelBytes")]:
        model = (root / "assets" / f"{name}.glb").read_bytes()
        packed = base64.b64encode(model).decode("ascii")
        outputs[root / "assets" / f"{name}-file.js"] = (
            f"// Generated from {name}.glb for direct-file playback.\nwindow.{key} = '{packed}';\n"
        )
    for post in posts:
        outputs[root / "blog" / f"{post['slug']}.html"] = render_post(post)
    return outputs


def stale_files(outputs: dict[Path, str], root: Path = ROOT) -> list[str]:
    problems = [
        f"{path.relative_to(root)} is out of date"
        for path, text in outputs.items()
        if not path.exists() or path.read_text() != text
    ]
    problems += [
        f"{path.relative_to(root)} has no post behind it"
        for path in (root / "blog").glob("*.html")
        if path not in outputs
    ]
    return problems


def main(argv: list[str]) -> int:
    try:
        outputs = build_outputs()
    except SiteError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    if "--check" in argv:
        problems = stale_files(outputs)
        for problem in problems:
            print(f"error: {problem} (run: uv run build.py)", file=sys.stderr)
        return 1 if problems else 0
    for path, text in outputs.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        print(f"wrote {path.relative_to(ROOT)}")
    for path in (ROOT / "blog").glob("*.html"):
        if path not in outputs:
            path.unlink()
            print(f"removed {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
