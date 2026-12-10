/* ============================================================
   JieMoo.dev — 留言板(UI 控制器)
   ------------------------------------------------------------
   评论的读取、提交、回复、表情全部由 Giscus 完成,
   这里只负责原有的分类 Tab、锚点、加载/失败状态。
   Giscus 本身的生命周期在 giscus-manager.js,
   配置在 giscus-config.js,三者互不越界。
   ============================================================ */
(function () {
  const root = document.querySelector('[data-guestbook]')
  if (!root) return

  const config = window.GUESTBOOK_CONFIG || {}
  const manager = window.GiscusManager

  const tabsEl = root.querySelector('[data-guestbook-tabs]')
  const countEl = root.querySelector('[data-guestbook-count]')
  const linkEl = root.querySelector('[data-guestbook-link]')
  const mountEl = root.querySelector('[data-giscus]')
  const statusEl = root.querySelector('[data-giscus-status]')
  const descEl = root.querySelector('[data-guestbook-desc]')

  if (!tabsEl || !countEl || !mountEl || !statusEl) {
    console.error('[guestbook] 页面结构不完整,留言板无法渲染')
    return
  }

  if (!manager) {
    console.error('[guestbook] giscus-manager.js 未加载,留言板无法渲染')
    statusEl.textContent = '评论组件未加载,请刷新重试。'
    return
  }

  // 旧锚点 #bug 已并入「技术讨论」,保留兼容
  const HASH_ALIAS = { bug: 'tech' }

  const categories = (Array.isArray(config.categories) ? config.categories : [])
    .filter((item) => item && item.id)
    .map((item, index) => ({
      id: String(item.id),
      name: String(item.name || `分类 ${index + 1}`),
      discussion: Number(item.discussion) || 0,
      desc: String(item.desc || ''),
      theme: String(item.theme || '')
    }))
    // 编号还没填的分类直接跳过,别让一个漏填拖垮整个留言板
    .filter((item) => item.discussion > 0)

  let activeId = ''
  let giscus = null
  let started = false

  function discussionsUrl () {
    return `https://github.com/${config.repo || 'L-jiemoo/SelfWebsite'}/discussions`
  }

  function discussionUrl (category) {
    if (!category || !category.discussion || !config.repo) return ''
    return `https://github.com/${config.repo}/discussions/${category.discussion}`
  }

  function showLoading () {
    statusEl.hidden = false
    statusEl.textContent = '正在加载评论…'
    countEl.textContent = '正在加载评论…'
  }

  function hideLoading () {
    statusEl.hidden = true
  }

  function clearError () {
    const box = mountEl.querySelector('.guestbook-error')
    if (box) box.remove()
    delete mountEl.dataset.state
  }

  function showError (reason) {
    hideLoading()
    countEl.textContent =
      reason === manager.ERR.CONFIG ? '留言板未配置' : '评论组件加载失败'
    clearError()
    mountEl.dataset.state = 'error'

    const box = document.createElement('div')
    box.className = 'guestbook-error'

    const text = document.createElement('p')
    if (reason === manager.ERR.CONFIG) {
      text.textContent =
        '留言板缺少 Giscus 配置(repoId / categoryId / 讨论编号),暂时无法显示评论。'
    } else if (reason === manager.ERR.SCRIPT) {
      text.textContent = 'Giscus 脚本没能加载,可能被浏览器插件或网络拦截。'
    } else {
      text.textContent = '评论加载超时,可能是网络较慢或被拦截。'
    }

    const actions = document.createElement('div')
    actions.className = 'guestbook-error-actions'

    if (reason !== manager.ERR.CONFIG) {
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.className = 'guestbook-retry'
      retry.textContent = '重新加载'
      retry.addEventListener('click', function () {
        clearError()
        showLoading()
        giscus.reload()
      })
      actions.appendChild(retry)
    }

    const fallback = document.createElement('a')
    fallback.className = 'guestbook-cta'
    fallback.href = discussionsUrl()
    fallback.target = '_blank'
    fallback.rel = 'noreferrer noopener'
    fallback.textContent = '去 GitHub 讨论'
    actions.appendChild(fallback)

    box.appendChild(text)
    box.appendChild(actions)
    mountEl.appendChild(box)
  }

  function renderTabs () {
    tabsEl.innerHTML = ''
    for (const category of categories) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'guestbook-tab'
      button.dataset.cat = category.id
      button.setAttribute('role', 'tab')
      button.setAttribute('aria-selected', 'false')
      button.tabIndex = -1
      button.textContent = category.name
      button.addEventListener('click', function () {
        select(category.id)
      })
      tabsEl.appendChild(button)
    }
    tabsEl.hidden = false
  }

  function select (id, silent) {
    const category = categories.find((item) => item.id === id) || categories[0]
    if (!category) return
    activeId = category.id

    for (const button of tabsEl.children) {
      const isActive = button.dataset.cat === category.id
      button.classList.toggle('is-active', isActive)
      button.setAttribute('aria-selected', String(isActive))
      button.tabIndex = isActive ? 0 : -1
    }

    const url = discussionUrl(category)
    if (url) linkEl.href = url

    if (descEl) {
      if (category.desc) {
        descEl.textContent = category.desc
        descEl.hidden = false
      } else {
        descEl.textContent = ''
        descEl.hidden = true
      }
    }

    if (giscus) giscus.setTerm(category.discussion, category.theme || config.theme)

    // 记住当前分类:刷新 / 分享链接后还停在同一页
    if (!silent) {
      try {
        window.history.replaceState(null, '', `#${category.id}`)
      } catch (error) {
        /* 某些环境禁止改 hash,忽略 */
      }
    }
  }

  tabsEl.addEventListener('keydown', function (event) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    if (!categories.length) return
    event.preventDefault()
    const index = categories.findIndex((item) => item.id === activeId)
    const step = event.key === 'ArrowRight' ? 1 : -1
    const next = categories[(index + step + categories.length) % categories.length]
    select(next.id)
    const button = tabsEl.querySelector(`[data-cat="${next.id}"]`)
    if (button) button.focus()
  })

  function readHash () {
    const raw = String(window.location.hash || '').replace(/^#/, '').trim()
    if (!raw) return ''
    let value = raw
    try {
      value = decodeURIComponent(raw)
    } catch (error) {
      value = raw
    }
    return HASH_ALIAS[value] || value
  }

  function start () {
    if (started) return
    started = true

    if (!categories.length) {
      countEl.textContent = '暂无留言分类'
      tabsEl.hidden = true
      statusEl.hidden = false
      statusEl.textContent = '留言板还没有配置分类。'
      return
    }

    showLoading()

    // 只把有效分类交给 Giscus,保证配置校验和 Tab 一致
    giscus = manager.create(mountEl, Object.assign({}, config, { categories }), {
      onReady: function () {
        clearError()
        hideLoading()
        countEl.textContent = '评论来自 GitHub Discussions'
      },
      onError: showError
    })

    renderTabs()

    const wanted = readHash()
    const found = categories.some((item) => item.id === wanted)
    select(found ? wanted : categories[0].id, true)
  }

  /* 滚动到留言板附近才初始化 Giscus,别拖慢首屏 */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      function (entries) {
        if (!entries.some((entry) => entry.isIntersecting)) return
        io.disconnect()
        start()
      },
      { rootMargin: '300px 0px' }
    )
    io.observe(root)
  } else {
    start()
  }
})()
