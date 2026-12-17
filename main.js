'use strict'

const SVG_NS = 'http://www.w3.org/2000/svg'

const MATERIALS = [
  { id: 'adaptive', name: '自适应微光', desc: '贴合当前纸张与强调色' },
  { id: 'crystal', name: '清透水晶', desc: '高饱和通透折射光学玻璃' },
  { id: 'glacier', name: '冰川晴蓝', desc: '冷冽清澄的苹果天青雾感' },
  { id: 'obsidian', name: '黑曜烟晶', desc: '深邃低反光的烟熏晶体质感' }
]

const MATERIAL_SET = new Set(MATERIALS.map((item) => item.id))

const GLINT_SELECTOR =
  '.shelf-toolbar, .shelf-continue, .selection-popover, .drawer-right.is-floating'

function defaultConfig(isAndroid) {
  return {
    material: 'adaptive',
    blur: isAndroid ? 16 : 22,
    translucency: 62,
    specular: 75,
    ambient: true,
    paperGlass: false,
    pointerGlint: !isAndroid,
    reducedTransparency: false
  }
}

function clampInt(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

function normalizeConfig(raw, isAndroid) {
  const base = defaultConfig(isAndroid)
  const src = raw && typeof raw === 'object' ? raw : {}
  const maxBlur = isAndroid ? 24 : 36
  return {
    material: MATERIAL_SET.has(src.material) ? src.material : base.material,
    blur: clampInt(src.blur, base.blur, 8, maxBlur),
    translucency: clampInt(src.translucency, base.translucency, 0, 100),
    specular: clampInt(src.specular, base.specular, 0, 100),
    ambient: typeof src.ambient === 'boolean' ? src.ambient : base.ambient,
    paperGlass: typeof src.paperGlass === 'boolean' ? src.paperGlass : base.paperGlass,
    pointerGlint: isAndroid
      ? false
      : (typeof src.pointerGlint === 'boolean' ? src.pointerGlint : base.pointerGlint),
    reducedTransparency:
      typeof src.reducedTransparency === 'boolean'
        ? src.reducedTransparency
        : base.reducedTransparency
  }
}

function sameConfig(a, b) {
  return (
    a.material === b.material &&
    a.blur === b.blur &&
    a.translucency === b.translucency &&
    a.specular === b.specular &&
    a.ambient === b.ambient &&
    a.paperGlass === b.paperGlass &&
    a.pointerGlint === b.pointerGlint &&
    a.reducedTransparency === b.reducedTransparency
  )
}

function createEl(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function createSvgIcon(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', '15')
  svg.setAttribute('height', '15')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.8')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')

  const add = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    svg.appendChild(el)
  }

  if (kind === 'layers') {
    add('polygon', { points: '12 2 2 7 12 12 22 7 12 2' })
    add('polyline', { points: '2 17 12 22 22 17' })
    add('polyline', { points: '2 12 12 17 22 12' })
  } else if (kind === 'sliders') {
    add('line', { x1: '4', y1: '21', x2: '4', y2: '14' })
    add('line', { x1: '4', y1: '10', x2: '4', y2: '3' })
    add('line', { x1: '12', y1: '21', x2: '12', y2: '12' })
    add('line', { x1: '12', y1: '8', x2: '12', y2: '3' })
    add('line', { x1: '20', y1: '21', x2: '20', y2: '16' })
    add('line', { x1: '20', y1: '12', x2: '20', y2: '3' })
    add('line', { x1: '1', y1: '14', x2: '7', y2: '14' })
    add('line', { x1: '9', y1: '8', x2: '15', y2: '8' })
    add('line', { x1: '17', y1: '16', x2: '23', y2: '16' })
  } else if (kind === 'shield') {
    add('path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' })
  } else if (kind === 'sparkles') {
    add('path', { d: 'm12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z' })
  }
  return svg
}

