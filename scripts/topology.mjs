import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Vector3 } from 'three'
const file=process.argv[2]||'public/david.glb'
const bytes=readFileSync(file)
const { scene }=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer,'')
scene.updateMatrixWorld(true)
const data={}
scene.traverse(o=>{
  if(!o.isMesh)return
  const verts=[],normals=[],faces=[]
  const {position,normal}=o.geometry.attributes
  const v=new Vector3()
  for(let i=0;i<position.count;i++){
    verts.push(o.getVertexPosition(i,v).applyMatrix4(o.matrixWorld).toArray())
    normals.push(v.fromBufferAttribute(normal,i).transformDirection(o.matrixWorld).toArray())
  }
  const ix=o.geometry.index.array
  for(let i=0;i<ix.length;i+=3)faces.push([ix[i],ix[i+1],ix[i+2]])
  data[o.name]={verts,normals,faces}
})
writeFileSync('.cache/decoded.json',JSON.stringify(data))
