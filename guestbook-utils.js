/* ============================================================
   JieMoo.dev — 留言板纯函数
   ------------------------------------------------------------
   这里只放不依赖 DOM 的逻辑:转义、链接化、时间格式化、
   新/旧数据结构归一。浏览器里挂到 window.GuestbookUtils,
   Node 里可以 require 出来做单元测试。
   ============================================================ */
(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  if (root) root.GuestbookUtils = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict'

  const ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

  // GitHub 上的作者身份:站长/协作者才加标记
  const OWNER_ROLES = ['OWNER', 'MEMBER', 'COLLABORATOR', 'CONTRIBUTOR']

  function escapeHtml (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch])
  }

  /* 先整体转义,再把裸链接挑出来变可点;顺序反了会把转义结果再破坏 */
  function formatBody (raw) {
    let html = escapeHtml(raw)
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>')
    html = html.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
      const clean = url.replace(/[.,;:!?)]+$/, '')
      const tail = url.slice(clean.length)
      return `<a href="${clean}" target="_blank" rel="noreferrer noopener">${clean}</a>${tail}`
    })
    return html
  }

  function pad2 (n) {
    return String(n).padStart(2, '0')
  }

  /* 用访客本地时区显示,输入可以是 ISO 字符串或 Date */
  function formatDateTime (input) {
    if (input == null || input === '') return ''
    const date = input instanceof Date ? input : new Date(input)
    if (Number.isNaN(date.getTime())) return ''
    return (
      date.getFullYear() +
      '-' + pad2(date.getMonth() + 1) +
      '-' + pad2(date.getDate()) +
      ' ' + pad2(date.getHours()) +
      ':' + pad2(date.getMinutes())
    )
  }

  function isOwnerRole (role) {
    return OWNER_ROLES.includes(role)
  }

  function totalComments (categories) {
    if (!Array.isArray(categories)) return 0
    return categories.reduce((sum, item) => {
      const list = item && Array.isArray(item.comments) ? item.comments : []
      return sum + list.length
    }, 0)
  }

  /* URL #chat → "chat";去掉首尾空白与非法字符之外的解码 */
  function normalizeHash (hash) {
    if (typeof hash !== 'string') return ''
    const raw = hash.replace(/^#/, '').trim()
    if (!raw) return ''
    try {
      return decodeURIComponent(raw)
    } catch (error) {
      return raw
    }
  }

  /* 把 comments.json 归一成 { categories, total, updatedAt }
     - 新格式:categories[] + meta{lastUpdated,total}
     - 旧格式:comments[] 平铺,兼容为单个「留言」分类 */
  function normalizePayload (data) {
    const source = data && typeof data === 'object' ? data : {}
    let categories = Array.isArray(source.categories) ? source.categories : []

    if (!categories.length && Array.isArray(source.comments)) {
      const legacyIssue = (source.source && source.source.issue) || {}
      categories = [{
        id: 'all',
        name: '留言',
        issue: legacyIssue,
        comments: source.comments
      }]
    }

    categories = categories
      .filter((item) => item && typeof item === 'object')
      .map((item, index) => ({
        id: String(item.id || `c${index + 1}`),
        name: String(item.name || `分类 ${index + 1}`),
        issue: item.issue && typeof item.issue === 'object' ? item.issue : {},
        comments: Array.isArray(item.comments) ? item.comments : []
      }))

    const meta = source.meta && typeof source.meta === 'object' ? source.meta : {}
    const counted = totalComments(categories)
    const metaTotal = Number(meta.total)
    const total = Number.isFinite(metaTotal) && metaTotal >= 0 ? metaTotal : counted

    const updatedAt = meta.lastUpdated || source.generated_at || null

    return { categories, total, updatedAt }
  }

  return {
    escapeHtml,
    formatBody,
    formatDateTime,
    isOwnerRole,
    totalComments,
    normalizeHash,
    normalizePayload,
    OWNER_ROLES
  }
})
