"use strict";
const $ = id => document.getElementById(id);
const all = selector => Array.from(document.querySelectorAll(selector));
const pad = n => String(n).padStart(2, "0");
const sum = a => a.reduce((v,x) => v + x, 0);
const odds = a => sum(a.map(x => x%2));
const ratio = n => n + ":" + (6-n);
const cacheKey = "ssq-history.snapshot.v1";
const onlineURL = "https://raw.githubusercontent.com/TEAShallowInk/ssq-history/main/draws.json";
const backupURL = "https://api.github.com/repos/TEAShallowInk/ssq-history/contents/draws.json?ref=main";
let data = [], current = "history", page = 1, n = 50, requestID = 0;
let source = "";
const size = 12;

function ticket(text) {
  const parts = text.trim().split(/[\s,，+、]+/);
  const red = parts.slice(0,6).map(Number).sort((a,b) => a-b), blue = Number(parts[6]);
  if (parts.length !== 7 || parts.some(p => !/^\d{1,2}$/.test(p)) ||
      new Set(red).size !== 6 || red[0]<1 || red[5]>33 || blue<1 || blue>16)
    throw Error("请填入 6 个不同的红球（1–33）和 1 个蓝球（1–16），号码间用空格或逗号隔开。");
  return {red,blue};
}

function normalize(rows, snapshot=false) {
  if (!Array.isArray(rows) || !rows.length || (snapshot && rows.length!==200))
    throw Error("数据为空或期数不完整。");
  const seen = new Set();
  return rows.map(([code, raw, ...nums], i) => {
    const day = raw.replaceAll("/", "-");
    if (!/^\d{7}$/.test(code) || seen.has(code)) throw Error("第 "+(i+1)+" 条记录的期号重复或非 7 位数字。");
    seen.add(code);
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day)
      throw Error("第 "+(i+1)+" 条记录的日期无效，请使用 YYYY-MM-DD。");
    const {red,blue} = ticket(nums.join(" "));
    return {code,day,red,blue,total:sum(red),odd:odds(red),big:red.filter(x=>x>=17).length};
  }).sort((a,b)=>b.day.localeCompare(a.day)||b.code.localeCompare(a.code));
}

function parseCSV(text) {
  // One draw per line. Quoting allows commas inside the red number column.
  const lines = text.replace(/^\uFEFF/,"").trim().split(/\r\n?|\n/).filter(x=>x.trim());
  if (lines.length<2 || lines.length>10001) throw Error("需要表头和 1 至 10,000 行记录。");
  const split = line => {
    let cell="", quoted=false;
    const fields=[];
    for(let i=0;i<line.length;i++) {
      const c=line[i];
      if (c==='"') {
        if (quoted && line[i+1]==='"') {cell+='"'; i++;}
        else quoted=!quoted;
      } else if (c==="," && !quoted) {fields.push(cell.trim()); cell="";}
      else cell+=c;
    }
    fields.push(cell.trim());
    if (quoted || fields.length!==4) throw Error("请使用四列 CSV。红球之间可用空格分隔。");
    return fields;
  };
  const header=split(lines.shift()), keys=["期号","日期","红球","蓝球"].map(k=>header.indexOf(k));
  if (keys.includes(-1)) throw Error("表头应包含期号、日期、红球、蓝球。请下载模板。");
  return normalize(lines.map((line,i)=>{
    const parts=split(line);
    const [code,day,reds,blue]=keys.map(k=>parts[k]);
    if (reds.split(/[\s,，、]+/).length!==6 || !/^\d{1,2}$/.test(blue))
      throw Error("第 "+(i+1)+" 条记录应含 6 个红球和 1 个蓝球。");
    return [code,day,reds,blue];
  }));
}

function download(rows, filename) {
  const text="\uFEFF期号,日期,红球,蓝球\r\n"+rows.map(r=>[r.code,r.day,r.red.map(pad).join(" "),pad(r.blue)].join(",")).join("\r\n");
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
  link.download=filename+".csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}

function demo() {
  let seed=37;
  const next=max=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%max)+1;
  return normalize(Array.from({length:200},(_,i)=>{
    const red=new Set();
    while(red.size<6) red.add(next(33));
    return [String(9000001+i),new Date(Date.UTC(2024,0,3+2*i)).toISOString().slice(0,10),...red,next(16)];
  }));
}

