import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

const ALLOWED_PERMISSIONS = new Set([
  'ui:popover',
  'ui:panel',
  'ui:styles',
  'ui:commands',
  'markdown:transform',
  'notes:export',
  'network:fetch',
  'ai:chat',
  'ai:vision',
  'library:read',
  'notes:write',
  'reader:control'
])

const ALLOWED_CATEGORIES = new Set(['functionality', 'appearance', 'entertainment', 'productivity'])
const ALLOWED_PLATFORMS = new Set(['windows', 'macos', 'linux', 'android'])

function fail(msg) {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function assert(cond, msg) {
  if (!cond) fail(msg)
}

// 1. Validate manifest.json against both MoonBeam v1.0.8 and MoonBeam-Plugins rules
const manifestPath = path.join(ROOT, 'manifest.json')
assert(fs.existsSync(manifestPath), 'Missing manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

assert(
  typeof manifest.id === 'string' && /^[a-z0-9][a-z0-9-_]{1,62}$/.test(manifest.id),
  `Invalid manifest.id "${manifest.id}" (must match /^[a-z0-9][a-z0-9-_]{1,62}$/)`
)
assert(typeof manifest.name === 'string' && manifest.name.trim().length >= 1 && manifest.name.length <= 80, 'Invalid manifest.name')
assert(typeof manifest.version === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version), 'Invalid semver version')
assert(typeof manifest.description === 'string' && manifest.description.trim().length >= 1 && manifest.description.length <= 280, 'Invalid description')
assert(typeof manifest.author === 'string' && manifest.author.trim().length >= 1, 'Missing author')
assert(Array.isArray(manifest.permissions) && manifest.permissions.length > 0, 'permissions must be non-empty array')

for (const perm of manifest.permissions) {
  assert(ALLOWED_PERMISSIONS.has(perm), `Unsupported permission: ${perm}`)
}
if (manifest.categories) {
  for (const cat of manifest.categories) {
    assert(ALLOWED_CATEGORIES.has(cat), `Invalid category: ${cat}`)
  }
}
if (manifest.platforms) {
  for (const plat of manifest.platforms) {
    assert(ALLOWED_PLATFORMS.has(plat), `Invalid platform: ${plat}`)
  }
}

// 2. Validate cover.webp
const coverRel = manifest.cover || 'cover.webp'
const coverPath = path.join(ROOT, coverRel)
assert(fs.existsSync(coverPath), `Missing cover file: ${coverRel}`)
const coverBytes = fs.statSync(coverPath).size
assert(coverBytes > 0 && coverBytes <= 512 * 1024, `Cover size ${coverBytes} bytes exceeds 512 KiB limit`)

// 3. Validate styles.css brace balance & scoping
const stylesRel = manifest.styles || 'styles.css'
const stylesPath = path.join(ROOT, stylesRel)
assert(fs.existsSync(stylesPath), `Missing styles file: ${stylesRel}`)
const css = fs.readFileSync(stylesPath, 'utf8')

let depth = 0
for (const ch of css) {
  if (ch === '{') depth += 1
  else if (ch === '}') depth -= 1
  assert(depth >= 0, 'Unbalanced closing brace in styles.css')
}
assert(depth === 0, 'Unclosed brace in styles.css')

// Verify no bare :root or unscoped element rules outside html[data-mblg] / .mblg- / @media
const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
assert(!/(^|\n)\s*:root\s*\{/.test(stripped), 'styles.css must not define bare :root rules (use html[data-mblg])')

// Guard against Android WebView nested backdrop-filter flicker inside MobileBottomSheet & settings preview
for (const sel of ['.m-sheet-backdrop', '.m-sheet-panel', '.m-plugin-card', '.m-card', '.m-book-card', '.m-continue-card', '.m-toast']) {
  const escaped = sel.replace('.', '\\.')
  const ruleRe = new RegExp(`${escaped}[^{]*\\{([^}]*)\\}`, 'g')
  let match
  while ((match = ruleRe.exec(stripped)) !== null) {
    for (const bf of match[1].matchAll(/(?:-webkit-)?backdrop-filter\s*:\s*([^;]+)/gi)) {
      assert(
        bf[1].trim().toLowerCase() === 'none',
        `styles.css rule for ${sel} must not enable backdrop-filter (got "${bf[1].trim()}")`
      )
    }
  }
}
assert(
  /html\[data-mblg\]\[data-mblg-platform='android'\]\s+\.mblg-preview-topbar/.test(stripped),
  'styles.css must disable nested preview backdrop-filter on Android'
)

// 4. Validate main.js CommonJS execution, onload(), panel render, commands & spotless onunload()
const mainRel = manifest.main || 'main.js'
const mainPath = path.join(ROOT, mainRel)
assert(fs.existsSync(mainPath), `Missing main file: ${mainRel}`)
const mainCode = fs.readFileSync(mainPath, 'utf8')

function makeMockDom() {
  const attrs = new Map()
  const styleProps = new Map()
  const docListeners = new Map()

  const makeEl = (tag) => {
    const elAttrs = new Map()
    const elStyle = new Map()
    const elListeners = new Map()
    const children = []
    return {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      type: '',
      min: '',
      max: '',
      step: '',
      valueAsNumber: 0,
      disabled: false,
      isConnected: true,
      children,
      style: {
        setProperty: (k, v) => elStyle.set(k, String(v)),
        removeProperty: (k) => elStyle.delete(k),
        getPropertyValue: (k) => elStyle.get(k) || ''
      },
      setAttribute: (k, v) => elAttrs.set(k, String(v)),
      getAttribute: (k) => elAttrs.get(k) ?? null,
      removeAttribute: (k) => elAttrs.delete(k),
      append(...nodes) {
        children.push(...nodes)
      },
      appendChild(node) {
        children.push(node)
        return node
      },
      remove() {},
      addEventListener: (ev, fn) => elListeners.set(ev, fn),
      removeEventListener: (ev) => elListeners.delete(ev),
      dispatch: (ev) => elListeners.get(ev)?.(),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 40 })
    }
  }

  const documentElement = {
    style: {
      setProperty: (k, v) => styleProps.set(k, String(v)),
      removeProperty: (k) => styleProps.delete(k),
      getPropertyValue: (k) => styleProps.get(k) || ''
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    removeAttribute: (k) => attrs.delete(k)
  }

  return {
    attrs,
    styleProps,
    docListeners,
    document: {
      documentElement,
      createElement: (tag) => makeEl(tag),
      createElementNS: (_ns, tag) => makeEl(tag),
      addEventListener: (ev, fn) => docListeners.set(ev, fn),
      removeEventListener: (ev) => docListeners.delete(ev)
    },
    window: {
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      requestAnimationFrame: (fn) => { fn(); return 1 },
      cancelAnimationFrame: () => {}
    }
  }
}

async function testPlatform(platform) {
  const dom = makeMockDom()
  const mod = { exports: {} }
  const fn = vm.runInNewContext(
    `(function(module, exports, document, window) {\n${mainCode}\n})`,
    { console, AbortController }
  )
  fn(mod, mod.exports, dom.document, dom.window)
  assert(typeof mod.exports.onload === 'function', 'main.js must export onload')
  assert(typeof mod.exports.onunload === 'function', 'main.js must export onunload')

  let stored = null
  const panels = []
  const commands = []
  const toasts = []

  const ctx = {
    sdkVersion: '2.0',
    platform,
    manifest,
    ui: { showToast: (m) => toasts.push(m) },
    storage: {
      get: async () => stored,
      set: async (data) => { stored = data }
    },
    registerPanel: (def) => panels.push(def),
    registerCommand: (def) => commands.push(def)
  }

  await mod.exports.onload(ctx)
  assert(dom.attrs.get('data-mblg') === '1', `[${platform}] data-mblg should be set after onload`)
  assert(dom.styleProps.has('--mblg-blur'), `[${platform}] --mblg-blur should be set after onload`)
  assert(panels.length === 1 && panels[0].placement === 'settings', `[${platform}] expected 1 settings panel`)
  assert(commands.length === 3, `[${platform}] expected 3 commands`)

  // Mount and clean up settings panel
  const container = dom.document.createElement('div')
  const cleanupPanel = panels[0].render(container, {
    getActiveDoc: () => null,
    getNotes: () => [],
    showToast: (m) => toasts.push(m)
  })
  assert(container.children.length === 1, `[${platform}] panel should append root element`)
  assert(typeof cleanupPanel === 'function', `[${platform}] panel render should return cleanup function`)

  // Walk rendered DOM to locate range sliders and verify rAF-coalesced input + change updates
  const ranges = []
  const walk = (node) => {
    if (!node) return
    if (node.tagName === 'INPUT' && node.type === 'range') ranges.push(node)
    if (Array.isArray(node.children)) node.children.forEach(walk)
  }
  walk(container)
  assert(ranges.length === 3, `[${platform}] expected 3 optical range sliders`)
  ranges[0].valueAsNumber = 12
  ranges[0].dispatch('input')
  ranges[0].dispatch('change')
  assert(dom.styleProps.get('--mblg-blur') === '12px', `[${platform}] blur slider should update --mblg-blur`)

  // Run commands
  for (const cmd of commands) {
    await cmd.run({ getActiveDoc: () => null, getNotes: () => [], showToast: (m) => toasts.push(m) })
  }
  assert(toasts.length === 3, `[${platform}] expected 3 command toasts`)
  assert(stored && typeof stored.material === 'string', `[${platform}] command should persist storage`)

  cleanupPanel()
  mod.exports.onunload()

  assert(dom.attrs.size === 0, `[${platform}] onunload leaked attributes: ${[...dom.attrs.keys()].join(', ')}`)
  assert(dom.styleProps.size === 0, `[${platform}] onunload leaked style properties: ${[...dom.styleProps.keys()].join(', ')}`)
  assert(dom.docListeners.size === 0, `[${platform}] onunload leaked document listeners`)
}

await testPlatform('windows')
await testPlatform('android')

console.log(`PASS: manifest, cover.webp (${(coverBytes / 1024).toFixed(1)} KiB), styles.css, and main.js (windows + android lifecycle) validated cleanly.`)
