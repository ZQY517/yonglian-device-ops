type Cause=[string,number,string,string]
const pump:Cause[]=[
 ['异物缠绕 / 叶轮堵塞',.38,'间歇性刮擦声、撞击声，电流升高且波动，流量下降，严重时过载跳闸。','清除缠绕物，清洗叶轮和蜗壳。叶轮受损则更换，评估在进水口加装格栅或改用切割式排污泵。'],
 ['轴承磨损',.27,'持续性金属摩擦声或高频啸叫，振动与温升增大，电流基本正常。','成对更换上下轴承，同步检查机械密封，油室乳化一并处理。'],
 ['汽蚀 / 低水位吸入空气',.20,'噼啪碎石声随水位变化忽大忽小，电流偏低且波动，出水量不稳。','重新整定浮球停泵液位，保证最小淹没深度，消除进水漩涡。'],
 ['叶轮磨损不平衡',.05,'周期性振动，转速上升时加剧。','由维修人员检查叶轮磨损与动平衡。'],
 ['紧固件松动',.04,'底座或管路出现共振、松动声。','按厂家要求检查固定、减振及管路支撑。'],
 ['止回阀水锤',.04,'启停瞬间出现“哐当”声。','核验止回阀动作和管路支撑，评估缓闭方案。'],
 ['干转',.02,'液位过低、无出水，温度快速上升。','停机并检查低液位保护，未消除原因前不得重启。']
]
const safety='先停机隔离，断电挂牌上锁，由授权人员验电并确认残余能量释放，防止自动启动。有限空间作业须先审批、通风、检测氧气及硫化氢、甲烷等气体，合格且落实持续监测、监护和救援措施后方可下坑。禁止单人下坑和盲目施救。'
const steps=[
 '听音辨位与看参数。只回看停机前的声音、流量、电流和跳闸记录，禁止为复现故障冒险重启。',
 '查液位与控制。核对液位记录、浮球动作及控制逻辑，确认是否有低水位吸气。',
 '吊泵检查。由合格人员确认隔离并使用合规吊具，检查叶轮、蜗壳、轴承及密封，严禁在吊物下停留。',
 '查配套件。核查导轨、耦合座、止回阀和管路支架，排查松动与水锤。'
]
const categories:Record<string,string>={'排污泵':'给排水类','消防泵':'消防类','电梯':'电梯类','变压器':'供配电类','高压进线柜':'供配电类'}
export function identify(type:string,text:string){
 const symptoms=[['运行异响',/异响|响声|噪声|刮擦|撞击|啸叫|哐当|碎石声|摩擦声/],['流量下降',/流量|不出水/],['温升异常',/过热|高温|发热|温升/],['振动',/振动|震动/],['跳闸',/跳闸|过载/],['能耗异常',/能耗|用电|耗电/],['停运',/停运|停机|停梯/]] as const
 const detected=Object.keys(categories).find(n=>text.includes(n))||type
 return {type:detected,category:categories[detected]||'通用设备类',symptom:symptoms.filter(([,p])=>p.test(text)).map(([n])=>n).join('、')||'现场异常'}
}
export function interview(type:string,text:string){
 const info=identify(type,text)
 const isPump=info.type==='排污泵'&&info.symptom.includes('运行异响')
 const questions=isPump?[
   ['声音有什么特点？请只描述已经观察到的现象。','间歇刮擦或撞击','持续啸叫，振动增大','水位低时有碎石声','启停瞬间哐当'],
   ['对照停机前记录，电流、流量和液位有什么变化？','电流升高且波动，流量下降','电流基本正常，温升增大','低水位，电流偏低且出水不稳','暂无记录']
 ]:[['异常在什么时候出现？','启动时','持续运行时','停机前'],['已有的记录中伴随什么现象？','温升异常','振动增大','保护动作','暂无记录']]
 return {...info,isPump,questions}
}
export function diagnose(type:string,dialogue:string[]){
 const {questions,isPump,...info}=interview(type,dialogue[0])
 const answers=dialogue.slice(1).join('；')
 const focus=/哐当|水锤/.test(answers)?5:/低水位|碎石|偏低/.test(answers)?2:/啸叫|温升|金属/.test(answers)?1:/刮擦|撞击|升高/.test(answers)?0:-1
 const general:Cause[]=[
   ['运行负载变化',.4,'异常与负载、启停时间重合。','由专业人员核对运行记录与额定工况。'],
   ['部件异常',.3,'固定位置反复出现异响、振动或温升。','交由相应资质的维保单位检查并出具意见。'],
   ['控制或保护异常',.2,'控制指令与记录不一致。','保留保护记录，禁止绕开安全保护。']
 ]
 const causes=isPump?pump:general
 const priority=isPump&&focus>=0?'根据补充描述，优先核对'+pump[focus][0]+'。':'现有线索不足以确认单一原因，请由专业人员现场鉴别。'
 const safe=safety+(isPump?'':' 电梯、消防和高压设备须按各自应急预案与专业规程处置，不得擅自操作。')
 const checks=isPump?steps:['回看已有参数和异常发生时间。','核对设备负载、启停及控制记录。','由具备相应资质的人员按设备规程检查。','核实配套设施和保护记录。']
 const close='修复并经专业人员确认具备安全条件后，按规程试运行验证，记录参数和结果，提交维修工单复核。复核通过后闭环，将结论和复测记录写入健康档案。'
 const report=['1　候选原因 · 示例置信度',...causes.map(([n,v,f])=>n+' '+v.toFixed(2)+'　'+f),priority,
 '2　安全前置要求',safe,'3　排查步骤',...checks.map((v,i)=>i+1+'. '+v),'4　分支处理建议',...causes.map(([n,,,a])=>n+'　'+a),'5　闭环动作',close].join('\n')
 return {...info,dialogue,questions:questions.map(q=>q[0]),priority,safe,checks,causes,close,report}
}
