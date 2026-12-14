// Records the desktop teaser for social networks, frame by frame and with its own clock, so it never drops one.
// node scripts/teaser.mjs <outdir> [16x9,4x5,9x16] [music|encode]   The last word redoes just that step. Env: ONLY=2,7.5 saves just those seconds as PNG; KEEP=1 keeps the lossless masters.
// The site stays untouched: the exit that closes the loop is added to src/stage.js only while serving it here.
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import assert from 'node:assert/strict'

const FPS = 60, LENGTH = 25
const CLICK = 4.95                                   // starts the music, just before David comes in at 5 s
const LEAVE = 20.9, FIGURE_OUT = 21.3, WORD_OUT = 22.95, DARK = [23.3, 24.9]
// Window size in CSS pixels; recorded at 1.5x.
// Cursor: [from second, to second, x, y, bend], x and y from 0 to 1. Between moves it rests.
const FORMATS = {
  '16x9': { size: [1280, 720], start: [-.03, .86], moves: [
    [2.9, 3.6, .09, .53, .1], [3.7, 4.85, .5, .48, .03], [5.5, 6.7, .64, .33, -.15], [7.3, 8.5, .88, .2, .12], [9, 10.5, .12, .27, -.12],
    [11, 12.1, .25, .84, .12], [12.1, 13.5, .78, .8, .14], [13.7, 14.9, .6, .12, .18], [15.2, 16.5, .045, .058, -.12],
    [17.5, 18.5, .2, .5, .15], [18.5, 20, .86, .5, -.03], [20.1, LEAVE, 1.04, .72, .1]] },
  // On a phone the hint would be too small to read.
  '4x5': { size: [720, 900], start: [-.04, .8], css: '#hint{font-size:18px}', moves: [
    [2.9, 3.6, .09, .51, .1], [3.7, 4.85, .5, .48, .03], [5.5, 6.7, .7, .33, -.15], [7.3, 8.5, .92, .17, .12], [9, 10.5, .08, .27, -.12],
    [11, 12.1, .2, .86, .12], [12.1, 13.5, .84, .82, .14], [13.7, 14.9, .68, .09, .18], [15.2, 16.5, .075, .05, -.12],
    [17.5, 18.5, .14, .5, .15], [18.5, 20, .9, .5, -.03], [20.1, LEAVE, 1.06, .72, .1]] },
  // The interface moves in from the edges: Instagram covers them with its own.
  '9x16': { size: [720, 1280], start: [-.04, .57], css: '#brand{top:187px;left:40px}#sound{top:184px;right:28px}#hint{left:40px;bottom:420px;font-size:18px}', moves: [
    [2.9, 3.6, .09, .51, .1], [3.7, 4.85, .5, .49, .03], [5.5, 6.7, .7, .4, -.15], [7.3, 8.5, .9, .26, .12], [9, 10.5, .08, .34, -.12],
    [11, 12.1, .2, .74, .12], [12.1, 13.5, .84, .72, .14], [13.7, 14.9, .68, .22, .18], [15.2, 16.5, .085, .165, -.12],
    [17.5, 18.5, .14, .5, .15], [18.5, 20, .9, .5, -.03], [20.1, LEAVE, 1.06, .66, .1]] }
}

const [out = 'teaser', pick = Object.keys(FORMATS).join(), only] = process.argv.slice(2)
await mkdir(out, { recursive: true })

function cursor({ start, moves }, t) {
  let from = start
  for (const [a, b, x, y, bend] of moves) {
    if (t < a) return from
    if (t < b) {
      const u = (t - a) / (b - a), s = u ** 3 * (10 - 15 * u + 6 * u * u), arc = Math.sin(Math.PI * s) * bend
      const dx = x - from[0], dy = y - from[1]
      return [from[0] + dx * s - dy * arc, from[1] + dy * s + dx * arc]
    }
    from = [x, y]
  }
  return from
}

const swap = (code, from, to) => {
  assert.equal(code.split(from).length, 2, 'src/stage.js changed: ' + from)
  return code.replace(from, () => to)
}
const exit = { name: 'teaser-exit', enforce: 'pre', transform(code, id) {
  if (!id.endsWith('/src/stage.js')) return
  code = swap(code, 'a.elapsed += dt', 'a.elapsed += a.leaving ? -dt : dt')
  code = swap(code, 'if (arriving?.t === 1) {', 'if (arriving?.leaving) { if (arriving.elapsed <= 0) arriving = null } else if (arriving?.t === 1) {')
  code = swap(code, 'arriving = { part, seconds,', 'arriving = part.userData.way = { part, seconds,')
  return swap(code, '  return {\n    render,', `  return window.teaser = {
    leave(i, seconds, stagger) {
      const way = { ...parts[i].userData.way, seconds, stagger, leaving: true }
      shown.delete(parts[i])
      way.elapsed = seconds + stagger * (way.pieces().length - 1)
      arriving = way
      advance(0)
    },
    render,`)
} }

