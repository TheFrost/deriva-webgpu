/** DERIVA: an original ambient piece, written as code and synthesised live. No samples.
 *
 *  The ground (bass) keeps sliding under chords that hardly move, so no chord ever feels like home. Over it, a
 *  four-note question that always stops on an unstable note, and sometimes before finishing. Durations, pauses and
 *  accents are drawn at random: it never plays twice the same way. */

// MIDI notes. `bass` is the ground, `pad` the four held voices, `theme` the question.
const CHORDS = [
  { bass: 26, pad: [45, 52, 53, 60], theme: [74, 69, 70, 64] },   // D   the closest thing to a place
  { bass: 34, pad: [45, 50, 52, 60], theme: [74, 69, 72, 64] },   // B♭  the floor rises, the voices stay
  { bass: 27, pad: [46, 50, 55, 57], theme: [74, 67, 70, 69] },   // E♭  a semitone above D
  { bass: 28, pad: [46, 50, 55, 57], theme: [74, 67, 70, 64] },   // E   same voices, the floor moves
  { bass: 33, pad: [46, 52, 55, 61], theme: [73, 69, 70, 64] },   // A   tension that asks for D...
  { bass: 31, pad: [46, 50, 57, 62], theme: [74, 67, 69, 65] }    // G   ...and does not get it
]
const CHORD = [19, 27]      // seconds each one lasts, shortest and longest
const GLIDE = 2.2           // how lazily bass and voices slide to the next chord
const BREATH = 10           // seconds; the length of David's floating loop
const ROOM = 7              // seconds of reverberation
const LEVEL = { low: .24, pad: .1, far: .26, air: .06, room: 1.1, out: .44 }
// How far each layer leans towards the pointer, 0 to 1. The bass leans least: it has to keep holding the floor.
const LEAN = { low: .4, pad: .85, far: 1, room: .7 }
const FOLLOW = .45          // seconds it takes to lean: it drifts over there, it does not jump

const hz = note => 440 * 2 ** ((note - 69) / 12)

