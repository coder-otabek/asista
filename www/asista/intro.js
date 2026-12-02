/* ASISTA kirish animatsiyasi: suyuq yorugʻlik halqasi — uchta tomchi markazga quyiladi, toʻlganda toʻlqin halqaga qaytadi
   va "Tayyor" chiqadi. Sayt sessiyada birinchi ochilganda bir marta (~2.5 s), bosilsa darhol yopiladi.
   Harakat "mercury" (uberdesigner, free) namunasidan olingan: bitta WebGL shader, ASISTA koʻk rangida. */
(function(){
  var K="asista_intro_seen";
  try{if(sessionStorage.getItem(K))return;sessionStorage.setItem(K,"1")}catch(_){return}
  if(matchMedia("(prefers-reduced-motion: reduce)").matches||/\/admin/.test(location.pathname))return;
  var cv=document.createElement("canvas"),gl=cv.getContext("webgl",{antialias:false,premultipliedAlpha:false});
  if(!gl)return;

  /* ---- math ---- */
  var cl=function(x,a,b){a=a==null?0:a;b=b==null?1:b;return Math.min(b,Math.max(a,x))};
  var ss=function(a,b,x){var t=cl((x-a)/(b-a));return t*t*(3-2*t)};
  var eo=function(t){return 1-Math.pow(1-t,5)};
  var eio=function(t){return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2};
  var lin=function(a,b,x){return cl((x-a)/(b-a))};
  var mix=function(a,b,k){return a+(b-a)*k};

  /* ---- timeline (9.6 s halqa; bu yerda tezlashtirib, "Tayyor" lahzasigacha oʻynaladi) ---- */
  var R0=.2,W0=.0036,C0=.0085,RD=.0115,KK=.00025,FIN=6.7,BRK=1.02,LIFE=1.7;
  var DROPS=[{t:.6,a:-Math.PI/2},{t:2.6,a:Math.PI*.8},{t:4.6,a:Math.PI*.2}];
  var coreAt=function(n){return Math.sqrt(C0*C0+n*RD*RD*.9)};
  function state(t){
    var s={ringR:R0,ringW:W0,wobA:0,wobAng:0,coreR:C0,bright:1,drop:[0,0,0],neck:-1,mk:.03,drain:0,s1:[0,0,0,0],s2:[0,0,0,0],sr:[0,0,0,0],wave:[0,0],halo:[0,0],pct:0,ready:0};
    var done=0;
    for(var i=0;i<DROPS.length;i++){
      var D=DROPS[i],u=t-D.t;
      if(u>=LIFE){done=i+1;continue}
      if(u<0)break;
      var dx=Math.cos(D.a),dy=Math.sin(D.a),A=R0-W0*.5,g=eio(lin(0,.75,u)),rh=RD*g,start=A-rh*(.15+.9*g);
      var m1=.62*eio(lin(.5,BRK,u)),m2=eio(lin(BRK,1.38,u)),m=m1+(1-m1)*m2,hp=mix(start,0,m),hp0=hp;
      var near=1-cl(hp0/(coreAt(i)+rh+.012)),absorb=Math.max(ss(1.3,1.7,u),ss(0,1,near)*.85);
      var hr=rh*(1-.12*Math.sin(Math.PI*lin(.4,1.3,u)))*Math.sqrt(1-absorb);
      s.drop=[dx*hp,dy*hp,hr>1e-5?hr:0];
      var stretch=lin(.5,BRK,u),tb=W0*.72*ss(.42,.62,u)*(1-.45*stretch),neck=1-ss(.72,BRK,u);
      if(u<BRK){s.s1=[dx*A,dy*A,dx*hp,dy*hp];s.sr=[tb*1.1,Math.max(tb*.9,rh*.42*(1-.5*stretch)),0,0];s.neck=.35+.6*(1-neck)}
      else if(u<1.6){
        var hpB=mix(start,0,.62),midB=mix(A,hpB,.42),k1=eo(lin(BRK,1.32,u)),k2=eo(lin(BRK,1.22,u));
        var m1p=mix(midB,A,k1),m2p=mix(midB,hp,k2),r1=tb*1.5*(1-k1),r2=tb*1.15*(1-k2);
        s.s1=[dx*A,dy*A,dx*m1p,dy*m1p];s.s2=[dx*m2p,dy*m2p,dx*hp,dy*hp];s.sr=[r1,r1*.15,r2*.15,r2];
      }
      s.coreR=Math.sqrt(Math.pow(coreAt(i),2)+absorb*(Math.pow(coreAt(i+1),2)-Math.pow(coreAt(i),2)));
      s.mk=.006+.026*ss(0,.05,Math.abs(hp));
      var pull=-.004*ss(.1,.6,u)*(1-ss(BRK-.05,BRK+.08,u)),rel=u>BRK?.007*Math.sin((u-BRK)*13)*Math.exp(-(u-BRK)*6):0;
      s.wobA=pull+rel;s.wobAng=D.a;s.drain=.62*ss(0,.7,u)*(1-ss(1,1.7,u));s.ringW=W0-KK*i-KK*ss(.5,BRK,u);s.pct=(i+absorb)/3;
      done=-1;break;
    }
    if(done>=0){s.coreR=coreAt(done);s.ringW=W0-KK*done;s.pct=done/3}
    var f=t-FIN;
    if(f>=0){
      var cN=coreAt(3),inh=ss(0,.5,f),e=eo(lin(.5,1.35,f)),merged=ss(1.15,1.45,f);
      var spring=f>1.15?.016*Math.sin((f-1.15)*9)*Math.exp(-(f-1.15)*4.2):0;
      s.ringR=R0+spring;s.ringW=W0-KK*3*(1-merged)+.0012*Math.sin(Math.PI*lin(.95,1.7,f));
      if(f<.5)s.coreR=cN*(1+.14*inh);
      else{s.coreR=0;var wr=e*s.ringR,ww=mix(cN*1.1,W0*.8,eo(lin(.5,.72,f)))*(1-ss(.82,.985,e));s.wave=[wr,ww>.0002?ww:0]}
      s.bright=1+.06*inh*(1-e)+.32*Math.exp(-Math.pow((f-1.3)/.28,2));
      var hh=lin(1.2,2.4,f);s.halo=[R0+eo(hh)*.34,(1-hh)*ss(1.15,1.3,f)];
      s.coreR=Math.max(s.coreR,f>1.7?C0*eo(lin(1.7,2.9,f)):0);
      s.pct=1;s.ready=ss(1.2,1.55,f);
    }
    return s;
  }

  /* ---- shader (ASISTA koʻki: tint .30,.52,1.) ---- */
  var VS="attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  var FS="precision highp float;uniform vec2 uRes;uniform float uRingR,uRingW,uWobA,uWobAng,uCoreR,uBright,uT;uniform vec3 uDrop;uniform vec4 uS1,uS2;uniform vec4 uSR;uniform vec2 uWave,uHalo;uniform float uNeck,uMk,uDrain;const float RAD=0.20;"+
  "float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}"+
  "float seg(vec2 p,vec2 a,vec2 b,float ra,float rb){if(max(ra,rb)<=0.)return 1.;vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/(dot(ba,ba)+1e-7),0.,1.);return length(pa-ba*h)-mix(ra,rb,h);}"+
  "float thread(vec2 p,vec2 a,vec2 b,float ra,float rb,float nk){if(max(ra,rb)<=0.)return 1.;vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/(dot(ba,ba)+1e-7),0.,1.);float r=mix(ra,rb,smoothstep(0.,1.,h));r*=1.-nk*exp(-pow((h-.4)/.22,2.));return length(pa-ba*h)-r;}"+
  "float ringD(vec2 p){float th=atan(p.y,p.x);float c=max(cos(th-uWobAng),0.);float R=uRingR+uWobA*pow(c,8.);float dth=abs(mod(th-uWobAng+3.14159265,6.2831853)-3.14159265);float w=uRingW*(1.-uDrain*exp(-pow(dth/.6,2.)));return abs(length(p)-R)-w;}"+
  "float map(vec2 p){float d=ringD(p);float hd=uDrop.z>0.?length(p-uDrop.xy)-uDrop.z:1.;float s1,s2;if(uNeck>=0.){s1=1.;s2=thread(p,uS1.xy,uS1.zw,uSR.x,uSR.y,uNeck);}else{s1=seg(p,uS1.xy,uS1.zw,uSR.x,uSR.y);s2=seg(p,uS2.xy,uS2.zw,uSR.z,uSR.w);}"+
  "float drop=smin(hd,s2,.008);d=smin(d,s1,.012);d=smin(d,uNeck>=0.?min(hd,s2):drop,.016);float core=uCoreR>0.?length(p)-uCoreR:1.;float wv=uWave.y>0.?abs(length(p)-uWave.x)-uWave.y:1.;float inner=smin(core,drop,uMk);inner=smin(inner,wv,.02);d=smin(d,inner,.02);return d;}"+
  "vec3 light(vec2 p,float blur){float d=map(p);float px=(1.2+blur)/uRes.y;float a=smoothstep(px,-px,d);float dd=max(d,0.);vec3 tint=vec3(.30,.52,1.);vec3 glow=tint*(exp(-dd*220.)*.42+exp(-dd*55.)*.20+exp(-dd*14.)*.06);float edge=smoothstep(0.,-.006,d);vec3 body=mix(vec3(.82,.88,1.),vec3(1.,1.,1.),edge);return glow*(1.-a)*mix(1.,uBright,.6)+body*a;}"+
  "vec3 glass(vec2 p){float r=length(p);float R=uRingR;float inside=smoothstep(R+.002,R-.004,r);vec3 c=vec3(.030,.034,.050)+vec3(.022,.030,.055)*smoothstep(R,0.,r);float sh=smoothstep(R-.002,R-.03,r);c*=mix(.35,1.,sh);float top=exp(-pow((p.y-R*.55)/(R*.35),2.))*exp(-pow(p.x/(R*.7),2.));c+=vec3(.5,.62,.9)*.018*top;return c*inside;}"+
  "void main(){vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;p.y-=.04;float floorY=-RAD-.075;vec3 col=vec3(.012,.016,.03);col+=vec3(.03,.06,.12)*exp(-dot(p,p)*9.)*uBright;"+
  "float m=smoothstep(uRingR+.003,uRingR-.003,length(p))*step(floorY,p.y);col=mix(col,glass(p)+col*.3,m);col+=light(p,0.);float dep=floorY-p.y;"+
  "if(dep>-.01){float ph=uT*6.2831853/9.6*3.;float rip=sin(dep*260.-ph)*.5+sin(dep*140.+p.x*40.-ph*.66)*.5;vec2 q=vec2(p.x+rip*.0022*smoothstep(0.,.04,dep),2.*floorY-p.y);float bl=.004+dep*.05;"+
  "vec3 r=light(q,10.)*.4+light(q+vec2(bl,0.),10.)*.15+light(q-vec2(bl,0.),10.)*.15+light(q+vec2(0.,bl),10.)*.15+light(q-vec2(0.,bl),10.)*.15;float f=exp(-max(dep,0.)*6.5)*smoothstep(-.01,.02,dep);col+=r*.3*f;}"+
  "vec3 tint=vec3(.30,.52,1.);col+=tint*.05*uBright*exp(-p.x*p.x/(.05))*exp(-pow(p.y-floorY,2.)/.0016)*smoothstep(.02,-.05,p.y-floorY);"+
  "float hr=abs(length(p)-uHalo.x);col+=tint*uHalo.y*(exp(-hr*120.)*.18+exp(-hr*28.)*.06)*smoothstep(floorY-.12,floorY+.06,p.y);"+
  "vec2 uv=gl_FragCoord.xy/uRes;col*=mix(.5,1.,smoothstep(1.05,.25,length(uv-.5)*1.4));float n=fract(sin(dot(gl_FragCoord.xy+uT*61.,vec2(12.9898,78.233)))*43758.5453);col+=(n-.5)/255.*1.6;gl_FragColor=vec4(col,1.);}";
  function sh(t,src){var s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);return gl.getShaderParameter(s,gl.COMPILE_STATUS)?s:null}
  var vs=sh(gl.VERTEX_SHADER,VS),fs=sh(gl.FRAGMENT_SHADER,FS);if(!vs||!fs)return;
  var pr=gl.createProgram();gl.attachShader(pr,vs);gl.attachShader(pr,fs);gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))return;gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  var al=gl.getAttribLocation(pr,"a");gl.enableVertexAttribArray(al);gl.vertexAttribPointer(al,2,gl.FLOAT,false,0,0);
  var U={};["uRes","uRingR","uRingW","uWobA","uWobAng","uCoreR","uBright","uT","uDrop","uS1","uS2","uSR","uWave","uHalo","uNeck","uMk","uDrain"].forEach(function(n){U[n]=gl.getUniformLocation(pr,n)});

  /* ---- sahna ---- */
  var ov=document.createElement("div");ov.className="intro";ov.setAttribute("aria-hidden","true");
  ov.innerHTML='<div class="intro-l"><span class="intro-s">ASISTA <b>0%</b></span><span class="intro-r">ASISTA · AI oʻquv doskasi</span></div>';
  ov.insertBefore(cv,ov.firstChild);
  (document.body||document.documentElement).appendChild(ov);
  var ls=ov.querySelector(".intro-s"),lp=ls.querySelector("b"),lr=ov.querySelector(".intro-r");
  function fit(){var d=Math.min(1.5,window.devicePixelRatio||1);cv.width=Math.round(innerWidth*d);cv.height=Math.round(innerHeight*d)}
  fit();addEventListener("resize",fit);
  function draw(t){var s=state(t);gl.viewport(0,0,cv.width,cv.height);gl.uniform2f(U.uRes,cv.width,cv.height);
    gl.uniform1f(U.uRingR,s.ringR);gl.uniform1f(U.uRingW,s.ringW);gl.uniform1f(U.uWobA,s.wobA);gl.uniform1f(U.uWobAng,s.wobAng);gl.uniform1f(U.uCoreR,s.coreR);gl.uniform1f(U.uBright,s.bright);gl.uniform1f(U.uT,t%9.6);
    gl.uniform3f(U.uDrop,s.drop[0],s.drop[1],s.drop[2]);gl.uniform4fv(U.uS1,s.s1);gl.uniform4fv(U.uS2,s.s2);gl.uniform4fv(U.uSR,s.sr);gl.uniform1f(U.uNeck,s.neck);gl.uniform1f(U.uMk,s.mk);gl.uniform1f(U.uDrain,s.drain);
    gl.uniform2f(U.uWave,s.wave[0],s.wave[1]);gl.uniform2f(U.uHalo,s.halo[0],s.halo[1]);gl.drawArrays(gl.TRIANGLES,0,3);
    lp.textContent=Math.round(s.pct*100)+"%";var r=s.ready;
    ls.style.opacity=(.5*(1-r)).toFixed(3);ls.style.transform="translateY("+(-8*r).toFixed(2)+"px)";ls.style.filter="blur("+(4*r).toFixed(2)+"px)";
    lr.style.opacity=(.85*r).toFixed(3);lr.style.transform="translateY("+(8*(1-r)).toFixed(2)+"px)";lr.style.filter="blur("+(4*(1-r)).toFixed(2)+"px)"}
  var SPEED=3.4,END=8.55,t0=0,raf=0,gone=false;
  function close(){if(gone)return;gone=true;cancelAnimationFrame(raf);ov.classList.add("out");removeEventListener("resize",fit);setTimeout(function(){ov.remove()},450)}
  function tick(now){if(gone)return;if(!t0)t0=now;var t=(now-t0)/1000*SPEED;if(t>=END){draw(END);setTimeout(close,500);return}draw(t);raf=requestAnimationFrame(tick)}
  ov.addEventListener("click",close);addEventListener("keydown",function k(){removeEventListener("keydown",k);close()});
  draw(0);raf=requestAnimationFrame(tick);setTimeout(close,6000);
})();