async function fetchJSON(url) {
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),5000);
  try {
    const headers=url===backupURL?{Accept:"application/vnd.github.raw+json"}:{};
    const response=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"omit",headers});
    if (!response.ok) throw Error("读取失败");
    const raw=await response.json();
    return {raw,rows:normalize(raw,true)};
  } finally {clearTimeout(timer);}
}

function showData(rows, label, message="", csv=false) {
  const same=!csv && data.length>0 && JSON.stringify(data)===JSON.stringify(rows);
  data=rows;
  source=label;
  $("back").hidden=!csv;
  $("refresh").disabled=csv;
  $("export").disabled=false;
  all("nav button").forEach(btn=>btn.disabled=false);
  if (!message && !csv && Date.now()-Date.parse(rows[0].day+"T22:00:00+08:00")>4*86400000)
    message="最近记录距今已超过 4 天，数据可能延迟。请对照官方公告或导入新数据。";
  $("notice").textContent=message;
  const first=rows[0];
  $("source").textContent=label+" · "+rows.length+" 期 · "+rows.at(-1).day+" 至 "+first.day;
  $("source").className=message||csv?"local":"";
  $("latestLabel").textContent=label==="模拟数据"?"示例期号":csv?"文件最新":"最新一期";
  $("issue").textContent="第 "+first.code+" 期";
  $("date").textContent=first.day;
  $("balls").innerHTML=balls(first);
  $("metrics").innerHTML=["和值","奇偶比","大小比"].map((k,i)=>'<span>'+k+'<b>'+[first.total,ratio(first.odd),ratio(first.big)][i]+'</b></span>').join("");
  spark(rows.slice(0,16).reverse());
  $("scope").textContent=label+" · 核对全部 "+rows.length+" 期，仅列常规一至六等奖，不含福运奖或派奖。请以官方公告为准。";
  if (same) {
    if ($("wins").querySelector(".ticketRow")) check();
    return;
  }
  $("wins").replaceChildren();
  $("tickets").replaceChildren();
  $("n").max=Math.min(rows.length,200);
  n=Math.min(50,rows.length);
  $("n").value=n;
  all("[data-n]").forEach(btn=>btn.disabled=Number(btn.dataset.n)>rows.length);
  resetFilters();
  syncWindow();
}

async function refresh(force=false) {
  const id=++requestID;
  $("refresh").disabled=true;
  $("back").hidden=true;
  let cache=null;
  try {
    const value=JSON.parse(localStorage.getItem(cacheKey));
    if (value) cache={rows:normalize(value.raw,true),time:value.time};
  } catch {}
  if (cache && !force && Date.now()-cache.time<900000 && Date.now()>=cache.time) {
    showData(cache.rows,"开奖数据 · 15 分钟缓存");
    return;
  }
  const latest=fetchJSON(onlineURL).catch(()=>fetchJSON(backupURL)).catch(()=>null);
  const local=await fetchJSON("./draws.json").catch(()=>null);
  if (id!==requestID) return;
  const saved=cache && (!local || cache.rows[0].code>=local.rows[0].code)?cache:local;
  if (saved && !data.length) {
    showData(saved.rows,"已保存的开奖数据");
    $("refresh").disabled=true;
  }
  const result=await latest;
  if (id!==requestID) return;
  if (result && (!saved || result.rows[0].code>=saved.rows[0].code)) {
    try {localStorage.setItem(cacheKey,JSON.stringify({raw:result.raw,time:Date.now()}));} catch {}
    showData(result.rows,"开奖数据 · 定时同步");
  } else if (saved) showData(saved.rows,saved===cache?"浏览器缓存":"站点快照","暂时无法取得更新的记录，当前显示已保存的真实开奖数据。可导入 CSV。");
  else showData(demo(),"模拟数据","未能读取开奖数据。当前为模拟数据，核对结果仅作演示。请刷新或导入 CSV。");
}

