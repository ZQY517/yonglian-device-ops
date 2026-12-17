/* Four small isometric illustrations, drawn in local SVG. */
export function Art({i}:{i:number}) {
  const [a,b,c,d]=[
    ['#d8edff','#91c6ff','#5086ff','#325ae9'],
    ['#c5fff1','#60e6c7','#22c99f','#0aa590'],
    ['#fff6bd','#ffdf69','#ffb22d','#ff8918'],
    ['#ffe4df','#ff9c90','#ff6c62','#ec434b']
  ][i]
  const id=(n:number)=>'art'+i+'-'+n
  const g=(n:number)=>'url(#'+id(n)+')'
  return <svg className="art" aria-hidden viewBox="0 0 112 106">
    <defs>
      {[[a,b],[b,c],[c,d],['#ffffff',a],[b,d],[a,c]].map(([from,to],j)=>
        <linearGradient id={id(j)} key={j} x1="0" y1="0" x2={j===2?'30%':'78%'} y2="100%"><stop stopColor={from}/><stop offset="1" stopColor={to}/></linearGradient>)}
      <filter id={id(6)} x="-60%" y="-100%" width="220%" height="300%"><feGaussianBlur stdDeviation="4"/></filter>
    </defs>
    <ellipse cx="58" cy="88" rx="32" ry="6" fill={c} opacity=".28" filter={g(6)}/>
    {i===0&&<g transform="translate(2 2)">
      {[49,29,9].map((y,j)=><g key={y} transform={'translate(0 '+y+')'}>
        <path d="M19 13 54 26 88 13V26Q88 29 85 30L57 42Q54 43 51 42L22 30Q19 29 19 26Z" fill={g(2)}/>
        <path d="M19 13 54 26V42.6L22 30Q19 29 19 26Z" fill={g(1)}/>
        <path d="M21 11 50 0Q54 -1.6 58 0L86 11Q90 13 86 15L58 27Q54 28.5 50 27L21 15Q17 13 21 11Z" fill={g(j===2?0:3)} stroke="#d1ebff" strokeWidth="1"/>
        <path d="m27 23 13 5.3" stroke="#eefbff" strokeWidth="2.8" strokeLinecap="round"/>
        <circle cx="79" cy="24" r="1.9" fill="white"/><circle cx="73" cy="26.6" r="1.8" fill="#94efff"/>
      </g>)}
    </g>}
    {i===1&&<g transform="rotate(10 58 51)">
      <rect x="31" y="14" width="53" height="72" rx="8" fill={g(2)}/>
      <rect x="27" y="14" width="54" height="72" rx="8" fill={g(1)}/>
      <rect x="33" y="20" width="42" height="58" rx="5" fill={g(3)}/>
      <path d="M40 38H65M40 48H59M40 58H51" stroke={b} strokeWidth="4" strokeLinecap="round"/>
      <rect x="41" y="10" width="26" height="13" rx="5" fill={g(2)}/>
      <rect x="41" y="9" width="26" height="11" rx="4" fill={g(0)}/>
      <circle cx="74" cy="70" r="19" fill={g(2)} stroke="white" strokeWidth="2"/>
      <path d="m65 70 6 6 11-14" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
    </g>}
    {i===2&&<g>
      <ellipse cx="56" cy="81" rx="37" ry="13" fill={g(1)}/>
      <ellipse cx="56" cy="77" rx="37" ry="12" fill={g(3)} stroke={b}/>
      <ellipse cx="56" cy="77" rx="27" ry="8" fill={g(0)}/>
      <path d="m59 10 13 3-12 27 23 1 3 5-34 37-8-2 7-28-22-2-2-5Z" fill={g(2)} stroke={d} strokeWidth="2.5" strokeLinejoin="round"/>
      <path d="M58 10 27 46Q25 50 30 50L54 50 44 78Q43 83 47 80L81 43Q84 39 79 39L57 39 68 12Q69 9 65 9Z" fill={g(5)} stroke={b} strokeWidth="1.6" strokeLinejoin="round"/>
      <path d="m31 46 28-33" stroke="white" opacity=".55" strokeLinecap="round" strokeWidth="2.5"/>
    </g>}
    {i===3&&<g transform="rotate(-9 55 55)">
      <path d="M22 75q0-6 7-7h54q7 1 7 7v9q0 5-6 5H28q-6 0-6-5z" fill={g(2)}/>
      <path d="M28 70V47a28 28 0 0 1 56 0V70Z" fill={g(4)}/>
      <path d="M28 70V47a27 27 0 0 1 26-28c16 1 21 14 21 28v23Z" fill={g(1)}/>
      <path d="M36 46q0-12 10-17" stroke={a} opacity=".8" strokeWidth="5" fill="none" strokeLinecap="round"/>
      <path d="m22 76q34 4 68 0v6q-35 4-68 0Z" fill={g(0)}/>
      <path stroke={b} strokeWidth="4.5" strokeLinecap="round" d="M56 10V3M29 25l-6-7M83 25l6-7"/>
      <path d="M56 38v14" stroke="white" strokeLinecap="round" strokeWidth="6"/><circle cx="56" cy="61" r="3.2" fill="white"/>
    </g>}
  </svg>
}
