import json
import os
import subprocess
import sys
from datetime import datetime


BASE_DIR = os.path.dirname(os.path.abspath(__file__))

AMTRAK_COLLECTOR = os.path.join(BASE_DIR, "collector.py")
HERITAGE_FETCHER = os.path.join(BASE_DIR, "heritage", "fetcher.py")
HERITAGE_COLLECTOR = os.path.join(BASE_DIR, "heritage", "collector.py")

STATUS_FILE = os.path.join(
    BASE_DIR,
    "..",
    "frontend",
    "data",
    "update-status.json"
)


def run_script(name, script):
    print(f"\n{'=' * 35}")
    print(name)
    print(f"{'=' * 35}\n")

    result = subprocess.run([sys.executable, script])
    return result.returncode == 0


def write_status(status):
    os.makedirs(os.path.dirname(STATUS_FILE), exist_ok=True)

    with open(STATUS_FILE, "w", encoding="utf-8") as file:
        json.dump(
            {
                "updated": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "status": status
            },
            file,
            indent=4
        )


def main():
    amtrak_updated = run_script("AMTRAK UPDATE", AMTRAK_COLLECTOR)
    heritage_fetched = run_script("HERITAGE UNITS DOWNLOAD", HERITAGE_FETCHER)
    freight_updated = heritage_fetched and run_script("HERITAGE FREIGHT PROCESSING", HERITAGE_COLLECTOR)

    output_path = os.environ.get("GITHUB_OUTPUT")
    if output_path:
        with open(output_path, "a", encoding="utf-8") as output:
            for name, updated in {
                "amtrak_updated": amtrak_updated,
                "heritage_fetched": heritage_fetched,
                "freight_updated": freight_updated,
            }.items():
                print(f"{name}={str(updated).lower()}", file=output)

    success = amtrak_updated and freight_updated
    write_status("READY" if success else "FAILED")
    return 0 if success else 1


if __name__ == "__main__":
    raise SystemExit(main())
