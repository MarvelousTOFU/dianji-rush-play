// Loaded only by the web edition. A player opts in before any game cache
// is installed. Profile data and the friends room never enter this store.
;(()=>{
  const card=document.getElementById('local-game')
  const button=document.getElementById('keep-game')
  const summary=document.getElementById('local-summary')
  const state=document.getElementById('local-state')
  const scope=new URL('./',location.href).href
  const worker=new URL('game-sw.js',scope).href
  const prefix='dianji-local:'+scope+':'
  const size=card.dataset.size+' MB'
  let registration, pending=false, erase=false, known=false
  try {if(!isSecureContext || !navigator.serviceWorker || !window.caches) return}
  catch { return }
  const sw=navigator.serviceWorker
  const owns=reg=>!!reg && reg.scope===scope &&
    [reg.active,reg.waiting,reg.installing].some(w=>w?.scriptURL===worker)
  function view(title,hint,action,disable=false) {
    if(state.textContent!==title)state.textContent=title
    if(summary.textContent!==hint)summary.textContent=hint
    if(button.textContent!==action)button.textContent=action
    button.disabled=disable
    card.dataset.ready=String(known)
    card.hidden=false
  }
  function refresh() {
    erase=false
    if(pending || registration?.installing) {
      view('保存中','正在核对画面、声音和七关赛道，请保持页面开启。','请稍候',true)
    } else if(registration?.waiting && registration.active) {
      view('已更新','关闭所有游戏标签再打开，就会切换到新版。','待切换',true)
    } else if(known) {
      view('已保存','主线、试骑和车库可断网游玩。好友赛仍需联网。','清除离线包')
    } else {
      view('约 '+size,'把七关和试骑留在这台设备上。建议使用 Wi-Fi。','保存离线包')
    }
  }
  function failed() {
    pending=false
    view(known?'沿用旧版':'保存中断',known?'更新没有完成，原离线包仍可用。':
      '请检查网络和可用空间后重试。本机存档不受影响。',known?'清除离线包':'重试')
  }
  function watch(installing) {
    if(!installing) return
    pending=true
    refresh()
    installing.addEventListener('statechange',()=>{
      if(installing.state==='redundant' && pending) return failed()
      if(installing.state==='activated'||installing.state==='installed'&&registration?.active) {
        known=true
        pending=false
        refresh()
      }
    })
  }
  function listen(reg) {
    if(reg===registration) return
    registration=reg
    if(!reg) return
    reg.addEventListener('updatefound',()=>{
      if(reg===registration) watch(reg.installing)
    })
    watch(reg.installing)
  }
  async function init() {
    const reg=await sw.getRegistration(scope)
    if(reg?.scope===scope && !owns(reg)) return
    if(owns(reg)) {
      listen(reg)
      known=!!reg.active && (await caches.keys()).some(name=>name.startsWith(prefix))
    }
    refresh()
  }
  sw.addEventListener('message',event=>{
    if(event.source?.scriptURL!==worker) return
    const {type,progress}=event.data||{}
    if(type==='dianji:copy' && pending) state.textContent='保存中 '+progress+'%'
    if(type==='dianji:copy-failed') failed()
    if(type==='dianji:ready') {known=true;pending=false;refresh()}
  })
  document.getElementById('preferences').addEventListener('close',()=>{if(erase)refresh()})
  button.addEventListener('click',async()=>{
    if(pending) return
    if(known && !erase) {
      erase=true
      view('保留存档','只移除离线资源。确认后，下次打开需要联网。','确认清除')
      return
    }
    button.disabled=true
    try {
      if(known) {
        if(!owns(registration)) throw Error('Different scope')
        if(registration.waiting || registration.installing) return refresh()
        await registration.unregister()
        listen(undefined)
        const keys=await caches.keys()
        await Promise.all(keys.filter(k=>k.startsWith(prefix)).map(k=>caches.delete(k)))
        known=false
        refresh()
      } else {
        pending=true
        refresh()
        // A cleared browser cache can leave the registration alive.
        if(owns(registration) && registration.active && !registration.installing) {
          await registration.unregister()
          listen(undefined)
        }
        const reg=await sw.register(worker,{scope,updateViaCache:'none'})
        listen(reg)
        if(reg.active && !reg.installing) {known=true;pending=false;refresh()}
      }
    } catch {
      if(known) {erase=false;view('暂未清除','关闭其他游戏页面后重试。','重试清除')}
      else failed()
    }
  })
  init().catch(()=>{card.hidden=true})
})()
