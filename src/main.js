import { loadSculpture } from './model.js'
import { lighting } from './light.js'
import * as THREE from 'three/webgpu'
import { gaze } from './gaze.js'
import { carrara } from './stone.js'
import { floating } from './float.js'
import { air } from './air.js'

const status = document.querySelector('[role=status]')
const params = new URLSearchParams(location.search)
const debug = params.has('debug')
const verify = params.has('verify')
const bust = params.has('busto')

async function start() {
  const canvas = document.querySelector('canvas')
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = 1.2
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0x000000, 0)
  const [{ sculpture, clip }] = await Promise.all([loadSculpture('/david.glb'), renderer.init()])
  // The glTF root is a Group. Rendered on its own, three swaps in an empty Scene for the
  // shadow and environment passes, so neither would ever reach the stone.
  const scene = new THREE.Scene()
  scene.add(sculpture)
  const device = renderer.backend.device
  const backend = renderer.backend.isWebGPUBackend && device ? 'WebGPU' : 'WebGL 2'
  const info = device?.adapterInfo
  const gpu = info && { vendor: info.vendor, architecture: info.architecture, device: info.device,
    description: info.description, isFallbackAdapter: info.isFallbackAdapter }
  console.info('Deriva', backend, gpu)
  // Seen whole, he stands three times further away: the veining is drawn larger to match.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const block = { metresPerUnit: .62, veins: .62, stains: .26, clouds: .75 }
  const stone = carrara(block)
  const body = carrara({ ...block, breeze: reduced ? 0 : .0065 })
  sculpture.traverse(o => {
    if (!o.isMesh) return
    o.material = /Drap|Cuerpo/.test(o.name) ? body : stone
    o.castShadow = o.receiveShadow = true
    o.frustumCulled = false
  })
  lighting(scene, renderer)
  const camera = new THREE.PerspectiveCamera(24, 1, .5, 14)
  const loop = floating(sculpture, clip)
  const rig = gaze(sculpture, camera)
  const surroundings = air(scene, reduced)
  const root = sculpture.getObjectByName('Root')
  const ground = root.position.y
  const metrics = { backend, gpu, frames: 0 }
  let previous = 0, frozen = null

  function draw(now) {
    const dt = previous ? Math.min(.05, (now - previous) / 1000) : 0
    previous = now
    if (frozen !== null) loop.seek(frozen)
    else loop.tick(rig.reduced.matches ? 0 : dt)
    rig.tick(dt)
    surroundings.tick(root.position.y - ground)
    renderer.render(scene, camera)
    metrics.frames++
    status.hidden = true
  }

  function resize() {
    const aspect = innerWidth / innerHeight
    camera.aspect = aspect
    // Keep the whole figure, its drift and its shadow inside the frame on any window shape.
    const [tall, wide, x, y, from] = bust ? [.62, .62, .06, 1.63, 1.62] : [2.38, 1.78, .08, .82, .74]
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const distance = Math.max(tall / 2 / half, wide / 2 / half / aspect)
    camera.position.set(x, from, distance)
    if (params.has('beauty')) camera.position.set(x + distance * Math.sin(.5), from, distance * Math.cos(.5))
    camera.near = Math.max(.1, distance - 2.5)
    camera.far = distance + 4
    camera.lookAt(x, y, 0)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    renderer.setSize(innerWidth, innerHeight, false)
  }

  if (verify) {
    window.deriva = () => ({ ...metrics, time: loop.time, duration: loop.duration, height: root.position.y - ground, ...rig.report() })
    // Inspection helpers for scripts/shots.mjs: azimuth and elevation in degrees, metres elsewhere.
    window.deriva.freeze = time => { frozen = time }
    window.deriva.look = ({ az = 0, el = 0, dist = 1.07, at = [0, 1.67, 0], fov = 25 }) => {
      const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el)
      camera.position.set(at[0] + dist * Math.sin(a) * Math.cos(e), at[1] + dist * Math.sin(e), at[2] + dist * Math.cos(a) * Math.cos(e))
      camera.near = .05
      camera.fov = fov
      camera.lookAt(...at)
      camera.updateProjectionMatrix()
    }
    window.deriva.debug = { scene, camera, renderer, stone, rig, loop }
  }
  if (debug) {
    document.querySelector('aside').hidden = false
    document.querySelector('output').textContent = backend
    document.querySelector('button').onclick = e => e.currentTarget.setAttribute('aria-pressed', String(rig.toggle()))
  }
  window.addEventListener('resize', resize)
  window.addEventListener('blur', rig.reset)
  document.documentElement.addEventListener('pointerleave', rig.reset)
  window.addEventListener('pointermove', rig.move)
  // Skip the long step after the tab comes back.
  document.addEventListener('visibilitychange', () => { previous = 0 })
  resize()
  renderer.setAnimationLoop(draw)
}

start().catch(error => {
  console.error(error)
  status.textContent = 'No se pudo cargar David. Comprueba el modelo y la aceleración gráfica.'
})
