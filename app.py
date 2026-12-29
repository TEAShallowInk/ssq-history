import random
import re
from datetime import date, timedelta
from io import BytesIO

import pandas as pd
import plotly.express as px
import requests
import streamlit as st

RED, BLUE = "#d93249", "#2264ce"
URL = "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice"


def ticket(text):
    parts = re.split(r"[\s,，+、]+", text.strip())
    if len(parts) != 7 or not all(re.fullmatch(r"[0-9]{1,2}", p) for p in parts):
        raise ValueError
    *r, b = map(int, parts)
    if len(set(r)) != 6 or not 1 <= min(r) <= max(r) <= 33 or not 1 <= b <= 16:
        raise ValueError
    return sorted(r), b


def normalize(rows):
    data = []
    seen = set()
    for code, day, red, blue in rows:
        code = str(code).strip()
        if not re.fullmatch("[0-9]{7}", code) or code in seen:
            raise ValueError
        seen.add(code)
        day = date.fromisoformat(day.strip().replace("/", "-")).isoformat()
        r, b = ticket(f"{red} {blue}")
        odd = sum(x % 2 for x in r)
        big = sum(x >= 17 for x in r)
        data.append([code, day, " ".join(f"{x:02}" for x in r), f"{b:02}",
                     sum(r), f"{odd}:{6-odd}", f"{big}:{6-big}", r, b])
    if not data:
        raise ValueError
    return pd.DataFrame(data, columns="期号 日期 红球 蓝球 和值 奇偶比 大小比 r b".split()).sort_values(
        ["日期", "期号"], ascending=False).reset_index(drop=True)


@st.cache_data(ttl=900, show_spinner="正在获取近期开奖记录…")
def online():
    rows = []
    try:
        for page in range(1, 11):
            response = requests.get(URL, params=dict(name="ssq", issueCount=200,
                pageNo=page, pageSize=100, systemType="PC"),
                headers={"Referer": "https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/",
                         "User-Agent": "Mozilla/5.0"}, timeout=(3, 5))
            response.raise_for_status()
            batch = response.json()["result"]
            if not batch or (rows and str(batch[0]["code"]) == str(rows[0][0])):
                break
            rows.extend((i["code"], i["date"][:10], i["red"], i["blue"]) for i in batch)
            if len(rows) >= 200:
                break
        return normalize(rows).head(200)
    except Exception:
        return None


def imported(file):
    if file.size > 2_000_000:
        raise ValueError
    for encoding in ("utf-8-sig", "gb18030"):
        try:
            df = pd.read_csv(BytesIO(file.getvalue()), dtype=str, encoding=encoding,
                             nrows=10001)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError
    if len(df) > 10000 or len(df.columns) != 4 or not isinstance(df.index, pd.RangeIndex):
        raise ValueError
    return normalize(df[["期号", "日期", "红球", "蓝球"]].values)


def demo():
    rng = random.Random(42)
    return normalize((f"900{i:04}", str(date(2024, 1, 1) + timedelta(days=i*2)),
                      " ".join(map(str, rng.sample(range(1, 34), 6))), rng.randint(1, 16))
                     for i in range(1, 201))


def badges(r, b):
    st.markdown("".join(
        f'<span style="display:inline-block;background:{RED if i<6 else BLUE};'
        f'color:white;border-radius:50%;width:36px;line-height:36px;text-align:center;'
        f'margin:3px;font-weight:700">{x:02}</span>' for i, x in enumerate([*r, b])),
        unsafe_allow_html=True)


def statistics(groups, size):
    rows = []
    for x in range(1, size+1):
        hits = [i for i, group in enumerate(groups) if x in group]
        rows.append([f"{x:02}", len(hits), hits[0] if hits else len(groups)])
    return pd.DataFrame(rows, columns=["号码", "频次", "当前遗漏"])


def pick(stats, mode, count):
    pool = list(range(1, len(stats)+1))
    weights = [float(v+1) ** mode for v in stats["频次"]]
    result = []
    for _ in range(count):
        i = random.choices(range(len(pool)), weights=weights)[0]
        result.append(pool.pop(i))
        weights.pop(i)
    return sorted(result)


def prize(red, blue):
    return (["六等奖"]*3 + ["五等奖", "四等奖", "三等奖", "一等奖"] if blue
            else [""]*4 + ["五等奖", "四等奖", "二等奖"])[red]


def chart(fig):
    fig.update_xaxes(type="category")
    st.plotly_chart(fig.update_layout(height=340, margin=dict(t=50, b=20)), width="stretch")


st.set_page_config(page_title="双色球历史数据查询与分析系统", layout="wide")
st.title("双色球历史数据查询与分析系统")
st.sidebar.header("数据来源")
file = st.sidebar.file_uploader("上传 CSV 优先使用 · 最大 2 MB", type="csv")
st.sidebar.download_button("下载 CSV 模板", "期号,日期,红球,蓝球\n9000001,2024-01-03,01 02 03 04 05 06,07\n".encode("utf-8-sig"), "template.csv")
df = None
source = "上传文件"
if file:
    try:
        df = imported(file)
    except Exception:
        st.error("CSV 导入失败，已回退。请按模板填写四列，检查七位期号、重复记录、日期及号码。")
