/* ============================================================
   JieMoo.dev — Giscus 配置
   ------------------------------------------------------------
   所有值都来自 https://giscus.app/zh-CN 生成的配置,属于公开信息,
   可以安全地放在前端(里面没有 Token)。

   留空时留言板显示「尚未配置」,不会插入任何外部脚本:
     repoId      形如 R_kgDO...
     categoryId  形如 DIC_kwDO...
     discussion  对应 GitHub Discussion 的编号(URL 末尾数字)
   ============================================================ */
window.GUESTBOOK_CONFIG = {
  repo: 'L-jiemoo/SelfWebsite',
  repoId: 'R_kgDOT3Ow1w',
  category: 'General',
  categoryId: 'DIC_kwDOT3Ow184DNCID',
  lang: 'zh-CN',
  theme: 'transparent_dark',
  inputPosition: 'bottom',
  // desc 是显示在 Tab 下方的一句介绍。Giscus 只渲染评论、不渲染讨论正文,
  // 所以这里的文字是从对应 Discussion 的正文手动同步过来的,改了正文记得同步这里。
  categories: [
    {
      id: 'chat',
      name: '闲聊',
      discussion: 6,
      desc: '聊聊家常 The channel is for chatting.'
    },
    {
      id: 'idea',
      name: '建议',
      discussion: 7,
      desc: '给我的各个仓库项目提供些建议 Give me some suggestions for each of my repository projects.'
    },
    {
      id: 'tech',
      name: '技术讨论',
      discussion: 8,
      desc: 'Technical discussions'
    },
    {
      id: 'blog',
      name: '个人博客',
      discussion: 9,
      desc: 'Share some articles I wrote.',
      // 该分类单独使用自定义主题:长评论截断到 8 行,点「在 GitHub 讨论」看全文
      theme: 'https://jiemoo.dpdns.org/giscus-theme.css?v=20261210'
    }
  ]
}