function balls(row) {
  return row.red.map(x=>'<span class="ball">'+pad(x)+'</span>').join("")+
    '<span class="plus">+</span><span class="ball blue">'+pad(row.blue)+'</span>';
}
function spark(rows) {
  const values=rows.map(x=>x.total), lo=Math.min(...values), hi=Math.max(...values);
  const points=values.map((y,i)=>[rows.length===1?170:6+i*328/(rows.length-1),92-70*(y-lo)/(hi-lo||1)]);
  $("sparkLabel").textContent="近 "+rows.length+" 期";
  $("spark").innerHTML='<svg viewBox="0 0 340 112" role="img" aria-label="近期和值趋势">'+
    '<defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#65bcff" stop-opacity=".38"/><stop offset="1" stop-color="#65bcff" stop-opacity="0"/></linearGradient></defs>'+
    [24,60,96].map(y=>'<path d="M0 '+y+'h340" stroke="#ffffff28" stroke-dasharray="3,5"/>').join("")+
    '<polygon points="6,110 '+points.join(" ")+' 334,110" fill="url(#area)"/>'+
    '<polyline points="'+points.join(" ")+'" stroke="#87cbff" stroke-width="2.5" fill="none"/>'+
    points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(i===points.length-1?4.6:3)+'" fill="#c7e9ff"><title>'+rows[i].code+' 期 · '+values[i]+'</title></circle>'+
      ((values[i]===hi||i===points.length-1)?'<text x="'+Math.min(328,Math.max(x,12))+'" y="'+(y-9)+'" fill="white" font-size="12" text-anchor="middle">'+values[i]+'</text>':"")).join("")+'</svg>';
}

function historyRows() {
  const code=$("code").value.trim(), day=$("day").value.trim().replaceAll("/","-");
  const rows=data.filter(r=>r.code.includes(code)&&r.day.startsWith(day));
  const pages=Math.max(1,Math.ceil(rows.length/size));
  page=Math.min(pages,Math.max(page,1));
  $("found").textContent=rows.length+" 期";
  $("records").innerHTML=rows.slice((page-1)*size,page*size).map(r=>
    "<tr><td>"+r.code+"</td><td>"+r.day+"</td><td>"+balls(r)+"</td><td>"+r.total+"</td><td>"+ratio(r.odd)+"</td><td>"+ratio(r.big)+"</td></tr>"
  ).join("")||'<tr><td colspan="6">未找到匹配记录，请检查期号或日期。</td></tr>';
  $("prev").disabled=page===1;
  $("next").disabled=page===pages;
  $("page").textContent=page+" / "+pages;
}
function resetFilters() {
  $("code").value=$("day").value="";
  page=1;
  historyRows();
}