// Runs in the page before anything else: one clock for scripts, timers, frames and CSS.
function clock() {
  const native = { raf: requestAnimationFrame.bind(window), timeout: setTimeout.bind(window), clear: clearTimeout.bind(window) }
  let now = 1000, id = 1e6, frames = new Map(), timers = new Map()
  const births = new Map()
  performance.now = () => now
  window.requestAnimationFrame = f => { frames.set(++id, f); return id }
  window.cancelAnimationFrame = i => frames.delete(i)
  window.setTimeout = (f, ms = 0, ...rest) => {
    if (ms < 100) return native.timeout(f, ms, ...rest)
    timers.set(++id, [now + ms, () => f(...rest)])
    return id
  }
  window.clearTimeout = i => { if (!timers.delete(i)) native.clear(i) }
  function hold() {
    for (const a of document.getAnimations()) {
      if (!births.has(a)) { births.set(a, now); a.pause() }
      const t = now - births.get(a)
      if (t >= a.effect.getComputedTiming().endTime) a.finish()
      else a.currentTime = t
    }
  }
  let held = true
  native.raf(function watch() { if (held) { hold(); native.raf(watch) } })
  const breathe = () => new Promise(done => native.timeout(done, 0))
  window.advanceTo = async ms => {
    held = false
    await new Promise(done => native.raf(done))
    now = 1000 + ms
    for (const [i, [due, f]] of [...timers]) if (due <= now + .01) { timers.delete(i); f() }
    await breathe()
    const batch = [...frames.values()]
    frames = new Map()
    for (const f of batch) f(now)
    hold()
    await breathe(); await breathe()
    hold()
    await new Promise(done => native.raf(done))
  }
}

const ARROW = `<svg width="30" height="44" viewBox="0 0 15 22" style="display:block;filter:drop-shadow(0 1px 2px #0008)"><path d="M1 1v16.2l3.9-3.7 2.5 6 2.6-1.1-2.5-5.9h5.3z" fill="#000" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>`

async function record(name) {
  const format = FORMATS[name], [width, height] = format.size
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.5 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.addInitScript(clock)
  await page.goto(origin + '?verify&intro')
  // Polled from here: the page's own timers are stopped.
  for (let tries = 0; !await page.evaluate(() => !!(window.deriva && window.teaser)); tries++) {
    assert(tries < 300, 'the scene never loaded ' + errors)
    await page.waitForTimeout(200)
  }
  await page.waitForTimeout(4000)                  // shaders compile with the clock stopped
  await page.evaluate(({ css, arrow }) => {
    const style = document.createElement('style')
    style.textContent = `main::before{filter:opacity(var(--bg,1))}#brand,#sound{filter:opacity(var(--ui,1))}${css || ''}
      #cursor{position:fixed;left:0;top:0;z-index:99;pointer-events:none}#cursor svg{transform-origin:2px 2px}
      #ring{position:absolute;left:-30px;top:-30px;width:64px;height:64px;box-sizing:border-box;border:1.5px solid #e8d6bc;border-radius:50%;opacity:0}`
    document.head.append(style)
    document.body.insertAdjacentHTML('beforeend', `<div id="cursor"><i id="ring"></i>${arrow}</div>`)
  }, { css: format.css, arrow: ARROW })
  const cdp = await page.context().newCDPSession(page)
  // A session of its own captures at 1x unless it is told the scale too.
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile: false })
  const stills = process.env.ONLY?.split(',').map(Number)
  const ffmpeg = stills ? null : spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', FPS, '-i', '-',
    '-c:v', 'libx264rgb', '-crf', 0, '-preset', 'ultrafast', `${out}/master-${name}.mkv`].map(String), { stdio: ['pipe', 'inherit', 'inherit'] })
  const closed = ffmpeg && new Promise(done => ffmpeg.on('close', done))
  const track = []
  let last = []
  for (let i = 0; i < FPS * LENGTH; i++) {
    const t = i / FPS, at = s => i === Math.round(s * FPS)
    const [x, y] = cursor(format, t), gone = t < format.moves[0][0] || t >= LEAVE
    track.push(gone ? 0 : Math.max(-1, Math.min(1, 2 * x - 1)))
    if (!gone && (x !== last[0] || y !== last[1])) await page.mouse.move(Math.max(0, Math.min(width - 1, x * width)), Math.max(0, Math.min(height - 1, y * height)))
    last = [x, y]
    if (at(CLICK)) { await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(400) }
    if (at(LEAVE)) await page.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')))
    if (at(FIGURE_OUT)) await page.evaluate(() => window.teaser.leave(1, 1.6, 0))
    if (at(WORD_OUT)) await page.evaluate(() => window.teaser.leave(0, 1.05, .09))
    const dark = Math.max(0, Math.min(1, (t - DARK[0]) / (DARK[1] - DARK[0]))), click = t - CLICK
    await page.evaluate(async ({ ms, x, y, gone, bg, click }) => {
      const c = document.querySelector('#cursor'), root = document.documentElement.style
      c.style.display = gone ? 'none' : ''
      c.style.transform = `translate(${x - 2}px,${y - 2}px)`
      c.querySelector('svg').style.transform = `scale(${1 - .14 * Math.exp(-(((click - .02) / .09) ** 2))})`
      const u = Math.min(1, Math.max(0, click / .7)), ring = c.querySelector('#ring').style
      ring.opacity = click >= 0 && u < 1 ? .8 * (1 - u) : 0
      ring.transform = `scale(${.2 + .8 * (1 - (1 - u) ** 3)})`
      root.setProperty('--bg', bg)
      root.setProperty('--ui', bg)
      await window.advanceTo(ms)
    }, { ms: t * 1000, x: x * width, y: y * height, gone, bg: 1 - dark * dark * (3 - 2 * dark), click })
    const still = stills?.some(at)
    if (stills && !still) continue
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: !still })
    const png = Buffer.from(data, 'base64')
    if (still) await writeFile(`${out}/${name}-${t}.png`, png)
    else if (!ffmpeg.stdin.write(png)) await new Promise(done => ffmpeg.stdin.once('drain', done))
    if (i % 300 === 0) console.log(name, t + ' s', await page.evaluate(() => JSON.stringify(window.entrance())))
  }
  ffmpeg?.stdin.end()
  await closed
  await page.close()
  assert.deepEqual(errors, [])
  return track
}

