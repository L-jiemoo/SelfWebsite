#!/usr/bin/env node
/* ============================================================
   把 GitHub Issue 里的留言抓成 comments.json
   ------------------------------------------------------------
   安全原则:
   1. 任何一次 API 失败都不覆盖现有 comments.json
   2. 写入前做结构校验,先写临时文件再原子替换
   3. 失败分类沿用上一份数据,不允许留言"凭空消失"
   4. 只有全部请求成功且确实为 0 条时,才允许写入空数据
   5. 空白 / 连续重复由展示层过滤,绝不回写 GitHub
   ============================================================ */
import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const DEFAULT_MAX = 300
export const MAX_BODY = 4000
export const DUPLICATE_WINDOW_MS = 5 * 60 * 1000
const PER_PAGE = 100

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_FILE = join(ROOT, 'comments.json')

export class SyncError extends Error {
  constructor (message, details) {
    super(message)
    this.name = 'SyncError'
    this.details = details || {}
  }
}

/* ---------------------------------------------------------------- 配置 */

/* GUESTBOOK_CATEGORIES 形如:
   [{"id":"chat","name":"闲聊","issue":2},{"id":"idea","name":"建议","issue":3}] */
export function parseCategories (raw, fallbackIssue = 1) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text) {
    let list = null
    try {
      list = JSON.parse(text)
    } catch (error) {
      return {
        categories: [{ id: 'all', name: '留言', issue: Number(fallbackIssue) || 1 }],
        warning: `GUESTBOOK_CATEGORIES 解析失败(${error.message}),已回退到单分类`
      }
    }
    const parsed = (Array.isArray(list) ? list : [])
      .filter((item) => item && Number(item.issue) > 0)
      .map((item, index) => ({
        id: String(item.id || `c${index + 1}`).replace(/[^\w-]/g, '') || `c${index + 1}`,
        name: String(item.name || `分类 ${index + 1}`),
        issue: Number(item.issue)
      }))
    if (parsed.length) return { categories: parsed, warning: '' }
    return {
      categories: [{ id: 'all', name: '留言', issue: Number(fallbackIssue) || 1 }],
      warning: 'GUESTBOOK_CATEGORIES 为空或没有有效 issue,已回退到单分类'
    }
  }
  return { categories: [{ id: 'all', name: '留言', issue: Number(fallbackIssue) || 1 }], warning: '' }
}

/* ---------------------------------------------------------------- 数据清洗 */

export function cleanBody (raw) {
  return String(raw == null ? '' : raw).replace(/\r\n/g, '\n').trim()
}

export function pickComment (comment) {
  return {
    id: comment.id,
    user: comment.user?.login || 'ghost',
    avatar: comment.user?.avatar_url || '',
    url: comment.html_url,
    body: cleanBody(comment.body),
    created_at: comment.created_at,
    updated_at: comment.updated_at,
    role: comment.author_association || 'NONE',
    reactions: comment.reactions?.total_count || 0
  }
}

/* 过滤纯空白、截断超长、识别"同一人短时间内连发同样内容"的重复提交。
   只影响展示数据,不回写 GitHub;相邻间隔超过窗口的正常重复表达会保留。 */
export function selectComments (rawComments, options = {}) {
  const maxBody = options.maxBody || MAX_BODY
  const windowMs = options.duplicateWindowMs ?? DUPLICATE_WINDOW_MS
  const dropped = []
  const kept = []
  let last = null

  for (const raw of Array.isArray(rawComments) ? rawComments : []) {
    const picked = pickComment(raw)
    const body = picked.body

    if (!body) {
      dropped.push({ id: picked.id, user: picked.user, reason: 'empty' })
      continue
    }

    let finalBody = body
    if (body.length > maxBody) {
      finalBody = `${body.slice(0, maxBody)}…`
      dropped.push({ id: picked.id, user: picked.user, reason: 'truncated' })
    }

    if (last && last.user === picked.user && last.body === finalBody) {
      const gap = Math.abs(new Date(picked.created_at).getTime() - new Date(last.created_at).getTime())
      if (Number.isFinite(gap) && gap <= windowMs) {
        dropped.push({ id: picked.id, user: picked.user, reason: 'duplicate' })
        continue
      }
    }

    last = { ...picked, body: finalBody }
    kept.push(last)
  }

  return { kept, dropped }
}