if df is None:
    if st.sidebar.button("刷新在线数据"):
        online.clear()
    df = online()
    source = "中国福彩网"
    if df is None:
        source = "模拟数据"
        df = demo()
        st.warning("在线获取失败，当前为随机模拟数据，所有核对结果仅作演示。可在侧栏上传真实 CSV。")
    elif len(df) < 200:
        st.warning(f"接口仅返回 {len(df)} 期，统计按实际期数计算。")

st.caption(f"{source} · 共 {len(df)} 期 · {df.日期.iloc[-1]} 至 {df.日期.iloc[0]} ｜ 和值与比例仅计算红球，17–33 为大号")
history, analysis, choose, check = st.tabs(["历史查询", "统计分析", "条件选号", "历史核对"])
with history:
    left, right = st.columns(2)
    code = left.text_input("期号（支持部分匹配）").strip()
    day = right.text_input("日期（YYYY-MM-DD 或 YYYY-MM）").strip()
    found = df[df.期号.str.contains(code, regex=False) & df.日期.str.startswith(day)]
    if found.empty:
        st.info("无匹配记录，请调整期号或日期。")
    else:
        first = found.iloc[0]
        st.write(f"第 {first.期号} 期 · {first.日期}　｜　匹配 {len(found)} 期")
        badges(first.r, first.b)
        st.dataframe(found.iloc[:, :7], hide_index=True, width="stretch")

with analysis:
    limit = min(len(df), 200)
    n = st.slider("统计与选号使用最近 N 期", 1, limit, min(50, limit)) if limit > 1 else 1
    recent = df.head(n)
    red = statistics(recent.r.tolist(), 33)
    blue = statistics([[x] for x in recent.b], 16)
    for label, table, color in [("红球", red, RED), ("蓝球", blue, BLUE)]:
        chart(px.bar(table, x="号码", y="频次", title=f"{label}冷热频次 · 近 {n} 期",
                     color_discrete_sequence=[color], text="频次"))
    chart(px.line(recent.iloc[::-1], x="期号", y="和值", markers=True, title="红球和值走势"))
    ratios = recent.奇偶比.value_counts().sort_index().rename("期数").reset_index()
    chart(px.bar(ratios, x="奇偶比", y="期数", title="红球奇偶比分布", text="期数"))
    st.subheader("遗漏统计")
    st.caption(f"从最新一期向前连续未出现的期数。0 表示最新期出现，{n} 表示至少遗漏 {n} 期。")
    st.dataframe(pd.concat([red.assign(球种="红球"), blue.assign(球种="蓝球")]),
                 hide_index=True, width="stretch")

with choose:
    st.caption(f"依据近 {n} 期频次随机抽取，历史冷热无法预测下一期开奖。")
    mode = st.radio("权重", [0, 1, -1], format_func=lambda i: ["均匀", "偏热", "偏冷"][i], horizontal=True)
    lo, hi = st.slider("红球和值", 21, 183, (21, 183))
    odds = st.multiselect("允许的奇数个数（留空不限）", range(7))
    count = st.slider("生成注数", 1, 10, 5)
    if st.button("生成号码", type="primary"):
        results = set()
        for _ in range(5000):
            r = pick(red, mode, 6)
            if lo <= sum(r) <= hi and (not odds or sum(x % 2 for x in r) in odds):
                results.add((tuple(r), pick(blue, mode, 1)[0]))
                if len(results) == count:
                    break
        for r, b in sorted(results):
            badges(r, b)
        if len(results) < count:
            st.info("本次未抽足，请放宽条件后重试。")

with check:
    st.caption(f"核对当前来源全部 {len(df)} 期，仅列常规一至六等奖，不含福运奖或派奖。以官方公告为准。")
    text = st.text_input("依次输入 6 红 1 蓝", placeholder="01 05 09 12 23 33 + 08")
    if st.button("核对记录"):
        try:
            r, b = ticket(text)
        except ValueError:
            st.error("请输入 6 个不同的红球（1–33）和 1 个蓝球（1–16），用空格或逗号分隔。")
        else:
            badges(r, b)
            hits = df.iloc[:, :4].copy()
            hits["命中红球"] = [len(set(r).intersection(row)) for row in df.r]
            hits["命中蓝球"] = (df.b == b).astype(int)
            hits["奖级"] = [prize(x, y) for x, y in zip(hits.命中红球, hits.命中蓝球)]
            wins = hits[hits.奖级 != ""]
            st.write(f"{source} · 匹配常规奖项 {len(wins)} 期")
            st.dataframe(wins, hide_index=True, width="stretch")