function statistics(rows, blue=false) {
  return Array.from({length:blue?16:33},(_,i)=>{
    const number=i+1;
    let count=0, gap=rows.length;
    rows.forEach((r,j)=>{
      if (blue?r.blue===number:r.red.includes(number)) {
        count++;
        gap=Math.min(j,gap);
      }
    });
    return {number,count,gap};
  });
}
function fallbackChart(el,x,y,color,line) {
  const w=Math.max(el.clientWidth,420,x.length>20&&!line?740:0);
  const dx=(w-36)/x.length, max=Math.max(1,...y);
  const pts=y.map((v,i)=>[22+(i+.5)*dx,224-192*v/max]);
  el.innerHTML='<svg viewBox="0 0 '+w+' 260" style="min-width:'+w+'px">'+
    (line?'<polyline points="'+pts.join(" ")+'" fill="none" stroke="'+color+'" stroke-width="2"/>':"")+
    pts.map(([a,b],i)=>{
      const mark=line?'<circle cx="'+a+'" cy="'+b+'" r="3"':'<rect x="'+(a-dx*.32)+'" y="'+b+'" width="'+dx*.64+'" height="'+(224-b)+'" rx="3"';
      const title='<title>'+x[i]+' · '+y[i]+'</title>';
      return '<g fill="#55677b" text-anchor="middle" font-size="12">'+mark+' fill="'+color+'">'+title+(line?'</circle>':'</rect>')+
        (!line||i%Math.ceil(x.length/6)===0?'<text x="'+a+'" y="'+(b-8)+'">'+y[i]+'</text><text x="'+a+'" y="246">'+x[i]+'</text>':"")+'</g>';
    }).join("")+'</svg>';
}
function chart(id,x,y,color,line=false) {
  const el=$(id);
  const fallback=()=>fallbackChart(el,x,y,color,line);
  if (!window.Plotly) {fallback();return;}
  if (!el.data) el.replaceChildren();
  const trace={x,y,type:line?"scatter":"bar",marker:{color},
    hovertemplate:"%{x} · %{y}<extra></extra>"};
  if (line) Object.assign(trace,{mode:x.length<=60?"lines+markers":"lines",line:{width:2.4,color}});
  else Object.assign(trace,{text:y.map(String),textposition:"outside",cliponaxis:false});
  try {
    Plotly.react(el,[trace],{height:253,autosize:true,margin:{l:36,r:20,b:43,t:29},
      font:{family:"Arial, sans-serif",size:12,color:"#526579"},
      xaxis:{type:"category",fixedrange:!line,tickmode:"linear",dtick:Math.max(1,Math.ceil(x.length/(line?Math.max(3,el.clientWidth/95):el.clientWidth/26))),tickangle:0},
      yaxis:{gridcolor:"#edf1f6",fixedrange:true,zeroline:false,rangemode:line?"normal":"tozero"},
      bargap:.32,barcornerradius:4,hovermode:"closest"},
      {responsive:true,displayModeBar:false,displaylogo:false}).catch(fallback);
  } catch {fallback();}
}
function renderStats() {
  const rows=data.slice(0,n), red=statistics(rows), blue=statistics(rows,true);
  const counts=Array(7).fill(0);
  rows.forEach(r=>counts[r.odd]++);
  chart("reds",red.map(x=>pad(x.number)),red.map(x=>x.count),"#e74d5d");
  chart("blues",blue.map(x=>pad(x.number)),blue.map(x=>x.count),"#347ce5");
  chart("ratios",counts.map((_,i)=>ratio(i)),counts,"#258887");
  rows.reverse();
  chart("sums",rows.map(x=>x.code),rows.map(x=>x.total),"#2467cc",true);
  $("miss").innerHTML=[red,blue].map((group,i)=>
    "<table><thead><tr><th>"+(i?"蓝球":"红球")+"</th><th>出现次数</th><th>遗漏期数</th></tr></thead><tbody>"+
    group.map(x=>'<tr><td><span class="ball '+(i?"blue":"")+'">'+pad(x.number)+'</span></td><td>'+x.count+'</td><td>'+(x.count?"":"≥")+x.gap+'</td></tr>').join("")+"</tbody></table>").join("");
}
function syncWindow() {
  n=Number($("n").value);
  $("nLabel").textContent="近 "+n+" 期";
  resetStrategy();
  if (current==="stats"&&data.length) renderStats();
}
function view(name) {
  current=name;
  all("[data-view]").forEach(btn=>{
    const active=btn.dataset.view===name;
    btn.setAttribute("aria-pressed",String(active));
    $(btn.dataset.view).hidden=!active;
  });
  $("window").hidden=!["stats","pick"].includes(name);
  if (name==="stats"&&data.length) renderStats();
}

