#!/usr/bin/env node
/* ============================================================
   把 GitHub Issue 里的留言抓成 comments.json
   ------------------------------------------------------------
   - 一个 Issue = 一个留言分类,分类由 GUESTBOOK_CATEGORIES 配置
   - 只读:用 GITHUB_TOKEN 提高限流额度(匿名 60 次/时)
   - 每个分类取最近的 MAX_COMMENTS 条,按时间正序输出
   - 正文只做截断,不做任何 HTML 处理;转义交给前端
   - 内容没变就不写文件,避免每天产生只有时间戳的空提交
   ============================================================ */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOKEN = process.env.GITHUB_TOKEN || ''
const REPO = process.env.GITHUB_REPOSITORY || ''
const FALLBACK_ISSUE = Number(process.env.ISSUE_NUMBER || 1)
const MAX = Number(process.env.MAX_COMMENTS || 300)
const PER_PAGE = 100
const MAX_BODY = 4000

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_FILE = join(ROOT, 'comments.json')

function fail (message) {
  console.error(`[fetch-comments] ${message}`)
  process.exit(1)
}

/* GUESTBOOK_CATEGORIES 形如:
   [{"id":"chat","name":"闲聊","issue":1},{"id":"idea","name":"建议","issue":2}] */
function parseCategories () {
  const raw = (process.env.GUESTBOOK_CATEGORIES || '').trim()
  if (raw) {
    try {
      const list = JSON.parse(raw)
      const parsed = (Array.isArray(list) ? list : [])
        .filter((item) => item && Number(item.issue) > 0)
        .map((item, index) => ({
          id: String(item.id || `c${index + 1}`).replace(/[^\w-]/g, '') || `c${index + 1}`,
          name: String(item.name || `分类 ${index + 1}`),
          issue: Number(item.issue)
        }))
      if (parsed.length) return parsed
      console.warn('[fetch-comments] GUESTBOOK_CATEGORIES 为空数组,回退到单分类')
    } catch (error) {
      console.warn(`[fetch-comments] GUESTBOOK_CATEGORIES 解析失败,回退到单分类:${error.message}`)
    }
  }
  return [{ id: 'all', name: '留言', issue: FALLBACK_ISSUE }]
}

async function api (path, attempt = 0) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'jie-moo-guestbook-sync',
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {})
    }
  })

  // 限流 / 偶发 5xx:退避重试两次再放弃
  if ((res.status === 403 || res.status === 429 || res.status >= 500) && attempt < 2) {
    const wait = 1500 * (attempt + 1)
    console.warn(`[fetch-comments] ${res.status} on ${path}, retry in ${wait}ms`)
    await new Promise((resolve) => setTimeout(resolve, wait))
    return api(path, attempt + 1)
  }

  if (!res.ok) {
    const error = new Error(`${res.status} ${res.statusText} — ${path}`)
    error.status = res.status
    throw error
  }
  return res.json()
}

function cleanBody (raw) {
  const text = String(raw || '').replace(/\r\n/g, '\n').trim()
  return text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}…` : text
}

function pick (comment) {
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

async function collectCategory (category) {
  let issue = null
  try {
    issue = await api(`/repos/${REPO}/issues/${category.issue}`)
  } catch (error) {
    // Issue 还没建 / 编号填错:跳过评论,保留分类本身,前端显示空列表
    if (error.status === 404 || error.status === 410) {
      console.warn(`[fetch-comments] 分类「${category.name}」的 issue #${category.issue} 不存在`)
      issue = null
    } else {
      throw error
    }
  }

  const collected = []
  if (issue) {
    // direction=desc 先取最新的,凑够 MAX 条就停,再翻回时间正序
    for (let page = 1; collected.length < MAX; page++) {
      const batch = await api(
        `/repos/${REPO}/issues/${category.issue}/comments` +
        `?per_page=${PER_PAGE}&page=${page}&sort=created&direction=desc`
      )
      if (!Array.isArray(batch) || batch.length === 0) break
      collected.push(...batch)
      if (batch.length < PER_PAGE) break
    }
  }

  const comments = collected.slice(0, MAX).reverse().map(pick)
  return {
    id: category.id,
    name: category.name,
    issue: issue
      ? {
          number: issue.number,
          title: issue.title || '',
          url: issue.html_url,
          comment_count: issue.comments || comments.length
        }
      : {
          number: category.issue,
          title: '',
          url: `https://github.com/${REPO}/issues/${category.issue}`,
          comment_count: 0
        },
    comments
  }
}

async function readPrevious () {
  try {
    return JSON.parse(await readFile(OUT_FILE, 'utf8'))
  } catch {
    return null
  }
}

async function main () {
  if (!REPO) fail('GITHUB_REPOSITORY 缺失,请在 Actions 里运行')

  const categories = []
  for (const category of parseCategories()) {
    categories.push(await collectCategory(category))
  }

  const source = { repo: REPO }
  const previous = await readPrevious()
  const unchanged = previous &&
    JSON.stringify(previous.categories) === JSON.stringify(categories) &&
    JSON.stringify(previous.source) === JSON.stringify(source)

  if (unchanged) {
    const total = categories.reduce((sum, item) => sum + item.comments.length, 0)
    console.log(`[fetch-comments] ${total} 条,内容无变化,保留原有 comments.json`)
    return
  }

  const payload = {
    generated_at: new Date().toISOString(),
    source,
    categories
  }

  await writeFile(OUT_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  const summary = categories.map((item) => `${item.name} ${item.comments.length}`).join(' / ')
  console.log(`[fetch-comments] ${summary} → comments.json`)
}

main().catch((error) => fail(error.stack || String(error)))
