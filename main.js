/* ============================================================
   JieMoo.dev — 交互脚本
   星空粒子背景 / 终端打字机 / 移动端导航
   ============================================================ */

/* ---------- 星空粒子背景 ---------- */
function initStarfield() {
  const canvas = document.getElementById('starfield')
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const mouse = { x: -9999, y: -9999 }

  const count = Math.min(Math.floor(window.innerWidth / 7), 150)
  const stars = Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    z: Math.random() * 0.6 + 0.25,
    tw: Math.random() * Math.PI * 2,
  }))

  function resize() {
    canvas.width = canvas.offsetWidth * dpr
    canvas.height = canvas.offsetHeight * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function onMove(e) {
    const rect = canvas.getBoundingClientRect()
    mouse.x = e.clientX - rect.left
    mouse.y = e.clientY - rect.top
  }

  function draw(time) {
    const w = canvas.offsetWidth
    const h = canvas.offsetHeight
    ctx.clearRect(0, 0, w, h)
    const t = time / 1000

    // 微弱网格线,呼应「画布 / 关卡」意象
    ctx.strokeStyle = 'rgba(130, 150, 210, 0.045)'
    ctx.lineWidth = 1
    const gap = 56
    ctx.beginPath()
    for (let x = 0.5; x <= w; x += gap) { ctx.moveTo(x, 0); ctx.lineTo(x, h) }
    for (let y = 0.5; y <= h; y += gap) { ctx.moveTo(0, y); ctx.lineTo(w, y) }
    ctx.stroke()

    for (const s of stars) {
      s.tw += 0.008
      let x = s.x * w + Math.sin(t * 0.12 + s.tw) * 8 + (mouse.x - w / 2) * 0.012 * s.z
      let y = s.y * h + Math.cos(t * 0.1 + s.tw) * 8 + (mouse.y - h / 2) * 0.012 * s.z
      if (x < 0) x += w; else if (x > w) x -= w
      if (y < 0) y += h; else if (y > h) y -= h

      const alpha = 0.35 + 0.4 * Math.abs(Math.sin(s.tw))
      ctx.beginPath()
      ctx.fillStyle = s.z > 0.6 ? `rgba(99, 242, 211, ${alpha})` : `rgba(190, 205, 235, ${alpha * 0.9})`
      ctx.arc(x, y, s.z * 2.1, 0, Math.PI * 2)
      ctx.fill()
    }

    if (!reduceMotion) requestAnimationFrame(draw)
  }

  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('mousemove', onMove)

  if (reduceMotion) draw(0)
  else requestAnimationFrame(draw)
}

/* ---------- 终端打字机 ---------- */
function initTypewriter() {
  const line = document.getElementById('type-line')
  const cursor = document.getElementById('cursor')
  if (!line || !cursor) return

  const text = 'JieMoo.dev — 个人博客 · 网页解密游戏'
  let i = 0

  setTimeout(() => {
    const step = () => {
      if (i < text.length) {
        line.textContent += text[i]
        i++
        setTimeout(step, 55)
      } else {
        cursor.classList.add('blink')
      }
    }
    step()
  }, 500)
}

/* ---------- 移动端导航 ---------- */
function initNav() {
  const burger = document.getElementById('nav-burger')
  const links = document.getElementById('nav-links')
  if (!burger || !links) return

  burger.addEventListener('click', () => {
    const open = links.classList.toggle('is-open')
    burger.classList.toggle('is-open', open)
    burger.setAttribute('aria-expanded', open)
    burger.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单')
  })

  links.addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      links.classList.remove('is-open')
      burger.classList.remove('is-open')
      burger.setAttribute('aria-expanded', 'false')
    }
  })
}

/* ---------- 彩蛋:连点顶部 Logo 10 次 ---------- */
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3)
}

/* 把「JieMoo」文字渲染到离屏画布,采样出粒子目标点。
   字号会按实际文字宽度缩放,确保任何屏幕宽度下文字都完整落在画布内。 */
