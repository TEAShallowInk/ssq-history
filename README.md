# 双色球历史数据查询与分析系统

[打开网页版](https://teashallowink.github.io/ssq-history/) · [查看数据更新状态](https://github.com/TEAShallowInk/ssq-history/actions/workflows/refresh.yml)

打开网址即可查询和分析，无需登录或安装软件。历史查询支持部分期号及年、月、日筛选。统计与选号共用最近 1 至 200 期的范围，历史核对使用当前来源的全部记录。

- 和值、奇偶比、大小比仅计算红球，17–33 为大号。遗漏从最近一期往前计算，≥ 表示在所选范围内未出现。
- 支持均匀、偏热、偏冷抽取，按和值与奇数个数过滤。历史频率不能预测未来开奖。
- 核对常规一至六等奖，不含福运奖或派奖。以[中国福彩网公告](https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/)为准。
- CSV 只在浏览器中处理，支持 UTF-8 或 GB18030，最多 2 MB、10,000 条。点击「导入 CSV」下载模板，替换示例行后导入。表头为期号、日期、红球、蓝球，七位期号，日期 YYYY-MM-DD，六个红球用空格分隔。

## 数据更新

GitHub Actions 按北京时间每天 00:17、07:17、22:17 运行 refresh.py，实际时间可能延迟。优先读取中国福彩网公开接口。接口不可用时，使用 [yangxb919/lottery-data](https://github.com/yangxb919/lottery-data) 的公开记录，并核对重叠期号、日期和全部号码。校验失败保留上一版。维护者可在 Actions → Refresh lottery data → Run workflow 手动重试。

网页读取 main 分支的 draws.json，浏览器缓存 15 分钟。「刷新数据」跳过缓存重读仓库，不会触发新的抓取。网络异常时使用较新的本地缓存或站点快照，全部不可用时明确标示模拟数据。请核对页面的最新期号和日期。

## 维护

GitHub Pages 从 gh-pages 分支根目录发布。main 保存网页源码、数据更新任务和原 Streamlit 版 app.py、requirements.txt。修改网页后将 index.html、style.css、app.js、draws.json 和 .nojekyll 同步到 gh-pages 根目录。日常数据更新只需更新 main 中的 draws.json。

