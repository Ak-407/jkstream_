"""Recruitment listings and board notices from fixed, attributed sources."""
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from threading import Lock
from time import monotonic
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup

JOBS = "https://www.freejobalert.com/jk-government-jobs/"
BOARDS = {"jkssb": "https://jkssb.nic.in/WhatsNew.html", "jkpsc": "https://jkpsc.nic.in/"}


def page(url):
    response = requests.get(url, timeout=(2, 4))
    response.raise_for_status()
    return response.content


def link(base, node):
    try:
        url = urljoin(base, node.get("href", "").strip())
        parsed = urlsplit(url)
        host = urlsplit(base).hostname.removeprefix("www.")
        if parsed.scheme in ("https", "http") and parsed.netloc in (host, "www." + host):
            return parsed._replace(scheme="https", fragment="").geturl()
    except ValueError:
        pass
    return ""


def content(node):
    return " ".join(node.stripped_strings) if node else ""


def parse_jobs(html):
    result = {}
    for row in BeautifulSoup(html, "html.parser").select("table.kar-jobs tr"):
        anchor = row.select_one(".kar-c-title a[href], .kar-c-act a[href]")
        url = link(JOBS, anchor) if anchor else ""
        if not url or url in result or url == JOBS:
            continue

        def field(key):
            cell = row.select_one(".kar-c-" + key)
            return content(cell.select_one(".kar-t-mob") or cell) if cell else ""

        def date(key):
            value = field(key).replace("/", "-")
            for fmt in ("%d-%m-%Y", "%d-%m-%y"):
                try:
                    return datetime.strptime(value, fmt).strftime("%d-%m-%Y")
                except ValueError:
                    continue
            return ""

        title = content(row.select_one(".kar-c-title .kar-t-desk")) or field("title") or field("post")
        if title and field("board"):
            result[url] = dict(title=title, organization=field("board"), posts=field("post"),
                               vacancies=field("vac"), qualification=field("qual"), advt=field("advt"),
                               post_date=date("date"), last_date=date("last"), link=url)
    return list(result.values())


_page_lock = Lock()
_cached_page = None


def recruitment_page():
    """Share one publisher request across the job table and update feeds."""
    global _cached_page
    with _page_lock:
        if not _cached_page or monotonic() - _cached_page[0] >= 300:
            html = page(JOBS)
            if html:
                _cached_page = monotonic(), html
        return _cached_page[1] if _cached_page else b""


def scrape_jobs():
    return parse_jobs(recruitment_page())


def parse_updates(html):
    soup = BeautifulSoup(html, "html.parser")
    table = soup.select_one("table.kar-jobs")
    items = [dict(group="regional", title=job["title"], link=job["link"], date=job["last_date"])
             for job in parse_jobs(str(table))] if table else []
    selectors = {
        "trending": ".qlw-body a[href]",
        "new": ".nuw-item a[href]",
        "latest": "#fja-tab-latest .fja-row a[href]",
        "biggest": "#fja-tab-viewed .fja-row a[href]",
        "reminders": ".fja-ldr-widget a.fja-ldr-item[href]",
    }
    for group, selector in selectors.items():
        seen = set()
        for anchor in soup.select(selector):
            url = link(JOBS, anchor)
            title = content(anchor.select_one(".fja-ldr-title") or anchor)
            if not title or not url or url == JOBS or url in seen:
                continue
            seen.add(url)
            date = content(anchor.select_one(".fja-ldr-date"))
            badge = content(anchor.parent.select_one(".fja-badge"))
            items.append(dict(group=group, title=title, link=url, date=date, badge=badge))
    return items


def scrape_updates():
    return parse_updates(recruitment_page())


def official(board, html):
    items = {}
    for anchor in BeautifulSoup(html, "html.parser").select("a[href]"):
        url = link(BOARDS[board], anchor)
        if not url or not re.search(r"\.pdf(?:\?|$)|/Downloader\d*\.ashx\?", url, re.I):
            continue
        block = anchor.find_parent(["tr", "li"]) or anchor
        title = content(anchor)
        if len(title) < 12:
            title = content(block)
        if len(title) < 12 or (block == anchor and not re.search(
                r"exam|interview|recruit|admit|notice|notification|result|selection|verification|advertis|syllabus|answer key", title, re.I)):
            continue
        date = re.search(r"\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b", content(block))
        items[url] = dict(title=title[:280], link=url, date=date[0] if date else "", source=board.upper())
        if len(items) == 6:
            break
    return list(items.values())


def reports(board, html):
    items = {}
    for article in BeautifulSoup(html, "html.parser").select("article"):
        anchor = article.select_one("h2 a[href],h3 a[href]")
        stamp = article.select_one("time[datetime]")
        title = content(anchor)
        if not stamp or board not in title.lower():
            continue
        url = link("https://jkadworld.com/", anchor)
        if not url or not re.match(r"/jammu-kashmir-(notifications|results|jobs|admit|answer|syllabus)", urlsplit(url).path):
            continue
        try:
            date = datetime.strptime(stamp["datetime"][:10], "%Y-%m-%d")
        except ValueError:
            continue
        items[url] = dict(title=title[:280], link=url, date=date.strftime("%d %b %Y"), source="JKAdworld")
    return sorted(items.values(), key=lambda item: datetime.strptime(item["date"], "%d %b %Y"), reverse=True)[:6]


def notices(board):
    def read(url, parser):
        try:
            return parser(board, page(url))
        except requests.RequestException:
            return []
    with ThreadPoolExecutor(max_workers=2) as pool:
        primary = pool.submit(read, BOARDS[board], official)
        backup = pool.submit(read, "https://jkadworld.com/?s=" + board.upper(), reports)
        return primary.result() or backup.result()


def requested_boards(text):
    names = list(dict.fromkeys("jk" + m for m in re.findall(r"\bj\s*&?\s*k\s*(ssb|psc)\b", text.lower())))
    if re.search(r"\b(resume|prepare|preparation|explain|mock|study|what is|full form|strategy)\b", text.lower()) and not re.search(
            r"\b(notices?|notifications?|updates?)\b", text.lower()):
        return []
    return names
