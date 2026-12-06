#!/usr/bin/env python3
"""
prerender.py — bake a crawlable text version of the homepage into index.html.

Why: the site renders its portfolio from JSON via JavaScript at runtime, so
crawlers that don't run JS (many AI answer-engines) see an almost-empty page.
This injects the real content (bio, 28 films, section summaries) as plain HTML
inside a #prerender-seo block. An inline script removes that block the instant
JavaScript runs, so human visitors get the normal interactive site with no
duplication and no flash — it's a fallback for machines only.

Idempotent: re-run any time content changes (it replaces the region between the
prerender markers). Run from the repo root:  python3 prerender.py
"""
import hashlib
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "index.html"

START = "<!-- prerender:start (SEO fallback for non-JS crawlers — regenerate with: python3 prerender.py) -->"
END = "<!-- prerender:end -->"


def load(name, default):
    try:
        return json.loads((ROOT / "data" / name).read_text(encoding="utf-8"))
    except Exception:
        return default


def esc(s):
    return html.escape(str(s or "").strip())


def build_block():
    site = load("site.json", {})
    videos = load("videos.json", {}).get("videos", [])
    photos = load("photos.json", {})
    bts = load("bts.json", [])
    pages = load("pages.json", {}).get("pages", [])

    clients = load("clients.json", {}).get("clients", [])

    photo_n = len(photos.get("images", photos) if isinstance(photos, dict) else photos)
    bts_n = len(bts.get("items", bts) if isinstance(bts, dict) else bts)

    # Mirror the live page: a section hidden in site.json stays out of the text too.
    hidden = {s.get("slug") for s in site.get("homepage_sections", []) if s.get("visible") is False}

    # Electra: the short film's info block
    electra = {}
    for p in pages:
        if p.get("slug") == "electra-film":
            electra = next((b for b in p.get("blocks", []) if b.get("type") == "info_box"), {})

    # About body + skills from pages.json
    about_paras, skills = [], []
    for p in pages:
        if p.get("slug") == "about":
            for b in p.get("blocks", []):
                if b.get("body"):
                    about_paras = [x.strip() for x in b["body"].split("\n") if x.strip()]
                if b.get("skills"):
                    skills = b["skills"]

    email = esc(site.get("contact", {}).get("email", "ash@marshallvisuals.com"))
    yt = esc(site.get("social", {}).get("youtube", "https://www.youtube.com/cod4ash"))
    li = esc(site.get("social", {}).get("linkedin", ""))

    out = ['<div id="prerender-seo">']
    out.append("<h1>Ash Marshall — Corporate Video Director &amp; Filmmaker in London</h1>")
    out.append(
        "<p>London-based videographer and director creating cinematic corporate films, "
        "brand content and music videos for brands across the UK and internationally.</p>"
    )

    if about_paras:
        out.append("<h2>About Ash Marshall</h2>")
        out += [f"<p>{esc(p)}</p>" for p in about_paras]
    # Tools deliberately left out: the site sells stories and ideas, not software.

    if videos and "home" not in hidden:
        work = load("videos.json", {})
        chapters = [c for c in work.get("chapters", []) if c.get("id")]
        opener = next((v for v in videos if v.get("youtubeId") == work.get("opener")), None)
        if "chapters" not in work:
            chapters, opener = [{"id": "_all", "name": "", "blurb": ""}], videos[0]

        def film_li(v):
            sub = esc(v.get("sub"))
            return f"<li>{esc(v.get('title'))}" + (f" — {sub}" if sub else "") + "</li>"

        groups = []
        for c in chapters:
            films = [v for v in videos if v is not opener and (c["id"] == "_all" or v.get("chapter") == c["id"])]
            if films:
                groups.append((c, films))
        shown = sum(len(f) for _, f in groups) + (1 if opener else 0)
        out.append(f"<h2>Selected Work — {shown} films</h2>")
        out.append("<ul>")
        if opener:
            out.append(film_li(opener))
        for c, films in groups:
            if not c.get("name"):
                out += [film_li(v) for v in films]
                continue
            blurb = esc(c.get("blurb"))
            out.append(f"<li>{esc(c.get('name'))}" + (f" — {blurb}" if blurb else "")
                       + "<ul>" + "".join(film_li(v) for v in films) + "</ul></li>")
        out.append("</ul>")

    # Archive: client names only. "Inspire" holds other people's reference
    # videos, so it must never be presented to crawlers as Ash's work.
    groups = [c for c in clients if c.get("name") and c["name"].strip().lower() != "inspire"
              and any(v.get("youtubeId") for v in c.get("videos", []))]
    if groups and "client-work" not in hidden:
        films = sum(len([v for v in c.get("videos", []) if v.get("youtubeId")]) for c in groups)
        out.append(f"<h2>The Archive — {films} films for {len(groups)} clients</h2>")
        out.append("<ul>" + "".join(f"<li>{esc(c['name'])}</li>" for c in groups) + "</ul>")

    if electra and "electra-film" not in hidden:
        year = esc(electra.get("year"))
        out.append("<h2>Electra — short film" + (f" ({year})" if year else "") + "</h2>")
        if electra.get("body"):
            out.append(f"<p>{esc(electra['body'].split(chr(10) * 2)[0])}</p>")
        awards = [a for a in electra.get("awards", []) if a]
        if awards:
            out.append("<p><strong>Awards:</strong> " + esc(", ".join(awards)) + "</p>")

    if photo_n and "photography" not in hidden:
        out.append("<h2>Photography &amp; Design</h2>")
        out.append(f"<p>{photo_n} stills — event coverage, portraits and graphic design.</p>")
    if bts_n and "bts" not in hidden:
        out.append("<h2>Behind the Scenes</h2>")
        out.append(f"<p>{bts_n} behind-the-scenes frames from shoots and productions.</p>")

    out.append("<h2>Contact</h2>")
    contact = (
        "<p>Available for commercial and creative briefs across the UK and internationally. "
        f'Email <a href="mailto:{email}">{email}</a>'
    )
    if li:
        contact += f', or connect on <a href="{li}">LinkedIn</a>'
    if yt:
        contact += f' and <a href="{yt}">YouTube</a>'
    contact += ".</p>"
    out.append(contact)
    out.append("</div>")

    remover = (
        "<script>/* Remove the SEO fallback once JS is available; visitors get the "
        "interactive site. */(function(){var e=document.getElementById('prerender-seo');"
        "if(e&&e.parentNode)e.parentNode.removeChild(e);})();</script>"
    )
    return "\n" + START + "\n" + "\n".join(out) + "\n" + remover + "\n" + END + "\n"


