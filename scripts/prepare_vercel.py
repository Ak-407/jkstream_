"""Prepare static assets and the portable version of the app's resume encoder."""
import hashlib
import shutil
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REVISION = "a50ef00143b4d5391434df20ae11632588ac25be"
BASE = f"https://huggingface.co/sentence-transformers/all-MiniLM-L12-v2/resolve/{REVISION}"
ASSETS = {
    "tokenizer.json": "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
    "onnx/model_quint8_avx2.onnx": "3c5e33c478496a43413086336955119154d56f3c3d0dccadb484041dc1ce762d",
}


def download_asset(url, expected, dest):
    if dest.exists():
        with dest.open("rb") as existing:
            if hashlib.file_digest(existing, "sha256").hexdigest() == expected:
                return
    pending = dest.with_suffix(".part")
    for attempt in range(3):
        try:
            with urlopen(url, timeout=60) as response, pending.open("wb") as output:
                shutil.copyfileobj(response, output)
            with pending.open("rb") as completed:
                if hashlib.file_digest(completed, "sha256").hexdigest() != expected:
                    raise ValueError(f"Invalid download for {dest.name}")
            pending.replace(dest)
            return
        except (OSError, ValueError):
            pending.unlink(missing_ok=True)
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def write_guest_home(destination):
    """Render the same front page that Flask serves to a signed-out visitor."""
    sys.path.insert(0, str(ROOT))
    from app import app

    response = app.test_client(use_cookies=False).get("/")
    if response.status_code != 200:
        raise RuntimeError(f"Could not render the guest homepage (HTTP {response.status_code})")
    destination.write_bytes(response.data)


if __name__ == "__main__":
    # A publisher outage must not block deployment. The checked-in snapshot is usable offline.
    try:
        subprocess.run([sys.executable, str(ROOT / "scripts" / "refresh_feeds.py")],
                       check=True, timeout=65)
    except (subprocess.SubprocessError, OSError):
        print("Using the existing feed snapshots.")
    shutil.copytree(ROOT / "static", ROOT / "public" / "static", dirs_exist_ok=True)
    write_guest_home(ROOT / "public" / "static" / "guest-home.html")
    directory = ROOT / "models" / "encoder"
    directory.mkdir(parents=True, exist_ok=True)
    for name, checksum in ASSETS.items():
        download_asset(f"{BASE}/{name}", checksum, directory / Path(name).name)
    tessdata = ROOT / "models" / "tessdata"
    tessdata.mkdir(parents=True, exist_ok=True)
    download_asset(
        "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/"
        "87416418657359cb625c412a48b6e1d6d41c29bd/eng.traineddata",
        "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
        tessdata / "eng.traineddata",
    )
