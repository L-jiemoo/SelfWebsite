/* ============================================================
   JieMoo.dev — 留言板
   读取 comments.json(GitHub Actions 每天从 Issue 导出)并渲染。
   一个 Issue = 一个分类,分类信息来自 JSON,前端只负责切换与展示。
   数据全部来自外部,插入 DOM 前一律转义。
   ============================================================ */
(function () {
  const root = document.querySelector('[data-guestbook]')
  if (!root) return

  const tabsEl = root.querySelector('[data-guestbook-tabs]')
  const listEl = root.querySelector('[data-guestbook-list]')
  const countEl = root.querySelector('[data-guestbook-count]')
  const emptyEl = root.querySelector('[data-guestbook-empty]')
  const linkEl = root.querySelector('[data-guestbook-link]')

  const ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESCAPE[ch])

  const OWNER_ROLES = ['OWNER', 'MEMBER', 'COLLABORATOR', 'CONTRIBUTOR']

  let categories = []
  let activeId = ''
  let stamp = ''

  /* 先整体转义,再把裸链接挑出来变可点;顺序反了会把转义结果再破坏 */
  function formatBody (raw) {
    let html = esc(raw)
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>')
    html = html.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
      const clean = url.replace(/[.,;:!?)]+$/, '')
      const tail = url.slice(clean.length)
      return `<a href="${clean}" target="_blank" rel="noreferrer noopener">${clean}</a>${tail}`
    })
    return html
  }

  function formatTime (iso) {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    const pad = (n) => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  }

  function renderItem (comment) {
    const li = document.createElement('li')
    li.className = 'guestbook-item'

    const initial = String(comment.user || '?').trim().charAt(0) || '?'
    const name = comment.url
      ? `<a href="${esc(comment.url)}" target="_blank" rel="noreferrer noopener">${esc(comment.user)}</a>`
      : esc(comment.user)
    const badge = OWNER_ROLES.includes(comment.role)
      ? '<span class="guestbook-badge">站长</span>'
      : ''

    li.innerHTML =
      `<span class="guestbook-avatar" aria-hidden="true">${esc(initial)}</span>` +
      '<div>' +
        '<div class="guestbook-item-head">' +
          `<span class="guestbook-name">${name}</span>` +
          `<span class="guestbook-time">${esc(formatTime(comment.created_at))}</span>` +
          badge +
        '</div>' +
        `<div class="guestbook-body">${formatBody(comment.body)}</div>` +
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
  }

  function renderTabs () {
    tabsEl.innerHTML = ''
    for (const category of categories) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'guestbook-tab'
      button.dataset.cat = category.id
      button.setAttribute('role', 'tab')
      const count = Array.isArray(category.comments) ? category.comments.length : 0
      button.innerHTML = `${esc(category.name)}<span>${count}</span>`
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

    const comments = Array.isArray(category.comments) ? category.comments : []
    if (!comments.length) {
      countEl.textContent = `${category.name} · 暂无留言`
      listEl.innerHTML = ''
      listEl.hidden = true
      emptyEl.hidden = false
    } else {
      countEl.textContent = stamp
        ? `${category.name} · ${comments.length} 条 · 同步于 ${stamp}`
        : `${category.name} · ${comments.length} 条留言`
      const fragment = document.createDocumentFragment()
      for (const comment of comments) fragment.appendChild(renderItem(comment))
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
      categories = Array.isArray(data.categories) ? data.categories : []
      stamp = data.generated_at ? formatTime(data.generated_at) : ''

      // 兼容旧的单列表结构
      if (!categories.length && Array.isArray(data.comments) && data.comments.length) {
        categories = [{
          id: 'all',
          name: '留言',
          issue: (data.source && data.source.issue) || {},
          comments: data.comments
        }]
      }

      if (!categories.length) {
        countEl.textContent = '暂无留言'
        tabsEl.hidden = true
        listEl.hidden = true
        emptyEl.hidden = false
        return
      }

      renderTabs()
      // hash 可能是畸形编码(decodeURIComponent 会抛错),坏值就当没指定分类
      let wanted = ''
      try {
        wanted = decodeURIComponent(window.location.hash.replace(/^#/, ''))
      } catch (error) {
        wanted = ''
      }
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
