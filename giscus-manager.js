/* ============================================================
   JieMoo.dev — Giscus 管理器
   ------------------------------------------------------------
   只负责 Giscus 的生命周期,不碰页面 UI:
   - 首次初始化(插入官方 client.js 与 iframe)
   - 切换 Discussion(postMessage setConfig,全程只有一个 iframe)
   - 加载超时 / 脚本失败的回调
   - 重试(清掉旧 iframe 后重建一个)
   - 配置缺失时直接拒绝,不插入外部脚本
   ============================================================ */
(function (root) {
  'use strict'

  const ORIGIN = 'https://giscus.app'
  const SCRIPT_SRC = `${ORIGIN}/client.js`
  const IFRAME_SELECTOR = 'iframe.giscus-frame'
  const READY_TIMEOUT = 12000
  const SWITCH_DELAY = 120

  const ERR = {
    CONFIG: 'GISCUS_CONFIG_UNSET',
    SCRIPT: 'GISCUS_SCRIPT_ERROR',
    TIMEOUT: 'GISCUS_TIMEOUT'
  }

  function isValidConfig (config) {
    if (!config || typeof config !== 'object') return false
    if (!config.repo || !config.repoId || !config.categoryId) return false
    if (!/^R_/.test(String(config.repoId))) return false
    if (!/^DIC_/.test(String(config.categoryId))) return false
    const categories = Array.isArray(config.categories) ? config.categories : []
    if (!categories.length) return false
    return categories.every((item) => item && Number(item.discussion) > 0)
  }

  function createGiscus (mountEl, config, handlers) {
    const options = handlers || {}
    const onReady = typeof options.onReady === 'function' ? options.onReady : function () {}
    const onError = typeof options.onError === 'function' ? options.onError : function () {}

    let script = null
    let iframe = null
    let ready = false
    let sentTerm = null
    let wantedTerm = null
    let sentTheme = null
    let wantedTheme = null
    let readyTimer = null
    let switchTimer = null
    let observer = null
    let destroyed = false

    function resolveIframe () {
      if (!iframe) iframe = mountEl.querySelector(IFRAME_SELECTOR)
      return iframe
    }

    /* term / theme 合并成一次 setConfig;值没变就不发,避免无谓重载 */
    function postConfig (term, theme) {
      const frame = resolveIframe()
      if (!frame || !frame.contentWindow) {
        if (term != null) wantedTerm = term
        if (theme) wantedTheme = theme
        return
      }

      const patch = {}
      // mapping="number" 时 giscus 查询用的是 setConfig.number;
      // term 一并带上,兼容可能存在的 specific/term 映射
      if (term != null && String(term) !== String(sentTerm)) {
        patch.number = Number(term)
        patch.term = String(term)
        sentTerm = term
      }
      if (theme && theme !== sentTheme) {
        patch.theme = theme
        sentTheme = theme
      }
      if (!Object.keys(patch).length) return
      frame.contentWindow.postMessage({ giscus: { setConfig: patch } }, ORIGIN)
    }

    function fail (reason) {
      if (destroyed || ready) return
      if (readyTimer) {
        clearTimeout(readyTimer)
        readyTimer = null
      }
      onError(reason)
    }

    function handleMessage (event) {
      if (event.origin !== ORIGIN) return
      const data = event.data
      if (!data || typeof data !== 'object' || !data.giscus) return
      if (destroyed || ready) return

      ready = true
      if (readyTimer) {
        clearTimeout(readyTimer)
        readyTimer = null
      }
      onReady()
      if (wantedTerm != null || wantedTheme) {
        const term = wantedTerm
        const theme = wantedTheme
        wantedTerm = null
        wantedTheme = null
        postConfig(term, theme)
      }
    }

    function watchIframe () {
      if (resolveIframe() || destroyed) return
      if (typeof MutationObserver !== 'function') return
      observer = new MutationObserver(function () {
        if (resolveIframe() && observer) {
          observer.disconnect()
          observer = null
        }
      })
      observer.observe(mountEl, { childList: true, subtree: true })
    }

    function mount (term, theme) {
      if (destroyed) return
      if (script) {
        wantedTerm = term
        if (theme) wantedTheme = theme
        if (ready) postConfig(term, theme)
        return
      }
      if (!isValidConfig(config)) {
        fail(ERR.CONFIG)
        return
      }

      const useTheme = theme || config.theme || 'transparent_dark'
      wantedTerm = term
      script = document.createElement('script')
      script.src = SCRIPT_SRC
      script.async = true
      script.crossOrigin = 'anonymous'
      script.dataset.repo = config.repo
      script.dataset.repoId = config.repoId
      script.dataset.category = config.category || ''
      script.dataset.categoryId = config.categoryId
      script.dataset.mapping = 'number'
      script.dataset.term = String(term)
      script.dataset.strict = '0'
      script.dataset.reactionsEnabled = '1'
      script.dataset.emitMetadata = '0'
      script.dataset.inputPosition = config.inputPosition || 'bottom'
      script.dataset.theme = useTheme
      script.dataset.lang = config.lang || 'zh-CN'
      script.dataset.loading = 'lazy'
      script.onerror = function () {
        fail(ERR.SCRIPT)
      }
      script.onload = function () {
        if (destroyed || ready) return
        watchIframe()
      }

      sentTerm = term
      sentTheme = useTheme
      mountEl.appendChild(script)

      readyTimer = setTimeout(function () {
        fail(ERR.TIMEOUT)
      }, READY_TIMEOUT)
    }

    /* 切换分类:未初始化则初始化,已初始化则只更新 term。
       120ms 内的连续点击只发最后一次,避免闪到中间态。 */
    function setTerm (term, theme) {
      if (destroyed) return
      if (!script) {
        mount(term, theme)
        return
      }
      wantedTerm = term
      if (theme) wantedTheme = theme
      if (!ready) return
      if (switchTimer) clearTimeout(switchTimer)
      switchTimer = setTimeout(function () {
        switchTimer = null
        const nextTerm = wantedTerm
        const nextTheme = wantedTheme
        wantedTerm = null
        wantedTheme = null
        postConfig(nextTerm, nextTheme)
      }, SWITCH_DELAY)
    }

    function clearDom () {
      if (readyTimer) {
        clearTimeout(readyTimer)
        readyTimer = null
      }
      if (switchTimer) {
        clearTimeout(switchTimer)
        switchTimer = null
      }
      if (observer) {
        observer.disconnect()
        observer = null
      }
      if (script && script.parentNode) script.parentNode.removeChild(script)
      script = null
      iframe = null
      const frames = mountEl.querySelectorAll(IFRAME_SELECTOR)
      for (const frame of frames) frame.remove()
      ready = false
      sentTerm = null
      wantedTerm = null
      sentTheme = null
      wantedTheme = null
    }

    function reload () {
      if (destroyed) return
      const lastTerm = sentTerm != null ? sentTerm : wantedTerm
      const lastTheme = sentTheme || wantedTheme
      clearDom()
      if (lastTerm != null) mount(lastTerm, lastTheme)
    }

    function destroy () {
      destroyed = true
      clearDom()
      root.removeEventListener('message', handleMessage)
    }

    root.addEventListener('message', handleMessage)

    return {
      setTerm,
      reload,
      destroy,
      isReady: function () {
        return ready
      }
    }
  }

  root.GiscusManager = {
    create: createGiscus,
    isValidConfig,
    ERR,
    ORIGIN
  }
})(window)
