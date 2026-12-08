/* ============================================================
   JieMoo.dev — 留言板
   读取 comments.json(GitHub Actions 每天从 Issue 导出)并渲染。
   数据全部来自外部,插入 DOM 前一律转义;正文只识别行内代码与裸链接。
   ============================================================ */
(function () {
  const root = document.querySelector('[data-guestbook]')
  if (!root) return

  const list = root.querySelector('[data-guestbook-list]')
  const countEl = root.querySelector('[data-guestbook-count]')
  const emptyEl = root.querySelector('[data-guestbook-empty]')
  const linkEl = root.querySelector('[data-guestbook-link]')

  const ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESCAPE[ch])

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
    const isOwner = ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(comment.role)
    const name = comment.url
      ? `<a href="${esc(comment.url)}" target="_blank" rel="noreferrer noopener">${esc(comment.user)}</a>`
      : esc(comment.user)

    li.innerHTML =
      `<span class="guestbook-avatar" aria-hidden="true">${esc(initial)}</span>` +
      '<div>' +
        '<div class="guestbook-item-head">' +
          `<span class="guestbook-name">${name}</span>` +
          `<span class="guestbook-time">${esc(formatTime(comment.created_at))}</span>` +
          (isOwner ? '<span class="guestbook-badge">站长</span>' : '') +
        '</div>' +
        `<div class="guestbook-body">${formatBody(comment.body)}</div>` +
      '</div>'
    return li
  }

  function showMessage (text) {
    list.innerHTML = ''
    const li = document.createElement('li')
    li.className = 'guestbook-message'
    li.textContent = text
    list.appendChild(li)
    list.hidden = false
  }

  async function load () {
    try {
      // no-cache:站点用 _headers 声明了 no-cache,这里再显式确认一次
      const response = await fetch('comments.json', { cache: 'no-cache' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)

      const data = await response.json()
      const comments = Array.isArray(data.comments) ? data.comments : []
      const issueUrl = data.source && data.source.issue && data.source.issue.url
      if (issueUrl) linkEl.href = issueUrl

      if (!comments.length) {
        countEl.textContent = '暂无留言'
        emptyEl.hidden = false
        list.hidden = true
        return
      }

      const stamp = data.generated_at ? formatTime(data.generated_at) : ''
      countEl.textContent = stamp
        ? `共 ${comments.length} 条留言 · 同步于 ${stamp}`
        : `共 ${comments.length} 条留言`

      emptyEl.hidden = true
      const frag = document.createDocumentFragment()
      for (const comment of comments) frag.appendChild(renderItem(comment))
      list.innerHTML = ''
      list.hidden = false
      list.appendChild(frag)
    } catch (error) {
      countEl.textContent = '留言加载失败'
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
