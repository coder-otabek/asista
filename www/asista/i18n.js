/* ASISTA tillari: oʻzbekcha (asl matn), русский, english.
   Til localStorage("asista_lang") da; sahifa ochilganda lugʻat (i18n-ru.js / i18n-en.js) sinxron, keyin almashtirilsa fonda yuklanadi
   va sahifadagi interfeys yozuvlari (matn, placeholder, title, aria-label) almashtiriladi — keyin qoʻshilgan elementlar ham.
   Foydalanuvchi yozgan matnlar (chat, doska, ismlar, nutq) tarjima qilinmaydi. */
/* kun/tun rejimi: tanlov saqlanadi va sahifa chizilishidan oldin qoʻllanadi (miltillamasin) */
(function(){var r=document.documentElement,t=null;try{t=localStorage.getItem("asista_theme")}catch(_){}
  if(t==="dark"||t==="light")r.dataset.theme=t;
  /* Android ilova: holat paneli rangi mavzuga mos */
  var mq=matchMedia("(prefers-color-scheme:dark)"),sync=function(){try{if(window.AsistaApp)AsistaApp.setTheme(r.dataset.theme?r.dataset.theme==="dark":mq.matches)}catch(_){}};
  sync();try{mq.addEventListener("change",sync)}catch(_){}
  window.ASISTA_THEME=function(){var dark=r.dataset.theme?r.dataset.theme==="dark":mq.matches,n=dark?"light":"dark";
    r.dataset.theme=n;try{localStorage.setItem("asista_theme",n)}catch(_){}sync()};
  window.ASISTA_THEME_BTN='<button type="button" class="ib theme-tg" data-theme-toggle aria-label="Kun / tun" title="Kun / tun"><svg class="th-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M20 14A8 8 0 0110 4a8 8 0 1010 10z"/></svg><svg class="th-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg></button>';
  document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest("[data-theme-toggle]"))window.ASISTA_THEME()})})();
/* titrash: Android ilova — native; brauzer — navigator.vibrate; iPhone (iOS 18+) — Safari "switch" elementi bosilganda tizim titraydi
   (Apple Vibration API ni qoʻllamaydi; bu usul faqat foydalanuvchi bosgan paytda ishlaydi) */
(function(){var sw=null;
  window.ASISTA_HAPTIC=function(ms){ms=ms||12;
    try{if(window.AsistaApp&&AsistaApp.vibrate){AsistaApp.vibrate(ms);return}}catch(_){}
    try{if(navigator.vibrate&&navigator.vibrate(ms))return}catch(_){}
    try{if(!/iPhone|iPad|iPod/.test(navigator.userAgent)&&!(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1))return;
      if(!sw){sw=document.createElement("label");sw.setAttribute("aria-hidden","true");sw.style.cssText="position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
        sw.innerHTML='<input type="checkbox" switch tabindex="-1">';(document.body||document.documentElement).appendChild(sw)}
      sw.click()}catch(_){}}})();
