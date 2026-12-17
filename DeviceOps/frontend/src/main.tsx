import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {LayoutDashboard,Boxes,ClipboardCheck,ChartNoAxesCombined,Bell, Wrench, History, Download, Settings, PanelLeft, Search,ChevronDown, CalendarDays,Plus, QrCode,RefreshCw, Gauge,Zap,ScanLine, CircleHelp, Menu, CheckCircle2} from 'lucide-react'
import {api,look,pages,type State,type User,type Modal,type Ctx,type Route} from './data'
import {WeeklyPage} from './Weekly'
import {ChartSpline} from 'lucide-react'
import {Dashboard} from './Dashboard'
import {Page,GroupPage} from './Pages'
import {Dialog} from './Dialog'
import './style.css'
import './care.css'
import {assessmentTasks} from './model'
import {Health} from './Health'
import {Consult} from './Consult'
import {Knowledge} from './Advice'
import {HeartPulse,Stethoscope,BookOpen} from 'lucide-react'
import {standalone} from './service'
const brandMark='/logo.svg?v=lianfeng'
const routes=['','devices','inspection','power','alerts','repairs','history','export','settings','inspect','weekly','health','consult','knowledge']
const icons=[LayoutDashboard,Boxes,ClipboardCheck,ChartNoAxesCombined,Bell,Wrench,History,Download,Settings,ScanLine,ChartSpline,HeartPulse,Stethoscope,BookOpen]
const scan=Number((standalone&&new URLSearchParams(location.search).get('inspect'))||location.pathname.match(/^\/inspect\/(\d+)/)?.[1]||0)
const initial:User=JSON.parse(localStorage.getItem('xw-user')||'null')||{operator:scan?'巡检员':'陈明',role:scan?'操作员':'管理员'}
function App(){
  const [route,jump]=useState<Route>({page:scan?9:Math.max(0,routes.indexOf(location.hash.slice(1).split('/')[0])),id:scan||Number(location.hash.split('/')[1])||undefined})
  const {page}=route
  const [u,setU]=useState<User>(initial),[s,set]=useState<State>()
  const [m,open]=useState<Modal|null>(null),[busy,saving]=useState(false),[err,error]=useState('')
  const [menu,menuSet]=useState(false),[side,sidebar]=useState(false),[narrow,collapse]=useState(false)
  const [legacy,markLegacy]=useState(false)
  const [msg,message]=useState(''),[offline,fail]=useState(false),[tick,rot]=useState(false)
  const timer=useRef(0),req=useRef(0),selected=useRef('')
  function toast(text:string){message(text);clearTimeout(timer.current);timer.current=window.setTimeout(()=>message(''),3600)}
  function changeUser(next:User){localStorage.setItem('xw-user',JSON.stringify(next));setU(next)}
  async function refresh(day?:string){
    if(day!==undefined)selected.current=day
    const request=++req.current
    try{
      const state=await api<State>('state'+(selected.current?'?day='+selected.current:''))
      if(request===req.current){markLegacy(!state.care);set({...state,care:state.care||[]});fail(false)}
    }catch{fail(true)}
  }
  function go(page:number,filter?:string,id?:number){
    open(null);sidebar(false);menuSet(false);jump({page,filter,id})
    if(page===9&&id)history.replaceState(null,'',standalone?location.pathname+'?inspect='+id:'/inspect/'+id)
    if(page!==9)history.replaceState(null,'',(standalone?location.pathname:'/')+(page?'#'+routes[page]+(id&&[10,11,12,13].includes(page)?'/'+id:''):''))
    if(page!==3&&selected.current)refresh('')
    window.scrollTo(0,0)
  }
  async function save(path:string,body:object,text='已保存'){
    if(busy)return false
    saving(true);error('')
    try{
      await api(path,{...u,...body})
      await refresh(path==='power'?(body as {day:string}).day:undefined)
      toast(text);open(null);return true
    }catch(e){const why=e instanceof Error?e.message:'保存失败，请稍后重试';error(why);if(!m)toast(why);return false}
    finally{saving(false)}
  }
  useEffect(()=>{
    refresh()
    const auto=setInterval(()=>{if(!document.hidden)refresh()},30000)
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){open(null);menuSet(false);sidebar(false)}
      if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();open({type:'快速搜索'})}
    }
    window.addEventListener('keydown',key)
    return ()=>{clearInterval(auto);window.removeEventListener('keydown',key)}
  },[])
  useEffect(()=>{error('');document.body.style.overflow=m||side?'hidden':'';if(m){menuSet(false);sidebar(false)}},[m,side])
  useEffect(()=>{if(!m&&page!==3&&selected.current)refresh('')},[m,page])
  if(!s)return <div className="splash"><img src={brandMark} alt=""/>{offline?<button className="btn" onClick={()=>refresh()}>连接失败，点击重试</button>:'正在加载设备数据…'}</div>
  const c:Ctx={s,u,changeUser,refresh,save,open,go,toast}
  const {unresolved}=look(s)
  const date=new Date(s.today+'T12:00:00').toLocaleDateString('zh-CN',{month:'long',year:'numeric',day:'numeric',weekday:'long'})
  const nav=(i:number)=>{
    const Icon=icons[i]
    return <button key={i} title={pages[i]} onClick={()=>go(i)} className={'navitem '+(page===i?'active':'')}><Icon size={19}/><span>{pages[i]}</span>{i===4&&unresolved.length>0&&<b>{unresolved.length}</b>}{i===11&&assessmentTasks(s!).length>0&&<b>{assessmentTasks(s!).length}</b>}</button>
  }
  const profile=<button className="profile" title="切换操作员" onClick={()=>open({type:'切换操作员'})}><strong>{u.operator.slice(-1)}</strong><span>{u.operator}<small>{u.role}</small></span><ChevronDown size={15}/></button>
  const logo=<button className="brand" aria-label="连峰物业" onClick={()=>go(0)}><img src={brandMark} alt=""/><strong>连峰物业</strong></button>
  function btn(title:string,Icon:typeof Plus,primary=false,label?:string){
    return <button className={'btn '+(primary?'primary':'')} onClick={()=>open({type:title})}><Icon size={17}/>{label||title}</button>
  }
  const qr=btn('巡检二维码',QrCode)
  const add=<div className="add"><button className="btn primary" onClick={()=>menuSet(!menu)}><Plus size={18}/>数据录入<ChevronDown size={15}/></button>
    {menu&&<><div className="dismiss" onClick={()=>menuSet(false)}/><div className="pop">
      {u.role==='管理员'&&btn('录入耗损率',Gauge)}{btn('录入用电量',Zap)}{btn('分组巡检',ScanLine)}{btn('登记维修',Wrench)}{u.role==='管理员'&&btn('新增设备',Boxes)}
    </div></>}</div>
  const actions=[<>{qr}{add}</>,u.role==='管理员'?<>{btn('设备类型',Boxes)}{btn('新增设备',Plus,true)}</>:null,
    <>{qr}{btn('分组巡检',ScanLine,true)}</>,<><button className="btn" onClick={()=>go(10)}><ChartSpline size={16}/>周能耗</button>{btn('录入用电量',Plus,true)}</>,
    <button className="btn" onClick={()=>go(6,'告警')}><History size={16}/>告警历史</button>,btn('登记维修',Plus,true),null,null,null,null,<button className="btn" onClick={()=>go(3)}><Zap size={16}/>日功耗分析</button>]
  return <div className={'app '+(narrow?'narrow ':'')+(side?'side ':'')}>
    {page===9?<><header className="scanhead">{logo}<span className="demoLabel">公开演示</span>{profile}</header><GroupPage c={c} id={route.id!}/></>:<>
      {side&&<div className="shade" onClick={()=>sidebar(false)}/>}
      <aside>
        {logo}
        <nav><small>工作空间</small>{[0,1,2,12,11,3,10,4,5].map(nav)}<hr/><small>数据管理</small>{[13,6,7].map(nav)}</nav>
        <div className="sidefoot">
          <button className="navitem" onClick={()=>open({type:'使用帮助'})} title="使用帮助"><CircleHelp size={19}/><span>使用帮助</span></button>
          {nav(8)}
          <div className="system"><i className={offline?'down':''}/><span>{offline?'连接中断':'系统运行正常'}</span></div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button className="iconbtn toggle" aria-label="切换导航" onClick={()=>window.innerWidth<=900?sidebar(true):collapse(!narrow)}><PanelLeft size={19} className="desktop"/><Menu size={21} className="mobile"/></button>
          <span className="headtitle">连峰物业<span>设备全生命周期数智化平台</span></span><span className="demoLabel">公开演示</span>
          <button className="search" aria-label="快速搜索" onClick={()=>open({type:'快速搜索'})}><Search size={16}/><span>搜索设备、分组</span><kbd>Ctrl K</kbd></button>
          <button className="iconbtn bell" aria-label="未结告警" onClick={()=>go(4,'未结')}><Bell size={20}/>{!!unresolved.length&&<i/>}</button>
          {profile}
        </header>
        <main>
          <div className="titlebar"><div className="pagetitle"><h1>{pages[page]}</h1>
            {page===0&&<><span className="date"><CalendarDays size={15}/>{date.replace('星期','  星期')}</span>
              <button className={'iconbtn '+(tick?'spin':'')} title={'数据更新于 '+s.time.slice(11,19)+' · 点击刷新'} onClick={()=>{rot(true);refresh().then(()=>setTimeout(()=>rot(false),500))}}><RefreshCw size={14}/></button></>}
          </div><div className="actions">{actions[page]}</div></div>
          {legacy&&<div className="notice warn">当前版本要求新版服务，请重新运行 start.cmd。</div>}
          {offline&&<div className="notice warn">服务暂时无法连接，正在显示上次查询的数据。<button className="link" onClick={()=>refresh()}>重新连接</button></div>}
          {page===11?<Health key={JSON.stringify(route)} c={c} route={route}/>:page===12?<Consult key={JSON.stringify(route)} c={c} route={route}/>:page===13?<Knowledge key={JSON.stringify(route)} c={c} route={route}/>:page===0?<Dashboard c={c}/>:page===10?<WeeklyPage key={JSON.stringify(route)} c={c} route={route}/>:<Page key={JSON.stringify(route)} c={c} route={route}/>}
        </main>
      </div>
    </>}
    {m&&<Dialog key={JSON.stringify(m)} c={c} m={m} busy={busy} error={err}/>}
    {msg&&<div className="toast" role="status"><CheckCircle2 size={17}/>{msg}</div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
