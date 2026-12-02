"""Prepare a small first-paint cache of real publisher listings."""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import app

SNAPSHOT = ROOT / "data" / "feeds.json"
FEEDS = ("news2", "news", "news3", "news4", "news5", "gknews")
FIELDS = ("title", "gktitle", "organization", "read_more_url", "gklink_url", "link",
          "posts", "qualification", "date", "time", "last_date")


def fetch(name):
    with app.test_client() as client:
        response = client.get("/api/" + name)
        items = response.get_json(silent=True)
    if response.status_code != 200:
        return name, None
    if not isinstance(items, list) or not items:
        return name, None
    return name, {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "items": [{key: item[key] for key in FIELDS if item.get(key)} for item in items[:8]],
    }


if __name__ == "__main__":
    snapshots = json.loads(SNAPSHOT.read_text()) if SNAPSHOT.exists() else {}
    with ThreadPoolExecutor(max_workers=len(FEEDS)) as executor:
        for name, result in executor.map(fetch, FEEDS):
            if result:
                snapshots[name] = result
    SNAPSHOT.parent.mkdir(exist_ok=True)
    SNAPSHOT.write_text(json.dumps(snapshots, ensure_ascii=False, separators=(",", ":")) + "\n")