(function(){
  var LANGS={uz:"Oʻzbekcha",ru:"Русский",en:"English"},L=null,ATTRS=["placeholder","title","aria-label","alt"],FR=null,D=null;
  try{L=localStorage.getItem("asista_lang")}catch(_){}
  if(!LANGS[L])L="uz";
  document.documentElement.lang=L;
  var I=window.I18N={lang:L,langs:LANGS,dict:null,dicts:{},
    /* tilni almashtirish — sahifa qayta yuklanmaydi: lugʻat fonda yuklanadi, yozuvlar joyida almashadi; oʻzbekchaga qaytsa asl matn tiklanadi */
    set:function(l,noSave){if(!LANGS[l]||l===I.lang)return;
      if(!noSave){try{localStorage.setItem("asista_lang",l)}catch(_){}
        try{of0("/asista/api/me/lang",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lang:l})}).catch(function(){})}catch(_){}}
      I.lang=l;document.documentElement.lang=l;
      var sw=document.querySelectorAll(".lang-sw [data-lang]");for(var i=0;i<sw.length;i++)sw[i].classList.toggle("on",sw[i].dataset.lang===l);
      if(l==="uz")return apply(null);
      if(I.dicts[l])return apply(I.dicts[l]);
      var sc=document.createElement("script");sc.src="/asista/i18n-"+l+".js?v=11";document.head.appendChild(sc)},
    t:function(s){return D?tr(String(s)):String(s)},
    switcher:function(){return'<div class="lang-sw" role="group" aria-label="Til">'+Object.keys(LANGS).map(function(k){
      return'<button type="button" data-lang="'+k+'" class="'+(k===I.lang?"on":"")+'" data-noi18n>'+k.toUpperCase()+"</button>"}).join("")+"</div>"}};
  document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-lang]");if(b){e.preventDefault();I.set(b.dataset.lang)}});
  var of0=window.fetch?window.fetch.bind(window):null;

  /* server ham tilni bilsin (AI javoblari, xatolar) */
  if(window.fetch){var of=window.fetch;window.fetch=function(u,o){try{if(typeof u==="string"&&u.indexOf("/asista/api")===0){o=o||{};var h=new Headers(o.headers||{});h.set("X-Lang",I.lang);o.headers=h}}catch(_){}var pr=of.call(this,u,o);
    /* akkauntda saqlangan til: shu qurilmada til hali tanlanmagan boʻlsa — oʻshani qoʻllaymiz */
    if(typeof u==="string"&&/\/asista\/api\/auth\/(me|login|register)$/.test(u))pr.then(function(r){if(!r.ok)return;r.clone().json().then(function(m){
      var pl=m&&m.profile&&m.profile.lang,own=null;try{own=localStorage.getItem("asista_lang")}catch(_){}
      /* qurilmada tanlangan til akkauntdagidan farq qilsa — akkauntga yozamiz (kirishdan oldin tanlangan boʻlishi mumkin) */
      if(own&&LANGS[own]&&own!==(pl||"uz"))of.call(window,"/asista/api/me/lang",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lang:own})}).catch(function(){});
      /* qurilmada tanlanmagan — akkauntdagini qoʻllaymiz; saqlab boʻlmasa qayta yuklamaymiz (cheksiz aylanish boʻlmasin) */
      else if(!own&&LANGS[pl]&&pl!==I.lang){try{localStorage.setItem("asista_lang",pl)}catch(_){}I.set(pl,true)}}).catch(function(){})},function(){});
    return pr}}

  if(L!=="uz")document.write('<script src="/asista/i18n-'+L+'.js?v=11"><\/script>');

  /* foydalanuvchi/AI kontenti — tarjima qilinmaydi (doska kartochkalari, mavzu, ismlar, chat, nutq) */
  var SKIP="script,style,textarea,input,code,pre,[data-noi18n],.pnm,.psay,.bt,.ch-pre,.ch-lines,.ch-note,.ch-tx b,.ch-top b,.acc-card h2,#cards,#lcards,#lsd,#notes,#lnotes,.wbt,#lwbt,#lt,.tr,#tr,#whoName";
  /* kartochka ichidagi tugmalar ("Tushunmadim", "Qayta chizish") — interfeys, tarjima qilinadi */
  var ALLOW="#cards button,#lcards button,#lsd button,#tr .empty";
  
  function tr(s){var k=s.trim();if(!k)return s;var v=D[k];
    if(v!=null)return s.replace(k,v);
    if(!FR||!/[A-Za-zʻʼ]{3}/.test(k))return s;
    /* boʻlaklab tarjima: faqat tarjima qilinmagan oʻzbekcha soʻz qolmasa (aks holda «Войти va asosiy…» kabi aralash matn chiqardi) —
       qolgan qism: raqam, belgi, email/havola yoki bosh harfli ism boʻlishi mumkin; kichik harfli soʻz qolsa — asl matn qoladi */
    var left=k,out=FR.rx?s.replace(FR.rx,function(m,p,w){return p+D[w]}):s.replace(FR,function(m){return D[m]});
    left=FR.rx?left.replace(FR.rx,"$1 "):left.replace(FR," ");
    left=left.replace(/\S+@\S+|https?:\/\/\S+/g," ");
    return /(^|[^A-Za-zʻʼ'’\u0400-\u04FF])[a-zʻʼ'’][a-zʻʼ'’-]{2,}/.test(left)?s:out}
  function esc(x){return x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}
  function skip(el){return!el||(el.closest&&el.closest(SKIP)&&!el.closest(ALLOW))}
  /* asl (oʻzbekcha) matn tugunda saqlanadi: __o; koʻrsatilgani: __t. Ilova matnni oʻzgartirsa — yangi asl matn */
  function textNode(n,force){if(skip(n.parentElement))return;
    if(n.__o==null||(n.__t!=null&&n.nodeValue!==n.__t))n.__o=n.nodeValue;else if(!force)return;
    var t=D?tr(n.__o):n.__o;n.__t=t;if(n.nodeValue!==t)n.nodeValue=t}
  var SKIPA=SKIP.replace("textarea,input,","");
  function attrs(el,force){if(!el||!el.getAttribute||(el.closest&&el.closest(SKIPA)))return;for(var i=0;i<ATTRS.length;i++){var a=ATTRS[i],v=el.getAttribute(a);if(!v)continue;
      var ko="__o_"+a,kt="__a_"+a;if(el[ko]==null||(el[kt]!=null&&v!==el[kt]))el[ko]=v;else if(!force)continue;
      var t=D?tr(el[ko]):el[ko];el[kt]=t;if(v!==t)el.setAttribute(a,t)}}
  function walk(root,force){if(root.nodeType===3)return textNode(root,force);if(root.nodeType!==1)return;if(skip(root)){attrs(root,force);return}
    attrs(root,force);var w=document.createTreeWalker(root,5,null),n;
    while((n=w.nextNode())){if(n.nodeType===3)textNode(n,force);else attrs(n,force)}}
  var T0=null,TT=null;
  function title(){var t=document.title;if(T0==null||t!==TT)T0=t;var x=D?tr(T0):T0;TT=x;if(x!==t)document.title=x}
  var observing=false;
  function observe(){if(observing)return;observing=true;
    new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];
      if(m.type==="childList")for(var j=0;j<m.addedNodes.length;j++)walk(m.addedNodes[j]);
      else if(m.type==="characterData")textNode(m.target);else if(m.type==="attributes")attrs(m.target)}
      title()}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS})}
  function build(dict){if(!dict)return null;
    /* jumla boʻlaklari (mas. "Yangi xabar: " + ism) uchun: uzunlari oldin; faqat butun soʻz chegarasida */
    var ks=Object.keys(dict).filter(function(k){return k.length>=3}).sort(function(a,b){return b.length-a.length});
    if(!ks.length)return null;var alt=ks.map(esc).join("|"),B="A-Za-zʻʼ\u0400-\u04FF";
    try{return new RegExp("(?<!["+B+"])(?:"+alt+")(?!["+B+"])","g")}
    catch(_){/* Safari < 16.4 da lookbehind yoʻq */return{rx:new RegExp("(^|[^"+B+"])("+alt+")(?!["+B+"])","g")}}}
  function apply(dict){D=dict;I.dict=dict;FR=dict?(dict.__fr||(dict.__fr=build(dict))):null;
    var go=function(){walk(document.body,true);title();observe()};
    if(document.body)go();else document.addEventListener("DOMContentLoaded",go)}
  /* lugʻat fayli shuni chaqiradi */
  I.start=function(dict){I.dicts[I.lang]=dict;apply(dict)};
})();