/* ---------------------------------------------------------------- 结构校验 */

export function validatePayload (payload) {
  const errors = []

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, errors: ['根节点必须是对象'] }
  }
  if (!Array.isArray(payload.categories)) {
    errors.push('categories 必须是数组')
  } else {
    payload.categories.forEach((category, index) => {
      const at = `categories[${index}]`
      if (!category || typeof category !== 'object' || Array.isArray(category)) {
        errors.push(`${at} 必须是对象`)
        return
      }
      if (!category.id) errors.push(`${at}.id 缺失`)
      if (typeof category.name !== 'string' || !category.name) errors.push(`${at}.name 必须是字符串`)
      if (!Array.isArray(category.comments)) {
        errors.push(`${at}.comments 必须是数组`)
        return
      }
      category.comments.forEach((comment, sub) => {
        const label = `${at}.comments[${sub}]`
        if (!comment || typeof comment !== 'object') {
          errors.push(`${label} 必须是对象`)
          return
        }
        if (comment.id == null) errors.push(`${label}.id 缺失`)
        if (typeof comment.user !== 'string' || !comment.user) errors.push(`${label}.user 必须是字符串`)
        if (typeof comment.body !== 'string') errors.push(`${label}.body 必须是字符串`)
        if (!comment.created_at) errors.push(`${label}.created_at 缺失`)
      })
    })
  }

  if (!payload.meta || typeof payload.meta !== 'object') {
    errors.push('meta 缺失')
  } else {
    if (typeof payload.meta.total !== 'number' || !Number.isFinite(payload.meta.total)) {
      errors.push('meta.total 必须是数字')
    }
    if (!payload.meta.lastUpdated) errors.push('meta.lastUpdated 缺失')
  }

  return { ok: errors.length === 0, errors }
}

export function countTotal (categories) {
  return (Array.isArray(categories) ? categories : []).reduce(
    (sum, item) => sum + (Array.isArray(item?.comments) ? item.comments.length : 0),
    0
  )
}

export function previousTotal (previous) {
  if (!previous || typeof previous !== 'object') return 0
  const fromMeta = Number(previous.meta?.total)
  if (Number.isFinite(fromMeta) && fromMeta >= 0) return fromMeta
  if (Array.isArray(previous.categories)) return countTotal(previous.categories)
  if (Array.isArray(previous.comments)) return previous.comments.length
  return 0
}

/* ---------------------------------------------------------------- 抓取 */

async function requestJson (fetchImpl, url, token, attempt = 0) {
  const res = await fetchImpl(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'jie-moo-guestbook-sync',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  })

  if ((res.status === 403 || res.status === 429 || res.status >= 500) && attempt < 2) {
    await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)))
    return requestJson(fetchImpl, url, token, attempt + 1)
  }

  if (!res.ok) {
    const error = new SyncError(`${res.status} ${res.statusText || ''}`.trim(), { status: res.status, url })
    throw error
  }

  const data = await res.json()
  return data
}

