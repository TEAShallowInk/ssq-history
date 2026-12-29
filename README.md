# 双色球历史数据查询与分析系统

## 全程用浏览器部署

1. 登录 [GitHub](https://github.com/new)，创建仓库，例如 ssq-history。若代码可公开，选 Public。勾选 Add README，点击 Create repository。
2. 在仓库首页选 Add file → Upload files，拖入 `app.py` 和 `requirements.txt`，点 Commit changes。确认两个文件都在仓库根目录。
3. 登录 [Streamlit Community Cloud](https://share.streamlit.io/)，关联 GitHub。点击 Create app，选择从 GitHub 部署，填写仓库、默认分支（通常为 main）和入口 `app.py`。
4. 可自定义 App URL，点击 Deploy。安装完成后收藏生成的 `https://你的应用名.streamlit.app`，以后直接打开。详见[官方部署指南](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/deploy)。

## 数据说明

应用请求中国福彩网近 200 期，缓存 15 分钟。接口失败时页面显示模拟数据。可在侧栏下载模板，替换示例行并上传 UTF-8 或 GB18030 CSV（最多 2 MB、10000 行）。期号为七位数字，日期用 YYYY-MM-DD，六个红球用空格分隔。移除文件即可恢复联网模式。

核对仅覆盖当前数据中的常规一至六等奖，不含[福运奖](https://www.shantou.gov.cn/mzj/flcp/fcyw/content/post_2545219.html)或派奖。请以官方公告为准。历史频次不代表未来中奖概率。
