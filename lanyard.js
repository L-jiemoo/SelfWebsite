/* ============================================================
   JieMoo.dev — 隐藏彩蛋:悬挂工牌
   移植自 github.com/xu-yaoting/hanging-pass
    Verlet/PBD 绳索 + 刚体夹片与 O 型环 + 扭转缎带 + 5×7 点阵印花
   零依赖,只用 DOM + SVG;无 Three.js,缎带为 2D 着色版本
   ============================================================ */
(() => {
  'use strict'

  const SVG_NS = 'http://www.w3.org/2000/svg'
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max)
  const fmt = (v) => v.toFixed(2)

  const STRAP_TAIL = 22            // 缎带末端伸进夹片板的长度
  const BASE_ROPE_RATIO = 0.62     // 绳长 = 视口高 × 0.62
  const TARGET_PERIOD = 1.86       // 目标摆动周期(秒)
  const MAX_SWING = (88 * Math.PI) / 180
  const CORD_STRETCH = 0.28        // 拖动时绳子的最大拉伸比例
  const ROPE_SPRING = 150          // 松手后回弹的弹簧刚度
  const ROPE_DAMPING = 12
  const ENTRANCE = { ropeStretch: 0.075, angle: 0.035, omega: 0.14 }
  const RIBBON_STEPS = 36
  const HALF_WIDTH = 17
  const RIBBON_THICKNESS = 7  // 缎带侧壁厚度(px):扭转时露出的暗边,没有它带子就是零厚度贴纸
  const KNOT_AT = 0.5         // 拧结位置(沿可见吊带 0 顶端 → 1 夹片);留出上段平直区给印花
  const KNOT_WIDTH = 0.22     // 拧结影响范围;太小会变成"掐一下",看不出整条在旋
  const PINCH_FLOOR = 0.2     // 拧到最紧时的下限:留一点宽度才是"拧紧的缎带",归零会看成断成两截
  const TWIST_PEAK = Math.PI  // 翻面途中最多拧 180°(半圈)
  const REST_TWIST = 0.16     // 静止时的基础扭转(×π):带子始终略侧着镜头,有厚度也有明暗
  const LABEL_TEXT = 'JIEMOO.DEV'
  const LABEL_PIXEL = 1.5

  /* ---------- 5×7 点阵字形(印花用) ---------- */
  const GLYPHS = {
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
    C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
    D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
    E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
    F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
    G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
    H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
    J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
    K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
    L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
    M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
    N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
    O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
    Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
    T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
    U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
    W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
    X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
    Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
    Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
    0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
    1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
    3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
    4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
    5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
    6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
    7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
    8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
    9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
    '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
    ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....']
  }
  const GLYPH_W = 5
  const GLYPH_H = 7
  const glyphRows = (char) => GLYPHS[char.toUpperCase()] || GLYPHS[' ']

  /* ---------- 绳索物理:Verlet 链 + PBD 约束 ---------- */
  function createSim (options) {
    const cfg = Object.assign({
      segments: 20,
      ropeLength: 382,
      cordLength: 150,
      pinX: 0,
      pinY: -220,
      gravity: 6482,
      frictionPerFrame: 0.976,
      chainInvMass: 0.06,
      bendStiffness: 0.3,
      iterations: 24,
      fixedDt: 1 / 60,
      maxSubSteps: 5,
      maxAngle: MAX_SWING,
      returnStrength: 0
    }, options)

    const pts = []
    const drag = { active: false, x: 0, y: 0, vx: 0, vy: 0, offsetX: 0, offsetY: 0 }
    let accumulator = 0
    const segLen = () => cfg.ropeLength / (cfg.segments - 1)

    for (let i = 0; i < cfg.segments; i++) {
      const y = cfg.pinY + i * segLen()
      pts.push({ x: cfg.pinX, y, ox: cfg.pinX, oy: y, pinned: i === 0, w: cfg.chainInvMass })
    }
    const comY = pts[cfg.segments - 1].y + cfg.cordLength
    const com = { x: cfg.pinX, y: comY, ox: cfg.pinX, oy: comY, pinned: false, w: 1 }
    pts.push(com)

    function constrain (a, b, length, strength) {
      const k = strength === undefined ? 1 : strength
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.hypot(dx, dy) || 1e-4
      const correction = ((length - distance) / distance) * k
      const mx = dx * correction
      const my = dy * correction
      const wa = a.pinned ? 0 : a.w
      const wb = b.pinned ? 0 : b.w
      const total = wa + wb
      if (total <= 0) return
      a.x -= mx * (wa / total)
      a.y -= my * (wa / total)
      b.x += mx * (wb / total)
      b.y += my * (wb / total)
    }

    function integrate (dt) {
      const damping = Math.pow(cfg.frictionPerFrame, dt * 60)
      const gravity = cfg.gravity * dt * dt
      for (const p of pts) {
        if (p.pinned) continue
        const vx = (p.x - p.ox) * damping
        const vy = (p.y - p.oy) * damping
        p.ox = p.x
        p.oy = p.y
        p.x += vx
        p.y += vy + gravity
        if (!drag.active) p.x += (cfg.pinX - p.x) * cfg.returnStrength * dt * dt
      }
      if (drag.active) {
        // 拖动目标必须留在「夹片 → 卡片」绳长之内,否则解算器拉不回来,绳子和卡片会看起来断掉
        const clip = pts[cfg.segments - 1]
        const pdx = drag.x - clip.x
        const pdy = drag.y - clip.y
        const pdist = Math.hypot(pdx, pdy) || 1
        const limit = Math.max(1, cfg.cordLength)
        const k = pdist > limit ? limit / pdist : 1
        com.x = clip.x + pdx * k
        com.y = clip.y + pdy * k
        com.ox = com.x - drag.vx * dt * k
        com.oy = com.y - drag.vy * dt * k
      }
    }

    function solve () {
      const length = segLen()
      for (let iteration = 0; iteration < cfg.iterations; iteration++) {
        // 拖动优先:夹片到卡片的距离是最后一条约束,快速拖动也不会把连接处扯出来
        if (drag.active) {
          com.x = drag.x
          com.y = drag.y
          com.ox = com.x - drag.vx * cfg.fixedDt
          com.oy = com.y - drag.vy * cfg.fixedDt
        }
        for (let i = 0; i < cfg.segments - 1; i++) constrain(pts[i], pts[i + 1], length)
        if (cfg.bendStiffness > 0) {
          for (let i = 1; i < cfg.segments - 1; i++) {
            constrain(pts[i - 1], pts[i + 1], length * 2, cfg.bendStiffness)
          }
        }
        pts[0].x = cfg.pinX
        pts[0].y = cfg.pinY

        const clip = pts[cfg.segments - 1]
        const cardAngle = Math.atan2(com.x - clip.x, com.y - clip.y)
        if (Math.abs(cardAngle) > cfg.maxAngle) {
          const safeAngle = clamp(cardAngle, -cfg.maxAngle, cfg.maxAngle)
          clip.x = com.x - Math.sin(safeAngle) * cfg.cordLength
          clip.y = com.y - Math.cos(safeAngle) * cfg.cordLength
        }
        constrain(clip, com, cfg.cordLength)
      }
    }

    function step (dt) {
      if (!(dt > 0)) return
      accumulator += Math.min(dt, 0.25)
      let count = 0
      while (accumulator >= cfg.fixedDt && count < cfg.maxSubSteps) {
        integrate(cfg.fixedDt)
        solve()
        accumulator -= cfg.fixedDt
        count++
      }
      if (count === cfg.maxSubSteps) accumulator = 0
    }

    function grab (px, py) {
      drag.active = true
      drag.x = com.x
      drag.y = com.y
      drag.vx = 0
      drag.vy = 0
      drag.offsetX = px - com.x
      drag.offsetY = py - com.y
    }

    function dragTo (px, py, dt) {
      if (!drag.active) return
      const x = px - drag.offsetX
      const y = py - drag.offsetY
      if (dt > 0) {
        drag.vx = clamp(drag.vx * 0.4 + ((x - drag.x) / dt) * 0.6, -1800, 1800)
        drag.vy = clamp(drag.vy * 0.4 + ((y - drag.y) / dt) * 0.6, -1800, 1800)
      }
      drag.x = x
      drag.y = y
    }

    function release () {
      drag.active = false
    }

    function setRopeLength (length) {
      if (length > 1) cfg.ropeLength = length
    }

    function state () {
      const clip = pts[cfg.segments - 1]
      const dx = com.x - clip.x
      const dy = com.y - clip.y
      return {
        points: pts,
        clip: { x: clip.x, y: clip.y },
        com: { x: com.x, y: com.y },
        angleDeg: (Math.atan2(dx, dy) * 180) / Math.PI,
        velocity: { x: (com.x - com.ox) / cfg.fixedDt, y: (com.y - com.oy) / cfg.fixedDt },
        dragging: drag.active
      }
    }

    /** 绕挂点旋转 θ 并给出对应切向速度,松手后靠重力摆动 */
    function swing (theta, omega) {
      const cos = Math.cos(theta)
      const sin = Math.sin(theta)
      const apply = (p) => {
        if (p.pinned) return
        const dx = p.x - cfg.pinX
        const dy = p.y - cfg.pinY
        p.x = cfg.pinX + dx * cos - dy * sin
        p.y = cfg.pinY + dx * sin + dy * cos
        const vx = -omega * (p.y - cfg.pinY)
        const vy = omega * (p.x - cfg.pinX)
        p.ox = p.x - vx * cfg.fixedDt
        p.oy = p.y - vy * cfg.fixedDt
      }
      for (const p of pts) apply(p)
      apply(com)
    }

    return { step, grab, dragTo, release, setRopeLength, state, swing }
  }

  /* ---------- 扭转缎带几何 ----------
     θ(s) = 沿绳长的扭转角, w(s) = W/2 × |cos θ|:
     正对镜头最宽,侧过去只剩一条边,所以中间细、两头宽 */
  function sampleRibbon (polyline, twist, steps, yTop, yBottom) {
    if (polyline.length < 2) return []
    const arc = [0]
    for (let i = 1; i < polyline.length; i++) {
      arc.push(arc[i - 1] + Math.hypot(polyline[i].x - polyline[i - 1].x, polyline[i].y - polyline[i - 1].y))
    }
    const total = arc[arc.length - 1] || 1
    const count = Math.max(2, steps)
    // depth: 0 = 完全摊平, 1 = 拧满半圈
    const depth = clamp(Math.abs(twist) / TWIST_PEAK, 0, 1)
    const out = []
    for (let s = 0; s <= count; s++) {
      const target = (total * s) / count
      let i = 1
      while (i < arc.length - 1 && arc[i] < target) i++
      const a = polyline[i - 1]
      const b = polyline[i]
      const segLength = arc[i] - arc[i - 1] || 1
      const k = (target - arc[i - 1]) / segLength
      const point = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
      const dx = b.x - a.x
      const dy = b.y - a.y
      const length = Math.hypot(dx, dy) || 1
      const normal = { x: -dy / length, y: dx / length }
      const ySpan = Math.max(1, yBottom - yTop)
      const twistK = clamp((point.y - yTop) / ySpan, 0, 1)
      const knot = Math.exp(-Math.pow((twistK - KNOT_AT) / KNOT_WIDTH, 2))
      // theta = 该点实际扭转角;两端几乎不扭,中段拧得最多 —— 这样整条带子是"旋"出来的,不是被掐出来的
      const theta = twist * knot
      const cosT = Math.cos(theta)
      // 拧结处收窄到几乎一条线(留 PINCH_FLOOR),上下两端保持原宽 —— 参考图的"沙漏"
      const pinch = 1 - depth * knot * (1 - PINCH_FLOOR)
      out.push({
        point,
        normal,
        theta,
        facing: Math.abs(cosT),   // 投影宽度系数:正对镜头 1,完全侧过去 0
        edge: Math.abs(Math.sin(theta)), // 侧壁投影:拧得越狠,露出的侧面越宽
        pinch,
        flippedSide: cosT < 0,    // 真正翻到背面的才是"背面"
        arc: target
      })
    }
    return out
  }

  function ribbonOutline (samples, halfWidth) {
    if (samples.length < 2) return ''
    const left = []
    const right = []
    for (const s of samples) {
      const w = halfWidth * s.facing * s.pinch
      left.push(`${fmt(s.point.x + s.normal.x * w)} ${fmt(s.point.y + s.normal.y * w)}`)
      right.push(`${fmt(s.point.x - s.normal.x * w)} ${fmt(s.point.y - s.normal.y * w)}`)
    }
    right.reverse()
    return `M ${left.join(' L ')} L ${right.join(' L ')} Z`
  }

  function ribbonQuads (samples, halfWidth, frontColor = '#627564', backColor = '#4c5d50') {
    const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
    const f = hex(frontColor)
    const b = hex(backColor)
    const out = []
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i]
      const n = samples[i + 1]
      const wa = halfWidth * a.facing * a.pinch
      const wb = halfWidth * n.facing * n.pinch
      const p1 = { x: a.point.x + a.normal.x * wa, y: a.point.y + a.normal.y * wa }
      const p2 = { x: n.point.x + n.normal.x * wb, y: n.point.y + n.normal.y * wb }
      const p3 = { x: n.point.x - n.normal.x * wb, y: n.point.y - n.normal.y * wb }
      const p4 = { x: a.point.x - a.normal.x * wa, y: a.point.y - a.normal.y * wa }
      const mix = ((a.flippedSide ? 1 : 0) + (n.flippedSide ? 1 : 0)) / 2
      // 侧过去的面收不到光:亮度跟着投影宽度走,扭转的明暗交界才立得住
      const lit = 0.34 + 0.66 * clamp((a.facing + n.facing) / 2, 0, 1)
      const rgb = f.map((v, k) => Math.round((v + (b[k] - v) * mix) * lit))
      out.push({
        d: `M ${fmt(p1.x)} ${fmt(p1.y)} L ${fmt(p2.x)} ${fmt(p2.y)} L ${fmt(p3.x)} ${fmt(p3.y)} L ${fmt(p4.x)} ${fmt(p4.y)} Z`,
        fill: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
      })
    }
    return out
  }

  /* ---------- 缎带侧壁 / 偏心高光 ----------
     真实缎带有厚度:侧对镜头时露出的那一面比正面暗得多。
     宽度用 edge = |sin θ| 投影,所以只在"拧"的地方出现 —— 这正是立体感的来源 */
  function ribbonWalls (samples, halfWidth, thickness) {
    if (samples.length < 2) return { left: '', right: '' }
    const build = (sign) => {
      const outer = []
      const inner = []
      for (const s of samples) {
        const w = halfWidth * s.facing * s.pinch
        const t = thickness * s.edge
        outer.push(`${fmt(s.point.x + s.normal.x * sign * (w + t))} ${fmt(s.point.y + s.normal.y * sign * (w + t))}`)
        inner.push(`${fmt(s.point.x + s.normal.x * sign * w)} ${fmt(s.point.y + s.normal.y * sign * w)}`)
      }
      inner.reverse()
      return `M ${outer.join(' L ')} L ${inner.join(' L ')} Z`
    }
    return { left: build(1), right: build(-1) }
  }

  /* 带面上的窄条(按宽度比例 from→to 截取):
     用来抬高光、压暗两侧边缘,让断面读起来是弧的而不是一张纸。
     sign = 1 取法线正侧,-1 取另一侧 */
  function ribbonOffsetBand (samples, halfWidth, from, to, sign) {
    if (samples.length < 2) return ''
    const dir = sign === undefined ? 1 : sign
    const near = []
    const far = []
    for (const s of samples) {
      const w = halfWidth * s.facing * s.pinch * dir
      near.push(`${fmt(s.point.x + s.normal.x * w * from)} ${fmt(s.point.y + s.normal.y * w * from)}`)
      far.push(`${fmt(s.point.x + s.normal.x * w * to)} ${fmt(s.point.y + s.normal.y * w * to)}`)
    }
    far.reverse()
    return `M ${near.join(' L ')} L ${far.join(' L ')} Z`
  }

  /* 物理链每帧都有细微抖动,直接拿它采样会让缎带和印花一起"哆嗦"。
     这里做拉普拉斯平滑(两端固定):形状几乎不变,时间上稳定得多。 */
  function smoothPolyline (polyline, iterations) {
    const passes = iterations || 1
    if (polyline.length < 3) return polyline.map((p) => ({ x: p.x, y: p.y }))
    let current = polyline.map((p) => ({ x: p.x, y: p.y }))
    for (let pass = 0; pass < passes; pass++) {
      const next = current.map((p) => ({ x: p.x, y: p.y }))
      for (let i = 1; i < current.length - 1; i++) {
        next[i].x = (current[i - 1].x + current[i].x * 2 + current[i + 1].x) / 4
        next[i].y = (current[i - 1].y + current[i].y * 2 + current[i + 1].y) / 4
      }
      current = next
    }
    return current
  }

  function centerlinePath (samples) {
    if (samples.length < 2) return ''
    return `M ${samples.map((s) => `${fmt(s.point.x)} ${fmt(s.point.y)}`).join(' L ')}`
  }

  /* ---------- 印花:沿折线按弧长摆放每个字形 ---------- */
  function layoutLabel (polyline, text, options) {
    if (polyline.length < 2 || !text) return { poses: [], pixel: 0, naturalPixel: 0 }
    const visibleTop = options.visibleTop === undefined ? 6 : options.visibleTop
    const gapCells = options.gapCells === undefined ? 1 : options.gapCells
    const arc = [0]
    for (let i = 1; i < polyline.length; i++) {
      arc.push(arc[i - 1] + Math.hypot(polyline[i].x - polyline[i - 1].x, polyline[i].y - polyline[i - 1].y))
    }
    const totalArc = arc[arc.length - 1] || 1

    let visibleStart = 0
    for (let i = 0; i < polyline.length; i++) {
      if (polyline[i].y >= visibleTop) {
        visibleStart = arc[i]
        break
      }
    }
    const reserve = options.bottomReserve || 0
    const visibleLength = Math.max(0, totalArc - visibleStart - reserve)

    const cellsPerChar = GLYPH_W + gapCells
    const wanted = text.length * cellsPerChar
    const naturalPixel = visibleLength > 0
      ? clamp((visibleLength - 6) / wanted, 0.5, options.pixel)
      : options.pixel
    // pixelOverride:外部把字号做低通平滑后回填,避免绳长微变导致印花每帧"呼吸"
    const pixel = options.pixelOverride > 0 ? options.pixelOverride : naturalPixel
    const advance = cellsPerChar * pixel
    const textLength = advance * text.length

    const pointAt = (s) => {
      const t = clamp(s, 0, totalArc)
      let i = 1
      while (i < arc.length - 1 && arc[i] < t) i++
      const a = polyline[i - 1]
      const b = polyline[i]
      const segLength = arc[i] - arc[i - 1] || 1
      const k = (t - arc[i - 1]) / segLength
      return {
        p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k },
        angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
      }
    }

    // anchor:文字在可见段里的落点(0 顶端 / 0.5 居中 / 1 贴夹片),避免正好压在拧结处被压扁
    const anchor = options.anchor === undefined ? 0.5 : clamp(options.anchor, 0, 1)
    const start = visibleStart + Math.max(0, (visibleLength - textLength) * anchor)
    const poses = []
    for (let i = 0; i < text.length; i++) {
      const at = start + advance * i + (pixel * GLYPH_W) / 2
      const { p, angle } = pointAt(at)
      poses.push({ x: p.x, y: p.y, angle })
    }
    return { poses, pixel, naturalPixel }
  }

  /* ---------- 工牌面板 ---------- */
  const TEMPLATE = `
    <div class="le-backdrop" data-le-close></div>
    <p class="le-ghost" aria-hidden="true">PLAY.</p>

    <div class="le-chrome" aria-hidden="true">
      <p class="le-mark">jiemoo<span>.</span></p>
      <p class="le-cap le-cap--studio">PERSONAL SITE<br />个人小站</p>
      <p class="le-cap le-cap--edition">THE HANGING PASS<br />EDITION 01 / 2026</p>
      <p class="le-cap le-cap--left">✳ OBJECTS<br />WITH FEELING</p>
      <p class="le-cap le-cap--fig">FIG. 01<br />THE EVERYDAY<br />IDENTITY OBJECT</p>
      <p class="le-cap le-cap--foot">01 / THE HANGING PASS · 10 / 10</p>
      <p class="le-cap le-cap--footright">DESIGNED TO BE PLAYED WITH</p>
    </div>

    <button class="le-close" type="button" aria-label="关闭彩蛋" data-le-close>×</button>

    <section class="le-scene" aria-label="JieMoo 的悬挂工牌">
      <svg class="le-rig" aria-hidden="true">
        <defs>
          <linearGradient id="le-metal" x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stop-color="#dfe6f2"></stop>
            <stop offset="0.35" stop-color="#a8b6c9"></stop>
            <stop offset="0.62" stop-color="#6d7c92"></stop>
            <stop offset="1" stop-color="#a3b0c2"></stop>
          </linearGradient>
          <pattern id="le-weave" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
            <path d="M 0 2.5 H 5" stroke="#04120f" stroke-opacity="0.5" stroke-width="1"></path>
          </pattern>
        </defs>
        <path data-band d="" fill="#4fbfa6" stroke="#0f3a31" stroke-width="1.2" stroke-linejoin="round"></path>
        <path data-wall-left d="" fill="#3f8d7b" stroke="none" opacity="0"></path>
        <path data-wall-right d="" fill="#14453b" stroke="none" opacity="0"></path>
        <g data-shade></g>
        <path data-flank-left d="" fill="#0d3b32" stroke="none" opacity="0"></path>
        <path data-flank-right d="" fill="#0d3b32" stroke="none" opacity="0"></path>
        <path data-highlight d="" fill="#a6fbe6" stroke="none"></path>
        <path data-weave d="" fill="url(#le-weave)" stroke="none" opacity="0.45"></path>
        <path data-thread d="" fill="none" stroke="#04120f" stroke-width="1" opacity="0.35"></path>
        <g data-label class="le-label"></g>
        <g data-clip>
          <rect x="-24" y="-47" width="48" height="35" rx="5" fill="#000000" opacity="0.12"></rect>
          <rect x="-24" y="-48" width="48" height="35" rx="5" fill="url(#le-metal)"></rect>
          <rect x="-20" y="-44" width="40" height="26" rx="3.5" fill="#000000" opacity="0.1"></rect>
          <rect x="-10.5" y="-37" width="21" height="6" rx="3" fill="#00000066"></rect>
          <rect x="-17" y="-48" width="34" height="8" fill="#2f9e88" opacity="0.55"></rect>
          <circle cx="0" cy="-12.6" r="2.6" fill="#2a3444" opacity="0.85"></circle>
          <path d="M -1.5 -13.6 A 2.6 2.6 0 0 1 1.5 -13.6" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="0.9"></path>
        </g>
      </svg>

      <article class="le-card" role="button" tabindex="0"
               aria-label="JieMoo 工牌,正面。拖动可摆动,单击翻面,方向键或回车同样可翻面">
        <div class="le-tilt">
          <div class="le-flip">
            <div class="le-face le-face--front" data-face="front">
              <span class="le-edge">ID / 01 / JM301</span>
              <p class="le-caps">CREATIVE STUDIO</p>
              <p class="le-wordmark le-iri">jiemoo<span>.</span></p>
              <p class="le-name"><i aria-hidden="true"></i><span class="le-iri">JieMoo</span></p>
              <p class="le-role">个人小站 · 前端 / 独立游戏</p>
              <ul class="le-list">
                <li><span>01</span>网页解密游戏</li>
                <li><span>02</span>网络工程师工具箱</li>
                <li><span>03</span>模拟股市</li>
              </ul>
              <div class="le-sponsor">
                <span class="le-qr" role="img" aria-label="JieMoo 的赞赏码"></span>
                <p class="le-sponsor-text">扫码赞助<span>SUPPORT THE SITE</span></p>
              </div>
              <dl class="le-rows">
                <div><dt>NOTE</dt><dd>后续将增加更多功能</dd></div>
                <div><dt>SITE</dt><dd>jiemoo.dpdns.org</dd></div>
              </dl>
              <div class="le-foot">
                <span class="le-code">JM-001</span>
                <span class="le-tile" aria-hidden="true">J</span>
                <span class="le-bar" aria-hidden="true"></span>
              </div>
              <span class="le-mono-letter" aria-hidden="true">J</span>
            </div>
            <div class="le-face le-face--back" data-face="back" aria-hidden="true">
              <span class="le-edge">EDITION 01 / 2026</span>
              <p class="le-caps">CREDITS</p>
              <p class="le-back-lead le-iri">Wow! You Found the Egg!</p>
              <p class="le-back-desc le-iri">There should be other Easter eggs.</p>
              <dl class="le-rows">
                <div><dt>WEBSITE</dt><dd>jiemoo.dpdns.org</dd></div>
                <div><dt>SOURCE</dt><dd>原工牌项目地址:github.com/xu-yaoting/hanging-pass</dd></div>
                <dl class="le-iri">
                <div><dt>TYPE</dt><dd>工牌效果非网站作者项目</dd></div>
                </dl>
              </dl>
              <div class="le-foot">
                <span class="le-code">jiemoo.dpdns.org</span>
                <span class="le-bar" aria-hidden="true"></span>
              </div>
              <span class="le-mono-letter le-mono-letter--back" aria-hidden="true">P</span>
            </div>
          </div>
        </div>
        <i class="le-hole" aria-hidden="true"></i>
      </article>

      <svg class="le-rig le-rig--front" aria-hidden="true">
        <g data-ring>
          <ellipse cx="0" cy="5" rx="11" ry="7" fill="#000000" opacity="0.3"></ellipse>
          <ellipse cx="0" cy="2.4" rx="10" ry="6" fill="#000000" opacity="0.2"></ellipse>
          <ellipse cx="0" cy="0" rx="5.2" ry="5" fill="#2a3444"></ellipse>
          <ellipse cx="0" cy="-1.4" rx="5.2" ry="3.2" fill="#141b27" opacity="0.7"></ellipse>
          <g data-hook>
            <ellipse cx="0" cy="-4.2" rx="8.6" ry="8.6" fill="none" stroke="url(#le-metal)" stroke-width="3.1"></ellipse>
            <path d="M -6.1 -9.6 A 8.6 8.6 0 0 1 1.7 -12.8" fill="none" stroke="#ffffffe0" stroke-width="1.3" stroke-linecap="round"></path>
            <path d="M 6.1 0.2 A 8.6 8.6 0 0 1 -1.9 4.4" fill="none" stroke="#0b1120" stroke-opacity="0.55" stroke-width="1.2" stroke-linecap="round"></path>
          </g>
          <ellipse cx="0.8" cy="1.8" rx="4.8" ry="2.2" fill="#000000" opacity="0.32"></ellipse>
        </g>
      </svg>
    </section>

    <p class="le-hint">拖动摆动 · 点击翻转 · 点背景关闭</p>
  `

  let root = null
  let controller = null
  // 关闭后的一小段时间内继续「占用」:关掉工牌的那一击不该被别的彩蛋当成点击
  let closedAt = 0
  const CLOSE_GRACE = 250

  function openEgg () {
    if (root) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const el = document.createElement('div')
    el.className = 'le-root'
    el.id = 'lanyard-egg'
    el.innerHTML = TEMPLATE
    document.body.appendChild(el)
    document.documentElement.classList.add('le-noscroll')

    root = el
    controller = createController(el, reduce)
    controller.start()

    requestAnimationFrame(() => el.classList.add('is-open'))
    document.dispatchEvent(new CustomEvent('lanyard:open'))
  }

  function closeEgg () {
    if (!root || !controller) return
    const el = root
    const ctrl = controller
    root = null
    controller = null
    ctrl.destroy()
    el.classList.remove('is-open')
    el.classList.add('is-closing')
    document.documentElement.classList.remove('le-noscroll')
    window.setTimeout(() => el.remove(), 340)
    closedAt = performance.now()
    document.dispatchEvent(new CustomEvent('lanyard:close'))
  }

  function createController (rootEl, reduced) {
    const scene = rootEl.querySelector('.le-scene')
    const card = rootEl.querySelector('.le-card')
    const tilt = rootEl.querySelector('.le-tilt')
    const flip = rootEl.querySelector('.le-flip')
    const front = rootEl.querySelector('[data-face="front"]')
    const back = rootEl.querySelector('[data-face="back"]')
    const hole = rootEl.querySelector('.le-hole')
    const strapBand = rootEl.querySelector('[data-band]')
    const strapWallLeft = rootEl.querySelector('[data-wall-left]')
    const strapWallRight = rootEl.querySelector('[data-wall-right]')
    const strapHighlight = rootEl.querySelector('[data-highlight]')
    const strapFlankLeft = rootEl.querySelector('[data-flank-left]')
    const strapFlankRight = rootEl.querySelector('[data-flank-right]')
    const strapWeave = rootEl.querySelector('[data-weave]')
    const strapThread = rootEl.querySelector('[data-thread]')
    const strapLabel = rootEl.querySelector('[data-label]')
    const strapShade = rootEl.querySelector('[data-shade]')
    const clip = rootEl.querySelector('[data-clip]')
    const ring = rootEl.querySelector('[data-ring]')

    let sim = null
    let sceneRect = scene.getBoundingClientRect()
    let cardW = 0
    let cardH = 0
    let holeOffset = 14
    let pin = { x: 0, y: 0 }
    let baseRopeLength = 0
    let cordLength = 0
    let ropeLength = 0
    let ropeVelocity = 0
    let maxVisibleAngle = MAX_SWING
    let minVisibleY = 0
    let flipAngle = 0
    let flipVelocity = 0
    let flipTarget = 0
    let labelPixel = 0
    let tiltX = 0
    let tiltY = 0
    let lastTime = 0
    let raf = 0
    let resizeRaf = 0
    let wakeTime = 0
    let stableFrames = 0
    let lastAngle = 0
    let dragTarget = null
    let destroyed = false
    const pointer = { id: -1, x: 0, y: 0, moved: 0, lastMove: 0, grabX: 0, grabY: 0 }

    /* 扭转明暗:每段一个四边形,每帧只改 d 和 fill */
    const shadeQuads = []
    for (let i = 0; i < RIBBON_STEPS; i++) {
      const quad = document.createElementNS(SVG_NS, 'path')
      quad.setAttribute('fill', '#26382b')
      quad.setAttribute('opacity', '0')
      strapShade.appendChild(quad)
      shadeQuads.push(quad)
    }

    /* 印花:每个字符一个 <g>,每帧只写 transform */
    const labelGlyphs = []
    for (const char of LABEL_TEXT) {
      const group = document.createElementNS(SVG_NS, 'g')
      const rows = glyphRows(char)
      for (let row = 0; row < rows.length; row++) {
        for (let col = 0; col < rows[row].length; col++) {
          if (rows[row][col] !== '#') continue
          const rect = document.createElementNS(SVG_NS, 'rect')
          rect.setAttribute('x', String(col))
          rect.setAttribute('y', String(row))
          rect.setAttribute('width', '1')
          rect.setAttribute('height', '1')
          group.appendChild(rect)
        }
      }
      strapLabel.appendChild(group)
      labelGlyphs.push(group)
    }

    function measure () {
      card.style.transform = 'none'
      sceneRect = scene.getBoundingClientRect()
      const cardRect = card.getBoundingClientRect()
      const holeRect = hole.getBoundingClientRect()
      cardW = cardRect.width
      cardH = cardRect.height
      holeOffset = holeRect.top + holeRect.height / 2 - cardRect.top
      card.style.setProperty('--le-hole-offset', `${holeOffset}px`)

      cordLength = cardH / 2 - holeOffset
      baseRopeLength = Math.max(220, sceneRect.height * BASE_ROPE_RATIO)
      const restComY = sceneRect.height / 2
      const restClipY = restComY - cordLength
      pin = { x: sceneRect.width / 2, y: restClipY - baseRopeLength }
      const totalReach = baseRopeLength + cordLength

      // 即使拖到视口外,也要保证工牌有一部分留在屏幕里
      minVisibleY = cardH * 0.25
      const horizontalReach = Math.max(0, sceneRect.width / 2 - cardW * 0.25)
      const verticalReach = Math.max(0, minVisibleY - pin.y)
      maxVisibleAngle = Math.min(
        MAX_SWING,
        Math.asin(clamp(horizontalReach / totalReach, 0, 1)),
        Math.acos(clamp(verticalReach / totalReach, -1, 1))
      )

      const effectivePendulumLength = cordLength * 0.7
      sim = createSim({
        ropeLength: baseRopeLength,
        cordLength,
        pinX: pin.x,
        pinY: pin.y,
        gravity: (4 * Math.PI * Math.PI * effectivePendulumLength) / (TARGET_PERIOD * TARGET_PERIOD),
        fixedDt: 1 / 120,
        frictionPerFrame: 0.9915,
        chainInvMass: 0.06,
        bendStiffness: 0.45,
        maxAngle: maxVisibleAngle,
        returnStrength: 36
      })
      lastAngle = 0
      dragTarget = null
      ropeLength = baseRopeLength
      ropeVelocity = 0
      render()
    }

    function toLocal (event) {
      return { x: event.clientX - sceneRect.left, y: event.clientY - sceneRect.top }
    }

    function clampToReach (point) {
      const dx = point.x - pin.x
      const dy = point.y - pin.y
      const length = baseRopeLength * (1 + CORD_STRETCH) + cordLength
      const radius = clamp(Math.hypot(dx, dy), Math.max(length * 0.6, minVisibleY - pin.y), length)
      const angle = clamp(Math.atan2(dx, dy), -maxVisibleAngle, maxVisibleAngle)
      return { x: pin.x + Math.sin(angle) * radius, y: pin.y + Math.cos(angle) * radius }
    }

    function render () {
      const state = sim.state()
      const points = state.points
      const clipPoint = state.clip

      // 吊带折线:从挂点走到夹片,末端主动退进夹片板 STRAP_TAIL
      const raw = [{ x: points[0].x, y: points[0].y }]
      let lastDrawn = points[0]
      for (let i = 1; i < points.length - 2; i++) {
        if (Math.hypot(points[i].x - clipPoint.x, points[i].y - clipPoint.y) <= STRAP_TAIL) break
        raw.push({ x: points[i].x, y: points[i].y })
        lastDrawn = points[i]
      }
      const endX = clipPoint.x - lastDrawn.x
      const endY = clipPoint.y - lastDrawn.y
      const endLength = Math.hypot(endX, endY) || 1
      raw.push({
        x: clipPoint.x - (endX / endLength) * STRAP_TAIL,
        y: clipPoint.y - (endY / endLength) * STRAP_TAIL
      })

      // 绳子物理每帧都带细微抖动:先平滑再采样,缎带和印花才不会被抖出毛刺
      const polyline = smoothPolyline(raw, 2)
      const clipY = polyline[polyline.length - 1].y

      /* 扭转 = 翻面那半圈 + 一点基础扭转 + 随横向摆动变化的惯性扭转。
         有基础扭转,带子静止时也是斜对镜头的 —— 这样才有侧壁、有明暗交界;
         否则永远是一张正对镜头的平纸。 */
      const flipProgress = clamp(Math.abs(flipAngle) / 180, 0, 1)
      const flipTwist = Math.pow(Math.sin(flipProgress * Math.PI), 0.7)
      const ambient = clamp(REST_TWIST + state.velocity.x * 0.0009, -0.42, 0.42)
      const twist = (ambient + flipTwist) * TWIST_PEAK
      const ribbon = sampleRibbon(polyline, twist, RIBBON_STEPS, 6, clipY)
      const twistDepth = clamp(Math.abs(twist) / TWIST_PEAK, 0, 1)

      strapBand.setAttribute('d', ribbonOutline(ribbon, HALF_WIDTH))

      // 侧壁:扭转时露出的那一面。宽度 = 厚度 × |sin θ|,两端几乎为 0,中段最宽
      const walls = ribbonWalls(ribbon, HALF_WIDTH, RIBBON_THICKNESS)
      strapWallLeft.setAttribute('d', walls.left)
      strapWallRight.setAttribute('d', walls.right)
      let maxEdge = 0
      let avgFacing = 0
      for (const r of ribbon) {
        if (r.edge > maxEdge) maxEdge = r.edge
        avgFacing += r.facing
      }
      avgFacing /= Math.max(1, ribbon.length)
      const wallOpacity = clamp(maxEdge * 1.6, 0, 1).toFixed(3)
      strapWallLeft.setAttribute('opacity', wallOpacity)
      strapWallRight.setAttribute('opacity', wallOpacity)

      const quads = ribbonQuads(ribbon, HALF_WIDTH, '#63f2d3', '#2b8f7c')
      for (let i = 0; i < shadeQuads.length; i++) {
        const quad = quads[i]
        shadeQuads[i].setAttribute('d', quad ? quad.d : '')
        shadeQuads[i].setAttribute('fill', quad ? quad.fill : 'none')
        shadeQuads[i].setAttribute('opacity', quad ? '1' : '0')
      }
      // 断面塑形:中间一道偏高光 + 两侧内缘压暗,读起来才是弧面而不是纸片
      strapHighlight.setAttribute('d', ribbonOffsetBand(ribbon, HALF_WIDTH, 0.16, 0.58))
      strapHighlight.setAttribute('opacity', (0.18 + avgFacing * 0.42).toFixed(3))
      // 斜纹织纹:给平涂的色块补一点织物材质,不然扭转起来还是像塑料条
      strapWeave.setAttribute('d', ribbonOutline(ribbon, HALF_WIDTH))
      strapWeave.setAttribute('opacity', (0.28 + avgFacing * 0.3).toFixed(3))
      strapFlankLeft.setAttribute('d', ribbonOffsetBand(ribbon, HALF_WIDTH, 0.76, 1, 1))
      strapFlankRight.setAttribute('d', ribbonOffsetBand(ribbon, HALF_WIDTH, 0.76, 1, -1))
      const flankOpacity = (0.24 + (1 - avgFacing) * 0.4).toFixed(3)
      strapFlankLeft.setAttribute('opacity', flankOpacity)
      strapFlankRight.setAttribute('opacity', flankOpacity)
      strapThread.setAttribute('d', centerlinePath(ribbon))
      strapThread.setAttribute('opacity', (0.12 + (1 - avgFacing) * 0.45).toFixed(3))

      /* 印花:先按自然字号排一次,把字号低通平滑后重排。
         原来每帧都重算字距,绳子一抖文字就"呼吸";现在字号只在真实形变时缓慢跟随。 */
      const labelOptions = { pixel: LABEL_PIXEL, visibleTop: 6, bottomReserve: 34, anchor: 0 }
      const probe = layoutLabel(polyline, LABEL_TEXT, labelOptions)
      if (!(labelPixel > 0)) labelPixel = probe.naturalPixel
      else labelPixel += (probe.naturalPixel - labelPixel) * 0.14
      const layout = layoutLabel(polyline, LABEL_TEXT, {
        pixel: LABEL_PIXEL,
        visibleTop: 6,
        bottomReserve: 34,
        anchor: 0,
        pixelOverride: labelPixel
      })
      const poses = layout.poses
      for (let i = 0; i < labelGlyphs.length && i < poses.length; i++) {
        const pose = poses[i]
        const glyphK = clamp((pose.y - 6) / Math.max(1, clipY - 6), 0, 1)
        const knot = Math.exp(-Math.pow((glyphK - KNOT_AT) / KNOT_WIDTH, 2))
        const theta = twist * knot
        const cosT = Math.cos(theta)
        // 印花是印在带面上的:带面被压窄、翻到背面时,字也要跟着压窄/镜像,而不是浮在上面
        const faceK = Math.max(0.22, Math.abs(cosT) * (1 - twistDepth * knot * (1 - PINCH_FLOOR)))
        const sx = layout.pixel * faceK
        const sy = layout.pixel * faceK * (cosT < 0 ? -1 : 1)
        labelGlyphs[i].setAttribute(
          'transform',
          `translate(${fmt(pose.x)} ${fmt(pose.y)}) rotate(${fmt(pose.angle)}) ` +
          `scale(${sx.toFixed(3)} ${sy.toFixed(3)}) ` +
          `translate(${-GLYPH_W / 2} ${-GLYPH_H / 2})`
        )
      }

      // CSS/SVG 的 rotate() 要用物理角的相反数
      const rotation = -state.angleDeg

      // 夹片是刚体,吊带是曲线:取「夹片口高度」处的吊带方向,夹片才不会歪出破绽
      const PLATE_HEIGHT = 34
      let mouthPoint = lastDrawn
      let walked = 0
      for (let i = polyline.length - 1; i > 0; i--) {
        const a = polyline[i]
        const b = polyline[i - 1]
        const seg = Math.hypot(a.x - b.x, a.y - b.y)
        if (walked + seg >= PLATE_HEIGHT) {
          const k = (PLATE_HEIGHT - walked) / (seg || 1)
          mouthPoint = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
          break
        }
        walked += seg
        mouthPoint = b
      }
      const tailAngle = (Math.atan2(clipPoint.y - mouthPoint.y, clipPoint.x - mouthPoint.x) * 180) / Math.PI
      const flipScale = Math.max(0.12, Math.abs(Math.cos((flipAngle * Math.PI) / 180)))

      clip.setAttribute(
        'transform',
        `translate(${fmt(clipPoint.x)} ${fmt(clipPoint.y)}) rotate(${(tailAngle - 90).toFixed(4)}) scale(${flipScale.toFixed(3)} 1)`
      )
      ring.setAttribute(
        'transform',
        `translate(${fmt(clipPoint.x)} ${fmt(clipPoint.y)}) rotate(${rotation.toFixed(4)}) scale(${flipScale.toFixed(3)} 1)`
      )

      card.style.transform =
        `translate3d(${(state.com.x - cardW / 2).toFixed(3)}px, ${(state.com.y - cardH / 2).toFixed(3)}px, 0) ` +
        `rotate(${rotation.toFixed(3)}deg)`
      tilt.style.transform = `rotateX(${tiltX.toFixed(3)}deg) rotateY(${tiltY.toFixed(3)}deg)`
      flip.style.transform = `rotateY(${flipAngle.toFixed(3)}deg)`

      /* ---------- 珠光/虹彩:由视角三件事驱动 ----------
         swing     摆角 ±22° 归一化 → 决定色带在字上横移
         tilt      3D 仰俯 ±12° 归一化 → 决定色带上下滑
         dispersion 翻面进度(中途最强,两端为 0)→ 决定色散强度与边缘薄膜色 */
      const swing = clamp(state.angleDeg / 22, -1, 1)
      const tiltK = clamp(tiltY / 12, -1, 1)
      const dispersion = Math.pow(Math.sin(clamp(Math.abs(flipAngle) / 180, 0, 1) * Math.PI), 0.7)
      card.style.setProperty('--le-iris-x', `${(50 - swing * 30).toFixed(2)}%`)
      card.style.setProperty('--le-iris-y', `${(46 - tiltK * 24).toFixed(2)}%`)
      // 掠光反向移动:角度变化时高光扫过笔画,像转动珍珠层
      card.style.setProperty('--le-spec-x', `${(50 + swing * 46).toFixed(2)}%`)
      card.style.setProperty('--le-iris-hue', `${(swing * 14 + dispersion * 22).toFixed(2)}deg`)
      card.style.setProperty('--le-sheen-x', `${(swing * 34).toFixed(1)}px`)
      card.style.setProperty('--le-sheen-y', `${(tiltK * 26).toFixed(1)}px`)
      // 翻面途中边缘透出一层冷调薄膜光
      card.style.setProperty('--le-edge', `rgba(186, 226, 255, ${(0.09 + dispersion * 0.38).toFixed(3)})`)
    }

    function frame (time) {
      raf = 0
      if (destroyed || document.hidden) return
      const dt = clamp(lastTime ? (time - lastTime) / 1000 : 1 / 60, 1 / 240, 1 / 30)
      lastTime = time

      if (!reduced) {
        if (dragTarget) {
          const reach = Math.hypot(dragTarget.x - pin.x, dragTarget.y - pin.y)
          ropeLength = clamp(reach - cordLength, baseRopeLength * 0.35, baseRopeLength * (1 + CORD_STRETCH))
          ropeVelocity = 0
        } else {
          // 松手后阻尼弹簧把绳子拉回静止长度 —— 也就是「往下拽会自己弹回去」
          const acc = (baseRopeLength - ropeLength) * ROPE_SPRING - ropeVelocity * ROPE_DAMPING
          ropeVelocity += acc * dt
          ropeLength += ropeVelocity * dt
        }
        sim.setRopeLength(ropeLength)
        sim.step(dt)

        const state = sim.state()
        const targetX = clamp(state.velocity.y * 0.008, -9, 9)
        const targetY = clamp(-state.velocity.x * 0.012, -12, 12)
        const factor = 1 - Math.exp(-dt * 7)
        tiltX += (targetX - tiltX) * factor
        tiltY += (targetY - tiltY) * factor

        // 弹簧稍软一点:翻面约 0.6s,拧结过程才看得清
        const acceleration = (flipTarget - flipAngle) * 45 - flipVelocity * 9.5
        flipVelocity += acceleration * dt
        flipAngle += flipVelocity * dt
        if (Math.abs(flipTarget - flipAngle) < 0.05 && Math.abs(flipVelocity) < 0.05) {
          flipAngle = flipTarget
          flipVelocity = 0
        }
      } else {
        flipAngle = flipTarget
        flipVelocity = 0
        tiltX = 0
        tiltY = 0
      }

      render()

      const angle = sim.state().angleDeg
      const settled = pointer.id === -1 && Math.abs(angle) < 0.15 &&
        Math.abs(angle - lastAngle) < 0.015 && Math.abs(flipTarget - flipAngle) < 0.05 &&
        Math.abs(tiltX) < 0.15 && Math.abs(tiltY) < 0.15
      stableFrames = settled ? stableFrames + 1 : 0
      lastAngle = angle
      if (pointer.id !== -1 || (stableFrames < 30 && time - wakeTime < 9000)) {
        raf = requestAnimationFrame(frame)
      } else {
        lastTime = 0
      }
    }

    function wake () {
      wakeTime = performance.now()
      stableFrames = 0
      if (!raf && !document.hidden && !destroyed) raf = requestAnimationFrame(frame)
    }

    function setFace (nextFace) {
      const isFront = nextFace === 'front'
      flipTarget = isFront ? 0 : 180
      front.setAttribute('aria-hidden', String(!isFront))
      back.setAttribute('aria-hidden', String(isFront))
      if (reduced) {
        flipAngle = flipTarget
        render()
      } else {
        wake()
      }
    }

    /** 入场冲量:先被拉长一点再弹回,并给一个横向摆动 */
    function fireEntrance (scale) {
      const narrow = window.innerWidth <= 760
      const ropeScale = Math.min(1, Math.max(0.62, 457 / Math.max(1, baseRopeLength)))
      const k = scale * (narrow ? 0.7 : 1) * ropeScale
      ropeLength = baseRopeLength * (1 + ENTRANCE.ropeStretch * k)
      ropeVelocity = 0
      sim.setRopeLength(ropeLength)
      sim.swing(ENTRANCE.angle * k, ENTRANCE.omega)
      wake()
    }

    function endPointer (event, canceled) {
      if (pointer.id !== event.pointerId) return
      if (!reduced && dragTarget && pointer.moved >= 6) {
        const reach = Math.hypot(dragTarget.x - pin.x, dragTarget.y - pin.y)
        ropeLength = clamp(reach - cordLength, baseRopeLength * 0.35, baseRopeLength * (1 + CORD_STRETCH))
        ropeVelocity = 0
        sim.setRopeLength(ropeLength)
        sim.step(1 / 60)
        render()
      }
      if (!reduced) sim.release()
      card.classList.remove('is-dragging')
      try {
        if (card.hasPointerCapture(event.pointerId)) card.releasePointerCapture(event.pointerId)
      } catch (err) {
        /* 指针已失效时忽略 */
      }

      // 只要没有明显位移(<8px)就算一次点击,按住多久都行 —— 拖完松手不翻面
      const click = !canceled && pointer.moved < 8
      pointer.id = -1
      dragTarget = null
      if (click) setFace(flipTarget === 0 ? 'back' : 'front')
      else if (!reduced) wake()
    }

    function onPointerDown (event) {
      if (event.button !== 0 || pointer.id !== -1) return
      event.preventDefault()
      pointer.id = event.pointerId
      pointer.x = event.clientX
      pointer.y = event.clientY
      pointer.lastMove = performance.now()
      pointer.moved = 0
      if (!reduced) {
        const local = toLocal(event)
        const center = sim.state().com
        pointer.grabX = local.x - center.x
        pointer.grabY = local.y - center.y
        sim.grab(local.x, local.y)
        dragTarget = center
        card.classList.add('is-dragging')
        wake()
      }
      try {
        card.setPointerCapture(event.pointerId)
      } catch (err) {
        /* 合成事件没有真实指针,忽略捕获失败 */
      }
    }

    function onPointerMove (event) {
      if (pointer.id !== event.pointerId) return
      pointer.moved = Math.max(pointer.moved, Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y))
      if (reduced) return
      const local = toLocal(event)
      const center = clampToReach({ x: local.x - pointer.grabX, y: local.y - pointer.grabY })
      const now = performance.now()
      sim.dragTo(center.x + pointer.grabX, center.y + pointer.grabY, clamp((now - pointer.lastMove) / 1000, 1 / 240, 1 / 20))
      pointer.lastMove = now
      dragTarget = center
      wake()
    }

    function onPointerUp (event) {
      endPointer(event, false)
    }

    function onPointerCancel (event) {
      endPointer(event, true)
    }

    function onKeyDown (event) {
      // 一旦用键盘操作,恢复焦点环
      card.classList.remove('is-quiet')
      if (event.key === 'Escape') {
        event.preventDefault()
        closeEgg()
        return
      }
      if (event.target !== card) return
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        setFace(flipTarget === 0 ? 'back' : 'front')
      }
    }

    function onResize () {
      if (resizeRaf) cancelAnimationFrame(resizeRaf)
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0
        if (pointer.id !== -1) {
          sim.release()
          pointer.id = -1
          dragTarget = null
          card.classList.remove('is-dragging')
        }
        measure()
        wake()
      })
    }

    function onVisibility () {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        lastTime = 0
        return
      }
      lastAngle = 0
      wake()
    }

    function onBackdropClick () {
      closeEgg()
    }

    card.addEventListener('pointerdown', onPointerDown)
    card.addEventListener('pointermove', onPointerMove)
    card.addEventListener('pointerup', onPointerUp)
    card.addEventListener('pointercancel', onPointerCancel)
    card.addEventListener('dragstart', (event) => event.preventDefault())
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVisibility)
    for (const el of rootEl.querySelectorAll('[data-le-close]')) {
      el.addEventListener('click', onBackdropClick)
    }

    return {
      start () {
        measure()
        // 先静音焦点环:触摸/鼠标打开时不该顶着一圈薄荷描边,键盘一操作就恢复
        card.classList.add('is-quiet')
        card.focus({ preventScroll: true })
        if (!reduced) fireEntrance(1)
        else render()
        wake()
      },
      destroy () {
        destroyed = true
        if (raf) cancelAnimationFrame(raf)
        if (resizeRaf) cancelAnimationFrame(resizeRaf)
        raf = 0
        document.removeEventListener('keydown', onKeyDown)
        document.removeEventListener('visibilitychange', onVisibility)
        window.removeEventListener('resize', onResize)
      }
    }
  }

  window.LanyardEgg = {
    open: openEgg,
    close: closeEgg,
    isOpen: () => !!root,
    /** 工牌打开中,或刚关闭的 CLOSE_GRACE 内都算占用 —— 其他彩蛋据此让路 */
    isBlocking: () => !!root || performance.now() - closedAt < CLOSE_GRACE
  }
})()