async function fetchIssueAndComments (options) {
  const { repo, token, issueNumber, fetchImpl, max } = options
  const base = `https://api.github.com/repos/${repo}/issues/${issueNumber}`

  let issue = null
  try {
    issue = await requestJson(fetchImpl, base, token)
  } catch (error) {
    // 单个 Issue 不存在:交给上层决定是否沿用旧数据
    if (error instanceof SyncError && (error.details.status === 404 || error.details.status === 410)) {
      return { issue: null, raw: [], missing: true }
    }
    throw error
  }

  const raw = []
  for (let page = 1; raw.length < max; page += 1) {
    const url = `${base}/comments?per_page=${PER_PAGE}&page=${page}&sort=created&direction=desc`
    const batch = await requestJson(fetchImpl, url, token)
    if (!Array.isArray(batch)) {
      throw new SyncError('comments 接口返回的不是数组', { issueNumber, page })
    }
    if (batch.length === 0) break
    raw.push(...batch)
    if (batch.length < PER_PAGE) break
  }

  return { issue, raw, missing: false }
}

/* ---------------------------------------------------------------- 主流程 */

export async function syncComments (options) {
  const {
    repo,
    token = '',
    categories,
    fetchImpl = globalThis.fetch,
    max = DEFAULT_MAX,
    previous = null,
    now = () => new Date(),
    maxBody = MAX_BODY
  } = options

  if (!repo) throw new SyncError('GITHUB_REPOSITORY 缺失')
  if (!Array.isArray(categories) || categories.length === 0) {
    throw new SyncError('分类配置为空')
  }

  const previousCategories = new Map(
    (Array.isArray(previous?.categories) ? previous.categories : []).map((item) => [item.id, item])
  )

  const built = []
  const report = { categories: [], failures: [], filtered: 0, fetched: 0 }

  for (const category of categories) {
    const entry = {
      id: category.id,
      name: category.name,
      fetched: 0,
      kept: 0,
      dropped: [],
      stale: false,
      missing: false,
      error: ''
    }

    let result
    try {
      result = await fetchIssueAndComments({
        repo,
        token,
        issueNumber: category.issue,
        fetchImpl,
        max
      })
    } catch (error) {
      // 网络/权限/5xx:直接放弃整次同步,绝不覆盖
      throw new SyncError(
        `分类「${category.name}」(#${category.issue}) 抓取失败:${error.message || error}`,
        { category: category.name, issue: category.issue, cause: error.details || {} }
      )
    }

    let comments = []
    let issueMeta = {
      number: category.issue,
      title: '',
      url: `https://github.com/${repo}/issues/${category.issue}`,
      comment_count: 0
    }

    if (result.missing) {
      entry.missing = true
      report.failures.push({ category: category.name, issue: category.issue, reason: '404' })
      const fallback = previousCategories.get(category.id)
      if (fallback) {
        comments = Array.isArray(fallback.comments) ? fallback.comments : []
        issueMeta = { ...issueMeta, ...(fallback.issue || {}) }
        entry.stale = true
      }
    } else {
      entry.fetched = result.raw.length
      report.fetched += result.raw.length
      const selected = selectComments(result.raw.slice(0, max).reverse(), { maxBody })
      comments = selected.kept
      entry.kept = comments.length
      entry.dropped = selected.dropped
      report.filtered += selected.dropped.length
      issueMeta = {
        number: result.issue.number,
        title: result.issue.title || '',
        url: result.issue.html_url,
        comment_count: result.issue.comments || comments.length
      }
    }

    built.push({
      id: category.id,
      name: category.name,
      issue: issueMeta,
      comments
    })
    report.categories.push(entry)
  }

  const total = countTotal(built)
  const before = previousTotal(previous)

  // 空数据保护:有失败且总数下降,说明可能抓漏了,拒绝覆盖
  if (report.failures.length > 0 && total < before) {
    throw new SyncError(
      `数据可能不完整(失败 ${report.failures.length} 个分类,总数 ${before} → ${total}),已放弃写入`,
      { failures: report.failures, before, total }
    )
  }

  const timestamp = now().toISOString()
  const payload = {
    generated_at: timestamp,
    meta: {
      lastUpdated: timestamp,
      total,
      fetched: report.fetched,
      filtered: report.filtered
    },
    source: { repo },
    categories: built
  }

  const check = validatePayload(payload)
  if (!check.ok) {
    throw new SyncError(`生成的 JSON 结构校验失败:${check.errors.join('; ')}`, { errors: check.errors })
  }

  const unchanged = previous != null &&
    JSON.stringify(previous.categories) === JSON.stringify(payload.categories) &&
    JSON.stringify(previous.source) === JSON.stringify(payload.source)

  report.total = total
  report.previousTotal = before
  report.unchanged = unchanged

  return { payload, report, changed: !unchanged }
}

