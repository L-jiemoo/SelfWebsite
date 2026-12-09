/* ============================================================
   JieMoo.dev — 留言板
   读取 comments.json(GitHub Actions 定时从 Issue 导出)并渲染。
   - 一个 Issue = 一个分类,分类信息来自 JSON
   - 纯函数放在 guestbook-utils.js,便于单元测试
   - 数据来自外部,插入 DOM 前一律转义
   ============================================================ */
(function () {
  const root = document.querySelector('[data-guestbook]')
  if (!root) return

  const U = window.GuestbookUtils
  if (!U) {
    console.error('[guestbook] guestbook-utils.js 未加载,留言板无法渲染')
    return
  }

  const tabsEl = root.querySelector('[data-guestbook-tabs]')
  const listEl = root.querySelector('[data-guestbook-list]')
  const countEl = root.querySelector('[data-guestbook-count]')
  const emptyEl = root.querySelector('[data-guestbook-empty]')
  const linkEl = root.querySelector('[data-guestbook-link]')

  let categories = []
  let activeId = ''

  function renderMeta (total, updatedAt) {
    const time = U.formatDateTime(updatedAt)
    if (!total) {
      countEl.textContent = time ? `暂无留言 · 更新于 ${time}` : '暂无留言'
      return
    }
    countEl.textContent = time ? `共 ${total} 条留言 · 同步于 ${time}` : `共 ${total} 条留言`
  }

  function renderItem (comment) {
    const li = document.createElement('li')
    li.className = 'guestbook-item'

    const initial = String(comment.user || '?').trim().charAt(0) || '?'
    const name = comment.url
      ? `<a href="${U.escapeHtml(comment.url)}" target="_blank" rel="noreferrer noopener">${U.escapeHtml(comment.user)}</a>`
      : U.escapeHtml(comment.user)
    const badge = U.isOwnerRole(comment.role) ? '<span class="guestbook-badge">站长</span>' : ''

    li.innerHTML =
      `<span class="guestbook-avatar" aria-hidden="true">${U.escapeHtml(initial)}</span>` +
      '<div>' +
        '<div class="guestbook-item-head">' +
          `<span class="guestbook-name">${name}</span>` +
          `<span class="guestbook-time">${U.escapeHtml(U.formatDateTime(comment.created_at).slice(0, 10))}</span>` +
          badge +
        '</div>' +
        `<div class="guestbook-body">${U.formatBody(comment.body)}</div>` +
      '</div>'
    return li
  }

  function showMessage (text) {
    countEl.textContent = '留言加载失败'
    listEl.innerHTML = ''
    const li = document.createElement('li')
    li.className = 'guestbook-message'
    li.textContent = text
    listEl.appendChild(li)
    listEl.hidden = false
    emptyEl.hidden = true
    // 「去 GitHub 留言」链接保持可用,不隐藏
  }

  function renderTabs () {
    tabsEl.innerHTML = ''
    for (const category of categories) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'guestbook-tab'
      button.dataset.cat = category.id
      button.setAttribute('role', 'tab')
      button.innerHTML = `${U.escapeHtml(category.name)}<span>${category.comments.length}</span>`
      button.addEventListener('click', () => select(category.id))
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

    if (category.issue && category.issue.url) linkEl.href = category.issue.url

    if (!category.comments.length) {
      listEl.innerHTML = ''
      listEl.hidden = true
      emptyEl.hidden = false
    } else {
      const fragment = document.createDocumentFragment()
      for (const comment of category.comments) fragment.appendChild(renderItem(comment))
      listEl.innerHTML = ''
      listEl.appendChild(fragment)
      listEl.hidden = false
      emptyEl.hidden = true
    }

    // 记住当前分类:刷新 / 分享链接后还停在同一页
    if (!silent) {
      try {
        window.history.replaceState(null, '', `#${category.id}`)
      } catch (error) {
        /* 某些环境禁止改 hash,忽略 */
      }
    }
  }

  tabsEl.addEventListener('keydown', (event) => {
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

  async function load () {
    try {
      // GitHub Pages 的 CDN 默认给静态资源 10 分钟缓存,`_headers` 在那边不生效,
      // 所以用时间戳绕开 CDN,再用 no-store 防止浏览器自身复用
      const response = await fetch(`comments.json?t=${Date.now()}`, { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)

      const data = await response.json()
      const view = U.normalizePayload(data)
      categories = view.categories

      renderMeta(view.total, view.updatedAt)

      if (!categories.length) {
        countEl.textContent = '暂无留言'
        tabsEl.hidden = true
        listEl.hidden = true
        emptyEl.hidden = false
        return
      }

      renderTabs()
      const wanted = U.normalizeHash(window.location.hash)
      const found = categories.some((item) => item.id === wanted)
      select(found ? wanted : categories[0].id, true)
    } catch (error) {
      showMessage('没能读取到留言数据,可以直接去 GitHub 查看。')
      console.warn('[guestbook] 加载 comments.json 失败', error)
    }
  }

  /* 滚动到留言板附近才开始请求,别拖慢首屏 */
  let started = false
  function start () {
    if (started) return
    started = true
    load()
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      io.disconnect()
      start()
    }, { rootMargin: '300px 0px' })
    io.observe(root)
  } else {
    start()
  }
})()
