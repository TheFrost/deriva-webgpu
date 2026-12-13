// Renders the music offline and measures it, then tries the button. Needs `npm run dev` open.
// node scripts/sound.mjs [file.wav] also saves two minutes of it.
import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:5193/'
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--mute-audio', '--disable-background-networking', '--autoplay-policy=document-user-activation-required']
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()) })
  await page.goto(url + '?verify')

  const render = (side, seconds, keep) => page.evaluate(async ({ side, seconds, keep }) => {
    const { music } = await import('/src/music.js')
    const rate = 48000, ctx = new OfflineAudioContext(2, seconds * rate, rate)
    let s = 11
    const started = performance.now()
    const piece = music(ctx, ctx.destination, () => (s = s * 16807 % 2147483647) / 2147483647)
    const setup = performance.now() - started
    piece.lean(side)
    piece.advance(seconds)
    const buffer = await ctx.startRendering(), spent = performance.now() - started, [L, R] = [0, 1].map(c => buffer.getChannelData(c))
    const db = v => +(20 * Math.log10(v)).toFixed(1)
    const rms = (d, a = 0, b = d.length) => { let t = 0; for (let i = a; i < b; i++) t += d[i] * d[i]; return Math.sqrt(t / (b - a)) }
    const peak = [L, R].reduce((m, d) => d.reduce((n, v) => Math.max(n, Math.abs(v)), m), 0)
    const seams = [L, R].reduce((m, d) => d.reduce((n, v, i) => i ? Math.max(n, Math.abs(v - d[i - 1])) : n, m), 0)
    // Level of each band, through the browser's own filters.
    const bands = {}
    for (const [name, from, to] of [['sub', 20, 60], ['bass', 60, 150], ['lowMid', 150, 500], ['mid', 500, 2000], ['high', 2000, 12000]]) {
      const b = new OfflineAudioContext(1, buffer.length, rate), source = new AudioBufferSourceNode(b, { buffer })
      let node = source
      for (const [type, frequency] of [['highpass', from], ['highpass', from], ['lowpass', to], ['lowpass', to]])
        node = node.connect(new BiquadFilterNode(b, { type, frequency }))
      node.connect(b.destination)
      source.start()
      bands[name] = db(rms((await b.startRendering()).getChannelData(0)))
    }
    const every = 10 * rate, levels = []
    for (let i = 0; i + every <= L.length; i += every) levels.push(db(rms(L, i, i + every)))
    const result = { setup: +setup.toFixed(0), renderSpeed: +(seconds * 1000 / spent).toFixed(0), peak: db(peak), step: +seams.toFixed(3), left: db(rms(L)), right: db(rms(R)), bands, levels }
    if (keep) {
      const pcm = new Int16Array(L.length * 2)
      for (let i = 0; i < L.length; i++) { pcm[2 * i] = L[i] * 32767; pcm[2 * i + 1] = R[i] * 32767 }
      const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(new Blob([pcm])) })
      result.pcm = url.slice(url.indexOf(',') + 1)
    }
    return result
  }, { side, seconds, keep })

  const { pcm, ...centre } = await render(0, 120, !!process.argv[2])
  const left = await render(-1, 60), right = await render(1, 60)
  console.log('centre', centre)
  console.log('left', left.left, left.right, 'right', right.left, right.right)
  if (pcm) {
    const data = Buffer.from(pcm, 'base64'), head = Buffer.alloc(44)
    head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
    head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(48000, 24); head.writeUInt32LE(192000, 28)
    head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
    await writeFile(process.argv[2], Buffer.concat([head, data]))
  }
  assert([centre, left, right].every(r => r.peak < -1), 'clips')
  assert(Math.abs(centre.left - centre.right) < 1.5, 'off centre with the pointer in the middle')
  assert(left.left - left.right > 5 && right.right - right.left > 5, 'does not follow the pointer')
  assert(Math.min(...centre.levels) > -40, 'falls silent')
  assert(centre.bands.sub > centre.bands.mid && centre.bands.bass > centre.bands.mid, 'not a low sound')

  // The button: quiet at first, starts with a click anywhere, and the wave follows.
  const button = page.getByRole('button', { name: 'Sonido' })
  const wave = () => button.evaluate(b => ({ on: b.getAttribute('aria-pressed'),
    height: +new DOMMatrix(getComputedStyle(b.querySelector('g')).transform).d.toFixed(2),
    slide: new DOMMatrix(getComputedStyle(b.querySelector('path')).transform).e }))
  const expect = async (on, height, what) => {
    await page.waitForTimeout(2200)
    const a = await wave(); await page.waitForTimeout(150); const b = await wave()
    console.log(what, b)
    assert(a.on === on && a.height === height, what)
    assert(a.slide !== b.slide, what + ': the wave stopped')
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + what.replaceAll(' ', '-') + '.png', clip: { x: 980, y: 0, width: 300, height: 120 } })
  }
  await page.waitForFunction(() => window.deriva?.().frames > 3, null, { timeout: 30000 })
  const hint = page.locator('#hint')
  assert(await hint.isVisible(), 'no hint before the first click')
  await page.mouse.move(400, 400)
  await expect('false', .07, 'before any click')
  await page.mouse.click(400, 400)
  await expect('true', 1, 'first click anywhere')
  assert(await hint.isHidden(), 'the hint stays after the first click')
  await page.mouse.click(400, 400)
  await expect('true', 1, 'later clicks change nothing')
  await button.click()
  await expect('false', .07, 'mute')
  await button.click()
  await expect('true', 1, 'unmute')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/full.png' })
  await page.reload()
  await button.click()
  await expect('true', 1, 'button as first click')
  assert(await hint.isHidden(), 'the hint stays after the button')
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  await browser.close()
}