function strategyStats(rows) {
  return {red:statistics(rows),blue:statistics(rows,true)};
}
function direction() {
  return document.querySelector('input[name="direction"]:checked').value;
}
function methodLabel(key) {
  const suffix=key==="frequency" ? (direction()==="cold"?" · 守冷":" · 追热") : "";
  return Lottery.methods[key]+suffix;
}
function exclusions(id,max) {
  const text=$(id).value.trim();
  if (!text) return [];
  const parts=text.split(/[\s,，、]+/);
  if (parts.some(x=>!/^\d{1,2}$/.test(x)||Number(x)<1||Number(x)>max))
    throw Error((max===33?"红球":"蓝球")+"排除号码应为 01–"+max+"，用空格或逗号分隔。");
  return parts.map(Number);
}
function selectedPool() {
  if (!$("filterOn").checked) return Lottery.buildPool();
  const checked=id=>all("#"+id+" :checked").map(c=>Number(c.value));
  return Lottery.buildPool({
    lo:Number($("lo").value),hi:Number($("hi").value),odds:checked("odds"),big:checked("bigs"),
    banRed:exclusions("banRed",33),banBlue:exclusions("banBlue",16)
  });
}
function checkTicket(t) {
  $("ticket").value=t.red.map(pad).join(" ")+" + "+pad(t.blue);
  check();
  $("check").scrollIntoView({block:"start"});
}
function ticketCard(t,i,comparison) {
  const metrics=[["和值",sum(t.red)],["奇偶比",ratio(odds(t.red))],["大小比",ratio(t.red.filter(x=>x>=17).length)]];
  const heading=comparison?methodLabel(t.method):"第 "+(i+1)+" 注";
  return '<article class="choice"><div class="between"><b>'+heading+'</b>'+
    '<button type="button" class="link" data-test="'+i+'">核对这注</button></div>'+
    '<div class="choiceBalls">'+balls(t)+'</div><div class="choiceData">'+
    metrics.map(([name,value])=>'<span>'+name+' <b>'+value+'</b></span>').join("")+
    '</div><div class="score">匹配指数 <b>'+t.score+'</b></div></article>';
}
function choose(compare) {
  const box=$("tickets");
  if (!$("pickForm").reportValidity()) return;
  let pool;
  try {pool=selectedPool();}
  catch(e) {box.textContent=e.message;return;}
  const stats=strategyStats(data.slice(0,n)), count=Number($("num").value);
  const key=$("mode").value;
  const keys=compare?Object.keys(Lottery.methods):[key];
  const list=keys.flatMap(k=>Lottery.generate(pool,stats,k,direction(),compare?1:count));
  const title=compare?"四种算法对比":methodLabel(key)+" · "+list.length+" 注";
  const filtered=$("filterOn").checked?" · 已开启形态过滤":"";
  box.innerHTML='<h3>'+title+'<small>近 '+n+' 期'+filtered+'</small></h3>'+
    (!compare && list.length<count?'<p>符合条件的不重复组合只有 '+list.length+' 注，已全部列出。</p>':"")+
    '<div class="choiceGrid">'+list.map((t,i)=>ticketCard(t,i,compare)).join("")+'</div>'+
    '<p class="footnote">匹配指数以同色号码的平均权重为 100，取这 7 个号码相对权重的几何平均。随机机选恒为 100。指数仅反映各自算法的偏好，不能用来比较中奖概率。</p>';
  all("[data-test]").forEach(btn=>btn.onclick=()=>checkTicket(list[btn.dataset.test]));
}
function resetStrategy() {
  $("tickets").replaceChildren();
  $("testResult").replaceChildren();
  const enabled=$("filterOn").checked;
  $("constraints").hidden=$("constraints").disabled=!enabled;
  const count=Math.min(data.length-1,50);
  $("runTest").disabled=count<1;
  $("testInfo").textContent=count<1?"至少需要两期数据才能回测。":
    methodLabel($("mode").value)+(enabled?"（含过滤）":"")+" vs 纯随机机选（无过滤）。回测最近 "+
    count+" 期，每组每期各 1 注。只使用目标期之前最近 "+n+" 期，不足时使用全部较早记录。";
}
function runTest() {
  for(const input of [$("lo"),$("hi")]) if (!input.reportValidity()) return;
  const box=$("testResult"), key=$("mode").value;
  let pool;
  try {pool=selectedPool();}
  catch(e) {box.textContent=e.message;return;}
  const {selected,control,rounds}=Lottery.backtest(data,n,key,direction(),pool,strategyStats);
  const same=key==="random"&&!$("filterOn").checked;
  const groups=[selected,control];
  const cell=(value,k)=>'<td><span class="barTrack"><span class="barFill group'+k+'" style="width:'+
    100*value/rounds+'%"></span></span><b>'+value+' 期</b></td>';
  const row=(name,values)=>'<tr><th scope="row">'+name+'</th>'+values.map(cell).join("")+'</tr>';
  const average=g=>(sum(g.red.map((v,i)=>i*v))/rounds).toFixed(2);
  box.innerHTML='<h3>命中分布<small>第 '+data[rounds-1].code+' 至 '+data[0].code+' 期</small></h3>'+
    '<table class="hits"><thead><tr><th>命中情况</th><th>当前策略</th><th>随机基准</th></tr></thead><tbody>'+
    selected.red.map((_,i)=>row("红球 "+i+" 个",groups.map(g=>g.red[i]))).join("")+
    row("命中蓝球",groups.map(g=>g.blue))+
    '<tr><th scope="row">平均命中红球</th>'+groups.map(g=>'<td>'+average(g)+' 个 / 期</td>').join("")+
    '</tr></tbody></table><p class="footnote">'+
    (same?"当前策略就是无过滤的随机基准，两组结果相同。":"")+
    '两组使用相同的固定随机种子，便于复现。蓝球单独统计，可与红球命中重叠。少量历史模拟不能证明未来表现。</p>';
}

