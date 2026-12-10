"""Build public catalog assets from the two approved master tabs only.

Pass the two tab CSV exports (or NDJSON row arrays captured from an authorized
Sheets read). Never pass the customer workbook or customer-history CSV.
"""
import argparse
import csv
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

RETAIL = ["事業者コード", "法人名", "表示名", "検索別名", "供給エリア（確認済のみ）",
          "家庭向け供給確認", "原本基準日", "出典URL", "検索への反映可"]
PLAN = ["事業者コード", "プランID", "プラン名", "供給エリア", "契約容量単位", "計算方式",
        "適用開始日", "適用終了日", "基本・従量単価（確認用）", "調整額・適用月（確認用）", "税込区分",
        "公式出典URL", "検算状態", "ツールへの反映可", "備考"]
# IDs must already have a calculator implementation. Enabling a row cannot add a formula.
ENGINES = {
    "K003": ("tepco", "関東", "東京電力EP", set(
        "tepco_juuryo_b tepco_juuryo_c tepco_standard_s tepco_standard_l tepco_smartlife_s tepco_smartlife_l tepco_yorutoku_8 tepco_yorutoku_12".split())),
    "K009": ("kyushu", "九州", "九州電力", set(
        "kyushu_juuryo_b kyushu_juuryo_c kyushu_kiji kyushu_ohisama kyushu_denka_night".split())),
}

def read(path, headers):
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = [json.loads(line) for line in f if line.strip()] if path.suffix == ".ndjson" else list(csv.reader(f))
    if not rows or rows[0] != headers:
        raise ValueError(f"wrong tab or header: {path.name}")
    return [dict(zip(headers, r)) for r in rows[1:] if len(r) == len(headers)]

def checked(value):
    return value is True or str(value).strip().upper() == "TRUE"

def safe_text(value, limit):
    if value is None:
        return ""
    if not isinstance(value, str) or len(value) > limit or any(ord(c) < 32 for c in value):
        raise ValueError("invalid public field")
    return value.strip()

def official_source(value, allowed_hosts):
    url = urlparse(value)
    if url.scheme != "https" or url.hostname not in allowed_hosts or url.username or url.password or url.query or url.fragment:
        raise ValueError("unapproved source URL")
    return value

def build(ret, plan, as_at):
    rows, seen, dates, origins = [], set(), [], set()
    for r in ret:
        if not checked(r["検索への反映可"]):
            continue
        code, name = r["事業者コード"], safe_text(r["法人名"], 120)
        if not re.fullmatch(r"K[0-9]{3,4}", code) or code in seen or not name or "欠番" in name:
            raise ValueError("invalid or duplicate public retailer code")
        date_stamp = date.fromisoformat(r["原本基準日"])
        if date_stamp > as_at:
            raise ValueError("source date cannot be in the future")
        dates.append(date_stamp)
        seen.add(code)
        origins.add(official_source(r["出典URL"], {"www.occto.or.jp","www.enecho.meti.go.jp"}))
        display = safe_text(r["表示名"], 100)
        alias = [a.strip() for a in re.split("[、,，]", safe_text(r["検索別名"], 250)) if a.strip()]
        rows.append([code,name,display,alias] if display or alias else [code,name])
    if not rows:
        raise ValueError("no approved retailer data")
    rows.sort(key=lambda row:int(row[0][1:]))
    providers, plan_ids = {}, set()
    for r in plan:
        if not checked(r["ツールへの反映可"]):
            continue
        code, plan_id = r["事業者コード"], r["プランID"]
        engine = ENGINES.get(code)
        if r["検算状態"] != "既存実装・検算済" or code not in seen or not engine or plan_id not in engine[3]:
            raise ValueError(f"unverified calculator id: {plan_id!r}")
        start = date.fromisoformat(r["適用開始日"]) if r["適用開始日"] else None
        end = date.fromisoformat(r["適用終了日"]) if r["適用終了日"] else None
        if start and end and start > end:
            raise ValueError("invalid applicability period")
        if (start and start > as_at) or (end and end < as_at):
            continue
        if plan_id in plan_ids or r["供給エリア"] != engine[1] or not safe_text(r["プラン名"], 100):
            raise ValueError("duplicate id or mismatched applicability")
        plan_ids.add(plan_id)
        source = official_source(r["公式出典URL"], {"www.tepco.co.jp","www4.tepco.co.jp","customer.kyuden.co.jp"})
        row = providers.setdefault(code, {"region":engine[0],"name":engine[2],"source":source,"engineIds":[]})
        row["engineIds"].append(plan_id)
    if not plan_ids:
        raise ValueError("no approved and applicable plan data")
    return {"asOf":max(dates).isoformat(),"source":sorted(origins)[0],"rows":rows}, {"checkedOn":as_at.isoformat(),"providers":providers}

def write(root,ret,plan):
    def js(x):
        return json.dumps(x,ensure_ascii=False).replace("\u2028","\\u2028").replace("\u2029","\\u2029")
    header = {key:ret[key] for key in ("asOf","source")}
    (root/"retailer-master.js").write_text(
        "// Exported from the approved retailer master tab: public code and names only.\n"
        "globalThis.JibundenRetailerMaster = {\n  ..."+js(header)+",\n  rows: [\n"
        +"".join("    "+js(row)+",\n" for row in ret["rows"])+"  ]\n};\n",encoding="utf-8")
    (root/"buy-plan-master.js").write_text(
        "// Exported from the verified plan master tab: existing calculator IDs only.\n"
        +"globalThis.JibundenBuyPlanMaster = "+json.dumps(plan,ensure_ascii=False,indent=2)+";\n",encoding="utf-8")

if __name__ == "__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("retail",type=Path)
    ap.add_argument("plans",type=Path)
    ap.add_argument("--as-at",required=True,type=date.fromisoformat)
    ap.add_argument("--out",type=Path,default=Path(__file__).resolve().parents[1]/"data")
    args=ap.parse_args()
    result=build(read(args.retail,RETAIL),read(args.plans,PLAN),args.as_at)
    write(args.out,*result)
    print(f"Exported {len(result[0]['rows'])} public companies and {sum(len(v['engineIds']) for v in result[1]['providers'].values())} approved plans.")