export function music(ctx, output, random = Math.random) {
  const between = (a, b) => a + (b - a) * random()
  const gain = (value, ...to) => link(new GainNode(ctx, { gain: value }), to)
  const filter = (type, frequency, Q, ...to) => link(new BiquadFilterNode(ctx, { type, frequency, Q }), to)
  const osc = (type, frequency, detune, ...to) => {
    const o = link(new OscillatorNode(ctx, { type, frequency, detune }), to)
    o.start()
    return o
  }
  /** Slow movement that never stops, added to any parameter. */
  const sway = (param, seconds, depth) => osc('sine', 1 / seconds, 0, gain(depth, param))
  function link(node, to) {
    for (const target of to) node.connect(target)
    return node
  }

  // Mix: every layer has its own panner, and so does the room.
  const limiter = link(new DynamicsCompressorNode(ctx, { threshold: -12, knee: 12, ratio: 6, attack: .02, release: .5 }), [output])
  const out = gain(LEVEL.out, limiter)
  const panner = () => link(new StereoPannerNode(ctx), [out])
  const pan = { low: panner(), pad: panner(), far: panner(), room: panner() }
  const room = new ConvolverNode(ctx, { buffer: hall(ctx, random) })
  room.connect(gain(LEVEL.room, pan.room))
  const low = gain(LEVEL.low, pan.low)
  const pad = gain(LEVEL.pad, pan.pad, gain(.6, room))
  const far = gain(LEVEL.far, pan.far, room)
  // With the pointer still, the high layers keep wandering a little.
  sway(pan.pad.pan, 31, .12)
  sway(pan.far.pan, 23, .18)

  // Ground: two sines that beat against each other, breathing with the body. Saturation adds the harmonics that
  // let small speakers suggest a note they cannot play.
  const warmth = new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(2.2 * (i / 512 - 1))), oversample: '2x' })
  warmth.connect(filter('lowpass', 210, .5, low))
  const breath = gain(.62, warmth)
  sway(breath.gain, BREATH, .24)
  const ground = [
    osc('sine', hz(CHORDS[0].bass), 0, gain(.5, breath)),
    osc('sine', hz(CHORDS[0].bass), 7, gain(.34, breath)),
    osc('triangle', hz(CHORDS[0].bass + 12), -4, gain(.26, breath))
  ]
  const GROUND = [0, 0, 12]

  // Voices: each swells and opens on its own clock, so the chord keeps changing colour without changing notes.
  const voices = CHORDS[0].pad.map((note, i) => {
    const place = link(new StereoPannerNode(ctx, { pan: [-.5, .35, -.2, .6][i] }), [pad])
    const swell = gain(.55, place)
    sway(swell.gain, [17, 23, 13, 29][i], .4)
    const tone = filter('lowpass', 520, .8, swell)
    sway(tone.frequency, [37, 19, 41, 27][i], 260)
    const pair = [-7, 7].map(cents => osc('sawtooth', hz(note), cents, tone))
    for (const o of pair) sway(o.detune, between(5, 9), 5)
    return pair
  })

  // Air: noise through a band that wanders, like wind heard from inside.
  const wind = noise(ctx, 9, random)
  const hiss = filter('bandpass', 420, .9, gain(LEVEL.air, pan.pad, room))
  sway(hiss.frequency, 21, 230)
  const gust = gain(.6, hiss)
  sway(gust.gain, 14, .4)
  const blow = link(new AudioBufferSourceNode(ctx, { buffer: wind, loop: true }), [gust])
  blow.start()

  // Echo: each repeat falls on the other side.
  const echo = [new DelayNode(ctx, { delayTime: .83, maxDelayTime: 2 }), new DelayNode(ctx, { delayTime: 1.21, maxDelayTime: 2 })]
  echo.forEach((delay, i) => {
    delay.connect(link(new StereoPannerNode(ctx, { pan: i ? .7 : -.7 }), [gain(.5, far)]))
    delay.connect(filter('lowpass', 1400, .3, gain(.52, echo[1 - i])))
  })

  const until = (sources, at) => sources.forEach(s => s.stop(at))

  /** One note of the question: soft glass, far away. */
  function bell(note, at, force) {
    const place = link(new StereoPannerNode(ctx, { pan: between(-.6, .6) }), [far, gain(.4, echo[0])])
    const body = gain(0, place), shimmer = gain(0, body)
    body.gain.setValueAtTime(0, at)
    body.gain.linearRampToValueAtTime(force, at + .06)
    body.gain.setTargetAtTime(0, at + .06, 1.5)
    shimmer.gain.setValueAtTime(.3, at)
    shimmer.gain.setTargetAtTime(0, at, .35)
    const parts = [
      new OscillatorNode(ctx, { frequency: hz(note), detune: between(-6, 6) }),
      new OscillatorNode(ctx, { frequency: hz(note) * 2.76 })
    ]
    parts[0].connect(body)
    parts[1].connect(shimmer)
    parts.forEach(o => o.start(at))
    until(parts, at + 11)
  }

  /** Something very large, very far below. */
  function thud(at, force) {
    const body = gain(0, low, gain(.5, room))
    body.gain.setValueAtTime(0, at)
    body.gain.linearRampToValueAtTime(force, at + .03)
    body.gain.setTargetAtTime(0, at + .03, .9)
    const drum = new OscillatorNode(ctx, { frequency: 78 })
    drum.frequency.setValueAtTime(78, at)
    drum.frequency.setTargetAtTime(34, at, .16)
    drum.connect(body)
    drum.start(at)
    until([drum], at + 7)
  }

  /** Suspense: air and a semitone that grow towards `at` and are cut off as they arrive. */
  function approach(note, at) {
    const from = at - 6.5
    const body = gain(0, far)
    body.gain.setValueAtTime(.0005, from)
    body.gain.exponentialRampToValueAtTime(.3, at)
    body.gain.setTargetAtTime(0, at, .12)
    const band = filter('bandpass', 180, 1.6, gain(1.4, body))
    band.frequency.setValueAtTime(180, from)
    band.frequency.exponentialRampToValueAtTime(950, at)
    const rush = link(new AudioBufferSourceNode(ctx, { buffer: wind, loop: true }), [band])
    const rub = [0, 1].map(step => link(new OscillatorNode(ctx, { type: 'triangle', frequency: hz(note + step) }), [gain(.2, body)]))
    for (const s of [rush, ...rub]) s.start(from)
    until([rush, ...rub], at + 1.5)
  }

  /** Writes one whole chord starting at `at` and returns when the next one is due. */
  function chord({ bass, pad, theme }, at) {
    ground.forEach((o, i) => o.frequency.setTargetAtTime(hz(bass + GROUND[i]), at, GLIDE))
    // The voices do not leave together.
    voices.forEach((pair, i) => {
      const leave = at + between(0, 5), note = pad[i]
      for (const o of pair) o.frequency.setTargetAtTime(hz(note), leave, GLIDE * .7)
    })
    const end = at + between(...CHORD)

    let t = at + between(4, 8)
    const notes = random() < .35 ? between(2, 4) | 0 : 4   // a third of the time, left unfinished
    for (const note of theme.slice(0, notes)) {
      bell(note, t, between(.32, .55))
      t += between(1.5, 3)
    }
    const hit = at + between(.5, 3)
    thud(hit, .8)
    if (random() < .5) thud(hit + .62, .5)                  // sometimes it sounds like a heart
    if (random() < .5) approach(pad[3], end)
    return end
  }

  let turn = 0, due = ctx.currentTime + .1
  return {
    /** Call now and then with a time slightly ahead of the clock. */
    advance(time) {
      while (due < time) due = chord(CHORDS[turn++ % CHORDS.length], due)
    },
    /** -1 is all the way left, 1 all the way right. */
    lean(x) {
      for (const layer in pan) pan[layer].pan.setTargetAtTime(x * LEAN[layer], ctx.currentTime, FOLLOW)
    }
  }
}

function noise(ctx, seconds, random) {
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: seconds * ctx.sampleRate, sampleRate: ctx.sampleRate })
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1
  }
  return buffer
}

/** Impulse response of a huge dark hall: noise that fades and loses its highs on the way. */
function hall(ctx, random) {
  const buffer = noise(ctx, ROOM, random)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    let held = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length
      held += (data[i] - held) * (.02 + .4 * (1 - t) ** 4)
      data[i] = held * Math.min(1, t * 60) * (1 - t) ** 3
    }
  }
  return buffer
}
