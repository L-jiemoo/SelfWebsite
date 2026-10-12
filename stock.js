/* ============================================================
   JieMoo.dev — 模拟股市
   现实 1 秒 = 模拟 1 分钟 → 现实 1 分钟 = 模拟 1 小时
   行情全部本地生成,不联网;账户与走势存在 localStorage
   ============================================================ */
;(function () {
  'use strict'

  /* ---------------- 常量 ---------------- */
  const TICK_MS = 1000 // 现实 1 秒推进 1 个模拟分钟
  const MIN_PER_DAY = 24 * 60
  const MAX_CANDLES = 240 // 每股最多留 240 根小时 K 线(10 个模拟日)
  const CATCHUP_CAP = 2 * MIN_PER_DAY // 重开时最多补跑 2 个模拟日
  const BACKFILL = 5 * MIN_PER_DAY // 首次进入时预生成 5 个模拟日的历史,免得首屏只有一根 K 线
  const START_ABS = 0 // 第 1 日 00:00 起算;起点选整点/零点,K 线与日界线天然对齐
  const INIT_CASH = 100000
  const MAX_TRADES = 50
  const STORE_KEY = 'jiemoo.market.v1'
  const SAVE_EVERY_MS = 15000
  const LOOP_MS = 250

  /* 每周重置:7 个模拟日 = 10080 模拟分钟。10080 同时是 1440(日)与 60(时)的整数倍,
     所以周界恰好落在日界与整点上,K 线与日界线天然对齐,无需额外补偿 */
  const WEEK = 7 * MIN_PER_DAY
  /* 快讯:历史最多留 NEWS_CAP 条(未过期的一条都不丢);间隔 5~15 模拟小时;影响持续 12~60 模拟小时 */
  const NEWS_CAP = 40
  const NEWS_GAP_MIN = 300
  const NEWS_GAP_JIT = 600
  const NEWS_DUR_MIN = 720
  const NEWS_DUR_JIT = 2880
  /* 板块追加漂移的绝对值上限(每分钟)、波动倍率的上下限 —— 防止多条快讯叠出失控行情 */
  const NEWS_FX_CAP = 0.00015
  const NEWS_VOL_LO = 0.5
  const NEWS_VOL_HI = 3

  /* 合约:可选倍数、维持保证金率、每模拟日按名义价值计的融资/资金费。
     逐仓 —— 亏损以保证金为限,所以整账户不会穿仓为负 */
  const LEVERAGES = [1, 2, 3, 5]
  const MM_RATE = 0.005 // 维持保证金率 0.5%
  const CONTRACT_RATE_DAY = 0.0006 // 每模拟日的资金费

  /* 流水方向的显示文案与配色(现货沿用 buy/sell;合约用 openL/openS/closeL/closeS/liq) */
  const TRADE_KIND = {
    buy: { label: '买入', cls: 'mk-up' },
    sell: { label: '卖出', cls: 'mk-down' },
    openL: { label: '开多', cls: 'mk-up' },
    openS: { label: '开空', cls: 'mk-down' },
    closeL: { label: '平多', cls: 'mk-down' },
    closeS: { label: '平空', cls: 'mk-up' },
    liq: { label: '强平', cls: 'mk-warn' },
  }

  /* 图表几何:自动铺满时每根占 7px;放大到极限时每根约 34px */
  const CHART_SLOT = 7
  const CHART_MAX_SLOT = 34
  const CHART_PAD_L = 4
  const CHART_PAD_R = 56
  const CHART_PAD_T = 14
  const CHART_PAD_B = 20

  /* 8 只虚构标的:代码英文、名称中文,配宇宙/科技板块。
     vol = 每个模拟分钟的对数波动,drift = 每分钟漂移,base = 每分钟成交量基数 */
  const STOCKS = [
    { code: 'ORBT', name: '天枢航天', sector: '航天', open: 233.8, vol: 0.0022, drift: 0.000004, base: 9000 },
    { code: 'NVRA', name: '星海芯科', sector: '半导体', open: 168.4, vol: 0.0032, drift: 0.000006, base: 16000 },
    { code: 'LSUR', name: '灵枢云', sector: '云计算', open: 142.6, vol: 0.0035, drift: 0.000007, base: 14000 },
    { code: 'AURA', name: '曦光能源', sector: '新能源', open: 92.15, vol: 0.0026, drift: 0.000003, base: 12000 },
    { code: 'HYDR', name: '沧澜生物', sector: '医药', open: 47.6, vol: 0.0028, drift: 0.000002, base: 11000 },
    { code: 'QTEX', name: '钧泰精密', sector: '精密制造', open: 66.9, vol: 0.0020, drift: 0.000002, base: 8000 },
    { code: 'VLTA', name: '曜石银行', sector: '金融', open: 38.25, vol: 0.0013, drift: 0.000001, base: 20000 },
    { code: 'PNXZ', name: '磐石重工', sector: '重工', open: 24.7, vol: 0.0015, drift: 0.000001, base: 15000 },
  ]

  const ALL_SECTORS = STOCKS.map((s) => s.sector)

  /* 虚构快讯池 —— 全部为仿真文案,不指向任何真实机构/公司/人物。
     tags: ['*'] = 全市场,否则是受影响的板块名;dir: +1 利好 / -1 利空;
     amp: 给板块追加的每分钟漂移(正负由 dir 决定);volMul: 波动放大倍数 */
  const NEWS_POOL = [
    { head: '央行暗示维持宽松基调,流动性预期改善', tags: ['*'], dir: 1, amp: 0.000016, volMul: 1.3 },
    { head: '加息预期意外升温,利率敏感板块承压', tags: ['*'], dir: -1, amp: 0.000018, volMul: 1.5 },
    { head: '最新就业数据超预期,市场风险偏好回升', tags: ['*'], dir: 1, amp: 0.000013, volMul: 1.25 },
    { head: '通胀读数高企,降息节奏或被打乱', tags: ['*'], dir: -1, amp: 0.000016, volMul: 1.4 },
    { head: '增长数据不及预期,周期性板块走弱', tags: ['重工', '金融'], dir: -1, amp: 0.000035, volMul: 1.6 },
    { head: 'AI 算力需求超预期,芯片订单排到明年', tags: ['半导体', '云计算'], dir: 1, amp: 0.00006, volMul: 2.0 },
    { head: '先进制程良率突破,晶圆扩产提速', tags: ['半导体', '精密制造'], dir: 1, amp: 0.00005, volMul: 1.8 },
    { head: '海外出口管制传闻发酵,供应链担忧升温', tags: ['半导体'], dir: -1, amp: 0.00006, volMul: 2.2 },
    { head: '大模型商用落地提速,云厂商上调资本开支', tags: ['云计算'], dir: 1, amp: 0.00006, volMul: 1.9 },
    { head: '数据中心电力瓶颈显现,算力扩张受掣肘', tags: ['云计算', '新能源'], dir: -1, amp: 0.000035, volMul: 1.7 },
    { head: '运载任务密集排期,商业航天订单饱满', tags: ['航天'], dir: 1, amp: 0.00006, volMul: 2.0 },
    { head: '一次发射任务推迟,相关订单交付顺延', tags: ['航天'], dir: -1, amp: 0.000055, volMul: 1.9 },
    { head: '地缘升温推高原油,能源成本抬升', tags: ['新能源'], dir: 1, amp: 0.000045, volMul: 1.7 },
    { head: '原油价格快速回落,传统能源链利润承压', tags: ['重工'], dir: -1, amp: 0.000035, volMul: 1.5 },
    { head: '电网投资加码,储能招标放量', tags: ['新能源', '精密制造'], dir: 1, amp: 0.00005, volMul: 1.7 },
    { head: '光伏组件价格战加剧,产业链毛利下探', tags: ['新能源'], dir: -1, amp: 0.00005, volMul: 1.8 },
    { head: '创新药获批上市,放量预期升温', tags: ['医药'], dir: 1, amp: 0.00006, volMul: 1.9 },
    { head: '一款在研药物临床数据不及预期', tags: ['医药'], dir: -1, amp: 0.000065, volMul: 2.1 },
    { head: '集采扩围预期再起,仿制药承压', tags: ['医药'], dir: -1, amp: 0.000045, volMul: 1.6 },
    { head: '医保谈判结果好于预期,创新药放量可期', tags: ['医药'], dir: 1, amp: 0.000045, volMul: 1.6 },
    { head: '高端装备国产替代提速,订单能见度提升', tags: ['精密制造', '重工'], dir: 1, amp: 0.000045, volMul: 1.6 },
    { head: '原材料价格上行,制造业成本压力加大', tags: ['精密制造', '重工'], dir: -1, amp: 0.000045, volMul: 1.6 },
    { head: '政策表态呵护市场,风险偏好回升', tags: ['金融'], dir: 1, amp: 0.000035, volMul: 1.4 },
    { head: '资产质量担忧升温,信贷投放趋谨慎', tags: ['金融'], dir: -1, amp: 0.000035, volMul: 1.5 },
    { head: '基建项目核准提速,重工订单预期改善', tags: ['重工'], dir: 1, amp: 0.000045, volMul: 1.6 },
    { head: '地方项目开工放缓,工程机械需求转弱', tags: ['重工'], dir: -1, amp: 0.000035, volMul: 1.5 },
    { head: '资金面偏紧,高估值成长板块波动放大', tags: ['半导体', '云计算'], dir: -1, amp: 0.00003, volMul: 2.3 },
    { head: '海外资金回流,成长板块获增量配置', tags: ['半导体', '云计算', '航天'], dir: 1, amp: 0.00004, volMul: 1.7 },
    { head: '市场整体缩量观望,热点快速轮动', tags: ['*'], dir: 1, amp: 0.000006, volMul: 1.9 },
    { head: '突发风险事件扰动,避险情绪短暂升温', tags: ['*'], dir: -1, amp: 0.00002, volMul: 2.5 },
  ]

  /* 本周主题:每周开局抽一条,作为贯穿全周(untilAbs = abs + WEEK)的长效快讯 */
  const THEMES = [
    { label: '流动性宽松', tags: ['*'], dir: 1, amp: 0.000012, volMul: 1.15 },
    { label: '风险偏好回落', tags: ['*'], dir: -1, amp: 0.000012, volMul: 1.25 },
    { label: '科技热潮', tags: ['半导体', '云计算', '航天'], dir: 1, amp: 0.000018, volMul: 1.4 },
    { label: '周期回暖', tags: ['重工', '精密制造', '金融'], dir: 1, amp: 0.000016, volMul: 1.3 },
    { label: '避险主导', tags: ['医药', '金融'], dir: 1, amp: 0.000016, volMul: 1.35 },
    { label: '成长降温', tags: ['半导体', '云计算', '航天', '新能源'], dir: -1, amp: 0.000016, volMul: 1.35 },
  ]

  /* ---------------- 小工具 ---------------- */
  const pad2 = (n) => (n < 10 ? '0' + n : '' + n)

  function fmtNum(n, d) {
    const neg = n < 0
    const s = Math.abs(n).toFixed(d)
    const parts = s.split('.')
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return (neg ? '-' : '') + parts.join('.')
  }
  const money = (n) => '¥' + fmtNum(n, 2)
  const price2 = (n) => fmtNum(n, 2)
  const round2 = (n) => Math.round(n * 100) / 100
  const round4 = (n) => Math.round(n * 10000) / 10000

  /* 可复现随机数:mulberry32,状态可导出以便存档后续跑同一序列 */
  function makeRng(seed) {
    let a = seed >>> 0
    return {
      next() {
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      },
      state() {
        return a >>> 0
      },
    }
  }

  /* Box–Muller:由两个均匀分布得到标准正态 */
  function makeGauss(rng) {
    let spare = null
    return function () {
      if (spare !== null) {
        const v = spare
        spare = null
        return v
      }
      let u = 0
      let v = 0
      let s = 0
      do {
        u = rng.next() * 2 - 1
        v = rng.next() * 2 - 1
        s = u * u + v * v
      } while (s === 0 || s >= 1)
      const m = Math.sqrt((-2 * Math.log(s)) / s)
      spare = v * m
      return u * m
    }
  }

  /* ---------------- 状态 ---------------- */
  let state = null
  let rng = null
  let gauss = null
  let newsRng = null // 独立随机源:抽快讯/时长/间隔/主题/跳空,不污染价格序列
  let els = {}
  let lastFrame = 0
  let owed = 0
  let blotterDirty = true
  let newsDirty = true
  let rolledThisRun = false // 本次补算是否跨过周界(用于提示)
  let liqThisRun = 0 // 本次(打开页面以来)发生的强平次数,用于汇总提示
  let hoverT = null
  let noticeTimer = 0
  let drag = null
  let touch = null
  let tickerIdx = 0
  let tickerTimer = 0
  /* 板块效果与下一次重算时刻 —— 都是派生量,不存档 */
  let sectorFx = {}
  let fxNext = Infinity
  const ZERO_FX = { drift: 0, volMul: 1 }

  /* 图表可视窗口。n = 显示多少根(null 表示按容器宽度自动铺满);
     anchorT = 窗口最左那根 K 线的模拟分钟(null 表示跟随最新)。
     用 t 而不是下标做锚点,这样 K 线被裁掉时(下标整体左移)视图不会跳。 */
  const view = { n: null, anchorT: null }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v
  }

  function autoN(plotW) {
    return Math.max(6, Math.floor(plotW / CHART_SLOT))
  }

  function minN(plotW) {
    return Math.max(6, Math.min(autoN(plotW), Math.floor(plotW / CHART_MAX_SLOT)))
  }

  /* 二分找最接近 t 的下标(candles 的 t 严格递增) */
  function indexOfT(data, t) {
    let lo = 0
    let hi = data.length - 1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (data[mid].t === t) return mid
      if (data[mid].t < t) lo = mid + 1
      else hi = mid - 1
    }
    return clamp(lo, 0, data.length - 1)
  }

  /* 一次算清图表的横向几何:可视区间、每根宽度、x 坐标 */
  function chartX() {
    const cv = els.chart
    const W = cv ? cv.clientWidth : 0
    const plotW = Math.max(10, W - CHART_PAD_L - CHART_PAD_R)
    const data = cur().candles
    const total = data.length
    if (!total) {
      return { W, plotW, total: 0, n: 0, start: 0, slot: CHART_SLOT, view: [] }
    }
    const aN = autoN(plotW)
    const mN = minN(plotW)
    let n = view.n === null ? aN : Math.round(view.n)
    n = clamp(n, Math.min(mN, total), total)

    let start
    if (view.anchorT === null || data[0].t > view.anchorT) {
      start = Math.max(0, total - n)
    } else {
      start = clamp(indexOfT(data, view.anchorT), 0, Math.max(0, total - n))
    }
    return { W, plotW, total: total, n: n, start: start, slot: plotW / n, view: data.slice(start, start + n) }
  }

  /* 把可视根数调到 targetN。跟随最新时钉住右边缘(缩放不该把人甩回历史);
     已经回看历史时,则以 anchorFrac(0~1)处为锚点缩放 */
  function zoomTo(targetN, anchorFrac) {
    const cv = els.chart
    if (!cv) return
    const g = chartX()
    if (g.total < 2) return
    const data = cur().candles
    const following = view.anchorT === null
    const f = clamp(anchorFrac === null || anchorFrac === undefined ? 0.5 : anchorFrac, 0, 1)
    const anchorAbs = g.start + f * g.n
    const n = clamp(Math.round(targetN), Math.min(minN(g.plotW), g.total), g.total)
    if (n === g.n && view.n !== null) return
    const start = following
      ? Math.max(0, g.total - n)
      : clamp(Math.round(anchorAbs - f * n), 0, Math.max(0, g.total - n))
    view.n = n
    view.anchorT = start + n >= g.total ? null : data[start].t
    hoverT = null
  }

  function resetView() {
    view.n = null
    view.anchorT = null
    hoverT = null
  }

  const COLORS = { up: '#22c98a', down: '#ff5b6e', muted: '#8b93ac', grid: 'rgba(130,150,210,0.12)' }

  function readColors() {
    try {
      const cs = getComputedStyle(document.documentElement)
      const up = cs.getPropertyValue('--up').trim()
      const down = cs.getPropertyValue('--down').trim()
      const muted = cs.getPropertyValue('--muted').trim()
      if (up) COLORS.up = up
      if (down) COLORS.down = down
      if (muted) COLORS.muted = muted
    } catch (e) {
      /* 取不到就用默认值 */
    }
  }

  /* ---------------- 快讯与板块效果 ---------------- */
  function fxOf(sector) {
    return sectorFx[sector] || ZERO_FX
  }

  /* 由「尚未过期」的快讯重算各板块的追加漂移与波动倍率。
     顺带剪枝:已过期的只留最近 NEWS_CAP 条,未过期的一条都不许丢 ——
     否则贯穿整周的主题快讯会被历史快讯挤掉,效果静默失效。
     只在快讯触发/到期、周重置时调用,不是每分钟调用。 */
  function rebuildFx(abs) {
    state.news = state.news.filter((n, i) => n.untilAbs > abs || i < NEWS_CAP)

    const map = {}
    let next = Infinity
    for (let i = 0; i < state.news.length; i++) {
      const n = state.news[i]
      if (n.untilAbs <= abs) continue
      if (n.untilAbs < next) next = n.untilAbs
      const sign = n.dir >= 0 ? 1 : -1
      const targets = n.tags.indexOf('*') >= 0 ? ALL_SECTORS : n.tags
      for (let j = 0; j < targets.length; j++) {
        const sec = targets[j]
        const cur = map[sec] || (map[sec] = { drift: 0, volMul: 0 })
        cur.drift += n.amp * sign
        cur.volMul += (n.volMul || 1) - 1
      }
    }
    for (const k in map) {
      map[k].drift = clamp(map[k].drift, -NEWS_FX_CAP, NEWS_FX_CAP)
      map[k].volMul = clamp(1 + map[k].volMul, NEWS_VOL_LO, NEWS_VOL_HI)
    }
    sectorFx = map
    fxNext = state.nextNewsAbs < next ? state.nextNewsAbs : next
  }

  /* 抛一条快讯;间隔最小 > 1 分钟,保证单调前进、不会死循环 */
  function fireNews(abs) {
    const pick = NEWS_POOL[Math.floor(newsRng.next() * NEWS_POOL.length)]
    const dur = NEWS_DUR_MIN + Math.floor(newsRng.next() * NEWS_DUR_JIT)
    state.news.unshift({
      abs: abs,
      untilAbs: abs + dur,
      head: pick.head,
      tags: pick.tags,
      dir: pick.dir,
      amp: pick.amp,
      volMul: pick.volMul,
    })
    state.nextNewsAbs += NEWS_GAP_MIN + Math.floor(newsRng.next() * NEWS_GAP_JIT)
    state.newsRngState = newsRng.state()
    newsDirty = true
  }

  /* ---------------- 每周重置 ---------------- */
  /* 周末结算:持仓按最后价自动平仓 → 现金与已实现盈亏跨周连续,不会出现「持仓一夜跳水」;
     随后行情以 ±3% 周末跳空重开、清 K 线,并抛一条贯穿全周的主题快讯 */
  function doWeekRollover(abs) {
    for (let i = 0; i < state.stocks.length; i++) {
      const s = state.stocks[i]
      const pos = positionOf(s.code)
      if (!pos) continue
      const proceeds = round2(pos.shares * s.price)
      const pnl = round2((s.price - pos.avgCost) * pos.shares)
      state.cash = round2(state.cash + proceeds)
      state.realized = round2(state.realized + pnl)
      pushTrade('sell', s, s.price, pos.shares, proceeds, true)
      delete state.positions[s.code]
    }

    // 合约同样按最后价结算(与现货的「赛季结算」保持一致) —— 逐仓,只返还 max(0, 保证金 + 浮盈)
    const codes = Object.keys(state.contracts)
    for (let i = 0; i < codes.length; i++) settleContract(codes[i], 'week')

    for (let i = 0; i < state.stocks.length; i++) {
      const s = state.stocks[i]
      const gap = (newsRng.next() * 2 - 1) * 0.03
      const open = round2(clamp(s.price * (1 + gap), 0.5, 9999))
      // open0 必须一起更新,否则昨收/涨跌幅会退回 IPO 价
      s.open0 = open
      s.price = open
      s.hourFactor = 1 // 否则会沿用上周最后一小时的量能倍率
      s.candles = [newCandle(abs, open)]
    }

    state.news = []
    const theme = THEMES[Math.floor(newsRng.next() * THEMES.length)]
    state.news.push({
      abs: abs,
      untilAbs: abs + WEEK,
      head: theme.label,
      tags: theme.tags,
      dir: theme.dir,
      amp: theme.amp,
      volMul: theme.volMul,
      theme: true,
    })
    state.nextNewsAbs = abs + NEWS_GAP_MIN + Math.floor(newsRng.next() * NEWS_GAP_JIT)
    state.newsRngState = newsRng.state()

    resetView()
    hoverT = null
    blotterDirty = true
    newsDirty = true
    rolledThisRun = true
    rebuildFx(abs)
  }

  /* ---------------- 建仓 ---------------- */
  function freshStocks() {
    return STOCKS.map((def) => ({
      code: def.code,
      name: def.name,
      sector: def.sector,
      open0: def.open,
      vol: def.vol,
      drift: def.drift,
      base: def.base,
      price: def.open,
      candles: [newCandle(START_ABS, def.open)],
    }))
  }

  function newCandle(t, price) {
    return { t: t, o: price, h: price, l: price, c: price, v: 0 }
  }

  function freshState(seed) {
    const st = {
      seed: seed >>> 0,
      rngState: seed >>> 0,
      simMinutes: 0,
      speed: 1,
      side: 'buy',
      selected: STOCKS[0].code,
      cash: INIT_CASH,
      realized: 0,
      positions: {},
      contracts: {},
      mode: 'spot',
      cside: 'long',
      lev: 1,
      trades: [],
      news: [],
      nextNewsAbs: 720,
      newsRngState: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
      stocks: freshStocks(),
    }
    return st
  }

  /* ---------------- 行情推进 ---------------- */
  /* 推进 n 个模拟分钟(1 tick = 1 分钟) */
  function tick(n) {
    for (let k = 0; k < n; k++) {
      state.simMinutes++
      const abs = START_ABS + state.simMinutes
      const hourStart = Math.floor(abs / 60) * 60

      // 周界:必须先结算平仓、再重开,才用得上上一分钟的收盘价;
      // abs % WEEK 每分钟只可能为真一次,单帧上限 600 < WEEK,天然不会重复触发
      if (abs % WEEK === 0) doWeekRollover(abs)
      // 快讯到点就抛;触发/过期时才重算板块效果(不是每分钟重算)
      if (abs >= state.nextNewsAbs) {
        fireNews(abs)
        rebuildFx(abs)
      } else if (abs >= fxNext) {
        rebuildFx(abs)
      }

      for (let i = 0; i < state.stocks.length; i++) {
        const s = state.stocks[i]
        const f = fxOf(s.sector)
        const before = s.price
        let p = s.price * (1 + s.drift + f.drift + s.vol * f.volMul * gauss())
        if (p < 0.5) p = 0.5
        if (p > 9999) p = 9999
        p = round2(p)
        s.price = p

        let c = s.candles[s.candles.length - 1]
        if (!c || c.t !== hourStart) {
          // 新的一根:开盘价取上一根的收盘价(即变动前的价格)
          c = newCandle(hourStart, before)
          if (p > c.h) c.h = p
          if (p < c.l) c.l = p
          c.c = p
          s.candles.push(c)
          if (s.candles.length > MAX_CANDLES) s.candles.shift()
          // 每小时给一个成交量倍率(偏态 + 偶发放量)。
          // 若只在每分钟上随机,60 次求和会被中心极限定理抹平成一条直线
          let hf = 0.35 + Math.pow(rng.next(), 2) * 2.6
          if (rng.next() < 0.045) hf *= 3
          s.hourFactor = hf
        } else {
          if (p > c.h) c.h = p
          if (p < c.l) c.l = p
          c.c = p
        }
        c.v += Math.round(s.base * (s.hourFactor || 1) * (0.45 + rng.next() * 1.1))
      }

      // 合约:每模拟日按名义价值收资金费;之后逐分钟盯市,跌破维持保证金率就强平
      if (abs % MIN_PER_DAY === 0) chargeInterest()
      if (hasContracts()) checkLiquidation()
    }
    state.rngState = rng.state()
  }

  /* ---------------- 派生数据 ---------------- */
  function cur() {
    for (let i = 0; i < state.stocks.length; i++) {
      if (state.stocks[i].code === state.selected) return state.stocks[i]
    }
    return state.stocks[0]
  }

  function dayOf(abs) {
    return Math.floor(abs / 1440) + 1
  }

  function fmtAbs(abs) {
    return '第 ' + dayOf(abs) + ' 日 ' + pad2(Math.floor((abs % 1440) / 60)) + ':' + pad2(abs % 60)
  }

  function clockText() {
    return fmtAbs(START_ABS + state.simMinutes)
  }

  /* 昨收 = 今日之前最后一根 K 线的收盘价;首日没有则用开盘价 */
  function prevClose(s) {
    const abs = START_ABS + state.simMinutes
    const dayStart = Math.floor(abs / 1440) * 1440
    for (let i = s.candles.length - 1; i >= 0; i--) {
      if (s.candles[i].t < dayStart) return s.candles[i].c
    }
    return s.open0
  }

  function dayStats(s) {
    const abs = START_ABS + state.simMinutes
    const dayStart = Math.floor(abs / 1440) * 1440
    let o = null
    let h = -Infinity
    let l = Infinity
    let v = 0
    for (let i = 0; i < s.candles.length; i++) {
      const c = s.candles[i]
      if (c.t < dayStart) continue
      if (o === null) o = c.o
      if (c.h > h) h = c.h
      if (c.l < l) l = c.l
      v += c.v
    }
    if (o === null) {
      o = h = l = s.price
    }
    return { o: o, h: h, l: l, v: v }
  }

  function positionOf(code) {
    const p = state.positions[code]
    return p && p.shares > 0 ? p : null
  }

  function marketValue() {
    let mv = 0
    for (let i = 0; i < state.stocks.length; i++) {
      const s = state.stocks[i]
      const p = positionOf(s.code)
      if (p) mv += p.shares * s.price
    }
    return mv
  }

  function totalAssets() {
    return state.cash + marketValue() + contractEquity()
  }

  function maxBuyShares(s) {
    return Math.floor(state.cash / s.price)
  }

  /* ---------------- 合约(逐仓、单向) ---------------- */
  function stockOf(code) {
    for (let i = 0; i < state.stocks.length; i++) {
      if (state.stocks[i].code === code) return state.stocks[i]
    }
    return null
  }

  /* 浮动盈亏:多单 = (现价-开仓)*数量,空单取反 */
  function contractPnl(pos, price) {
    return (price - pos.entry) * pos.size * pos.dir
  }

  /* 逐仓保证金率:(保证金 + 浮动盈亏) / 名义价值 */
  function contractMr(pos, price) {
    const notional = pos.entry * pos.size
    return notional > 0 ? (pos.margin + contractPnl(pos, price)) / notional : 0
  }

  /* 强平价:令「保证金 + 浮盈 = MM_RATE * 名义价值」解出。
     开仓时(pos.margin = notional / lev)退化成 多: entry*(1 - 1/lev + MM)、空: entry*(1 + 1/lev - MM) */
  function liqPriceOf(pos) {
    if (pos.size <= 0) return 0
    const notional = pos.entry * pos.size
    const guard = (pos.margin - MM_RATE * notional) / pos.size
    return pos.dir > 0 ? pos.entry - guard : pos.entry + guard
  }

  /* 合约总权益:Σ(保证金 + 浮动盈亏)。逐仓下每项 ≥ 0,所以整账户不会穿仓为负 */
  function contractEquity() {
    let e = 0
    for (const code in state.contracts) {
      const pos = state.contracts[code]
      const s = stockOf(code)
      if (pos && s) e += pos.margin + contractPnl(pos, s.price)
    }
    return e
  }

  /* 已冻结的保证金合计 */
  function contractMarginTotal() {
    let m = 0
    for (const code in state.contracts) {
      const pos = state.contracts[code]
      if (pos) m += pos.margin
    }
    return m
  }

  function hasContracts() {
    for (const code in state.contracts) {
      const p = state.contracts[code]
      if (p && p.size > 0) return true
    }
    return false
  }

  /* 当前可用现金在 lev 倍下能开的最大股数 */
  function maxOpenSize(s) {
    return Math.floor((state.cash * state.lev) / s.price)
  }

  /* 按现价平掉一个合约仓,结算现金与已实现盈亏,返回本次盈亏。
     只改状态 + 记流水,不碰 DOM/存档 —— 所以 tick 内(含离线补算)可以安全调用。
     reason: 'manual' 手平 / 'liq' 强平 / 'week' 周末结算 */
  function settleContract(code, reason) {
    const pos = state.contracts[code]
    if (!pos || pos.size <= 0) return 0
    const s = stockOf(code)
    const price = s ? s.price : pos.entry
    const pnl = round2(contractPnl(pos, price))
    const refund = round2(Math.max(0, pos.margin + pnl)) // 逐仓:亏损以保证金为限,不会穿仓
    state.cash = round2(state.cash + refund)
    state.realized = round2(state.realized + pnl)
    const side = reason === 'liq' ? 'liq' : pos.dir > 0 ? 'closeL' : 'closeS'
    pushTrade(side, s, price, pos.size, refund, reason === 'week')
    delete state.contracts[code]
    return pnl
  }

  /* 每模拟日按名义价值收资金费,直接从该仓保证金里扣(保证金被侵蚀 → 强平价向开仓价靠拢) */
  function chargeInterest() {
    for (const code in state.contracts) {
      const pos = state.contracts[code]
      if (!pos || pos.size <= 0) continue
      pos.margin = round2(pos.margin - pos.entry * pos.size * CONTRACT_RATE_DAY)
    }
  }

  /* 逐分钟盯市:保证金率跌破维持线就按现价强平 */
  function checkLiquidation() {
    const codes = Object.keys(state.contracts)
    for (let i = 0; i < codes.length; i++) {
      const code = codes[i]
      const pos = state.contracts[code]
      if (!pos || pos.size <= 0) continue
      const s = stockOf(code)
      if (!s) continue
      const notional = pos.entry * pos.size
      if (pos.margin <= 0 || pos.margin + contractPnl(pos, s.price) <= MM_RATE * notional) {
        settleContract(code, 'liq')
        liqThisRun++
        blotterDirty = true
      }
    }
  }

  /* ---------------- 存档 ---------------- */
  function save() {
    try {
      const payload = {
        v: 3,
        seed: state.seed,
        rngState: state.rngState,
        simMinutes: state.simMinutes,
        speed: state.speed,
        side: state.side,
        selected: state.selected,
        cash: state.cash,
        realized: state.realized,
        positions: state.positions,
        // 合约:逐仓保证金会随利息被扣减,必须整仓持久化
        contracts: state.contracts,
        mode: state.mode,
        cside: state.cside,
        lev: state.lev,
        trades: state.trades,
        news: state.news,
        nextNewsAbs: state.nextNewsAbs,
        newsRngState: state.newsRngState,
        // open0/vol/drift 会被周重置改写,必须持久化;否则刷新后昨收会退回 IPO 价
        stocks: state.stocks.map((s) => ({
          code: s.code,
          price: s.price,
          open0: s.open0,
          vol: s.vol,
          drift: s.drift,
          candles: s.candles,
        })),
        lastRealMs: Date.now(),
      }
      localStorage.setItem(STORE_KEY, JSON.stringify(payload))
    } catch (e) {
      /* 隐私模式/超限时静默失败,页面照常运行 */
    }
  }

  /* 合约存档校验:方向/数量/开仓价/保证金必须是正数,倍数须在可选集合内;非法条目直接丢弃 */
  function sanitizeContracts(raw) {
    const out = {}
    if (!raw || typeof raw !== 'object') return out
    for (const code in raw) {
      const c = raw[code]
      if (!c || typeof c !== 'object') continue
      if (!STOCKS.some((def) => def.code === code)) continue // 不认识标的代码的条目丢掉,免得永远平不掉
      const dir = c.dir === -1 ? -1 : c.dir === 1 ? 1 : 0
      const size = Math.floor(Number(c.size))
      const entry = Number(c.entry)
      const margin = Number(c.margin)
      if (dir !== 0 && size > 0 && isFinite(entry) && entry > 0 && isFinite(margin) && margin > 0) {
        out[code] = {
          dir: dir,
          size: size,
          entry: entry,
          lev: LEVERAGES.indexOf(c.lev) >= 0 ? c.lev : 1,
          margin: margin,
        }
      }
    }
    return out
  }

  function hydrate(saved) {
    const st = freshState(0)
    st.seed = saved.seed >>> 0
    st.rngState = saved.rngState >>> 0
    st.simMinutes = Math.max(0, Math.floor(saved.simMinutes) || 0)
    st.speed = [0, 1, 2, 5].indexOf(saved.speed) >= 0 ? saved.speed : 1
    st.side = saved.side === 'sell' ? 'sell' : 'buy'
    st.cash = typeof saved.cash === 'number' ? saved.cash : INIT_CASH
    st.realized = typeof saved.realized === 'number' ? saved.realized : 0
    st.positions = saved.positions && typeof saved.positions === 'object' ? saved.positions : {}
    st.contracts = sanitizeContracts(saved.contracts)
    st.mode = saved.mode === 'contract' ? 'contract' : 'spot'
    st.cside = saved.cside === 'short' ? 'short' : 'long'
    st.lev = LEVERAGES.indexOf(saved.lev) >= 0 ? saved.lev : 1
    st.trades = Array.isArray(saved.trades) ? saved.trades.slice(0, MAX_TRADES) : []
    st.news = Array.isArray(saved.news) ? saved.news.slice(0, NEWS_CAP + 24) : []
    st.newsRngState =
      (typeof saved.newsRngState === 'number' ? saved.newsRngState : ((st.seed ^ 0x9e3779b9) >>> 0)) >>> 0
    // 下一次快讯必须在当前模拟时间之后,免得读档瞬间连抛一串
    st.nextNewsAbs =
      typeof saved.nextNewsAbs === 'number' && saved.nextNewsAbs > st.simMinutes
        ? saved.nextNewsAbs
        : st.simMinutes + 180

    const byCode = {}
    if (Array.isArray(saved.stocks)) {
      for (let i = 0; i < saved.stocks.length; i++) byCode[saved.stocks[i].code] = saved.stocks[i]
    }
    st.stocks = STOCKS.map((def) => {
      const sv = byCode[def.code]
      const candles = sv && Array.isArray(sv.candles) && sv.candles.length ? sv.candles : [newCandle(START_ABS, def.open)]
      return {
        code: def.code,
        name: def.name,
        sector: def.sector,
        open0: sv && typeof sv.open0 === 'number' ? sv.open0 : def.open,
        vol: sv && typeof sv.vol === 'number' ? sv.vol : def.vol,
        drift: sv && typeof sv.drift === 'number' ? sv.drift : def.drift,
        base: def.base,
        price: sv && typeof sv.price === 'number' ? sv.price : def.open,
        candles: candles.slice(-MAX_CANDLES),
      }
    })

    // 选中的股票若不存在则回到第一只
    const codes = st.stocks.map((s) => s.code)
    st.selected = codes.indexOf(saved.selected) >= 0 ? saved.selected : codes[0]
    return st
  }

  function load() {
    rolledThisRun = false
    liqThisRun = 0
    let saved = null
    try {
      const raw = localStorage.getItem(STORE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        // v1/v2 老存档继续可用(缺的新字段由 hydrate 补默认值),只对未来的周界结算,不回溯清仓
        if (parsed && (parsed.v === 1 || parsed.v === 2 || parsed.v === 3)) saved = parsed
      }
    } catch (e) {
      saved = null
    }

    if (!saved) {
      bootFresh()
      return 0
    }

    state = hydrate(saved)
    rng = makeRng(state.rngState)
    gauss = makeGauss(rng)
    newsRng = makeRng(state.newsRngState)
    rebuildFx(START_ABS + state.simMinutes)

    const elapsed = Math.max(0, Math.floor((Date.now() - (saved.lastRealMs || Date.now())) / 1000))
    const run = Math.min(elapsed, CATCHUP_CAP)
    if (run > 0) tick(run)
    return run
  }

  /* 全新开局:全新种子,并预生成 BACKFILL 分钟的历史,让首屏就有走势可看 */
  function bootFresh() {
    state = freshState(Date.now())
    rng = makeRng(state.seed)
    gauss = makeGauss(rng)
    newsRng = makeRng(state.newsRngState)
    state.nextNewsAbs = 120 + Math.floor(newsRng.next() * 600)
    state.newsRngState = newsRng.state()
    rebuildFx(START_ABS)
    tick(BACKFILL)
  }

  function reset() {
    try {
      localStorage.removeItem(STORE_KEY)
    } catch (e) {
      /* 忽略 */
    }
    bootFresh()
    owed = 0
    resetView()
    blotterDirty = true
    newsDirty = true
    liqThisRun = 0
    tickerIdx = 0
    buildList()
    applySpeed()
    applyMode()
    render()
    msg('账户已重置:资金回到 ' + money(INIT_CASH) + ',行情以新种子重新开始。', 'ok')
  }

  /* ---------------- DOM ---------------- */
  function buildDom() {
    els.clock = document.getElementById('mk-clock')
    els.total = document.getElementById('mk-total-assets')
    els.notice = document.getElementById('mk-notice')
    els.week = document.getElementById('mk-week')
    els.tickerTrack = document.getElementById('mk-ticker-track')
    els.list = document.getElementById('mk-list')
    els.qName = document.getElementById('mk-q-name')
    els.qCode = document.getElementById('mk-q-code')
    els.price = document.getElementById('mk-price')
    els.change = document.getElementById('mk-change')
    els.stats = document.getElementById('mk-stats')
    els.chart = document.getElementById('mk-chart')
    els.chartInfo = document.getElementById('mk-chart-info')
    els.legend = document.getElementById('mk-legend')
    els.newsList = document.getElementById('mk-news-list')
    els.newsTheme = document.getElementById('mk-news-theme')
    els.newsEmpty = document.getElementById('mk-news-empty')
    els.newsWrap = els.newsList ? els.newsList.closest('.mk-news-wrap') : null
    els.qty = document.getElementById('mk-qty')
    els.est = document.getElementById('mk-est')
    els.submit = document.getElementById('mk-submit')
    els.msg = document.getElementById('mk-msg')
    els.holdBody = document.getElementById('mk-hold-body')
    els.holdEmpty = document.getElementById('mk-hold-empty')
    els.holdWrap = els.holdBody.closest('.mk-table-wrap')
    els.clBody = document.getElementById('mk-cl-body')
    els.clEmpty = document.getElementById('mk-cl-empty')
    els.clWrap = els.clBody.closest('.mk-table-wrap')
    els.acct = document.getElementById('mk-acct')
    els.blotterBody = document.getElementById('mk-blotter-body')
    els.blotterEmpty = document.getElementById('mk-blotter-empty')
    els.blotterWrap = els.blotterBody.closest('.mk-table-wrap')
    els.speedBtns = Array.prototype.slice.call(document.querySelectorAll('.mk-spd'))
    els.tabs = Array.prototype.slice.call(document.querySelectorAll('.mk-tab'))
    els.cTabs = Array.prototype.slice.call(document.querySelectorAll('.mk-ctab'))
    els.levBtns = Array.prototype.slice.call(document.querySelectorAll('.mk-lev-btn'))
    els.modeBtns = Array.prototype.slice.call(document.querySelectorAll('.mk-mode-btn'))
    els.modePanels = Array.prototype.slice.call(document.querySelectorAll('[data-mode-panel]'))
    els.quick = Array.prototype.slice.call(document.querySelectorAll('.mk-mini'))

    // 指标区固定 6 项,先建好壳再逐帧填值
    els.stats.innerHTML = ''
    els.statVals = {}
    const labels = ['今开', '最高', '最低', '昨收', '成交量(股)', '振幅']
    for (let i = 0; i < labels.length; i++) {
      const wrap = document.createElement('div')
      wrap.className = 'mk-stat'
      const dt = document.createElement('dt')
      dt.textContent = labels[i]
      const dd = document.createElement('dd')
      wrap.appendChild(dt)
      wrap.appendChild(dd)
      els.stats.appendChild(wrap)
      els.statVals[labels[i]] = dd
    }
  }

  function rowRefs() {
    const out = {}
    const rows = els.list.querySelectorAll('.mk-row')
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      out[r.dataset.code] = {
        el: r,
        price: r.querySelector('[data-price]'),
        pct: r.querySelector('[data-pct]'),
        spark: r.querySelector('[data-spark]'),
      }
    }
    return out
  }

  function buildList() {
    els.list.innerHTML = ''
    let refs = {}
    state.stocks.forEach((s) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'mk-row'
      btn.dataset.code = s.code
      btn.setAttribute('aria-pressed', 'false')

      const top = document.createElement('span')
      top.className = 'mk-row-top'
      const nm = document.createElement('span')
      nm.className = 'mk-row-name'
      const code = document.createElement('span')
      code.className = 'mk-row-code'
      code.textContent = s.code
      const title = document.createElement('span')
      title.className = 'mk-row-title'
      title.textContent = s.name
      nm.appendChild(code)
      nm.appendChild(title)
      const pr = document.createElement('span')
      pr.className = 'mk-row-price'
      pr.setAttribute('data-price', '')
      top.appendChild(nm)
      top.appendChild(pr)

      const bot = document.createElement('span')
      bot.className = 'mk-row-bot'
      const cv = document.createElement('canvas')
      cv.className = 'mk-spark'
      cv.setAttribute('data-spark', '')
      cv.setAttribute('aria-hidden', 'true')
      const pct = document.createElement('span')
      pct.className = 'mk-row-pct'
      pct.setAttribute('data-pct', '')
      bot.appendChild(cv)
      bot.appendChild(pct)

      btn.appendChild(top)
      btn.appendChild(bot)
      els.list.appendChild(btn)

      refs[s.code] = { el: btn, price: pr, pct: pct, spark: cv }
    })
    els.rows = refs
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    if (!state) return
    const s = cur()
    const pc = prevClose(s)
    const delta = round2(s.price - pc)
    const pct = pc > 0 ? (s.price / pc - 1) * 100 : 0

    els.clock.textContent = clockText()
    els.total.textContent = money(totalAssets())

    // 自选列表
    state.stocks.forEach((st) => {
      const r = els.rows[st.code]
      if (!r) return
      const p = prevClose(st)
      const d = p > 0 ? (st.price / p - 1) * 100 : 0
      r.price.textContent = price2(st.price)
      r.pct.textContent = (d > 0 ? '+' : '') + d.toFixed(2) + '%'
      r.pct.className = 'mk-row-pct ' + (d > 0 ? 'mk-up' : d < 0 ? 'mk-down' : 'mk-flat')
      r.el.classList.toggle('is-active', st.code === state.selected)
      r.el.setAttribute('aria-pressed', st.code === state.selected ? 'true' : 'false')
      drawSpark(r.spark, st, d)
    })

    // 报价头
    els.qName.textContent = s.name
    els.qCode.textContent = s.code + ' · ' + s.sector
    els.price.textContent = price2(s.price)
    els.price.className = 'mk-price ' + (pct > 0 ? 'mk-up' : pct < 0 ? 'mk-down' : '')
    els.change.textContent =
      (delta > 0 ? '+' : '') + price2(delta) + '  (' + (pct > 0 ? '+' : '') + pct.toFixed(2) + '%)'
    els.change.className = 'mk-change ' + (pct > 0 ? 'mk-up' : pct < 0 ? 'mk-down' : 'mk-flat')

    // 关键数据
    const ds = dayStats(s)
    const padStat = (k, text) => {
      els.statVals[k].textContent = text
    }
    padStat('今开', price2(ds.o))
    padStat('最高', price2(ds.h))
    padStat('最低', price2(ds.l))
    padStat('昨收', price2(pc))
    padStat('成交量(股)', fmtNum(ds.v, 0))
    padStat('振幅', pc > 0 ? (((ds.h - ds.l) / pc) * 100).toFixed(2) + '%' : '0.00%')

    drawChart()

    // 缩放状态提示:可视根数 + 当前窗口的时间范围
    if (els.chartInfo) {
      const g = chartX()
      if (g.total && g.view.length) {
        const lo = g.view[0].t
        const hi = g.view[g.view.length - 1].t + 60
        els.chartInfo.textContent =
          fmtAbs(lo) + ' ~ ' + fmtAbs(hi) + ' · ' + g.n + '/' + g.total + ' 根' +
          (g.start + g.n < g.total ? '(已回看历史)' : '')
      } else {
        els.chartInfo.textContent = ''
      }
    }

    renderLegend()
    renderHold()
    renderContracts()
    renderAccount()
    renderBlotter()
    renderNews()
    updateEstimate()
  }

  function renderLegend() {
    const s = cur()
    let c = null
    if (hoverT !== null) {
      for (let i = 0; i < s.candles.length; i++) {
        if (s.candles[i].t === hoverT) {
          c = s.candles[i]
          break
        }
      }
    }
    if (!c) c = s.candles[s.candles.length - 1]
    if (!c) {
      els.legend.innerHTML = '<span class="mk-legend-hint">暂无数据</span>'
      return
    }
    const dir = c.c > c.o ? 'mk-up' : c.c < c.o ? 'mk-down' : 'mk-flat'
    const time = fmtAbs(c.t)
    els.legend.innerHTML =
      '<span class="' + dir + '">' + time + '</span>' +
      '  开 <b>' + price2(c.o) + '</b>  高 <b>' + price2(c.h) + '</b>' +
      '  低 <b>' + price2(c.l) + '</b>  收 <b>' + price2(c.c) + '</b>' +
      '  量 <b>' + fmtNum(c.v, 0) + '</b>' +
      (hoverT === null ? '  <span class="mk-legend-hint">(将鼠标移到图上查看历史)</span>' : '')
  }

  function renderHold() {
    const rows = []
    state.stocks.forEach((s) => {
      const p = positionOf(s.code)
      if (!p) return
      const mv = p.shares * s.price
      const cost = p.shares * p.avgCost
      const pnl = mv - cost
      const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0
      rows.push({ s: s, p: p, mv: mv, pnl: pnl, pnlPct: pnlPct })
    })

    els.holdEmpty.hidden = rows.length > 0
    els.holdWrap.hidden = rows.length === 0
    let html = ''
    rows.forEach((r) => {
      const dir = r.pnl > 0 ? 'mk-up' : r.pnl < 0 ? 'mk-down' : 'mk-flat'
      html +=
        '<tr>' +
        '<td>' + r.s.code + ' <span class="mk-flat">' + r.s.name + '</span></td>' +
        '<td class="mk-num">' + fmtNum(r.p.shares, 0) + '</td>' +
        '<td class="mk-num">' + price2(r.p.avgCost) + '</td>' +
        '<td class="mk-num">' + price2(r.s.price) + '</td>' +
        '<td class="mk-num">' + money(r.mv) + '</td>' +
        '<td class="mk-num ' + dir + '">' + (r.pnl > 0 ? '+' : '') + money(r.pnl) +
        ' <span class="mk-flat">(' + (r.pnlPct > 0 ? '+' : '') + r.pnlPct.toFixed(2) + '%)</span></td>' +
        '</tr>'
    })
    els.holdBody.innerHTML = html
  }

  /* 合约持仓表。跟着每帧重绘(和 renderHold 一样),所以浮盈/强平价都是实时的 */
  function renderContracts() {
    if (!els.clBody) return
    const rows = []
    state.stocks.forEach((s) => {
      const pos = state.contracts[s.code]
      if (!pos || pos.size <= 0) return
      rows.push({
        s: s,
        pos: pos,
        pnl: contractPnl(pos, s.price),
        notional: pos.entry * pos.size,
        mr: contractMr(pos, s.price),
        liq: liqPriceOf(pos),
      })
    })

    els.clEmpty.hidden = rows.length > 0
    els.clWrap.hidden = rows.length === 0
    let html = ''
    rows.forEach((r) => {
      const dirCls = r.pnl > 0 ? 'mk-up' : r.pnl < 0 ? 'mk-down' : 'mk-flat'
      const pnlPct = r.notional > 0 ? (r.pnl / r.notional) * 100 : 0
      // 保证金率低于 5% 时把强平价标黄,提示危险
      const near = r.mr < 0.05
      html +=
        '<tr>' +
        '<td>' + r.s.code + ' <span class="mk-flat">' + r.s.name + '</span></td>' +
        '<td class="' + (r.pos.dir > 0 ? 'mk-up' : 'mk-down') + '">' +
        (r.pos.dir > 0 ? '多' : '空') + ' <span class="mk-flat">' + r.pos.lev + '×</span></td>' +
        '<td class="mk-num">' + fmtNum(r.pos.size, 0) + '</td>' +
        '<td class="mk-num">' + price2(r.pos.entry) + '</td>' +
        '<td class="mk-num">' + price2(r.s.price) + '</td>' +
        '<td class="mk-num">' + money(r.pos.margin) + '</td>' +
        '<td class="mk-num' + (near ? ' is-near' : '') + '">' + price2(r.liq) + '</td>' +
        '<td class="mk-num ' + dirCls + '">' + (r.pnl > 0 ? '+' : '') + money(r.pnl) +
        ' <span class="mk-flat">(' + (pnlPct > 0 ? '+' : '') + pnlPct.toFixed(2) + '%)</span></td>' +
        '<td class="mk-num"><button class="mk-close" type="button" data-close="' + r.s.code + '">平仓</button></td>' +
        '</tr>'
    })
    els.clBody.innerHTML = html
  }

  function renderAccount() {
    const mv = marketValue()
    const cm = contractMarginTotal()
    const ce = contractEquity()
    const cpnl = ce - cm // 合约浮动盈亏合计
    const total = state.cash + mv + ce
    const totalPnl = total - INIT_CASH
    // 净资产 = 顶部「总资产」那栏,这里不重复,只列构成与盈亏
    const items = [
      ['可用现金', money(state.cash), 0],
      ['现货市值', money(mv), 0],
      ['合约保证金', money(cm), 0],
      ['合约浮动盈亏', (cpnl > 0 ? '+' : '') + money(cpnl), cpnl],
      ['已实现盈亏', (state.realized > 0 ? '+' : '') + money(state.realized), state.realized],
      ['总盈亏', (totalPnl > 0 ? '+' : '') + money(totalPnl) + '  (' + (totalPnl >= 0 ? '+' : '') + ((totalPnl / INIT_CASH) * 100).toFixed(2) + '%)', totalPnl],
    ]
    let html = ''
    items.forEach((it) => {
      const dir = it[2] > 0 ? 'mk-up' : it[2] < 0 ? 'mk-down' : ''
      html += '<div class="mk-stat"><dt>' + it[0] + '</dt><dd class="' + dir + '">' + it[1] + '</dd></div>'
    })
    els.acct.innerHTML = html
  }

  function renderBlotter() {
    if (!blotterDirty) return
    blotterDirty = false

    els.blotterEmpty.hidden = state.trades.length > 0
    els.blotterWrap.hidden = state.trades.length === 0
    let html = ''
    state.trades.forEach((tr) => {
      const time = fmtAbs(tr.abs)
      const k = TRADE_KIND[tr.side] || { label: '成交', cls: 'mk-flat' }
      const dir = tr.auto ? 'mk-down' : k.cls
      const label = tr.auto ? '周末平仓' : k.label
      html +=
        '<tr>' +
        '<td class="mk-num mk-flat">' + time + '</td>' +
        '<td>' + tr.code + ' <span class="mk-flat">' + tr.name + '</span></td>' +
        '<td class="' + dir + '">' + label + '</td>' +
        '<td class="mk-num">' + price2(tr.price) + '</td>' +
        '<td class="mk-num">' + fmtNum(tr.qty, 0) + '</td>' +
        '<td class="mk-num">' + money(tr.amount) + '</td>' +
        '</tr>'
    })
    els.blotterBody.innerHTML = html
  }

  /* 快讯区块与顶部快讯条。只有触发快讯/周重置/切换个股时才重绘(newsDirty),
     不跟着每帧跑 —— 和 blotterDirty 同一个套路 */
  function renderNews() {
    if (!newsDirty) return
    newsDirty = false
    if (!els.newsList) return

    const abs = START_ABS + state.simMinutes
    if (els.week) els.week.textContent = '第 ' + (Math.floor(abs / WEEK) + 1) + ' 周'

    let themeLabel = ''
    for (let i = 0; i < state.news.length; i++) {
      if (state.news[i].theme) {
        themeLabel = state.news[i].head
        break
      }
    }
    if (els.newsTheme) els.newsTheme.textContent = themeLabel ? '本周主题:' + themeLabel : ''

    const selSector = cur().sector
    let html = ''
    for (let i = 0; i < state.news.length; i++) {
      const n = state.news[i]
      const dir = n.dir >= 0 ? 'mk-up' : 'mk-down'
      const word = n.dir >= 0 ? '利好' : '利空'
      // 全市场快讯、或板块命中当前选中个股,就高亮
      const hit = n.tags.indexOf('*') >= 0 || n.tags.indexOf(selSector) >= 0
      let chips = ''
      for (let j = 0; j < n.tags.length; j++) {
        chips += '<span class="mk-chip">' + (n.tags[j] === '*' ? '全市场' : n.tags[j]) + '</span>'
      }
      html +=
        '<li class="mk-news-item' + (hit ? ' is-hit' : '') + '">' +
        '<span class="mk-news-time">' + fmtAbs(n.abs) + '</span>' +
        '<span class="mk-news-head">' + n.head +
        (n.theme ? ' <span class="mk-news-tag">本周</span>' : '') + '</span>' +
        '<span class="mk-news-sectors">' + chips + '</span>' +
        '<span class="mk-news-dir ' + dir + '">' + word + '</span>' +
        '</li>'
    }
    els.newsList.innerHTML = html
    if (els.newsEmpty) els.newsEmpty.hidden = state.news.length > 0
    if (els.newsWrap) els.newsWrap.hidden = state.news.length === 0

    updateTicker()
  }

  /* 切换选中个股时只翻高亮,不整块重绘 —— 否则顶部快讯条会跟着重放一次淡入,
     看起来像又出了条新快讯 */
  function refreshNewsHit() {
    if (!els.newsList) return
    const sel = cur().sector
    const items = els.newsList.children
    for (let i = 0; i < items.length && i < state.news.length; i++) {
      const tags = state.news[i].tags
      items[i].classList.toggle('is-hit', tags.indexOf('*') >= 0 || tags.indexOf(sel) >= 0)
    }
  }

  /* 顶部快讯条:在最新几条之间轮播;减弱动态效果时只静态显示最新一条 */
  function updateTicker() {
    if (!els.tickerTrack) return
    const items = []
    for (let i = 0; i < state.news.length && items.length < 6; i++) {
      if (!state.news[i].theme) items.push(state.news[i])
    }
    if (!items.length) {
      els.tickerTrack.textContent = '暂无快讯,行情平稳运行中。'
      els.tickerTrack.classList.remove('is-fade')
      return
    }
    if (tickerIdx >= items.length) tickerIdx = 0
    els.tickerTrack.textContent = items[tickerIdx].head
    els.tickerTrack.classList.remove('is-fade')
    void els.tickerTrack.offsetWidth // 强制重排,让动画能重播
    els.tickerTrack.classList.add('is-fade')
  }

  function startTicker() {
    if (!els.tickerTrack) return
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    tickerIdx = 0
    updateTicker()
    if (reduce) return
    window.clearInterval(tickerTimer)
    tickerTimer = window.setInterval(() => {
      tickerIdx++
      updateTicker()
    }, 4500)
  }

  /* 按当前输入推出的合约仓(含同向加仓的加权合并),用于预估展示与开仓校验 */
  function previewContract(s, qty) {
    const exist = state.contracts[s.code]
    const has = exist && exist.size > 0
    const dir = has ? exist.dir : state.cside === 'short' ? -1 : 1
    const lev = has ? exist.lev : state.lev
    const baseSize = has ? exist.size : 0
    const baseEntry = has ? exist.entry : 0
    const size = baseSize + qty
    const entry = round4((baseEntry * baseSize + s.price * qty) / size)
    const margin = round2((entry * size) / lev)
    return { dir: dir, size: size, entry: entry, lev: lev, margin: margin, has: has }
  }

  function updateEstimate() {
    if (!els.est) return
    const s = cur()
    const qty = Math.floor(Number(els.qty.value))
    if (!isFinite(qty) || qty <= 0) {
      if (state.mode === 'contract') els.est.textContent = '预估保证金 ¥0.00'
      else els.est.textContent = state.side === 'buy' ? '预估金额 ¥0.00' : '预估到账 ¥0.00'
      return
    }
    if (state.mode === 'contract') {
      const pv = previewContract(s, qty)
      els.est.textContent =
        (pv.dir > 0 ? '开多 ' : '开空 ') + pv.lev + '× · 名义 ' + money(pv.entry * pv.size) +
        ' · 保证金 ' + money(pv.margin) + ' · 强平价 ' + price2(liqPriceOf(pv))
      return
    }
    const amt = round2(qty * s.price)
    els.est.textContent =
      (state.side === 'buy' ? '预估支出 ' : '预估到账 ') + money(amt) +
      '(' + fmtNum(qty, 0) + ' 股 × ' + price2(s.price) + ')'
  }

  /* ---------------- 迷你走势 ---------------- */
  function drawSpark(cv, s, dir) {
    if (!cv) return
    const w = cv.clientWidth
    const h = cv.clientHeight
    if (!w || !h) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pw = Math.round(w * dpr)
    const ph = Math.round(h * dpr)
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw
      cv.height = ph
    }
    const ctx = cv.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const data = s.candles
    if (data.length < 2) return
    const n = Math.min(data.length, 48)
    const view = data.slice(data.length - n)
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < view.length; i++) {
      if (view[i].l < lo) lo = view[i].l
      if (view[i].h > hi) hi = view[i].h
    }
    if (!(hi > lo)) hi = lo + 1
    const pad = (h - 4) / (hi - lo) // 上下各留 2px
    const color = dir > 0 ? COLORS.up : dir < 0 ? COLORS.down : COLORS.muted

    ctx.beginPath()
    view.forEach((c, i) => {
      const x = (i / (view.length - 1)) * (w - 2) + 1
      const y = h - 2 - (c.c - lo) * pad
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.strokeStyle = color
    ctx.lineWidth = 1.2
    ctx.lineJoin = 'round'
    ctx.stroke()
  }

  /* ---------------- 蜡烛图 ---------------- */
  function drawChart() {
    const cv = els.chart
    if (!cv) return
    const W = cv.clientWidth
    const H = cv.clientHeight
    if (!W || !H) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pw = Math.round(W * dpr)
    const ph = Math.round(H * dpr)
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw
      cv.height = ph
    }
    const ctx = cv.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    const s = cur()
    const g = chartX()
    const data = s.candles
    if (!data.length || !g.n) return

    const padL = CHART_PAD_L
    const padT = CHART_PAD_T
    const padR = CHART_PAD_R
    const plotW = g.plotW
    const innerH = H - padT - CHART_PAD_B
    const volH = Math.round(innerH * 0.18)
    const gapV = 10
    const priceH = Math.max(20, innerH - volH - gapV)

    const slot = g.slot
    const n = g.n
    const view = g.view
    const xOf = (i) => padL + i * slot + slot / 2

    let lo = Infinity
    let hi = -Infinity
    let vmax = 0
    for (let i = 0; i < view.length; i++) {
      const c = view[i]
      if (c.l < lo) lo = c.l
      if (c.h > hi) hi = c.h
      if (c.v > vmax) vmax = c.v
    }
    if (!(hi > lo)) hi = lo + 1
    const padY = (hi - lo) * 0.08
    lo -= padY
    hi += padY
    const yOf = (p) => padT + priceH - ((p - lo) / (hi - lo)) * priceH

    const volTop = padT + priceH + gapV
    const vScale = volH / (vmax || 1)

    ctx.font = '10px "JetBrains Mono", monospace'
    ctx.textBaseline = 'middle'

    // 横向网格 + 右侧价格刻度
    ctx.textAlign = 'left'
    for (let i = 0; i <= 4; i++) {
      const p = lo + (hi - lo) * (i / 4)
      const y = Math.round(yOf(p)) + 0.5
      ctx.strokeStyle = COLORS.grid
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(padL + plotW, y)
      ctx.stroke()
      ctx.fillStyle = COLORS.muted
      ctx.fillText(price2(p), padL + plotW + 8, y)
    }

    // 日界线
    for (let i = 0; i < view.length; i++) {
      const day = dayOf(view[i].t)
      const prevDay = i === 0 ? dayOf(view[i].t) : dayOf(view[i - 1].t)
      if (i > 0 && day !== prevDay) {
        const x = Math.round(xOf(i) - slot / 2) + 0.5
        ctx.save()
        ctx.setLineDash([3, 4])
        ctx.strokeStyle = 'rgba(130,150,210,0.28)'
        ctx.beginPath()
        ctx.moveTo(x, padT)
        ctx.lineTo(x, volTop + volH)
        ctx.stroke()
        ctx.restore()
        // 靠右的日界线要把标签翻到线的左边,否则会和右侧价格刻度叠字
        const label = '第' + day + '日'
        const tw = ctx.measureText(label).width
        const fitsRight = x + 3 + tw <= padL + plotW
        ctx.fillStyle = COLORS.muted
        ctx.textAlign = fitsRight ? 'left' : 'right'
        ctx.fillText(label, fitsRight ? x + 3 : x - 3, padT - 6)
      }
    }

    // 蜡烛 + 成交量。第三项是宽度上限:周重置后可能只剩 1 根 K 线,
    // 那时 slot 会很大,不封顶就会把蜡烛体和量柱拉成一整块色带
    const bodyW = Math.max(2, Math.min(slot - 3, slot * 0.72, 48))
    for (let i = 0; i < view.length; i++) {
      const c = view[i]
      const up = c.c >= c.o
      const col = up ? COLORS.up : COLORS.down
      const x = Math.round(xOf(i))

      ctx.strokeStyle = col
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x + 0.5, Math.round(yOf(c.h)))
      ctx.lineTo(x + 0.5, Math.round(yOf(c.l)))
      ctx.stroke()

      const yo = yOf(c.o)
      const yc = yOf(c.c)
      const top = Math.min(yo, yc)
      const hgt = Math.max(1, Math.abs(yc - yo))
      ctx.fillStyle = col
      ctx.fillRect(Math.round(xOf(i) - bodyW / 2), Math.round(top), bodyW, Math.round(hgt))

      const vh = Math.max(1, c.v * vScale)
      ctx.globalAlpha = 0.55
      ctx.fillRect(Math.round(xOf(i) - bodyW / 2), Math.round(volTop + volH - vh), bodyW, Math.round(vh))
      ctx.globalAlpha = 1
    }

    // 底部时间刻度
    ctx.textBaseline = 'middle'
    const step = Math.max(1, Math.ceil(n / 6))
    for (let i = 0; i < view.length; i += step) {
      const x = xOf(i)
      const abs = view[i].t
      const label = pad2(Math.floor((abs % 1440) / 60)) + ':00'
      ctx.fillStyle = COLORS.muted
      ctx.textAlign = x < 30 ? 'left' : x > W - padR - 30 ? 'right' : 'center'
      ctx.fillText(label, x, volTop + volH + 11)
    }

    // 十字光标
    if (hoverT !== null) {
      let idx = -1
      for (let i = 0; i < view.length; i++) {
        if (view[i].t === hoverT) {
          idx = i
          break
        }
      }
      if (idx >= 0) {
        const c = view[idx]
        const x = Math.round(xOf(idx)) + 0.5
        const y = Math.round(yOf(c.c)) + 0.5
        ctx.save()
        ctx.setLineDash([3, 3])
        ctx.strokeStyle = 'rgba(230,235,246,0.45)'
        ctx.beginPath()
        ctx.moveTo(x, padT)
        ctx.lineTo(x, volTop + volH)
        ctx.moveTo(padL, y)
        ctx.lineTo(padL + plotW, y)
        ctx.stroke()
        ctx.restore()

        ctx.fillStyle = COLORS.muted
        ctx.textAlign = 'left'
        ctx.fillText(price2(c.c), padL + plotW + 8, y)
      }
    }
  }

  /* ---------------- 交易 ---------------- */
  function pushTrade(side, s, price, qty, amount, auto) {
    const abs = START_ABS + state.simMinutes
    state.trades.unshift({
      abs: abs,
      code: s.code,
      name: s.name,
      side: side,
      price: price,
      qty: qty,
      amount: amount,
      auto: !!auto,
    })
    if (state.trades.length > MAX_TRADES) state.trades.length = MAX_TRADES
    blotterDirty = true
  }

  function msg(text, kind) {
    if (!els.msg) return
    els.msg.textContent = text
    els.msg.className = 'mk-msg ' + (kind === 'err' ? 'is-err' : 'is-ok')
    els.msg.hidden = false
  }

  /* 合约开仓 / 加仓。同标的单向;加仓沿用原仓倍数,避免半路改倍数把保证金算乱 */
  function submitContract() {
    const s = cur()
    const qty = Math.floor(Number(els.qty.value))
    if (!isFinite(qty) || qty <= 0) {
      msg('请输入正整数股数。', 'err')
      return
    }
    const dir = state.cside === 'short' ? -1 : 1
    const exist = state.contracts[s.code]
    if (exist && exist.size > 0 && exist.dir !== dir) {
      msg('当前持有 ' + s.name + ' 的' + (exist.dir > 0 ? '多' : '空') + '头,请先平仓再反向开仓。', 'err')
      return
    }
    const pv = previewContract(s, qty)
    const frozen = round2(pv.margin - (exist ? exist.margin : 0))
    if (frozen > state.cash + 1e-9) {
      msg('保证金不足,最多可开 ' + fmtNum(maxOpenSize(s), 0) + ' 股。', 'err')
      return
    }
    state.cash = round2(state.cash - frozen)
    state.contracts[s.code] = { dir: pv.dir, size: pv.size, entry: pv.entry, lev: pv.lev, margin: pv.margin }
    pushTrade(pv.dir > 0 ? 'openL' : 'openS', s, s.price, qty, round2(s.price * qty))
    msg(
      (pv.dir > 0 ? '开多' : '开空') + ' ' + s.name + ' ' + fmtNum(qty, 0) + ' 股 @ ' + price2(s.price) +
        ' · ' + pv.lev + '× · 冻结保证金 ' + money(frozen) +
        (pv.has ? '(加仓至 ' + fmtNum(pv.size, 0) + ' 股,均价 ' + price2(pv.entry) + ')' : '') + '。',
      'ok'
    )
    save()
    render()
  }

  /* 一键全平某个合约仓 */
  function closeContract(code) {
    const pos = state.contracts[code]
    if (!pos || pos.size <= 0) return
    const s = stockOf(code)
    const price = s ? s.price : pos.entry
    const pnl = round2(contractPnl(pos, price))
    const refund = round2(Math.max(0, pos.margin + pnl))
    settleContract(code, 'manual')
    msg(
      '已平掉 ' + (s ? s.name : code) + ' ' + (pos.dir > 0 ? '多' : '空') + ' ' + fmtNum(pos.size, 0) +
        ' 股 @ ' + price2(price) + ',返还 ' + money(refund) + ',本次' +
        (pnl >= 0 ? '盈利 ' : '亏损 ') + money(Math.abs(pnl)) + '。',
      'ok'
    )
    save()
    render()
  }

  function submitOrder() {
    if (state.mode === 'contract') {
      submitContract()
      return
    }
    const s = cur()
    const qty = Math.floor(Number(els.qty.value))
    if (!isFinite(qty) || qty <= 0) {
      msg('请输入正整数股数。', 'err')
      return
    }

    if (state.side === 'buy') {
      const cost = round2(s.price * qty)
      if (cost > state.cash + 1e-9) {
        msg('现金不足,最多可买 ' + fmtNum(maxBuyShares(s), 0) + ' 股。', 'err')
        return
      }
      state.cash = round2(state.cash - cost)
      const pos = positionOf(s.code) || { shares: 0, avgCost: 0 }
      const newShares = pos.shares + qty
      pos.avgCost = round4((pos.avgCost * pos.shares + s.price * qty) / newShares)
      pos.shares = newShares
      state.positions[s.code] = pos
      pushTrade('buy', s, s.price, qty, cost)
      msg('已买入 ' + s.name + ' ' + fmtNum(qty, 0) + ' 股 @ ' + price2(s.price) + ',支出 ' + money(cost) + '。', 'ok')
    } else {
      const pos = positionOf(s.code)
      if (!pos) {
        msg('当前没有 ' + s.name + ' 的持仓,无法卖出。', 'err')
        return
      }
      if (qty > pos.shares) {
        msg('持仓不足,最多可卖 ' + fmtNum(pos.shares, 0) + ' 股。', 'err')
        return
      }
      const proceeds = round2(s.price * qty)
      const pnl = round2((s.price - pos.avgCost) * qty)
      state.cash = round2(state.cash + proceeds)
      state.realized = round2(state.realized + pnl)
      pos.shares -= qty
      if (pos.shares <= 0) delete state.positions[s.code]
      pushTrade('sell', s, s.price, qty, proceeds)
      msg(
        '已卖出 ' + s.name + ' ' + fmtNum(qty, 0) + ' 股 @ ' + price2(s.price) + ',到账 ' + money(proceeds) +
          ',本次' + (pnl >= 0 ? '盈利 ' : '亏损 ') + money(Math.abs(pnl)) + '。',
        'ok'
      )
    }
    save()
    render()
  }

  function applyQuick(frac) {
    const s = cur()
    let max = 0
    if (state.mode === 'contract') {
      max = maxOpenSize(s)
    } else if (state.side === 'buy') {
      max = maxBuyShares(s)
    } else {
      const pos = positionOf(s.code)
      max = pos ? pos.shares : 0
    }
    let qty = frac >= 1 ? max : Math.floor(max * frac)
    if (qty < 1 && max > 0) qty = 1
    els.qty.value = String(qty)
    updateEstimate()
  }

  function applyMode() {
    els.modeBtns.forEach((b) => {
      const on = b.dataset.mode === state.mode
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-pressed', on ? 'true' : 'false')
    })
    // 现货组/合约组/倍数组靠 data-mode-panel 统一显隐
    els.modePanels.forEach((p) => {
      p.hidden = p.dataset.modePanel !== state.mode
    })
    applySide()
  }

  function applySide() {
    els.tabs.forEach((t) => {
      const on = t.dataset.side === state.side
      t.classList.toggle('is-on', on)
      t.setAttribute('aria-pressed', on ? 'true' : 'false')
    })
    els.cTabs.forEach((t) => {
      const on = t.dataset.cside === state.cside
      t.classList.toggle('is-on', on)
      t.setAttribute('aria-pressed', on ? 'true' : 'false')
    })
    els.levBtns.forEach((b) => {
      const on = Number(b.dataset.lev) === state.lev
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-pressed', on ? 'true' : 'false')
    })
    if (state.mode === 'contract') {
      els.submit.textContent = state.cside === 'short' ? '开空' : '开多'
      els.submit.classList.toggle('is-sell', state.cside === 'short')
    } else {
      els.submit.textContent = state.side === 'buy' ? '买入' : '卖出'
      els.submit.classList.toggle('is-sell', state.side === 'sell')
    }
    updateEstimate()
  }

  function applySpeed() {
    els.speedBtns.forEach((b) => {
      const on = Number(b.dataset.speed) === state.speed
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-pressed', on ? 'true' : 'false')
    })
  }

  /* ---------------- 主循环 ---------------- */
  function loop() {
    if (!state) return
    const now = Date.now()
    const dt = now - lastFrame
    lastFrame = now
    if (state.speed <= 0) return

    owed += (dt * state.speed) / TICK_MS
    let n = Math.floor(owed)
    if (n <= 0) return
    owed -= n
    if (n > 600) n = 600 // 页面被挂起很久时,单帧最多推进 600 分钟
    tick(n)
    render()
  }

  /* ---------------- 事件 ---------------- */
  function bindEvents() {
    els.list.addEventListener('click', (e) => {
      const row = e.target.closest('.mk-row')
      if (!row) return
      state.selected = row.dataset.code
      hoverT = null
      refreshNewsHit() // 快讯列表的高亮跟随选中个股的板块
      render()
    })

    els.speedBtns.forEach((b) => {
      b.addEventListener('click', () => {
        state.speed = Number(b.dataset.speed)
        applySpeed()
        save()
      })
    })

    els.tabs.forEach((t) => {
      t.addEventListener('click', () => {
        state.side = t.dataset.side
        applySide()
        save()
      })
    })

    els.modeBtns.forEach((b) => {
      b.addEventListener('click', () => {
        state.mode = b.dataset.mode === 'contract' ? 'contract' : 'spot'
        applyMode()
        save()
      })
    })

    els.cTabs.forEach((t) => {
      t.addEventListener('click', () => {
        state.cside = t.dataset.cside === 'short' ? 'short' : 'long'
        applySide()
        save()
      })
    })

    els.levBtns.forEach((b) => {
      b.addEventListener('click', () => {
        state.lev = Number(b.dataset.lev)
        applySide()
        save()
      })
    })

    // 合约表「平仓」按钮:行是每帧重建的,所以用事件委托
    els.clBody.addEventListener('click', (e) => {
      const btn = e.target.closest('.mk-close')
      if (!btn) return
      closeContract(btn.dataset.close)
    })

    els.quick.forEach((b) => {
      b.addEventListener('click', () => applyQuick(Number(b.dataset.frac)))
    })

    els.qty.addEventListener('input', updateEstimate)
    els.submit.addEventListener('click', submitOrder)

    document.getElementById('mk-reset').addEventListener('click', () => {
      if (window.confirm('确定要重置账户吗?资金、持仓与成交流水都会清空,行情也会重新开始。')) reset()
    })

    // 图表:十字光标
    els.chart.addEventListener('mousemove', (e) => {
      if (drag) return
      const g = chartX()
      const rect = els.chart.getBoundingClientRect()
      const x = e.clientX - rect.left
      const i = Math.floor((x - CHART_PAD_L) / Math.max(1, g.slot))
      if (i < 0 || i >= g.view.length) {
        if (hoverT !== null) {
          hoverT = null
          drawChart()
          renderLegend()
        }
        return
      }
      const t = g.view[i].t
      if (t !== hoverT) {
        hoverT = t
        drawChart()
        renderLegend()
      }
    })

    // 图表:滚轮缩放(以光标处为锚点)
    els.chart.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        const rect = els.chart.getBoundingClientRect()
        const g = chartX()
        const f = (e.clientX - rect.left - CHART_PAD_L) / Math.max(1, g.plotW)
        zoomTo(g.n * (e.deltaY < 0 ? 0.82 : 1.22), f)
        render()
      },
      { passive: false }
    )

    // 图表:鼠标拖动平移
    els.chart.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
      if (e.button !== 0) return
      const g = chartX()
      if (g.n >= g.total) return // 已经全部显示,没什么可拖
      drag = { x0: e.clientX, start0: g.start, slot: g.slot, n0: g.n, moved: false }
      els.chart.classList.add('is-dragging')
      if (els.chart.setPointerCapture) els.chart.setPointerCapture(e.pointerId)
    })

    window.addEventListener('pointermove', (e) => {
      if (!drag) return
      const dx = e.clientX - drag.x0
      if (Math.abs(dx) > 3) drag.moved = true
      const data = cur().candles
      const dC = -Math.round(dx / Math.max(1, drag.slot))
      const start = clamp(drag.start0 + dC, 0, Math.max(0, data.length - drag.n0))
      view.anchorT = start + drag.n0 >= data.length ? null : data[start].t
      hoverT = null
      render()
    })

    window.addEventListener('pointerup', () => {
      if (!drag) return
      drag = null
      els.chart.classList.remove('is-dragging')
    })

    // 图表:触屏 —— 单指平移、双指捏合缩放
    els.chart.addEventListener(
      'touchstart',
      (e) => {
        const g = chartX()
        if (e.touches.length === 1) {
          touch = { mode: 'pan', x0: e.touches[0].clientX, start0: g.start, slot: g.slot, n0: g.n }
        } else if (e.touches.length === 2) {
          const a = e.touches[0]
          const b = e.touches[1]
          touch = {
            mode: 'pinch',
            d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
            n0: g.n,
            mid0: (a.clientX + b.clientX) / 2,
          }
        }
      },
      { passive: true }
    )

    els.chart.addEventListener(
      'touchmove',
      (e) => {
        if (!touch) return
        const data = cur().candles
        if (touch.mode === 'pan' && e.touches.length === 1) {
          const dx = e.touches[0].clientX - touch.x0
          if (Math.abs(dx) < 6) return
          e.preventDefault()
          const dC = -Math.round(dx / Math.max(1, touch.slot))
          const start = clamp(touch.start0 + dC, 0, Math.max(0, data.length - touch.n0))
          view.anchorT = start + touch.n0 >= data.length ? null : data[start].t
          hoverT = null
          render()
        } else if (touch.mode === 'pinch' && e.touches.length === 2) {
          e.preventDefault()
          const a = e.touches[0]
          const b = e.touches[1]
          const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
          if (touch.d0 > 0 && d > 0) {
            const rect = els.chart.getBoundingClientRect()
            const f = (touch.mid0 - rect.left - CHART_PAD_L) / Math.max(1, chartX().plotW)
            zoomTo(touch.n0 * (touch.d0 / d), f)
            render()
          }
        }
      },
      { passive: false }
    )

    els.chart.addEventListener('touchend', (e) => {
      if (e.touches.length === 0) {
        touch = null
      } else if (e.touches.length === 1) {
        // 双指收成单指,无缝接成平移
        const g = chartX()
        touch = { mode: 'pan', x0: e.touches[0].clientX, start0: g.start, slot: g.slot, n0: g.n }
      }
    })

    // 图表:缩放按钮
    document.getElementById('mk-zoom-in').addEventListener('click', () => {
      zoomTo(chartX().n * 0.7, 0.5)
      render()
    })
    document.getElementById('mk-zoom-out').addEventListener('click', () => {
      zoomTo(chartX().n * 1.45, 0.5)
      render()
    })
    document.getElementById('mk-zoom-reset').addEventListener('click', () => {
      resetView()
      render()
    })

    els.chart.addEventListener('mouseleave', () => {
      if (hoverT === null) return
      hoverT = null
      drawChart()
      renderLegend()
    })

    window.addEventListener('resize', () => {
      render()
    })

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) save()
      else lastFrame = Date.now()
    })

    window.addEventListener('beforeunload', save)

    window.setInterval(save, SAVE_EVERY_MS)
  }

  /* ---------------- 提示条 ---------------- */
  function showNotice(run, rolled) {
    if (!els.notice) return
    const parts = []
    if (rolled) parts.push('跨过了一个模拟周末,现货与合约都已按收盘价自动平仓、行情重新开盘')
    if (run > 0) {
      const hours = Math.floor(run / 60)
      const mins = run % 60
      let t = '你离开的这段时间,行情自己往前走了 '
      t += hours > 0 ? hours + ' 小时' : ''
      t += mins > 0 ? (hours > 0 ? ' ' : '') + mins + ' 分钟' : ''
      if (run >= CATCHUP_CAP) t += '(已按上限补算最多 2 个模拟日)'
      parts.push(t)
    }
    if (liqThisRun > 0) parts.push('期间有 ' + liqThisRun + ' 个合约仓位因保证金不足被强制平仓')
    if (!parts.length) return
    els.notice.textContent = parts.join('。') + '。'
    els.notice.hidden = false
    clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => {
      els.notice.hidden = true
    }, 12000)
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    if (!document.getElementById('mk-chart')) return

    readColors()
    buildDom()

    const caughtUp = load()
    buildList()
    applySpeed()
    applyMode()
    bindEvents()

    lastFrame = Date.now()
    render()
    showNotice(caughtUp, rolledThisRun)
    startTicker()

    window.setInterval(loop, LOOP_MS)
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()
})()
