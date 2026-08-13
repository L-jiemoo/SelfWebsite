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

initStarfield()
initTypewriter()
initNav()