function createPluginRuntime(ctx, initialRaw) {
  const isAndroid = ctx.platform === 'android'
  const root = document.documentElement
  const panels = new Set()
  const glintTargets = new Set()

  let saved = normalizeConfig(initialRaw, isAndroid)
  let draft = { ...saved }
  let active = true
  let saving = false
  let rafId = 0
  let applyRafId = 0
  let pendingMove = null

  const mqReducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null
  const mqReducedTransparency =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-transparency: reduce)')
      : null

  function clearGlintVars() {
    for (const el of glintTargets) {
      if (el && el.style) {
        el.style.removeProperty('--mblg-gx')
        el.style.removeProperty('--mblg-gy')
      }
    }
    glintTargets.clear()
  }

  function setAttrIfChanged(name, value) {
    if (root.getAttribute(name) !== value) {
      root.setAttribute(name, value)
    }
  }

  function setVarIfChanged(name, value) {
    if (root.style.getPropertyValue(name) !== value) {
      root.style.setProperty(name, value)
    }
  }

  function cancelScheduledApply() {
    if (applyRafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(applyRafId)
      applyRafId = 0
    }
  }

  function applyConfig(cfg) {
    cancelScheduledApply()
    if (!active || !root) return
    const osReduceTransparency = Boolean(mqReducedTransparency?.matches)
    const effectiveReducedTransparency = cfg.reducedTransparency || osReduceTransparency
    const effectiveBlur = effectiveReducedTransparency ? 0 : cfg.blur
    const floatBlur = Math.min(40, Math.round(effectiveBlur * 1.25))
    const subtleBlur = Math.max(6, Math.round(effectiveBlur * 0.65))

    setAttrIfChanged('data-mblg', '1')
    setAttrIfChanged('data-mblg-platform', ctx.platform || 'windows')
    setAttrIfChanged('data-mblg-material', cfg.material)
    setAttrIfChanged('data-mblg-ambient', String(cfg.ambient))
    setAttrIfChanged('data-mblg-paper-glass', String(cfg.paperGlass))
    setAttrIfChanged(
      'data-mblg-glint',
      String(!isAndroid && cfg.pointerGlint && !effectiveReducedTransparency && !mqReducedMotion?.matches)
    )
    setAttrIfChanged('data-mblg-reduced-transparency', String(effectiveReducedTransparency))

    setVarIfChanged('--mblg-blur', `${effectiveBlur}px`)
    setVarIfChanged('--mblg-blur-float', `${floatBlur}px`)
    setVarIfChanged('--mblg-blur-subtle', `${subtleBlur}px`)
    setVarIfChanged('--mblg-translucency', (cfg.translucency / 100).toFixed(2))
    setVarIfChanged('--mblg-specular', (cfg.specular / 100).toFixed(2))

    if (isAndroid || !cfg.pointerGlint || effectiveReducedTransparency || mqReducedMotion?.matches) {
      clearGlintVars()
    }
  }

  function scheduleApplyConfig() {
    if (!active || !root) return
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      applyConfig(draft)
      return
    }
    if (applyRafId) return
    applyRafId = window.requestAnimationFrame(() => {
      applyRafId = 0
      if (!active) return
      applyConfig(draft)
    })
  }

  function onPointerMove(ev) {
    if (!active || isAndroid || !draft.pointerGlint || draft.reducedTransparency) return
    if (mqReducedMotion?.matches || mqReducedTransparency?.matches) return
    const target = ev.target && typeof ev.target.closest === 'function'
      ? ev.target.closest(GLINT_SELECTOR)
      : null
    if (!target) return
    pendingMove = { target, x: ev.clientX, y: ev.clientY }
    if (rafId) return
    rafId = window.requestAnimationFrame(() => {
      rafId = 0
      if (!pendingMove || !active) return
      const { target: el, x, y } = pendingMove
      pendingMove = null
      if (!el.isConnected) return
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const gx = `${Math.round(x - rect.left)}px`
      const gy = `${Math.round(y - rect.top)}px`
      el.style.setProperty('--mblg-gx', gx)
      el.style.setProperty('--mblg-gy', gy)
      glintTargets.add(el)
    })
  }

  function refreshAllPanels() {
    for (const renderPanel of panels) renderPanel()
  }

  function onMediaChange() {
    applyConfig(draft)
    refreshAllPanels()
  }

  if (!isAndroid && typeof document !== 'undefined') {
    document.addEventListener('pointermove', onPointerMove, { passive: true })
  }
  mqReducedMotion?.addEventListener?.('change', onMediaChange)
  mqReducedTransparency?.addEventListener?.('change', onMediaChange)

  async function persistConfig(nextRaw, toastMessage) {
    if (!active || saving) return false
    saving = true
    const normalized = normalizeConfig(nextRaw, isAndroid)
    try {
      await ctx.storage.set(normalized)
      saved = normalized
      draft = { ...normalized }
      applyConfig(draft)
      refreshAllPanels()
      if (toastMessage) ctx.ui.showToast(toastMessage)
      return true
    } catch {
      ctx.ui.showToast('配置保存失败，请重试')
      return false
    } finally {
      saving = false
      refreshAllPanels()
    }
  }

  ctx.registerPanel({
    id: 'liquid-glass-settings',
    title: '液态玻璃外观',
    placement: 'settings',
    render(container, host) {
      const ac = typeof AbortController === 'function' ? new AbortController() : null
      const signal = ac ? ac.signal : undefined
      let statusMsg = ''

      const panel = createEl('div', 'mblg-panel')

      /* 1. Live Optical Preview Stage */
      const preview = createEl('div', 'mblg-preview-stage')
      preview.setAttribute('aria-label', '液态玻璃实时光学预览')
      const pTop = createEl('div', 'mblg-preview-topbar')
      const pBrand = createEl('div', 'mblg-preview-brand')
      pBrand.append(createEl('span', 'mblg-preview-dot'), createEl('span', '', 'MoonBeam · 液态玻璃'))
      const pPill = createEl('span', 'mblg-preview-pill', '实时预览')
      pTop.append(pBrand, pPill)

      const pBody = createEl('div', 'mblg-preview-body')
      const pRail = createEl('div', 'mblg-preview-rail')
      pRail.append(
        createEl('div', 'mblg-preview-rail-item is-active'),
        createEl('div', 'mblg-preview-rail-item'),
        createEl('div', 'mblg-preview-rail-item')
      )
      const pSheet = createEl('div', 'mblg-preview-sheet')
      const pTitle = createEl('div', 'mblg-preview-title', '光学材质与阅读对比度')
      const pLines = createEl('div', 'mblg-preview-lines')
      pLines.append(createEl('div', 'mblg-preview-line'), createEl('div', 'mblg-preview-line is-short'))
      const pPopover = createEl('div', 'mblg-preview-popover')
      pPopover.append(createSvgIcon('sparkles'), createEl('span', '', '悬浮胶囊'))
      pSheet.append(pTitle, pLines, pPopover)
      pBody.append(pRail, pSheet)
      preview.append(pTop, pBody)

      /* 2. Material Presets */
      const matSec = createEl('section', 'mblg-section')
      const matHead = createEl('div', 'mblg-section-head')
      matHead.append(createSvgIcon('layers'), createEl('span', '', '光学玻璃材质'))
      const matGrid = createEl('div', 'mblg-material-grid')
      const matButtons = new Map()

      for (const mat of MATERIALS) {
        const btn = createEl('button', 'mblg-material-btn')
        btn.type = 'button'
        const swatch = createEl('span', 'mblg-swatch')
        swatch.setAttribute('data-material', mat.id)
        swatch.setAttribute('aria-hidden', 'true')
        const copy = createEl('span', 'mblg-material-copy')
        copy.append(
          createEl('span', 'mblg-material-name', mat.name),
          createEl('span', 'mblg-material-desc', mat.desc)
        )
        btn.append(swatch, copy)
        btn.addEventListener(
          'click',
          () => {
            statusMsg = ''
            draft = { ...draft, material: mat.id }
            applyConfig(draft)
            updateUi()
          },
          { signal }
        )
        matGrid.appendChild(btn)
        matButtons.set(mat.id, btn)
      }
      matSec.append(matHead, matGrid)

      /* 3. Optical Parameter Sliders */
      const sliderSec = createEl('section', 'mblg-section')
      const sliderHead = createEl('div', 'mblg-section-head')
      sliderHead.append(createSvgIcon('sliders'), createEl('span', '', '光学参数精调'))
      const slidersBox = createEl('div', 'mblg-sliders')

      const sliderDefs = [
        { key: 'blur', label: '磨砂模糊半径', min: 8, max: isAndroid ? 24 : 36, unit: 'px' },
        { key: 'translucency', label: '通透度', min: 0, max: 100, unit: '%' },
        { key: 'specular', label: '边缘高光折射', min: 0, max: 100, unit: '%' }
      ]
      const sliderRefs = []

      for (const def of sliderDefs) {
        const label = createEl('label', 'mblg-range')
        const title = createEl('span', 'mblg-range-label', def.label)
        const out = createEl('output', 'mblg-range-value')
        const input = createEl('input')
        input.type = 'range'
        input.min = String(def.min)
        input.max = String(def.max)
        input.step = '1'
        input.setAttribute('aria-label', def.label)
        input.addEventListener(
          'input',
          () => {
            statusMsg = ''
            draft = { ...draft, [def.key]: input.valueAsNumber }
            scheduleApplyConfig()
            updateUi()
          },
          { signal }
        )
        input.addEventListener(
          'change',
          () => {
            draft = { ...draft, [def.key]: input.valueAsNumber }
            applyConfig(draft)
            updateUi()
          },
          { signal }
        )
        label.append(title, out, input)
        slidersBox.appendChild(label)
        sliderRefs.push({ ...def, input, out })
      }
      sliderSec.append(sliderHead, slidersBox)

      /* 4. Behavior & Accessibility Toggles */
      const optSec = createEl('section', 'mblg-section')
      const optHead = createEl('div', 'mblg-section-head')
      optHead.append(createSvgIcon('shield'), createEl('span', '', '场景与无障碍'))
      const togglesBox = createEl('div', 'mblg-toggles')

      const toggleDefs = [
        {
          key: 'ambient',
          title: '环境光影底色场',
          hint: '在无自定义壁纸时铺设柔和空气感渐层；安装壁纸插件时自动让位'
        },
        {
          key: 'paperGlass',
          title: '阅读纸面轻度透光',
          hint: '开启后正文纸张呈高对比毛玻璃态；默认保持纯纸面以确保极佳护眼对比度'
        },
        ...(isAndroid
          ? []
          : [
              {
                key: 'pointerGlint',
                title: '光标随动镜面高光',
                hint: '桌面端鼠标掠过玻璃浮窗与胶囊栏时呈现柔和折射微光'
              }
            ]),
        {
          key: 'reducedTransparency',
          title: '减弱透明模式（无障碍）',
          hint: '关闭背景模糊并提高面板不透明度，同时自动响应系统 Reduced Transparency'
        }
      ]
      const toggleRefs = []

      for (const def of toggleDefs) {
        const row = createEl('div', 'mblg-toggle-row')
        const copy = createEl('div', 'mblg-toggle-copy')
        copy.append(
          createEl('span', 'mblg-toggle-title', def.title),
          createEl('span', 'mblg-toggle-hint', def.hint)
        )
        const sw = createEl('button', 'mblg-switch')
        sw.type = 'button'
        sw.setAttribute('role', 'switch')
        sw.setAttribute('aria-label', def.title)
        sw.appendChild(createEl('span', 'mblg-switch-thumb'))
        sw.addEventListener(
          'click',
          () => {
            statusMsg = ''
            draft = { ...draft, [def.key]: !draft[def.key] }
            applyConfig(draft)
            updateUi()
          },
          { signal }
        )
        row.append(copy, sw)
        togglesBox.appendChild(row)
        toggleRefs.push({ key: def.key, sw })
      }
      optSec.append(optHead, togglesBox)

      /* 5. Action Footer */
      const footer = createEl('div', 'mblg-footer')
      const saveBtn = createEl('button', 'mblg-button is-primary', '保存配置')
      saveBtn.type = 'button'
      const revertBtn = createEl('button', 'mblg-button', '撤销更改')
      revertBtn.type = 'button'
      const resetBtn = createEl('button', 'mblg-button', '恢复默认')
      resetBtn.type = 'button'
      const status = createEl('span', 'mblg-status')
      status.setAttribute('role', 'status')

      saveBtn.addEventListener(
        'click',
        async () => {
          const ok = await persistConfig(draft)
          if (ok) {
            statusMsg = '配置已保存'
            host.showToast('液态玻璃主题配置已保存')
          } else {
            statusMsg = '保存失败，请重试'
          }
          updateUi()
        },
        { signal }
      )

      revertBtn.addEventListener(
        'click',
        () => {
          draft = { ...saved }
          statusMsg = '已撤销未保存的调整'
          applyConfig(draft)
          updateUi()
        },
        { signal }
      )

      resetBtn.addEventListener(
        'click',
        () => {
          draft = defaultConfig(isAndroid)
          statusMsg = '已预览默认光学参数（点击保存生效）'
          applyConfig(draft)
          updateUi()
        },
        { signal }
      )

      footer.append(saveBtn, revertBtn, resetBtn, status)
      panel.append(preview, matSec, sliderSec, optSec, footer)
      container.appendChild(panel)

      function updateUi() {
        const dirty = !sameConfig(draft, saved)
        const isDefaults = sameConfig(draft, defaultConfig(isAndroid))
        const matMeta = MATERIALS.find((m) => m.id === draft.material) || MATERIALS[0]
        pPill.textContent = draft.reducedTransparency ? '减弱透明' : matMeta.name

        for (const [id, btn] of matButtons.entries()) {
          btn.setAttribute('aria-pressed', String(draft.material === id))
        }
        for (const s of sliderRefs) {
          s.input.valueAsNumber = draft[s.key]
          s.input.disabled = draft.reducedTransparency && s.key !== 'specular'
          s.out.textContent =
            s.key === 'blur' && draft.reducedTransparency
              ? '已关闭'
              : `${draft[s.key]}${s.unit}`
        }
        for (const t of toggleRefs) {
          t.sw.setAttribute('aria-checked', String(Boolean(draft[t.key])))
        }
        saveBtn.disabled = saving || !dirty
        revertBtn.disabled = saving || !dirty
        resetBtn.disabled = saving || isDefaults
        status.textContent = saving
          ? '正在保存…'
          : statusMsg || (dirty ? '正在实时预览（未保存）' : '已与本地配置同步')
      }

      panels.add(updateUi)
      updateUi()

      return () => {
        panels.delete(updateUi)
        ac?.abort()
        if (active && !sameConfig(draft, saved)) {
          draft = { ...saved }
          applyConfig(saved)
        }
        panel.remove()
      }
    }
  })

  if (typeof ctx.registerCommand === 'function') {
    ctx.registerCommand({
      id: 'cycle-material',
      title: '液态玻璃：切换光学材质',
      async run() {
        const idx = MATERIALS.findIndex((m) => m.id === saved.material)
        const next = MATERIALS[(idx + 1) % MATERIALS.length]
        await persistConfig(
          { ...saved, material: next.id },
          `已切换为「${next.name}」`
        )
      }
    })

    ctx.registerCommand({
      id: 'toggle-reduced-transparency',
      title: '液态玻璃：开关减弱透明模式',
      async run() {
        const nextVal = !saved.reducedTransparency
        await persistConfig(
          { ...saved, reducedTransparency: nextVal },
          nextVal ? '已开启减弱透明模式' : '已恢复液态玻璃透明效果'
        )
      }
    })

    ctx.registerCommand({
      id: 'toggle-paper-glass',
      title: '液态玻璃：开关阅读纸面透光',
      async run() {
        const nextVal = !saved.paperGlass
        await persistConfig(
          { ...saved, paperGlass: nextVal },
          nextVal ? '已开启阅读纸面轻度透光' : '已切换为高对比纯纸面'
        )
      }
    })
  }

  applyConfig(draft)

  return () => {
    active = false
    cancelScheduledApply()
    if (rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId)
      rafId = 0
    }
    pendingMove = null
    if (!isAndroid && typeof document !== 'undefined') {
      document.removeEventListener('pointermove', onPointerMove)
    }
    mqReducedMotion?.removeEventListener?.('change', onMediaChange)
    mqReducedTransparency?.removeEventListener?.('change', onMediaChange)
    clearGlintVars()

    const attrs = [
      'data-mblg',
      'data-mblg-platform',
      'data-mblg-material',
      'data-mblg-ambient',
      'data-mblg-paper-glass',
      'data-mblg-glint',
      'data-mblg-reduced-transparency'
    ]
    for (const attr of attrs) root.removeAttribute(attr)

    const vars = [
      '--mblg-blur',
      '--mblg-blur-float',
      '--mblg-blur-subtle',
      '--mblg-translucency',
      '--mblg-specular'
    ]
    for (const v of vars) root.style.removeProperty(v)
    panels.clear()
  }
}

let disposePlugin = null

module.exports = {
  async onload(ctx) {
    let saved = {}
    try {
      saved = (await ctx.storage.get()) || {}
    } catch {
      ctx.ui.showToast('读取液态玻璃配置失败，已使用默认光学参数')
    }
    disposePlugin?.()
    disposePlugin = createPluginRuntime(ctx, saved)
  },
  onunload() {
    disposePlugin?.()
    disposePlugin = null
  }
}