/* ---------------------------------------------------------------- 落盘 */

export async function writeAtomic (file, payload) {
  const check = validatePayload(payload)
  if (!check.ok) throw new SyncError(`拒绝写入:${check.errors.join('; ')}`)

  const text = `${JSON.stringify(payload, null, 2)}\n`
  const tmp = `${file}.tmp`

  await writeFile(tmp, text, 'utf8')

  let parsed
  try {
    parsed = JSON.parse(await readFile(tmp, 'utf8'))
  } catch (error) {
    await unlink(tmp).catch(() => {})
    throw new SyncError(`临时文件无法解析:${error.message}`)
  }

  const recheck = validatePayload(parsed)
  if (!recheck.ok) {
    await unlink(tmp).catch(() => {})
    throw new SyncError(`落盘后校验失败:${recheck.errors.join('; ')}`)
  }

  await rename(tmp, file)
  return { bytes: Buffer.byteLength(text, 'utf8') }
}

export async function readPrevious (file = OUT_FILE) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return null
  }
}

/* ---------------------------------------------------------------- CLI */

function log (message) {
  console.log(`[fetch-comments] ${message}`)
}

function warn (message) {
  console.warn(`[fetch-comments] ${message}`)
}

export async function main (env = process.env) {
  const repo = env.GITHUB_REPOSITORY || ''
  if (!repo) throw new SyncError('GITHUB_REPOSITORY 缺失,请在 Actions 里运行')

  const { categories, warning } = parseCategories(env.GUESTBOOK_CATEGORIES, env.ISSUE_NUMBER || 1)
  if (warning) warn(warning)
  log(`仓库 ${repo} · 分类 ${categories.map((c) => `${c.name}(#${c.issue})`).join(' / ')}`)

  const max = Number(env.MAX_COMMENTS || DEFAULT_MAX) || DEFAULT_MAX
  const previous = await readPrevious(OUT_FILE)

  const { payload, report, changed } = await syncComments({
    repo,
    token: env.GITHUB_TOKEN || '',
    categories,
    max,
    previous
  })

  for (const entry of report.categories) {
    const dropText = entry.dropped.length
      ? `,过滤 ${entry.dropped.length}(${entry.dropped.map((d) => d.reason).join('/')})`
      : ',过滤 0'
    const flag = entry.stale ? ',沿用上次数据' : entry.missing ? ',Issue 不存在' : ''
    log(`  · ${entry.name}:获取 ${entry.fetched} 条,保留 ${entry.kept}${dropText}${flag}`)
  }

  log(`汇总:总数 ${report.total}(上次 ${report.previousTotal}),过滤 ${report.filtered}`)

  if (!changed) {
    log('JSON 未变化,跳过写入')
    log('同步完成:无变更')
    return { changed: false, report }
  }

  const { bytes } = await writeAtomic(OUT_FILE, payload)
  log(`JSON 校验:通过`)
  log(`已写入 comments.json(${bytes} 字节)`)
  log('同步完成:已更新')
  return { changed: true, report }
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isCli) {
  main().catch((error) => {
    console.error(`[fetch-comments] 同步失败:${error.message || error}`)
    console.error('[fetch-comments] 已放弃本次写入,原有 comments.json 保持不变')
    if (error.details && Object.keys(error.details).length) {
      console.error(`[fetch-comments] 详情:${JSON.stringify(error.details)}`)
    }
    process.exit(1)
  })
}
