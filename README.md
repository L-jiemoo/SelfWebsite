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
| `guestbook.html` | **留言板**:按分类展示 GitHub Discussions 里的留言(由 Giscus 驱动) |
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
├── giscus-config.js / giscus-manager.js  留言板 Giscus 配置与生命周期管理
├── comments.js                           留言板 UI 控制(分类 Tab、锚点、加载态)
├── comments.json                         旧版留言数据(已停用,备份在 archive/)
├── archive/                              历史留言归档
├── scripts/fetch-comments.mjs            旧版留言抓取脚本(待停用)
├── .github/workflows/sync-comments.yml   旧版定时同步工作流(待停用)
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

GitHub Pages 不读取 `_headers`,静态资源走 CDN 默认缓存(约 10 分钟),改完前端文件后可能需要强刷才能看到新版本。

## 留言板

留言板是独立页面 `guestbook.html`,评论由 [Giscus](https://giscus.app) 提供,
内容存放在 GitHub Discussions,需要 GitHub 账号才能留言或回复。

- 三个分类 Tab 各对应一个 Discussion,编号写在 `giscus-config.js`;
- 切换分类用 Giscus 官方的 `postMessage`(`setConfig`)更新,页面始终只有一个 iframe;
- `#chat` / `#idea` / `#tech` 可直接定位到某个分类,旧锚点 `#bug` 会跳到「技术讨论」;
- Giscus 配置(`repoId` / `categoryId` / 讨论编号)留空时,页面显示「留言板未配置」,不会加载任何外部脚本。

### 历史留言

早期版本用 GitHub Issues + Actions 把评论导出成 `comments.json`。迁移后:

- 原始 Issue 与评论全部保留,没有删除任何内容;
- 旧数据备份在 `archive/comments-issues-2026-12-08.json`,git 历史里也有;
- `scripts/fetch-comments.mjs`、`.github/workflows/sync-comments.yml` 暂时保留,确认 Giscus 稳定后再停用删除。

## 彩蛋

- **悬挂工牌**:在首页连点左上角 logo 10 次。工牌可拖动、可翻面,移植自 [xu-yaoting/hanging-pass](https://github.com/xu-yaoting/hanging-pass)。
- **弹珠机**:在首页背景连点 5 次,五颗粒子连成入口,再点一下进入 `pinball-machine.html`。

带输入框的页面(如工具箱)通过 `<body data-egg-off>` 关闭背景点击彩蛋,避免误触。

## 说明

- 模拟股市的账户与持仓保存在浏览器 `localStorage`(`jiemoo.market.v1`),换浏览器或清缓存会丢失。
- 站内全部行情、快讯、公司名称均为虚构内容,不构成任何投资建议。
