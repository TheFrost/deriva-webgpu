// Time per frame without the display cap: node scripts/gpu.mjs [project dir]
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
const root = resolve(process.argv[2] || '.')
const server = await createServer({ root, cacheDir: resolve('.cache/vite-gpu'), logLevel: 'error', server: { host: '127.0.0.1', port: 5187, strictPort: true, hmr: false, watch: null },
  plugins: [{ name: 'hook', enforce: 'pre', transform: (code, id) => id.endsWith('/src/main.js') ? code.replace('  const rig = gaze(', '  window.bench = { renderer, scene, camera }\n  const rig = gaze(') : undefined }] })
await server.listen()
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const t0 = Date.now(); await page.goto('http://127.0.0.1:5187/?cuerpo&verify'); await page.waitForFunction(() => window.deriva?.().settled || window.deriva?.().frames > 5)
console.log(root, 'first frame ms', Date.now() - t0, await page.evaluate(async () => {
  const { renderer, scene, camera } = bench; renderer.setAnimationLoop(null); const done = () => renderer.backend.device.queue.onSubmittedWorkDone(), t = []
  for (let i = 0; i < 80; i++) { const a = performance.now(); renderer.render(scene, camera); await done(); if (i > 19) t.push(performance.now() - a) }
  t.sort((a, b) => a - b); return { medianMs: +t[30].toFixed(2), p95Ms: +t[56].toFixed(2), size: renderer.domElement.width + 'x' + renderer.domElement.height, triangles: renderer.info.render.triangles }
}))
await browser.close(); await server.close()
