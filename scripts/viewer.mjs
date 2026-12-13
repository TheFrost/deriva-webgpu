// Tries the opening view and the webcam: node scripts/viewer.mjs [port]. Needs `npm run dev` open.
// Nobody has to sit in front of it: a simulated webcam shows David his own face, in the middle, to each side and gone.
// It also tries the mode for an unattended screen.
import { chromium } from 'playwright-core'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:' + (process.argv[2] || 5193) + '/'
const open = (...args) => chromium.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--disable-background-networking', ...args]
})
const errors = []
async function visit(browser, query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()) })
  await page.goto(url + query)
  await page.waitForFunction(() => window.deriva?.().frames > 3, null, { timeout: 30000 })
  return page
}
const state = page => page.evaluate(() => window.deriva())
const shoot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }) }

const folder = await mkdtemp(join(tmpdir(), 'deriva-'))
try {
  // Without a webcam: the torso alone, following the mouse.
  let browser = await open(), page = await visit(browser, '?verify')
  await page.evaluate(() => window.deriva.freeze(0))
  await page.waitForTimeout(400)
  const portrait = (await page.screenshot()).toString('base64')
  const alone = await state(page), [fx, fy] = alone.screen
  assert(!alone.word, 'the word is there')
  for (const [x, sign] of [[14, -1], [1266, 1]]) {
    await page.mouse.move(x, 400)
    await page.waitForTimeout(2000)
    const { tracking, look } = await state(page)
    assert(tracking && look[2][0] * sign > 12, 'does not follow the mouse')
  }
  assert.equal((await state(page)).viewer.state, 'off')

  // Chrome plays the file at 30 frames per second, over and over. Each stretch lasts three seconds.
  const film = async (name, places) => {
    const stretches = await page.evaluate(async ({ portrait, fx, fy, places }) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + portrait; await image.decode()
      const canvas = new OffscreenCanvas(1280, 720), ctx = canvas.getContext('2d'), frames = []
      for (const place of places) {
        ctx.fillStyle = '#8a7f78'; ctx.fillRect(0, 0, 1280, 720)
        if (place) { const [x, y, k] = place; ctx.drawImage(image, fx - 170, fy - 190, 340, 380, x - 170 * k, y - 190 * k, 340 * k, 380 * k) }
        const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: .92 })).arrayBuffer())
        frames.push(btoa(bytes.reduce((s, b) => s + String.fromCharCode(b), '')))
      }
      return frames
    }, { portrait, fx, fy, places })
    const file = join(folder, name + '.mjpeg')
    await writeFile(file, Buffer.concat(stretches.flatMap(frame => Array(90).fill(Buffer.from(frame, 'base64')))))
    return file
  }
  const passing = await film('passing', [[640, 360, 1], [240, 360, 1], [1040, 360, 1], null])
  const below = await film('below', [[800, 200, .4]])
  await browser.close()
  const webcam = (file, ...args) => open(...args, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + file)

  // People passing by: the eyes go with them and the head barely does.
  browser = await webcam(passing)
  page = await visit(browser, '?verify&intro')
  await page.waitForFunction(() => window.deriva().viewer.at, null, { timeout: 30000 })
  const log = []
  for (let i = 0; i < 140; i++) { log.push(await state(page)); await page.waitForTimeout(100) }
  // What is on the left of the picture is on the right of the screen.
  const at = (from, to) => log.filter(s => s.viewer.at && s.viewer.at[0] > from && s.viewer.at[0] < to)
  const places = { left: at(-.5, -.3), middle: at(-.1, .1), right: at(.3, .5) }
  assert(Object.values(places).every(list => list.length > 12), 'loses the face')
  const median = list => list.sort((a, b) => a - b)[list.length >> 1]
  const turn = Object.fromEntries(Object.entries(places).map(([k, list]) => [k, +median(list.map(s => s.aside)).toFixed(1)]))
  const head = Math.max(...log.map(s => Math.abs(s.look[2][0])))
  console.log('looks aside', turn, 'head at most', +head.toFixed(1), 'ms', Math.round(log.at(-1).viewer.spent), 'tensors', log.at(-1).viewer.tensors)
  assert(turn.middle - turn.left > 3 && turn.right - turn.middle > 3, 'the eyes do not follow the viewer')
  assert(turn.right - turn.left < 16 && head < 3, 'looks past the viewer')
  assert(log.some(s => !s.viewer.at && !s.tracking && Math.abs(s.look[2][0]) < .5), 'does not come back when nobody is there')
  assert.equal(log.at(-1).viewer.tensors, log[0].viewer.tensors, 'leaks memory')
  await page.mouse.move(14, 400)
  await page.waitForFunction(() => !window.deriva().viewer.at, null, { timeout: 20000 })
  assert(!(await state(page)).tracking, 'the mouse gets in the way')
  for (const [name, sign] of [['viewer-left', -1], ['viewer-right', 1]]) {
    await page.waitForFunction(s => window.deriva().viewer.at?.[0] * s > .3, sign, { timeout: 20000 })
    await page.waitForTimeout(1200)
    await shoot(page, name)
  }
  await browser.close()

  // On site: webcam under a 4K screen, calibrated with one key, remembered, and back by itself after a failure.
  browser = await webcam(below, '--autoplay-policy=no-user-gesture-required', '--mute-audio')
  page = await visit(browser, '?verify&debug&instalacion&altura=1.2')
  await page.setViewportSize({ width: 3840, height: 2160 })
  await page.waitForFunction(() => window.deriva().viewer.at, null, { timeout: 30000 })
  const raw = (await state(page)).viewer
  await page.keyboard.press('c')
  await page.getByText('Listo').waitFor({ timeout: 10000 })
  await page.waitForTimeout(1500)
  const set = (await state(page)).viewer
  console.log('calibration', raw.at, '->', set.at, 'distance', set.distance)
  assert(Math.hypot(...raw.at) > .1 && Math.hypot(...set.at) < .03, 'calibration does not centre the viewer')
  await page.waitForTimeout(8000)
  console.log(await page.locator('output').textContent())
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).cursor), 'none')
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'true', 'the music waits for a click')
  await shoot(page, 'installation')
  await page.evaluate(() => document.querySelector('aside video').srcObject.getTracks()[0].stop())
  await page.waitForFunction(() => window.deriva().viewer.state !== 'on', null, { timeout: 12000 })
  await page.waitForFunction(() => window.deriva().viewer.at, null, { timeout: 20000 })
  await page.reload()
  await page.waitForFunction(() => window.deriva?.().viewer.at, null, { timeout: 30000 })
  assert(Math.hypot(...(await state(page)).viewer.at) < .05, 'forgets the calibration')
  await browser.close()
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally { await rm(folder, { recursive: true, force: true }) }
