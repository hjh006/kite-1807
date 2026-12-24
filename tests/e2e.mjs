import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
const origin='http://127.0.0.1:8207', out=process.env.KITE_EVIDENCE||'runs'
const report={pass:false,devices:[],outbound:0,pageErrors:0,consentPosts:0,checkedScreens:0,screenshots:0}
let browser,stage='setup'
const delayFrame=page=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
async function journey(width,height,font,source){
  const name=width+'-'+font, detail=width===390&&font===150
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:true,locale:'zh-CN',timezoneId:'Asia/Shanghai'})
  const page=await context.newPage(), id=x=>page.getByTestId(x)
  const click=async x=>{stage=name+' click '+x;await id(x).click()}
  const wait=async x=>{stage=name+' view '+x;await page.locator('[data-page="'+x+'"]').waitFor()}
  const button=x=>page.getByRole('button',{name:x,exact:true})
  const progress=async n=>{stage=name+' progress '+n;await page.getByText(n+'/7',{exact:true}).waitFor();assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'),String(n))}
  const modalText=t=>page.getByText(t,{exact:false}).first().waitFor()
  const stats={width,height,font,source,checks:0,maxOverflowPx:0,screens:[]}
  const session=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('kite.preview.session')))
  const noState=async auth=>{
    const result=await page.evaluate(async token=>({
      session:sessionStorage.length,local:localStorage.length,cookies:document.cookie.length,
      caches:(await caches.keys()).length,db:(await indexedDB.databases()).length,
      status:token?(await fetch('/api/v1/me',{headers:{'X-Session-Token':token}})).status:null
    }),auth?.token)
    assert.deepEqual(result,{session:0,local:0,cookies:0,caches:0,db:0,status:auth?401:null})
  }
  let api=0,writes=0; const sessions=[]
  page.setDefaultTimeout(4200)
  page.on('pageerror',()=>{report.pageErrors++})
  page.on('request',req=>{
    const u=new URL(req.url())
    if(u.origin!==origin){report.outbound++;return}
    if(u.pathname.startsWith('/api/'))api++
    if(req.method()==='POST'){
      writes++
      if(u.pathname==='/api/v1/agent/sessions'){sessions.push(req.postDataJSON());report.consentPosts++}
    }
  })
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const inspect=async(label,snap=false,full=false)=>{
    stage=name+' layout '+label;await delayFrame(page)
    const layout=await page.evaluate(()=>{
      const h=document.querySelector('[data-testid="human"]'),box=h.getBoundingClientRect()
      const visible=box.top>=0&&box.bottom<=innerHeight&&box.width>0&&box.height>0&&
        h.contains(document.elementFromPoint(box.x+6,box.y+box.height/2))&&
        h.innerText.replace(/\s/g,'')==='本服务由AI提供·可随时转人工'
      const bad=[...document.querySelectorAll('button,input')].filter(el=>{
        const r=el.getBoundingClientRect()
        const text=el.getAttribute('aria-label')||el.innerText||el.labels?.[0]?.innerText
        return !text?.trim()||r.left<-.5||r.right>innerWidth+.5||r.height<19||r.width<19
      }).map(e=>e.dataset.testid||e.tagName)
      return {width:innerWidth,px:parseFloat(getComputedStyle(document.documentElement).fontSize),visible,bad,
        overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth, ...Array.from(document.querySelectorAll('main,.thread,.paper,.compose,.head,button'),el=>el.scrollWidth-el.clientWidth))}
    })
    stats.maxOverflowPx=Math.max(stats.maxOverflowPx,layout.overflow)
    if(!layout.visible||layout.bad.length||layout.width!==width||layout.px!==font*.16||layout.overflow>0){
      report.geometry=layout;throw Error('layout')
    }
    stats.checks++;report.checkedScreens++
    if(snap){
      await page.screenshot({path:out+'/screens/'+name+'-'+label+'.png',fullPage:full})
      stats.screens.push(label);report.screenshots++
    }
  }
  try{
    stage=name+' open'
    await page.goto(origin+'/?source_channel='+source)
    await wait('intro')
    if(font===150)await click('zoom')
    await inspect('intro',true,true)
    assert.ok(await id('start').isDisabled())
    await click('human');await modalText('未拨出真实电话');await button('结束').click()
    await click('refuse');await wait('refuse');await inspect('refuse',detail)
    await click('consult');await modalText('未拨出真实电话');await button('结束').click()
    await noState(null);assert.equal(api,0)
    await click('again');await wait('intro')
    await id('consent').focus();await page.keyboard.press('Space')
    assert.ok(await id('start').isEnabled())
    await click('start');await wait('chat');await progress(0)
    assert.equal(sessions.length,1)
    const consent=sessions[0]
    assert.ok(consent.consent===true&&consent.consent_version==='h5-v1'&&consent.source_channel===source&&Math.abs(Date.now()-Date.parse(consent.consent_at))<15000)
    const auth=await session()
    assert.ok(auth?.token&&auth?.id)
    const input=page.getByLabel('输入示例文字')
    if(detail){
      const before=writes
      await input.fill('不在选项');await button('发送').click()
      await modalText('仅支持快捷选项');assert.equal(writes,before)
      await input.fill('')
      for(const [action,phrase] of [['voice-denied','未获麦克风权限'],['voice-fail','识别失败']]){
        await click('voice');await inspect(action+'-options')
        await click(action);await modalText(phrase);await delayFrame(page)
        assert.ok(await input.evaluate(el=>document.activeElement===el))
        await inspect(action,action==='voice-denied')
      }
      await click('voice');await click('voice-ok');assert.equal(await input.inputValue(),'小风');assert.equal(writes,before)
      await button('发送').click()
    }else await click('choice-0')
    await progress(1)
    for(let i=2;i<=7;i++){
      await click('choice-0');await progress(i)
      if(i===3&&detail){
        stage='offline 10s'
        await context.setOffline(true);await modalText('网络中断')
        const t=performance.now()
        assert.equal(await page.evaluate(()=>navigator.onLine),false)
        assert.equal(await page.evaluate(()=>fetch('/api/v1/health',{cache:'no-store'}).then(()=>true).catch(()=>false)),false)
        assert.ok(await id('choice-0').isDisabled());await inspect('offline',true)
        await page.waitForTimeout(10050)
        await progress(3)
        report.offlineMs=Math.floor(performance.now()-t);assert.ok(report.offlineMs>=10000)
        const synced=page.waitForResponse(r=>r.url()===origin+'/api/v1/me'&&r.status()===200)
        await context.setOffline(false);await synced
        await page.getByRole('alert').waitFor({state:'hidden'});await progress(3)
        assert.ok((await session()).id===auth.id);assert.equal(sessions.length,1)
        await inspect('reconnected',true)
        await page.reload();await progress(3);assert.ok((await session()).id===auth.id)
        await click('zoom');await inspect('restored')
        await click('human');await modalText('已模拟转人工');await progress(3)
        await button('关闭提示').click()
      }
      if(i===5)await inspect('chat',true)
    }
    await click('ask');await id('policy-card').waitFor()
    const policy=await id('policy-card').innerText()
    assert.ok(policy.includes('舟屿示例指引 v1.0')&&policy.includes('人工确认为准'))
    await inspect('policy',font===150)
    await click('show');await wait('stations')
    assert.equal(await page.locator('.station').count(),3)
    assert.ok(await id('book').isDisabled());assert.equal(await id('slot-2-0').count(),0)
    await click('slot-0-0');assert.equal(await id('slot-0-0').getAttribute('aria-pressed'),'true')
    await inspect('stations',font===150)
    await click('book');await wait('result')
    assert.ok((await page.locator('.ticket').innerText()).includes('泊风站'))
    await inspect('result',true,true)
    await click('route');await modalText('示意路线');await click('phone');await modalText('未拨出真实电话');await inspect('phone')
    await button('结束').click();await click('change');await wait('stations')
    assert.ok(await id('slot-0-0').isDisabled())
    await click('slot-1-0');await click('book');await wait('result');await modalText('云岸站')
    await inspect('changed')
    await click('cancel');await click('cancel-yes');await wait('stations');await modalText('已取消预约')
    await click('slot-1-1');await click('book');await wait('result')
    await click('me');await wait('profile');await inspect('profile',font===150,true)
    await click('edit-0');await click('save-1');await modalText('已更正资料');await modalText('阿屿')
    const file=page.waitForEvent('download')
    await click('download')
    const dl=await file
    assert.equal(dl.suggestedFilename(),'我的模拟资料.json')
    const raw=await readFile(await dl.path(),'utf8');await dl.delete()
    const copy=JSON.parse(raw)
    assert.ok(!raw.includes(auth.token)&&!raw.includes(auth.id)&&copy.candidate.name_token===null&&copy.candidate.phone_token===null)
    assert.equal(copy.candidate.consent_version,consent.consent_version);assert.equal(Date.parse(copy.candidate.consent_at),Date.parse(consent.consent_at))
    assert.equal(copy.candidate.source_channel,source)
    assert.deepEqual(copy.values,['阿屿','1998-03','蒲帆街道','全职','有','明天','无经验'])
    assert.equal(copy.booking.status,'booked')
    assert.equal(copy.events.filter(x=>x==='booking.created').length,3)
    assert.equal(copy.events.filter(x=>x==='booking.cancelled').length,2)
    assert.equal(copy.events.includes('handoff.requested'),detail)
    await click('revoke');await click('delete');await wait('erased');await inspect('erased',detail)
    await noState(auth)
    await page.reload();await wait('intro');await noState(null)
    if(detail){
      await click('zoom');await click('consent');await click('start');await progress(0);const old=await session()
      await click('choice-1');await progress(1);await input.fill('我未成年');await button('发送').click()
      await wait('stopped');await noState(old);await inspect('stopped')
    }
    stats.pass=true;report.devices.push(stats)
  }finally{await context.close()}
}
try{
  await mkdir(out+'/screens',{recursive:true})
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--disable-background-networking','--disable-component-update']})
  report.chromium=browser.version()
  for(const [w,h,ch] of [[390,844,'poster'],[375,812,'campus'],[414,896,'link']]){
    for(const zoom of [150,100])await journey(w,h,zoom,ch)
  }
  assert.equal(report.pageErrors,0);assert.equal(report.outbound,0);assert.equal(report.consentPosts,7)
  report.pass=true
}catch(e){
  report.failedAt=stage;report.error=e.name
  report.line=e.stack?.match(/e2e\.mjs:(\d+):/)?.[1]||null
  process.exitCode=1
}finally{
  await browser?.close()
  await writeFile(out+'/e2e.json',JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify(report))
}
