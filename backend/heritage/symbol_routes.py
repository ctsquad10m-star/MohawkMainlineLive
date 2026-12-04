"""Publish route records for symbols in the current Heritage Units snapshot."""
import json
import re
import time
from pathlib import Path

import requests
from bs4 import BeautifulSoup


BASE = "https://heritageunits.com"
DATA = Path(__file__).resolve().parents[2] / "frontend" / "data"


def token_for(session, path):
    response = session.get(BASE + path, timeout=5)
    response.raise_for_status()
    token = BeautifulSoup(response.text, "html.parser").find(
        "input", attrs={"name": "__RequestVerificationToken"}
    )
    if not token:
        raise ValueError("Symbol page has no form token")
    return response.text, token["value"]


def find_route(session, railroad_id, token, symbol):
    response = session.post(BASE + "/train/symbols/table", data={
        "railroadId": railroad_id, "draw": 1, "start": 0, "length": 20,
        "search[value]": symbol, "order[0][column]": 0, "order[0][dir]": "asc",
        "__RequestVerificationToken": token,
    }, timeout=5)
    response.raise_for_status()
    matches = [
        row for row in response.json()["data"]
        if row["symbol"].strip().upper() == symbol and row["route"] == 1
    ]
    if len(matches) != 1:
        return None
    train_id = int(matches[0]["id"])
    _, route_token = token_for(session, f"/train/symbols/view/{train_id}")
    response = session.post(
        BASE + "/train/route/load", json={"trainId": train_id},
        headers={"RequestVerificationToken": route_token}, timeout=5,
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get("success") and payload["msg"].get("route"):
        return {**payload["msg"], "id": train_id}
    return None


def main():
    snapshot = json.loads((DATA / "heritage_raw.json").read_text(encoding="utf-8-sig"))
    reports = (
        report for location in snapshot["raw"]["map"]
        if 39 <= (location.get("lat") or 0) <= 46 and -89 <= (location.get("lon") or 0) <= -70
        for report in location["reports"]
    )
    symbols = {}
    for report in reports:
        symbol = " ".join((report.get("train") or "").upper().split())
        prefix, _, number = symbol.partition(" ")
        if number and report.get("direction") and re.fullmatch(r"[A-Z0-9]{2,5}", prefix):
            symbols[symbol] = max(symbols.get(symbol, 0), int(report.get("spottedOn") or 0))

    routes = {}
    by_railroad = {}
    deadline = time.monotonic() + 85
    with requests.Session() as session:
        try:
            response = session.get("https://api.amtraker.com/v3/trains", timeout=5)
            response.raise_for_status()
            for trains in response.json().values():
                for train in trains:
                    if any(stop and stop.get("code") == "UCA" for stop in train.get("stations", [])):
                        symbols[f"AMTK {train['trainNum']}"] = float("inf")
        except (requests.RequestException, KeyError, TypeError, ValueError):
            pass
        for symbol in sorted(symbols, key=symbols.get, reverse=True):
            if time.monotonic() > deadline:
                break
            prefix = symbol.split(" ", 1)[0]
            railroad = {"CSX": "CSXT", "AMTRAK": "AMTK", "CP": "CPKC"}.get(prefix, prefix)
            try:
                if railroad not in by_railroad:
                    by_railroad[railroad] = None
                    page, token = token_for(session, f"/train/symbols/{railroad}")
                    match = re.search(r"trainSymbols\.byRailroadInit\((\d+),", page)
                    if match:
                        by_railroad[railroad] = (int(match[1]), token)
                if by_railroad[railroad]:
                    route = find_route(session, *by_railroad[railroad], symbol)
                    if route:
                        routes[symbol] = {key: route[key] for key in ("id", "route", "start", "end")}
                    # Each view page can refresh the session's form cookie.
                    if route or time.monotonic() > deadline:
                        by_railroad.pop(railroad, None)
            except (requests.RequestException, KeyError, TypeError, ValueError):
                by_railroad.pop(railroad, None)
    (DATA / "heritage-symbol-routes.json").write_text(
        json.dumps(routes, separators=(",", ":")), encoding="utf-8"
    )
    print(f"Published {len(routes)} Heritage Units symbol routes")


if __name__ == "__main__":
    main()
