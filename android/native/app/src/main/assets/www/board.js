/* ASISTA doska: oʻqituvchi va talaba sahifalari uchun umumiy chizish funksiyalari. */
/* AI baʼzan LaTeX yozadi: doskada oddiy belgilarga aylantiramiz */
const SUP={"0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","n":"ⁿ","-":"⁻"};
const tex=t=>String(t??"").replace(/\\(?:d?frac)\{([^{}]*)\}\{([^{}]*)\}/g,"($1)/($2)").replace(/\\sqrt\{([^{}]*)\}/g,"√($1)").replace(/\\sqrt/g,"√")
  .replace(/\\(cdot|times)/g,"×").replace(/\\div/g,"÷").replace(/\\(approx)/g,"≈").replace(/\\(leq?)/g,"≤").replace(/\\(geq?)/g,"≥").replace(/\\pi/g,"π").replace(/\\Delta/g,"Δ").replace(/\\(left|right|,|;|!)/g,"")
  .replace(/\^\{?([0-9n-]{1,3})\}?/g,(m,d)=>[...d].map(c=>SUP[c]||c).join("")).replace(/_\{?([0-9])\}?/g,(m,d)=>"₀₁₂₃₄₅₆₇₈₉"[d]).replace(/\$+/g,"").replace(/\\text\{([^{}]*)\}/g,"$1");
