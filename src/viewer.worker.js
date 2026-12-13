import * as tf from '@tensorflow/tfjs-core'
import { loadGraphModel } from '@tensorflow/tfjs-converter'
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import plain from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url'
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url'

// BlazeFace sees a square of 128 pixels. The whole picture squeezed into it loses anybody beyond a metre, so it gets
// windows of the picture instead, LOOKS at a time: one stays with the person and the rest keep searching.
const SIDE = 128, LOOKS = 4
const SURE = .75, ENOUGH = .5   // score to notice a face, and to keep following it
const LOYALTY = 1.5   // how much larger (closer) another face must be to take the attention away
const CONFIRM = 3, FORGET = 12   // frames in a row to believe in a face, and to let it go

const canvas = new OffscreenCanvas(SIDE, SIDE * LOOKS)
const ctx = canvas.getContext('2d', { willReadFrequently: true })
// Where each of the 896 answers of the network is anchored.
const anchors = [[8, 2], [16, 6]].flatMap(([stride, each]) => Array.from({ length: (SIDE / stride) ** 2 * each }, (_, i) => {
  const cell = Math.floor(i / each), row = SIDE / stride
  return [(cell % row + .5) * stride, (Math.floor(cell / row) + .5) * stride]
}))
let person = null, streak = 0, missed = 0, windows = null, shape = '', turn = 0, close = null

const clamp = (v, low, high) => Math.min(high, Math.max(low, v))

/** Windows of the full height for whoever is near and of half of it for whoever is far, overlapping enough
 *  for a face never to be cut by all of them. */
function tile(width, height) {
  const spread = (length, side) => {
    const n = Math.ceil((length - side) / (side * .6)) + 1
    return Array.from({ length: n }, (_, i) => n > 1 ? (length - side) * i / (n - 1) : 0)
  }
  const full = Math.min(width, height)
  return [full, full / 2].flatMap(side => spread(height, side).flatMap(top => spread(width, side).map(left => ({ left, top, side }))))
}
function around({ x, y, size }, width, height, room = 3.6) {
  const side = clamp(size * room, SIDE / 2, Math.min(width, height))
  return { side, left: clamp(x - side / 2, 0, width - side), top: clamp(y - side / 2, 0, height - side) }
}

async function prepare() {
  // On the processor, not on the graphics card: that one is busy with the marble, and waiting for it takes longer.
  setWasmPaths({ 'tfjs-backend-wasm.wasm': plain, 'tfjs-backend-wasm-simd.wasm': simd, 'tfjs-backend-wasm-threaded-simd.wasm': threaded })
  await tf.setBackend('wasm')
  const model = await loadGraphModel('/blazeface/model.json')
  await faces(model, canvas, [])   // the first run is slow
  return model
}
const ready = prepare()
ready.then(() => postMessage({ ready: true }), error => postMessage({ error: String(error) }))

/** Every face in those windows, in pixels of the picture: the point between the eyes and the width. */
async function faces(model, picture, list) {
  list.forEach((w, i) => ctx.drawImage(picture, w.left, w.top, w.side, w.side, 0, i * SIDE, SIDE, SIDE))
  const output = tf.tidy(() => {
    const pixels = tf.cast(tf.browser.fromPixels(ctx.getImageData(0, 0, SIDE, SIDE * LOOKS)), 'float32')
    return model.predict(tf.reshape(tf.sub(tf.div(pixels, 127.5), 1), [LOOKS, SIDE, SIDE, 3]))
  })
  const values = await output.data(), each = values.length / LOOKS / anchors.length
  output.dispose()
  return list.flatMap((w, i) => {
    const found = []
    anchors.forEach(([ax, ay], k) => {
      const at = (i * anchors.length + k) * each, score = 1 / (1 + Math.exp(-values[at]))
      if (score < ENOUGH) return
      // After the score: box centre and size, then the points, with the two eyes first.
      found.push({ score, x: ax + (values[at + 5] + values[at + 7]) / 2, y: ay + (values[at + 6] + values[at + 8]) / 2, size: values[at + 3] })
    })
    found.sort((a, b) => b.score - a.score)
    const result = []
    while (found.length) {
      // Neighbouring answers about one face are averaged: it trembles less than keeping only the best.
      const best = found[0], sum = { x: 0, y: 0, size: 0, weight: 0 }
      for (let k = found.length - 1; k >= 0; k--) {
        const f = found[k]
        if (Math.hypot(f.x - best.x, f.y - best.y) > best.size * .6) continue
        for (const key of ['x', 'y', 'size']) sum[key] += f[key] * f.score
        sum.weight += f.score
        found.splice(k, 1)
      }
      const scale = w.side / SIDE / sum.weight
      result.push({ score: best.score, x: w.left + sum.x * scale, y: w.top + sum.y * scale, size: sum.size * scale, close: w === close })
    }
    return result
  })
}

onmessage = ({ data }) => find(data).then(postMessage, error => postMessage({ error: String(error) }))

/** Answers with [x, y, size] of whoever deserves attention, from the centre of the picture in shares of its longer
 *  side: x to the right, y up. Null without a face. */
async function find(picture) {
  const model = await ready, started = performance.now(), { width, height } = picture
  if (shape !== width + 'x' + height) {
    shape = width + 'x' + height
    windows = tile(width, height)
    person = close = null
  }
  const list = close ? [close] : []
  while (list.length < LOOKS) list.push(windows[turn++ % windows.length])
  const all = await faces(model, picture, list)
  picture.close()

  const same = f => person && Math.hypot(f.x - person.x, f.y - person.y) < person.size * (1 + missed * .2)
  // The window that stays with the person has the steadiest reading.
  const still = all.filter(same).sort((a, b) => b.close - a.close || b.score - a.score)[0]
  const other = all.filter(f => !same(f) && f.score > SURE).sort((a, b) => b.size - a.size)[0]
  if (other && (!person || still && other.size > still.size * LOYALTY || !still && missed >= 3)) {
    person = other
    streak = 1
    missed = 0
  } else if (still) {
    person = still
    streak++
    missed = 0
  } else if (person && ++missed > FORGET) person = null

  if (!person) close = null
  else if (missed) close = around(person, width, height, 5.5)
  else {
    // Moves only when the face nears its edge or no longer fits: a window in constant motion makes the reading tremble.
    const { left, top, side } = close ?? { side: 0 }, share = person.size / side
    const off = Math.max(Math.abs(person.x - left - side / 2), Math.abs(person.y - top - side / 2))
    if (!close || off > side * .18 || share < .2 || share > .4) close = around(person, width, height)
  }
  const longer = Math.max(width, height)
  return { face: person && !missed && streak >= CONFIRM ? [(person.x - width / 2) / longer, (height / 2 - person.y) / longer, person.size / longer] : null,
    tensors: tf.memory().numTensors, spent: performance.now() - started }
}
