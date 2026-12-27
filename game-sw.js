const RELEASE='4857e2c72335de521eab'
const FILES={"icon.svg":"2c0bb6851a19f8bdbfff8f7e057109804358183b28252bbe6f0176a845584a48","logo.svg":"5177e3fc6825e910db556d1175d43fb742858124a2c5bef972c45a7579f85099","ride.wav":"795e4cda56eda3fbb892389576371c4fe4f3e505ce2f3f708f2f5f67bf72e98c","opening.mp3":"4ca4f389794c10f16564a33588f4bccaeeb8412caaa380cfabb2887b2bb0c231","r1/core-packed.zip":"48ee6913a51b655e3e9abba00d0469d466b3e7f5530a9a7f87288c5f64d958b7","r1/story-packed.zip":"37e00efb740cd00da9920fe5560366d13eec338e1e125a52b2e9e4fce0afaa06","music/gz-rush.mp3":"2026c5628fe3c1b68b3503c4e494011abffe4053baecfa6f6df1b649b85af887","music/sz.mp3":"e597882bc4b34b5eaee251651103f6e0c3c3df270e81ada2531c203eee41449a","music/rong.mp3":"aec49cb3c71625708020a3b2ebd272632fc06e8e78376df870b398398bb1c25b","music/shatou.mp3":"0c48fb6f5ad8fb8f2ad64ff0db27bfa4495cc90ed01e5f332b785e1900798f52","assets/index-K7vFDOaE.js":"2b8fd67f6780b6020cc7f5cc47f1e06c338d60aac87f15c8bf0d342b9d48a41c","assets/index-B06IysYO.css":"06350aadc65170ee07f11afe0fa41afd5236c0f35c4d06713005e3d5a02c07fd","THIRD-PARTY.txt":"52e9ede917ed2039b64113dad7b4b2bb8e4e722abd64afe776891d7dc952020f","launcher-192.png":"8541ca1b922ab216fb4625eb2a2974fa15ce5fbab71a43401559afb5bd09a8e6","launcher-512.png":"1403ccbb3f955281e3b172d61be3e3cb2e4cebf446092df67e7058e040ae3fbd","adaptive-512.png":"ee6fe377a18bb7a2089a5f8d01e88e300214fb85a4030a3c29df264b175099a5","game.webmanifest":"7c26c0cb088afc61d02872f2da04e8cd070c767579edbaa5d137e44b7148d994","assets/device-5c757e92de23.js":"5c757e92de23fabac84108e52a9f44515b204b9113bac8109a7da856bcd3c47e","index.html":"52e9832dcc5553c7322152ef3e16456c6e1acb52665026e6d9c811f87bf400cf"}
// RELEASE and FILES are injected by the Pages builder. The installation
// succeeds as one unit, leaving a previous active game alone on any failure.
const base=self.registration.scope
const prefix='dianji-local:'+base+':'
const current=prefix+RELEASE
const entries=new Map(Object.entries(FILES).map(([name,hash])=>[new URL(name,base).href,hash]))
const index=new URL('index.html',base).href

async function matches(response,hash) {
  if(!response || response.status!==200 || response.redirected || response.type!=='basic') return false
  const digest=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===hash
}

async function notify(type,progress) {
  for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true})) {
    if(client.url.startsWith(base)) client.postMessage({type,progress})
  }
}

async function prepare() {
  const existing=(await caches.keys()).filter(key=>key!==current && key.startsWith(prefix))
  const cache=await caches.open(current)
  const old=await Promise.all(existing.map(name=>caches.open(name)))
  let count=0
  try {
    // One asset at a time bounds transient memory while an active tab is
    // using WebGL. Reuse exact matches during updates, including both GLBs.
    for(const [url,hash] of entries) {
      let source
      for(const pool of old) {
        const cached=await pool.match(url)
        if(await matches(cached,hash)) {source=cached;break}
      }
      if(!source) {
        source=await fetch(url,{mode:'same-origin',credentials:'omit',cache:'no-store',redirect:'error'})
        if(!await matches(source,hash)) throw Error('Incomplete racing game asset')
      }
      await cache.put(url,source)
      await notify('dianji:copy',Math.floor(++count/entries.size*100))
    }
  } catch(error) {
    await caches.delete(current)
    await notify('dianji:copy-failed')
    throw error
  }
}
self.addEventListener('install',event=>event.waitUntil(prepare()))

// Do not take over an active race. When a new client can safely use this
// version, remove only this game's obsolete caches under this exact scope.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys()
  await Promise.all(keys.filter(name=>name!==current&&name.startsWith(prefix)).map(name=>caches.delete(name)))
  await self.clients.claim()
  await notify('dianji:ready')
})()))

self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET' || request.headers.has('range')) return
  let url=request.url
  if(request.mode==='navigate') {
    const page=new URL(url)
    page.hash=''
    page.search=''
    if(page.href===base||page.href===index) url=index
  }
  // Peer signalling, invites, and files outside the approved bundle are
  // never added to Cache Storage. A room hash remains on the original URL.
  if(!entries.has(url)) return
  event.respondWith((async()=>{
    let cached
    try {cached=await caches.match(url,{cacheName:current})} catch { /* ephemeral storage */ }
    if(cached) return cached
    return fetch(request)
  })())
})
