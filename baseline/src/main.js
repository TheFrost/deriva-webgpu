import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { gaze } from './gaze.js'
import { carrara } from './stone.js'

const status = document.querySelector('[role=status]')
const params = new URLSearchParams(location.search)
const debug = params.has('debug')
const verify = params.has('verify')

function lighting(scene) {
  scene.add(new THREE.HemisphereLight(0xe6f4ff, 0xab8a73, .31))
  function spot(color, intensity, x, y, z) {
    const light = new THREE.DirectionalLight(color, intensity)
    light.position.set(x, 1.66 + y, z)
    light.target.position.set(0, 1.66, 0)
    scene.add(light, light.target)
    return light
  }
  const key = spot(0xffefda, 2.88, -1.17, .78, .68)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -.45, right: .45, bottom: -.45, top: .45, near: .6, far: 2.5 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1536, 1536)
  key.shadow.normalBias = .0006
  key.shadow.bias = -.00015
  key.shadow.radius = 2.5
  spot(0xbadfee, 2.15, .72, .57, -.85)
  spot(0xc6dcf2, .22, .65, .05, .7)
}

async function start() {
  const canvas = document.querySelector('canvas')
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = .99
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0x000000, 0)
  const [{ scene }] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/david.glb'), renderer.init()])
  const device = renderer.backend.device
  const backend = renderer.backend.isWebGPUBackend && device ? 'WebGPU' : 'WebGL 2'
  const info = device?.adapterInfo
  const gpu = info && { vendor: info.vendor, architecture: info.architecture, device: info.device,
    description: info.description, isFallbackAdapter: info.isFallbackAdapter }
  console.info('Deriva', backend, gpu)
  const stone = carrara()
  scene.traverse(o => {
    if (!o.isMesh) return
    o.material = stone
    o.castShadow = o.receiveShadow = true
    o.frustumCulled = false
  })
  lighting(scene)
  const camera = new THREE.PerspectiveCamera(25, 1, .1, 4)
  camera.position.set(0, 1.67, 1.07)
  const rig = gaze(scene)
  let pending = false
  let previous = 0
  const metrics = { backend, gpu, frames: 0, settled: false }
  if (verify) window.deriva = () => ({ ...metrics, ...rig.report() })
  if (debug) {
    document.querySelector('aside').hidden = false
    document.querySelector('output').textContent = backend
    document.querySelector('button').onclick = e => {
      e.currentTarget.setAttribute('aria-pressed', String(rig.toggle()))
      requestFrame()
    }
  }
  function requestFrame() {
    if (pending) return
    pending = true
    metrics.settled = false
    requestAnimationFrame(draw)
  }
  function draw(now) {
    pending = false
    const dt = previous ? Math.min(.05, (now - previous) / 1000) : 1/60
    const moving = rig.tick(dt)
    previous = moving ? now : 0
    renderer.render(scene, camera)
    metrics.frames++
    metrics.settled = !moving
    status.hidden = true
    if (moving) requestFrame()
  }
  function resize() {
    camera.aspect = innerWidth / innerHeight
    const height = Math.min(.72, Math.max(.475, .293 / camera.aspect))
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * camera.position.z)))
    camera.position.y = 1.67 - Math.min(.055, (height - .475) * .36)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    renderer.setSize(innerWidth, innerHeight, false)
    requestFrame()
  }
  function reset() { rig.reset(); requestFrame() }
  window.addEventListener('resize', resize)
  window.addEventListener('blur', reset)
  document.documentElement.addEventListener('pointerleave', reset)
  rig.reduced.addEventListener('change', reset)
  window.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || rig.reduced.matches) return
    rig.move(event)
    requestFrame()
  })
  resize()
}

start().catch(error => {
  console.error(error)
  status.textContent = 'No se pudo cargar David. Comprueba el modelo y la aceleración gráfica.'
})
