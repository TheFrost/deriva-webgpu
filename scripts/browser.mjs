import { chromium } from 'playwright-core'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:' + (process.argv[2] || 5193) + '/'
const viewport = { width: 1280, height: 900 }
const output = process.argv[2] ? 'checks/flotando/preview/' : 'checks/flotando/'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--disable-background-networking']
})
const errors = []
const watch = page => {
  page.on('pageerror', e => { errors.push(e.message); console.error(e) })
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) { errors.push(m.text()); console.log(m.type(), m.text().slice(0, 400)) } })
}
const state = page => page.evaluate(() => window.deriva())
const ready = page => page.waitForFunction(() => window.deriva?.().frames > 3, null, { timeout: 30000 })
const settle = page => page.waitForTimeout(2600)
try {
  const page = await browser.newPage({ viewport })
  watch(page)
  await page.goto(url + '?verify')
  await ready(page)
  const report = { chrome: browser.version(), viewport, positions: {}, loop: [] }

  // The body floats on its own, without any pointer.
  for (const t of [0, 2.5, 5, 7.5]) {
    await page.evaluate(v => window.deriva.freeze(v), t)
    await page.waitForTimeout(250)
    report.loop.push((await state(page)).height)
    await page.screenshot({ path: output + 'loop-' + t + '.png' })
  }
  assert(Math.max(...report.loop) - Math.min(...report.loop) > .03, 'no floating ' + report.loop)
  await page.evaluate(() => window.deriva.freeze(null))
  const a = await state(page); await page.waitForTimeout(700); const b = await state(page)
  assert(b.time !== a.time && b.frames > a.frames + 10, 'loop is not playing')

  // Head and eyes follow while the loop keeps running.
  const [fx, fy] = a.screen.map(Math.round)
  const points = [['face', fx, fy], ['left', 14, fy], ['right', 1266, fy], ['up', fx, 6], ['down', fx, 890], ['near', fx + 180, fy + 60]]
  for (const [name, x, y] of points) {
    await page.mouse.move(x, y)
    await settle(page)
    const data = report.positions[name] = await state(page)
    console.log(name, 'head', data.look[2].map(v => +v.toFixed(1)), 'neck', data.look[1].map(v => +v.toFixed(1)), 'eyes miss', data.miss.map(v => +v.toFixed(1)))
    assert.equal(data.backend, 'WebGPU')
    assert(data.tracking)
    await page.screenshot({ path: output + name + '.png' })
  }
  const { face, left, right, up, down, near } = report.positions
  assert(left.look[2][0] < -12 && right.look[2][0] > 12, 'head does not turn')
  assert(up.look[2][1] > face.look[2][1] + 5 && down.look[2][1] < face.look[2][1] - 5, 'head does not tilt')
  for (const p of [face, near, left, right, up]) assert(Math.max(...p.miss) < 2.5, 'eyes off target ' + p.miss)

  // Leaving the window brings him back to the viewer.
  await page.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')))
  await settle(page)
  const back = await state(page)
  assert(!back.tracking && Math.abs(back.look[2][0]) < .6, 'does not come back')

  const calm = await browser.newPage({ viewport, reducedMotion: 'reduce' })
  watch(calm)
  await calm.goto(url + '?verify')
  await ready(calm)
  const c0 = await state(calm); await calm.mouse.move(30, 30); await calm.waitForTimeout(600); const c1 = await state(calm)
  assert.equal(c0.time, c1.time); assert.deepEqual(c0.eyes, c1.eyes)

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 })
  watch(phone)
  await phone.goto(url + '?verify')
  await ready(phone)
  await phone.touchscreen.tap(80, 140)
  await phone.waitForTimeout(800)
  assert(!(await state(phone)).tracking)
  await phone.screenshot({ path: output + 'touch.png' })

  const debug = await browser.newPage({ viewport })
  watch(debug)
  await debug.goto(url + '?debug&verify')
  await ready(debug)
  await debug.getByRole('button').click()
  await debug.mouse.move(1000, fy)
  await settle(debug)
  assert(Math.abs((await state(debug)).look[2][0]) < .2, 'eyes-only mode moves the head')
  assert.deepEqual(errors, [])
  await writeFile(output + 'report.json', JSON.stringify(report, null, 2) + '\n')
  console.log('PASS', report.positions.face.gpu)
} finally {
  await browser.close()
}
