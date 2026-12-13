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
  await page.goto(url + '?cuerpo&verify')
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

  // The mouse blurs the letter under it and no other; the letter recovers once the mouse has gone.
  const crop = x => page.screenshot({ clip: { x, y: 330, width: 190, height: 240 } })
  // Share of strong light-to-dark steps between neighbouring pixels: high when the strokes are sharp.
  const crispness = async x => page.evaluate(async data => {
    const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode()
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d'); c.drawImage(image, 0, 0)
    const { data: d, width } = c.getImageData(0, 0, image.width, image.height)
    let edges = 0
    for (let i = 4; i < d.length; i += 4) if (i / 4 % width && Math.abs(d[i] - d[i - 4]) > 45) edges++
    return edges
  }, (await crop(x)).toString('base64'))
  const letterD = 50, letterA = 1040
  const before = [await crispness(letterD), await crispness(letterA)]
  await page.mouse.move(205, 450)
  await page.waitForTimeout(900)
  const during = [await crispness(letterD), await crispness(letterA)]
  await page.screenshot({ path: output + 'word-hover.png' })
  await page.mouse.move(640, 880)
  await page.waitForTimeout(1500)
  const after = [await crispness(letterD), await crispness(letterA)]
  console.log('word', { before, during, after })
  assert(during[0] < before[0] * .85 && Math.abs(during[1] - before[1]) < before[1] * .03, 'the mouse does not blur just its letter')
  assert(Math.abs(after[0] - before[0]) < before[0] * .03, 'the letter does not recover')

  // Chrome stops serving new pages once several keep WebGPU running, so each one closes when done.
  await page.close()

  // Entrance: backdrop from black, the word comes into focus letter by letter and stays, then the figure comes forward in front of it.
  const entrance = async (options, route) => {
    const opening = await browser.newPage({ viewport, ...options })
    watch(opening)
    if (route) await opening.route('**/david.glb', route)
    await opening.addInitScript(() => {
      const log = window.log = []
      const sample = () => {
        const main = document.querySelector('main')
        if (main) log.push({ now: performance.now(), back: +getComputedStyle(main, '::before').opacity, ...window.entrance?.() })
        requestAnimationFrame(sample)
      }
      sample()
    })
    await opening.goto(url + '?cuerpo&verify&intro')
    await opening.waitForFunction(() => window.entrance?.().shown[1], null, { timeout: 30000 })
    await opening.mouse.move(14, 300)
    await settle(opening)
    const log = await opening.evaluate(() => window.log), end = await state(opening)
    await opening.close()
    const word = log.filter(s => s.arriving === 0), figure = log.filter(s => s.arriving === 1)
    const longest = part => Math.max(...part.slice(1).map((s, i) => s.now - part[i].now))
    const result = { wordIn: word.at(-1).now - word[0].now, wordAlone: figure[0].now - word.at(-1).now,
      figureIn: figure.at(-1).now - figure[0].now, longestFrame: { word: longest(word), figure: longest(figure) } }
    console.log('entrance', result)
    assert(log[0].back < .2 && word.every(s => s.back === 1), 'backdrop does not come from black first')
    assert(result.wordAlone > 1900, 'the word is not left alone long enough')
    assert(figure.every(s => s.shown[0]), 'the word does not stay')
    assert(log.at(-1).shown.every(Boolean))
    assert.equal(end.tracking, !options.reducedMotion, 'wrong tracking after the entrance')
    for (const part of [word, figure]) {
      assert(part.every((s, i) => !i || part[i - 1].pieces.every((p, k) => s.pieces[k].blur <= p.blur)), 'focus goes back and forth')
      assert(options.reducedMotion ? part.every(s => s.depth === 0 && s.pieces.every(p => p.blur === 0)) : part[1].pieces[0].blur > 15, 'wrong blur')
    }
    assert(word[0].pieces.length === 1 && word.at(-1).pieces.length === 6 && figure.every(s => s.pieces.length === 1), 'wrong pieces')
    assert(word.every(s => s.pieces.every((p, i) => !i || p.opacity <= s.pieces[i - 1].opacity)), 'letters do not go left to right')
    if (!options.reducedMotion) assert(figure[1].depth > 1.5, 'the figure does not come forward')
    return result
  }
  report.entrance = await entrance({})
  await entrance({ reducedMotion: 'reduce' })
  // Slow connection: the word does not wait for the sculpture.
  await entrance({}, async route => { await new Promise(done => setTimeout(done, 6000)); await route.continue() })

  const calm = await browser.newPage({ viewport, reducedMotion: 'reduce' })
  watch(calm)
  await calm.goto(url + '?cuerpo&verify')
  await ready(calm)
  const c0 = await state(calm); await calm.mouse.move(30, 30); await calm.waitForTimeout(600); const c1 = await state(calm)
  assert.equal(c0.time, c1.time); assert.deepEqual(c0.eyes, c1.eyes)
  assert.equal(c1.word.strength, 0, 'word reacts with reduced motion')
  await calm.close()

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 })
  watch(phone)
  await phone.goto(url + '?cuerpo&verify')
  await ready(phone)
  await phone.touchscreen.tap(80, 140)
  await phone.waitForTimeout(800)
  const touched = await state(phone)
  assert(!touched.tracking && touched.word.strength === 0, 'touch moves something')
  await phone.screenshot({ path: output + 'touch.png' })
  await phone.close()

  const debug = await browser.newPage({ viewport })
  watch(debug)
  await debug.goto(url + '?cuerpo&debug&verify')
  await ready(debug)
  await debug.getByRole('button', { name: 'Solo ojos' }).click()
  await debug.mouse.move(1000, fy)
  await settle(debug)
  assert(Math.abs((await state(debug)).look[2][0]) < .2, 'eyes-only mode moves the head')
  assert.deepEqual(errors, [])
  await writeFile(output + 'report.json', JSON.stringify(report, null, 2) + '\n')
  console.log('PASS', report.positions.face.gpu)
} finally {
  await browser.close()
}
