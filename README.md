# JieMoo.dev · 个人小站

个人静态网站:网页小游戏 + 网络工程师工具箱,外加几个藏起来的彩蛋。纯原生 HTML / CSS / JavaScript,无框架、无构建步骤,推送到 `main` 即自动部署。

- 线上地址:https://jiemoo.dpdns.org
- 托管:GitHub Pages(绑定自定义域名,推送 `main` 自动构建部署)

## 页面

| 页面 | 说明 |
| --- | --- |
| `index.html` | 首页:站点介绍与游戏入口 |
| `stock.html` | **模拟股市**:现实 1 分钟 = 股市 1 小时,8 只虚构标的、T+0 现货交易;合约交易支持做多做空、1×~5× 杠杆、逐仓保证金与强平;每 7 个模拟日为一个赛季,周末自动结算重置 |
| `tools.html` | **网络工程师工具箱**:子网计算、VLSM 划分、CIDR 合并、IPv4/IPv6 换算、编解码、哈希、JWT 解析、MAC 处理、DNS 查询、端口速查、随机密码/UUID |
| `guestbook.html` | **留言板**:按分类展示 GitHub Issue 里的留言 |
| `pinball-machine.html` | 弹珠机小游戏(通过首页彩蛋进入) |
| `404.html` | 自定义 404 页面 |

所有游戏数据均为虚构,行情快讯由本地生成,不联网、不涉及任何真实账户。

## 目录结构

```
.
├── index.html / styles.css / main.js     首页与全站共用样式、脚本
├── stock.html / stock.css / stock.js     模拟股市
├── tools.html / tools.css / tools.js     网络工具箱
├── pinball-machine.html                  弹珠机
├── 404.html                              404 页
├── lanyard.css / lanyard.js              首页彩蛋:悬挂工牌
├── guestbook.html                        留言板页面
├── comments.js / comments.json           留言渲染与数据(由 Actions 从 Issue 导出)
├── scripts/fetch-comments.mjs            留言抓取脚本
├── .github/workflows/sync-comments.yml   每天自动同步留言的 Actions 工作流
├── imgs/                                 图片资源
├── og.png                                社交分享预览图
├── _headers                              响应头配置(仅 Cloudflare Pages / Netlify 读取,GitHub Pages 忽略)
├── .nojekyll                             关闭 GitHub Pages 的 Jekyll 处理
├── robots.txt / sitemap.xml              搜索引擎配置
└── 70787662d478935c7d54c6df15043a57.txt  站点验证文件
```

## 本地预览

无需安装依赖,任意静态文件服务器即可:

```bash
python -m http.server 8942
# 打开 http://127.0.0.1:8942/
```

> 直接双击打开 HTML 也能看样式,但部分功能(如图片跨目录加载)建议用本地服务器。

## 部署

推送到 `main` 分支即触发 GitHub Pages 自动构建部署:

```bash
git add <files>
git commit -m "..."
git push
```

GitHub Pages 不读取 `_headers`,静态资源走 CDN 默认缓存;留言板请求 `comments.json` 时自带时间戳参数,保证新留言同步后立即可见。

## 留言板

留言板是独立页面 `guestbook.html`,留言**不直接写在这个站点上**:

1. 访客在仓库的留言 Issue 下评论(需要 GitHub 账号),**一个 Issue 对应一个分类**;
2. GitHub Actions 每天 03:00 UTC 运行 `scripts/fetch-comments.mjs`,把各分类最近 300 条评论导出成 `comments.json` 并提交;
3. 提交触发 GitHub Pages 重新构建,页面按分类 Tab 切换展示;`#分类id` 可直接定位到某个分类。

分类在仓库 **Settings → Secrets and variables → Actions → Variables** 里配置:

- `GUESTBOOK_CATEGORIES`:JSON 数组,如 `[{"id":"chat","name":"闲聊","issue":1},{"id":"idea","name":"建议","issue":2}]`;
- 不配置时只有单个分类「留言」,对应 `GUESTBOOK_ISSUE`(默认 `#1`)。

Issue 不存在也不会让同步失败,分类会显示「暂无留言」。渲染前统一转义,正文只识别行内代码与裸链接。

## 彩蛋

- **悬挂工牌**:在首页连点左上角 logo 10 次。工牌可拖动、可翻面,移植自 [xu-yaoting/hanging-pass](https://github.com/xu-yaoting/hanging-pass)。
- **弹珠机**:在首页背景连点 5 次,五颗粒子连成入口,再点一下进入 `pinball-machine.html`。

带输入框的页面(如工具箱)通过 `<body data-egg-off>` 关闭背景点击彩蛋,避免误触。

## 说明

- 模拟股市的账户与持仓保存在浏览器 `localStorage`(`jiemoo.market.v1`),换浏览器或清缓存会丢失。
- 站内全部行情、快讯、公司名称均为虚构内容,不构成任何投资建议。