const esc=t=>tex(t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtN=n=>Math.abs(n)>=1e6?+(n/1e6).toFixed(1)+"M":Math.abs(n)>=1e4?+(n/1e3).toFixed(1)+"k":+(+n).toFixed(2);
function chartSVG(c){const col=["var(--wb-blue)","var(--wb-red)","var(--wb-green)"];
  const ser=(c.series||[]).map(s=>({name:s.name,p:(s.points||[]).map(q=>[+q[0],+q[1]]).filter(q=>isFinite(q[0])&&isFinite(q[1])).sort((a,b)=>a[0]-b[0])})).filter(s=>s.p.length>1).slice(0,3);
  if(!ser.length)return"";const all=ser.flatMap(s=>s.p);
  let x0=Math.min(...all.map(p=>p[0])),x1=Math.max(...all.map(p=>p[0])),y0=Math.min(0,...all.map(p=>p[1])),y1=Math.max(...all.map(p=>p[1]));if(x1===x0)x1=x0+1;if(y1===y0)y1=y0+1;
  const W=440,H=240,L=54,R=24,T=20,B=38,sx=x=>L+(x-x0)/(x1-x0)*(W-L-R),sy=y=>H-B-(y-y0)/(y1-y0)*(H-T-B);
  let s='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto" role="img" aria-label="'+esc(c.title)+'"><path d="M'+L+' '+T+'V'+(H-B)+'H'+(W-R)+'" fill="none" stroke="var(--wb-ink)" stroke-width="2.2" filter="url(#rough2)"/>'+
    '<text x="'+L+'" y="'+(T-6)+'" text-anchor="middle">'+esc(c.y||"")+'</text><text x="'+(W-R)+'" y="'+(H-4)+'" text-anchor="end">'+esc(c.x||"")+'</text>'+
    '<text x="'+(L-6)+'" y="'+(H-B)+'" text-anchor="end">'+fmtN(y0)+'</text><text x="'+(L-6)+'" y="'+(T+10)+'" text-anchor="end">'+fmtN(y1)+'</text>'+
    '<text x="'+L+'" y="'+(H-B+17)+'" text-anchor="middle">'+fmtN(x0)+'</text><text x="'+(W-R-30)+'" y="'+(H-B+17)+'" text-anchor="middle">'+fmtN(x1)+'</text>';
  ser.forEach((se,i)=>{const d=se.p.map((q,j)=>(j?"L":"M")+sx(q[0]).toFixed(1)+" "+sy(q[1]).toFixed(1)).join("");const lp=se.p[se.p.length-1];
    s+='<path class="ln draw" pathLength="1" d="'+d+'" stroke="'+col[i]+'" filter="url(#rough2)"/>'+se.p.map(q=>'<circle cx="'+sx(q[0]).toFixed(1)+'" cy="'+sy(q[1]).toFixed(1)+'" r="3.5" fill="'+col[i]+'" class="dot"/>').join("")+
      '<text x="'+Math.min(sx(lp[0]),W-R)+'" y="'+Math.max(T+8,sy(lp[1])-10)+'" text-anchor="end" style="fill:'+col[i]+';font-weight:700">'+esc(se.name||"")+'</text>'});
  return s+'</svg>'}
function body(c){const it=a=>(Array.isArray(a)?a:[]).slice(0,8);
  switch(c.type){
    case"formula":return c.expr?'<div class="fml">'+esc(c.expr)+'</div>':"";
    case"table":return'<div class="tbw" style="overflow-x:auto"><table class="tbl"><thead><tr>'+it(c.columns).map(h=>"<th>"+esc(h)+"</th>").join("")+"</tr></thead><tbody>"+it(c.rows).map(r=>"<tr>"+it(r).map(v=>"<td>"+esc(v)+"</td>").join("")+"</tr>").join("")+"</tbody></table></div>";
    case"list":return'<div class="chips" style="justify-content:flex-start;margin-top:8px">'+it(c.items).map(x=>'<span class="chip">'+esc(x)+"</span>").join("")+"</div>";
    case"steps":return'<ol class="stp">'+it(c.items).map(x=>"<li>"+esc(String(x).replace(/^\s*\d+\s*[.)\-:]\s*/,""))+"</li>").join("")+"</ol>";
    case"compare":{const side=o=>'<div><h4>'+esc(o&&o.name)+'</h4><ul>'+it(o&&o.points).map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul></div>";return'<div class="cmp">'+side(c.left)+side(c.right)+"</div>"}
    case"chart":return chartSVG(c);
    default:return""}}
/* statik talab-taklif grafigi (talaba sahifasi va arxiv uchun) */
function sdSVG(sd){const d=+sd.d||0,s=+sd.s||0,X=q=>50+q*3.4,Y=p=>220-p*2,q=(80+d+s)/1.4,p=90+d-.8*q;
  return'<svg viewBox="0 0 450 250" style="width:100%;height:auto" role="img" aria-label="Talab va taklif grafigi"><defs><clipPath id="sdc"><rect x="50" y="20" width="340" height="200"/></clipPath></defs><path d="M50 20V220H390" fill="none" stroke="var(--wb-ink)" stroke-width="2.4" filter="url(#rough2)"/><text x="50" y="12" text-anchor="middle">Narx</text><text x="390" y="240" text-anchor="end">Miqdor</text>'+
  '<g clip-path="url(#sdc)" filter="url(#rough2)"><line class="ln draw" pathLength="1" x1="'+X(0)+'" y1="'+Y(90+d)+'" x2="'+X(100)+'" y2="'+Y(10+d)+'" stroke="var(--wb-blue)"/><line class="ln draw" pathLength="1" x1="'+X(0)+'" y1="'+Y(10-s)+'" x2="'+X(100)+'" y2="'+Y(70-s)+'" stroke="var(--wb-red)"/></g>'+
  '<text x="394" y="'+Math.max(14,Math.min(214,Y(10+d)+4))+'" style="fill:var(--wb-blue);font-weight:700">Talab</text><text x="394" y="'+Math.max(14,Math.min(214,Y(70-s)+4))+'" style="fill:var(--wb-red);font-weight:700">Taklif</text>'+
  (sd.eq?'<line x1="'+X(q)+'" x2="'+X(q)+'" y1="'+Y(p)+'" y2="220" stroke="var(--wb-ink)" stroke-dasharray="5 5"/><line x1="50" x2="'+X(q)+'" y1="'+Y(p)+'" y2="'+Y(p)+'" stroke="var(--wb-ink)" stroke-dasharray="5 5"/><circle cx="'+X(q)+'" cy="'+Y(p)+'" r="7" fill="var(--wb-red)"/><text x="'+(X(q)+10)+'" y="'+(Y(p)-10)+'" style="fill:var(--wb-green);font-weight:700">Muvozanat</text>':"")+"</svg>"}
const srcHTML=c=>c.source?'<div class="src">Manba: '+esc(c.source)+"</div>":"";
function cardHTML(c){return'<div class="vc" data-k="'+esc(c.type)+'"><header><span>'+esc(c.label||"")+"</span></header><b>"+esc(c.title)+"</b>"+(c.text?"<p>"+esc(c.text)+"</p>":"")+body(c)+srcHTML(c)+"</div>"}
/* butun doska holatini HTML ga aylantiradi */
function boardHTML(b){b=b||{};const cards=(b.cards||[]).filter(c=>c.type!=="supply_demand");
  return(b.topic?'<div class="wbt">'+esc(b.topic)+"</div>":"")+(b.sd?'<div class="vc" id="sdv"><header><span>Talab va taklif grafigi</span></header>'+sdSVG(b.sd)+"</div>":"")+cards.map(cardHTML).join("")+
    ((b.notes||[]).length?'<div class="vc nb"><header><span>Muhim fikrlar</span></header><div class="notes">'+b.notes.map(n=>'<div class="note">'+esc(n)+"</div>").join("")+"</div></div>":"")}
