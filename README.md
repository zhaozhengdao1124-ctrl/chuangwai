# 窗外 · 世界放映室

[打开世界放映室](https://zhaozhengdao1124-ctrl.github.io/chuangwai/)

每次换片最多展示 50 个 YouTube 视频。选片综合同组播放量和互动数据，并分散频道、题材、语种和频道地区。点击封面或标题即可在页内播放。每个浏览器各自保存展示记录。换片时会检查最新片单，剩余不足一批时显示实际数量，看完后保留当前页。

「只看有中文字幕的视频」默认关闭。开启后，会显示自带中文字幕或明确支持自动翻译为中文的作品。作者注明有中文字幕并带有 YouTube CC 标识的作品会标出「作者标注」。两种模式分别记录已展示的视频和上次浏览的位置。

GitHub Actions 每六小时运行一次 `node scripts/refresh.cjs`，从公开信息中寻找候选，合并去重后发布到 GitHub Pages。补片失败时沿用上一次部署。可以在 Actions 的「世界放映室」工作流中手动运行补片。

页面文件位于 `site/`，本地预览可用 `python -m http.server --directory site 8000`。背景影像取自 [NASA 的国际空间站地球观测影像](https://images.nasa.gov/details/Earth%20Views%20from%20the%20International%20Space%20Station)。