function sampleTextTargets(W, H) {
  const tmp = document.createElement('canvas')
  tmp.width = W
  tmp.height = H
  const tctx = tmp.getContext('2d')
  const text = 'JieMoo'
  let size = Math.min(W * 0.8, H * 0.55)
  tctx.font = `700 ${size}px "Chakra Petch", sans-serif`
  size = Math.min(size, (size * W * 0.92) / tctx.measureText(text).width)
  tctx.font = `700 ${size}px "Chakra Petch", sans-serif`
  tctx.fillStyle = '#fff'
  tctx.textAlign = 'center'
  tctx.textBaseline = 'middle'
  tctx.fillText(text, W / 2, H * 0.5)

  const data = tctx.getImageData(0, 0, W, H).data
  const stride = Math.max(2, Math.round(Math.sqrt((W * H) / 120000)))
  const pts = []
  for (let y = 0; y < H; y += stride) {
    for (let x = 0; x < W; x += stride) {
      if (data[(y * W + x) * 4 + 3] > 128) pts.push({ x, y })
    }
  }
  let out = pts
  while (out.length > 2600) {
    const half = []
    for (let i = 0; i < out.length; i += 2) half.push(out[i])
    out = half
  }
  return out
}

function launchEgg(reduce) {
  if (document.getElementById('egg-overlay')) return

  const overlay = document.createElement('div')
  overlay.id = 'egg-overlay'
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:9999;pointer-events:none;transition:opacity 0.8s ease;'
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
  overlay.appendChild(canvas)
  document.body.appendChild(overlay)

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = window.innerWidth * dpr
  canvas.height = window.innerHeight * dpr
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const W = window.innerWidth
  const H = window.innerHeight

  const targets = sampleTextTargets(W, H)
  const fillerN = reduce ? 0 : Math.max(600, Math.min(1600, Math.round((W * H) / 900)))
  const parts = []

  for (const t of targets) {
    parts.push({
      role: 'text',
      x: reduce ? t.x : Math.random() * W,
      y: reduce ? t.y : Math.random() * H,
      tx: t.x,
      ty: t.y,
      from: null,
      delay: reduce ? 0 : Math.random() * 1200,
      base: 0.95,
      r: 2.2,
    })
  }
  for (let i = 0; i < fillerN; i++) {
    parts.push({
      role: 'filler',
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 1.2,
      vy: (Math.random() - 0.5) * 1.2,
      delay: Math.random() * 1200,
      base: 0.55,
      r: 1.4,
    })
  }

  const FILL = reduce ? 0 : 1400
  const DISSOLVE = reduce ? 0 : 1600
  const HOLD = reduce ? 1500 : 2200
  const total = FILL + DISSOLVE + HOLD
  const start = performance.now()

  function draw(now) {
    const t = now - start
    if (t >= total) {
      overlay.style.opacity = '0'
      overlay.addEventListener('transitionend', () => overlay.remove(), { once: true })
      return
    }

    ctx.clearRect(0, 0, W, H)
    const q = (t - FILL) / (DISSOLVE || 1)

    for (const p of parts) {
      let a = 0

      if (t < FILL) {
        // 阶段一:粒子逐渐亮起,铺满屏幕
        const fp = Math.min(1, Math.max(0, (t - p.delay) / FILL))
        p.x += p.vx || 0
        p.y += p.vy || 0
        a = p.base * easeOutCubic(fp)
      } else if (p.role === 'text') {
        // 阶段二:文字粒子向目标汇聚,留下「JieMoo」
        if (p.from === null) p.from = { x: p.x, y: p.y }
        const k = DISSOLVE > 0 ? easeOutCubic(Math.min(1, q)) : 1
        p.x = p.from.x + (p.tx - p.from.x) * k
        p.y = p.from.y + (p.ty - p.from.y) * k
        const tw = Math.sin(now * 0.003 + p.tx * 0.01) * 0.06
        a = p.base * (0.92 + tw)
      } else {
        // 填充粒子渐隐消散
        const k = DISSOLVE > 0 ? Math.min(1, q) : 1
        p.x += p.vx
        p.y += p.vy
        a = p.base * (1 - k)
      }

      if (a <= 0.01) continue
      ctx.beginPath()
      if (p.role === 'text') {
        ctx.shadowColor = 'rgba(99, 242, 211, 0.6)'
        ctx.shadowBlur = 10
        ctx.fillStyle = `rgba(99, 242, 211, ${a})`
      } else {
        ctx.shadowBlur = 0
        ctx.fillStyle = `rgba(190, 205, 235, ${a})`
      }
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.shadowBlur = 0
    requestAnimationFrame(draw)
  }

  requestAnimationFrame(draw)
}

function initEasterEgg() {
  const logo = document.querySelector('.nav-logo')
  if (!logo) return
  // 移动端去掉双击缩放延迟,防止吞掉连点
  logo.style.touchAction = 'manipulation'
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  let count = 0
  let last = 0
  let hint = null
  let timer = null

  function showHint(n) {
    if (n <= 0) {
      if (hint) hint.style.opacity = '0'
      return
    }
    if (!hint) {
      hint = document.createElement('div')
      hint.style.cssText =
        'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9998;' +
        'font-family:"JetBrains Mono",monospace;font-size:12px;letter-spacing:0.2em;' +
        'color:#63f2d3;background:rgba(6,10,20,0.75);border:1px solid rgba(99,242,211,0.3);' +
        'padding:6px 14px;border-radius:999px;pointer-events:none;opacity:0;transition:opacity 0.3s ease;'
      document.body.appendChild(hint)
    }
    hint.textContent = `TAP ${n}/10`
    hint.style.opacity = '1'
  }

  function clearHint() {
    if (hint) {
      hint.remove()
      hint = null
    }
  }

  logo.addEventListener('click', (e) => {
    e.preventDefault()
    window.scrollTo({ top: 0, behavior: 'smooth' })
    const now = Date.now()
    if (now - last > 1300) count = 0
    last = now
    count++
    showHint(count)
    clearTimeout(timer)
    timer = setTimeout(() => {
      // 超过 1.3s 未连续点击:计数清零,提示消失
      count = 0
      if (hint) hint.style.opacity = '0'
    }, 1300)
    if (count >= 10) {
      clearTimeout(timer)
      count = 0
      clearHint()
      launchEgg(reduce)
    }
  })
}

/* ---------- 博客预览:首页渲染最新 3 篇 ---------- */
function initBlogPreview() {
  const list = document.getElementById('blog-preview')
  if (!list) return
  const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const empty = (msg) =>
    `<p style="grid-column:1/-1;text-align:center;color:var(--muted);font-family:var(--font-mono);font-size:14px;padding:40px 0">${msg}</p>`

  fetch('blog/posts.json')
    .then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return res.json()
    })
    .then((posts) => {
      const sorted = posts.slice().sort((a, b) => b.date.localeCompare(a.date))
      if (!sorted.length) {
        list.innerHTML = empty('还没有文章,敬请期待。')
        return
      }
      list.innerHTML = sorted
        .slice(0, 3)
        .map(
          (p) => `
            <a class="post-card" href="${esc(p.url)}">
              <div class="post-meta">
                <span class="post-tag">${esc(p.tag)}</span>
                <span class="post-date">${esc(p.date)}</span>
              </div>
              <h3 class="post-title">${esc(p.title)}</h3>
              <p class="post-excerpt">${esc(p.desc)}</p>
              <span class="post-more">阅读全文<span class="btn-arrow">→</span></span>
            </a>`
        )
        .join('')
    })
    .catch(() => {
      list.innerHTML = empty('文章列表加载失败。')
    })
}

initStarfield()
initTypewriter()
initNav()
initEasterEgg()
initBlogPreview()
