#!/usr/bin/env node
/* ============================================================
   把 GitHub Issue 里的留言抓成 comments.json
   ------------------------------------------------------------
   - 只读:用 GITHUB_TOKEN 提高限流额度(匿名 60 次/时)
   - 取最近的 MAX_COMMENTS 条,按时间正序输出
   - 正文只做截断,不做任何 HTML 处理;转义交给前端
   - 由 .github/workflows/sync-comments.yml 每天触发
   ============================================================ */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOKEN = process.env.GITHUB_TOKEN || ''
const REPO = process.env.GITHUB_REPOSITORY || ''
const ISSUE = Number(process.env.ISSUE_NUMBER || 1)
const MAX = Number(process.env.MAX_COMMENTS || 300)
const PER_PAGE = 100
const MAX_BODY = 4000

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_FILE = join(ROOT, 'comments.json')

function fail (message) {
  console.error(`[fetch-comments] ${message}`)
  process.exit(1)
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

async function readPrevious () {
  try {
    return JSON.parse(await readFile(OUT_FILE, 'utf8'))
  } catch {
    return null
  }
}

async function main () {
  if (!REPO) fail('GITHUB_REPOSITORY 缺失,请在 Actions 里运行')

  let issue
  try {
    issue = await api(`/repos/${REPO}/issues/${ISSUE}`)
  } catch (error) {
    // issue 还没建 / 编号填错:输出空列表而不是让工作流变红,前端会显示"暂无留言"
    if (error.status === 404 || error.status === 410) {
      console.warn(`[fetch-comments] issue #${ISSUE} 不存在,写入空列表`)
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
        `/repos/${REPO}/issues/${ISSUE}/comments?per_page=${PER_PAGE}&page=${page}&sort=created&direction=desc`
      )
      if (!Array.isArray(batch) || batch.length === 0) break
      collected.push(...batch)
      if (batch.length < PER_PAGE) break
    }
  }

  const latest = collected.slice(0, MAX).reverse().map(pick)
  const source = {
    repo: REPO,
    issue: issue
      ? {
          number: issue.number,
          title: issue.title || '',
          url: issue.html_url,
          comment_count: issue.comments || latest.length
        }
      : {
          number: ISSUE,
          title: '',
          url: `https://github.com/${REPO}/issues/${ISSUE}`,
          comment_count: 0
        }
  }

  // 内容没变就别动 generated_at:否则每天都会产生一个只有时间戳变化的提交
  const previous = await readPrevious()
  const unchanged = previous &&
    JSON.stringify(previous.comments) === JSON.stringify(latest) &&
    JSON.stringify(previous.source) === JSON.stringify(source)

  if (unchanged) {
    console.log(`[fetch-comments] ${latest.length} 条,内容无变化,保留原有 comments.json`)
    return
  }

  const payload = {
    generated_at: new Date().toISOString(),
    source,
    comments: latest
  }

  await writeFile(OUT_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log(`[fetch-comments] ${latest.length} 条 → comments.json`)
}

main().catch((error) => fail(error.stack || String(error)))
