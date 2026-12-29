"""Refresh the public draw snapshot. Never replace it with partial or older results."""
import datetime as dt
import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

TARGET = Path(__file__).with_name("draws.json")
ENDPOINT = "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice"


def fetch():
    records = []
    for page in range(1, 11):
        args = urlencode(dict(name="ssq", issueCount=200, pageNo=page,
                              pageSize=100, systemType="PC"))
        request = Request(f"{ENDPOINT}?{args}", headers={
            "Referer": "https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/",
            "User-Agent": "Mozilla/5.0"})
        with urlopen(request, timeout=15) as res:
            batch = json.load(res)["result"]
        if not batch:
            break
        for item in batch:
            code = str(item["code"])
            date = dt.date.fromisoformat(item["date"][:10])
            red = sorted(map(int, item["red"].split(",")))
            blue = int(item["blue"])
            if (len(code) != 7 or not code.isdecimal() or not code.startswith(str(date.year))
                    or len(red) != 6 or len(set(red)) != 6 or not 1 <= red[0] <= red[-1] <= 33
                    or not 1 <= blue <= 16):
                raise ValueError(f"Invalid draw {code}")
            records.append([code, date.isoformat(), *red, blue])
        if len(records) >= 200:
            break
    return records


def alternate():
    url = "https://raw.githubusercontent.com/yangxb919/lottery-data/main/data/ssq.json"
    with urlopen(url, timeout=20) as response:
        data = json.load(response)
    rows = []
    for item in data:
        code = "20" + str(item["issue"])
        day = dt.date.fromisoformat(item["date"])
        red = sorted(map(int, item["red"]))
        blue, = map(int, item["blue"])
        if (not code.isdecimal() or len(code) != 7 or not code.startswith(str(day.year))
                or len(red) != 6 or len(set(red)) != 6 or not 1 <= red[0] <= red[-1] <= 33
                or not 1 <= blue <= 16 or day > dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()):
            raise ValueError("Invalid alternate record")
        rows.append([code, day.isoformat(), *red, blue])
    return sorted(rows, reverse=True)[:200]


def validated(records):
    records.sort(reverse=True)
    if len(records) != 200:
        raise ValueError("Expected 200 records")
    for a, b in zip(records, records[1:]):
        if (a[1] <= b[1] or (a[0][:4] == b[0][:4] and int(a[0]) != int(b[0]) + 1)
                or (a[0][:4] != b[0][:4] and a[0][-3:] != "001")):
            raise ValueError("Duplicate or non-consecutive draw")
    return records


def main():
    old = json.loads(TARGET.read_text(encoding="utf-8")) if TARGET.exists() else []
    try:
        rows = validated(fetch())
        if old and rows[0][0] < old[0][0]:
            raise ValueError("Official results are stale")
    except Exception as exc:
        print(f"Official source unavailable ({exc}). Checking alternate dataset.", file=sys.stderr)
        rows = validated(alternate())
        known = {row[0]: row for row in old}
        overlap = [r for r in rows if r[0] in known]
        if len(overlap) < 10 or any(known[r[0]] != r for r in overlap):
            raise ValueError("Cannot verify alternate results against snapshot")
        if rows[0][0] <= old[0][0]:
            print("No newer validated results. Keeping", old[0][0])
            return
    text = "[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]\n"
    TARGET.write_text(text, encoding="utf-8", newline="\n")
    print(len(rows), rows[0], rows[-1])


if __name__ == "__main__":
    main()