/** The music of the site with its chance removed, leaning with the cursor, and joined end to start. */
async function music(track) {
  const page = await browser.newPage()
  await page.goto(origin + '?verify')
  const wav = await page.evaluate(async ({ track, FPS, LENGTH, CLICK, FIGURE_OUT }) => {
    const { music } = await import('/src/music.js')
    const rate = 48000, JOIN = 4, ENTER = 5.2                 // the chord changes as David appears
    const START = .1 + 19 - ENTER                             // the first chord lasts 19 s
    const ctx = new OfflineAudioContext(2, (START + LENGTH + JOIN) * rate, rate)
    let s = 11, script = []
    const piece = music(ctx, ctx.destination, () => script.length ? script.shift() : (s = s * 16807 % 2147483647) / 2147483647)
    // Order of the draws in chord(): four voices, length, first note, notes; three for each note; thud, its echo, the approach.
    const voices = [.1, .5, .3, .6], bells = [.8, .3, .5, .55,  .6, .75, .4, .6,  .7, .2, .6, .65,  .6, .6, .5, .5]
    script = [...voices, 0, .2, .9, ...bells, .3, .9, .1]     // ends in a rise that stops when he appears
    piece.advance(.2)
    script = [...voices, .45, .25, .9, ...bells, .42, .1, .9] // a double thud as he settles, then the question
    piece.advance(START + ENTER + .2)
    script = [...voices, .5, .9, .9, ...bells, 1, .9, .9]
    piece.advance(START + LENGTH + JOIN)
    for (let i = 0; i < (LENGTH + JOIN) * FPS; i += 3) {
      const x = track[i % track.length]
      ctx.suspend(START + i / FPS).then(() => { piece.lean(x); ctx.resume() })
    }
    const long = await ctx.startRendering()
    // Circular: what follows the last second fades into the first ones.
    const n = LENGTH * rate, from = Math.round(START * rate), ring = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: rate })
    for (let c = 0; c < 2; c++) {
      const a = long.getChannelData(c), b = ring.getChannelData(c)
      for (let i = 0; i < n; i++) {
        const u = Math.min(1, i / (JOIN * rate)) * Math.PI / 2
        b[i] = a[from + i] * Math.sin(u) + (u < Math.PI / 2 ? a[from + n + i] * Math.cos(u) : 0)
      }
    }
    // Heard from another room until the click, and again at the end. Three laps, keeping the last: the filter has no seam either.
    const wet = new OfflineAudioContext(2, 3 * n, rate), source = new AudioBufferSourceNode(wet, { buffer: ring, loop: true })
    const door = new BiquadFilterNode(wet, { type: 'lowpass', frequency: 420, Q: .3 }), level = new GainNode(wet, { gain: .42 })
    for (let lap = 0; lap < 3; lap++) {
      const o = lap * LENGTH
      for (const [param, shut, open] of [[door.frequency, 420, 16000], [level.gain, .42, 1]]) {
        param.setValueAtTime(shut, o + CLICK)
        param.exponentialRampToValueAtTime(open, o + CLICK + 1.8)
        param.setValueAtTime(open, o + FIGURE_OUT)
        param.exponentialRampToValueAtTime(shut, o + LENGTH - .3)
      }
    }
    source.connect(door).connect(level).connect(wet.destination)
    source.start()
    const done = await wet.startRendering(), pcm = new Float32Array(2 * n)
    for (let c = 0; c < 2; c++) { const d = done.getChannelData(c); for (let i = 0; i < n; i++) pcm[2 * i + c] = d[2 * n + i] }
    const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([pcm])) })
    return url.slice(url.indexOf(',') + 1)
  }, { track, FPS, LENGTH, CLICK, FIGURE_OUT })
  await writeFile(`${out}/music.f32`, Buffer.from(wav, 'base64'))   // stereo, 48 kHz, 32-bit float
  await page.close()
}

