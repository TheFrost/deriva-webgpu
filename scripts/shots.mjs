// Inspection close-ups: node scripts/shots.mjs <outdir> [names,comma] [extra query]
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

// null keeps the page's own framing. Others orbit the pose at the base frame.
const views = {
  scene: null, full34: { az: 35, at: [.05, .92, 0], dist: 5.6, fov: 24 }, side: { az: -90, at: [0, .92, 0], dist: 5.6, fov: 24 },
  back: { az: 180, at: [.05, .92, 0], dist: 5.6, fov: 24 }, torso: { at: [.05, 1.27, 0], dist: 2.4, fov: 20 }, bust: { at: [.16, 1.64, 0], dist: 1.25, fov: 25 },
  bust34: { az: 35, at: [.16, 1.64, 0], dist: 1.25, fov: 25 }, drape: { at: [.03, .93, 0], dist: 2, fov: 18 }, legs: { at: [0, .42, 0], dist: 2.8, fov: 20 },
  pit: { az: 20, at: [.26, 1.31, 0], dist: .45, fov: 16 }, pitb: { az: 165, at: [.26, 1.31, 0], dist: .8, fov: 20 }, crease: { at: [.09, .62, .1], dist: .5, fov: 16 }, 
  fingers: { at: [.80, 1.17, .15], dist: .6, fov: 12 }, fingersr: { at: [-.60, .99, .05], dist: .6, fov: 14 }, armpit: { az: 20, at: [.28, 1.35, 0], dist: 1, fov: 18 }, feet: { at: [-.12, .12, 0], dist: 1.6, fov: 18 }, knee: { at: [.1, .62, .1], dist: 1.2, fov: 16 },
  handl: { at: [.74, 1.2, .15], dist: 1.1, fov: 16 }, handr: { at: [-.55, 1.02, .05], dist: 1.1, fov: 16 }, neck: { az: 150, at: [.15, 1.62, 0], dist: 1.2, fov: 20 }
}
const [out = 'checks/claude/', pick, query = ''] = process.argv.slice(2)
await mkdir(out, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 5185, strictPort: true, hmr: false, watch: null }, cacheDir: '.cache/vite-shots', logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--disable-background-networking'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('pageerror', e => console.error('PAGEERROR', e.message))
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 900)) })
  await page.goto('http://127.0.0.1:5185/?cuerpo&verify' + query)
  await page.waitForFunction(() => window.deriva?.().frames > 5, null, { timeout: 30000 })
  const phase = process.env.T; if (phase) await page.evaluate(t => window.deriva.freeze(t), +phase)
  for (const name of pick && pick !== 'all' ? pick.split(',') : Object.keys(views)) {
    if (views[name]) await page.evaluate(v => window.deriva.look(v), views[name])
    await page.waitForTimeout(350)
    await page.screenshot({ path: `${out}/${name}.png` })
  }
} finally { await browser.close(); await server.close() }
