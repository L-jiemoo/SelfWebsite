/* ============================================================
   JieMoo.dev — 网络工程师工具箱
   全部计算在浏览器本地完成,不上传任何数据。
   例外:DNS 查询走 DNS over HTTPS(Cloudflare / Google),需要联网。
   ============================================================ */
(function () {
  'use strict'

  /* ==================== 通用 DOM 助手 ==================== */

  function el(tag, attrs, children) {
    const node = document.createElement(tag)
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k]
        if (v === null || v === undefined || v === false) continue
        if (k === 'class') node.className = v
        else if (k === 'text') node.textContent = v
        else if (k === 'html') node.innerHTML = v
        else if (k === 'value') node.value = v
        else if (k === 'dataset') { for (const d in v) node.dataset[d] = v[d] }
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v)
        else if (v === true) node.setAttribute(k, '')
        else node.setAttribute(k, String(v))
      }
    }
    if (children !== null && children !== undefined) {
      const list = Array.isArray(children) ? children : [children]
      for (const c of list) {
        if (c === null || c === undefined || c === false) continue
        node.append(c.nodeType ? c : document.createTextNode(String(c)))
      }
    }
    return node
  }

  function fld(label, control, hint) {
    return el('label', { class: 'fld' }, [
      el('span', { class: 'fld-label', text: label }),
      control,
      hint ? el('span', { class: 'fld-hint', text: hint }) : null,
    ])
  }

  function paneHead(title, desc) {
    return el('div', { class: 'tool-pane-head' }, [
      el('h2', { class: 'tool-pane-title', text: title }),
      el('p', { class: 'tool-pane-desc', text: desc }),
    ])
  }

  function resRow(k, v, cls) {
    return el('div', { class: 'res-row' }, [
      el('span', { class: 'res-k', text: k }),
      el('span', { class: 'res-v ' + (cls === undefined ? 'mono' : cls), text: v }),
    ])
  }

  function copyRow(k, v) {
    const btn = el('button', { class: 'copy-mini', type: 'button', text: '复制' })
    btn.addEventListener('click', () => copyText(v, btn))
    return el('div', { class: 'res-row cols3' }, [
      el('span', { class: 'res-k', text: k }),
      el('span', { class: 'res-v mono', text: v }),
      btn,
    ])
  }

  function resBox(children) {
    return el('div', { class: 'res' }, children)
  }

  function sep(text) {
    return el('div', { class: 'res-sep', text: text })
  }

  function errLine(text) {
    return el('p', { class: 'err', text: text })
  }

  function noteLine(text) {
    return el('p', { class: 'note', text: text })
  }

  function btn(label, cls) {
    return el('button', { class: 'btn ' + (cls || 'btn-ghost') + ' btn-sm', type: 'button', text: label })
  }

  function table(headers, body) {
    // body 可以是 <tr> 数组,也可以是已经建好的 <tbody>(便于后续填充)
    const tbody = body && body.tagName === 'TBODY' ? body : el('tbody', {}, body)
    return el('table', { class: 'tool-table' }, [
      el('thead', {}, el('tr', {}, headers.map((h) => el('th', { text: h })))),
      tbody,
    ])
  }

  async function copyText(text, button) {
    if (!text) return
    let ok = false
    try {
      await navigator.clipboard.writeText(text)
      ok = true
    } catch (e) {
      const tmp = el('textarea', {})
      tmp.value = text
      tmp.style.position = 'fixed'
      tmp.style.opacity = '0'
      document.body.appendChild(tmp)
      tmp.select()
      try { ok = document.execCommand('copy') } catch (_) { ok = false }
      tmp.remove()
    }
    if (button) {
      const old = button.textContent
      button.textContent = ok ? '已复制' : '复制失败'
      setTimeout(() => { button.textContent = old }, 1200)
    }
  }

  /* ==================== IP / 子网 计算核心 ==================== */

  function ipToInt(s) {
    if (typeof s !== 'string') return null
    const parts = s.trim().split('.')
    if (parts.length !== 4) return null
    let n = 0
    for (const p of parts) {
      if (!/^\d{1,3}$/.test(p)) return null
      const v = Number(p)
      if (v > 255) return null
      n = n * 256 + v
    }
    return n >>> 0
  }

  function intToIp(n) {
    n = n >>> 0
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
  }

  function intToBin(n) {
    return intToIp(n).split('.').map((x) => Number(x).toString(2).padStart(8, '0')).join('.')
  }

  function intToHex(n) {
    return '0x' + (n >>> 0).toString(16).toUpperCase().padStart(8, '0')
  }

  function maskOf(prefix) {
    return prefix <= 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  }

  function subnetInfo(ipStr, prefix) {
    const ip = ipToInt(ipStr)
    if (ip === null) return { error: 'IP 地址格式不对(应形如 192.168.1.10)' }
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return { error: '前缀长度必须是 0–32 之间的整数' }

    const mask = maskOf(prefix)
    const wildcard = (~mask) >>> 0
    const network = (ip & mask) >>> 0
    const broadcast = (network | wildcard) >>> 0
    const hostBits = 32 - prefix
    const total = Math.pow(2, hostBits)

    let first, last, usable, note = ''
    if (prefix === 32) {
      first = network; last = network; usable = 1
      note = '/32 是单主机地址,没有独立的网络地址与广播地址。'
    } else if (prefix === 31) {
      first = network; last = broadcast; usable = 2
      note = '/31 多用于点对点链路(RFC 3021),两个地址都可用,没有广播地址。'
    } else {
      first = (network + 1) >>> 0
      last = (broadcast - 1) >>> 0
      usable = total - 2
    }
    return { ip, prefix, mask, wildcard, network, broadcast, hostBits, total, first, last, usable, note }
  }

  function ipClass(n) {
    const a = (n >>> 24) & 255
    if (a < 128) return 'A 类'
    if (a < 192) return 'B 类'
    if (a < 224) return 'C 类'
    if (a < 240) return 'D 类(组播)'
    return 'E 类(保留)'
  }

  function inPrefix(n, base, prefix) {
    const m = maskOf(prefix)
    return ((n & m) >>> 0) === ((ipToInt(base) & m) >>> 0)
  }

  function ipScope(n) {
    const out = []
    if (inPrefix(n, '10.0.0.0', 8) || inPrefix(n, '172.16.0.0', 12) || inPrefix(n, '192.168.0.0', 16)) out.push('私有地址 (RFC 1918)')
    if (inPrefix(n, '100.64.0.0', 10)) out.push('运营商级 NAT (RFC 6598)')
    if (inPrefix(n, '127.0.0.0', 8)) out.push('环回 loopback')
    if (inPrefix(n, '169.254.0.0', 16)) out.push('链路本地 APIPA')
    if (inPrefix(n, '224.0.0.0', 4)) out.push('组播 multicast')
    if (inPrefix(n, '240.0.0.0', 4)) out.push('保留 (RFC 1112)')
    if (inPrefix(n, '192.0.2.0', 24) || inPrefix(n, '198.51.100.0', 24) || inPrefix(n, '203.0.113.0', 24)) out.push('文档示例 TEST-NET')
    return out
  }

  function parseCidr(s) {
    const m = String(s).trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})(?:\s*\/\s*(\d{1,2}))?$/)
    if (!m) return null
    const ip = ipToInt(m[1])
    if (ip === null) return null
    const prefix = m[2] === undefined ? 24 : Number(m[2])
    if (prefix < 0 || prefix > 32) return null
    return { net: (ip & maskOf(prefix)) >>> 0, prefix }
  }

  function prefixForHosts(h) {
    if (h <= 2) return 30
    let bits = Math.ceil(Math.log2(h + 2))
    if (bits > 30) bits = 30
    return 32 - bits
  }

  function mergeCidrs(list) {
    let set = list.map((c) => ({ net: c.net, prefix: c.prefix }))
    for (let pass = 0; pass < 64; pass++) {
      let changed = false
      set.sort((a, b) => a.net - b.net || a.prefix - b.prefix)

      const kept = []
      for (const c of set) {
        const last = kept[kept.length - 1]
        if (last && last.prefix <= c.prefix) {
          const lastEnd = last.net + Math.pow(2, 32 - last.prefix) - 1
          if (c.net >= last.net && c.net <= lastEnd) { changed = true; continue }
        }
        kept.push(c)
      }
      set = kept

      const out = []
      for (let i = 0; i < set.length; i++) {
        const a = set[i]
        const b = set[i + 1]
        if (b && a.prefix === b.prefix && a.prefix > 0) {
          const size = Math.pow(2, 32 - a.prefix)
          if (b.net === a.net + size && a.net % (size * 2) === 0) {
            out.push({ net: a.net, prefix: a.prefix - 1 })
            i++
            changed = true
            continue
          }
        }
        out.push(a)
      }
      set = out
      if (!changed) break
    }
    return set.sort((a, b) => a.net - b.net || a.prefix - b.prefix)
  }

  /* ==================== IPv6 ==================== */

  function expandIpv6(str) {
    let s = String(str).trim()
    if (!s) return null
    const pct = s.indexOf('%')
    if (pct !== -1) s = s.slice(0, pct)
    if (s.indexOf(':') === -1) return null

    const lastColon = s.lastIndexOf(':')
    const tailStr = s.slice(lastColon + 1)
    if (tailStr.indexOf('.') !== -1) {
      const v4 = ipToInt(tailStr)
      if (v4 === null) return null
      s = s.slice(0, lastColon + 1) + ((v4 >>> 16) & 0xffff).toString(16) + ':' + (v4 & 0xffff).toString(16)
    }

    const dbl = s.split('::')
    if (dbl.length > 2) return null
    const head = dbl[0] ? dbl[0].split(':') : []
    const tail = dbl.length === 2 ? (dbl[1] ? dbl[1].split(':') : []) : []

    if (dbl.length === 1) {
      if (head.length !== 8) return null
    } else if (head.length + tail.length > 7) {
      return null
    }

    const groups = head.concat(new Array(8 - head.length - tail.length).fill('0'), tail)
    if (groups.length !== 8) return null

    const nums = []
    for (const g of groups) {
      if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null
      nums.push(parseInt(g, 16))
    }
    return nums
  }

  function ipv6Full(nums) {
    return nums.map((n) => n.toString(16).padStart(4, '0')).join(':')
  }

  function ipv6Compress(nums) {
    let bestStart = -1, bestLen = 0, curStart = -1, curLen = 0
    for (let i = 0; i < 8; i++) {
      if (nums[i] === 0) {
        if (curStart === -1) { curStart = i; curLen = 1 } else curLen++
        if (curLen > bestLen) { bestStart = curStart; bestLen = curLen }
      } else {
        curStart = -1; curLen = 0
      }
    }
    if (bestLen < 2) return nums.map((n) => n.toString(16)).join(':')
    const head = nums.slice(0, bestStart).map((n) => n.toString(16)).join(':')
    const tail = nums.slice(bestStart + bestLen).map((n) => n.toString(16)).join(':')
    return head + '::' + tail
  }

  function ipv6Kind(nums) {
    const out = []
    const first = nums[0]
    const allZero = nums.every((n) => n === 0)
    if (allZero) return ['未指定地址 ::']
    if (nums.slice(0, 7).every((n) => n === 0) && nums[7] === 1) return ['环回地址 ::1']
    if ((first & 0xff00) === 0xff00) out.push('组播 (multicast)')
    if ((first & 0xffc0) === 0xfe80) out.push('链路本地 (link-local)')
    if ((first & 0xffc0) === 0xfec0) out.push('站点本地 (已废弃)')
    if ((first & 0xfe00) === 0xfc00) out.push('唯一本地 ULA')
    if (inPrefix6(nums, [0x2001, 0x0db8], 32)) out.push('文档示例 2001:db8::/32')
    if ((first & 0xe000) === 0x2000) out.push('全球单播 (global unicast)')
    return out
  }

  function inPrefix6(nums, baseNums, prefixBits) {
    let bits = 0
    for (let i = 0; i < 8 && bits < prefixBits; i++) {
      const take = Math.min(16, prefixBits - bits)
      const shift = 16 - take
      const a = (nums[i] >> shift) & ((1 << take) - 1)
      const b = (baseNums[i] >> shift) & ((1 << take) - 1)
      if (a !== b) return false
      bits += take
    }
    return true
  }

  /* ==================== 编码 / 哈希 ==================== */

  function b64encode(text, urlSafe) {
    const bytes = new TextEncoder().encode(text)
    let bin = ''
    const CHUNK = 0x8000
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
    }
    let out = btoa(bin)
    if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    return out
  }

  function b64decode(text, urlSafe) {
    let s = String(text).replace(/\s+/g, '')
    if (urlSafe) s = s.replace(/-/g, '+').replace(/_/g, '/')
    while (s.length % 4) s += '='
    const bin = atob(s)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder('utf-8').decode(bytes)
  }

  function b64urlToStr(s) {
    let t = String(s).replace(/-/g, '+').replace(/_/g, '/')
    while (t.length % 4) t += '='
    const bin = atob(t)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder('utf-8').decode(bytes)
  }

  function hexOf(bytes) {
    let s = ''
    for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0')
    return s
  }

  /* MD5:WebCrypto 不提供,故在此本地实现(RFC 1321) */
  function md5(text) {
    const bytes = new TextEncoder().encode(text)
    const S = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ]
    const K = []
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296)

    let a0 = 1732584193, b0 = -271733879, c0 = -1732584194, d0 = 271733878

    const bitLen = bytes.length * 8
    const total = (((bytes.length + 8) >> 6) + 1) * 64
    const msg = new Uint8Array(total)
    msg.set(bytes)
    msg[bytes.length] = 0x80
    const dv = new DataView(msg.buffer)
    dv.setUint32(total - 8, bitLen >>> 0, true)
    dv.setUint32(total - 4, Math.floor(bitLen / 4294967296), true)

    const M = new Uint32Array(16)
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true)
      let A = a0, B = b0, C = c0, D = d0
      for (let i = 0; i < 64; i++) {
        let F, g
        if (i < 16) { F = (B & C) | (~B & D); g = i }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16 }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16 }
        else { F = C ^ (B | ~D); g = (7 * i) % 16 }
        F = (F + A + K[i] + M[g]) | 0
        A = D
        D = C
        C = B
        const rot = (F << S[i]) | (F >>> (32 - S[i]))
        B = (B + rot) | 0
      }
      a0 = (a0 + A) | 0
      b0 = (b0 + B) | 0
      c0 = (c0 + C) | 0
      d0 = (d0 + D) | 0
    }

    let out = ''
    for (const w of [a0, b0, c0, d0]) {
      const u = w >>> 0
      out += (u & 255).toString(16).padStart(2, '0')
        + ((u >>> 8) & 255).toString(16).padStart(2, '0')
        + ((u >>> 16) & 255).toString(16).padStart(2, '0')
        + ((u >>> 24) & 255).toString(16).padStart(2, '0')
    }
    return out
  }

  const hasSubtle = !!(window.crypto && window.crypto.subtle && window.TextEncoder)

  async function shaHex(algo, text) {
    const buf = await window.crypto.subtle.digest(algo, new TextEncoder().encode(text))
    return hexOf(new Uint8Array(buf))
  }

  /* ==================== 随机 ==================== */

  function randomInt(max) {
    if (max <= 0) return 0
    const limit = Math.floor(0xffffffff / max) * max
    const buf = new Uint32Array(1)
    let v
    do {
      window.crypto.getRandomValues(buf)
      v = buf[0]
    } while (v >= limit)
    return v % max
  }

  function uuidv4() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID()
    const b = window.crypto.getRandomValues(new Uint8Array(16))
    b[6] = (b[6] & 0x0f) | 0x40
    b[8] = (b[8] & 0x3f) | 0x80
    const h = hexOf(b)
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20)
  }

  function randomPassword(len, sets) {
    const pool = sets.join('')
    if (!pool) return ''
    let out = ''
    for (let i = 0; i < len; i++) out += pool[randomInt(pool.length)]
    return out
  }

  /* ==================== 工具实现 ==================== */

  function mountSubnet(root) {
    root.append(paneHead('子网计算器', '输入 IPv4 地址与前缀长度,实时算出网络地址、广播地址、可用范围与位划分。'))

    const ipIn = el('input', {
      class: 'inp', type: 'text', value: '192.168.1.10/24',
      placeholder: '例如 192.168.1.10 或 192.168.1.10/24',
      spellcheck: 'false', autocomplete: 'off',
    })
    const sel = el('select', { class: 'sel' })
    for (let p = 32; p >= 0; p--) {
      sel.append(el('option', { value: String(p), text: '/' + p + '   ' + intToIp(maskOf(p)) }))
    }
    sel.value = '24'

    const out = el('div', {})
    root.append(el('div', { class: 'tool-row' }, [
      fld('IPv4 地址 / CIDR', ipIn, '带 / 前缀时以输入的前缀为准'),
      fld('前缀长度', sel),
    ]), out)

    function render() {
      let text = ipIn.value.trim()
      let prefix = Number(sel.value)
      const slash = text.indexOf('/')
      if (slash !== -1) {
        const p = text.slice(slash + 1).trim()
        text = text.slice(0, slash).trim()
        if (/^\d{1,2}$/.test(p)) {
          prefix = Number(p)
          sel.value = String(Math.min(32, prefix))
        }
      }

      out.textContent = ''
      const r = subnetInfo(text, prefix)
      if (r.error) { out.append(errLine(r.error)); return }

      out.append(resBox([
        resRow('网络地址', intToIp(r.network), 'mono accent'),
        resRow('广播地址', intToIp(r.broadcast), 'mono accent'),
        resRow('可用地址范围', intToIp(r.first) + '  ~  ' + intToIp(r.last), 'mono accent'),
        sep('掩码与位划分'),
        resRow('子网掩码', intToIp(r.mask)),
        resRow('反掩码 / 通配符', intToIp(r.wildcard)),
        resRow('CIDR 记法', intToIp(r.network) + '/' + r.prefix),
        resRow('网络位 / 主机位', r.prefix + ' 位 / ' + r.hostBits + ' 位'),
        resRow('地址总数', r.total.toLocaleString('en-US') + '  (2^' + r.hostBits + ')'),
        resRow('可用主机数', r.usable.toLocaleString('en-US')),
        sep('地址属性'),
        resRow('IP 类别', ipClass(r.ip)),
        resRow('地址归属', ipScope(r.ip).join('、') || '公网地址'),
        sep('进制表示'),
        resRow('IP 整数', String(r.ip)),
        resRow('IP 十六进制', intToHex(r.ip)),
        resRow('IP 二进制', intToBin(r.ip)),
        resRow('网络地址 · 二进制', intToBin(r.network)),
      ]))
      if (r.note) out.append(noteLine(r.note))
    }

    ipIn.addEventListener('input', render)
    sel.addEventListener('change', () => {
      const slash = ipIn.value.indexOf('/')
      if (slash !== -1) ipIn.value = ipIn.value.slice(0, slash).trim()
      render()
    })
    render()
  }

  function mountVlsm(root) {
    root.append(paneHead('VLSM 子网划分', '给定基础网段和每个子网需要的地址数,按需自动划分(大网在前,长掩码优先)。'))

    const baseIn = el('input', {
      class: 'inp', type: 'text', value: '192.168.1.0/24',
      spellcheck: 'false', autocomplete: 'off',
    })
    const demandTa = el('textarea', {
      class: 'ta', spellcheck: 'false',
      value: '办公区 100\n会议室 50\n监控 20\n互联链路 2',
    })
    const out = el('div', {})
    const copyBtn = btn('复制方案', 'btn-ghost')
    let lastText = ''

    root.append(el('div', { class: 'tool-row' }, [
      fld('基础网段', baseIn, '形如 192.168.1.0/24'),
      fld('子网需求', demandTa, '每行一条:名称 + 需要的主机数'),
    ]), el('div', { class: 'tool-actions' }, [copyBtn]), out)

    copyBtn.addEventListener('click', () => copyText(lastText, copyBtn))

    function render() {
      out.textContent = ''
      lastText = ''

      const base = parseCidr(baseIn.value)
      if (!base) { out.append(errLine('基础网段格式不对,应形如 192.168.1.0/24')); return }

      const demands = []
      const bad = []
      for (const line of demandTa.value.split('\n')) {
        const s = line.trim()
        if (!s) continue
        const m = s.match(/^(.*?)(\d+)$/)
        if (!m) { bad.push(s); continue }
        const hosts = Number(m[2])
        const name = m[1].replace(/[\s:：,，=_-]+$/, '').trim() || ('子网 ' + (demands.length + 1))
        if (hosts < 1) { bad.push(s); continue }
        if (hosts > Math.pow(2, 30)) { bad.push(s); continue }
        demands.push({ name, hosts })
      }

      if (bad.length) out.append(errLine('无法解析这几行:' + bad.join(' / ')))
      if (!demands.length) { if (!bad.length) out.append(noteLine('请输入至少一条子网需求。')); return }

      const baseNet = base.net
      const baseSize = Math.pow(2, 32 - base.prefix)
      const baseEnd = baseNet + baseSize

      const sorted = demands.slice().sort((a, b) => b.hosts - a.hosts)
      let cursor = baseNet
      const rows = []
      const plan = []

      for (const d of sorted) {
        const p = prefixForHosts(d.hosts)
        const size = Math.pow(2, 32 - p)
        if (cursor % size !== 0) cursor += size - (cursor % size)
        if (cursor + size > baseEnd) {
          out.append(errLine('空间不足:' + d.name + ' 需要 /' + p + '(' + size.toLocaleString('en-US') + ' 个地址),基础网段放不下。'))
          return
        }
        const net = cursor
        const bcast = cursor + size - 1
        const first = p >= 31 ? net : net + 1
        const last = p >= 31 ? bcast : bcast - 1
        plan.push({ name: d.name, hosts: d.hosts, prefix: p, net, bcast, first, last })
        rows.push(el('tr', {}, [
          el('td', { class: 'mono', text: d.name }),
          el('td', { class: 'mono', text: String(d.hosts) }),
          el('td', { class: 'td-code', text: '/' + p }),
          el('td', { class: 'mono', text: intToIp(maskOf(p)) }),
          el('td', { class: 'mono', text: intToIp(net) + '/' + p }),
          el('td', { class: 'mono', text: intToIp(first) + ' ~ ' + intToIp(last) }),
        ]))
        cursor += size
      }

      const used = cursor - baseNet
      const free = baseEnd - cursor

      out.append(el('div', { class: 'table-wrap' }, table(
        ['名称', '需求', '前缀', '子网掩码', '网络地址', '可用范围'],
        rows,
      )))
      out.append(resBox([
        resRow('基础网段', intToIp(baseNet) + '/' + base.prefix),
        resRow('已分配', used.toLocaleString('en-US') + ' / ' + baseSize.toLocaleString('en-US') + ' 个地址'),
        resRow('剩余可用', free.toLocaleString('en-US') + ' 个地址'),
        resRow('使用率', (used / baseSize * 100).toFixed(1) + '%'),
      ]))

      const lines = ['基础网段: ' + intToIp(baseNet) + '/' + base.prefix]
      for (const p of plan) {
        lines.push(
          p.name.padEnd(12) + ('/' + p.prefix).padEnd(5) + intToIp(maskOf(p.prefix)).padEnd(17)
          + (intToIp(p.net) + '/' + p.prefix).padEnd(20) + intToIp(p.first) + ' ~ ' + intToIp(p.last)
          + '   (需求 ' + p.hosts + ')'
        )
      }
      lastText = lines.join('\n')
    }

    baseIn.addEventListener('input', render)
    demandTa.addEventListener('input', render)
    render()
  }

  function mountCidr(root) {
    root.append(paneHead('CIDR 合并 / 汇总', '把一串零散网段合并成最小的超网列表。'))

    const ta = el('textarea', {
      class: 'ta', spellcheck: 'false',
      value: '192.168.0.0/25\n192.168.0.128/25\n10.1.0.0/24\n10.1.1.0/24\n172.16.5.0/24',
    })
    const out = el('div', {})
    root.append(fld('每行一个网段', ta, '支持省略前缀(默认 /24)'), out)

    function render() {
      out.textContent = ''
      const list = []
      const bad = []
      for (const line of ta.value.split('\n')) {
        const s = line.trim()
        if (!s) continue
        const c = parseCidr(s)
        if (!c) { bad.push(s); continue }
        list.push(c)
      }
      if (bad.length) out.append(errLine('无法解析:' + bad.join(' / ')))
      if (!list.length) { if (!bad.length) out.append(noteLine('请输入至少一个网段。')); return }

      const merged = mergeCidrs(list)
      const rows = merged.map((c) => el('tr', {}, [
        el('td', { class: 'td-code', text: intToIp(c.net) + '/' + c.prefix }),
        el('td', { class: 'mono', text: intToIp(c.net) }),
        el('td', { class: 'mono', text: intToIp(c.net + Math.pow(2, 32 - c.prefix) - 1) }),
        el('td', { class: 'mono', text: Math.pow(2, 32 - c.prefix).toLocaleString('en-US') }),
      ]))

      out.append(el('div', { class: 'table-wrap' }, table(
        ['合并结果', '网络地址', '广播地址', '地址数'],
        rows,
      )))
      out.append(resBox([
        resRow('输入条数', String(list.length)),
        resRow('合并后条数', String(merged.length)),
      ]))
    }

    ta.addEventListener('input', render)
    render()
  }

  function mountIpv4Conv(root) {
    root.append(paneHead('IPv4 进制转换', '在点分十进制、整数、十六进制、二进制之间互转(自动识别输入格式)。'))

    const input = el('input', {
      class: 'inp', type: 'text', value: '192.168.1.1',
      placeholder: '输入 192.168.1.1 / 3232235777 / 0xC0A80101 / 11000000.10101000.00000001.00000001',
      spellcheck: 'false', autocomplete: 'off',
    })
    const out = el('div', {})
    root.append(fld('输入任意格式', input), out)

    function detect(s) {
      const t = s.trim()
      if (!t) return null
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(t)) {
        const n = ipToInt(t)
        return n === null ? { error: '点分十进制地址超出范围' } : n
      }
      if (/^0x[0-9a-fA-F]{1,8}$/i.test(t)) return parseInt(t, 16) >>> 0
      if (/^\d{1,10}$/.test(t)) {
        const n = Number(t)
        if (n > 4294967295) return { error: '整数值超出 IPv4 范围(0 – 4294967295)' }
        return n >>> 0
      }
      if (/^[01]{8}(\.[01]{8}){3}$/.test(t)) {
        return parseInt(t.split('.').map((x) => parseInt(x, 2)).join(''), 10) >>> 0
      }
      if (/^[01]{32}$/.test(t)) return parseInt(t, 2) >>> 0
      if (/^[0-9a-fA-F]{8}$/.test(t)) return parseInt(t, 16) >>> 0
      return { error: '无法识别输入格式' }
    }

    function render() {
      out.textContent = ''
      const r = detect(input.value)
      if (r === null) return
      if (typeof r === 'object') { out.append(errLine(r.error)); return }
      out.append(resBox([
        resRow('点分十进制', intToIp(r), 'mono accent'),
        resRow('整数', String(r)),
        resRow('十六进制', intToHex(r)),
        resRow('二进制', intToBin(r)),
        resRow('位模式', intToBin(r).replace(/\./g, '')),
      ]))
    }

    input.addEventListener('input', render)
    render()
  }

  function mountIpv6(root) {
    root.append(paneHead('IPv6 压缩 / 展开', '校验 IPv6 地址,给出规范压缩式与完整展开式(支持 :: 与内嵌 IPv4)。'))

    const input = el('input', {
      class: 'inp', type: 'text', value: '2001:db8::1',
      placeholder: '例如 2001:db8::1 或 ::ffff:192.168.1.1',
      spellcheck: 'false', autocomplete: 'off',
    })
    const out = el('div', {})
    root.append(fld('IPv6 地址', input), out)

    function render() {
      out.textContent = ''
      const t = input.value.trim()
      if (!t) return
      const nums = expandIpv6(t)
      if (!nums) { out.append(errLine('不是合法的 IPv6 地址')); return }
      const compressed = ipv6Compress(nums)
      out.append(resBox([
        resRow('规范压缩式', compressed, 'mono accent'),
        resRow('完整展开式', ipv6Full(nums), 'mono'),
        copyRow('复制压缩式', compressed),
        copyRow('复制展开式', ipv6Full(nums)),
        sep('地址属性'),
        resRow('地址类型', ipv6Kind(nums).join('、') || '未归类'),
        resRow('长度', '128 位(8 组 × 16 位)'),
      ]))
    }

    input.addEventListener('input', render)
    render()
  }

  function mountCodec(root, cfg) {
    root.append(paneHead(cfg.title, cfg.desc))

    const ta = el('textarea', { class: 'ta', placeholder: '在此输入内容…', spellcheck: 'false' })
    const out = el('textarea', { class: 'ta', placeholder: '结果显示在这里', readonly: true })
    const err = el('p', { class: 'err', hidden: true })
    const optsHost = el('div', { class: 'chk-row' })
    const encBtn = btn('编码 →', 'btn-primary')
    const decBtn = btn('← 解码', 'btn-ghost')
    const cpBtn = btn('复制结果', 'btn-ghost')

    let readOpts = function () { return {} }
    if (cfg.extra) {
      const fn = cfg.extra(optsHost)
      if (typeof fn === 'function') readOpts = fn
    }

    root.append(fld('输入', ta), cfg.extra ? optsHost : null,
      el('div', { class: 'tool-actions' }, [encBtn, decBtn, cpBtn]),
      fld('输出', out), err)

    function run(which) {
      err.hidden = true
      try {
        out.value = which === 'dec' ? cfg.decode(ta.value, readOpts()) : cfg.encode(ta.value, readOpts())
      } catch (e) {
        out.value = ''
        err.textContent = '处理失败:' + (e && e.message ? e.message : e)
        err.hidden = false
      }
    }

    encBtn.addEventListener('click', () => run('enc'))
    decBtn.addEventListener('click', () => run('dec'))
    cpBtn.addEventListener('click', () => copyText(out.value, cpBtn))
    ta.addEventListener('input', () => run('enc'))
    run('enc')
  }

  function checkbox(host, label, checked) {
    const input = el('input', { type: 'checkbox' })
    input.checked = !!checked
    host.append(el('label', { class: 'chk' }, [input, label]))
    return input
  }

  function mountHash(root) {
    root.append(paneHead('哈希计算', '输入文本,一次算出 MD5 与 SHA-1 / 256 / 384 / 512 摘要。'))

    const ta = el('textarea', { class: 'ta', placeholder: '在此输入要计算哈希的文本…', spellcheck: 'false' })
    const out = el('div', {})
    root.append(fld('输入文本', ta), out)

    const ALGOS = [['MD5', null], ['SHA-1', 'SHA-1'], ['SHA-256', 'SHA-256'], ['SHA-384', 'SHA-384'], ['SHA-512', 'SHA-512']]
    let seq = 0
    let timer = null

    async function render() {
      const my = ++seq
      const text = ta.value
      if (!text) {
        out.textContent = ''
        out.append(noteLine('输入文本后自动计算。'))
        return
      }
      const rows = []
      for (const [label, algo] of ALGOS) {
        if (!algo) { rows.push(copyRow(label, md5(text))); continue }
        if (!hasSubtle) { rows.push(resRow(label, '不可用(需要 https 或 localhost)')); continue }
        let hex
        try {
          hex = await shaHex(algo, text)
        } catch (e) {
          hex = '计算失败'
        }
        rows.push(copyRow(label, hex))
      }
      if (my !== seq) return
      out.textContent = ''
      out.append(resBox(rows))
      if (!hasSubtle) {
        out.append(noteLine('当前页面不是安全上下文(需要 https 或 http://localhost),浏览器不提供 SHA 系列;MD5 是本页本地实现,不受影响。'))
      }
    }

    ta.addEventListener('input', () => {
      clearTimeout(timer)
      timer = setTimeout(render, 160)
    })
    render()
  }

  function fmtTime(sec) {
    return new Date(sec * 1000).toLocaleString('zh-CN', { hour12: false })
  }

  function mountJwt(root) {
    root.append(paneHead('JWT 解码', '拆开 JWT 的 header 与 payload 并格式化,不校验签名。'))

    const ta = el('textarea', { class: 'ta', placeholder: '粘贴 JWT(形如 xxxxx.yyyyy.zzzzz)', spellcheck: 'false' })
    const out = el('div', {})
    root.append(fld('JWT', ta), out,
      noteLine('本工具只在本地用 base64url 解码,不校验签名 —— 解出来的内容不能作为「已通过认证」的依据。'))

    function render() {
      out.textContent = ''
      const raw = ta.value.trim()
      if (!raw) return
      const parts = raw.split('.')
      if (parts.length < 2) { out.append(errLine('不是合法的 JWT:至少需要 header.payload 两段')); return }

      let header, payload
      try { header = JSON.parse(b64urlToStr(parts[0])) }
      catch (e) { out.append(errLine('header 解码失败:' + e.message)); return }
      try { payload = JSON.parse(b64urlToStr(parts[1])) }
      catch (e) { out.append(errLine('payload 解码失败:' + e.message)); return }

      const rows = [
        resRow('算法 alg', header.alg || '(未声明)'),
        resRow('类型 typ', header.typ || '(未声明)'),
      ]

      const timeKeys = ['iat', 'nbf', 'exp']
      const hasTime = timeKeys.some((k) => typeof payload[k] === 'number')
      if (hasTime) {
        rows.push(sep('时间声明'))
        for (const k of timeKeys) {
          if (typeof payload[k] !== 'number') continue
          rows.push(resRow(k, payload[k] + '   ' + fmtTime(payload[k])))
        }
        if (typeof payload.exp === 'number') {
          const expired = Date.now() > payload.exp * 1000
          rows.push(resRow('状态', expired ? '已过期' : '未过期', expired ? 'mono' : 'mono accent'))
        }
      }

      rows.push(sep('Header'))
      rows.push(el('pre', { class: 'json', text: JSON.stringify(header, null, 2) }))
      rows.push(sep('Payload'))
      rows.push(el('pre', { class: 'json', text: JSON.stringify(payload, null, 2) }))
      out.append(resBox(rows))
    }

    ta.addEventListener('input', render)
  }

  function mountRandom(root) {
    root.append(paneHead('UUID 与密码生成', '生成 UUID v4,或按规则生成随机密码。全部使用浏览器的加密级随机数。'))

    const uuidCount = el('input', { class: 'inp', type: 'number', value: '5', min: '1', max: '50' })
    const uuidOut = el('textarea', { class: 'ta', readonly: true, style: 'min-height:96px' })
    const uuidBtn = btn('生成 UUID', 'btn-primary')
    const uuidCp = btn('复制', 'btn-ghost')

    const pwLen = el('input', { class: 'inp', type: 'number', value: '20', min: '4', max: '128' })
    const pwOpts = el('div', { class: 'chk-row' })
    const cUpper = checkbox(pwOpts, '大写 A-Z', true)
    const cLower = checkbox(pwOpts, '小写 a-z', true)
    const cDigit = checkbox(pwOpts, '数字 0-9', true)
    const cSym = checkbox(pwOpts, '符号 !@#$%^&*', true)
    const cNoAmbig = checkbox(pwOpts, '排除易混字符 0O1lI|', false)
    const pwOut = el('textarea', { class: 'ta', readonly: true, style: 'min-height:72px' })
    const pwBtn = btn('生成密码', 'btn-primary')
    const pwCp = btn('复制', 'btn-ghost')

    root.append(
      fld('UUID 数量', uuidCount),
      el('div', { class: 'tool-actions' }, [uuidBtn, uuidCp]),
      fld('UUID v4', uuidOut),
      el('p', { class: 'sub-head', text: '随机密码' }),
      fld('长度', pwLen),
      pwOpts,
      el('div', { class: 'tool-actions' }, [pwBtn, pwCp]),
      fld('密码', pwOut),
    )

    function makeUuids() {
      const n = Math.max(1, Math.min(50, Number(uuidCount.value) || 1))
      const list = []
      for (let i = 0; i < n; i++) list.push(uuidv4())
      uuidOut.value = list.join('\n')
    }

    function makePassword() {
      const len = Math.max(4, Math.min(128, Number(pwLen.value) || 20))
      let sets = []
      if (cUpper.checked) sets.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
      if (cLower.checked) sets.push('abcdefghijklmnopqrstuvwxyz')
      if (cDigit.checked) sets.push('0123456789')
      if (cSym.checked) sets.push('!@#$%^&*()-_=+[]{};:,.?/')
      if (cNoAmbig.checked) sets = sets.map((s) => s.replace(/[0O1lI|]/g, '')).filter((s) => s.length)
      if (!sets.length) { pwOut.value = ''; return }
      pwOut.value = randomPassword(len, sets)
    }

    uuidBtn.addEventListener('click', makeUuids)
    uuidCp.addEventListener('click', () => copyText(uuidOut.value, uuidCp))
    pwBtn.addEventListener('click', makePassword)
    pwCp.addEventListener('click', () => copyText(pwOut.value, pwCp))

    makeUuids()
    makePassword()
  }

  const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA', 'CAA', 'SRV', 'PTR']
  const DNS_TYPE_NAME = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR', 15: 'MX', 16: 'TXT', 28: 'AAAA', 33: 'SRV', 257: 'CAA' }
  const RCODE = { 0: 'NOERROR', 1: 'FORMERR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 4: 'NOTIMP', 5: 'REFUSED' }

  const DOH_ENDPOINTS = [
    { label: 'Cloudflare 1.1.1.1', url: (n, t) => 'https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(n) + '&type=' + t },
    { label: 'Google 8.8.8.8', url: (n, t) => 'https://dns.google/resolve?name=' + encodeURIComponent(n) + '&type=' + t },
    { label: '阿里 DNS 223.5.5.5', url: (n, t) => 'https://dns.alidns.com/resolve?name=' + encodeURIComponent(n) + '&type=' + t },
  ]

  async function dohQuery(name, type) {
    const attempts = DOH_ENDPOINTS.map(async (ep) => {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 6000)
      try {
        const res = await fetch(ep.url(name, type), {
          headers: { accept: 'application/dns-json' },
          signal: ctrl.signal,
        })
        if (!res.ok) throw new Error(ep.label + ' 返回 HTTP ' + res.status)
        return { data: await res.json(), via: ep.label }
      } catch (e) {
        throw (e && e.name === 'AbortError') ? new Error(ep.label + ' 连接超时') : e
      } finally {
        clearTimeout(timer)
      }
    })
    try {
      return await Promise.any(attempts)
    } catch (e) {
      const first = e && e.errors && e.errors[0]
      throw (first instanceof Error) ? first : new Error('三个服务均未返回结果')
    }
  }

  function mountDns(root) {
    root.append(paneHead('DNS 查询', '通过 DNS over HTTPS 查询记录。同时向 Cloudflare、Google、阿里 DNS 发起请求,取最先返回的结果。这是本页唯一需要联网的工具。'))

    const nameIn = el('input', {
      class: 'inp', type: 'text', value: 'example.com',
      placeholder: '例如 example.com', spellcheck: 'false', autocomplete: 'off',
    })
    const typeSel = el('select', { class: 'sel' })
    for (const t of DNS_TYPES) typeSel.append(el('option', { value: t, text: t }))
    const go = btn('查询', 'btn-primary')
    const out = el('div', {})

    root.append(el('div', { class: 'tool-row' }, [
      fld('域名', nameIn, '支持主机名或域名,如 www.example.com'),
      fld('记录类型', typeSel),
    ]), el('div', { class: 'tool-actions' }, [go]), out)

    async function run() {
      const name = nameIn.value.trim()
      out.textContent = ''
      if (!name) return
      go.disabled = true
      go.textContent = '查询中…'
      try {
        const { data, via } = await dohQuery(name, typeSel.value)
        out.append(el('p', { class: 'ok', text: '来源:' + via + '   ·   状态 ' + data.Status + ' ' + (RCODE[data.Status] || '') }))

        const ans = data.Answer || []
        if (!ans.length) {
          out.append(noteLine('没有返回任何记录(域名可能不存在,或没有该类型的记录)。'))
        } else {
          const rows = ans.map((a) => el('tr', {}, [
            el('td', { class: 'mono', text: a.name }),
            el('td', { class: 'td-code', text: DNS_TYPE_NAME[a.type] || String(a.type) }),
            el('td', { class: 'mono', text: String(a.TTL) }),
            el('td', { class: 'mono', text: a.data }),
          ]))
          out.append(el('div', { class: 'table-wrap' }, table(['名称', '类型', 'TTL', '数据'], rows)))
        }

        const auth = data.Authority || []
        if (auth.length) {
          out.append(el('p', { class: 'sub-head', text: 'Authority 区' }))
          const rows = auth.map((a) => el('tr', {}, [
            el('td', { class: 'mono', text: a.name }),
            el('td', { class: 'td-code', text: DNS_TYPE_NAME[a.type] || String(a.type) }),
            el('td', { class: 'mono', text: String(a.TTL) }),
            el('td', { class: 'mono', text: a.data }),
          ]))
          out.append(el('div', { class: 'table-wrap' }, table(['名称', '类型', 'TTL', '数据'], rows)))
        }
      } catch (e) {
        out.append(errLine('查询失败:' + (e && e.message ? e.message : e) + ' —— Cloudflare / Google / 阿里 DNS 都没返回结果,可能是网络不通或被拦截。'))
      } finally {
        go.disabled = false
        go.textContent = '查询'
      }
    }

    go.addEventListener('click', run)
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') run() })
  }

  function mountMac(root) {
    root.append(paneHead('MAC 地址格式转换', '在冒号、横线、Cisco 点分三种常见写法之间互转。'))

    const input = el('input', {
      class: 'inp', type: 'text', value: 'AA-BB-CC-DD-EE-FF',
      placeholder: '例如 AA:BB:CC:DD:EE:FF / aa-bb-cc-dd-ee-ff / aabb.ccdd.eeff',
      spellcheck: 'false', autocomplete: 'off',
    })
    const out = el('div', {})
    root.append(fld('MAC 地址', input), out)

    function render() {
      out.textContent = ''
      const raw = input.value.trim()
      if (!raw) return
      const hex = raw.replace(/[^0-9a-fA-F]/g, '').toLowerCase()
      if (hex.length !== 12) {
        out.append(errLine('MAC 地址应为 12 位十六进制(当前 ' + hex.length + ' 位)'))
        return
      }
      const pairs = hex.match(/../g)
      const colon = pairs.join(':')
      const upper = pairs.join(':').toUpperCase()
      const hyphen = pairs.join('-').toUpperCase()
      const cisco = pairs.slice(0, 2).join('') + '.' + pairs.slice(2, 4).join('') + '.' + pairs.slice(4, 6).join('')
      out.append(resBox([
        copyRow('冒号小写', colon),
        copyRow('冒号大写', upper),
        copyRow('横线大写', hyphen),
        copyRow('Cisco 点分', cisco),
      ]))
      const firstByte = parseInt(pairs[0], 16)
      out.append(resBox([
        sep('地址属性'),
        resRow('单播 / 组播', (firstByte & 1) ? '组播 (multicast)' : '单播 (unicast)'),
        resRow('全局 / 本地', (firstByte & 2) ? '本地管理 (locally administered)' : '全球唯一 (OUI 分配)'),
      ]))
    }

    input.addEventListener('input', render)
    render()
  }

  function mountPorts(root) {
    root.append(paneHead('端口速查', '常用 TCP / UDP 端口与协议说明,输入关键字过滤。'))

    const q = el('input', { class: 'inp', type: 'search', placeholder: '搜索端口 / 服务名 / 说明,例如 3306、mysql、远程' })
    const tbody = el('tbody')
    const count = el('p', { class: 'fld-hint' })
    const wrap = el('div', { class: 'table-wrap' }, table(
      ['端口', '协议', '服务', '说明', '分类'], tbody,
    ))
    root.append(fld('过滤', q), count, wrap)

    function render() {
      const k = q.value.trim().toLowerCase()
      tbody.textContent = ''
      let n = 0
      for (const [port, proto, svc, desc, group] of PORTS) {
        const hay = (port + ' ' + proto + ' ' + svc + ' ' + desc + ' ' + group).toLowerCase()
        if (k && hay.indexOf(k) === -1) continue
        n++
        tbody.append(el('tr', {}, [
          el('td', { class: 'td-code', text: port }),
          el('td', { class: 'mono', text: proto }),
          el('td', { class: 'mono', text: svc }),
          el('td', { text: desc }),
          el('td', { class: 'mono', text: group }),
        ]))
      }
      count.textContent = '共 ' + n + ' 条'
    }

    q.addEventListener('input', render)
    render()
  }

  function mountStatus(root) {
    root.append(paneHead('HTTP 状态码速查', '1xx–5xx 状态码与中文说明,输入关键字过滤。'))

    const q = el('input', { class: 'inp', type: 'search', placeholder: '搜索状态码 / 英文名 / 说明,例如 404、gateway、超时' })
    const tbody = el('tbody')
    const count = el('p', { class: 'fld-hint' })
    const wrap = el('div', { class: 'table-wrap' }, table(
      ['状态码', '英文名', '说明', '分类'], tbody,
    ))
    root.append(fld('过滤', q), count, wrap)

    function render() {
      const k = q.value.trim().toLowerCase()
      tbody.textContent = ''
      let n = 0
      for (const [code, name, zh, group] of CODES) {
        const hay = (code + ' ' + name + ' ' + zh + ' ' + group).toLowerCase()
        if (k && hay.indexOf(k) === -1) continue
        n++
        tbody.append(el('tr', {}, [
          el('td', { class: 'td-code', text: code }),
          el('td', { class: 'mono', text: name }),
          el('td', { text: zh }),
          el('td', { class: 'mono', text: group }),
        ]))
      }
      count.textContent = '共 ' + n + ' 条'
    }

    q.addEventListener('input', render)
    render()
  }

  /* ==================== 工具注册表 ==================== */

  const GROUPS = [
    { id: 'A', name: '子网 / IP 计算' },
    { id: 'B', name: '编码 / 加解密' },
    { id: 'C', name: '查询 / 速查' },
  ]

  const TOOLS = [
    { id: 'subnet', group: 'A', title: '子网计算器', mount: mountSubnet },
    { id: 'vlsm', group: 'A', title: 'VLSM 子网划分', mount: mountVlsm },
    { id: 'cidr', group: 'A', title: 'CIDR 合并汇总', mount: mountCidr },
    { id: 'ipv4-conv', group: 'A', title: 'IPv4 进制转换', mount: mountIpv4Conv },
    { id: 'ipv6', group: 'A', title: 'IPv6 压缩 / 展开', mount: mountIpv6 },
    {
      id: 'base64', group: 'B', title: 'Base64 编解码',
      mount: (root) => {
        let chk
        mountCodec(root, {
          title: 'Base64 编解码',
          desc: '文本与 Base64 互转,支持中文与 URL-safe 变体。',
          extra: (host) => { chk = checkbox(host, 'URL-safe(+/ 换成 -_,去掉 = 补位)', false); return () => ({ urlSafe: chk.checked }) },
          encode: (t, o) => b64encode(t, o.urlSafe),
          decode: (t, o) => b64decode(t, o.urlSafe),
        })
      },
    },
    {
      id: 'url', group: 'B', title: 'URL 编解码',
      mount: (root) => mountCodec(root, {
        title: 'URL 编解码',
        desc: '对 URL 组件做百分号编码 / 解码,解码时把 + 视为空格。',
        encode: (t) => encodeURIComponent(t),
        decode: (t) => decodeURIComponent(t.replace(/\+/g, ' ')),
      }),
    },
    {
      id: 'hex', group: 'B', title: 'Hex 编解码',
      mount: (root) => mountCodec(root, {
        title: 'Hex 编解码',
        desc: '文本与十六进制字节串互转(UTF-8)。',
        encode: (t) => Array.from(new TextEncoder().encode(t)).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' '),
        decode: (t) => {
          const clean = t.replace(/[^0-9a-fA-F]/g, '')
          if (clean.length % 2) throw new Error('十六进制位数必须是偶数')
          const bytes = new Uint8Array(clean.length / 2)
          for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
          return new TextDecoder().decode(bytes)
        },
      }),
    },
    { id: 'hash', group: 'B', title: '哈希计算', mount: mountHash },
    { id: 'jwt', group: 'B', title: 'JWT 解码', mount: mountJwt },
    { id: 'random', group: 'B', title: 'UUID / 密码生成', mount: mountRandom },
    { id: 'dns', group: 'C', title: 'DNS 查询', mount: mountDns },
    { id: 'mac', group: 'C', title: 'MAC 地址转换', mount: mountMac },
    { id: 'ports', group: 'C', title: '端口速查表', mount: mountPorts },
    { id: 'status', group: 'C', title: 'HTTP 状态码速查', mount: mountStatus },
  ]

  /* ==================== 静态数据 ==================== */

  /* 常用端口 —— 每条:[端口, 协议, 服务名, 说明, 分类] */
  const PORTS = [
    ['20', 'TCP', 'FTP-DATA', 'FTP 数据传输', '文件与目录'],
    ['21', 'TCP', 'FTP', 'FTP 控制', '文件与目录'],
    ['22', 'TCP', 'SSH', '安全远程登录 / SFTP / SCP', '远程访问'],
    ['23', 'TCP', 'Telnet', '明文远程登录(不推荐)', '远程访问'],
    ['25', 'TCP', 'SMTP', '邮件发送', '邮件'],
    ['53', 'UDP/TCP', 'DNS', '域名解析', '常用服务'],
    ['67', 'UDP', 'DHCP-Server', 'DHCP 服务端', '常用服务'],
    ['68', 'UDP', 'DHCP-Client', 'DHCP 客户端', '常用服务'],
    ['69', 'UDP', 'TFTP', '简单文件传输', '文件与目录'],
    ['80', 'TCP', 'HTTP', '网页服务', '常用服务'],
    ['88', 'UDP/TCP', 'Kerberos', '域认证', '远程访问'],
    ['110', 'TCP', 'POP3', '邮件接收(旧)', '邮件'],
    ['111', 'TCP/UDP', 'RPCbind', 'NFS 端口映射', '文件与目录'],
    ['119', 'TCP', 'NNTP', '新闻组', '其他'],
    ['123', 'UDP', 'NTP', '网络时间同步', '常用服务'],
    ['135', 'TCP', 'MS-RPC', 'Windows RPC 端点映射', '远程访问'],
    ['137', 'UDP', 'NetBIOS-NS', 'NetBIOS 名称服务', '文件与目录'],
    ['138', 'UDP', 'NetBIOS-DGM', 'NetBIOS 数据报', '文件与目录'],
    ['139', 'TCP', 'NetBIOS-SSN', 'NetBIOS 会话', '文件与目录'],
    ['143', 'TCP', 'IMAP', '邮件接收', '邮件'],
    ['161', 'UDP', 'SNMP', '简单网络管理', '常用服务'],
    ['162', 'UDP', 'SNMP-Trap', 'SNMP 告警上报', '常用服务'],
    ['179', 'TCP', 'BGP', '边界网关路由协议', '常用服务'],
    ['389', 'TCP/UDP', 'LDAP', '目录服务', '远程访问'],
    ['443', 'TCP', 'HTTPS', '加密网页服务', '常用服务'],
    ['445', 'TCP', 'SMB', 'Windows 文件共享', '文件与目录'],
    ['465', 'TCP', 'SMTPS', '加密邮件发送', '邮件'],
    ['500', 'UDP', 'IKE', 'IPSec 密钥协商', '常用服务'],
    ['514', 'UDP', 'Syslog', '系统日志', '常用服务'],
    ['515', 'TCP', 'LPD/LPR', 'Unix 打印', '其他'],
    ['520', 'UDP', 'RIP', '路由信息协议', '常用服务'],
    ['587', 'TCP', 'SMTP-Submission', '邮件提交', '邮件'],
    ['636', 'TCP', 'LDAPS', '加密目录服务', '远程访问'],
    ['873', 'TCP', 'rsync', '文件同步', '文件与目录'],
    ['990', 'TCP', 'FTPS', '加密 FTP 控制', '文件与目录'],
    ['993', 'TCP', 'IMAPS', '加密邮件接收', '邮件'],
    ['995', 'TCP', 'POP3S', '加密邮件接收', '邮件'],
    ['1080', 'TCP', 'SOCKS', 'SOCKS 代理', '其他'],
    ['1194', 'UDP', 'OpenVPN', 'OpenVPN 隧道', '远程访问'],
    ['1433', 'TCP', 'MSSQL', 'Microsoft SQL Server', '数据库'],
    ['1521', 'TCP', 'Oracle', 'Oracle 数据库', '数据库'],
    ['1701', 'UDP', 'L2TP', 'L2TP VPN 隧道', '远程访问'],
    ['1723', 'TCP', 'PPTP', 'PPTP VPN(旧)', '远程访问'],
    ['1812', 'UDP', 'RADIUS', '认证授权', '远程访问'],
    ['1813', 'UDP', 'RADIUS-Acct', '计费', '远程访问'],
    ['1883', 'TCP', 'MQTT', '物联网消息', '消息与流媒体'],
    ['2049', 'TCP/UDP', 'NFS', '网络文件系统', '文件与目录'],
    ['3260', 'TCP', 'iSCSI', 'IP 存储网络', '文件与目录'],
    ['3306', 'TCP', 'MySQL', 'MySQL / MariaDB', '数据库'],
    ['3389', 'TCP/UDP', 'RDP', 'Windows 远程桌面', '远程访问'],
    ['3478', 'UDP/TCP', 'STUN/TURN', 'NAT 穿透', '消息与流媒体'],
    ['4500', 'UDP', 'IKE-NAT-T', 'IPSec NAT 穿透', '常用服务'],
    ['5060', 'UDP/TCP', 'SIP', 'VoIP 信令', '消息与流媒体'],
    ['5061', 'TCP', 'SIP-TLS', '加密 VoIP 信令', '消息与流媒体'],
    ['5222', 'TCP', 'XMPP', '即时消息', '消息与流媒体'],
    ['5353', 'UDP', 'mDNS', '多播 DNS / Bonjour', '常用服务'],
    ['5432', 'TCP', 'PostgreSQL', 'PostgreSQL 数据库', '数据库'],
    ['5601', 'TCP', 'Kibana', '日志可视化', '其他'],
    ['5672', 'TCP', 'AMQP', 'RabbitMQ 消息队列', '消息与流媒体'],
    ['5900', 'TCP', 'VNC', '远程桌面', '远程访问'],
    ['5938', 'TCP/UDP', 'TeamViewer', '远程协助', '远程访问'],
    ['6379', 'TCP', 'Redis', 'Redis 缓存', '数据库'],
    ['6443', 'TCP', 'Kubernetes-API', 'K8s API Server', '其他'],
    ['8080', 'TCP', 'HTTP-Alt', '备用网页端口 / Tomcat', '常用服务'],
    ['8443', 'TCP', 'HTTPS-Alt', '备用加密网页端口', '常用服务'],
    ['8883', 'TCP', 'MQTT-TLS', '加密物联网消息', '消息与流媒体'],
    ['8888', 'TCP', 'HTTP-Alt', '常见备用端口 / Jupyter', '其他'],
    ['9092', 'TCP', 'Kafka', 'Kafka 消息', '消息与流媒体'],
    ['9200', 'TCP', 'Elasticsearch', 'Elasticsearch HTTP', '数据库'],
    ['9300', 'TCP', 'Elasticsearch-Node', 'ES 集群内部通信', '数据库'],
    ['10050', 'TCP', 'Zabbix-Agent', 'Zabbix 监控代理', '常用服务'],
    ['10051', 'TCP', 'Zabbix-Server', 'Zabbix 服务端', '常用服务'],
    ['11211', 'TCP/UDP', 'Memcached', '内存缓存', '数据库'],
    ['27017', 'TCP', 'MongoDB', 'MongoDB 数据库', '数据库'],
  ]

  /* HTTP 状态码 —— 每条:[状态码, 英文名, 说明, 分类] */
  const CODES = [
    ['100', 'Continue', '继续发送请求体', '1xx 信息'],
    ['101', 'Switching Protocols', '切换协议(如升级 WebSocket)', '1xx 信息'],
    ['102', 'Processing', '处理中(WebDAV)', '1xx 信息'],
    ['103', 'Early Hints', '预加载提示', '1xx 信息'],
    ['200', 'OK', '请求成功', '2xx 成功'],
    ['201', 'Created', '资源已创建', '2xx 成功'],
    ['202', 'Accepted', '请求已接受,尚未处理完', '2xx 成功'],
    ['203', 'Non-Authoritative Information', '返回的是非权威信息', '2xx 成功'],
    ['204', 'No Content', '成功但无返回内容', '2xx 成功'],
    ['205', 'Reset Content', '要求重置视图', '2xx 成功'],
    ['206', 'Partial Content', '范围请求,返回部分内容', '2xx 成功'],
    ['207', 'Multi-Status', '多状态(WebDAV)', '2xx 成功'],
    ['208', 'Already Reported', '已报告过(WebDAV)', '2xx 成功'],
    ['226', 'IM Used', '已应用实例操作', '2xx 成功'],
    ['300', 'Multiple Choices', '多种选择', '3xx 重定向'],
    ['301', 'Moved Permanently', '永久重定向', '3xx 重定向'],
    ['302', 'Found', '临时重定向', '3xx 重定向'],
    ['303', 'See Other', '改用 GET 访问另一个地址', '3xx 重定向'],
    ['304', 'Not Modified', '资源未修改,走缓存', '3xx 重定向'],
    ['305', 'Use Proxy', '需通过代理访问(已废弃)', '3xx 重定向'],
    ['307', 'Temporary Redirect', '临时重定向,保持原方法', '3xx 重定向'],
    ['308', 'Permanent Redirect', '永久重定向,保持原方法', '3xx 重定向'],
    ['400', 'Bad Request', '请求语法错误', '4xx 客户端错误'],
    ['401', 'Unauthorized', '未认证,需要登录', '4xx 客户端错误'],
    ['402', 'Payment Required', '需要付费(预留)', '4xx 客户端错误'],
    ['403', 'Forbidden', '已认证但无权限', '4xx 客户端错误'],
    ['404', 'Not Found', '资源不存在', '4xx 客户端错误'],
    ['405', 'Method Not Allowed', '请求方法不被允许', '4xx 客户端错误'],
    ['406', 'Not Acceptable', '无法提供符合 Accept 的内容', '4xx 客户端错误'],
    ['407', 'Proxy Authentication Required', '需要代理认证', '4xx 客户端错误'],
    ['408', 'Request Timeout', '请求超时', '4xx 客户端错误'],
    ['409', 'Conflict', '请求与当前资源状态冲突', '4xx 客户端错误'],
    ['410', 'Gone', '资源已被永久删除', '4xx 客户端错误'],
    ['411', 'Length Required', '必须提供 Content-Length', '4xx 客户端错误'],
    ['412', 'Precondition Failed', '前置条件不满足', '4xx 客户端错误'],
    ['413', 'Payload Too Large', '请求体过大', '4xx 客户端错误'],
    ['414', 'URI Too Long', 'URI 过长', '4xx 客户端错误'],
    ['415', 'Unsupported Media Type', '媒体类型不支持', '4xx 客户端错误'],
    ['416', 'Range Not Satisfiable', '请求范围无法满足', '4xx 客户端错误'],
    ['417', 'Expectation Failed', 'Expect 头无法满足', '4xx 客户端错误'],
    ['418', "I'm a teapot", '我是茶壶(愚人节彩蛋)', '4xx 客户端错误'],
    ['421', 'Misdirected Request', '请求被错误路由', '4xx 客户端错误'],
    ['422', 'Unprocessable Entity', '语义错误,无法处理', '4xx 客户端错误'],
    ['423', 'Locked', '资源被锁定(WebDAV)', '4xx 客户端错误'],
    ['424', 'Failed Dependency', '依赖的请求失败', '4xx 客户端错误'],
    ['425', 'Too Early', '过早请求,可能被重放', '4xx 客户端错误'],
    ['426', 'Upgrade Required', '需要升级协议', '4xx 客户端错误'],
    ['428', 'Precondition Required', '要求带前置条件', '4xx 客户端错误'],
    ['429', 'Too Many Requests', '请求过于频繁,被限流', '4xx 客户端错误'],
    ['431', 'Request Header Fields Too Large', '请求头过大', '4xx 客户端错误'],
    ['451', 'Unavailable For Legal Reasons', '因法律原因不可用', '4xx 客户端错误'],
    ['500', 'Internal Server Error', '服务器内部错误', '5xx 服务端错误'],
    ['501', 'Not Implemented', '功能未实现', '5xx 服务端错误'],
    ['502', 'Bad Gateway', '网关收到无效响应', '5xx 服务端错误'],
    ['503', 'Service Unavailable', '服务不可用(过载或维护)', '5xx 服务端错误'],
    ['504', 'Gateway Timeout', '网关等待上游超时', '5xx 服务端错误'],
    ['505', 'HTTP Version Not Supported', 'HTTP 版本不支持', '5xx 服务端错误'],
    ['506', 'Variant Also Negotiates', '内容协商配置错误', '5xx 服务端错误'],
    ['507', 'Insufficient Storage', '存储空间不足', '5xx 服务端错误'],
    ['508', 'Loop Detected', '检测到循环(WebDAV)', '5xx 服务端错误'],
    ['510', 'Not Extended', '需要扩展请求', '5xx 服务端错误'],
    ['511', 'Network Authentication Required', '需要网络认证(如门户登录)', '5xx 服务端错误'],
  ]

  /* ==================== 侧栏与路由 ==================== */

  function boot() {
    const side = document.getElementById('tool-side')
    const panes = document.getElementById('tool-panes')
    if (!side || !panes) return

    const links = {}
    for (const g of GROUPS) {
      const items = TOOLS.filter((t) => t.group === g.id)
      if (!items.length) continue
      const ul = el('ul', {}, items.map((t) => {
        const a = el('a', { class: 'tool-link', href: '#' + t.id, text: t.title })
        links[t.id] = a
        return el('li', {}, a)
      }))
      side.append(el('div', { class: 'tool-group' }, [
        el('p', { class: 'tool-group-name', text: g.name }),
        ul,
      ]))
    }

    const paneEls = {}
    const mounted = {}
    for (const t of TOOLS) {
      const pane = el('section', { class: 'tool-pane', id: 'pane-' + t.id, hidden: true })
      paneEls[t.id] = pane
      panes.append(pane)
    }

    function show(id) {
      let tool = TOOLS.find((t) => t.id === id)
      if (!tool) tool = TOOLS[0]

      for (const t of TOOLS) {
        const on = t.id === tool.id
        paneEls[t.id].hidden = !on
        links[t.id].classList.toggle('is-active', on)
        if (on) links[t.id].setAttribute('aria-current', 'true')
        else links[t.id].removeAttribute('aria-current')
      }
      if (!mounted[tool.id]) {
        tool.mount(paneEls[tool.id])
        mounted[tool.id] = true
      }
      document.title = tool.title + ' · 工具箱 · JieMoo.dev'
      if (location.hash !== '#' + tool.id) {
        try {
          history.replaceState(null, '', '#' + tool.id)
        } catch (e) { /* file:// 下可能被拒,忽略 */ }
      }
    }

    function applyHash() {
      show((location.hash || '').replace(/^#/, ''))
    }

    window.addEventListener('hashchange', applyHash)
    applyHash()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot)
  } else {
    boot()
  }
})()
