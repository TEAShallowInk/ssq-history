"""Refresh the public draw snapshot. Never replace it with partial or older results."""
import datetime as dt
import json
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
    records.sort(reverse=True)
    if len(records) != 200:
        raise ValueError("Expected 200 records")
    for a, b in zip(records, records[1:]):
        if a[1] <= b[1] or (a[0][:4] == b[0][:4] and int(a[0]) != int(b[0]) + 1):
            raise ValueError("Duplicate or non-consecutive draw")
    return records


def main():
    rows = fetch()
    if TARGET.exists():
        old = json.loads(TARGET.read_text(encoding="utf-8"))
        if rows[0][0] < old[0][0]:
            raise ValueError("Upstream data is older than the published data")
    text = "[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]\n"
    TARGET.write_text(text, encoding="utf-8", newline="\n")
    print(len(rows), rows[0], rows[-1])


if __name__ == "__main__":
    main()
