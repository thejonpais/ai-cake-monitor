'use strict';
(function(){
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isNum=x=>typeof x==='number'&&isFinite(x);
const f=(x,d=2)=>isNum(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'N/A';
const pct=(x,d=1)=>isNum(x)?`<span class="${x>=0?'pos':'neg'}">${x>=0?'+':''}${x.toFixed(d)}%</span>`:'<span class="mut">N/A</span>';
const money=x=>{if(!isNum(x))return'N/A';const a=Math.abs(x);return a>=1e12?'$'+(x/1e12).toFixed(2)+'T':a>=1e9?'$'+(x/1e9).toFixed(2)+'B':a>=1e6?'$'+(x/1e6).toFixed(1)+'M':a>=1e3?'$'+(x/1e3).toFixed(0)+'K':'$'+x.toFixed(0)};
const sh=x=>{if(!isNum(x))return'N/A';const a=Math.abs(x);return a>=1e9?(x/1e9).toFixed(2)+'B':a>=1e6?(x/1e6).toFixed(2)+'M':a>=1e3?(x/1e3).toFixed(1)+'K':x.toFixed(0)};
const PILLARS=[['trend','Trend & EMA'],['rs','3M RS vs QQQ'],['quad','Next-Quad fit'],['legends','Legends (13F)'],['momentum','Momentum (RSI/MACD)'],['street','Street percentile'],['catalyst','Catalyst Swarm']];
const WKEY='acm-w-v3'; // versioned: old 'acm-w' / 'acm-w-v2' slider values are ignored so v3 7-pillar defaults load
const CALL_ORDER={Buy:4,Watch:3,Hold:2,Sell:1};
const RATING={strong_buy:'Strong Buy',buy:'Buy',hold:'Hold',underperform:'Underperform',sell:'Sell',strong_sell:'Strong Sell'};
const qlabel=p=>{const [y,m]=p.split('-');return 'Q'+Math.ceil(+m/3)+" '"+y.slice(2)};
let D,W={},DEF={},TH,state={layer:'All',sort:'score',dir:-1,inv:''};
const callOf=s=>{s=Math.round(s*10)/10;return s>=TH.buy?'Buy':s>=TH.hold?'Hold':'Sell'};
const Q4=()=>!!(D.regime&&D.regime.quad4_active);
// gates: Headwind raw Buy -> Hold; Quad 4 overlay raw Buy (non-Headwind) -> Watch; catalyst red flag caps Buy/Watch -> Hold
const RED_FLAG_REASON='Catalyst red-flag cap: active red flag caps Buy/Watch at Hold';
const isRed=st=>!!(st.catalyst&&st.catalyst.red_flag===true);
function gateOf(st,raw){
  let fin=raw;const why=[];
  if(raw==='Buy'&&st.quad.fit==='Headwind'){fin='Hold';why.push('Headwind gate: score clears Buy, but Quad Headwind names are capped at Hold')}
  else if(raw==='Buy'&&Q4()){fin='Watch';why.push('Quad 4 cap: meets the Buy score bar, held back while the Quad 4 overlay is active')}
  if(isRed(st)&&(fin==='Buy'||fin==='Watch')){fin='Hold';why.push(RED_FLAG_REASON)}
  const p=st.price||{};
  if(p.short_history_watch){
    fin=isRed(st)?'Hold':'Watch';
    why.push(`Insufficient history: ${p.bars} trading sessions; 50-day EMA needs 50, 3M relative strength vs QQQ needs 64, and 200-day EMA needs 200. Unavailable indicators are N/A and their pillars use neutral 50 in the composite. Final call is ${fin} until history is sufficient.`);
  }
  return [fin,why.length?why.join('; '):null];
}
const gateTag=s=>{if(!s._gate)return'';const t=[];if(/Headwind gate/.test(s._gate))t.push('Headwind gate');if(/Quad 4 cap/.test(s._gate))t.push('Quad 4 cap');if(/red-flag cap/.test(s._gate))t.push('⚑ Red-flag cap');if(/Insufficient history/.test(s._gate))t.push('Insufficient history');return t.join(' + ')};
const pilVal=(st,k)=>{const v=st.pillars[k];return isNum(v)?v:50};
const scoreOf=st=>{let n=0,d=0;for(const [k] of PILLARS){n+=pilVal(st,k)*W[k];d+=W[k]}return d?n/d:0};
const color=s=>s>=TH.buy?'var(--buy)':s>=TH.hold?'var(--hold)':'var(--sell)';
const scoreCell=s=>`<span class="score"><span class="bar"><i style="width:${Math.max(2,s)}%;background:${color(s)}"></i></span><b class="num">${s.toFixed(1)}</b></span>`;
const rsiB=r=>!isNum(r)?'N/A':`<span class="b ${r>=70?'ob':r<=30?'os':'nt'}">${r.toFixed(1)} ${r>=70?'OB':r<=30?'OS':''}</span>`;

fetch('data/ai-cake-data.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(init).catch(e=>{$('#asof').textContent='Could not load data: '+e.message});

function init(d){
  D=d;TH=d.methodology.thresholds;DEF={...d.methodology.weights};W={...DEF};
  try{const sv=JSON.parse(localStorage.getItem(WKEY)||'null');if(sv&&PILLARS.every(([k])=>isNum(sv[k])&&sv[k]>=0))W=sv}catch(e){}
  $('#asof').textContent=`Market close ${d.market_close_asof} · built ${d.generated_et} · ${d.stocks.length} tickers`;
  $('#disc').innerHTML=esc(d.disclaimer)+` 13F data: ${esc(d.thirteenf.source)}. Prices, technicals and analyst data: Yahoo Finance. Quad: ${esc(d.quad.file)} (JP3 AI Cake workspace).`;
  renderQuad();renderLayers();renderInvSelect();renderWeights();bind();recompute();renderCatalyst();renderAlertsBadge();renderTrackRecord();renderPortfolio();renderLegends();renderMethod();
}
function renderHealth(){
  const h=D.signal_health,el=$('#health');if(!el)return;
  if(!h){el.hidden=true;return}
  const neg=h.status==='negative',rg=D.regime||{};
  const nw=D.stocks.filter(s=>s._call==='Watch').length,nh=D.stocks.filter(s=>s._gate&&s._call==='Hold').length;
  el.hidden=false;el.className='health '+(neg?'neg':h.status==='positive'?'pos':'na');
  el.innerHTML=`<div class="hh"><b>${neg?'⚠ Signal-health flag: NEGATIVE':'Signal health: '+esc(h.status.toUpperCase())}</b>
    <span>Rolling 1-month rank correlation of Trend + 3M RS vs QQQ vs next-21-session returns: <b class="num">${isNum(h.mean_ic)?(h.mean_ic>=0?'+':'')+h.mean_ic.toFixed(3):'N/A'}</b> over ${h.n_windows} signal dates (${esc(h.first_signal_date)} → ${esc(h.last_signal_date)}; outcomes through ${esc(h.last_outcome_date)}).</span></div>
   <div class="hn">${neg?"The model's core signal has recently been inversely related to next-month returns. Treat Buy/Watch rankings with extra caution.":'No reversal flag: the core signal has recently been positively related to next-month returns.'} · Regime: ${esc(rg.overlay_label||'n/a')} overlay${rg.quad4_active?' active, so the Quad 4 cap is on: score-bar Buys become <b>Watch</b>':' not active'}${nw?` (${nw} Watch)`:''} · Headwind gate: ${nh} capped at Hold.</div>`;
}
function renderQuad(){
  const q=D.quad;
  $('#quad').innerHTML=`
  <div class="qc"><div class="k">Official quarterly read</div><div class="v">Quad ${q.current_official.quad} <span class="mut" style="font-size:13px">${esc(q.current_official.label)}</span></div><div class="n">${esc(q.current_official.period)} · last explicit ${esc(q.current_official.as_of)}</div></div>
  <div class="qc"><div class="k">Market overlay (Keith, public)</div><div class="v">${esc(q.market_overlay.label)}</div><div class="n">since ${esc(q.market_overlay.from)} · cake: ${esc((q.cake_favorability.now_how_we_color_calls||'').replace(/_/g,' '))}</div></div>
  <div class="qc next"><div class="k">Next quad we're moving to</div><div class="v">Quad ${q.next.quad} · ${esc(q.next.period)} <span class="mut" style="font-size:13px">${esc(q.next.label)}</span></div><div class="n">${esc(q.next.status.replace(/_/g,' '))} · quad file dated ${esc(q.file_date)}</div></div>
  <div class="qc"><div class="k">Crypto risk</div><div class="v" style="font-size:14px">${esc(q.crypto||'N/A')}</div></div>`;
}
function renderKpis(rows){
  const all=D.stocks,c={Buy:0,Watch:0,Hold:0,Sell:0},qf={Tailwind:0,Neutral:0,Headwind:0};let ab=0;
  all.forEach(s=>{c[s._call]++;qf[s.quad.fit]++;if(s.price.side200==='above')ab++});
  const avg=all.reduce((a,s)=>a+s._score,0)/all.length;
  const lp=D.integrity.thirteenf_newest_period;
  const k=(a,b,n='')=>`<div class="kpi"><div class="k">${a}</div><div class="v">${b}</div><div class="n">${n}</div></div>`;
  const cur=$('#f-ema')?$('#f-ema').value:'';
  const emaCard=`<div class="kpi kpi-ema" id="kpi-ema"><div class="k">200-day EMA breadth</div><div class="ema-pills">
    <button class="ema-pill above ${cur==='above'?'on':''}" data-ema="above" aria-pressed="${cur==='above'}" title="Show tickers above their 200-day EMA (click again to show all)"><b>${ab}</b><span>▲ Above</span></button>
    <button class="ema-pill below ${cur==='below'?'on':''}" data-ema="below" aria-pressed="${cur==='below'}" title="Show tickers below their 200-day EMA (click again to show all)"><b>${all.filter(s=>s.price.side200==='below').length}</b><span>▼ Below</span></button>
   </div><div class="n">${cur?`Showing ${cur} only · click again for all`:'tap Above / Below to filter'}</div></div>`;
  $('#kpis').innerHTML=k('Tickers',all.length,'5 AI Cake layers')+emaCard+
   k('Buy · Watch · Hold · Sell',`<span style="color:var(--buy)">${c.Buy}</span> · <span style="color:var(--watch)">${c.Watch}</span> · <span style="color:var(--hold)">${c.Hold}</span> · <span style="color:var(--sell)">${c.Sell}</span>`,'7-pillar score (Catalyst 10%) + gates')+
   k('Next-quad fit',`<span style="color:var(--tail)">${qf.Tailwind}</span> · ${qf.Neutral} · <span style="color:var(--head)">${qf.Headwind}</span>`,'tailwind · neutral · headwind')+
   k('Avg score',avg.toFixed(1),'0–100 composite')+k('Latest 13F',qlabel(lp),'period '+lp)+k('Legends tracked',D.legends.length,'SEC 13F-HR filers');
}
function renderLayers(){
  const L=['All',...D.layer_order];
  $('#layers').innerHTML=L.map(l=>`<button class="layer ${l===state.layer?'on':''}" data-l="${esc(l)}">${esc(l)} <span class="mut">${l==='All'?D.stocks.length:D.stocks.filter(s=>s.layer===l).length}</span></button>`).join('');
}
function renderInvSelect(){$('#f-inv').innerHTML='<option value="">Any superinvestor</option>'+D.legends.map(l=>`<option value="${esc(l.code)}">${esc(l.investor)} (${esc(l.firm)})</option>`).join('')}
function renderWeights(){
  const total=PILLARS.reduce((a,[k])=>a+W[k],0);
  $('#weights').innerHTML=PILLARS.map(([k,n])=>`<label>${n}: <b id="wv-${k}">${W[k]}</b> <span class="mut">(${(total?(W[k]/total*100).toFixed(1).replace(/\.0$/,''):0)}%)</span><input type="range" min="0" max="50" step="0.5" value="${W[k]}" data-w="${k}"></label>`).join('')+
   `<div><button class="ghost" id="w-reset">↺ Reset to v3 model default (Trend 27 · RS 18 · Quad 13.5 · Legends 13.5 · Momentum 9 · Street 9 · Catalyst 10)</button><div class="mut" style="font-size:11.5px;margin-top:6px">Sensitivity test only (gates still apply). Score: Buy ≥${TH.buy}, Hold ${TH.hold}–${TH.buy-0.1}, Sell &lt;${TH.hold}. Headwind gate caps Buy at Hold; ${Q4()?'Quad 4 overlay active: other score-bar Buys become Watch.':'Quad 4 cap applies only while the Quad 4 overlay is active.'} Catalyst red-flag cap: an active red flag caps Buy/Watch at Hold.</div></div>`;
}
function bind(){
  $$('.view').forEach(b=>b.onclick=()=>{$$('.view').forEach(x=>x.classList.toggle('on',x===b));['stocks','track','portfolio','legends','method'].forEach(v=>{const el=$('#v-'+v);if(el)el.hidden=v!==b.dataset.view});if(b.dataset.view==='track')renderTrackRecord();if(b.dataset.view==='portfolio')renderPortfolio()});
  $('#layers').onclick=e=>{const b=e.target.closest('.layer');if(!b)return;state.layer=b.dataset.l;renderLayers();renderTable()};
  ['#q','#f-call','#f-quad','#f-ema','#f-inv','#f-cat'].forEach(s=>$(s).addEventListener('input',renderTable));
  const catEl=$('#catalyst');if(catEl)catEl.addEventListener('click',e=>{const b=e.target.closest('[data-ct]');if(!b)return;openDrawer(b.dataset.ct)});
  $('#f-ema-seg').addEventListener('click',e=>{const b=e.target.closest('button[data-ema]');if(!b)return;setEma(b.dataset.ema,false)});
  $('#kpis').addEventListener('click',e=>{const b=e.target.closest('.ema-pill');if(!b)return;const v=b.dataset.ema;setEma($('#f-ema').value===v?'':v,true)});
  $('#btn-weights').onclick=()=>{$('#weights').hidden=!$('#weights').hidden};
  $('#weights').addEventListener('input',e=>{const k=e.target.dataset.w;if(!k)return;W[k]=+e.target.value;localStorage.setItem(WKEY,JSON.stringify(W));renderWeights();recompute()});
  $('#weights').addEventListener('click',e=>{if(e.target.id==='w-reset'){W={...DEF};localStorage.removeItem(WKEY);renderWeights();recompute()}});
  $('#dr-close').onclick=closeDrawer;const alc=$('#al-close');if(alc)alc.onclick=closeAlerts;$('#scrim').onclick=()=>{closeDrawer();closeAlerts()};document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeDrawer();closeAlerts()}});
  const ba=$('#btn-alerts');if(ba)ba.onclick=openAlerts;
  const bs=$('#btn-share-5l');if(bs)bs.onclick=shareFiveLayerCard;
}
// Single source of truth for the 200-EMA filter: #f-ema select; the KPI pills and the filter-bar segments mirror it.
function setEma(v,scroll){
$('#f-ema').value=v;syncEmaControls();renderTable();
  if(v&&scroll){const t=state.layer!=='All'||$('#q').value.trim()||$('#f-call').value||$('#f-quad').value||$('#f-inv').value;
    setTimeout(()=>{const el=$('.tablewrap');el.scrollIntoView({behavior:'smooth',block:'start'});},0)}
}
function syncEmaControls(){
  const v=$('#f-ema').value;
  $$('.ema-pill').forEach(b=>{const on=b.dataset.ema===v;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  $$('#f-ema-seg button').forEach(b=>b.classList.toggle('on',b.dataset.ema===v));
  const n=$('#kpi-ema .n');if(n)n.textContent=v?`Showing ${v} only · click again for all`:'tap Above / Below to filter';
}
function recompute(){D.stocks.forEach(s=>{s._score=Math.round(scoreOf(s)*10)/10;s._raw=callOf(s._score);[s._call,s._gate]=gateOf(s,s._raw)});renderHealth();renderKpis();renderTodayStrip();renderTable();if($('#v-portfolio')&&!$('#v-portfolio').hidden)renderPortfolio()}
const COLS=[
 ['ticker','Ticker','l',s=>s.ticker],['layer','Layer','l',s=>s.layer],['close','Close','',s=>s.price.close],['chg','1D','',s=>s.price.chg_1d_pct],
 ['d200','vs 200-EMA','',s=>s.price.dist200_pct],['ema200','200-EMA','',s=>s.price.ema200],['ema50','50-EMA','',s=>s.price.ema50],['ema20','20-EMA','',s=>s.price.ema20],
 ['trend','50/200','l',s=>s.price.trend50_200],['rsi','RSI 14','',s=>s.price.rsi14],['macd','MACD hist','',s=>s.price.macd_hist],['hi52','From 52W hi','',s=>s.price.from_hi52_pct],
 ['beta','Beta','',s=>s.street.beta_yahoo??s.price.beta_1y_calc],['rating','Street','l',s=>s.street.rating_mean==null?99:s.street.rating_mean],['tgt','Avg target','',s=>s.street.target_mean],['up','Upside','',s=>s.street.upside_pct],
 ['cat','Catalyst','',s=>s.catalyst?s.catalyst.sentiment_score*10-(s.catalyst.red_flag?5:0):null],['quad','Next-quad','l',s=>s.quad.score],['leg','Legends','',s=>s.legend_summary.holders*100+s.legend_summary.net],['rs3','3M RS vs QQQ','',s=>s.rs?s.rs.rs_3m_pct:null],['stp','Street pct','',s=>s.pillars.street],['score','Score','',s=>s._score],['call','Call','l',s=>CALL_ORDER[s._call]*1000+s._score]];
function rows(){
  const q=$('#q').value.trim().toLowerCase(),fc=$('#f-call').value,fq=$('#f-quad').value,fe=$('#f-ema').value,fi=$('#f-inv').value,fx=$('#f-cat')?$('#f-cat').value:'';
  const catOk=s=>!fx||(s.catalyst&&(fx==='red'?s.catalyst.red_flag:fx==='bull2'?s.catalyst.sentiment_score===2:fx==='bear'?s.catalyst.sentiment_score<0:true));
  let r=D.stocks.filter(s=>(state.layer==='All'||s.layer===state.layer)&&(!q||s.ticker.toLowerCase().includes(q)||s.name.toLowerCase().includes(q))&&(!fc||s._call===fc)&&(!fq||s.quad.fit===fq)&&(!fe||s.price.side200===fe)&&(!fi||s.legends.some(l=>l.code===fi&&l.shares>0))&&catOk(s));
  const col=COLS.find(c=>c[0]===state.sort);
  r.sort((a,b)=>{let x=col[3](a),y=col[3](b);if(x==null)return 1;if(y==null)return -1;return (typeof x==='string'?x.localeCompare(y):x-y)*state.dir});
  return r;
}
function renderTable(){
  $('#tbl thead').innerHTML='<tr>'+COLS.map(c=>`<th class="${c[2]}" data-k="${c[0]}">${c[1]} <span class="ar">${state.sort===c[0]?(state.dir>0?'▲':'▼'):''}</span></th>`).join('')+'</tr>';
  $$('#tbl th').forEach(th=>th.onclick=()=>{const k=th.dataset.k;if(state.sort===k)state.dir*=-1;else{state.sort=k;state.dir=['ticker','layer','trend','rating'].includes(k)?1:-1}renderTable()});
  const fi=$('#f-inv').value;
  const r=rows();syncEmaControls();
  $('#tbl tbody').innerHTML=r.map(s=>{const p=s.price,st=s.street,ls=s.legend_summary;
    const invNote=fi?(()=>{const l=s.legends.find(x=>x.code===fi);return l?` <span class="b ${l.action||'HELD'}">${l.action||''}</span>`:''})():'';
    return `<tr data-t="${s.ticker}">
    <td class="l"><div class="tk">${s.ticker}${s.consensus8?' <span title="Consensus-8 priority" class="mut">★</span>':''}${invNote}</div><div class="nm">${esc(s.name)}</div></td>
    <td class="l mut">${esc(s.layer)}</td><td class="num">${f(p.close)}</td><td class="num">${pct(p.chg_1d_pct)}</td>
    <td class="num">${p.short_history_watch?'<span class="mut" title="Insufficient history">Insufficient history</span>':pct(p.dist200_pct)}${p.ema_immature?' <span class="mut" title="Fewer than 200 sessions">*</span>':''}</td><td class="num">${f(p.ema200)}</td><td class="num">${f(p.ema50)}</td><td class="num">${f(p.ema20)}</td>
    <td class="l">${p.short_history_watch&&!p.trend50_200?'<span class="mut">N/A</span>':`<span class="b ${p.trend50_200}">${p.trend50_200==='golden'?'Golden':'Death'}</span>`}</td><td>${rsiB(p.rsi14)}</td>
    <td class="num ${p.macd_hist>=0?'pos':'neg'}">${f(p.macd_hist,2)}</td><td class="num">${pct(p.from_hi52_pct)}</td>
    <td class="num">${f(st.beta_yahoo??p.beta_1y_calc,2)}</td>
    <td class="l">${st.rating_key?esc(RATING[st.rating_key]||st.rating_key):'N/A'} <span class="mut">${isNum(st.analysts)?'('+st.analysts+')':''}</span></td>
    <td class="num">${isNum(st.target_mean)?f(st.target_mean):'N/A'}</td><td class="num">${pct(st.upside_pct)}</td>
    <td>${catBadge(s)}</td>
    <td class="l"><span class="b ${s.quad.fit}">${s.quad.fit}</span></td>
    <td class="num">${ls.holders} <span class="${ls.net>0?'pos':ls.net<0?'neg':'mut'}">${ls.net>0?'+':''}${ls.net}</span></td>
    <td class="num" title="3M return ${s.rs&&isNum(s.rs.ret_3m_pct)?s.rs.ret_3m_pct.toFixed(1)+'%':'N/A'} vs QQQ ${s.rs&&isNum(s.rs.qqq_ret_3m_pct)?s.rs.qqq_ret_3m_pct.toFixed(1)+'%':'N/A'} · pillar ${s.pillars.rs}">${s.rs?pct(s.rs.rs_3m_pct):'N/A'}</td>
    <td class="num" title="Raw Street score ${s.pillars.street_raw}">${f(s.pillars.street,0)}</td>
    <td>${scoreCell(s._score)}</td><td class="l"><span class="b ${s._call}" title="${esc(s._gate||'')}">${s._call}</span>${s._gate?`<div class="gate">${gateTag(s)}</div>`:''}</td></tr>`}).join('')||`<tr><td class="l" colspan="${COLS.length}">No tickers match.</td></tr>`;
  $$('#tbl tbody tr[data-t]').forEach(tr=>tr.onclick=()=>openDrawer(tr.dataset.t));
  $('#count').textContent=`${r.length} of ${D.stocks.length} tickers · 3M RS vs QQQ = stock 3-month return minus QQQ (pillar = percentile) · Street pct = raw Street score percentile · Legends column = holders in latest 13F (non-stale filers) and net adds minus trims/exits · Catalyst = swarm sentiment −2 to +2 (⚑ red flag; 10% pillar, red flag caps Buy/Watch at Hold)· ★ consensus-8 priority · * 200-EMA immature (<200 sessions).`;
}
function spark(p){
  const c=p.spark||[],e=p.spark_ema200||[];if(c.length<2)return'';
  const all=[...c,...e].filter(isNum),mn=Math.min(...all),mx=Math.max(...all),w=600,h=120;
  const pt=(a)=>a.map((v,i)=>isNum(v)?`${(i/(a.length-1)*w).toFixed(1)},${(h-6-(v-mn)/(mx-mn||1)*(h-12)).toFixed(1)}`:null).filter(Boolean).join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="#a78bfa" stroke-width="1.6" stroke-dasharray="4 3" points="${pt(e)}"/><polyline fill="none" stroke="${p.short_history_watch?'#93c5fd':c[c.length-1]>=e[e.length-1]?'#4ade80':'#f87171'}" stroke-width="2" points="${pt(c)}"/></svg>
  <div class="mut" style="font-size:11.5px">Last ${c.length} sessions: ${p.short_history_watch?'close (200-day EMA: insufficient history)':'close (solid) vs 200-day EMA (dashed purple)'}. Range ${f(mn)}–${f(mx)}.</div>`;
}
// ---------------- Catalyst swarm (model v3: 10% 7th pillar + red-flag cap at Hold) ----------------
const hasCat=()=>!!(D.catalyst_swarm&&D.stocks.some(s=>s.catalyst));
const sgn=n=>!isNum(n)?'N/A':(n>0?'+':'')+(Number.isInteger(n)?n:n.toFixed(2));
const conf=c=>isNum(c)?c.toFixed(2):'N/A';
const scls=n=>!isNum(n)?'s0':n>0?'sp':n<0?'sn':'s0';
function srcLinks(urls){
  const u=(urls||[]).filter(x=>/^https?:\/\//i.test(x));
  if(!u.length)return '<span class="mut">no source link</span>';
  return u.map((x,i)=>{let h='';try{h=new URL(x).hostname.replace(/^www\./,'')}catch(e){}
    const lab=h==='sec.gov'?'SEC filing':h==='news.google.com'?'News':h||'Source';
    return '<a class="csrc" href="'+esc(x)+'" target="_blank" rel="noopener noreferrer" title="'+esc(x)+'">'+lab+(u.length>1?' '+(i+1):'')+' ↗</a>'}).join('');
}
function catBadge(s){
  const c=s.catalyst;if(!c)return '<span class="mut">N/A</span>';
  return '<span class="cb '+scls(c.sentiment_score)+'" title="Catalyst sentiment '+sgn(c.sentiment_score)+' (−2 to +2) · confidence '+conf(c.confidence)+(c.red_flag?' · RED FLAG':'')+': '+esc(c.catalyst_summary)+'">'+sgn(c.sentiment_score)+'</span>'+(c.red_flag?'<span class="rf" title="Catalyst red flag">⚑</span>':'');
}
function catListItem(x){
  return '<li class="ci"><button class="ctk" data-ct="'+esc(x.ticker)+'" title="Open '+esc(x.ticker)+' detail"><span class="rk">'+x.rank+'</span><span class="tk">'+esc(x.ticker)+'</span></button>'
   +'<div class="cib"><div class="cim"><span class="mut">'+esc(x.layer)+'</span><span class="cb '+scls(x.sentiment_score)+'">'+sgn(x.sentiment_score)+'</span>'+(x.red_flag?'<span class="rf" title="Red flag">⚑</span>':'')+'<span class="mut ccf">conf '+conf(x.confidence)+'</span></div>'
   +'<div class="cis">'+esc(x.catalyst_summary)+'</div><div class="csr">'+srcLinks(x.source_urls)+'</div></div></li>';
}
function renderCatalyst(){
  const el=$('#catalyst'),fc=$('#f-cat');if(!el)return;
  if(!hasCat()){el.hidden=true;if(fc)fc.hidden=true;return}
  const C=D.catalyst_swarm,n=D.stocks.filter(s=>s.catalyst).length;
  if(fc)fc.hidden=false;
  const chips=(C.layer_order||Object.keys(C.by_layer||{})).map(l=>{const v=C.by_layer[l]||{};
    return '<div class="lpc"><div class="lpn">'+esc(l)+' <span class="mut">'+(v.n??'')+'</span></div><div class="lpv"><span class="'+(isNum(v.avg_sentiment)?(v.avg_sentiment>0?'pos':v.avg_sentiment<0?'neg':''):'mut')+'">'+(isNum(v.avg_sentiment)?(v.avg_sentiment>0?'+':'')+v.avg_sentiment.toFixed(2):'N/A')+'</span><span class="lpr '+(v.red_flag_count?'hot':'')+'" title="Red flags">⚑ '+(v.red_flag_count??0)+'</span></div></div>'}).join('');
  el.hidden=false;
  el.innerHTML='<div class="cat-in">'
   +'<div class="cat-head"><h2>🛰️ Catalyst Swarm <span class="b pd-noscore" title="LLM news &amp; filings layer; model v3 7th pillar (10%). An active red flag caps Buy/Watch at Hold.">7th pillar · 10%</span></h2>'
   +'<div class="cat-meta"><span>Run <b>'+esc(C.run_started_et||'N/A')+'</b></span><span>Coverage <b>'+n+'/'+D.stocks.length+'</b></span>'+(C.model?'<span class="mut">'+esc(C.model)+'</span>':'')+'<span class="mut">⚑ '+(C.red_flag_total??D.stocks.filter(s=>s.catalyst&&s.catalyst.red_flag).length)+' red flags</span></div></div>'
   +(C.synthesis_summary?'<p class="cat-syn">'+esc(C.synthesis_summary)+'</p>':'')
   +'<div class="lpulse" aria-label="Layer pulse">'+chips+'</div>'
   +'<div class="cat-cols">'
   +'<div class="cat-col bull"><h3>▲ Top 5 bullish catalysts</h3><ol class="clist">'+(C.top5_bullish_catalysts||[]).map(catListItem).join('')+'</ol></div>'
   +'<div class="cat-col bear"><h3>⚑ Top 5 red flags</h3><ol class="clist">'+(C.top5_red_flags||[]).map(catListItem).join('')+'</ol></div>'
   +'</div>'
   +'<p class="foot cat-foot">Sentiment −2 to +2 from public headlines and SEC filings, summarized by an LLM. Click a ticker to open its detail; source links open in a new tab. Model v3: sentiment feeds the Catalyst pillar (10% of the score; −2 → 0, −1 → 25, 0 → 50, +1 → 75, +2 → 100), and an active red flag caps Buy/Watch at Hold. Research only.</p></div>';
}
function catalystCard(s){
  const c=s.catalyst;
  if(!c&&D.catalyst_swarm&&s.added_date)return `<div class="card catcard" style="margin-top:10px"><h3>Catalyst swarm</h3><p class="cats">Not yet analyzed: added after the latest catalyst swarm run. Model v3: Catalyst pillar ${isNum(s.pillars.catalyst)?s.pillars.catalyst.toFixed(0):'50'} / 100 (neutral) until the next run.</p></div>`;
  if(!c||!D.catalyst_swarm)return'';
  const C=D.catalyst_swarm;
  return '<div class="card catcard '+(c.red_flag?'flag':'')+'" style="margin-top:10px"><h3>Catalyst swarm <span class="mut" style="text-transform:none;letter-spacing:0">· run '+esc(C.run_started_et||'')+'</span></h3>'
   +'<div class="catb"><span class="cb '+scls(c.sentiment_score)+'">sentiment '+sgn(c.sentiment_score)+'</span>'+(c.red_flag?'<span class="b rf-b">⚑ Red flag</span>':'<span class="mut" style="font-size:12px">no red flag</span>')+'<span class="mut" style="font-size:12px">confidence '+conf(c.confidence)+'</span></div>'
   +'<p class="cats">'+esc(c.catalyst_summary||'N/A')+'</p><div class="csr">'+srcLinks(c.source_urls)+'</div>'
   +`<div class="mut" style="font-size:11.5px;margin-top:6px">Model v3: Catalyst pillar ${isNum(s.pillars.catalyst)?s.pillars.catalyst.toFixed(0):'50'} / 100 at weight ${W.catalyst} (10% by default).${c.red_flag?' ⚑ Active red flag: Buy/Watch is capped at Hold.':''}</div></div>`;
}
function legendTable(list,periods){
  if(!list.length)return'<p class="mut">None of the tracked legendary investors held this stock in their last 4 13F-HR filings.</p>';
  return `<div class="tablewrap" style="max-height:none"><table class="mini"><thead><tr><th class="l">Investor</th>${periods.map(p=>`<th>${qlabel(p)}<br><span class="mut">${p}</span></th>`).join('')}<th class="l">Latest move</th><th>Δ shares</th><th>Value</th><th>% port</th></tr></thead><tbody>`+
  list.map(l=>{const H={};l.history.forEach(h=>H[h.period]=h);return `<tr><td class="l"><b>${esc(l.investor)}</b><div class="nm">${esc(l.firm)}${l.stale?' · <span class="neg">stale (last filed '+l.latest_period+')</span>':''}</div></td>${periods.map(p=>{const h=H[p];return `<td class="num">${h?(h.shares?sh(h.shares):'—')+(h.call_shares?`<div class="mut">calls ${sh(h.call_shares)}</div>`:'')+(h.put_shares?`<div class="mut">puts ${sh(h.put_shares)}</div>`:''):'<span class="mut">n/f</span>'}</td>`}).join('')}
  <td class="l">${l.action?`<span class="b ${l.action}">${l.action}</span>`:''}</td><td class="num">${pct(l.pct_change_shares)}</td><td class="num">${money(l.value)}</td><td class="num">${isNum(l.pct_port)?l.pct_port.toFixed(2)+'%':'N/A'}</td></tr>`}).join('')+'</tbody></table></div><p class="mut" style="font-size:11.5px">Shares = long common (13F SH, no put/call), split-adjusted to today&rsquo;s share basis. n/f = no filing for that period. Value at quarter-end as reported in the filing.</p>';
}
function openDrawer(t){
  const s=D.stocks.find(x=>x.ticker===t);if(!s)return;const p=s.price,st=s.street,q=s.quad;
  const periods=[...new Set(s.legends.flatMap(l=>l.history.map(h=>h.period)))].sort().slice(-5);
  const rc=st.rec_counts;
  const leg=[...s.legends].sort((a,b)=>(b.value||0)-(a.value||0));
  $('#dr-body').innerHTML=`<div class="dh"><h2>${s.ticker}</h2><span class="mut">${esc(s.name)}</span><span class="px">${f(p.close)}</span>${pct(p.chg_1d_pct,2)}<span class="b ${s._call}" style="font-size:13px">${s._call} · ${s._score.toFixed(1)}</span></div>
  <div class="dr-actions"><button class="share-btn" id="btn-share-tk" data-tk="${s.ticker}">📤 Share Ticker Card (PNG)</button><button class="share-btn ghost" id="btn-copy-tk" data-tk="${s.ticker}">📋 Copy X Post</button></div>
  ${s._gate?`<div class="gatebox"><b>${esc(gateTag(s))}</b>: score-only call <span class="b ${s._raw}">${s._raw}</span> → final <span class="b ${s._call}">${s._call}</span>. ${esc(s._gate)}</div>`:`<div class="mut" style="font-size:12px">Score-only call: <span class="b ${s._raw}">${s._raw}</span> · no regime gate applied.</div>`}
  <div class="mut" style="margin:4px 0 6px">${esc(s.layer)}${s.secondary_layers.length?' (also '+s.secondary_layers.map(esc).join(', ')+')':''} · ${esc(st.sector||'N/A')} / ${esc(st.industry||'N/A')} · ${esc(s.notes||'')}</div>
  <div class="card"><h3>Score breakdown (your weights)</h3>${PILLARS.map(([k,n])=>{const v=pilVal(s,k);return `<div class="pil" data-pil="${k}"><span>${n}${s.price.short_history_watch&&!isNum(s.pillars[k])?' <span class="mut">(insufficient history; neutral)</span>':''}${k==='catalyst'&&isRed(s)?' <span class="rf" title="Catalyst red flag">⚑</span>':''}</span><span class="bar"><i style="width:${Math.max(2,v)}%;background:${color(v)}"></i></span><b class="num">${v.toFixed(0)}</b><span class="mut">w ${W[k]}</span></div>`}).join('')}
   <div class="mut" style="font-size:12px">Composite ${s._score.toFixed(1)} (default-weight score ${s.score.toFixed(1)} → ${s.call}). Buy ≥${TH.buy}, Hold ${TH.hold}–${TH.buy-0.1}, Sell &lt;${TH.hold}, then regime gates and the catalyst red-flag cap.</div>
   <div class="kv" style="margin-top:6px"><span>3M return vs QQQ</span><span>${s.rs&&s.rs.status==='insufficient history'?'N/A — insufficient history · neutral pillar 50':s.rs?`${f(s.rs.ret_3m_pct,1)}% vs ${f(s.rs.qqq_ret_3m_pct,1)}% = ${f(s.rs.rs_3m_pct,1)} pts · percentile ${f(s.pillars.rs,0)}`:'N/A'}</span><span>Street raw → percentile</span><span>${f(s.pillars.street_raw,1)} → ${f(s.pillars.street,0)}</span></div></div>
  ${catalystCard(s)}
  <div class="card" style="margin-top:10px"><h3>Price vs 200-day EMA</h3>${spark(p)}</div>
  <div class="grid2">
   <div class="card"><h3>EMAs (as of ${p.asof})</h3><div class="kv">${[200,50,20].map(n=>`<span>${n}-day EMA</span><span>${p.short_history_watch&&!isNum(p['ema'+n])?'N/A — insufficient history':`${f(p['ema'+n])} (${p['dist'+n+'_pct']>=0?'+':''}${f(p['dist'+n+'_pct'],2)}%)`}</span>`).join('')}
    <span>Side / last 200 cross</span><span>${p.side200||'N/A'} · ${p.last_cross200||'—'}${isNum(p.sessions_since_cross200)?' '+p.sessions_since_cross200+' sess ago':''}</span><span>50/200 trend</span><span>${p.short_history_watch&&!p.trend50_200?'N/A':p.trend50_200==='golden'?'Golden':'Death'}${isNum(p.sessions_since_cross50_200)?' · '+p.sessions_since_cross50_200+' sess':''}</span>
    <span>Watch state.json</span><span>${f(s.state.ema_200)} · ${esc(s.state.side||'')} · cross ${esc(s.state.new_cross||'none')}</span>${p.ema_immature?'<span>Note</span><span>EMA immature ('+p.bars+' bars)</span>':''}</div></div>
   <div class="card"><h3>Technicals</h3><div class="kv"><span>RSI 14</span><span>${f(p.rsi14,1)} ${s.rsi_zone}</span><span>MACD / signal</span><span>${f(p.macd,2)} / ${f(p.macd_signal,2)}</span><span>MACD histogram</span><span>${f(p.macd_hist,2)} (prev ${f(p.macd_hist_prev,2)})</span><span>52W high / low</span><span>${f(p.hi52)} / ${f(p.lo52)}</span><span>From 52W high</span><span>${f(p.from_hi52_pct,1)}%</span><span>1M / 3M</span><span>${f(p.chg_1m_pct,1)}% / ${p.short_history_watch&&!isNum(p.chg_3m_pct)?'N/A':f(p.chg_3m_pct,1)+'%'}</span><span>Beta Yahoo / 1y calc</span><span>${f(st.beta_yahoo)} / ${f(p.beta_1y_calc)}</span></div></div>
   <div class="card"><h3>Wall Street</h3><div class="kv"><span>Consensus</span><span>${st.rating_key?esc(RATING[st.rating_key]||st.rating_key):'N/A'}${isNum(st.rating_mean)?' ('+st.rating_mean.toFixed(2)+')':''}</span><span>Analysts</span><span>${st.analysts??'N/A'}</span><span>Avg target</span><span>${isNum(st.target_mean)?f(st.target_mean):'N/A'}</span><span>Implied upside</span><span>${isNum(st.upside_pct)?(st.upside_pct>=0?'+':'')+st.upside_pct.toFixed(1)+'%':'N/A'}</span><span>Target low / high</span><span>${isNum(st.target_low)?f(st.target_low):'N/A'} / ${isNum(st.target_high)?f(st.target_high):'N/A'}</span>
    ${rc?`<span>SB / B / H / S / SS</span><span>${rc.strongBuy} / ${rc.buy} / ${rc.hold} / ${rc.sell} / ${rc.strongSell}</span>`:''}<span>Fwd P/E</span><span>${f(st.forward_pe,1)}</span><span>Op. margin</span><span>${isNum(st.operating_margin)?(st.operating_margin*100).toFixed(1)+'%':'N/A'}</span><span>Fetched</span><span>${esc(st.fetched)}</span></div></div>
   <div class="card"><h3>Next quad: Quad ${D.quad.next.quad} fit</h3><div><span class="b ${q.fit}">${q.fit}</span> <b class="num">${q.score}</b>/100</div><ul class="why">${q.rationale.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>
    <div class="mut" style="font-size:11.5px;margin-top:6px">Hedgeye layer overlay (${esc(s.layer)}): ${esc((D.quad.layer_tilts[s.layer]||{}).note||'')}</div></div>
  </div>
  <div class="card"><h3>Legendary investors · 13F-HR history</h3>${legendTable(leg,periods)}</div>`;
  const stk=$('#btn-share-tk');if(stk)stk.onclick=()=>shareTickerCard(s.ticker);
  const ctk=$('#btn-copy-tk');if(ctk)ctk.onclick=()=>copyTickerPost(s.ticker);
  $('#drawer').classList.add('open');$('#drawer').setAttribute('aria-hidden','false');$('#scrim').hidden=false;$('#drawer').scrollTop=0;
}
function closeDrawer(){$('#drawer').classList.remove('open');$('#drawer').setAttribute('aria-hidden','true');$('#scrim').hidden=true}
function publicDisclosuresHTML(){
  const P=D.public_disclosures;if(!P||!(P.investors||[]).length)return'';
  const S=P.sources||{};
  const src=ids=>(ids||[]).map(id=>S[id]?`<a href="${esc(S[id].url)}" target="_blank" rel="noopener">${esc(S[id].label)}</a>`:'').filter(Boolean).join('<br>');
  const tk=t=>t?`<span class="tk">${esc(t)}</span>`:'<span class="mut">AI credit</span>';
  const cake=x=>x.in_cake?' <span class="pd-cake" title="In the AI Cake watchlist">🎂</span>':'';
  const cls=st=>/sold|caution|short/i.test(st||'')?'TRIMMED':/hedged/i.test(st||'')?'ADDED':'HELD';
  const rows=(list,withDate=true)=>(list||[]).map(x=>`<tr${x.ticker&&x.in_cake?` data-t="${esc(x.ticker)}"`:''}><td class="l">${tk(x.ticker)}${cake(x)}</td><td class="l"><span class="b ${cls(x.stance)}">${esc(x.stance)}</span></td>${withDate?`<td class="l num pd-dt">${esc(x.disclosed||'')}</td>`:''}<td class="l pd-d">${esc(x.detail||'')}</td>${withDate?`<td class="l pd-s">${src(x.sources)}</td>`:''}</tr>`).join('');
  let h=`<section class="pd" id="pd-non13f"><div class="pd-head"><h2>${esc(P.section_title||'Public Disclosures (Non-13F)')}</h2><span class="b pd-noscore">Not in the 13F score</span></div><p class="mut">${esc(P.note||'')}</p>`;
  P.investors.forEach(v=>{
    h+=`<div class="card pd-card"><h3>${esc(v.name)} · ${esc(v.outlet||'')}</h3><p class="pd-sum">${esc(v.summary||'')}</p>
     <h4 class="pd-h">Disclosed long positions</h4><div class="tablewrap pd-tw"><table class="mini"><thead><tr><th class="l">Ticker</th><th class="l">Stance</th><th class="l">Disclosed</th><th class="l">What he said</th><th class="l">Source</th></tr></thead><tbody>${rows(v.positions)}</tbody></table></div>
     <h4 class="pd-h">Exits &amp; cautions</h4><div class="tablewrap pd-tw"><table class="mini"><thead><tr><th class="l">Ticker</th><th class="l">Stance</th><th class="l">Disclosed</th><th class="l">What he said</th><th class="l">Source</th></tr></thead><tbody>${rows(v.exits_cautions)}</tbody></table></div>`+
     ((v.other_holdings||[]).length||(v.shorts_other||[]).length?`<div class="pd-other mut">${(v.other_holdings||[]).length?`<div><b>Other on-air holdings (outside AI Cake):</b> ${v.other_holdings.map(x=>esc(x.ticker)).join(', ')}</div>`:''}${(v.shorts_other||[]).length?`<div><b>Disclosed shorts (outside AI Cake):</b> ${v.shorts_other.map(x=>esc(x.ticker+' ('+x.stance.toLowerCase()+')')).join(', ')}</div>`:''}<div>Per ${src(['ontape-2026-12-21'])}</div></div>`:'')+
     `</div>`;
  });
  h+=`<p class="foot">🎂 = in the AI Cake watchlist. Click a cake ticker to open its detail. Disclosures are as stated publicly on the dates shown and may have changed since; as of ${esc(P.as_of||'')}. Not SEC filings, not included in any score.</p></section>`;
  return h;
}
function renderLegends(){
  const sel=state.inv;
  const summ=D.legends.map(l=>{const last=l.quarters[l.quarters.length-1];const cake=l.positions.filter(p=>p.shares>0);const cv=cake.reduce((a,p)=>a+p.value,0);
    const c={};l.positions.forEach(p=>{if(p.action)c[p.action]=(c[p.action]||0)+1});return {l,last,cake,cv,c}});
  let h=`<p class="mut">Latest 4 SEC 13F-HR periods per investor (long common shares; options shown separately). Click an investor to see every AI Cake position and the quarter-over-quarter moves. 13F filings lag: holdings are as of each quarter end and filed up to 45 days later.</p><div class="lgrid">`+
   `<button class="lchip ${!sel?'on':''}" data-c=""><b>All investors</b><small>Summary matrix</small></button>`+
   summ.map(({l,last,cake})=>`<button class="lchip ${sel===l.code?'on':''}" data-c="${l.code}"><b>${esc(l.investor)}</b><small>${esc(l.firm)} · ${cake.length} cake · ${qlabel(last.period)}${l.stale?' · stale':''}</small></button>`).join('')+'</div>';
  if(!sel){
    h+=`<div class="tablewrap"><table class="mini"><thead><tr><th class="l">Investor</th><th class="l">Quarters pulled (filed)</th><th>13F portfolio</th><th>AI Cake value</th><th>Cake %</th><th># cake</th><th>New</th><th>Added</th><th>Trimmed</th><th>Exited</th><th class="l">Top AI Cake holdings</th></tr></thead><tbody>`+
    summ.map(({l,last,cake,cv,c})=>`<tr data-c="${l.code}"><td class="l"><b>${esc(l.investor)}</b><div class="nm">${esc(l.firm)} · CIK ${l.cik}</div></td><td class="l mut">${l.quarters.map(q=>qlabel(q.period)).join(', ')}<div class="nm">last filed ${last.filed}${l.stale?' · <span class="neg">stale</span>':''}</div></td>
     <td class="num">${money(last.portfolio_value_usd)}</td><td class="num">${money(cv)}</td><td class="num">${last.portfolio_value_usd?(cv/last.portfolio_value_usd*100).toFixed(1)+'%':'N/A'}</td><td class="num">${cake.length}</td>
     <td class="num pos">${c.NEW||0}</td><td class="num pos">${c.ADDED||0}</td><td class="num neg">${c.TRIMMED||0}</td><td class="num neg">${c.EXITED||0}</td><td class="l">${cake.slice(0,5).map(p=>`<span class="tk">${p.ticker}</span> <span class="mut">${p.pct_port.toFixed(1)}%</span>`).join(' · ')||'<span class="mut">none</span>'}</td></tr>`).join('')+'</tbody></table></div>';
  } else {
    const {l,last,cake,cv}=summ.find(x=>x.l.code===sel);const periods=l.quarters.map(q=>q.period);
    h+=`<div class="card"><h3>${esc(l.investor)} · ${esc(l.firm)}</h3><div class="mut">EDGAR: ${esc(l.edgar_name)} (CIK ${l.cik}) · latest period ${last.period}, filed ${last.filed} · 13F portfolio ${money(last.portfolio_value_usd)} · AI Cake ${money(cv)} (${last.portfolio_value_usd?(cv/last.portfolio_value_usd*100).toFixed(1):'0'}%)${l.stale?' · <span class="neg">stale: no 13F-HR since '+last.period+'</span>':''}</div>
     <div style="margin-top:6px;font-size:12px">${l.quarters.map(q=>`<a href="${esc(q.filings[q.filings.length-1].index_url)}" target="_blank" rel="noopener">${qlabel(q.period)} filing (${q.filed})</a>`).join(' · ')}</div></div>
     <div class="tablewrap" style="margin-top:10px;max-height:none"><table class="mini"><thead><tr><th class="l">Ticker</th><th class="l">Layer</th>${periods.map(p=>`<th>${qlabel(p)}</th>`).join('')}<th class="l">Move</th><th>Δ shares</th><th>Value</th><th>% port</th><th class="l">Our call</th></tr></thead><tbody>`+
     (l.positions.map(p=>{const s=D.stocks.find(x=>x.ticker===p.ticker);const H={};p.history.forEach(x=>H[x.period]=x);return `<tr data-t="${p.ticker}"><td class="l tk">${p.ticker}</td><td class="l mut">${esc(s?s.layer:'')}</td>${periods.map(pp=>{const x=H[pp];return `<td class="num">${x&&x.shares?sh(x.shares):'—'}${x&&x.call_shares?`<div class="mut">calls ${sh(x.call_shares)}</div>`:''}${x&&x.put_shares?`<div class="mut">puts ${sh(x.put_shares)}</div>`:''}</td>`}).join('')}
      <td class="l">${p.action?`<span class="b ${p.action}">${p.action}</span>`:''}</td><td class="num">${pct(p.pct_change_shares)}</td><td class="num">${money(p.value)}</td><td class="num">${isNum(p.pct_port)?p.pct_port.toFixed(2)+'%':''}</td><td class="l">${s?`<span class="b ${s._call}">${s._call} ${s._score.toFixed(0)}</span>`:''}</td></tr>`}).join('')||'<tr><td class="l" colspan="9">No AI Cake positions in the last 4 filings.</td></tr>')+'</tbody></table></div>';
  }
  h+=publicDisclosuresHTML();
  $('#v-legends').innerHTML=h;
  $$('#v-legends .lchip,#v-legends tr[data-c]').forEach(b=>b.onclick=()=>{state.inv=b.dataset.c;renderLegends()});
  $$('#v-legends tr[data-t]').forEach(tr=>tr.onclick=()=>openDrawer(tr.dataset.t));
}
function renderMethod(){
  const m=D.methodology,i=D.integrity,h=D.signal_health||{},rg=D.regime||{},W0=m.weights;
  const cnt=c=>D.stocks.filter(s=>s.call===c).length;
  $('#v-method').innerHTML=`<div class="method"><h2>Methodology</h2><p><b>Research only — not financial advice.</b> Model ${esc((D.model||{}).version||'v3')}: the score is a transparent, deterministic 0–100 blend of seven pillars, each 0–100: Trend ${W0.trend}%, 3M RS vs QQQ ${W0.rs}%, Next-Quad fit ${W0.quad}%, Legends (13F) ${W0.legends}%, Momentum ${W0.momentum}%, Street percentile ${W0.street}%, Catalyst Swarm ${W0.catalyst}%. The Weights panel lets you test sensitivity; Reset restores the v3 model default.</p>
  <h3>1. Trend &amp; EMA positioning (${W0.trend}%)</h3><p>${esc(m.trend)}</p>
  <h3>2. 3-month relative strength vs QQQ (${W0.rs}%)</h3><p>${esc(m.rs)}</p>
  <h3>3. Next-Quad alignment (${W0.quad}%)</h3><p>${esc(m.quad)}</p><p class="mut">Next quad: Quad ${D.quad.next.quad} (${esc(D.quad.next.label)}) for ${esc(D.quad.next.period)}, ${esc(D.quad.next.timing)}. Source file: ${esc(D.quad.file)} (dated ${esc(D.quad.file_date)}). Quad stays a regime label and gate rather than carrying a larger weight.</p>
  <h3>4. Legendary investor sponsorship &amp; flow (${W0.legends}%)</h3><p>${esc(m.legends)}</p>
  <h3>5. Technical momentum (${W0.momentum}%)</h3><p>${esc(m.momentum)}</p>
  <h3>6. Street consensus &amp; target upside, as a percentile (${W0.street}%)</h3><p>Raw Street score: ${esc(m.street_raw||'')}</p><p>${esc(m.street)}</p>
  <h3>7. Catalyst Swarm (${W0.catalyst}%)</h3><p>${esc(m.catalyst||'')}</p><p class="mut">An active catalyst red flag also caps Buy/Watch at Hold (see gates below).</p>
  <h3>Composite &amp; call</h3><p>${esc(m.composite)}</p>
  <h3>Gates: Headwind gate, Quad 4 cap and Catalyst red-flag cap</h3><p>${esc(m.gates)}</p><p class="mut">Active overlay: ${esc(rg.overlay_label||'n/a')} (since ${esc(rg.overlay_from||'n/a')}); Quad 4 cap ${rg.quad4_active?'ON':'off'}. Official quarterly read: Quad ${esc(rg.official_quad)} (${esc(rg.official_period)}, last explicit ${esc(rg.official_as_of)}). Current board: ${cnt('Buy')} Buy · ${cnt('Watch')} Watch · ${cnt('Hold')} Hold · ${cnt('Sell')} Sell. <b>Watch</b> = meets the Buy score bar but held back by the Quad 4 overlay. Each stock keeps its score-only <code>raw_call</code>, its final <code>call</code>, and a <code>gate_reason</code> when gated.</p>
  <h3>Signal health (rolling reversal check)</h3><p>${esc(m.signal_health)}</p><p>Current reading: <b>${esc((h.status||'').toUpperCase())}</b>, mean rank correlation ${isNum(h.mean_ic)?(h.mean_ic>=0?'+':'')+h.mean_ic.toFixed(3):'N/A'} across ${h.n_windows} signal dates (${esc(h.first_signal_date)} to ${esc(h.last_signal_date)}, outcomes through ${esc(h.last_outcome_date)}); ${isNum(h.negative_share)?Math.round(h.negative_share*100)+'%':'N/A'} of those dates were negative. ${esc(h.reading||'')}</p>
  ${h.series?`<div class="shbars" title="Daily rank correlation">${h.series.map(x=>`<span class="${x.ic<0?'n':'p'}" style="height:${Math.max(3,Math.abs(x.ic)*40).toFixed(0)}px" title="${esc(x.signal_date)}: ${x.ic>=0?'+':''}${x.ic.toFixed(3)}"></span>`).join('')}</div><p class="mut" style="font-size:11.5px">Each bar: rank correlation for one signal date (green positive, red negative).</p>`:''}
  <h3>Data &amp; as-of</h3><ul><li>Prices/EMAs/RSI/MACD/52W/3M RS: Yahoo Finance daily closes (unadjusted, 2y history, EMA seeded with first close — same method as the AI Cake watch), plus QQQ for relative strength. Last completed session: ${esc(D.market_close_asof)}.</li>
  ${(i.gap_filled_sessions||[]).length?`<li>Sessions missing from Yahoo daily history and rebuilt: ${esc(i.gap_filled_sessions.join(', '))} (stock closes from the previously published build for that date; QQQ/SPY and intraday highs/lows from Yahoo 5-minute bars).</li>`:''}
  <li>EMA-200 cross-check vs AI Cake state.json (${esc(D.state.data_as_of)}): max abs difference ${i.ema200_vs_state_max_abs_diff_pct}% across ${i.ema200_vs_state_n} tickers.</li>
  <li>Analyst consensus, targets, beta, margins: Yahoo Finance quote summary, fetched ${esc(D.generated_et)}. Missing values show N/A and are never filled in.</li>
  <li>13F: ${esc(D.thirteenf.source)}. CUSIPs are mapped from a verified ticker→CUSIP list and every matched row's issuer name is checked (${i.thirteenf_audit.name_mismatch.length} mismatches). Look-alike issuers excluded: ${esc([...new Set(i.thirteenf_audit.unmapped_cake_like.map(x=>x.issuer+' ('+x.cusip+')'))].join('; ')||'none')}.</li>
  <li>Stock splits applied to 13F share history: ${Object.entries(i.split_events||{}).map(([t,v])=>esc(t+' '+v.map(x=>x[1]+':1 on '+x[0]).join(', '))).join(' · ')||'none'}.</li><li>Partial data: ${i.partial_data.map(x=>esc(x.ticker+': '+x.missing.join(', '))).join(' · ')||'none'}.</li></ul></div>`;
}

// ==================== UPGRADES 1-5 ====================
const PF_KEY='acm-portfolio-v1';
let alertFilter='all';
let toastTimer=null;

function showToast(msg){
  const el=$('#toast');if(!el)return;
  el.textContent=msg;el.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{el.hidden=true},2600);
}

function copyText(txt,okMsg){
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(()=>showToast(okMsg)).catch(()=>fallbackCopy(txt,okMsg));
  }else fallbackCopy(txt,okMsg);
}
function fallbackCopy(txt,okMsg){
  const ta=document.createElement('textarea');ta.value=txt;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();try{document.execCommand('copy');showToast(okMsg)}catch(e){showToast('Copy failed')}
  document.body.removeChild(ta);
}

// ---------- Upgrade 3: "What Changed Today" 60-Second Top Strip ----------
function computeLayerRotation(){
  const order=D.layer_order||['Energy','Chips','Infrastructure','Models','Applications'];
  const list=order.map(layer=>{
    const mem=D.stocks.filter(s=>s.layer===layer);
    const m1=mem.map(s=>s.price&&s.price.chg_1m_pct).filter(isNum);
    const d1=mem.map(s=>s.price&&s.price.chg_1d_pct).filter(isNum);
    const avg1m=m1.length?m1.reduce((a,b)=>a+b,0)/m1.length:null;
    const avg1d=d1.length?d1.reduce((a,b)=>a+b,0)/d1.length:null;
    const buys=mem.filter(s=>s._call==='Buy').length;
    const watches=mem.filter(s=>s._call==='Watch').length;
    const top=[...mem].sort((a,b)=>b._score-a._score)[0]||null;
    return {layer,n:mem.length,avg1m,avg1d,buys,watches,top};
  });
  const valid=list.filter(x=>isNum(x.avg1m));
  if(valid.length>=2){
    const sorted=[...valid].sort((a,b)=>b.avg1m-a.avg1m);
    sorted[0].tag='lead';
    sorted[sorted.length-1].tag='lag';
  }
  return list;
}

function renderTodayStrip(){
  const el=$('#today-strip');if(!el||!D)return;
  const al=D.alerts||{};
  const liveFlips=(!al.is_baseline)?(al.items||[]).filter(x=>x.type==='call_flip'):[];
  let flipTitle='Active Top Calls';
  let flipPills='';
  if(liveFlips.length){
    flipTitle='New Call Flips ('+liveFlips.length+')';
    flipPills=liveFlips.slice(0,6).map(x=>`<button class="ts-pill" data-tk="${esc(x.ticker)}" title="${esc(x.detail||'')}"><b>${esc(x.ticker)}</b><span class="b ${esc(x.to_call||'')}">${esc((x.from_call||'')+'→'+(x.to_call||''))}</span></button>`).join('');
  }else{
    const buys=D.stocks.filter(s=>s._call==='Buy').sort((a,b)=>b._score-a._score);
    const watches=D.stocks.filter(s=>s._call==='Watch').sort((a,b)=>b._score-a._score);
    const picks=buys.length?buys.slice(0,6):watches.slice(0,6);
    flipTitle=buys.length?'Top Active Buys (Baseline)':'Top Active Watch · Quad 4 Cap';
    flipPills=picks.length?picks.map(s=>`<button class="ts-pill" data-tk="${s.ticker}"><b>${s.ticker}</b><span class="b ${s._call}">${s._call}</span><span class="mut num">${s._score.toFixed(1)}</span></button>`).join(''):'<span class="mut">No Buy/Watch calls active.</span>';
  }

  const rot=computeLayerRotation();
  const rotHtml=rot.map(x=>`<button class="ts-layer ${x.tag||''}" data-lay="${esc(x.layer)}" title="Filter table to ${esc(x.layer)} · 1D avg ${isNum(x.avg1d)?(x.avg1d>=0?'+':'')+x.avg1d.toFixed(2)+'%':'N/A'}">
    <div class="ts-ln">${esc(x.layer)}${x.tag==='lead'?' ▲':x.tag==='lag'?' ▼':''}</div>
    <div class="ts-lv ${isNum(x.avg1m)?(x.avg1m>=0?'pos':'neg'):'mut'}">${isNum(x.avg1m)?(x.avg1m>=0?'+':'')+x.avg1m.toFixed(1)+'%':'N/A'}</div>
    <div class="ts-lm"><span>1M</span><span>${x.buys?x.buys+'B':x.watches+'W'}</span></div>
  </button>`).join('');

  const rfCount=D.stocks.filter(s=>isRed(s)).length;
  const topBull=((D.catalyst_swarm&&D.catalyst_swarm.top5_bullish_catalysts)||[]).slice(0,3);
  const bullHtml=topBull.map(c=>`<button class="ts-pill" data-tk="${esc(c.ticker)}" title="${esc(c.catalyst_summary||'')}"><b>${esc(c.ticker)}</b><span class="cb sp">${sgn(c.sentiment_score)}</span></button>`).join('');

  el.innerHTML=`<div class="ts-head">
    <h2>⚡ What Changed Today <span class="mut" style="font-size:12px;font-weight:400">60-second snapshot · ${esc(D.market_close_asof)}</span></h2>
    <div class="ts-actions">
      <button class="ts-btn" id="ts-share-5l">📤 Share 5-Layer Card</button>
      <button class="ts-btn" id="ts-copy-5l">📋 Copy X Post</button>
    </div>
  </div>
  <div class="ts-grid">
    <div class="ts-card"><h3>${esc(flipTitle)}</h3><div class="ts-pills">${flipPills}</div></div>
    <div class="ts-card"><h3>5-Layer Rotation (1M Avg) <span class="mut">▲ Lead · ▼ Lag</span></h3><div class="ts-layers">${rotHtml}</div></div>
    <div class="ts-card"><h3>Catalyst Pulse</h3><div class="ts-pills">
      <button class="ts-pill rf-pill" id="ts-rf-btn" title="Filter table to active Catalyst Red Flags">⚑ <b>${rfCount}</b> Red Flags</button>
      ${bullHtml||'<span class="mut">No bullish catalysts</span>'}
    </div></div>
  </div>`;

  el.querySelectorAll('[data-tk]').forEach(b=>b.onclick=()=>openDrawer(b.dataset.tk));
  el.querySelectorAll('[data-lay]').forEach(b=>b.onclick=()=>{
    state.layer=state.layer===b.dataset.lay?'All':b.dataset.lay;
    renderLayers();renderTable();
  });
  const rfb=$('#ts-rf-btn');
  if(rfb)rfb.onclick=()=>{
    const fc=$('#f-cat');if(!fc)return;
    fc.value=fc.value==='red'?'':'red';
    renderTable();
    const tw=$('.tablewrap');if(tw)tw.scrollIntoView({behavior:'smooth',block:'start'});
  };
  const s5=$('#ts-share-5l');if(s5)s5.onclick=shareFiveLayerCard;
  const c5=$('#ts-copy-5l');if(c5)c5.onclick=copyFiveLayerPost;
}

// ---------- Upgrade 2: Instant Call-Flip & Red-Flag Alert Center ----------
function renderAlertsBadge(){
  const badge=$('#alert-badge');if(!badge||!D||!D.alerts)return;
  const n=(D.alerts.counts&&D.alerts.counts.total)||0;
  badge.textContent=n;
  badge.hidden=n<=0;
}
function openAlerts(){
  closeDrawer();
  renderAlertsBody();
  const ad=$('#alert-drawer');if(!ad)return;
  ad.classList.add('open');ad.setAttribute('aria-hidden','false');$('#scrim').hidden=false;
}
function closeAlerts(){
  const ad=$('#alert-drawer');if(!ad)return;
  ad.classList.remove('open');ad.setAttribute('aria-hidden','true');
  if(!$('#drawer').classList.contains('open'))$('#scrim').hidden=true;
}
function renderAlertsBody(){
  const body=$('#al-body');if(!body||!D)return;
  const al=D.alerts||{is_baseline:true,counts:{total:0,call_flip:0,red_flag:0,legend:0},items:[]};
  const c=al.counts||{total:0,call_flip:0,red_flag:0,legend:0};
  const items=(al.items||[]).filter(x=>alertFilter==='all'||x.type===alertFilter);
  const typeLabel={call_flip:'Call Flip',red_flag:'Red Flag',legend:'13F Legend'};

  body.innerHTML=`<div class="al-head">
    <h2>🔔 Alert Center</h2>
    <span class="tr-badge ${al.is_baseline?'':'live'}">${al.is_baseline?'Baseline Snapshot':'Live EOD Diff'}</span>
  </div>
  <p class="mut" style="font-size:12px;margin:0 0 10px">${al.is_baseline?'First-run baseline showing active Buy/Watch calls, active Catalyst Red Flags, and latest-quarter 13F Legend new stakes. Live daily diffs activate automatically on the next EOD session.':'Diffed '+esc(al.prev_asof||'prior')+' → '+esc(al.asof||'')+'.'}</p>
  <div class="al-filters">
    <button class="al-pill ${alertFilter==='all'?'on':''}" data-af="all">All (${c.total||0})</button>
    <button class="al-pill ${alertFilter==='call_flip'?'on':''}" data-af="call_flip">Call Flips (${c.call_flip||0})</button>
    <button class="al-pill ${alertFilter==='red_flag'?'on':''}" data-af="red_flag">Red Flags (${c.red_flag||0})</button>
    <button class="al-pill ${alertFilter==='legend'?'on':''}" data-af="legend">Legends (${c.legend||0})</button>
  </div>
  <div class="al-list">
    ${items.length?items.map(x=>`<button class="al-item ${esc(x.severity||'')}" data-altk="${esc(x.ticker||'')}">
      <div class="al-meta"><span>${esc(typeLabel[x.type]||x.type)}${x.baseline?' · Baseline':''} · ${esc(x.layer||'')}</span><span>${esc(x.date||'')}</span></div>
      <div class="al-title">${esc(x.title||'')}</div>
      <div class="al-detail">${esc(x.detail||'')}</div>
    </button>`).join(''):'<p class="mut">No alerts in this category.</p>'}
  </div>
  <div class="al-note">
    <h3>How to Get Daily Alerts</h3>
    Every EOD refresh runs <code>scripts/check_alerts.py</code> to diff today&rsquo;s snapshot against <code>data/prev_snapshot.json</code> and publish <code>data/alerts.json</code>. Connect a daily scheduled routine or webhook to read <code>data/alerts.json</code> after market close (4:45 PM ET) for instant iMessage, email, or Slack delivery whenever a ticker flips call, trips a Catalyst Swarm red flag, or sees a new 13F superinvestor stake.
  </div>`;

  body.querySelectorAll('[data-af]').forEach(b=>b.onclick=()=>{alertFilter=b.dataset.af;renderAlertsBody()});
  body.querySelectorAll('[data-altk]').forEach(b=>b.onclick=()=>{
    const tk=b.dataset.altk;if(!tk)return;
    closeAlerts();openDrawer(tk);
  });
}

// ---------- Upgrade 1: Live Track Record & Transparent 12M Walk-Forward Backtest ----------
function renderEquitySvg(curve){
  if(!curve||curve.length<2)return'<p class="mut">Not enough history to plot equity curve.</p>';
  const w=720,h=220,padL=46,padR=16,padT=14,padB=28;
  const vals=[];
  curve.forEach(c=>{if(isNum(c.model_idx))vals.push(c.model_idx);if(isNum(c.qqq_idx))vals.push(c.qqq_idx);if(isNum(c.smh_idx))vals.push(c.smh_idx)});
  const mn=Math.min(...vals,95),mx=Math.max(...vals,105);
  const xOf=i=>padL+(i/(curve.length-1))*(w-padL-padR);
  const yOf=v=>padT+(1-(v-mn)/(mx-mn||1))*(h-padT-padB);
  const line=(key)=>curve.map((c,i)=>isNum(c[key])?`${xOf(i).toFixed(1)},${yOf(c[key]).toFixed(1)}`:null).filter(Boolean).join(' ');

  const ticks=[mn,(mn+mx)/2,mx];
  const grid=ticks.map(v=>`<line x1="${padL}" y1="${yOf(v).toFixed(1)}" x2="${w-padR}" y2="${yOf(v).toFixed(1)}" stroke="#24304a" stroke-dasharray="3 3"/><text x="${padL-6}" y="${(yOf(v)+4).toFixed(1)}" fill="#8c98b0" font-size="10.5" text-anchor="end" font-family="ui-monospace,monospace">${v.toFixed(0)}</text>`).join('');
  const midIdx=Math.floor((curve.length-1)/2);
  const xLabels=[0,midIdx,curve.length-1].map(i=>`<text x="${xOf(i).toFixed(1)}" y="${h-8}" fill="#8c98b0" font-size="10.5" text-anchor="${i===0?'start':i===curve.length-1?'end':'middle'}" font-family="ui-monospace,monospace">${esc(curve[i].date)}</text>`).join('');
  const hasSmh=curve.some(c=>isNum(c.smh_idx));

  return `<svg class="tr-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    ${grid}${xLabels}
    ${hasSmh?`<polyline fill="none" stroke="#a78bfa" stroke-width="1.8" stroke-dasharray="2 3" points="${line('smh_idx')}"/>`:''}
    <polyline fill="none" stroke="#6ea8ff" stroke-width="2" stroke-dasharray="5 4" points="${line('qqq_idx')}"/>
    <polyline fill="none" stroke="#22c55e" stroke-width="2.6" points="${line('model_idx')}"/>
  </svg>`;
}

function renderTrackRecord(){
  const el=$('#v-track');if(!el||!D)return;
  const tr=D.track_record;
  if(!tr){el.innerHTML='<div class="tr-sec"><p class="mut">Track record data not available in this build.</p></div>';return}
  const wf=tr.walk_forward_12m;
  const ll=tr.live_ledger||{n_sessions:0,log:[]};
  const kpi=(k,v,n='')=>`<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="n">${n}</div></div>`;

  let wfHtml='';
  if(wf){
    const last=wf.equity_curve[wf.equity_curve.length-1]||{};
    wfHtml=`<div class="tr-sec">
      <div class="tr-sec-head">
        <h2>📈 12-Month Walk-Forward Backtest <span class="tr-badge">Technical Pillars · Real OHLCV</span></h2>
        <span class="mut" style="font-size:12px">${esc(wf.start_date)} → ${esc(wf.end_date)} · ${wf.n_months} monthly rebalances</span>
      </div>
      <div class="tr-kpis">
        ${kpi('Model (Tech ≥65)',pct(wf.model_return_pct,2),wf.total_picks+' total monthly picks')}
        ${kpi('QQQ Benchmark',pct(wf.qqq_return_pct,2),'Alpha vs QQQ: '+pct(wf.alpha_vs_qqq_pct,2))}
        ${kpi('SMH Benchmark',pct(wf.smh_return_pct,2),'Alpha vs SMH: '+pct(wf.alpha_vs_smh_pct,2))}
        ${kpi('Hit Rate vs QQQ',isNum(wf.hit_rate_vs_qqq_pct)?wf.hit_rate_vs_qqq_pct.toFixed(1)+'%':'N/A',wf.months_beat_qqq+'/'+wf.n_months+' months · pick win '+f(wf.pick_win_rate_pct,1)+'%')}
        ${kpi('Max Drawdown',pct(wf.max_drawdown_pct,2),'QQQ '+f(wf.qqq_max_drawdown_pct,1)+'% · SMH '+f(wf.smh_max_drawdown_pct,1)+'%')}
      </div>
      <div class="tr-chart-card">
        ${renderEquitySvg(wf.equity_curve)}
        <div class="tr-legend">
          <span class="tr-leg-item"><i class="tr-dot" style="background:#22c55e"></i>Model Tech Pillars (${f(last.model_idx,1)})</span>
          <span class="tr-leg-item"><i class="tr-dot" style="background:#6ea8ff"></i>QQQ (${f(last.qqq_idx,1)})</span>
          ${isNum(last.smh_idx)?`<span class="tr-leg-item"><i class="tr-dot" style="background:#a78bfa"></i>SMH (${f(last.smh_idx,1)})</span>`:''}
          <span class="mut">Indexed to 100 on ${esc(wf.start_date)}</span>
        </div>
      </div>
      <div class="tablewrap" style="max-height:280px"><table class="mini">
        <thead><tr><th class="l">Period</th><th>Picks</th><th class="l">Top-Scored Names</th><th>Model</th><th>QQQ</th><th>SMH</th><th>Alpha vs QQQ</th></tr></thead>
        <tbody>${(wf.months||[]).slice().reverse().map(m=>{
          const alq=(isNum(m.model_ret_pct)&&isNum(m.qqq_ret_pct))?m.model_ret_pct-m.qqq_ret_pct:null;
          return `<tr><td class="l num">${esc(m.start_date)} → ${esc(m.date)}</td><td class="num">${m.n_picks}</td><td class="l mut">${esc((m.top_picks||[]).join(', ')||'Cash')}</td><td class="num">${pct(m.model_ret_pct,2)}</td><td class="num">${pct(m.qqq_ret_pct,2)}</td><td class="num">${pct(m.smh_ret_pct,2)}</td><td class="num">${pct(alq,2)}</td></tr>`;
        }).join('')}</tbody>
      </table></div>
      <p class="tr-note">${esc(wf.methodology_note||'')}</p>
    </div>`;
  }

  const llHtml=`<div class="tr-sec">
    <div class="tr-sec-head">
      <h2>🧾 Live Forward Ledger <span class="tr-badge live">Real EOD Snapshots · ${ll.n_sessions||0} session${ll.n_sessions===1?'':'s'}</span></h2>
      <span class="mut" style="font-size:12px">${esc(ll.first_date||'N/A')} → ${esc(ll.latest_date||'N/A')} · QQQ $${f(ll.qqq_close)} · SMH $${f(ll.smh_close)}</span>
    </div>
    <p class="mut" style="margin:0 0 10px;font-size:12.5px">${esc(ll.note||'')}</p>
    <div class="tablewrap" style="max-height:420px"><table class="mini">
      <thead><tr><th class="l">Ticker</th><th class="l">Layer</th><th class="l">Call</th><th>Score</th><th class="l">Entry Date</th><th>Entry $</th><th>Latest $</th><th>Return</th><th>QQQ</th><th>Alpha</th></tr></thead>
      <tbody>${(ll.log||[]).map(r=>`<tr data-trtk="${esc(r.ticker)}" style="cursor:pointer">
        <td class="l"><b>${esc(r.ticker)}</b> <span class="mut">${esc(r.name||'')}</span></td>
        <td class="l mut">${esc(r.layer||'')}</td>
        <td class="l"><span class="b ${esc(r.call||'')}">${esc(r.call||'')}</span></td>
        <td class="num">${f(r.score,1)}</td>
        <td class="l num">${esc(r.entry_date||'N/A')}</td>
        <td class="num">${f(r.entry_price)}</td>
        <td class="num">${f(r.latest_price)}</td>
        <td class="num">${pct(r.return_pct,2)}</td>
        <td class="num">${pct(r.qqq_return_pct,2)}</td>
        <td class="num">${pct(r.alpha_vs_qqq_pct,2)}</td>
      </tr>`).join('')||'<tr><td class="l mut" colspan="10">No active Buy, Watch, or Sell calls logged yet.</td></tr>'}</tbody>
    </table></div>
  </div>`;

  el.innerHTML=`<div class="tr-wrap">${wfHtml}${llHtml}</div>`;
  el.querySelectorAll('tr[data-trtk]').forEach(tr=>tr.onclick=()=>openDrawer(tr.dataset.trtk));
}

// ---------- Upgrade 4: "My Portfolio" Overlay (localStorage acm-portfolio-v1) ----------
function loadPortfolio(){
  try{
    const raw=JSON.parse(localStorage.getItem(PF_KEY)||'[]');
    if(Array.isArray(raw))return raw.filter(x=>x&&typeof x.ticker==='string'&&isNum(x.amount)&&x.amount>0);
  }catch(e){}
  return [];
}
function savePortfolio(list){
  try{localStorage.setItem(PF_KEY,JSON.stringify(list))}catch(e){}
}
function upsertHolding(list,ticker,mode,amount){
  const tk=ticker.trim().toUpperCase().replace(/[^A-Z0-9.-]/g,'');
  if(!tk||!isNum(amount)||amount<=0)return list;
  const idx=list.findIndex(x=>x.ticker===tk);
  const rec={ticker:tk,mode:mode==='shares'?'shares':'dollars',amount:+amount};
  if(idx>=0)list[idx]=rec;else list.push(rec);
  return list;
}
function parseBulkHoldings(str){
  const out=[];
  const parts=str.split(/[,\n;]+/).map(x=>x.trim()).filter(Boolean);
  for(const p of parts){
    const m=p.match(/^([A-Za-z][A-Za-z0-9.-]{0,6})\s+\$?([0-9]+(?:\.[0-9]+)?)(sh|shares?)?$/i);
    if(m){
      const tk=m[1].toUpperCase(),amt=parseFloat(m[2]),mode=m[3]?'shares':'dollars';
      if(amt>0)out.push({ticker:tk,mode,amount:amt});
    }
  }
  return out;
}

function renderPortfolio(){
  const el=$('#v-portfolio');if(!el||!D)return;
  const holdings=loadPortfolio();
  const byTk=Object.fromEntries(D.stocks.map(s=>[s.ticker,s]));
  const order=D.layer_order||['Energy','Chips','Infrastructure','Models','Applications'];

  // Compute live values
  const rows=holdings.map(h=>{
    const s=byTk[h.ticker]||null;
    const px=s&&s.price&&isNum(s.price.close)?s.price.close:null;
    const val=h.mode==='shares'?(px?h.amount*px:0):h.amount;
    const shs=h.mode==='shares'?h.amount:(px?h.amount/px:null);
    const flags=[];
    if(s){
      if(s._call==='Sell')flags.push('Sell');
      if(isRed(s))flags.push('⚑ Red Flag');
      if(s.quad&&s.quad.fit==='Headwind')flags.push('Headwind');
    }else flags.push('Outside AI Cake');
    return {h,s,px,val,shs,flags};
  });

  const totalVal=rows.reduce((a,r)=>a+r.val,0);
  rows.forEach(r=>{r.wt=totalVal>0?(r.val/totalVal*100):0});
  rows.sort((a,b)=>b.val-a.val);

  const cakeRows=rows.filter(r=>r.s&&r.val>0);
  const cakeVal=cakeRows.reduce((a,r)=>a+r.val,0);
  const wScore=cakeVal>0?cakeRows.reduce((a,r)=>a+r.s._score*r.val,0)/cakeVal:null;
  const atRisk=rows.filter(r=>r.s&&(r.s._call==='Sell'||isRed(r.s)||(r.s.quad&&r.s.quad.fit==='Headwind')));

  const layerAlloc=order.map(l=>{
    const lv=rows.filter(r=>r.s&&r.s.layer===l).reduce((a,r)=>a+r.val,0);
    const pctUser=totalVal>0?(lv/totalVal*100):0;
    const pctBench=D.stocks.filter(s=>s.layer===l).length/D.stocks.length*100;
    return {layer:l,val:lv,pctUser,pctBench};
  });
  const coveredLayers=layerAlloc.filter(x=>x.val>0).length;

  // Callouts
  const callouts=[];
  if(rows.length){
    layerAlloc.filter(x=>x.pctUser>45).forEach(x=>callouts.push({cls:'warn',txt:`Concentration alert: ${x.layer} is ${x.pctUser.toFixed(1)}% of your portfolio (>45%).`}));
    const missing=layerAlloc.filter(x=>x.val===0).map(x=>x.layer);
    if(missing.length)callouts.push({cls:'warn',txt:`Layer gap: 0% exposure to ${missing.join(', ')}.`});
    atRisk.forEach(r=>callouts.push({cls:'risk',txt:`${r.h.ticker} (${r.wt.toFixed(1)}% weight): ${r.flags.join(' · ')} — score ${r.s._score.toFixed(1)} (${r.s._call}).`}));
    if(!callouts.length)callouts.push({cls:'ok',txt:'Balanced across all 5 AI Cake layers with no Sell, Red Flag, or Headwind holdings.'});
  }

  const dlOpts=D.stocks.map(s=>`<option value="${s.ticker}">${esc(s.name)} (${esc(s.layer)})</option>`).join('');
  const kpi=(k,v,n='')=>`<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="n">${n}</div></div>`;

  el.innerHTML=`<div class="pf-wrap">
    <div class="pf-card">
      <div class="pf-head">
        <h2>💼 My Portfolio Overlay</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="pf-btn ghost" id="pf-sample" title="Loads a clearly labeled sample AI portfolio">Load Example Portfolio</button>
          ${rows.length?'<button class="pf-btn danger" id="pf-clear">Clear All</button>':''}
        </div>
      </div>
      <div class="pf-controls">
        <form class="pf-form" id="pf-form">
          <input type="text" id="pf-tk" list="pf-tickers" placeholder="Ticker (NVDA)" required autocomplete="off">
          <datalist id="pf-tickers">${dlOpts}</datalist>
          <select id="pf-mode"><option value="dollars">Dollars ($)</option><option value="shares">Shares</option></select>
          <input type="number" id="pf-amt" placeholder="Amount" min="0.01" step="any" required>
          <button class="pf-btn" type="submit">Add / Update</button>
        </form>
        <div class="pf-bulk">
          <input type="text" id="pf-bulk-in" placeholder="Bulk paste: NVDA 15000, TSM 8000, CEG 5000">
          <button class="pf-btn ghost" id="pf-bulk-btn" type="button">Parse &amp; Add</button>
        </div>
      </div>
      <p class="mut" style="font-size:11.5px;margin:8px 0 0">Stored locally in your browser (<code>acm-portfolio-v1</code>). Never sent to any server.</p>
    </div>

    ${rows.length?`<div class="pf-card">
      <div class="pf-kpis">
        ${kpi('Total Portfolio',money(totalVal),rows.length+' holding'+(rows.length===1?'':'s'))}
        ${kpi('Weighted v3 Score',isNum(wScore)?`<span style="color:${color(wScore)}">${wScore.toFixed(1)}</span>`:'N/A','Across AI Cake holdings')}
        ${kpi('Holdings at Risk',atRisk.length,atRisk.length?'Sell / Red Flag / Headwind':'None flagged')}
        ${kpi('AI Layers Covered',coveredLayers+' / 5','Energy · Chips · Infra · Models · Apps')}
      </div>
      <div class="pf-split">
        <div>
          <h3 style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.5px;color:var(--mut)">5-Layer Allocation vs AI Cake Benchmark (yellow marker)</h3>
          <div class="pf-bars">${layerAlloc.map(x=>`<div class="pf-bar-row">
            <span>${esc(x.layer)}</span>
            <div class="pf-track" title="You: ${x.pctUser.toFixed(1)}% · AI Cake benchmark: ${x.pctBench.toFixed(1)}%"><div class="pf-fill" style="width:${Math.min(100,x.pctUser).toFixed(1)}%"></div><div class="pf-bench" style="left:${Math.min(99,x.pctBench).toFixed(1)}%"></div></div>
            <span class="num" style="text-align:right"><b>${x.pctUser.toFixed(1)}%</b> <span class="mut">vs ${x.pctBench.toFixed(0)}%</span></span>
          </div>`).join('')}</div>
        </div>
        <div>
          <h3 style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.5px;color:var(--mut)">Concentration &amp; Risk Callouts</h3>
          <div class="pf-alerts">${callouts.map(c=>`<div class="pf-alert ${c.cls}">${esc(c.txt)}</div>`).join('')}</div>
        </div>
      </div>
      <div class="tablewrap" style="max-height:none"><table class="mini">
        <thead><tr><th class="l">Ticker</th><th class="l">Layer</th><th>Value</th><th>Weight</th><th>Shares</th><th>Score</th><th class="l">Call</th><th class="l">Risk &amp; Action</th><th></th></tr></thead>
        <tbody>${rows.map(r=>`<tr>
          <td class="l">${r.s?`<button class="ts-pill" data-pftk="${r.h.ticker}"><b>${esc(r.h.ticker)}</b></button>`:`<b>${esc(r.h.ticker)}</b>`}</td>
          <td class="l mut">${esc(r.s?r.s.layer:'Non-Cake')}</td>
          <td class="num">${money(r.val)}</td>
          <td class="num">${r.wt.toFixed(1)}%</td>
          <td class="num">${isNum(r.shs)?f(r.shs,2):'N/A'}</td>
          <td class="num">${r.s?scoreCell(r.s._score):'N/A'}</td>
          <td class="l">${r.s?`<span class="b ${r.s._call}">${r.s._call}</span>`:'<span class="mut">N/A</span>'}</td>
          <td class="l">${r.flags.length?r.flags.map(fl=>`<span class="b ${/Sell|Red Flag/.test(fl)?'Sell':/Headwind/.test(fl)?'Headwind':'Hold'}">${esc(fl)}</span>`).join(' '):'<span class="pos">OK</span>'}</td>
          <td class="num"><button class="pf-del" data-pfdel="${esc(r.h.ticker)}" title="Remove">✕</button></td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>`:'<div class="pf-card"><p class="mut" style="margin:0">Add your holdings above, bulk-paste a list like <code>NVDA 15000, TSM 8000, CEG 5000</code>, or click <b>Load Example Portfolio</b> to map your exposure across the 5 AI Cake layers and spot Sell / Red-Flag / Headwind risks.</p></div>'}
  </div>`;

  const form=$('#pf-form');
  if(form)form.onsubmit=e=>{
    e.preventDefault();
    const list=upsertHolding(loadPortfolio(),$('#pf-tk').value,$('#pf-mode').value,parseFloat($('#pf-amt').value));
    savePortfolio(list);renderPortfolio();showToast('Holding saved');
  };
  const bbtn=$('#pf-bulk-btn');
  if(bbtn)bbtn.onclick=()=>{
    const parsed=parseBulkHoldings($('#pf-bulk-in').value||'');
    if(!parsed.length){showToast('Use format: NVDA 15000, TSM 8000');return}
    let list=loadPortfolio();
    parsed.forEach(p=>{list=upsertHolding(list,p.ticker,p.mode,p.amount)});
    savePortfolio(list);renderPortfolio();showToast(`Added ${parsed.length} holding(s)`);
  };
  const samp=$('#pf-sample');
  if(samp)samp.onclick=()=>{
    const sample=[
      {ticker:'NVDA',mode:'dollars',amount:15000},
      {ticker:'AVGO',mode:'dollars',amount:10000},
      {ticker:'ANET',mode:'dollars',amount:8000},
      {ticker:'TLN',mode:'dollars',amount:6000},
      {ticker:'MSFT',mode:'dollars',amount:11000},
      {ticker:'PLTR',mode:'dollars',amount:5000},
    ];
    savePortfolio(sample);renderPortfolio();showToast('Loaded example portfolio (sample)');
  };
  const clr=$('#pf-clear');
  if(clr)clr.onclick=()=>{savePortfolio([]);renderPortfolio();showToast('Portfolio cleared')};
  el.querySelectorAll('[data-pfdel]').forEach(b=>b.onclick=()=>{
    savePortfolio(loadPortfolio().filter(x=>x.ticker!==b.dataset.pfdel));renderPortfolio();
  });
  el.querySelectorAll('[data-pftk]').forEach(b=>b.onclick=()=>openDrawer(b.dataset.pftk));
}

// ---------- Upgrade 5: One-Click Shareable X / LinkedIn PNG Cards (1200x675 Canvas) ----------
function roundRect(ctx,x,y,w,h,r){
  ctx.beginPath();
  ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
}
function callHex(c){return c==='Buy'?'#22c55e':c==='Watch'?'#60a5fa':c==='Hold'?'#eab308':'#ef4444'}
function scoreHex(s){return s>=TH.buy?'#22c55e':s>=TH.hold?'#eab308':'#ef4444'}
function wrapLines(ctx,text,maxW,maxLines){
  const words=String(text||'').split(/\s+/),lines=[];let cur='';
  for(const w of words){
    const next=cur?cur+' '+w:w;
    if(ctx.measureText(next).width>maxW&&cur){lines.push(cur);cur=w;if(lines.length===maxLines-1)break}
    else cur=next;
  }
  if(cur&&lines.length<maxLines)lines.push(cur);
  if(lines.length===maxLines&&words.length>0){
    const last=lines[maxLines-1];
    if(ctx.measureText(last).width>maxW)lines[maxLines-1]=last.slice(0,-3)+'...';
  }
  return lines;
}
function downloadCanvas(canvas,filename){
  const url=canvas.toDataURL('image/png');
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  showToast('Downloaded '+filename);
  return url;
}

function renderFiveLayerCanvas(){
  const Wc=1200,Hc=675;
  const cv=document.createElement('canvas');cv.width=Wc;cv.height=Hc;
  const ctx=cv.getContext('2d');

  // Dark gradient background
  const g=ctx.createLinearGradient(0,0,Wc,Hc);
  g.addColorStop(0,'#0b0f17');g.addColorStop(1,'#11192b');
  ctx.fillStyle=g;ctx.fillRect(0,0,Wc,Hc);

  // Header
  ctx.fillStyle='#e6ebf5';ctx.font='700 32px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif';
  ctx.fillText('AI CAKE MONITOR · 5-LAYER ROTATION',48,68);
  ctx.fillStyle='#8c98b0';ctx.font='500 17px ui-monospace,SFMono-Regular,Menlo,monospace';
  ctx.fillText('Market Close '+D.market_close_asof+'  ·  '+D.stocks.length+' Tickers  ·  7-Pillar v3 Engine',48,98);

  // Quad badge
  const qLab=(D.regime&&D.regime.overlay_label)?D.regime.overlay_label:('Quad '+(D.quad&&D.quad.current_official?D.quad.current_official.quad:''));
  ctx.font='700 15px ui-monospace,SFMono-Regular,Menlo,monospace';
  const qw=Math.min(340,ctx.measureText(qLab).width+32);
  roundRect(ctx,Wc-48-qw,40,qw,36,18);
  ctx.fillStyle=Q4()?'rgba(234,179,8,0.16)':'rgba(34,197,94,0.16)';ctx.fill();
  ctx.strokeStyle=Q4()?'#eab308':'#22c55e';ctx.lineWidth=1.5;ctx.stroke();
  ctx.fillStyle=Q4()?'#fde047':'#4ade80';ctx.textAlign='center';
  ctx.fillText(qLab.slice(0,30),Wc-48-qw/2,63);
  ctx.textAlign='left';

  // 5 Layer Cards
  const rot=computeLayerRotation();
  const gap=16,cardW=(Wc-96-gap*4)/5,cardY=132,cardH=440;
  rot.forEach((x,i)=>{
    const cx=48+i*(cardW+gap);
    roundRect(ctx,cx,cardY,cardW,cardH,16);
    ctx.fillStyle='#121826';ctx.fill();
    ctx.strokeStyle=x.tag==='lead'?'#22c55e':x.tag==='lag'?'#ef4444':'#24304a';
    ctx.lineWidth=x.tag?2:1.2;ctx.stroke();

    // Layer title
    ctx.fillStyle='#e6ebf5';ctx.font='700 20px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif';
    ctx.fillText(x.layer,cx+16,cardY+38);
    ctx.fillStyle='#8c98b0';ctx.font='500 13px ui-monospace,monospace';
    ctx.fillText(x.n+' stocks'+(x.tag==='lead'?' · LEAD':x.tag==='lag'?' · LAG':''),cx+16,cardY+60);

    // 1M avg return
    ctx.fillStyle='#8c98b0';ctx.font='600 12px -apple-system,sans-serif';
    ctx.fillText('1M AVG RETURN',cx+16,cardY+104);
    const m1=isNum(x.avg1m)?((x.avg1m>=0?'+':'')+x.avg1m.toFixed(1)+'%'):'N/A';
    ctx.fillStyle=isNum(x.avg1m)?(x.avg1m>=0?'#4ade80':'#f87171'):'#8c98b0';
    ctx.font='700 34px ui-monospace,SFMono-Regular,Menlo,monospace';
    ctx.fillText(m1,cx+16,cardY+144);

    // 1D avg return
    const d1=isNum(x.avg1d)?((x.avg1d>=0?'+':'')+x.avg1d.toFixed(2)+'%'):'N/A';
    ctx.fillStyle='#94a3b8';ctx.font='500 14px ui-monospace,monospace';
    ctx.fillText('1D: '+d1,cx+16,cardY+172);

    // Active Buy / Watch count
    roundRect(ctx,cx+16,cardY+196,cardW-32,42,10);
    ctx.fillStyle='#171f30';ctx.fill();
    ctx.fillStyle='#cbd5e1';ctx.font='600 14px ui-monospace,monospace';
    ctx.fillText(x.buys+' Buy  ·  '+x.watches+' Watch',cx+28,cardY+222);

    // Top pick
    ctx.fillStyle='#8c98b0';ctx.font='600 12px -apple-system,sans-serif';
    ctx.fillText('TOP SCORED PICK',cx+16,cardY+276);
    if(x.top){
      ctx.fillStyle='#ffffff';ctx.font='700 28px ui-monospace,monospace';
      ctx.fillText(x.top.ticker,cx+16,cardY+312);
      ctx.fillStyle='#94a3b8';ctx.font='500 13px -apple-system,sans-serif';
      ctx.fillText((x.top.name||'').slice(0,22),cx+16,cardY+334);

      // Call pill + score
      const cc=callHex(x.top._call);
      roundRect(ctx,cx+16,cardY+354,cardW-32,36,9);
      ctx.fillStyle=cc+'26';ctx.fill();
      ctx.strokeStyle=cc;ctx.lineWidth=1.2;ctx.stroke();
      ctx.fillStyle=cc;ctx.font='700 15px ui-monospace,monospace';
      ctx.fillText(x.top._call+' · '+x.top._score.toFixed(1),cx+28,cardY+377);
    }
  });

  // Footer watermark
  ctx.strokeStyle='#24304a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(48,608);ctx.lineTo(Wc-48,608);ctx.stroke();
  ctx.fillStyle='#8c98b0';ctx.font='500 15px -apple-system,sans-serif';
  ctx.fillText('14 Superinvestors 13F  ·  64-Ticker Catalyst Swarm  ·  Research Only',48,642);
  ctx.fillStyle='#6ea8ff';ctx.font='700 16px ui-monospace,monospace';ctx.textAlign='right';
  ctx.fillText('thejonpais.github.io/ai-cake-monitor',Wc-48,642);
  ctx.textAlign='left';
  return cv;
}

function renderTickerCanvas(s){
  const Wc=1200,Hc=675;
  const cv=document.createElement('canvas');cv.width=Wc;cv.height=Hc;
  const ctx=cv.getContext('2d');

  const g=ctx.createLinearGradient(0,0,Wc,Hc);
  g.addColorStop(0,'#0b0f17');g.addColorStop(1,'#11192b');
  ctx.fillStyle=g;ctx.fillRect(0,0,Wc,Hc);

  // Left hero block
  ctx.fillStyle='#ffffff';ctx.font='800 54px ui-monospace,SFMono-Regular,Menlo,monospace';
  ctx.fillText(s.ticker,48,86);
  ctx.fillStyle='#94a3b8';ctx.font='500 22px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif';
  ctx.fillText((s.name||'')+'  ·  '+s.layer,48,122);

  // Close & returns
  const p=s.price||{};
  ctx.fillStyle='#e6ebf5';ctx.font='700 36px ui-monospace,monospace';
  ctx.fillText('$'+f(p.close),48,184);
  const c1d=isNum(p.chg_1d_pct)?((p.chg_1d_pct>=0?'+':'')+p.chg_1d_pct.toFixed(2)+'% 1D'):'N/A';
  const c1m=isNum(p.chg_1m_pct)?((p.chg_1m_pct>=0?'+':'')+p.chg_1m_pct.toFixed(1)+'% 1M'):'N/A';
  ctx.fillStyle=isNum(p.chg_1d_pct)?(p.chg_1d_pct>=0?'#4ade80':'#f87171'):'#8c98b0';
  ctx.font='600 18px ui-monospace,monospace';
  ctx.fillText(c1d+'   ·   '+c1m,48,216);

  // Composite Score & Call Card
  roundRect(ctx,48,248,430,170,16);
  ctx.fillStyle='#121826';ctx.fill();ctx.strokeStyle='#24304a';ctx.lineWidth=1.5;ctx.stroke();
  ctx.fillStyle='#8c98b0';ctx.font='600 13px -apple-system,sans-serif';
  ctx.fillText('MODEL v3 COMPOSITE SCORE',72,282);
  ctx.fillStyle=scoreHex(s._score);ctx.font='800 58px ui-monospace,monospace';
  ctx.fillText(s._score.toFixed(1),72,354);

  const cc=callHex(s._call);
  roundRect(ctx,260,300,190,56,12);
  ctx.fillStyle=cc+'26';ctx.fill();ctx.strokeStyle=cc;ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle=cc;ctx.font='800 24px ui-monospace,monospace';ctx.textAlign='center';
  ctx.fillText(s._call.toUpperCase(),355,337);
  ctx.textAlign='left';

  ctx.fillStyle='#94a3b8';ctx.font='500 13px -apple-system,sans-serif';
  ctx.fillText(s._gate?('Gate: '+gateTag(s)):'No regime gate applied',72,396);

  // Right panel: 7-Pillar Bars
  roundRect(ctx,516,44,636,374,16);
  ctx.fillStyle='#121826';ctx.fill();ctx.strokeStyle='#24304a';ctx.lineWidth=1.5;ctx.stroke();
  ctx.fillStyle='#e6ebf5';ctx.font='700 16px -apple-system,sans-serif';
  ctx.fillText('7-PILLAR SCORE BREAKDOWN',544,82);

  PILLARS.forEach(([k,label],idx)=>{
    const v=pilVal(s,k);
    const y=116+idx*42;
    ctx.fillStyle='#cbd5e1';ctx.font='500 15px -apple-system,sans-serif';
    ctx.fillText(label,544,y);
    roundRect(ctx,740,y-13,320,16,8);
    ctx.fillStyle='#0b0f17';ctx.fill();
    roundRect(ctx,740,y-13,Math.max(8,320*(v/100)),16,8);
    ctx.fillStyle=scoreHex(v);ctx.fill();
    ctx.fillStyle='#e6ebf5';ctx.font='700 15px ui-monospace,monospace';ctx.textAlign='right';
    ctx.fillText(v.toFixed(0),1124,y);
    ctx.textAlign='left';
  });

  // Catalyst Swarm Headline box
  roundRect(ctx,48,444,1104,136,16);
  ctx.fillStyle='#121826';ctx.fill();
  ctx.strokeStyle=isRed(s)?'#ef4444':'#24304a';ctx.lineWidth=isRed(s)?2:1.5;ctx.stroke();
  const cat=s.catalyst;
  ctx.fillStyle=isRed(s)?'#fca5a5':'#6ea8ff';ctx.font='700 14px ui-monospace,monospace';
  ctx.fillText('CATALYST SWARM'+(cat?('  ·  SENTIMENT '+sgn(cat.sentiment_score)+(cat.red_flag?'  ·  RED FLAG':'')):''),72,478);
  ctx.fillStyle='#dbe3f0';ctx.font='500 18px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif';
  const sumLines=wrapLines(ctx,cat&&cat.catalyst_summary?cat.catalyst_summary:'No catalyst headline available for this session.',1056,3);
  sumLines.forEach((ln,i)=>ctx.fillText(ln,72,510+i*26));

  // Footer watermark
  ctx.strokeStyle='#24304a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(48,608);ctx.lineTo(Wc-48,608);ctx.stroke();
  ctx.fillStyle='#8c98b0';ctx.font='500 15px -apple-system,sans-serif';
  ctx.fillText('AI Cake Monitor · Market Close '+D.market_close_asof+' · Research Only',48,642);
  ctx.fillStyle='#6ea8ff';ctx.font='700 16px ui-monospace,monospace';ctx.textAlign='right';
  ctx.fillText('thejonpais.github.io/ai-cake-monitor',Wc-48,642);
  ctx.textAlign='left';
  return cv;
}

function shareFiveLayerCard(){
  if(!D)return;
  const cv=renderFiveLayerCanvas();
  downloadCanvas(cv,'ai-cake-5-layer-'+(D.market_close_asof||'latest')+'.png');
}
function copyFiveLayerPost(){
  if(!D)return;
  const rot=computeLayerRotation();
  const lines=rot.map(x=>`• ${x.layer}: ${isNum(x.avg1m)?(x.avg1m>=0?'+':'')+x.avg1m.toFixed(1)+'%':'N/A'} 1M | Top: ${x.top?x.top.ticker+' ('+x.top._score.toFixed(1)+' '+x.top._call+')':'N/A'}`);
  const txt=`AI Cake Monitor · 5-Layer Rotation (${D.market_close_asof})\n\n${lines.join('\n')}\n\n${D.stocks.length} tickers · 7-pillar v3 model · 14 superinvestors 13F\nhttps://thejonpais.github.io/ai-cake-monitor/`;
  copyText(txt,'Copied 5-Layer X post!');
}
function shareTickerCard(ticker){
  const s=D&&D.stocks.find(x=>x.ticker===ticker);if(!s)return;
  const cv=renderTickerCanvas(s);
  downloadCanvas(cv,'ai-cake-'+s.ticker+'-'+(D.market_close_asof||'latest')+'.png');
}
function copyTickerPost(ticker){
  const s=D&&D.stocks.find(x=>x.ticker===ticker);if(!s)return;
  const p=s.price||{};
  const cat=s.catalyst&&s.catalyst.catalyst_summary?('\nCatalyst ('+sgn(s.catalyst.sentiment_score)+(s.catalyst.red_flag?' ⚑ Red Flag':'')+'): '+s.catalyst.catalyst_summary.slice(0,140)):'';
  const txt=`$${s.ticker} (${s.name}) — AI Cake Monitor (${D.market_close_asof})\nLayer: ${s.layer} | Close: $${f(p.close)} (${isNum(p.chg_1m_pct)?(p.chg_1m_pct>=0?'+':'')+p.chg_1m_pct.toFixed(1)+'% 1M':'N/A'})\nv3 Score: ${s._score.toFixed(1)}/100 → ${s._call}${s._gate?' ('+gateTag(s)+')':''}${cat}\n\nLive ${D.stocks.length}-ticker model: https://thejonpais.github.io/ai-cake-monitor/`;
  copyText(txt,'Copied '+s.ticker+' X post!');
}

window.__acmTest={
  render5LayerPng:()=>renderFiveLayerCanvas().toDataURL('image/png'),
  renderTickerPng:(tk)=>{const s=D&&D.stocks.find(x=>x.ticker===tk);return s?renderTickerCanvas(s).toDataURL('image/png'):null},
};
})();