const run = (...args) => new Promise((done, fail) => spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args.map(String)], { stdio: 'inherit' })
  .on('close', code => code ? fail(new Error('ffmpeg ' + code)) : done()))

/** Masters for small speakers and writes the files to upload, with a cover each: the first frame is black. */
async function encode(names) {
  // Three laps through the limiter, keeping the middle one, so the loop stays whole.
  await run('-f', 'f32le', '-ar', 48000, '-ac', 2, '-stream_loop', 2, '-i', `${out}/music.f32`, '-af',
    `highpass=f=28,bass=g=-3:f=70,equalizer=f=520:t=o:w=2.2:g=5,volume=4.5dB,alimiter=limit=.8:attack=8:release=180:level=0:latency=1,atrim=${LENGTH}:${2 * LENGTH},asetpts=PTS-STARTPTS`,
    '-c:a', 'pcm_s24le', `${out}/deriva-loop.wav`)
  for (const name of names) {
    const fps = name === '9x16' ? 30 : 60                  // Instagram serves 30
    await run('-i', `${out}/master-${name}.mkv`, '-i', `${out}/deriva-loop.wav`, '-map', '0:v', '-map', '1:a',
      // Rounding straight to 8 bits tints the dark gradient in green and violet rings: go through 10 and dither.
      // A trace of grain keeps the dark gradient from breaking into bands when each network compresses it again.
      '-vf', `fps=${fps},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p10le,scale=sws_dither=ed,format=yuv420p,noise=c0s=3:c0f=t`,
      '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-crf', 16, '-maxrate', '12M', '-bufsize', '24M', '-g', fps, '-bf', 2,
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-c:a', 'aac', '-b:a', '256k', '-t', LENGTH, '-movflags', '+faststart', `${out}/deriva-${name}.mp4`)
    await run('-ss', 8.7, '-i', `${out}/master-${name}.mkv`, '-frames:v', 1, '-q:v', 2, `${out}/deriva-${name}-cover.jpg`)
  }
}

if (only === 'encode') {
  await encode(pick.split(','))
  process.exit()
}
const server = await createServer({ plugins: [exit], server: { host: '127.0.0.1', port: 5186, strictPort: true, hmr: false, watch: null }, cacheDir: '.cache/vite-teaser', logLevel: 'warn' })
await server.listen()
const origin = 'http://127.0.0.1:5186/'
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--mute-audio', '--disable-background-networking', '--force-color-profile=srgb'] })
try {
  if (only !== 'music') for (const name of pick.split(',')) await record(name)
  if (!process.env.ONLY) await music(Array.from({ length: FPS * LENGTH }, (_, i) => {
    const t = i / FPS, f = FORMATS['16x9']
    return t < f.moves[0][0] || t >= LEAVE ? 0 : Math.max(-1, Math.min(1, 2 * cursor(f, t)[0] - 1))
  }))
  if (!process.env.ONLY && !only) {
    await encode(pick.split(','))
    if (!process.env.KEEP) for (const file of ['music.f32', ...pick.split(',').map(n => `master-${n}.mkv`)]) await rm(`${out}/${file}`)
  }
} finally {
  await browser.close()
  await server.close()
}
