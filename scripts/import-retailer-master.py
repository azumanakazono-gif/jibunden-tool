"""Refresh the public lookup catalog from OCCTO's published supply-plan XLSX.
Usage: python scripts/import-retailer-master.py download.xlsx YYYY-MM-DD file-url
Requires openpyxl. Read names and K codes only, not customer or contact fields.
"""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlparse
from datetime import date
from openpyxl import load_workbook

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("workbook", type=Path)
parser.add_argument("as_of", type=date.fromisoformat)
parser.add_argument("source")
args = parser.parse_args()
source = urlparse(args.source)
if source.scheme != "https" or source.hostname != "www.occto.or.jp":
    parser.error("use the official OCCTO workbook URL")
with args.workbook.open("rb") as file:
    workbook = load_workbook(file, read_only=True, data_only=True)
    sheet = workbook["事業者リスト一覧"]
    rows = sheet.iter_rows(values_only=True)
    next(rows)
    headers = next(rows)
    code_col = headers.index("小売電気事業者")
    reader = []
    for row in rows:
        code = str(row[code_col] or "").strip()
        name = str(row[code_col + 1] or "").strip()
        if re.fullmatch(r"K[0-9]{3,4}", code) and name and name not in {"欠番", "10万kW以下事業者"}:
            reader.append([code, name])
if len(reader) < 700 or len(set(code for code, _ in reader)) != len(reader):
    parser.error("source layout changed or partial roster; no output written")
out = Path(__file__).resolve().parents[1] / "data" / "retailer-master.js"
header = {"asOf": args.as_of.isoformat(), "source": args.source}
out.write_text(
    "// Source: OCCTO supply-plan business list; selected code and name columns. See docs/retailer-masters.md.\n"
    "globalThis.JibundenRetailerMaster = {\n  ..."+json.dumps(header, ensure_ascii=False)+",\n"
    "  rows: [\n" + "".join("    "+json.dumps(row,ensure_ascii=False)+",\n" for row in reader)
    + "  ]\n};\n", encoding="utf-8")
print(f"{len(reader)} retailer-code rows")
