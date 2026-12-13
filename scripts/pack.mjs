// Quantise and compress .cache/david-raw.glb into public/david.glb
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, prune, weld, reorder, quantize, resample } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
import { statSync } from 'node:fs'

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read('.cache/david-raw.glb')
await doc.transform(dedup(), prune(), weld(), resample({ tolerance: 2e-5 }),
  // 16 bits over each piece is about 0.01 mm, finer than any carved detail.
  quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeColor: 8, quantizeWeight: 8 }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }))
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
await io.write('public/david.glb', doc)
console.log('public/david.glb', statSync('public/david.glb').size)
