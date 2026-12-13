import { Color, MeshPhysicalNodeMaterial, Vector3, FrontSide } from 'three/webgpu'
import { attribute, cameraViewMatrix, color, float, mix, mx_fractal_noise_float, mx_fractal_noise_vec3, mx_noise_float,
  mx_noise_vec3, normalLocal, normalView, positionLocal, positionViewDirection, smoothstep, time, uniform, vec3, vec4 } from 'three/tsl'
import { sources } from './light.js'

export const carraraDefaults = Object.freeze({
  ivory: 0xefe6d6, cream: 0xdac9ae, ochre: 0x9a7048, grey: 0x9d958a, patina: 0xa88e74, flesh: 0xffcfa6,
  metresPerUnit: 1, veins: .42, stains: .17, clouds: .62, recess: .70, roughness: .39, relief: .030, scatter: .30, glow: .24, breeze: 0
})

const line = (field, width) => float(1).sub(smoothstep(0, width, field.abs()))

// Baked per vertex by scripts/export.py: r contact occlusion, g broad visibility, b translucency, a cloth freedom.
export function carrara(options = {}) {
  const cfg = { ...carraraDefaults, ...options }
  const material = new MeshPhysicalNodeMaterial({ metalness: 0, ior: 1.5 })
  // Fields broader than a centimetre are evaluated per vertex (the mesh is much denser than that)
  // and interpolated. Only crumble, speck and tooth cost noise per pixel.
  const at = attribute('restStone', 'vec3').mul(cfg.metresPerUnit)
  const p = at.toVarying()
  const baked = attribute('color', 'vec4')
  const contact = baked.r, open = baked.g, thin = baked.b.oneMinus()

  // One continuous block: every piece samples the same rest-space field.
  const drift = mx_fractal_noise_vec3(at.mul(7.5), 2)
  const q = at.add(drift.mul(.045))
  const cloud = mx_fractal_noise_float(q.mul(vec3(11, 15, 11)), 3).toVarying()
  const speck = mx_noise_float(p.mul(310))
  const mask = smoothstep(-.12, .42, mx_noise_float(at.mul(9.5).add(4.7))).toVarying()
  // High-frequency crumble keeps the veins from reading as clean contour lines.
  const crumble = mx_fractal_noise_float(p.mul(62), 2)
  const bed = mx_noise_float(q.mul(vec3(6.2, 9.4, 6.2)).add(drift.mul(.35))).toVarying().add(crumble.mul(.048))
  const hair = mx_noise_float(q.mul(17).add(drift.mul(.8)).add(11.3)).toVarying().add(crumble.mul(.085))
  const veins = line(bed, crumble.mul(.010).add(.013).max(.004)).mul(.70).add(line(bed, .11).mul(.34)).mul(mask)
    .add(line(hair, .016).mul(.36).mul(mask.oneMinus())).clamp(0, 1).mul(cfg.veins)

  const base = mix(color(cfg.ivory), color(cfg.cream), smoothstep(-.38, .46, cloud).mul(cfg.clouds))
  const stain = smoothstep(.10, .55, mx_noise_float(at.mul(13).add(21.7)).toVarying().add(crumble.mul(.25))).mul(cfg.stains)
  const veined = mix(mix(base, color(cfg.ochre), stain), mix(color(cfg.grey), color(cfg.ochre), smoothstep(-.25, .25, drift.x.toVarying())), veins)
  // Centuries of wax and dust settle where the chisel went deep.
  const deep = smoothstep(.02, .85, contact).oneMinus().mul(.8).add(smoothstep(.05, .75, open).oneMinus().mul(.35)).clamp(0, 1)
  const albedo = mix(veined, veined.mul(color(cfg.patina)).mul(1.15), deep.mul(cfg.recess)).mul(speck.mul(.035).add(1)).toVar()
  material.colorNode = albedo
  // Back faces, three's default caster, leak light into narrow gaps such as the armpits.
  material.shadowSide = FrontSide

  // Hand-polished on raised planes, duller in the recesses.
  material.roughnessNode = float(cfg.roughness).add(deep.mul(.26)).add(cloud.mul(.07)).add(speck.mul(.05)).add(veins.mul(.10)).clamp(.28, .9)

  // Fine tool marks. A rest-space vector noise needs no screen derivatives, so it neither shimmers
  // nor breaks into 2x2 blocks; it fades once a grain is smaller than a pixel.
  const fade = smoothstep(.75, .25, p.fwidth().length().mul(540))
  const tooth = mx_noise_vec3(p.mul(540)).mul(fade)
  const normal = normalView.add(tooth.sub(normalView.mul(tooth.dot(normalView))).mul(cfg.relief)).normalize()
  material.normalNode = normal

  // A slow breath of air under the hem. Only the garment carries alpha, everything else stays rigid.
  if (cfg.breeze) {
    const wave = at.x.mul(9).add(at.y.mul(6)).add(time.mul(1.25)).sin().add(at.z.mul(14).sub(time.mul(.85)).sin().mul(.6))
    material.positionNode = positionLocal.add(normalLocal.mul(wave.mul(baked.a.mul(baked.a)).mul(cfg.breeze)))
  }

  // Coloured multi-bounce occlusion: pale stone never falls to black inside its own folds.
  material.aoNode = mix(contact.mul(.5).add(.5).mul(open.mul(.85).add(.15)), float(1), .10)

  // Subsurface light. Wrapped key and rim bleed warm past the terminator and through thin stone.
  let inside = vec3(0)
  for (const { tint, power, at } of Object.values(sources)) {
    const dir = cameraViewMatrix.mul(vec4(uniform(new Vector3(...at).normalize()), 0)).xyz
    const light = uniform(new Color(tint).multiplyScalar(power))
    const facing = normalView.dot(dir)
    const bleed = facing.add(.42).div(1.42).saturate().sub(facing.saturate()).max(0).mul(cfg.scatter).mul(open)
    const through = facing.negate().saturate().mul(.6).add(positionViewDirection.negate().dot(dir).saturate().pow(3))
      .mul(thin.mul(thin)).mul(cfg.glow).mul(open.mul(.8).add(.2))
    inside = inside.add(light.mul(bleed.add(through)))
  }
  material.emissiveNode = inside.mul(color(cfg.flesh)).mul(albedo).mul(1 / Math.PI)
  return material
}
