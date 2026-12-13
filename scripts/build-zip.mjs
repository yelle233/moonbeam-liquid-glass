import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'))
const distDir = path.join(ROOT, 'dist')
fs.mkdirSync(distDir, { recursive: true })

const zipName = `${manifest.id}-v${manifest.version}.zip`
const zipPath = path.join(distDir, zipName)
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath)

const filesToPack = [
  'manifest.json',
  manifest.main || 'main.js',
  manifest.styles || 'styles.css',
  manifest.cover || 'cover.webp'
]

for (const rel of filesToPack) {
  const full = path.join(ROOT, rel)
  if (!fs.existsSync(full)) {
    console.error(`Missing required package asset: ${rel}`)
    process.exit(1)
  }
}

if (process.platform === 'win32') {
  const quotedPaths = filesToPack.map((f) => `'${path.join(ROOT, f).replace(/'/g, "''")}'`).join(', ')
  const cmd = `Compress-Archive -Path ${quotedPaths} -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`
  execFileSync('powershell', ['-NoProfile', '-Command', cmd], { stdio: 'inherit' })
} else {
  execFileSync('zip', ['-j', zipPath, ...filesToPack.map((f) => path.join(ROOT, f))], { stdio: 'inherit' })
}

const sizeKb = (fs.statSync(zipPath).size / 1024).toFixed(1)
console.log(`Built ${zipPath} (${sizeKb} KiB)`)
