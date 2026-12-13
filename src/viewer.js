import { MathUtils, Vector2 } from 'three/webgpu'

const FOCAL = .78   // of the webcam, in shares of the longer side of its picture: about 65° across
const FACE = .145   // metres, width of the face as the network frames it. Tells how far away the person is
const PATIENCE = 1   // seconds without a face before giving the viewer up
// Detection trembles a little. A still head is smoothed a lot and a moving one barely.
const CALM = 3, AGILE = 14
const RETRY = 5   // seconds before trying a webcam that failed again, and without news before declaring it failed
const STORE = 'deriva.webcam'

/** Finds the viewer's head with the webcam and tells where it is as seen from David's eyes. The pictures never leave
 *  the browser. `rise` is how many metres above the webcam his eyes are; `label`, part of the name of the webcam. */
export function viewer({ rise = 0, label = '', insist = false } = {}) {
  const at = new Vector2(), seen = new Vector2()   // how far right and up, per metre away from the screen
  const video = document.createElement('video')
  video.muted = video.playsInline = true
  // Where the webcam points. Until it is calibrated: straight ahead or, below the screen, up to somebody 2.5 m away.
  const aim = { pan: 0, tilt: Math.atan(rise / 2.5), ...JSON.parse(localStorage.getItem(STORE)) }
  let worker = null, state = 'off', busy = true, frame = -1, since = Infinity, quiet = 0, distance = 0
  let readings = null, last = {}, complaint = ''

  function receive({ data }) {
    if (data.error) return fail(data.error)
    busy = false
    quiet = 0
    if (data.ready) return state = 'on'
    last = data
    if (!data.face) return
    const [x, y, size] = data.face, far = FACE * FOCAL / size, fresh = since > PATIENCE
    distance = fresh || Math.abs(far / distance - 1) > .35 ? far : MathUtils.lerp(distance, far, .1)   // a leap is somebody else
    // The webcam faces the viewer, so their right is its left.
    const side = Math.atan(-x / FOCAL), up = Math.atan(y / FOCAL)
    readings?.push({ side, up })
    seen.set(Math.tan(side + aim.pan), Math.tan(up + aim.tilt) - rise / distance)
    if (fresh) at.copy(seen)
    else at.lerp(seen, 1 - Math.exp(-since * CALM - AGILE * at.distanceTo(seen)))
    since = 0
  }
  function fail(reason) {
    state = 'off'
    since = Infinity
    video.srcObject?.getTracks().forEach(track => track.stop())
    video.srcObject = null
    if (worker) worker.onmessage = worker.onerror = null
    worker?.terminate()
    worker = null
    busy = true
    if (complaint !== String(reason)) console.info('Sin cámara web:', complaint = String(reason))
    // A refusal is an answer; anything else, such as an unplugged cable, may get better.
    if (insist || reason?.name !== 'NotAllowedError') setTimeout(start, RETRY * 1000)
  }
  async function connect() {
    const ask = extra => navigator.mediaDevices.getUserMedia({ audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, ...extra } })
    const stream = await ask({ facingMode: 'user' })
    if (!label) return stream
    // The names are only known once there is permission.
    const named = text => text.toLowerCase().includes(label.toLowerCase())
    if (named(stream.getVideoTracks()[0].label)) return stream
    stream.getTracks().forEach(track => track.stop())
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput')
    const wanted = cameras.find(d => named(d.label))
    if (!wanted) throw new Error(`ninguna se llama «${label}». Hay: ${cameras.map(d => d.label).join(', ')}`)
    return ask({ deviceId: { exact: wanted.deviceId } })
  }
  /** Asks for permission. Without a webcam, or without permission, nothing changes. */
  async function start() {
    if (state !== 'off') return
    state = 'starting'
    try {
      if (!navigator.mediaDevices) throw new DOMException('la página necesita https', 'NotAllowedError')
      video.srcObject = await connect()
      video.srcObject.getVideoTracks()[0].onended = () => fail('se desconectó')
      await video.play()
      worker = new Worker(new URL('./viewer.worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = receive
      worker.onerror = event => fail(event.message)
    } catch (error) { fail(error) }
  }

  return {
    start, video,
    get on() { return state === 'on' },
    /** Once per drawn frame. Returns where the viewer is, or null if there is nobody. */
    tick(dt) {
      since += dt
      if (state === 'on' && (quiet += dt) > RETRY) fail('dejó de responder')
      // Counted by frames: the clock of the video goes on even when the webcam is gone.
      const { totalVideoFrames } = video.getVideoPlaybackQuality()
      if (!busy && totalVideoFrames !== frame) {
        busy = true
        frame = totalVideoFrames
        createImageBitmap(video).then(image => worker?.postMessage(image, [image]), () => { busy = false })
      }
      return since < PATIENCE ? at : null
    },
    /** Whoever stands in front for the next second is somebody David looks at straight. False if nobody does. */
    async calibrate() {
      readings = []
      await new Promise(done => setTimeout(done, 1000))
      const list = readings
      readings = null
      if (list.length < 5) return false
      const mean = key => list.reduce((sum, r) => sum + r[key], 0) / list.length
      aim.pan = -mean('side')
      aim.tilt = Math.atan(rise / distance) - mean('up')
      localStorage.setItem(STORE, JSON.stringify(aim))
      return true
    },
    report: () => ({ state, at: since < PATIENCE ? at.toArray() : null, distance, aim: { ...aim }, tensors: last.tensors, spent: last.spent })
  }
}
