import React,{useState,useEffect,useRef,useLayoutEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Icon,Rider} from './art.jsx'

const names=['称呼','出生年月','意向街道','工作方式','电动车','到站时间','配送经验']
const choices=[['小风','阿屿','小棠'],['1998-03','2001-08','1995-06'],['蒲帆街道','青穗街道','镜湖街道'],['全职','兼职','未决定'],['有','没有','不确定'],['明天','下周','时间待定'],['无经验','半年','两年以上']]
const channels={poster:'海报扫码',campus:'校园专场',link:'邀请链接'}
const KEY='kite.preview.session'
const ch=new URL(location.href).searchParams.get('source_channel')
const source=Object.hasOwn(channels,ch)?ch:'link'
const appTime=t=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t))

function load(){
  try{
    const obj=JSON.parse(sessionStorage.getItem(KEY))
    if(obj&&/^[0-9a-f-]{36}$/.test(obj.id)&&/^[\w-]{32,80}$/.test(obj.token)) return obj
  }catch{}
  return null
}
async function request(path,auth,method='GET',body){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),6500)
  try{
    const headers={Accept:'application/json'}
    if(auth) headers['X-Session-Token']=auth.token
    if(body) headers['Content-Type']='application/json'
    const r=await fetch('/api/v1'+path,{method,headers,body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal})
    const payload=await r.json()
    if(!r.ok) throw Object.assign(new Error('请求未完成'),{status:r.status,info:payload.message})
    return {data:payload,token:r.headers.get('X-Session-Token')}
  }finally{clearTimeout(timer)}
}
function Button({children,icon,onClick,className='',id,...rest}){
  return <button type="button" className={'btn '+className} data-testid={id} onClick={onClick} {...rest}>{icon&&<Icon name={icon}/>}{children}</button>
}
const demo='本地模拟 · 请勿填写真实资料'
function Intro({begin,refuse,busy,offline}){
  const [ok,set]=useState(false)
  return <main tabIndex="-1" className="intro">
    <div className="banner">
      <Rider/>
      <div className="eyebrow"><i/> 风屿出行</div>
      <h1>骑手报名</h1>
      <div className="sub">填 7 项信息<br/>选个时间到站聊聊</div>
    </div>
    <div className="strip"><span><Icon name="pin" size={16}/>舟屿市 · {channels[source]}</span><b>虚构演示</b></div>
    <section className="paper terms">
      <h2>开始前，请先了解</h2>
      {[
        ['file','收集内容','称呼、出生年月、意向街道、工作方式、电动车情况、到站时间和配送经验。'],
        ['shield','不收集','手机号、证件号、精确住址和录音。'],
        ['chat','用途','只用于模拟报名和预约，录用由人工决定。'],
        ['clock','保存期限','会话资料保留 30 分钟，到期自动清除。'],
        ['person','你的权利','可查看、更正、下载副本或撤回并删除。']
      ].map(([icon,k,v])=><div key={k} className="term"><Icon name={icon}/><p><strong>{k}</strong>{v}</p></div>)}
    </section>
    <div className="consentBlock">
      <label><input data-testid="consent" type="checkbox" checked={ok} onChange={e=>set(e.target.checked)}/><span>已阅读并同意以上说明 <small>h5-v1</small></span></label>
      <Button id="start" className="primary" disabled={!ok||offline||busy} onClick={()=>ok&&begin()}>同意并开始 <Icon name="arrow"/></Button>
      <Button id="refuse" className="link" onClick={refuse} disabled={busy}>不同意，改用电话咨询</Button>
    </div>
  </main>
}

