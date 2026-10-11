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

  const text = 'JieMoo.dev — 个人小站 · 网页解密游戏'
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
    // 只有页内锚点(首页的 #top)才拦掉默认跳转、改成平滑滚动;
    // 子页面(工具箱/股市)的 logo 指向 /,那是真跳转 —— 一律 preventDefault
    // 会让「点 logo 回首页」彻底失灵,所以这里必须放行
    const href = logo.getAttribute('href') || ''
    if (href === '' || href.charAt(0) === '#') {
      e.preventDefault()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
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

/* ---------- 彩蛋:连点页面背景 5 次 → 五颗粒子连成弹珠机入口 ---------- */
function initPinballEgg() {
  // 有输入框的页面(如工具箱)可用 data-egg-off 关掉这个彩蛋,避免误触跳走
  if (document.body.hasAttribute('data-egg-off')) return

  const ENTRY = '/pinball-machine.html'
  const TAPS = 5
  const GAP = 1200          // 两次点击的最大间隔,超过则计数清零
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  let count = 0
  let last = 0
  let idle = null
  let hint = null
  let scene = null

  function showHint(n) {
    if (!hint) {
      hint = document.createElement('div')
      hint.style.cssText =
        'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:9998;' +
        'font-family:"JetBrains Mono",monospace;font-size:12px;letter-spacing:0.2em;' +
        'color:#63f2d3;background:rgba(6,10,20,0.75);border:1px solid rgba(99,242,211,0.3);' +
        'padding:6px 14px;border-radius:999px;pointer-events:none;opacity:0;transition:opacity 0.3s ease;'
      document.body.appendChild(hint)
    }
    hint.textContent = `TAP ${n}/${TAPS}`
    hint.style.opacity = '1'
  }

  function clearHint() {
    if (hint) {
      hint.remove()
      hint = null
    }
  }

  function centroid(pts) {
    let x = 0, y = 0
    for (const p of pts) { x += p.x; y += p.y }
    return { x: x / pts.length, y: y / pts.length }
  }

  // 点是否落在粒子群内(多边形内 或 靠近任一粒子)
  function hitTest(x, y) {
    if (!scene) return false
    const pts = scene.pts
    if (pts.some((p) => Math.hypot(p.x - x, p.y - y) < 24)) return true
    let inside = false
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j]
      if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
    }
    return inside
  }

  function dropScene() {
    if (!scene) return
    cancelAnimationFrame(scene.raf)
    scene.canvas.remove()
    scene = null
    document.body.style.cursor = ''
  }

  // 在点击处生成 5 颗粒子,连成一圈后等待点击
  function spawnScene(cx, cy) {
    const W = window.innerWidth
    const H = window.innerHeight
    const pad = 72
    const spin = Math.random() * Math.PI * 2
    const pts = []
    for (let i = 0; i < TAPS; i++) {
      const a = spin + (i / TAPS) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
      const r = 48 + Math.random() * 34
      pts.push({
        x: Math.min(W - pad, Math.max(pad, cx + Math.cos(a) * r)),
        y: Math.min(H - pad, Math.max(pad, cy + Math.sin(a) * r)),
      })
    }

    const canvas = document.createElement('canvas')
    canvas.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;z-index:9997;pointer-events:none;'
    document.body.appendChild(canvas)

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = W * dpr
    canvas.height = H * dpr
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const c = centroid(pts)
    let maxR = 0
    for (const p of pts) maxR = Math.max(maxR, Math.hypot(p.x - c.x, p.y - c.y))

    scene = { canvas, ctx, pts, c, maxR, born: performance.now(), alpha: 0, out: false, raf: 0 }
    scene.raf = requestAnimationFrame(frame)
  }

  function frame(now) {
    const s = scene
    if (!s) return
    const { ctx, pts, c } = s
    const W = window.innerWidth
    const H = window.innerHeight

    s.alpha = s.out ? s.alpha - 0.07 : Math.min(1, s.alpha + 0.06)
    if (s.alpha <= 0) {
      dropScene()
      return
    }

    const grow = Math.min(1, (now - s.born) / 520)
    const ease = 1 - Math.pow(1 - grow, 3)
    const pulse = reduce ? 1 : 0.82 + 0.18 * Math.sin(now * 0.004)

    ctx.clearRect(0, 0, W, H)

    // 连线:按顺序逐段点亮
    ctx.lineWidth = 1.6
    ctx.strokeStyle = `rgba(99, 242, 211, ${0.45 * s.alpha})`
    ctx.shadowColor = 'rgba(99, 242, 211, 0.55)'
    ctx.shadowBlur = 8
    ctx.beginPath()
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const seg = Math.min(1, Math.max(0, ease * pts.length - i))
      if (seg <= 0) continue
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(a.x + (b.x - a.x) * seg, a.y + (b.y - a.y) * seg)
    }
    ctx.stroke()
    ctx.shadowBlur = 0

    // 粒子
    for (const p of pts) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 5 * pulse * (0.4 + 0.6 * ease), 0, Math.PI * 2)
      ctx.fillStyle = `rgba(99, 242, 211, ${0.95 * s.alpha})`
      ctx.shadowColor = 'rgba(99, 242, 211, 0.8)'
      ctx.shadowBlur = 16
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.beginPath()
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(255, 255, 255, ${0.9 * s.alpha})`
      ctx.fill()
    }

    // 入口提示
    ctx.font = '600 12px "JetBrains Mono", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = `rgba(99, 242, 211, ${0.9 * s.alpha * ease})`
    ctx.fillText('进入弹珠机 ▶', c.x, c.y + s.maxR + 20)

    s.raf = requestAnimationFrame(frame)
  }

  document.addEventListener('resize', () => {
    if (!scene) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    scene.canvas.width = window.innerWidth * dpr
    scene.canvas.height = window.innerHeight * dpr
    scene.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  })

  document.addEventListener('mousemove', (e) => {
    if (!scene || scene.out) return
    document.body.style.cursor = hitTest(e.clientX, e.clientY) ? 'pointer' : ''
  })

  document.addEventListener('click', (e) => {
    // 粒子已连成:命中则进入弹珠机,点在别处则收起
    if (scene) {
      if (performance.now() - scene.born < 300) return
      if (hitTest(e.clientX, e.clientY)) {
        e.preventDefault()
        e.stopPropagation()
        dropScene()
        location.href = ENTRY
      } else {
        scene.out = true
        count = 0
      }
      return
    }

    // 计数:只在页面背景上点(链接/按钮/输入框不算)
    if (e.target.closest('a, button, input, textarea, select, label')) return
    const now = Date.now()
    if (now - last > GAP) count = 0
    last = now
    count++
    clearTimeout(idle)

    if (count >= TAPS) {
      count = 0
      clearHint()
      spawnScene(e.clientX, e.clientY)
      return
    }
    showHint(count)
    idle = setTimeout(() => {
      // 未达到 5 下:提示消失并重置
      count = 0
      clearHint()
    }, GAP)
  })
}

initStarfield()
initTypewriter()
initNav()
initEasterEgg()
initPinballEgg()
