import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Instrument the frozen copy in memory. Each case changes one input from its parent.
const after = process.argv.includes('--after')
const precise = process.argv.includes('--precision')
const out = precise ? 'checks/precision/' : after ? 'checks/final/' : 'checks/isolation/'
await mkdir(out,{recursive:true})
const original = await readFile('baseline/src/main.js','utf8')
const oldLighting = original.slice(original.indexOf('function lighting('),original.indexOf('async function start')).replace('function lighting(', 'function originalLighting(')
const mods = `
  const test = params.get('case')
  if (test === 'originalLight') {
    scene.children.filter(c=>c.isLight).forEach(c=>scene.remove(c))
    ${oldLighting}
    originalLighting(scene)
  }
  if (test === 'shadow') scene.traverse(o=>{if(o.isDirectionalLight)o.castShadow=false})
  if (test === 'bias') scene.traverse(o=>{if(o.isDirectionalLight) o.shadow.normalBias=.002})
  if (test === 'ao') stone.vertexColors=false
  if (test === 'light') scene.traverse(o=>{if(o.isDirectionalLight && o.castShadow)o.position.set(1.17, 2.44, .68)})
  if (test === 'clay' || test === 'uniform') {
    const clay = new THREE.MeshStandardMaterial({color:0xf4eee3, roughness:1, vertexColors:test==='clay'})
    scene.traverse(o=>{if(o.isMesh)o.material=clay})
  }
  if(test === 'flat' || test === 'baked') {
    const basic = new THREE.MeshBasicMaterial({color:0xffffff,vertexColors:test==='baked',toneMapped:false})
    scene.traverse(o=>{if(o.isMesh)o.material=basic})
  }
`
const server = await createServer({root:after?'.':'baseline', cacheDir:'.cache/vite-isolate', server:{host:'127.0.0.1',port:5184,strictPort:true,hmr:false,watch:null},
  plugins:[{name:'isolation',enforce:'pre', transform(code,id) {
    if (id.endsWith('/src/main.js')) return code.replace('  const camera =',mods+'\n  const camera =')
  }}]})
await server.listen()
const b=await chromium.launch({executablePath:process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-gpu','--disable-background-networking']})
const page=await b.newPage({viewport:{width:1280,height:900}})
if(precise)await page.route('**/david.glb',route=>route.fulfill({path:'public/david.glb',contentType:'model/gltf-binary'}))
page.on('pageerror',console.error)
page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,400))})
const report={}
try{
  for(const name of precise?['marble','uniform','ao','shadow','baked']:after?['marble','originalLight','uniform','beauty']:['marble','clay','uniform','light','shadow','bias','ao','flat','baked']){
    await page.goto('http://127.0.0.1:5184/?cuerpo&verify&case='+name+(name==='beauty'?'&beauty':''))
    await page.waitForFunction(()=>window.deriva?.().settled,null,{timeout:15000})
    const {backend,gpu}=await page.evaluate(()=>window.deriva())
    assert(backend==='WebGPU' && gpu && !gpu.isFallbackAdapter)
    const shot=await page.screenshot({path:out+name+'.png'})
    const stats=await page.evaluate(async data=>{
      const image=new Image()
      image.src='data:image/png;base64,'+data
      await image.decode()
      const c=new OffscreenCanvas(1280,900).getContext('2d',{willReadFrequently:true})
      c.drawImage(image,0,0)
      const result={}
      for(const [key,box] of Object.entries({eyes:[538,302,204,40],nose:[596,405,88,37],jaw:[572,526,136,62],face:[533,218,214,309]})){
        const px=c.getImageData(...box).data
        const lum=[]
        let clipped=0
        for(let i=0;i<px.length;i+=4){
          lum.push(Math.round(.2126*px[i]+.7152*px[i+1]+.0722*px[i+2]))
          if(Math.max(px[i],px[i+1],px[i+2])>=254)clipped++
        }
        lum.sort((a,b)=>a-b)
        result[key]={min:lum[0],p01:lum[Math.floor(lum.length*.01)],dark:lum.filter(n=>n<40).length,p99:lum[Math.floor(lum.length*.99)],clipped}
      }
      return result
    },shot.toString('base64'))
    report[name]={backend,gpu,...stats}
    console.log(name,JSON.stringify(stats))
    if(name==='marble'){
      await page.mouse.move(4,450)
      report.motion=await page.evaluate(async()=>{
        const next=()=>new Promise(requestAnimationFrame)
        for(let i=0;i<12;i++)await next()
        const initial=window.deriva().frames, start=await next()
        const times=[]
        let prev=start
        for(let i=0;i<100;i++){
          if(i%24===0)window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:i%48?5:1275,clientY:450}))
          const t=await next()
          times.push(t-prev);prev=t
        }
        times.sort((a,b)=>a-b)
        return {durationMs:prev-start,frames:window.deriva().frames-initial,medianMs:times[49],p95Ms:times[94]}
      })
      console.log(report.motion)
    }
    await writeFile(out+'metrics.json',JSON.stringify(report,null,2))
  }
}finally{await b.close();await server.close()}
