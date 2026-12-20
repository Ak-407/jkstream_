"""Prepare a small first-paint cache of real publisher listings."""
import hashlib
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import app

SNAPSHOT = ROOT / "data" / "feeds.json"
FEEDS = ("freejobalert", "jobupdates", "jkssb", "jkpsc", "news2", "news", "news3", "news4", "news5", "gknews")
FIELDS = ("group", "badge", "vacancies", "advt", "source", "title", "gktitle", "organization", "read_more_url", "gklink_url", "link",
          "posts", "qualification", "date", "time", "post_date", "last_date",
          "image_url", "gkimage_url", "base_url")


def fetch(name):
    with app.test_client() as client:
        response = client.get("/api/" + name)
        items = response.get_json(silent=True)
    if response.status_code != 200 or response.headers.get("X-Feed-Stale"):
        return name, None
    if not isinstance(items, list) or not items:
        return name, None
    cards = []
    for item in (items if name in ("freejobalert", "jobupdates") else items[:12]):
        card = {key: str(item[key]).strip() for key in FIELDS if item.get(key)}
        summary = item.get("desc") or item.get("content") or item.get("gkdescription")
        if summary:
            card["desc"] = " ".join(summary.split()[:24])
        cards.append(card)
    return name, {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "items": cards,
    }


def cache_thumbnail(url):
    """Keep small linked publisher thumbnails local for the next page load."""
    location = urlsplit(url)
    if location.scheme != "https" or location.hostname not in {"jkalerts.com", "jkadworld.com", "www.jkalerts.com", "www.jkadworld.com", "th.bing.com"}:
        return url, None
    name = "feed-thumbs/" + hashlib.sha256(url.encode()).hexdigest()[:24] + ".webp"
    path = ROOT / "static" / name
    if path.is_file():
        return url, name
    pending = path.with_suffix(".tmp")
    try:
        with requests.get(url, stream=True, allow_redirects=False, timeout=(10, 8)) as response:
            if response.status_code != 200 or response.headers.get("X-Feed-Stale"):
                return url, None
            stream = BytesIO()
            for chunk in response.iter_content(65536):
                stream.write(chunk)
                if stream.tell() > 2_000_000:
                    return url, None
        stream.seek(0)
        with Image.open(stream) as im:
            if im.width * im.height > 12_000_000:
                return url, None
            im.thumbnail((560, 360))
            im.convert("RGB").save(pending, "WEBP", quality=80)
        pending.replace(path)
        return url, name
    except (requests.RequestException, OSError, ValueError, Image.DecompressionBombError):
        return url, None
    finally:
        pending.unlink(missing_ok=True)


def write_json(path, data):
    pending = path.with_suffix(".tmp")
    pending.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    pending.replace(path)


if __name__ == "__main__":
    snapshots = json.loads(SNAPSHOT.read_text()) if SNAPSHOT.exists() else {}
    with ThreadPoolExecutor(max_workers=len(FEEDS)) as executor:
        for name, result in executor.map(fetch, FEEDS):
            if result:
                snapshots[name] = result
    SNAPSHOT.parent.mkdir(exist_ok=True)
    write_json(SNAPSHOT, snapshots)
    (ROOT / "static" / "feed-thumbs").mkdir(exist_ok=True)
    # The front-page hero and side stories get the first image slots.
    cards = [item for name in ("news", *[k for k in snapshots if k != "news"])
             for item in snapshots.get(name, {}).get("items", [])]
    urls = dict.fromkeys(item.get("image_url") or item.get("gkimage_url") for item in cards)
    manifest_path = SNAPSHOT.with_name("feed-images.json")
    thumbnails = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    with ThreadPoolExecutor(max_workers=8) as executor:
        for url, name in executor.map(cache_thumbnail, filter(None, urls)):
            if name:
                thumbnails[url] = name
                write_json(manifest_path, thumbnails)