def stamp_assets(src, base=None, pattern=r"(?:static|c)/[^\"?#]+\.(?:css|js)"):
    """Give every local stylesheet/script a ?v= fingerprint of its contents.
    GitHub Pages lets browsers keep CSS/JS for 4 hours, so without this a
    publish that changes code shows the old code (with new data) for hours."""
    def repl(m):
        attr, path = m.group(1), m.group(2)
        f = (base or ROOT) / path
        if not f.is_file():
            return m.group(0)
        h = hashlib.sha1(f.read_bytes()).hexdigest()[:8]
        return f'{attr}="{path}?v={h}"'
    return re.sub(r'(href|src)="(' + pattern + r')(?:\?v=[^"]*)?"', repl, src)


def main():
    src = INDEX.read_text(encoding="utf-8")
    block = build_block()

    if START in src and END in src:
        src = re.sub(re.escape(START) + r".*?" + re.escape(END), block.strip(), src, flags=re.S)
    else:
        # Insert right after the opening <body ...> tag
        src = re.sub(r"(<body[^>]*>)", r"\1" + block, src, count=1)

    src = stamp_assets(src)
    INDEX.write_text(src, encoding="utf-8")
    iso = ROOT / "iso" / "index.html"   # the hidden wall's own css/js
    if iso.exists():
        isrc = iso.read_text(encoding="utf-8")
        isrc2 = stamp_assets(isrc, iso.parent, r"iso\.(?:css|js)")
        if isrc2 != isrc:
            iso.write_text(isrc2, encoding="utf-8")
    n = block.count("<li>")
    print(f"prerender.py: baked SEO fallback into index.html ({n} films listed).")


if __name__ == "__main__":
    main()