function prize(count,blue) {
  return (blue?["六等奖","六等奖","六等奖","五等奖","四等奖","三等奖","一等奖"]:
    ["","","","","五等奖","四等奖","二等奖"])[count];
}
function check(event) {
  event?.preventDefault();
  let t;
  try {t=ticket($("ticket").value);}
  catch(e) {$("wins").textContent=e.message;return;}
  const matches=[];
  for(const r of data) {
    const red=t.red.filter(x=>r.red.includes(x)).length, blue=t.blue===r.blue, name=prize(red,blue);
    if(name) matches.push('<tr><td>'+r.code+'</td><td>'+r.day+'</td><td>'+balls(r)+'</td><td>'+red+' + '+Number(blue)+'</td><td>'+name+'</td></tr>');
  }
  $("wins").innerHTML='<div class="ticketRow">'+balls(t)+'</div><p>'+source+' · '+data.length+' 期中匹配常规奖项 '+matches.length+' 期</p>'+
    (matches.length?'<div class="scroll"><table><thead><tr><th>期号</th><th>开奖日期</th><th>开奖号码</th><th>命中红 + 蓝</th><th>奖级</th></tr></thead><tbody>'+matches.join("")+'</tbody></table></div>':"");
}

all("[data-view]").forEach(btn=>btn.onclick=()=>view(btn.dataset.view));
all("[data-n]").forEach(btn=>btn.onclick=()=>{
  $("n").value=btn.dataset.n;
  syncWindow();
});
$("n").oninput=()=>{$("nLabel").textContent="近 "+$("n").value+" 期";};
$("n").onchange=syncWindow;
for (const id of ["odds","bigs"]) {
  $(id).innerHTML=Array.from({length:7},(_,i)=>
    '<label><input type="checkbox" value="'+i+'"><span>'+ratio(i)+'</span></label>').join("");
}
$("checkForm").onsubmit=check;
$("ticket").oninput=()=>$("wins").replaceChildren();
$("pickForm").onsubmit=event=>{event.preventDefault();choose(false);};
$("compare").onclick=()=>choose(true);
$("manual").onclick=()=>{$("ticket").focus();$("check").scrollIntoView({block:"start"});};
$("runTest").onclick=runTest;
$("pickForm").oninput=resetStrategy;
$("code").oninput=$("day").oninput=()=>{page=1;historyRows();};
$("reset").onclick=resetFilters;
$("prev").onclick=()=>{page--;historyRows();$("history").scrollIntoView();};
$("next").onclick=()=>{page++;historyRows();$("history").scrollIntoView();};
$("refresh").onclick=()=>refresh(true);
$("back").onclick=()=>refresh(true);
$("import").onclick=()=>{
  $("csv").value="";
  $("error").textContent="";
  $("modal").showModal();
};
$("close").onclick=()=>$("modal").close();
$("template").onclick=()=>download([{code:"9000001",day:"2024-01-03",red:[1,2,3,4,5,6],blue:7}],"template");
$("export").onclick=()=>download(data,"ssq-"+(source==="模拟数据"?"demo-":"")+data[0].code);
$("csv").onchange=async()=>{
  const file=$("csv").files[0];
  if(!file)return;
  try {
    if(file.size>2000000) throw Error("文件超过 2 MB。");
    const bytes=await file.arrayBuffer();
    let text;
    try {text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
    catch {text=new TextDecoder("gb18030",{fatal:true}).decode(bytes);}
    const rows=parseCSV(text);
    if(!$("modal").open)return;
    ++requestID;
    showData(rows,"导入文件",rows.some(r=>r.code.startsWith("900"))?"文件包含示例期号，请勿用于实际兑奖。":"",true);
    $("modal").close();
  } catch(e) {
    $("error").textContent="导入失败，已保留原数据。"+e.message;
    $("csv").value="";
  }
};
window.addEventListener("load",()=>{
  if(current==="stats"&&data.length&&window.Plotly) renderStats();
});
$("export").disabled=true;
all("nav button").forEach(btn=>btn.disabled=true);
refresh();