function Policy({info}){
  return <article className="paper policy" data-testid="policy-card">
    <h3><Icon name="file"/>{info.title}</h3>
    <p>{info.answer}</p>
    <b>出处 · {info.version}</b>
    <small>{info.disclaimer}</small>
  </article>
}
function Voice({sample,onPick,onClose}){
  return <section className="paper voice">
    <h2>语音转文字演示</h2><p>只模拟本地返回结果，不会开启麦克风。</p>
    <Button id="voice-ok" onClick={()=>onPick(sample)}>模拟识别「{sample}」</Button>
    <Button id="voice-denied" onClick={()=>onPick('','未获麦克风权限，已切换到文字。')}>模拟权限被拒</Button>
    <Button id="voice-fail" onClick={()=>onPick('','识别失败，已切换到文字。')}>模拟识别失败</Button>
    <Button onClick={onClose} className="link">返回文字输入</Button>
  </section>
}
function Chat({s,go,send,busy,booked}){
  const [text,setText]=useState(''),[warn,say]=useState(''),[voice,toggle]=useState(false)
  const field=useRef(null), end=useRef(null),n=s.progress.done
  const allowed=[...s.quick_replies,'到站带什么','转人工','我未成年']
  useLayoutEffect(()=>{
    if(!voice&&end.current) end.current.scrollTop=end.current.scrollHeight
  },[s,voice,warn])
  useLayoutEffect(()=>{
    const el=end.current
    const observer=new ResizeObserver(()=>{el.scrollTop=el.scrollHeight})
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  const submit=async value=>{
    const clean=value.trim().replace(/[？?]$/,'')
    if(!allowed.includes(clean)){say('仅支持快捷选项或「到站带什么」。请勿输入个人资料。');return}
    if(await send(clean)){setText('');say('')}
  }
  return <main tabIndex="-1" className="chatScreen">
    <div className="progressBox">
      <div className="split"><h1>{n<7?'填写'+names[n]:'资料已齐'}</h1><strong data-testid="progress">{n}/7</strong></div>
      <div className="steps" role="progressbar" aria-label="已填写资料" aria-valuemin="0" aria-valuemax="7" aria-valuenow={n}>{names.map((name,i)=><i key={name} className={i<n?'green':''}/>)}</div>
      <Button id="profile" className="bare" onClick={()=>go('profile')}><span>{n?'已填 · '+names.slice(0,n).join('、'):'查看我的资料与权利'}</span><Icon name="right" size={16}/></Button>
    </div>
    <div className="thread" ref={end} role="log" aria-label="与 AI 的对话" aria-live="polite" tabIndex="0">
      <div className="subtitle">{demo}</div>
      {s.history.map((m,i)=><div className={'row '+m.role} key={i+'-'+m.text}>
        {m.role==='ai'&&<i className="bot"><Icon name="star" size={17}/></i>}<div className="bubble"><span className="sr">{m.role==='ai'?'AI 助手':'我'}</span>{m.text}</div>
      </div>)}
      {s.policy&&<Policy info={s.policy}/>}
      {s.actions.includes('handoff')&&<p className="notice">已模拟通知专员，你也可以继续填写。</p>}
    </div>
    <div className="compose">
      {voice?<Voice sample={s.quick_replies[0]||'到站带什么'} onClose={()=>toggle(false)} onPick={(v,msg)=>{toggle(false);say(msg||'请核对文字，再发送。');if(v)setText(v);requestAnimationFrame(()=>field.current?.focus())}}/>:<>
        {warn&&<p role="status" className="warning">{warn}</p>}
        <div className="quick">{s.quick_replies.map((x,i)=><Button key={x} id={'choice-'+i} disabled={busy} onClick={()=>submit(x)}>{x}</Button>)}
        <Button className="question" id="ask" disabled={busy} onClick={()=>submit('到站带什么')} icon="file">到站带什么？</Button></div>
        {n===7&&<Button id="show" className="primary" onClick={()=>go(booked?'result':'stations')}>{booked?'查看预约':'选站点和时间'}<Icon name="arrow"/></Button>}
        <form className="composer" onSubmit={e=>{e.preventDefault();submit(text)}}>
          <Button icon="mic" id="voice" aria-label="模拟语音输入" onClick={()=>toggle(true)}/>
          <input type="text" autoComplete="off" spellCheck="false" maxLength={40} ref={field} placeholder={n===7?'可输入「转人工」':'只输入示例选项'} aria-label="输入示例文字" value={text} onChange={e=>{setText(e.target.value);say('')}}/>
          <button type="submit" className="send" disabled={!text.trim()||busy} aria-label="发送"><Icon name="send"/></button>
        </form>
      </>}
    </div>
  </main>
}
function Top({title,back}){
  return <div className="top"><Button icon="back" className="round" id="back" aria-label="返回" onClick={back}/><h1>{title}</h1></div>
}
function Stations({s,go,book,busy,booked}){
  const [pick,set]=useState(null)
  return <main tabIndex="-1"><Top title={booked?'改约到站时间':'选个方便的站点'} back={()=>go(booked?'result':'chat')}/>
    <p className="caption">舟屿市 · 示例距离，时段均为北京时间</p>
    {s.stations.map((v,i)=><section className={'paper station '+(v.open_quota?'':'full')} key={v.id}>
      <div className="split"><h2><Icon name="pin"/>{v.name}</h2><strong>{v.distance_m} 米</strong></div>
      <p>{v.address}</p>
      <div className="quota">{v.open_quota?'在招 '+v.open_quota+' 人':'已满，暂无可约时段'}</div>
      <div className="grid">{!!v.open_quota&&v.slots.map((t,j)=>{
        const same=booked&&s.booking.station_id===v.id&&s.booking.slot_start===t
        return <Button className="slot" id={'slot-'+i+'-'+j} key={t} aria-pressed={pick?.station_id===v.id&&pick.slot_start===t} disabled={same||busy} onClick={()=>set({slot_start:t,station_id:v.id})}>{appTime(t)}{same?' · 已选':''}</Button>})}
      </div>
    </section>)}
    <div className="footer"><small>{pick?s.stations.find(v=>v.id===pick.station_id).name+' · '+appTime(pick.slot_start):'请选择一个可约时段'}</small><Button className="primary" id="book" disabled={!pick||busy} onClick={()=>book(pick)}>{booked?'确认改约':'确认预约'}</Button></div>
  </main>
}
function Result({s,go,call,cancel,busy}){
  const v=s.stations.find(x=>x.id===s.booking.station_id)
  const [map,toggle]=useState(false),[confirm,set]=useState(false)
  return <main tabIndex="-1">
    <div className="ticket paper">
      <div className="seal"><Icon name="check" size={29}/></div>
      <h1>预约成功</h1><p>本地模拟预约 · 具体安排请以人工确认为准</p>
      <div className="dash"/>
      <h2>{v.name}</h2><h3><Icon name="clock"/>{appTime(s.booking.slot_start)}（北京）</h3>
      <p><Icon name="pin"/>{v.address}</p>
      <div className="grid"><Button id="route" onClick={()=>toggle(!map)} icon="navigation" aria-expanded={map}>导航演示</Button>
      <Button id="phone" icon="call" onClick={()=>call(v.hotline)}>拨打虚拟号</Button></div>
      <small>站长{v.hotline}</small>
      {map&&<p className="route" role="status">示意路线 · 舟屿广场 → 沿风屿路前行 {v.distance_m} 米 → {v.name}。虚构路线，不定位。</p>}
    </div>
    <section className="paper"><h2>到站须知</h2><p>带好预约凭证，按所选时间到站。需要调整行程时，请提前改约或取消。</p></section>
    <Button id="change" className="primary" onClick={()=>go('stations')}>改约站点或时间</Button>
    {confirm?<section className="paper"><h2>确定取消本次预约？</h2><p>报名资料会保留，可重新预约。</p><Button id="cancel-yes" className="danger" onClick={cancel} disabled={busy}>确认取消</Button><Button className="link" onClick={()=>set(false)}>保留原预约</Button></section>:<Button id="cancel" className="link" onClick={()=>set(true)}>取消预约</Button>}
    <Button className="outline" id="to-chat" onClick={()=>go('chat')}>回到对话</Button>
  </main>
}
function Profile({s,back,amend,download,revoke,busy}){
  const [index,edit]=useState(-1),[confirm,set]=useState(false)
  return <main tabIndex="-1"><Top title="我的资料" back={back}/>
    <p className="caption">仅限合成示例 · {channels[s.candidate.source_channel]}</p>
    <section className="paper">
      {!s.values.length&&<p>还没有填写资料。</p>}
      {s.values.map((x,i)=><div className="entry" key={i}>
        <div className="split"><span>{names[i]}</span><strong>{x}</strong><Button className="plain" id={'edit-'+i} icon="edit" aria-label={'更正'+names[i]} onClick={()=>edit(index===i?-1:i)}>更正</Button></div>
        {i===index&&<div className="quick">{choices[i].map((v,j)=><Button key={v} id={'save-'+j} disabled={busy||v===x} onClick={async()=>{if(await amend(s.progress.fields[i],v))edit(-1)}}>{v}</Button>)}</div>}
      </div>)}
    </section>
    <section className="paper"><h2>授权记录</h2><p>说明版本 · {s.candidate.consent_version}</p>
      <p>同意时间 · {appTime(s.candidate.consent_at)}</p><p>保留至 · {appTime(s.candidate.retention_until)}</p><small>均为北京时间</small>
    </section>
    <Button id="download" className="primary" icon="down" disabled={busy} onClick={download}>下载信息副本</Button>
    {confirm?<section className="paper"><h2>确定删除全部资料？</h2><p>这会清除报名、对话和已有预约，且无法恢复。已下载到设备的副本请自行删除。</p>
      <Button id="delete" className="danger" onClick={revoke} disabled={busy}>确认撤回并删除</Button>
      <Button className="link" onClick={()=>set(false)}>暂不删除</Button></section>:<Button id="revoke" className="link red" onClick={()=>set(true)}>撤回授权并删除</Button>}
  </main>
}
function App(){
  const auth=useRef(load()), lock=useRef(false), last=useRef('chat')
  const [state,update]=useState(null),[page,go]=useState(auth.current?'recover':'intro')
  const [busy,setBusy]=useState(false),[offline,off]=useState(!navigator.onLine)
  const [notice,note]=useState(''),[line,call]=useState(''),[large,font]=useState(false)
  const booked=state?.booking?.status==='booked'
  function purge(next,info=''){
    try{sessionStorage.removeItem(KEY)}catch{}
    auth.current=null
    update(null);go(next);note(info);call('');last.current='chat'
  }
  async function run(task){
    if(lock.current) return false
    if(!navigator.onLine){off(true);return false}
    lock.current=true;setBusy(true);note('')
    try{await task();return true}
    catch(e){
      if(e.status===401)purge('intro','会话已失效，请重新确认。')
      else if(e.status)note(e.info||'当前操作未完成，请重试。')
      else {off(true);note('连接中断，恢复后请核对最新进度。')}
      return false
    }finally{lock.current=false;setBusy(false)}
  }
  function changePage(x){
    if(!lock.current){note('');go(x)}
  }
  const sync=()=>run(async()=>{
    if(auth.current){
      const {data}=await request('/me',auth.current)
      update(data)
      go(p=>p==='recover'||p==='intro'||(p==='result'&&data.booking?.status!=='booked')?
        (data.booking?.status==='booked'?'result':'chat'):p)
    }else if(page==='recover')go('intro')
    off(false)
  })
  useEffect(()=>{
    if(auth.current)sync()
    const lost=()=>off(true), restored=()=>{if(auth.current&&!lock.current)sync();else if(!auth.current)off(false)}
    const returned=e=>{if(e.persisted)restored()}
    window.addEventListener('offline',lost);window.addEventListener('online',restored)
    window.addEventListener('pageshow',returned)
    return ()=>{window.removeEventListener('offline',lost);window.removeEventListener('online',restored);window.removeEventListener('pageshow',returned)}
  },[])
  useEffect(()=>{
    if(!offline)return
    const id=setInterval(()=>{if(navigator.onLine&&!lock.current)sync()},2500)
    return ()=>clearInterval(id)
  },[offline])
  useEffect(()=>{
    if(!state)return
    const end=Date.parse(state.candidate.retention_until)
    const expire=()=>{if(Date.now()>=end)purge('intro','30 分钟会话已到期。')}
    const id=setTimeout(expire,Math.max(0,end-Date.now())+50)
    document.addEventListener('visibilitychange',expire)
    return ()=>{clearTimeout(id);document.removeEventListener('visibilitychange',expire)}
  },[state])
  useLayoutEffect(()=>{window.scrollTo(0,0);document.querySelector('main')?.focus({preventScroll:true})},[page])
  useEffect(()=>{document.documentElement.classList.toggle('big',large)},[large])
  const begin=()=>run(async()=>{
    const {data,token}=await request('/agent/sessions',null,'POST',{consent:true,consent_version:'h5-v1',consent_at:new Date().toISOString(),source_channel:source})
    auth.current={id:data.session_id,token}
    try{sessionStorage.setItem(KEY,JSON.stringify(auth.current))}catch{note('存储不可用，刷新后无法恢复。')}
    go('recover')
    update((await request('/me',auth.current)).data);go('chat')
  })
  function mutate(path,method,body,target,feedback){
    return run(async()=>{
      const held=auth.current
      const {data}=await request(path,held,method,body)
      if(!held||auth.current!==held)return
      if(data.actions?.includes('end_minor'))return purge('stopped')
      update(data)
      if(target)go(target)
      if(feedback)note(feedback)
    })
  }
  const send=text=>mutate('/agent/sessions/'+auth.current.id+'/messages','POST',{text})
  const contact=()=>{if(state&&!offline&&!lock.current){
    mutate('/agent/sessions/'+auth.current.id+'/messages','POST',{text:'转人工'},null,'已模拟转人工。没有拨出电话或发送真实消息。')
  }else call('咨询专线 · 400-XXXX-000')}
  function profile(){
    if(page==='profile')changePage(last.current)
    else{last.current=page;changePage('profile')}
  }
  const download=()=>run(async()=>{
    const {data}=await request('/me/export',auth.current)
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    const el=document.createElement('a');el.href=url;el.download='我的模拟资料.json'
    document.body.append(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
    note('已生成副本，请妥善保管。')
  })
  const revoke=()=>run(async()=>{await request('/me',auth.current,'DELETE');purge('erased')})
  const disabled=busy||offline
  return <div className={'shell '+(page==='chat'?'chatLayout':'')} data-page={page}>
    <header>
      <div className="head">
        <span className="brand"><Icon name="star" size={18}/></span>
        <button className="human" data-testid="human" onClick={contact} aria-label="本服务由 AI 提供 · 可随时转人工">本服务由 AI 提供 · <b>可随时转人工</b></button>
        <button className="type" aria-label={large?"还原标准字号":"放大字体到150%"} aria-pressed={large} data-testid="zoom" onClick={()=>font(!large)}>{large?'还原':'大字'}</button>
        {state&&<button className="me" data-testid="me" aria-label="我的资料" onClick={profile}><Icon name="person"/></button>}
      </div>
      {offline?<div className="hint" role="alert">网络中断，已保留进度。<button onClick={sync}>重连</button></div>:
        notice&&<div className="hint" role="status">{notice}<button aria-label="关闭提示" onClick={()=>note('')}><Icon name="close" size={15}/></button></div>}
      {line&&<div className="hint" role="status">{line} · 模拟接通，未拨出真实电话。<button onClick={()=>call('')}>结束</button></div>}
    </header>
    {page==='intro'&&<Intro begin={begin} busy={busy} offline={offline} refuse={()=>go('refuse')}/>}
    {page==='recover'&&<main tabIndex="-1"><h1>正在恢复进度</h1><p>网络恢复后会自动继续。</p><Button onClick={sync}>再试一次</Button></main>}
    {page==='chat'&&state&&<Chat s={state} go={changePage} send={send} busy={disabled} booked={booked}/>}
    {page==='stations'&&state&&<Stations s={state} go={changePage} booked={booked} busy={disabled} book={x=>mutate('/bookings','POST',x,'result',booked?'已改约，请核对新时间。':'')}/>}
    {page==='result'&&booked&&<Result s={state} go={changePage} call={call} busy={disabled} cancel={()=>mutate('/bookings','DELETE',undefined,'stations','已取消预约，可重新选择。')}/>}
    {page==='profile'&&state&&<Profile s={state} back={profile} amend={(field,value)=>mutate('/me','PATCH',{field,value},null,'已更正资料。')} download={download} revoke={revoke} busy={disabled}/>}
    {['refuse','erased','stopped'].includes(page)&&<main tabIndex="-1" className="outcome">
      <div className="seal"><Icon name={page==='refuse'?'headset':'shield'} size={31}/></div>
      <h1>{page==='erased'?'已撤回并删除':page==='refuse'?'可以直接咨询':'已停止收集'}</h1>
      <p>{page==='erased'?'会话、报名和预约已清除。设备上的下载副本请自行删除。':page==='refuse'?'没有创建报名资料。你可以选择模拟电话咨询。':'本次对话已结束，资料已删除。如有疑问请联系人工。'}</p>
      <Button id="consult" className="primary" icon="call" onClick={()=>call('咨询专线 · 400-XXXX-000')}>模拟拨打咨询电话</Button>
      <small>400-XXXX-000 · 仅演示，不发起通话</small>
      <Button className="link" id="again" onClick={()=>purge('intro')}>回到首页</Button>
    </main>}
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
