import { music } from './music.js'

const FADE = { first: 1.6, on: .5, off: .25 }   // time constants, in seconds

/** Plays the music and keeps the wave in the corner telling the truth: it only swells while there is sound.
 *  Browsers do not let a page play before the visitor clicks or taps, so the first click anywhere starts it.
 *  With `eager` it does not wait, which works in a browser that was told to allow it. */
export function sound(button, eager) {
  let ctx, master, piece, resting, wanted = false, side = 0

  function create() {
    ctx = new AudioContext({ latencyHint: 'playback' })
    master = new GainNode(ctx, { gain: 0 })
    master.connect(ctx.destination)
    piece = music(ctx, master)
    piece.lean(side)
    ctx.onstatechange = show
    setInterval(() => { if (ctx.state === 'running') piece.advance(ctx.currentTime + 3) }, 1000)
  }
  const sounding = () => wanted && ctx?.state === 'running'
  function show() { button.setAttribute('aria-pressed', String(sounding())) }

  function play(fade) {
    if (!ctx) create()
    clearTimeout(resting)
    piece.advance(ctx.currentTime + 3)
    ctx.resume().catch(() => {})
    master.gain.setTargetAtTime(1, ctx.currentTime, fade)
  }
  /** Fades out, then stops the clock: the music picks up where it was. */
  function rest() {
    master.gain.setTargetAtTime(0, ctx.currentTime, FADE.off)
    clearTimeout(resting)
    resting = setTimeout(() => ctx.suspend(), FADE.off * 6000)
  }
  function set(on) {
    const fade = ctx ? FADE.on : FADE.first
    wanted = on
    if (on) play(fade)
    else rest()
    show()
  }

  button.addEventListener('click', () => {
    removeEventListener('pointerup', first)
    set(!sounding())
  })
  function first(event) {
    if (button.contains(event.target)) return   // its own click decides
    removeEventListener('pointerup', first)
    set(true)
  }
  addEventListener('pointerup', first)
  if (eager) set(true)
  document.addEventListener('visibilitychange', () => {
    if (!wanted) return
    if (document.hidden) rest()
    else play(FADE.on)
  })

  function lean(x) {
    side = x
    piece?.lean(x)
  }
  addEventListener('pointermove', event => { if (event.pointerType === 'mouse') lean(2 * event.clientX / innerWidth - 1) })
  const centre = () => lean(0)
  addEventListener('blur', centre)
  document.documentElement.addEventListener('pointerleave', centre)
}
