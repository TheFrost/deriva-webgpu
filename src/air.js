import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, AdditiveBlending, Color } from 'three/webgpu'
import { attribute, color, positionLocal, smoothstep, time, uniform, uv, vec3 } from 'three/tsl'

/** What tells the eye that he floats: a soft shadow far below and dust drifting in the key light. */
export function air(scene, still) {
  const height = uniform(0)
  const shade = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false })
  const d = uv().sub(.5).length().mul(2)
  shade.colorNode = color(0x090605)
  shade.opacityNode = smoothstep(1, 0, d).pow(1.7).mul(height.mul(-3).add(.62))
  const shadow = new Mesh(new PlaneGeometry(1, 1), shade)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(-.02, -.30, .02)
  scene.add(shadow)

  const count = 130, quad = new PlaneGeometry(1, 1), geometry = new InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.attributes.position)
  geometry.setAttribute('uv', quad.attributes.uv)
  const seeds = new Float32Array(count * 4)
  let s = 7
  for (let i = 0; i < seeds.length; i++) seeds[i] = (s = s * 16807 % 2147483647) / 2147483647
  geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 4))
  geometry.instanceCount = count
  const dust = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
  const seed = attribute('seed', 'vec4'), t = still ? uniform(0) : time
  const rise = seed.y.add(t.mul(seed.w.mul(.006).add(.004))).fract()
  const place = vec3(
    seed.x.sub(.5).mul(3.6).add(t.mul(.11).add(seed.w.mul(40)).sin().mul(.09)),
    rise.mul(2.7).sub(.35),
    seed.z.sub(.5).mul(2.4).add(t.mul(.09).add(seed.x.mul(50)).cos().mul(.08)))
  dust.positionNode = positionLocal.mul(seed.w.pow(3).mul(.0085).add(.0028)).add(place)
  dust.colorNode = color(new Color(0xffdfb8))
  dust.opacityNode = smoothstep(.5, .05, uv().sub(.5).length()).mul(smoothstep(0, .12, rise)).mul(smoothstep(1, .85, rise))
    .mul(t.mul(seed.z.mul(.5).add(.3)).add(seed.x.mul(30)).sin().mul(.3).add(.5)).mul(.34)
  const motes = new Mesh(geometry, dust)
  motes.frustumCulled = false
  scene.add(motes)

  return {
    /** The higher he drifts, the wider and paler the shadow. */
    tick(rise) {
      height.value = rise
      shadow.scale.set(1.75 + rise * 5, 1.05 + rise * 3.4, 1)
    }
  }
}
