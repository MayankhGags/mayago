const $=id=>document.getElementById(id);
const names=[["e","Exposure"],["c","Contrast"],["t","Warmth"],["n","Tint"],["s","Saturation"],["v","Vignette"],["g","Grain"]];
names.push(["h","Highlights"],["d","Shadows"],["m","Midtones"],["z","Sharpen"],["w","Whites"],["b","Blacks"],["u","Vibrance"],["j","Clarity"]);
names.push(["A","Dehaze"],["T","Texture"],["N","Noise"],["C","Color noise"],["G","Glow"],["O","Straighten"]);
const colors=["Red","Orange","Yellow","Green","Aqua","Blue","Purple"];
colors.forEach((_,i)=>names.push(["H"+i,"Hue"],["S"+i,"Saturation"],["L"+i,"Lightness"]));
names.push(["DU","Duotone"],["GL","Glitch"],["LK","Light leak"],["TS","Tilt blur"],["PX","Pixelate"],["FR","Frame"]);
names.push(["DX","Opacity"],["DS","Size"],["LB","Lens blur"],["LF","Focus"],["PV","Vertical"],["PH","Horizontal"],["DR","Drama"],["RX","Retrolux"],["MB","Motion blur"],["MA","Motion angle"],["FL","G7X Flash"]);
let cropping=false,exportEdge=2560,exportQuality=.95,exportFmt="image/jpeg",fileInfo="",baseName="mayago-edit";
const zero=()=>Object.assign({r:0,f:0,a:0,M:[],FS:0,DM:0,DP:[0,0],CR:[0,0,1,1],H:[],CV:{m:[[0,0],[1,1]],r:[[0,0],[1,1]],g:[[0,0],[1,1]],b:[[0,0],[1,1]],l:[[0,0],[1,1]]},CG:{s:[0,0,0],m:[0,0,0],h:[0,0,0],g:[0,0,0],bl:50,ba:0}},...names.map(([k])=>({[k]:k==="LF"?50:0})));
const sanitizeFilename=(raw,fallback="mayago-edit")=>{
  let s=(raw||"").trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g,"-").replace(/\.(jpe?g|png|webp|heic|heif)$/i,"").replace(/[. ]+$/g,"").slice(0,64).trim();
  if(!s||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s))s=fallback;
  return s;
};
const clone=o=>typeof structuredClone==="function"?structuredClone(o):JSON.parse(JSON.stringify(o));
const lsGet=(k,fb)=>{try{const v=localStorage.getItem(k);return v===null?fb:JSON.parse(v)}catch{return fb}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
const lookOf=s=>{const {r,f,a,O,PV,PH,M,FS,DM,DP,DX,DS,CR,H,...look}=s;return look};
const texParams=()=>{for(const w of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,w,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)};
let geo="",basePx=null,basePxGeo="";
const base=document.createElement("canvas");base.width=base.height=256;
const baseCtx=base.getContext("2d",{willReadFrequently:true});
const getBasePx=()=>{if(basePxGeo!==geo||!basePx){basePx=baseCtx.getImageData(0,0,256,256).data;basePxGeo=geo}return basePx};
function heal(c,[u,v,rr]){
  const W=c.width,H=c.height,x=c.getContext("2d",{willReadFrequently:true}),R=rr*Math.min(W,H),cx=u*W,cy=v*H,d=Math.ceil(R*2);
  if(d<2)return;
  const pad=Math.ceil(R*3.7)+2,x0=Math.max(0,Math.floor(cx-pad)),y0=Math.max(0,Math.floor(cy-pad)),x1=Math.min(W,Math.ceil(cx+pad)),y1=Math.min(H,Math.ceil(cy+pad));
  const bw=x1-x0,bh=y1-y0,buf=x.getImageData(x0,y0,bw,bh).data;
  const ang=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6)*R*1.2,Math.sin(i*Math.PI/6)*R*1.2]);
  const sample=(px,py)=>{const sx=Math.max(0,Math.min(bw-1,Math.round(px)-x0)),sy=Math.max(0,Math.min(bh-1,Math.round(py)-y0)),o=(sy*bw+sx)*4;return [buf[o],buf[o+1],buf[o+2]]};
  const want=ang.map(([dx,dy])=>sample(cx+dx,cy+dy));
  let best,score=Infinity;
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,px=cx+Math.cos(a)*R*2.4,py=cy+Math.sin(a)*R*2.4;
    if(px<R||py<R||px>W-R||py>H-R)continue;
    let sc=0;
    for(let j=0;j<12;j++){const p=sample(px+ang[j][0],py+ang[j][1]),w=want[j];sc+=Math.abs(p[0]-w[0])+Math.abs(p[1]-w[1])+Math.abs(p[2]-w[2])}
    if(sc<score){score=sc;best=[px,py]}
  }
  if(!best)return;
  const patch=document.createElement("canvas");patch.width=patch.height=d;const p=patch.getContext("2d");
  p.drawImage(c,best[0]-d/2,best[1]-d/2,d,d,0,0,d,d);p.globalCompositeOperation="destination-in";
  const g=p.createRadialGradient(d/2,d/2,0,d/2,d/2,d/2);g.addColorStop(.65,"#000");g.addColorStop(1,"#0000");p.fillStyle=g;p.fillRect(0,0,d,d);
  x.drawImage(patch,cx-d/2,cy-d/2);
}
const PREVIEW_EDGE=1280;
const geomCv=document.createElement("canvas");
const geomCtx=geomCv.getContext("2d",{willReadFrequently:true});
function dims(maxEdge){
  const W=state.r%2?image.height:image.width,H=state.r%2?image.width:image.height;
  const ratio=[W/H,1,4/5,16/9,4/3,3/4,3/2,2/3,9/16,5/4][state.a],w=Math.min(W,H*ratio),h=w/ratio,cr=cropping?[0,0,1,1]:state.CR,k=Math.min(1,maxEdge/Math.max(w*cr[2],h*cr[3]));
  return {w,h,cr,k,cw:Math.round(w*cr[2]*k),ch:Math.round(h*cr[3]*k)};
}
function geom(maxEdge=PREVIEW_EDGE){
  const key=`${maxEdge},${state.r},${state.f},${state.a},${state.O},${cropping},${state.CR},${state.H.join(";")}`;if(key===geo)return;geo=key;
  const {w,h,cr,k,cw,ch}=dims(maxEdge);
  canvas.width=cw;canvas.height=ch;
  if(geomCv.width!==cw||geomCv.height!==ch){geomCv.width=cw;geomCv.height=ch}else{geomCtx.clearRect(0,0,cw,ch)}
  const x=geomCtx;
  x.save();x.translate(cw/2+(.5-cr[0]-cr[2]/2)*w*k,ch/2+(.5-cr[1]-cr[3]/2)*h*k);const t=state.O*Math.PI/1200,fill=Math.cos(t)+Math.abs(Math.sin(t))*Math.max(w/h,h/w);
  x.scale(fill,fill);x.rotate(t);x.scale(state.f?-k:k,k);x.rotate(state.r*Math.PI/2);
  x.drawImage(image,-image.width/2,-image.height/2);x.restore();
  for(const spot of cropping?[]:state.H)heal(geomCv,spot);
  baseCtx.drawImage(geomCv,0,0,256,256);basePx=null;basePxGeo="";
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,geomCv);
}
let state=zero(),hist=[zero()],head=0,image=null,imgTex=null,imgUrl=null,sessionEpoch=0;
const cvBox=()=>{const s=canvas.parentElement.getBoundingClientRect(),q=canvas.getBoundingClientRect();return {l:q.left-s.left,t:q.top-s.top,w:q.width,h:q.height}};
const syncOverlays=()=>{if(typeof placeSplit==="function")placeSplit();if(typeof syncMaskHandles==="function")syncMaskHandles();if(typeof syncGalleryPreview==="function")syncGalleryPreview();if(typeof syncWmPreview==="function")syncWmPreview();if(cropping&&typeof placeBox==="function")placeBox()};
const perspUv=(u,v,s=state)=>{
  const pv0=(s.PV||0)/100*.38,ph0=(s.PH||0)/100*.38;
  if(!pv0&&!ph0)return [Math.max(0,Math.min(1,u)),Math.max(0,Math.min(1,v))];
  const cx=u-.5,cy=v-.5,psc=1/Math.max(.35,1-.5*(Math.abs(pv0)+Math.abs(ph0))),ww=Math.max(.25,1+pv0*cy+ph0*cx);
  return [Math.max(0,Math.min(1,cx/(psc*ww)+.5)),Math.max(0,Math.min(1,cy/(psc*ww)+.5))];
};
const invPerspUv=(bx,by,s=state)=>{
  const pv0=(s.PV||0)/100*.38,ph0=(s.PH||0)/100*.38;
  if(!pv0&&!ph0)return [bx,by];
  const psc=1/Math.max(.35,1-.5*(Math.abs(pv0)+Math.abs(ph0))),dx=(bx-.5)*psc,dy=(by-.5)*psc;
  const den=Math.max(.2,1-ph0*dx-pv0*dy);
  return [dx/den+.5,dy/den+.5];
};
let curExif=null;
function readExif(buf){
  try{
    const dv=new DataView(buf);
    if(dv.byteLength<12||dv.getUint16(0)!==0xFFD8)return null;
    let off=2;
    while(off+4<dv.byteLength){
      const marker=dv.getUint16(off);off+=2;
      if(marker===0xFFDA||marker===0xFFD9)break;
      const len=dv.getUint16(off);
      if(len<2||off+len>dv.byteLength)break;
      if(marker===0xFFE1&&off+10<dv.byteLength&&dv.getUint32(off+2)===0x45786966){
        const tiff=off+8,le=dv.getUint16(tiff)===0x4949;
        const u16=p=>dv.getUint16(p,le),u32=p=>dv.getUint32(p,le);
        const ascii=(valOff,cnt)=>{
          const p=cnt>4?tiff+valOff:valOff;let s="";
          for(let i=0;i<cnt-1&&p+i<dv.byteLength;i++){const c=dv.getUint8(p+i);if(!c)break;s+=String.fromCharCode(c)}
          return s.trim();
        };
        const rat=valOff=>{const p=tiff+valOff;if(p+8>dv.byteLength)return null;const n=u32(p),d=u32(p+4);return d?n/d:null};
        const parseIfd=rel=>{
          const dir=tiff+rel,out={};if(dir+2>dv.byteLength)return out;
          const cnt=Math.min(128,u16(dir));
          for(let i=0;i<cnt;i++){
            const e=dir+2+i*12;if(e+12>dv.byteLength)break;
            const tag=u16(e),type=u16(e+2),num=u32(e+4),voff=u32(e+8);
            if(tag===0x010F&&type===2)out.make=ascii(num>4?voff:e+8,num);
            else if(tag===0x0110&&type===2)out.model=ascii(num>4?voff:e+8,num);
            else if(tag===0x8769)out.exifIfd=voff;
            else if(tag===0x920A&&type===5)out.fl=rat(voff);
            else if(tag===0x829D&&type===5)out.fn=rat(voff);
            else if(tag===0x829A&&type===5)out.et=rat(voff);
            else if(tag===0x8827)out.iso=type===3?u16(e+8):voff;
          }
          return out;
        };
        const d0=parseIfd(u32(tiff+4)),d1=d0.exifIfd?parseIfd(d0.exifIfd):{};
        const mk=(d0.make||"").trim(),md=(d0.model||"").trim();
        const cam=md?(md.toLowerCase().startsWith(mk.toLowerCase())?md:(mk?mk+" "+md:md)):mk;
        const parts=[];
        if(d1.fl)parts.push(Math.round(d1.fl)+"mm");
        if(d1.fn)parts.push("f/"+(d1.fn<10?d1.fn.toFixed(1).replace(/\.0$/,""):Math.round(d1.fn)));
        if(d1.et)parts.push(d1.et>=1?(d1.et.toFixed(1).replace(/\.0$/,"")+"s"):"1/"+Math.round(1/d1.et)+"s");
        if(d1.iso)parts.push("ISO "+d1.iso);
        if(!cam&&!parts.length)return null;
        return {cam,specs:parts.join(" · ")};
      }
      off+=len;
    }
  }catch{}
  return null;
}
const canvas=$("cv"),stageEl=document.querySelector(".stage"),gl=canvas.getContext("webgl",{preserveDrawingBuffer:true});
const el=(tag,cls,parent,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;parent&&parent.append(e);return e};
const U={};
function setup(){
  const sh=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))console.error("MAYAGO shader:",gl.getShaderInfoLog(s));return s};
  const p=gl.createProgram();
  gl.attachShader(p,sh(gl.VERTEX_SHADER,"attribute vec2 a;varying vec2 uv;void main(){uv=vec2(a.x+1.,1.-a.y)/2.;gl_Position=vec4(a,0,1);}"));
  gl.attachShader(p,sh(gl.FRAGMENT_SHADER,`precision highp float;varying vec2 uv;uniform sampler2D img;uniform float e,c,t,n,s,v,g,h,d,m,z,w,b,u,j,A,T,N,C,G;
  float lum(vec3 a){return dot(a,vec3(.2126,.7152,.0722));}uniform vec2 cells,px;uniform vec3 mx[7];uniform float cen[7];uniform sampler2D dt;uniform float DM,DX,DS,FS;uniform vec2 dsc,dof;uniform sampler2D lt;uniform vec4 cg[4];uniform vec2 bb;uniform sampler2D mt;uniform vec4 ma[3];uniform vec4 mb[3];uniform vec3 ov;uniform float DU,GL,LK,TS,PX,FR,PV,PH,DR,RX,MB,MA,FL,splitX,clipOn;uniform sampler2D dpMap;uniform float hasDepth,LB,LF;
  vec2 baseUv;
  vec3 blur(float d){vec3 a=vec3(0.);for(int i=0;i<8;i++){float t=float(i)*.785398;a+=texture2D(img,baseUv+d*px*vec2(cos(t),sin(t))).rgb;}return a/8.;}
  vec3 hsv(vec3 a){float hi=max(a.r,max(a.g,a.b)),df=hi-min(a.r,min(a.g,a.b)),o=0.;if(df>0.){o=hi==a.r?(a.g-a.b)/df:hi==a.g?(a.b-a.r)/df+2.:(a.r-a.g)/df+4.;}return vec3(fract(o/6.),hi>0.?df/hi:0.,hi);}
  vec3 rgb(vec3 a){return a.z*mix(vec3(1.),clamp(abs(fract(a.x+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.),a.y);}
  void main(){
    vec2 cc=uv-.5;float pv0=PV*.38,ph0=PH*.38,psc=1./max(.35,1.-.5*(abs(pv0)+abs(ph0))),ww=max(.25,1.+pv0*cc.y+ph0*cc.x);
    baseUv=cc/(psc*ww)+.5;
    if(baseUv.x<0.||baseUv.x>1.||baseUv.y<0.||baseUv.y>1.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
    vec3 a0=texture2D(img,baseUv).rgb,src=a0;
    if(N>0.){
      vec3 sm=a0;float ws=1.;
      for(int ii=-1;ii<=1;ii++){for(int jj=-1;jj<=1;jj++){vec3 nb=texture2D(img,baseUv+1.5*px*vec2(float(ii),float(jj))).rgb;float wt=exp(-dot(nb-a0,nb-a0)*60.);sm+=nb*wt;ws+=wt;}}
      src=mix(a0,sm/ws,N);
    }
    if(C>0.||T!=0.){
      vec3 soft=blur(3.);
      src=mix(src,soft-lum(soft)+lum(src),C);
      src+=.8*T*(a0-soft);
    }
    if(z>0.){src+=z*(4.*src-texture2D(img,baseUv+vec2(px.x,0.)).rgb-texture2D(img,baseUv-vec2(px.x,0.)).rgb-texture2D(img,baseUv+vec2(0.,px.y)).rgb-texture2D(img,baseUv-vec2(0.,px.y)).rgb);}
    if(j!=0.){
      vec2 far=px*12.;
      src+=j*.6*(a0-.25*(texture2D(img,baseUv+vec2(far.x,0.)).rgb+texture2D(img,baseUv-vec2(far.x,0.)).rgb+texture2D(img,baseUv+vec2(0.,far.y)).rgb+texture2D(img,baseUv-vec2(0.,far.y)).rgb));
    }
    if(PX>0.){vec2 cell=px*(1.+PX*30.);src=texture2D(img,(floor(baseUv/cell)+.5)*cell).rgb;}
    float sz=1./max(px.x,px.y);
    if(TS>0.){src=mix(src,(blur(.006*sz)+blur(.014*sz))*.5,clamp(TS*1.5,0.,1.)*smoothstep(.08,.3,abs(baseUv.y-.5)));}
    if(MB>0.){
      float mang=MA*3.1415926;
      vec2 mdir=vec2(cos(mang),sin(mang))*MB*.045;
      vec3 mbSum=src;
      for(int i=1;i<=5;i++){
        float mfi=float(i)/5.;
        mbSum+=texture2D(img,clamp(baseUv+mdir*mfi,0.,1.)).rgb;
        mbSum+=texture2D(img,clamp(baseUv-mdir*mfi,0.,1.)).rgb;
      }
      src=mbSum/11.;
    }
    if(LB>0.&&hasDepth>.5){
      float dp0=texture2D(dpMap,baseUv).r;
      float coc=clamp(abs(dp0-LF)*2.2-.08,0.,1.)*LB;
      if(coc>.01){
        vec3 bk=src;float bw=1.;
        for(int i=1;i<=12;i++){
          float fi=float(i),ang=fi*2.39996,rad=sqrt(fi/12.)*coc*.018*sz;
          vec2 off=baseUv+rad*px*vec2(cos(ang),sin(ang));
          float dp1=texture2D(dpMap,off).r;
          float wt=.25+.75*step(dp0-.06,dp1);
          bk+=texture2D(img,off).rgb*wt;bw+=wt;
        }
        src=bk/bw;
      }
    }
    if(GL>.001){src.r=texture2D(img,baseUv+vec2(.025*GL,0.)).r;src.b=texture2D(img,baseUv-vec2(.025*GL,0.)).b;}
    if(DX>0.){vec2 w2=(baseUv-.5)*dsc+.5+dof;float on=step(0.,w2.x)*step(w2.x,1.)*step(0.,w2.y)*step(w2.y,1.);
      vec3 a2=clamp(src,0.,1.),b2=texture2D(dt,w2).rgb,sc=1.-(1.-a2)*(1.-b2);
      vec3 o2=DM<.5?sc:DM<1.5?max(a2,b2):DM<2.5?a2*b2:DM<3.5?mix(2.*a2*b2,1.-2.*(1.-a2)*(1.-b2),step(.5,a2)):DM<4.5?min(a2,b2):min(a2+b2,1.);
      src=mix(src,o2,DX*on);}
    vec3 x=pow(clamp(src,1e-5,1.),vec3(2.2))*exp2(e*2.);
    x*=vec3(1.+.3*t,1.-.3*n,1.-.3*t);
    x=pow(clamp(x,1e-5,1.),vec3(1./2.2));
    vec3 k=x*x*(3.-2.*x);
    x=c>0.?mix(x,k,c):mix(x,vec3(.5),-c*.5);
    float l=dot(x,vec3(.2126,.7152,.0722));
    x+=.25*h*smoothstep(.4,1.,l)+.25*d*(1.-smoothstep(0.,.6,l))+.2*m*max(0.,1.-abs(2.*l-1.));
    x+=.2*w*smoothstep(.65,1.,l)+.2*b*(1.-smoothstep(0.,.35,l));
    x=clamp(mix(vec3(l),x,1.+s),0.,1.);
    vec3 o=hsv(x),adj=vec3(0.);
    for(int i=0;i<7;i++){adj+=mx[i]*max(0.,1.-abs(fract(o.x-cen[i]+.5)-.5)/.11);}
    x=rgb(vec3(fract(o.x+.08*adj.x),clamp(o.y*(1.+adj.y)*(1.+u*(1.-o.y)),0.,1.),clamp(o.z*(1.+.4*adj.z*o.y),0.,1.)));
    x=(x-.1*A)/(1.-.1*A);x=mix(vec3(lum(x)),x,1.+.2*A);
    x=clamp(x,0.,1.);
    if(DR>0.){
      vec3 dBl=blur(.018*sz);
      float dL=lum(x),bL=lum(dBl);
      x+=(dL-bL)*DR*.85;
      x=mix(x,x*x*(3.-2.*x),DR*.42);
      x=mix(vec3(lum(x)),x,1.-DR*.32);
      x-=DR*.04*(1.-smoothstep(0.,.65,bL));
      x=clamp(x,0.,1.);
    }
    if(FL>0.){
      float fasp=px.y/max(px.x,1e-5);
      vec2 fd=(baseUv-vec2(.5,.46))*(fasp>1.?vec2(min(fasp,1.5),1.):vec2(1.,min(1./fasp,1.35)));
      float frad=length(fd)*1.12;
      float fpop=smoothstep(.88,0.,frad);
      float ffall=smoothstep(.35,1.05,frad);
      x*=mix(1.,1.22+.32*fpop,FL*.78);
      x*=mix(1.,.42,FL*.68*ffall);
      x=mix(x,x*x*(3.-2.*x),FL*.38);
      float flLum=lum(x);
      x+=vec3(.02,.01,.03)*FL*smoothstep(.55,1.,flLum);
      x*=mix(vec3(1.),vec3(.96,.98,1.04),FL*.45);
      x=clamp(x,0.,1.);
    }
    if(G>0.){vec3 bl=clamp((blur(.007*sz)+blur(.016*sz)+blur(.028*sz)+blur(.042*sz))/4.*exp2(e),0.,1.);
    vec3 lit=1.-(1.-x)*(1.-clamp(bl*bl*1.8+bl*.3,0.,1.));x=mix(x,mix(lit,max(lit,bl),.5),G);x=mix(x,x*x*(3.-2.*x),.25*G);}
    x=mix(x,mix(vec3(.12,.06,.38),vec3(1.,.78,.38),lum(x)),DU);
    x=1.-(1.-x)*(1.-vec3(1.,.42,.12)*LK*smoothstep(.85,0.,length(baseUv-vec2(0.,.25))));
    if(RX>0.){
      vec3 rx=clamp(x,0.,1.);
      rx=mix(vec3(.09,.07,.06),vec3(.96,.91,.81),rx);
      rx*=vec3(1.+.16*RX,1.+.04*RX,1.-.18*RX);
      float rxLeak=smoothstep(.92,0.,length(baseUv-vec2(.95,.18)))+smoothstep(.75,0.,length(baseUv-vec2(.08,.85)))*.55;
      rx=1.-(1.-rx)*(1.-vec3(1.,.48,.16)*RX*.52*rxLeak);
      float sx=floor(baseUv.x*cells.x*.45);
      float sc=step(.9965,fract(sin(sx*91.7)*43758.5453))*step(.15,fract(sin(sx*17.3+floor(baseUv.y*3.))*19283.1));
      rx+=vec3(sc*RX*.38);
      rx*=1.-RX*.28*smoothstep(.25,.78,length(baseUv-.5));
      x=mix(x,clamp(rx,0.,1.),RX);
    }
    vec3 mk=texture2D(mt,baseUv).rgb;
    for(int i=0;i<3;i++){float wt=i==0?mk.r:i==1?mk.g:mk.b;x*=exp2(ma[i].x*wt);x+=(x-.5)*ma[i].y*wt;x=mix(vec3(lum(x)),x,1.+ma[i].z*wt);x*=vec3(1.+.3*ma[i].w*wt,1.-.3*mb[i].z*wt,1.-.3*ma[i].w*wt);x+=.25*wt*(mb[i].x*smoothstep(.4,1.,lum(x))+mb[i].y*(1.-smoothstep(0.,.6,lum(x))));}
    x=clamp(x,0.,1.);x=mix(x,vec3(1.,.1,.15),.5*dot(mk,ov));
    x=clamp(x,0.,1.)*255./256.+.5/256.;
    x=vec3(texture2D(lt,vec2(x.r,.5)).r,texture2D(lt,vec2(x.g,.5)).g,texture2D(lt,vec2(x.b,.5)).b);
    float yl=lum(x);x=clamp(x+texture2D(lt,vec2(yl*255./256.+.5/256.,.5)).a-yl,0.,1.);
    float gl0=lum(x),pv=.5-.3*bb.y,wd=.1+.5*bb.x;
    vec4 zw=vec4(1.-smoothstep(0.,pv+wd*.6,gl0),max(0.,1.-abs(gl0-pv)/(.2+wd*.5)),smoothstep(pv-wd*.6,1.,gl0),1.);
    for(int i=0;i<4;i++){float w4=i==0?zw.x:i==1?zw.y:i==2?zw.z:zw.w;x+=(cg[i].rgb+.3*cg[i].a)*w4;}
    x=clamp(x,0.,1.);
    x*=exp2(2.*v*smoothstep(.25,.75,length(baseUv-.5)));
    float r=fract(sin(dot(floor(baseUv*cells),vec2(12.9898,78.233)))*43758.5453)-.5;
    x+=r*g*.2;
    vec2 bd=min(uv,1.-uv)/px;float fw=(.012+FR*.06)*sz,em=min(bd.x,bd.y);
    if(FS>.5&&FS<1.5&&em<fw)x=vec3(1.);
    if(FS>1.5&&FS<2.5&&em<fw)x=vec3(0.);
    if(FS>2.5&&FS<3.5&&(em<fw||(1.-uv.y)/px.y<fw*3.5))x=vec3(.97,.96,.93);
    if(FS>3.5&&FS<4.5&&abs(em-fw*1.4)<.003*sz)x=vec3(1.);
    if(FS>4.5&&FS<5.5){vec2 hf=.5/px,d2=abs((uv-.5)/px)-(hf-fw*3.);if(length(max(d2,0.))>fw*3.)x=vec3(1.);}
    if(FS>5.5&&FS<6.5){float ey=bd.y;if(ey<fw*2.)x=vec3(.03);if(ey>fw*.5&&ey<fw*1.5&&fract(uv.x/px.x/(fw*1.8))<.5)x=vec3(.9);}
    if(clipOn>.5){if(x.r>.99||x.g>.99||x.b>.99)x=mix(x,vec3(1.,.16,.16),.72);else if(x.r<.01&&x.g<.01&&x.b<.01)x=mix(x,vec3(.2,.5,1.),.72);}
    if(splitX>=0.&&uv.x<splitX){x=texture2D(img,uv).rgb;}
    gl_FragColor=vec4(x,1.);
  }`));
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))console.error("MAYAGO link:",gl.getProgramInfoLog(p));gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  for(const k of ["e","c","t","n","s","v","g","h","d","m","z","w","b","u","j","A","T","N","C","G","DU","GL","LK","TS","PX","FR","PV","PH","DR","RX","MB","MA","FL","LB","LF","hasDepth","splitX","clipOn","dt","dpMap","DM","DX","DS","FS","dsc","dof","lt","cg","bb","mt","ma","mb","ov","cells","px","mx","cen"])U[k]=gl.getUniformLocation(p,k);
  gl.uniform1i(U.mt,2);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());texParams();
  gl.uniform1i(U.lt,3);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());texParams();
  gl.uniform1i(U.dpMap,5);gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());texParams();
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(U.dt,4);
  gl.uniform1fv(U.cen,[0,.083,.167,.333,.5,.625,.79]);
}
const tiny=document.createElement("canvas");tiny.width=tiny.height=64;
function histogram(){
  const t=tiny.getContext("2d",{willReadFrequently:true});t.drawImage(canvas,0,0,64,64);
  const d=t.getImageData(0,0,64,64).data,n=[0,1,2].map(()=>new Float32Array(64));
  for(let i=0;i<d.length;i+=4)for(let j=0;j<3;j++)n[j][d[i+j]>>2]++;
  const sm=n.map(a=>Array.from(a,(_,i)=>((a[i-1]??a[i])*.25+a[i]*.5+(a[i+1]??a[i])*.25)));
  const cvh=$("histo"),h=cvh.getContext("2d"),W=cvh.width,H=cvh.height,max=Math.max(...sm.flat())||1;
  h.clearRect(0,0,W,H);
  h.strokeStyle="rgba(255,255,255,.06)";h.lineWidth=1;
  for(let i=1;i<4;i++){const gx=Math.round(W*i/4)+.5;h.beginPath();h.moveTo(gx,0);h.lineTo(gx,H);h.stroke()}
  h.save();h.globalCompositeOperation="screen";
  [["rgba(240,96,96,.38)","rgba(248,132,132,.85)"],["rgba(72,196,120,.34)","rgba(116,220,158,.82)"],["rgba(92,148,255,.38)","rgba(138,180,255,.85)"]].forEach(([fill,stroke],j)=>{
    const pts=sm[j].map((v,i)=>[i/63*W,H-Math.sqrt(v/max)*(H-6)]);
    h.beginPath();h.moveTo(0,H);pts.forEach(([px,py])=>h.lineTo(px,py));h.lineTo(W,H);h.closePath();h.fillStyle=fill;h.fill();
    h.beginPath();pts.forEach(([px,py],i)=>i?h.lineTo(px,py):h.moveTo(px,py));h.strokeStyle=stroke;h.lineWidth=1.25;h.stroke();
  });
  h.restore();
}
let splitMode=false,splitPos=.5,clipWarn=false;
const aiMasks=new Map();let aiSeq=0,aiBusy=false;
const depthCanvas=document.createElement("canvas");depthCanvas.width=depthCanvas.height=256;
let depthData=null,depthGeo="",depthBusy=false,focusPicking=false;
let histoTimer=0,renderRaf=0;
const render2=()=>{if(!image)return;if(!$("histo").closest(".card")?.hidden)histogram();if(document.body.classList.contains("curves"))drawTone()};
const scheduleRender=()=>{if(!image||renderRaf)return;renderRaf=requestAnimationFrame(()=>{renderRaf=0;render()})};
function render(s=state,maxEdge=PREVIEW_EDGE){
  if(!image)return;
  if(maxEdge!==PREVIEW_EDGE&&renderRaf){cancelAnimationFrame(renderRaf);renderRaf=0}
  geom(maxEdge);
  maskSync(s);
  toneSync(s);
  extraSync(s);
  const isExport=maxEdge!==PREVIEW_EDGE;
  gl.uniform1f(U.hasDepth,depthData&&depthGeo===geo.slice(geo.indexOf(","))?1:0);
  gl.uniform1f(U.splitX,isExport?-1:splitMode?splitPos:-1);
  gl.uniform1f(U.clipOn,isExport?0:clipWarn?1:0);
  for(const [k] of names)gl.uniform1f(U[k],s[k]/100);
  const long=Math.max(canvas.width,canvas.height);
  gl.uniform2f(U.cells,canvas.width/long*1200,canvas.height/long*1200);
  gl.uniform2f(U.px,1/canvas.width,1/canvas.height);
  gl.uniform3fv(U.mx,colors.flatMap((_,i)=>[s["H"+i]/100,s["S"+i]/100,s["L"+i]/100]));
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  if(typeof placeSplit==="function")placeSplit();
  if(typeof syncMaskHandles==="function")syncMaskHandles();
  if(typeof syncGalleryPreview==="function")syncGalleryPreview();
  if(maxEdge===PREVIEW_EDGE&&!histoTimer)histoTimer=setTimeout(()=>{histoTimer=0;render2()},100);
}
function push(){if(JSON.stringify(state)===JSON.stringify(hist[head]))return sync();hist=hist.slice(0,head+1);hist.push(clone(state));if(hist.length>40)hist=hist.slice(hist.length-40);head=hist.length-1;saveEdits();sync()}
function sync(){
  if(typeof extraUI==="function")extraUI();
  if(typeof toneUI==="function")toneUI();
  if(typeof maskUI==="function")maskUI();
  [...$("crop").querySelectorAll("[data-a]")].forEach(b=>b.setAttribute("aria-pressed",+b.dataset.a===state.a));
  for(const [k] of names){$(k).value=state[k];$(k+"o").value=state[k]}
  $("undo").disabled=!head;$("redo").disabled=head===hist.length-1;
  $("result").hidden=true;render();
}
for(const [k,label] of names){
  const row=document.createElement("label");row.className="row";
  row.innerHTML=`<span>${label}</span><input type="range" id="${k}" min="${["g","z","N","C","G","LB","LF"].includes(k)?0:-100}" max="100" value="${k==="LF"?50:0}" data-def="${k==="LF"?50:0}" disabled><output id="${k}o">${k==="LF"?50:0}</output>`;
  $("side").append(row);
  $(k).oninput=ev=>{state[k]=+ev.target.value;$(k+"o").value=state[k];scheduleRender()};
  $(k).onchange=push;
}
let toastTimer=0;
function toast(text){
  let el=$("toast");if(!el){el=document.createElement("div");el.id="toast";el.setAttribute("role","status");el.setAttribute("aria-live","polite");document.body.append(el)}
  el.textContent=text;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,1600);
}
function confirmClear(change){
  if(!image)return;
  if((state.M.length||state.H.length)&&!confirm("This will clear existing masks and heal spots. Continue?"))return false;
  edit(change);return true;
}
function button(parent,label,run){
  const b=document.createElement("button");b.textContent=label;b.onclick=run;$(parent).append(b);return b;
}
const edit=change=>{if(!image)return;Object.assign(state,change);push()};
let clip=null,activeLook=null,activePresetName="None",activeCat="All";
const scaleLook=(preset,pct)=>{
  const f=pct/100,out=lookOf(zero());
  for(const [k] of names)if(typeof preset[k]==="number")out[k]=Math.round(preset[k]*f);
  if(preset.CV){out.CV={...zero().CV};for(const ch in preset.CV)out.CV[ch]=preset.CV[ch].map(([u,v])=>[u,+(u+(v-u)*f).toFixed(3)])}
  if(preset.CG)out.CG={s:preset.CG.s.map((v,i)=>i===0?v:Math.round(v*f)),m:preset.CG.m.map((v,i)=>i===0?v:Math.round(v*f)),h:preset.CG.h.map((v,i)=>i===0?v:Math.round(v*f)),g:preset.CG.g.map((v,i)=>i===0?v:Math.round(v*f)),bl:preset.CG.bl,ba:preset.CG.ba};
  return out;
};
const clearLook=()=>{activeLook=null;activePresetName="None";if(typeof syncPresetCards==="function")syncPresetCards();if(typeof syncLookBar==="function")syncLookBar()};
const applyLook=(preset,name)=>{
  if(!image)return;
  activePresetName=name||"None";
  if(typeof syncPresetCards==="function")syncPresetCards();
  if(!name||name==="None"){activeLook=null;if(typeof syncLookBar==="function")syncLookBar();edit(lookOf(zero()));return}
  activeLook=preset;if(typeof lookSlider!=="undefined")lookSlider.value=100;if(typeof lookOut!=="undefined")lookOut.value="100%";if(typeof syncLookBar==="function")syncLookBar();
  edit(scaleLook(preset,100));
};
const PRESET_CATS=["All","Essential","Snapseed","Dazz","Flash","Film","Cinema","Portrait","B&W","Moody","Travel","Saved"];
const PRESETS=[
  // Essential (LR Everyday)
  {n:"Natural",cat:"Essential",sw:"linear-gradient(135deg,#2d3748,#8fa3b8,#e2d6c4)",p:{e:6,c:8,d:12,h:-10,u:12,j:8}},
  {n:"Pop",cat:"Essential",sw:"linear-gradient(135deg,#0f4c81,#e85d04,#ffba08)",p:{c:20,j:24,T:18,A:12,u:24}},
  {n:"Bright Airy",cat:"Essential",sw:"linear-gradient(135deg,#cbd5e1,#f1f5f9,#fde68a)",p:{e:28,c:-10,h:-18,d:34,w:12,t:8,s:-10,u:14}},
  {n:"Crisp HDR",cat:"Essential",sw:"linear-gradient(135deg,#1d3557,#457b9d,#f4a261)",p:{h:-48,d:46,j:32,T:26,A:18,c:12,u:16}},
  {n:"Clean",cat:"Essential",sw:"linear-gradient(135deg,#334155,#94a3b8,#f8fafc)",p:{e:12,c:8,t:-12,s:-18,w:18,h:-12}},
  // Snapseed classics (real WebGL filters)
  {n:"Retrolux",cat:"Snapseed",sw:"linear-gradient(135deg,#4e342e,#b86b35,#f5deb3)",p:{RX:78,g:22,c:-8,v:-14}},
  {n:"Vintage",cat:"Snapseed",sw:"linear-gradient(135deg,#3e2723,#8d6e63,#e6ccb2)",p:{t:30,n:8,CV:{...zero().CV,m:[[0,.07],[.35,.36],[1,.97]]},g:30,v:-26,s:-24}},
  {n:"Vintage II",cat:"Snapseed",sw:"linear-gradient(135deg,#264653,#6a8e8f,#e9d8a6)",p:{t:-14,n:-8,s:-28,g:24,v:-22,CV:{...zero().CV,m:[[0,.09],[.4,.4],[1,.93]]},CG:{s:[180,18,0],m:[0,0,0],h:[38,16,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Drama",cat:"Snapseed",sw:"linear-gradient(135deg,#14171a,#3f4b56,#a3adb8)",p:{DR:75,c:12,h:-20,d:18}},
  {n:"Motion Pan",cat:"Snapseed",sw:"linear-gradient(90deg,#0f172a,#38bdf8,#f8fafc)",p:{MB:48,MA:0,c:14,A:8}},
  {n:"Motion Whip",cat:"Snapseed",sw:"linear-gradient(135deg,#1e1b4b,#ec4899,#fde047)",p:{MB:55,MA:25,c:16,s:12,v:-16}},
  // Dazz Cam inspired (classic 35mm, CCD & instant aesthetics)
  {n:"CPM35",cat:"Dazz",sw:"linear-gradient(135deg,#334e49,#d6a88c,#f9ebd7)",p:{e:6,c:-8,h:-16,d:18,t:18,n:8,s:-10,u:14,G:16,g:24,v:-12,CV:{...zero().CV,m:[[0,.05],[.3,.3],[.76,.79],[1,.96]]},CG:{s:[168,14,0],m:[0,0,0],h:[34,18,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"D Classic",cat:"Dazz",sw:"linear-gradient(135deg,#3b322c,#9c826c,#e8d9c5)",p:{e:4,c:8,h:-14,d:10,t:12,n:4,s:-12,u:8,g:18,v:-14,CV:{...zero().CV,m:[[0,.04],[.35,.35],[1,.95]]},CG:{s:[38,10,0],m:[0,0,0],h:[40,12,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Classic U",cat:"Dazz",sw:"linear-gradient(135deg,#1e293b,#64748b,#dbeafe)",p:{FL:26,c:16,t:-10,n:2,s:-4,j:10,T:12,z:14,g:14,v:-12,b:-10}},
  {n:"GRD CCD",cat:"Dazz",sw:"linear-gradient(135deg,#0f172a,#0284c7,#e2e8f0)",p:{FL:34,c:28,b:-22,h:-10,t:-14,s:12,u:18,j:18,T:18,z:20,A:12,g:16,v:-16,CG:{s:[206,18,-4],m:[0,0,0],h:[200,8,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Inst C",cat:"Dazz",sw:"linear-gradient(135deg,#3d6b66,#c9b7a2,#fff5e4)",p:{e:8,c:-14,h:-18,d:24,t:10,n:-6,s:-18,u:10,G:22,g:20,v:-10,CV:{...zero().CV,m:[[0,.1],[.32,.34],[.75,.79],[1,.94]]},CG:{s:[174,20,4],m:[0,0,0],h:[38,16,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"FunS",cat:"Dazz",sw:"linear-gradient(135deg,#1f4e3d,#7cb518,#f59e0b)",p:{e:4,c:14,h:-10,d:12,t:14,n:-4,s:10,u:20,H3:8,S3:20,S2:14,LK:24,g:28,v:-16}},
  // FlashCam / G7X direct-flash inspired
  {n:"G7X Flash",cat:"Flash",sw:"linear-gradient(135deg,#09090b,#3f3f46,#e0f2fe)",p:{FL:68,c:16,h:-12,d:-8,t:-6,n:2,u:10,j:10,z:12,G:14,g:12,v:-14}},
  {n:"G7X Warm",cat:"Flash",sw:"linear-gradient(135deg,#1c1917,#9a5b32,#fde68a)",p:{FL:62,c:14,h:-16,d:6,t:16,n:6,u:14,S1:-6,L1:10,G:18,g:14,v:-16,CG:{s:[28,12,-4],m:[0,0,0],h:[36,16,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"G7X Night",cat:"Flash",sw:"linear-gradient(135deg,#020617,#1e3a5f,#f1f5f9)",p:{FL:84,e:-8,c:24,b:-18,h:-14,t:-10,n:4,u:8,j:12,z:12,G:18,g:18,v:-24,CG:{s:[214,22,-6],m:[0,0,0],h:[34,8,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"G7X Soft",cat:"Flash",sw:"linear-gradient(135deg,#27272a,#a1a1aa,#fff7ed)",p:{FL:46,e:8,c:-4,h:-20,d:20,t:8,n:6,s:-8,u:12,G:28,T:-10,g:12,v:-10,CV:{...zero().CV,m:[[0,.04],[.3,.32],[1,.97]]}}},
  {n:"Flash B&W",cat:"Flash",sw:"linear-gradient(135deg,#000000,#52525b,#fafafa)",p:{FL:78,s:-100,c:32,b:-20,w:18,j:16,z:14,G:10,g:22,v:-22}},
  // Film
  {n:"Portra 400",cat:"Film",sw:"linear-gradient(135deg,#6b5e57,#c9a992,#f3e5d0)",p:{e:10,c:-6,h:-20,d:22,t:16,n:6,s:-8,u:14,g:18,CV:{...zero().CV,m:[[0,.05],[.28,.27],[.75,.78],[1,.96]]},CG:{s:[32,12,0],m:[0,0,0],h:[38,14,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Gold 200",cat:"Film",sw:"linear-gradient(135deg,#4a3728,#c98a3a,#fde047)",p:{t:28,c:10,h:-14,d:16,s:8,g:24,v:-14,CG:{s:[28,10,0],m:[0,0,0],h:[42,22,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Superia",cat:"Film",sw:"linear-gradient(135deg,#1e3a34,#4a7c71,#d89a9e)",p:{t:-10,n:-12,c:14,g:22,H3:12,S3:16,CG:{s:[162,18,0],m:[0,0,0],h:[330,8,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Ektar",cat:"Film",sw:"linear-gradient(135deg,#1d4ed8,#dc2626,#f59e0b)",p:{c:22,s:18,u:22,A:12,t:8,g:14,v:-12}},
  {n:"Faded",cat:"Film",sw:"linear-gradient(135deg,#3f3f46,#71717a,#d4d4d8)",p:{CV:{...zero().CV,m:[[0,.1],[.3,.31],[1,.95]]},s:-16,c:-10,g:20,v:-16}},
  // Cinema
  {n:"Teal Orange",cat:"Cinema",sw:"linear-gradient(135deg,#0f4c5c,#1f7a8c,#f2842f)",p:{c:18,j:12,A:10,v:-14,CG:{s:[198,34,0],m:[0,0,0],h:[30,30,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Blade Neon",cat:"Cinema",sw:"linear-gradient(135deg,#0b132b,#00b4d8,#d9048e)",p:{c:24,A:16,G:22,d:12,h:-22,v:-22,CG:{s:[188,36,-6],m:[0,0,0],h:[318,28,0],g:[0,0,0],bl:50,ba:0}}},
  {n:"Cine Still",cat:"Cinema",sw:"linear-gradient(135deg,#14213d,#3a5a78,#ef476f)",p:{t:-22,n:-6,c:16,G:28,g:22,h:-18,v:-18}},
  {n:"Golden Hr",cat:"Cinema",sw:"linear-gradient(135deg,#432818,#bb5a2a,#ffd166)",p:{t:40,n:10,e:6,h:-18,d:16,G:20,u:18,v:-14}},
  {n:"Bleach",cat:"Cinema",sw:"linear-gradient(135deg,#18181b,#52525b,#9ca3af)",p:{c:34,s:-52,j:26,T:20,A:16,g:28,v:-20}},
  // Portrait
  {n:"Soft Glow",cat:"Portrait",sw:"linear-gradient(135deg,#5f4b44,#d8b4a0,#fff1e6)",p:{G:34,c:-12,e:12,h:-16,d:18,t:10,T:-12}},
  {n:"Warm Skin",cat:"Portrait",sw:"linear-gradient(135deg,#6f4e37,#c68b59,#f3d5b5)",p:{t:14,n:4,d:22,h:-16,H1:-6,S1:-10,L1:12,u:12}},
  {n:"Studio",cat:"Portrait",sw:"linear-gradient(135deg,#1f242d,#6c757d,#e9ecef)",p:{c:18,j:18,z:16,h:-18,d:14,s:-8,v:-18}},
  // B&W
  {n:"Classic B&W",cat:"B&W",sw:"linear-gradient(135deg,#111111,#666666,#e5e5e5)",p:{s:-100,c:22,j:12,g:16}},
  {n:"Hi-Contrast",cat:"B&W",sw:"linear-gradient(135deg,#000000,#404040,#ffffff)",p:{s:-100,c:42,b:-24,w:22,A:18,j:18,g:20}},
  {n:"Silver Fade",cat:"B&W",sw:"linear-gradient(135deg,#2b2b2e,#7c7c82,#d4d4d8)",p:{s:-100,c:8,g:28,v:-18,CV:{...zero().CV,m:[[0,.09],[.35,.35],[1,.93]]}}},
  {n:"Noir",cat:"B&W",sw:"linear-gradient(135deg,#050505,#232326,#b4b4ba)",p:{s:-100,e:-12,c:38,b:-22,v:-36,g:32,G:14}},
  // Moody
  {n:"Dark Moody",cat:"Moody",sw:"linear-gradient(135deg,#111827,#2c3e35,#7c7a72)",p:{e:-14,c:20,s:-28,A:14,d:-16,h:-24,S3:-42,L3:-26,v:-24,CV:{...zero().CV,m:[[0,.06],[.3,.26],[1,.94]]}}},
  {n:"Warm Forest",cat:"Moody",sw:"linear-gradient(135deg,#1e2a1b,#4a5233,#a67c52)",p:{t:22,e:-8,c:16,s:-18,H3:-22,S3:-30,L3:-18,v:-20}},
  {n:"Rainy Blue",cat:"Moody",sw:"linear-gradient(135deg,#0f172a,#334e68,#94a3b8)",p:{t:-28,e:-6,c:14,s:-26,A:16,d:10,CG:{s:[215,28,0],m:[0,0,0],h:[205,10,0],g:[0,0,0],bl:50,ba:0}}},
  // Travel
  {n:"Desert Sun",cat:"Travel",sw:"linear-gradient(135deg,#1d3557,#c86d42,#f4c095)",p:{t:26,A:20,c:16,u:22,S5:20,L5:-18,S1:16}},
  {n:"Coastal",cat:"Travel",sw:"linear-gradient(135deg,#0a9396,#94d2bd,#fefae0)",p:{e:10,t:-8,c:10,A:12,H4:-10,S4:26,L4:12,u:16}},
  {n:"Autumn",cat:"Travel",sw:"linear-gradient(135deg,#3d1e12,#bc4b1a,#f2a900)",p:{t:24,H2:-18,S2:26,S1:24,H3:-28,S3:10,c:14,v:-12}},
];
const lookCatsBar=document.createElement("div");lookCatsBar.id="look-cats";lookCatsBar.className="bar scroll";
const presetStrip=document.createElement("div");presetStrip.id="preset-strip";
$("presets").classList.add("scroll");
button("presets","Copy settings",()=>{if(!image)return;clip=lookOf(state);toast("Settings copied")});
button("presets","Paste settings",()=>{if(clip){clearLook();edit(clip);toast("Settings pasted")}});
button("crop","Rotate",()=>confirmClear({r:(state.r+(state.f?3:1))%4,M:[],H:[],CR:[0,0,1,1]}));
button("crop","Flip",()=>confirmClear({f:1-state.f,M:[],H:[],CR:[0,0,1,1]}));
["Original","1:1","4:5","16:9","4:3","3:4","3:2","2:3","9:16","5:4"].forEach((label,a)=>button("crop",label,()=>confirmClear({a,M:[],H:[],CR:[0,0,1,1]})).dataset.a=a);
const mix=document.createElement("div");mix.id="mix";mix.className="bar";
function card(title,...parts){const d=document.createElement("section");d.className="card";const h=document.createElement("h2");h.textContent=title;d.append(h,...parts);$("side").append(d)}
const rows=keys=>keys.map(k=>$(k).parentElement);
function pickColor(i){
  colors.forEach((_,j)=>["H","S","L"].forEach(k=>$(k+j).parentElement.hidden=i!==j));
  [...mix.children].forEach((b,j)=>b.setAttribute("aria-pressed",i===j));
}
colors.forEach((label,i)=>{const b=document.createElement("button");b.textContent=label;b.onclick=()=>pickColor(i);mix.append(b)});
$("histo").hidden=false;
$("histo").title="Tap to toggle highlight/shadow clipping warnings";
$("histo").setAttribute("role","button");$("histo").tabIndex=0;$("histo").setAttribute("aria-pressed","false");
const clipHint=document.createElement("div");clipHint.id="clip-hint";clipHint.innerHTML="<span>Tap histogram for clipping</span><b></b>";
const toggleClip=()=>{if(!image)return;clipWarn=!clipWarn;$("histo").classList.toggle("clip",clipWarn);$("histo").setAttribute("aria-pressed",clipWarn);clipHint.querySelector("b").textContent=clipWarn?"Clip ON (R/B)":"";render()};
$("histo").onclick=toggleClip;
$("histo").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggleClip()}};
const wbBtn=document.createElement("button");wbBtn.textContent="◎ WB picker";wbBtn.setAttribute("aria-pressed","false");
const wbBar=document.createElement("div");wbBar.className="bar";wbBar.append(wbBtn);
let wbPicking=false;
wbBtn.onclick=()=>{if(!image)return;wbPicking=!wbPicking;wbBtn.setAttribute("aria-pressed",wbPicking);if(wbPicking)toast("Tap a neutral white or gray spot")};
canvas.addEventListener("pointerdown",ev=>{
  if(!ev.isPrimary||!wbPicking||wbBar.closest(".card").hidden)return;
  ev.stopImmediatePropagation();
  const q=canvas.getBoundingClientRect(),[u,v]=perspUv((ev.clientX-q.left)/q.width,(ev.clientY-q.top)/q.height);
  const bx=Math.max(2,Math.min(253,u*256|0)),by=Math.max(2,Math.min(253,v*256|0));
  const d=baseCtx.getImageData(bx-2,by-2,5,5).data;
  let R=0,G=0,B=0;for(let i=0;i<d.length;i+=4){R+=d[i];G+=d[i+1];B+=d[i+2]}R/=25;G/=25;B/=25;
  const rb=R+B||1,t=Math.round(Math.max(-100,Math.min(100,(B-R)/(.3*rb)*100))),n=Math.round(Math.max(-100,Math.min(100,(G-rb/2)/(.3*Math.max(G,1))*100)));
  wbPicking=false;wbBtn.setAttribute("aria-pressed","false");edit({t,n});toast(`WB set (${t>0?"+":""}${t}, ${n>0?"+":""}${n})`);
},true);
const lookAmtWrap=document.createElement("div");lookAmtWrap.id="look-amt-wrap";lookAmtWrap.hidden=true;
const lookLbl=document.createElement("span");lookLbl.textContent="Intensity";
const lookSlider=document.createElement("input");lookSlider.id="look-amt";lookSlider.type="range";lookSlider.min=0;lookSlider.max=100;lookSlider.value=100;lookSlider.setAttribute("aria-label","Look intensity");
const lookOut=document.createElement("output");lookOut.textContent="100%";
lookAmtWrap.append(lookLbl,lookSlider,lookOut);
const syncLookBar=()=>{lookAmtWrap.hidden=!activeLook};
const setSliding=(el,on)=>{document.body.classList.toggle("sliding",on);document.querySelectorAll(".is-sliding").forEach(n=>n.classList.remove("is-sliding"));if(on&&el)el.classList.add("is-sliding")};
addEventListener("pointerup",()=>setSliding(null,false));addEventListener("pointercancel",()=>setSliding(null,false));
lookSlider.oninput=()=>{if(!activeLook||!image)return;const pct=+lookSlider.value;lookOut.value=pct+"%";Object.assign(state,scaleLook(activeLook,pct));scheduleRender()};
lookSlider.addEventListener("pointerdown",()=>{if(activeLook&&image)setSliding(lookAmtWrap,true)});
lookSlider.onchange=()=>{setSliding(lookAmtWrap,false);if(activeLook&&image)push()};
const resetBtn=document.createElement("button");resetBtn.id="reset";resetBtn.textContent="Reset all adjustments";resetBtn.onclick=()=>{clearLook();const {r,f,a,O,PV,PH,CR,...clean}=zero();edit(clean)};
card("Looks",lookCatsBar,presetStrip,lookAmtWrap,$("presets"),resetBtn);
card("Light",$("histo"),clipHint,...rows(["e","c","h","d","w","b","m"]));
card("Color",wbBar,...rows(["t","n","s","u"]));
const aiPrefs={delegate:"GPU",depthDevice:"webgpu",edgeRefine:true,useDepth:true};
{const p=lsGet("mayago_ai_prefs",null);if(p&&typeof p==="object"){if(p.delegate==="GPU"||p.delegate==="CPU")aiPrefs.delegate=p.delegate;if(p.depthDevice==="webgpu"||p.depthDevice==="wasm")aiPrefs.depthDevice=p.depthDevice;if(typeof p.edgeRefine==="boolean")aiPrefs.edgeRefine=p.edgeRefine;if(typeof p.useDepth==="boolean")aiPrefs.useDepth=p.useDepth}}
const saveAiPrefs=()=>lsSet("mayago_ai_prefs",aiPrefs);
const aiDepthBar=document.createElement("div");aiDepthBar.className="bar scroll";
const aiDepthBtn=document.createElement("button");aiDepthBtn.textContent="✦ AI Depth";
const focusBtn=document.createElement("button");focusBtn.textContent="◎ Tap focus";focusBtn.disabled=true;focusBtn.setAttribute("aria-pressed","false");
const aiSetBtn=document.createElement("button");aiSetBtn.textContent="⚙ AI Settings";aiSetBtn.setAttribute("aria-pressed","false");
aiDepthBar.append(aiDepthBtn,focusBtn,aiSetBtn);
const aiSetPanel=document.createElement("div");aiSetPanel.id="ai-set-panel";aiSetPanel.hidden=true;
const aiStatusEl=document.createElement("p");aiStatusEl.id="ai-status";aiStatusEl.textContent="Loaded: none (on-demand)";
let aiModCache=null;
async function loadAiMod(){aiModCache??=await import("./ai.js");return aiModCache}
function refreshAiStatus(){
  if(!aiModCache){aiStatusEl.textContent="Loaded: none (on-demand)";return}
  const st=aiModCache.getAIStatus(),parts=[];
  if(st.person)parts.push(`Person (${st.person})`);
  if(st.subject)parts.push(`Subject (${st.subject})`);
  if(st.depth)parts.push(`Depth (${st.depth.toUpperCase()})`);
  aiStatusEl.textContent="Loaded: "+(parts.length?parts.join(" · "):"none");
}
function aiToggleRow(label,opts,get,set){
  const row=document.createElement("div");row.className="ai-row";
  const lbl=document.createElement("span");lbl.textContent=label;
  const bar=document.createElement("div");bar.className="bar";
  const syncRow=()=>[...bar.children].forEach(b=>b.setAttribute("aria-pressed",b.dataset.v===String(get())));
  opts.forEach(([text,val])=>{const b=document.createElement("button");b.textContent=text;b.dataset.v=String(val);b.onclick=()=>{set(val);saveAiPrefs();syncRow()};bar.append(b)});
  syncRow();row.append(lbl,bar);aiSetPanel.append(row);
}
aiToggleRow("Edge refine",[["On",true],["Off",false]],()=>aiPrefs.edgeRefine,v=>aiPrefs.edgeRefine=v);
aiToggleRow("Depth fusion",[["On",true],["Off",false]],()=>aiPrefs.useDepth,v=>aiPrefs.useDepth=v);
aiToggleRow("Mask engine",[["GPU","GPU"],["CPU","CPU"]],()=>aiPrefs.delegate,v=>aiPrefs.delegate=v);
aiToggleRow("Depth engine",[["WebGPU","webgpu"],["WASM","wasm"]],()=>aiPrefs.depthDevice,v=>aiPrefs.depthDevice=v);
const aiMemRow=document.createElement("div");aiMemRow.className="ai-row";
const aiMemBtn=document.createElement("button");aiMemBtn.textContent="Free AI memory";
aiMemBtn.onclick=()=>{
  aiModCache?.disposeAI?.();depthData=null;depthGeo="";focusBtn.disabled=true;focusPicking=false;focusBtn.setAttribute("aria-pressed","false");
  refreshAiStatus();render();toast("AI memory freed");
};
aiMemRow.append(aiStatusEl,aiMemBtn);aiSetPanel.append(aiMemRow);
aiSetBtn.onclick=()=>{aiSetPanel.hidden=!aiSetPanel.hidden;aiSetBtn.setAttribute("aria-pressed",!aiSetPanel.hidden);refreshAiStatus()};
aiDepthBtn.onclick=async()=>{
  if(!image||depthBusy)return;
  const myEpoch=sessionEpoch;
  depthBusy=true;aiDepthBtn.disabled=true;aiDepthBtn.textContent="Loading…";
  try{
    const {estimateDepth}=await loadAiMod();
    const {norm,bytes}=await estimateDepth(base,t=>toast(t),{device:aiPrefs.depthDevice,edgeRefine:aiPrefs.edgeRefine});
    if(myEpoch!==sessionEpoch||!image)return;
    depthData=norm;depthGeo=geo.slice(geo.indexOf(","));
    const x=depthCanvas.getContext("2d"),im=x.createImageData(256,256);
    for(let i=0;i<65536;i++){const v=bytes[i];im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=v;im.data[i*4+3]=255}
    x.putImageData(im,0,0);
    gl.activeTexture(gl.TEXTURE5);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,depthCanvas);gl.activeTexture(gl.TEXTURE0);
    focusBtn.disabled=false;refreshAiStatus();
    if(!state.LB)edit({LB:50});else render();
    toast("Depth map ready — tap photo to focus");
  }catch(err){toast("AI Depth needs internet the first time — use Tilt blur")}
  finally{depthBusy=false;aiDepthBtn.disabled=false;aiDepthBtn.textContent="✦ AI Depth"}
};
focusBtn.onclick=()=>{if(!depthData)return;focusPicking=!focusPicking;focusBtn.setAttribute("aria-pressed",focusPicking);if(focusPicking)toast("Tap subject to focus")};
canvas.addEventListener("pointerdown",ev=>{
  if(!ev.isPrimary||!focusPicking||!depthData||aiDepthBar.closest(".card").hidden)return;
  ev.stopImmediatePropagation();
  const q=canvas.getBoundingClientRect(),[u,v]=perspUv((ev.clientX-q.left)/q.width,(ev.clientY-q.top)/q.height);
  const ix=Math.min(255,u*256|0),iy=Math.min(255,v*256|0);
  const lf=Math.round(depthData[iy*256+ix]*100);
  focusPicking=false;focusBtn.setAttribute("aria-pressed","false");
  edit({LF:lf});toast(`Focus set (${lf})`);
},true);
card("Effects",aiDepthBar,aiSetPanel,...rows(["g","v","z","j","T","A","G","LB","LF"]));
card("Color mixer",mix,...rows(colors.flatMap((_,i)=>["H"+i,"S"+i,"L"+i])));
card("Noise",...rows(["N","C"]));
card("Crop",$("crop"),...rows(["O","PV","PH"]));
const autoBtn=button("presets","Auto",async()=>{
  if(!image)return;
  clearLook();
  try{
    const {analyzeAutoEnhance}=await loadAiMod();
    edit(analyzeAutoEnhance(base));toast("Smart auto-enhanced");
  }catch{
    const t=tiny.getContext("2d");t.drawImage(image,0,0,64,64);
    const d=t.getImageData(0,0,64,64).data;let m=0;for(let i=0;i<d.length;i+=4)m+=(.21*d[i]+.72*d[i+1]+.07*d[i+2])/255;
    edit({e:Math.round(Math.max(-40,Math.min(40,(.46-m/4096)*100))),c:10,u:15});
  }
});autoBtn.id="auto-btn";
let looks=Array.isArray(lsGet("looks",null))?lsGet("looks",[]):[];
const saveLooks=()=>lsSet("looks",looks);
function syncPresetCards(){
  [...presetStrip.querySelectorAll(".preset-card")].forEach(b=>b.setAttribute("aria-pressed",b.dataset.name===activePresetName));
}
const thumbCache=new Map();let thumbGeo="",thumbRaf=0,thumbRun=0;
const curThumbGeo=()=>`${geo},${state.PV||0},${state.PH||0}`;
function scheduleThumbs(){
  if(!image||presetStrip.closest(".card")?.hidden)return;
  const tg=curThumbGeo();
  if(thumbGeo!==tg){thumbCache.clear();thumbGeo=tg}
  cancelAnimationFrame(thumbRaf);
  const run=++thumbRun;
  const applyCached=b=>{const u=thumbCache.get(tg+":"+b.dataset.name);if(u){const i=b.querySelector("i");if(i&&!i.dataset.th){i.style.backgroundImage=`url(${u})`;i.style.backgroundSize="cover";i.style.backgroundPosition="center";i.dataset.th="1"}}};
  const cards=[...presetStrip.querySelectorAll(".preset-card")];
  cards.forEach(applyCached);
  const todo=cards.filter(b=>b._look&&!thumbCache.has(tg+":"+b.dataset.name));
  if(!todo.length)return;
  let idx=0,tc=null,tx=null;
  const step=()=>{
    if(run!==thumbRun||!image||!canvas.width||!canvas.height||presetStrip.closest(".card")?.hidden)return;
    const prevW=canvas.width,prevH=canvas.height,prevOv=overlay;
    const tw=112,th=Math.min(prevH,Math.max(56,Math.round(tw*prevH/prevW)));
    if(!tc){tc=document.createElement("canvas");tc.width=tw;tc.height=th;tx=tc.getContext("2d")}
    gl.viewport(0,0,tw,th);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,tw,th);
    gl.uniform1f(U.hasDepth,0);gl.uniform1f(U.splitX,-1);gl.uniform1f(U.clipOn,0);gl.uniform3f(U.ov,0,0,0);
    gl.uniform4fv(U.ma,[0,0,0,0,0,0,0,0,0,0,0,0]);gl.uniform4fv(U.mb,[0,0,0,0,0,0,0,0,0,0,0,0]);
    gl.uniform1f(U.FS,0);gl.uniform1f(U.DX,0);
    const long=Math.max(tw,th);gl.uniform2f(U.cells,tw/long*1200,th/long*1200);gl.uniform2f(U.px,1/tw,1/th);
    const end=Math.min(todo.length,idx+6);
    for(;idx<end;idx++){
      const b=todo[idx];
      const s={...zero(),...scaleLook(b._look,100),r:state.r,f:state.f,a:state.a,O:state.O,PV:state.PV,PH:state.PH};
      toneSync(s);
      for(const [k] of names)gl.uniform1f(U[k],s[k]/100);
      gl.uniform3fv(U.mx,colors.flatMap((_,i)=>[s["H"+i]/100,s["S"+i]/100,s["L"+i]/100]));
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      tx.drawImage(canvas,0,prevH-th,tw,th,0,0,tw,th);
      const url=tc.toDataURL("image/jpeg",.72);
      thumbCache.set(tg+":"+b.dataset.name,url);
      const i=b.querySelector("i");if(i){i.style.backgroundImage=`url(${url})`;i.style.backgroundSize="cover";i.style.backgroundPosition="center";i.dataset.th="1"}
    }
    gl.disable(gl.SCISSOR_TEST);gl.viewport(0,0,prevW,prevH);overlay=prevOv;render();
    if(idx<todo.length)thumbRaf=requestAnimationFrame(step);
  };
  thumbRaf=requestAnimationFrame(step);
}
function renderPresetStrip(){
  [...lookCatsBar.children].forEach(b=>b.setAttribute("aria-pressed",b.dataset.cat===activeCat));
  const cards=[],tg=curThumbGeo();
  const makeCard=(name,sw,p,onDel)=>{
    const b=document.createElement("button");b.className="preset-card";b.dataset.name=name;b._look=p;
    b.setAttribute("aria-pressed",name===activePresetName);
    const cached=thumbGeo===tg&&thumbCache.get(tg+":"+name);
    const ico=document.createElement("i");ico.style.background=cached?`url(${cached}) center/cover`:sw;if(cached)ico.dataset.th="1";
    const lbl=document.createElement("span");lbl.textContent=name;
    b.append(ico,lbl);
    b.onclick=()=>applyLook(p,name);
    if(onDel){
      const x=document.createElement("span");x.className="preset-del";x.textContent="×";x.tabIndex=0;x.setAttribute("role","button");x.setAttribute("aria-label","Delete "+name);
      x.onclick=ev=>{ev.stopPropagation();onDel()};
      x.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();ev.stopPropagation();onDel()}};
      b.append(x);
    }
    cards.push(b);
  };
  if(activeCat==="All"||activeCat==="Essential")makeCard("None","linear-gradient(135deg,#18181b,#27272a)",{});
  for(const pr of PRESETS)if(activeCat==="All"||pr.cat===activeCat)makeCard(pr.n,pr.sw,pr.p);
  if(activeCat==="All"||activeCat==="Saved"){
    looks.forEach((lk,i)=>makeCard("My look "+(i+1),"linear-gradient(135deg,#2a2a30,#f2b93b)",lk,()=>{
      looks.splice(i,1);saveLooks();
      for(const k of [...thumbCache.keys()])if(k.includes(":My look "))thumbCache.delete(k);
      if(activePresetName.startsWith("My look "))activePresetName="None";
      renderPresetStrip();toast("Look deleted");
    }));
  }
  if(!cards.length){const e=document.createElement("p");e.id="presets-empty";e.textContent="No saved looks yet — tap Save look or Import JSON.";presetStrip.replaceChildren(e);return}
  presetStrip.replaceChildren(...cards);
  scheduleThumbs();
}
PRESET_CATS.forEach(cat=>{const b=document.createElement("button");b.textContent=cat;b.dataset.cat=cat;b.onclick=()=>{activeCat=cat;presetStrip.scrollLeft=0;renderPresetStrip()};lookCatsBar.append(b)});
const addLook=()=>{if(activeCat!=="Saved"&&activeCat!=="All")activeCat="Saved";renderPresetStrip()};
renderPresetStrip();
button("presets","Save look",()=>{if(!image)return;const p=clone(lookOf(state));looks.push(p);addLook();saveLooks();toast("Saved as My look "+looks.length)});
const ZERO_MIN_KEYS=new Set(["g","z","N","C","G","DU","GL","LK","TS","PX","FR","DR","RX","MB","MA","FL","DX","LB","LF"]);
const sanitizeLook=raw=>{
  if(!raw||typeof raw!=="object")return null;
  const z=zero(),out={},cl=(v,lo,hi)=>Math.max(lo,Math.min(hi,Math.round(+v||0)));
  for(const [k] of names)if(typeof raw[k]==="number"&&Number.isFinite(raw[k])&&raw[k]!==z[k])out[k]=cl(raw[k],ZERO_MIN_KEYS.has(k)?0:-100,100);
  if(raw.CV&&typeof raw.CV==="object"){
    const cv={};let any=false;
    for(const ch of ["m","r","g","b","l"]){
      const pts=raw.CV[ch];
      if(Array.isArray(pts)&&pts.length>=2&&pts.every(p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]))){
        const sorted=pts.map(([x,y])=>[+Math.max(0,Math.min(1,x)).toFixed(3),+Math.max(0,Math.min(1,y)).toFixed(3)]).sort((a,b)=>a[0]-b[0]);
        const clean=[];for(const pt of sorted)if(!clean.length||pt[0]-clean[clean.length-1][0]>=.01)clean.push(pt);
        if(clean.length>=2&&JSON.stringify(clean)!==JSON.stringify(z.CV[ch])){cv[ch]=clean;any=true}
      }
    }
    if(any)out.CV={...z.CV,...cv};
  }
  if(raw.CG&&typeof raw.CG==="object"){
    const cg={s:[0,0,0],m:[0,0,0],h:[0,0,0],g:[0,0,0],bl:50,ba:0};let any=false;
    for(const k of ["s","m","h","g"])if(Array.isArray(raw.CG[k])&&raw.CG[k].length===3){
      cg[k]=[cl(raw.CG[k][0],0,360),cl(raw.CG[k][1],0,100),cl(raw.CG[k][2],-100,100)];
      if(cg[k].some(v=>v!==0))any=true;
    }
    if(Number.isFinite(raw.CG.bl)){cg.bl=cl(raw.CG.bl,0,100);if(cg.bl!==50)any=true}
    if(Number.isFinite(raw.CG.ba)){cg.ba=cl(raw.CG.ba,-100,100);if(cg.ba!==0)any=true}
    if(any)out.CG=cg;
  }
  return Object.keys(out).length?out:null;
};
looks=looks.map(sanitizeLook).filter(Boolean).slice(0,100);
renderPresetStrip();
const sanitizeMaskShape=q=>{
  if(!q||typeof q!=="object")return null;
  const num=(v,d)=>Number.isFinite(v)?v:d;
  const t=Math.max(0,Math.min(7,Math.round(num(q.t,0))));
  const p=Array.isArray(q.p)&&q.p.length===4&&q.p.every(Number.isFinite)?q.p:[.5,.5,.8,.5];
  const v=Array.isArray(q.v)&&q.v.length===3&&q.v.every(Number.isFinite)?q.v:null;
  const pts=Array.isArray(q.pts)?q.pts.filter(pt=>Array.isArray(pt)&&pt.length>=2&&Number.isFinite(pt[0])&&Number.isFinite(pt[1])).slice(0,4000):[];
  return {...q,t,p,v,pts,fe:Math.max(0,Math.min(100,Math.round(num(q.fe,50)))),aid:0};
};
const sanitizeState=raw=>{
  const z=zero();if(!raw||typeof raw!=="object")return z;
  const cl=(v,lo,hi,d)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,Math.round(v))):d;
  for(const [k] of names)if(Number.isFinite(raw[k]))z[k]=cl(raw[k],ZERO_MIN_KEYS.has(k)?0:-100,100,z[k]);
  z.r=cl(raw.r,0,3,0)%4;z.f=raw.f?1:0;z.a=cl(raw.a,0,9,0);z.FS=cl(raw.FS,0,7,0);z.DM=cl(raw.DM,0,5,0);
  if(Array.isArray(raw.DP)&&raw.DP.length===2&&raw.DP.every(Number.isFinite))z.DP=[raw.DP[0],raw.DP[1]];
  if(Array.isArray(raw.CR)&&raw.CR.length===4&&raw.CR.every(Number.isFinite)){
    const x=Math.max(0,Math.min(.95,raw.CR[0])),y=Math.max(0,Math.min(.95,raw.CR[1]));
    const w=Math.max(.05,Math.min(1-x,raw.CR[2])),h=Math.max(.05,Math.min(1-y,raw.CR[3]));z.CR=[x,y,w,h];
  }
  if(Array.isArray(raw.H))z.H=raw.H.filter(s=>Array.isArray(s)&&s.length===3&&s.every(Number.isFinite)).slice(0,40);
  if(Array.isArray(raw.M))z.M=raw.M.slice(0,3).map(m=>{
    const sh=sanitizeMaskShape(m);if(!sh)return null;
    const parts=Array.isArray(m.parts)?m.parts.slice(0,8).map(q=>{const sq=sanitizeMaskShape(q);return sq?{...sq,op:["add","sub","int"].includes(q.op)?q.op:"add"}:null}).filter(Boolean):[];
    return {...sh,inv:!!m.inv,off:!!m.off,ex:cl(m.ex,-100,100,0),co:cl(m.co,-100,100,0),sa:cl(m.sa,-100,100,0),wa:cl(m.wa,-100,100,0),hi:cl(m.hi,-100,100,0),sh:cl(m.sh,-100,100,0),ti:cl(m.ti,-100,100,0),am:cl(m.am,0,100,100),parts};
  }).filter(Boolean);
  const lk=sanitizeLook({CV:raw.CV,CG:raw.CG});if(lk?.CV)z.CV=lk.CV;if(lk?.CG)z.CG=lk.CG;
  return z;
};
const packLook=p=>{
  const clean=sanitizeLook(p);if(!clean)return "";
  const bytes=new TextEncoder().encode(JSON.stringify(clean));
  let bin="";for(let i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
};
const unpackLook=code=>{
  try{
    const b64=code.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(code.length/4)*4,"=");
    const bin=atob(b64),bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));
    return sanitizeLook(JSON.parse(new TextDecoder().decode(bytes)));
  }catch{return null}
};
let pendingLook=null;
const checkHashLook=()=>{
  const m=location.hash.match(/^#look=([A-Za-z0-9\-_]+)$/);if(!m)return;
  const lk=unpackLook(m[1]);
  try{history.replaceState(null,"",location.pathname+location.search)}catch{}
  if(!lk){toast("Invalid shared look link");return}
  if(image){applyLook(lk,"Shared look");toast("Shared look applied — adjust Intensity")}
  else{pendingLook=lk;toast("Shared look ready — open a photo")}
};
addEventListener("hashchange",checkHashLook);
button("presets","Share look",async()=>{
  if(!image){toast("Open a photo first");return}
  const code=packLook(lookOf(state));if(!code){toast("Make an edit before sharing");return}
  const url=`${location.origin}${location.pathname}#look=${code}`;
  if(navigator.share){try{await navigator.share({title:"MAYAGO Look",url});return}catch(err){if(err.name==="AbortError")return}}
  try{await navigator.clipboard.writeText(url);toast("Look link copied")}
  catch{prompt("Copy this look link:",url)}
});
button("presets","Export JSON",()=>{
  const data=looks.length?looks:(image?[lookOf(state)]:[]);
  if(!data.length){toast("Save a look or edit a photo first");return}
  const blob=new Blob([JSON.stringify({app:"MAYAGO",version:1,looks:data},null,2)],{type:"application/json"});
  const a=document.createElement("a"),u=URL.createObjectURL(blob);a.href=u;a.download="mayago-looks.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);
  toast(`Exported ${data.length} look${data.length>1?"s":""}`);
});
const importInput=document.createElement("input");importInput.type="file";importInput.accept="application/json,.json";importInput.hidden=true;document.body.append(importInput);
button("presets","Import JSON",()=>importInput.click());
importInput.onchange=async ev=>{
  const f=ev.target.files[0];ev.target.value="";if(!f)return;
  if(f.size>262144){toast("Looks file too large (max 256 KB)");return}
  try{
    const parsed=JSON.parse(await f.text());
    const arr=(Array.isArray(parsed)?parsed:Array.isArray(parsed?.looks)?parsed.looks:[parsed]).slice(0,50);
    let added=0;
    for(const item of arr){if(looks.length>=100)break;const clean=sanitizeLook(item);if(clean){looks.push(clean);addLook(clean,looks.length-1);added++}}
    if(!added)throw new Error("empty");
    if(!saveLooks()){toast("Storage full — some looks couldn’t be saved");return}
    toast(`Imported ${added} look${added>1?"s":""}`);
  }catch{toast("Could not read looks JSON")}
};
const cmInput=document.createElement("input");cmInput.type="file";cmInput.accept="image/*";cmInput.hidden=true;document.body.append(cmInput);
button("presets","◎ Color match",()=>{if(!image){toast("Open a photo first");return}cmInput.click()});
cmInput.onchange=async ev=>{
  const f=ev.target.files[0];ev.target.value="";if(!f||!image)return;
  const myEpoch=sessionEpoch,url=URL.createObjectURL(f),ref=new Image();
  try{
    ref.src=url;await ref.decode();
    if(myEpoch!==sessionEpoch||!image)return;
    const rc=document.createElement("canvas");rc.width=rc.height=256;
    rc.getContext("2d",{willReadFrequently:true}).drawImage(ref,0,0,256,256);
    const {analyzeColorMatch}=await loadAiMod();
    if(myEpoch!==sessionEpoch||!image)return;
    const look=analyzeColorMatch(base,rc);
    applyLook(look,"Color match");
    toast(`Color matched ${f.name.slice(0,24)} — adjust Intensity`);
  }catch{if(myEpoch===sessionEpoch)toast("Could not read reference image")}
  finally{URL.revokeObjectURL(url)}
};
let versions=0;
button("presets","Save version",()=>{if(!image)return;const v=clone(state);button("presets","Version "+(++versions),()=>{clearLook();edit(clone(v))})});
const track=(id,...c)=>$(id).style.backgroundImage=`linear-gradient(90deg,${c.join()})`;
const hues=[0,30,55,120,180,225,285],hsl=(h,s=80,l=55)=>`hsl(${h} ${s}% ${l}%)`;
hues.forEach((h,i)=>{
  mix.children[i].style.setProperty("--dot",hsl(h));mix.children[i].setAttribute("aria-label",colors[i]);
  track("H"+i,hsl(h-30),hsl(h),hsl(h+30));track("S"+i,hsl(h,0),hsl(h,100));track("L"+i,hsl(h,70,12),hsl(h),hsl(h,90,90));
});
for(const k of ["e","c","h","d","w","b","m"])track(k,"#111","#eee");
track("t","#3b82f6","#ddd","#f5b301");track("n","#22a559","#ddd","#d946bf");
track("s","#888","#ddd","#e5484d");track("u","#888","#8ab4d8","#f76b15","#e5484d");
const target=document.createElement("button");target.textContent="◎ Adjust on photo";
const targetBar=document.createElement("div");targetBar.className="bar";targetBar.append(target);mix.after(targetBar);
let targeting=false,grab=null;
target.onclick=()=>{targeting=!targeting;target.setAttribute("aria-pressed",targeting)};
canvas.addEventListener("pointerdown",ev=>{
  if(!ev.isPrimary)return;
  if(!targeting||mix.closest(".card").hidden)return;
  ev.stopImmediatePropagation();
  const q=canvas.getBoundingClientRect(),p=new Uint8Array(4);
  gl.readPixels((ev.clientX-q.left)/q.width*canvas.width,(1-(ev.clientY-q.top)/q.height)*canvas.height,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
  const [R,G,B]=p,max=Math.max(R,G,B),d=max-Math.min(R,G,B);if(d<20)return;
  const h=(60*(max===R?(G-B)/d:max===G?(B-R)/d+2:(R-G)/d+4)+360)%360;
  const gap=x=>Math.min(Math.abs(h-x),360-Math.abs(h-x)),i=hues.reduce((best,x,j)=>gap(x)<gap(hues[best])?j:best,0);
  pickColor(i);canvas.setPointerCapture(ev.pointerId);grab={key:"S"+i,y:ev.clientY,from:state["S"+i]};
},true);
canvas.addEventListener("pointermove",ev=>{
  if(!grab)return;
  state[grab.key]=Math.round(Math.max(-100,Math.min(100,grab.from+grab.y-ev.clientY)));
  $(grab.key).value=$(grab.key+"o").value=state[grab.key];scheduleRender();
});
const drop=()=>{if(grab){grab=null;push()}};
canvas.addEventListener("pointerup",drop);canvas.addEventListener("pointercancel",drop);
const creative=["DU","GL","LK","TS","PX","FR","DR","RX","MB","MA","FL"];
card("Creative",...rows(creative));creative.forEach(k=>$(k).min=0);
track("DU","#2a1760","#ffc761");track("LK","#222","#ff7a2a");track("RX","#3e2723","#e6a564");track("DR","#111","#64748b");track("MA","#38bdf8","#f2b93b","#ec4899");track("FL","#18181b","#dbeafe","#f5f5f4");
let sel=0,overlay=true,drag=null,addingMask=false;

const layersSec=el("div","");layersSec.id="mask-layers-sec";
const layerHdr=el("div","mask-hdr",layersSec);
const layerLbl=el("span","mask-lbl",layerHdr);layerLbl.textContent="MASKS";
const newMaskBtn=el("button","",layerHdr);newMaskBtn.id="mask-new-btn";newMaskBtn.textContent="+ New";
const chips=el("div","bar",layersSec);chips.id="mask-chips";
const addWrap=el("div","");addWrap.id="mask-add-wrap";
const addLbl=el("span","mask-lbl",addWrap);addLbl.textContent="ADD MASK";
const add=el("div","bar scroll",addWrap);
const ctl=el("div","");ctl.id="mask-ctl";
const hint=el("p","");hint.id="mask-hint";
let op=null,erasing=false;
const maskIcons={
  0:"M4 4h16v16H4zM4 12h16",
  1:"M12 12m-7 0a7 7 0 1014 0a7 7 0 10-14 0",
  2:"M14 4l6 6-9 9H5v-6z",
  3:"M12 3s7 7 7 11a7 7 0 01-14 0c0-4 7-11 7-11z",
  4:"M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2",
  5:"M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M12 12m-3 0a3 3 0 106 0a3 3 0 10-6 0",
  6:"M6 16h12a3.5 3.5 0 000-7 5 5 0 00-9.6-1A3.5 3.5 0 006 16z",
  7:"M12 8a3 3 0 100-6 3 3 0 000 6zM5 20a7 7 0 0114 0"
};
const active=()=>{const m=state.M[sel];return m&&m.parts.length?m.parts[m.parts.length-1]:m};
const setPart=change=>{const m=state.M[sel];if(!m.parts.length)return setMask(change);setMask({parts:m.parts.map((q,i)=>i===m.parts.length-1?{...q,...change}:q)})};
const kinds=["Linear","Radial","Brush","Color","Brightness","Subject","Sky","AI Person"];
const tips=["Drag on the photo from strong to faded.","Drag out from the center.","Paint on the photo.","Tap the color to select.","Tap the brightness to select.","On-device AI foreground subject.","Horizon + color + depth sky mask.","On-device AI portrait mask."];
const setMask=change=>{state.M=state.M.map((m,i)=>i===sel?{...m,...change}:m)};
const tap=(parent,label,run)=>{const b=el("button","",parent);b.textContent=label;b.onclick=run;return b};
newMaskBtn.onclick=()=>{if(!image)return;if(state.M.length>=3&&!addingMask&&!op){toast("Maximum 3 masks");return}addingMask=!addingMask;if(!addingMask)op=null;maskUI()};
function depthSubjectMask(){
  if(!depthData||depthGeo!==geo.slice(geo.indexOf(",")))return null;
  let sum=0;const vals=Array.from(depthData).sort((a,b)=>a-b);
  const thr=Math.max(.42,vals[Math.floor(vals.length*.58)]);
  const out=new Float32Array(65536);let cov=0;
  for(let i=0;i<65536;i++){const v=smooth((depthData[i]-thr+.06)/.14);out[i]=v;if(v>.35)cov++;sum+=v}
  return cov>655&&sum>400?out:null;
}
async function addAIMask(kind){
  if(!image||aiBusy)return;
  if(!op&&state.M.length>=3){toast("Maximum 3 masks");return}
  const isPerson=kind===7,isSky=kind===6,label=isPerson?"AI Person":isSky?"AI Sky":"AI Subject";
  aiBusy=true;if(!isSky)toast(`Preparing ${label} mask…`);
  let data=null,aid=++aiSeq;
  const myEpoch=sessionEpoch,gkey=geo.slice(geo.indexOf(",")),curDepth=aiPrefs.useDepth&&depthData&&depthGeo===gkey?depthData:null;
  try{
    const mod=await loadAiMod();
    if(isSky){
      data=mod.segmentSky(base,curDepth,{edgeRefine:aiPrefs.edgeRefine,useDepth:aiPrefs.useDepth});
      if(myEpoch!==sessionEpoch||!image)return;
      aiMasks.set(gkey+":"+aid,data);
      toast(curDepth?"Sky mask added (depth-refined)":aiPrefs.edgeRefine?"Sky mask added (edge-refined)":"Sky mask added");
    }else{
      data=isPerson
        ?await mod.segmentPerson(base,t=>toast(t),{delegate:aiPrefs.delegate,edgeRefine:aiPrefs.edgeRefine})
        :await mod.segmentSubject(base,t=>toast(t),{delegate:aiPrefs.delegate,edgeRefine:aiPrefs.edgeRefine});
      if(myEpoch!==sessionEpoch||!image)return;
      refreshAiStatus();
      if(data){aiMasks.set(gkey+":"+aid,data);toast(`${label} mask added`)}
      else if(!isPerson){
        data=curDepth?depthSubjectMask():null;
        if(data){aiMasks.set(gkey+":"+aid,data);toast("Subject selected from AI Depth")}
        else{aid=0;toast("No clear object found — try AI Person or Brush")}
      }else aid=0;
    }
  }catch{
    if(!isPerson&&!isSky){const dm=curDepth?depthSubjectMask():null;if(dm){data=dm;aiMasks.set(gkey+":"+aid,data);toast("Offline — used AI Depth for Subject")}else{aid=0;toast("AI Subject needs internet first time — try Brush")}}
    else{aid=0;toast(isSky?"Using standard Sky mask":"AI needs internet first time — using standard mask")}
  }finally{aiBusy=false}
  if(myEpoch!==sessionEpoch||!image)return;
  addingMask=false;
  const t=isSky?6:data?kind:5,shape={t,p:[.5,.5,.8,.5],v:null,pts:[],fe:isPerson?25:isSky?20:30,aid};
  if(op&&state.M[sel]){setMask({parts:[...state.M[sel].parts,{...shape,op}]});op=null;overlay=true;push();return}
  sel=state.M.length;overlay=true;
  edit({M:[...state.M,{...shape,inv:false,ex:30,co:0,sa:0,wa:0,hi:0,sh:0,ti:0,am:100,off:false,parts:[]}]});
}
[7,5,6,2,0,1,3,4].forEach(t=>{const k=kinds[t];tap(add,(t>=5?"✦ ":"+ ")+k,()=>{
  if(!image)return;
  if(t>=5){addAIMask(t);return}
  addingMask=false;
  const shape={t,p:t===0?[.5,.1,.5,.7]:[.5,.5,.8,.5],v:null,pts:[],fe:50};
  if(op&&state.M[sel]){setMask({parts:[...state.M[sel].parts,{...shape,op}]});op=null;overlay=true;push();return}
  if(state.M.length>=3){toast("Maximum 3 masks");return}
  sel=state.M.length;overlay=true;
  edit({M:[...state.M,{t,p:t===0?[.5,.1,.5,.7]:[.5,.5,.8,.5],v:null,pts:[],inv:false,ex:30,co:0,sa:0,wa:0,hi:0,sh:0,ti:0,am:100,off:false,parts:[],fe:50}]});
})});
const brushRing=el("div","",stageEl);brushRing.id="brush-ring";brushRing.hidden=true;
let brushRingTimer=0;
function showBrushRing(x,y,fe,autoHide){
  const m=active();if(!image||!m||m.t!==2||maskBox.closest(".card").hidden){brushRing.hidden=true;return}
  const d=Math.max(8,(.03+fe/100*.07)*Math.min(canvas.offsetWidth,canvas.offsetHeight)*2*Z);
  const stop=Math.max(0,Math.round((.95-fe/100)*100));
  brushRing.classList.toggle("erase",erasing);
  Object.assign(brushRing.style,{left:x+"px",top:y+"px",width:d+"px",height:d+"px",background:erasing?"rgba(14,14,16,.28)":`radial-gradient(circle,rgba(255,60,70,.38) ${stop}%,rgba(255,60,70,0) 100%)`});
  brushRing.hidden=false;clearTimeout(brushRingTimer);
  if(autoHide)brushRingTimer=setTimeout(()=>brushRing.hidden=true,500);
}
const sliders=[["ex","Exposure",-100,0],["co","Contrast",-100,0],["sa","Saturation",-100,0],["wa","Warmth",-100,0],["ti","Tint",-100,0],["hi","Highlights",-100,0],["sh","Shadows",-100,0],["am","Mask amount",0,100],["fe","Softness / size",0,50]].map(([k,label,min,def])=>{
  const row=el("label","row",ctl);el("span","",row).textContent=label;
  const input=el("input","",row);input.type="range";input.min=min;input.max=100;input.dataset.def=def;const out=el("output","",row);
  input.oninput=()=>{(k==="fe"?setPart:setMask)({[k]:+input.value});out.value=input.value;if(k==="fe"&&active()?.t===2){const b=cvBox();showBrushRing(b.l+b.w/2,b.t+b.h/2,+input.value,false)}scheduleRender()};
  input.onchange=()=>{if(k==="fe"){const b=cvBox();showBrushRing(b.l+b.w/2,b.t+b.h/2,+input.value,true)}push()};
  return [k,input,out];
});
const combine=el("div","bar scroll");ctl.prepend(combine);
for(const [k,label] of [["add","+ Add"],["sub","− Subtract"],["int","∩ Intersect"]])tap(combine,label,()=>{op=op===k?null:k;addingMask=!!op;maskUI()}).dataset.op=k;
const tools=el("div","bar scroll",ctl);
const eraseBtn=tap(tools,"Erase",()=>{erasing=!erasing;maskUI()});eraseBtn.hidden=true;eraseBtn.setAttribute("aria-pressed","false");
const ovBtn=tap(tools,"Overlay",()=>{overlay=!overlay;maskUI();render()});
tap(tools,"Invert",()=>{setMask({inv:!state.M[sel].inv});push()});
const hideBtn=tap(tools,"Hide",()=>{setMask({off:!state.M[sel].off});push()});
tap(tools,"Copy",()=>{if(state.M.length>=3){toast("Maximum 3 masks");return}const copy=clone(state.M[sel]);sel=state.M.length;edit({M:[...state.M,copy]})});
tap(tools,"Delete",()=>{const M=state.M.filter((_,i)=>i!==sel);sel=Math.max(0,sel-1);if(!M.length)addingMask=true;edit({M})});
const maskBox=el("div");maskBox.id="mask-box";maskBox.append(layersSec,addWrap,hint,ctl);
card("Masking",maskBox);
function maskUI(){
  sel=Math.min(sel,Math.max(0,state.M.length-1));const m=state.M[sel],isBrush=!!(m&&active().t===2);
  if(!isBrush)erasing=false;
  eraseBtn.hidden=!isBrush;eraseBtn.setAttribute("aria-pressed",erasing);
  ovBtn.setAttribute("aria-pressed",overlay);
  hideBtn.textContent=m?.off?"Show":"Hide";hideBtn.setAttribute("aria-pressed",!!m?.off);
  layerLbl.textContent=state.M.length?`MASKS · ${state.M.length}/3`:"MASKS";
  layersSec.hidden=!state.M.length;
  const showAdd=!state.M.length||addingMask||!!op;
  addWrap.hidden=!showAdd;
  addLbl.textContent=op?`${{add:"ADD TO",sub:"SUBTRACT FROM",int:"INTERSECT WITH"}[op]} MASK ${sel+1}`:"ADD MASK";
  newMaskBtn.hidden=state.M.length>=3&&!showAdd;
  newMaskBtn.textContent=addingMask||op?"Close":"+ New";
  newMaskBtn.setAttribute("aria-pressed",addingMask||!!op);
  chips.innerHTML="";state.M.forEach((x,i)=>{
    const b=tap(chips,"",()=>{sel=i;op=null;addingMask=false;maskUI();render()});
    b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${maskIcons[x.t]||maskIcons[5]}"/></svg><span>${i+1}. ${kinds[x.t]}</span>`;
    b.classList.toggle("is-off",!!x.off);
    b.setAttribute("aria-pressed",i===sel);
  });
  ctl.hidden=!m;for(const b of combine.children)b.setAttribute("aria-pressed",b.dataset.op===op);
  hint.textContent=op?"Choose a shape above to "+{add:"add",sub:"subtract",int:"intersect"}[op]+".":m?(isBrush&&erasing?"Drag on the photo to erase mask strokes.":(m.off?"Mask hidden. ":tips[active().t])):"";
  if(m)for(const [k,input,out] of sliders)input.value=out.value=k==="fe"?active().fe:m[k];
}
maskUI();
const mtex=document.createElement("canvas");mtex.width=mtex.height=256;let maskKey;
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
function weights(m){
  const out=part(m);
  for(const q of m.parts){const w=part(q);for(let i=0;i<65536;i++)out[i]=q.op==="add"?Math.max(out[i],w[i]):q.op==="sub"?out[i]*(1-w[i]):Math.min(out[i],w[i])}
  if(m.inv)for(let i=0;i<65536;i++)out[i]=1-out[i];
  return out;
}
function auto(m,px){
  const N=65536,hit=new Uint8Array(N);
  const d2=(i,j)=>{const a=i*4,b=j*4,dr=px[a]-px[b],dg=px[a+1]-px[b+1],db=px[a+2]-px[b+2];return dr*dr+dg*dg+db*db};
  const near=(i,f)=>{const X=i&255,Y=i>>8;if(X>0)f(i-1);if(X<255)f(i+1);if(Y>0)f(i-256);if(Y<255)f(i+256)};
  const fill=(seeds,ok)=>{const seen=new Uint8Array(N),q=new Int32Array(N);let qt=0;for(const i of seeds)if(!seen[i]&&ok(i,i)){seen[i]=1;q[qt++]=i}for(let k=0;k<qt;k++){const cur=q[k];near(cur,j=>{if(!seen[j]&&ok(j,cur)){seen[j]=1;q[qt++]=j}})}return q.subarray(0,qt)};
  if(m.t===6){
    const sky=i=>{const a=i*4,R=px[a],G=px[a+1],B=px[a+2],l=(R+G+B)/3;return (B>=R+8&&B>=G-12&&l>70)||(l>165&&Math.max(R,G,B)-Math.min(R,G,B)<45)};
    for(const i of fill([...Array(256).keys()],(j,from)=>sky(j)&&d2(j,from)<484))hit[i]=1;
  }else{
    const edge=[];for(let k=2;k<256;k+=8)edge.push(512+k,k*256+2,k*256+253);
    const cand=new Uint8Array(N);
    for(let i=0;i<N;i++){let best=1e9;for(const j of edge){const v=d2(i,j);if(v<best)best=v}const X=(i&255)/255-.5,Y=(i>>8)/255-.55;cand[i]=Math.sqrt(best)*(1.25-Math.hypot(X,Y))>34}
    const done=new Uint8Array(N);let top=new Int32Array(0),score=0;
    for(let i=0;i<N;i++){
      if(!cand[i]||done[i])continue;
      const list=fill([i],j=>cand[j]&&!done[j]);let v=0;
      for(let k=0;k<list.length;k++){const j=list[k];done[j]=1;v+=1.2-Math.hypot((j&255)/255-.5,(j>>8)/255-.5)}
      if(v>score){score=v;top=list.slice()}
    }
    for(let k=0;k<top.length;k++)hit[top[k]]=1;
  }
  let out=Float32Array.from(hit);
  for(let pass=0;pass<1+m.fe/25;pass++){const next=new Float32Array(N);for(let i=0;i<N;i++){let t=out[i],n=1;near(i,j=>{t+=out[j];n++});next[i]=t/n}out=next}
  return out;
}
const brushCv=el("canvas");brushCv.width=brushCv.height=256;
const brushCtx=brushCv.getContext("2d",{willReadFrequently:true});
let brushCache=null,stampCache={fe:-1,cv:el("canvas")};
function getBrushStamp(fe){
  if(stampCache.fe===fe)return stampCache.cv;
  stampCache.fe=fe;const c=stampCache.cv;c.width=c.height=64;
  const g=c.getContext("2d"),gr=g.createRadialGradient(32,32,0,32,32,32);
  gr.addColorStop(Math.max(0,.95-fe/100),"#fff");gr.addColorStop(1,"#fff0");
  g.clearRect(0,0,64,64);g.fillStyle=gr;g.beginPath();g.arc(32,32,32,0,7);g.fill();return c;
}
function part(m){
  const W=canvas.width,H=canvas.height,soft=.02+m.fe/100*.98;
  if(m.t>=5){if(m.aid){const hit=aiMasks.get(geo.slice(geo.indexOf(","))+":"+m.aid);if(hit)return hit}const px=getBasePx();if(m.t===7)return auto({...m,t:5},px);return auto(m,px)}
  if(m.t===2){
    const x=brushCtx,r=(.03+m.fe/100*.07)*Math.min(W,H),rx=Math.max(1,r/W*256),ry=Math.max(1,r/H*256),st=getBrushStamp(m.fe),n=m.pts.length;
    if(brushCache&&brushCache.w===W&&brushCache.h===H&&brushCache.fe===m.fe&&n>brushCache.n&&brushCache.n>0&&m.pts[0]===brushCache.first&&m.pts[brushCache.n-1]===brushCache.last){
      for(let k=brushCache.n;k<n;k++){
        const [u,v,er]=m.pts[k],cx=u*256,cy=v*256;
        x.globalCompositeOperation=er?"destination-out":"source-over";
        x.drawImage(st,cx-rx,cy-ry,rx*2,ry*2);
        const x0=Math.max(0,Math.floor(cx-rx)-1),y0=Math.max(0,Math.floor(cy-ry)-1),x1=Math.min(256,Math.ceil(cx+rx)+1),y1=Math.min(256,Math.ceil(cy+ry)+1);
        const bw=x1-x0,bh=y1-y0;if(bw<=0||bh<=0)continue;
        const d=x.getImageData(x0,y0,bw,bh).data,out=brushCache.out;
        for(let yy=0;yy<bh;yy++){const row=(y0+yy)*256+x0;for(let xx=0;xx<bw;xx++)out[row+xx]=d[(yy*bw+xx)*4+3]/255}
      }
      brushCache.n=n;brushCache.last=m.pts[n-1];return brushCache.out;
    }
    const out=new Float32Array(65536);
    x.globalCompositeOperation="source-over";x.clearRect(0,0,256,256);
    for(const [u,v,er] of m.pts){x.globalCompositeOperation=er?"destination-out":"source-over";x.drawImage(st,u*256-rx,v*256-ry,rx*2,ry*2)}
    x.globalCompositeOperation="source-over";
    const d=x.getImageData(0,0,256,256).data;for(let i=0;i<65536;i++)out[i]=d[i*4+3]/255;
    brushCache=n?{w:W,h:H,fe:m.fe,n,first:m.pts[0],last:m.pts[n-1],out}:null;
    return out;
  }
  const out=new Float32Array(65536);
  const px=m.t>2&&m.v?getBasePx():null;
  const [x0,y0,x1,y1]=m.p,ax=x0*W,ay=y0*H,dx=x1*W-ax,dy=y1*H-ay,len=dx*dx+dy*dy||1,rad=Math.sqrt(len);
  for(let i=0;i<65536;i++){
    const X=(i%256+.5)/256*W,Y=((i>>8)+.5)/256*H;
    if(m.t===0)out[i]=1-smooth(((X-ax)*dx+(Y-ay)*dy)/len);
    else if(m.t===1)out[i]=1-smooth((Math.hypot(X-ax,Y-ay)/rad-(1-soft))/soft);
    else if(px){
      const R=px[i*4],G=px[i*4+1],B=px[i*4+2];
      const gap=m.t===3?Math.hypot(R-m.v[0],G-m.v[1],B-m.v[2])/255:Math.abs(.21*R+.72*G+.07*B-(.21*m.v[0]+.72*m.v[1]+.07*m.v[2]))/255;
      out[i]=1-smooth((gap-.08-soft*.2)/(.05+soft*.2));
    }
  }
  return out;
}
function maskSync(s){
  const key=geo+JSON.stringify(s.M.map(m=>[m.t,m.p,m.v,m.pts,m.inv,m.fe,m.parts,m.aid||0]));
  if(key!==maskKey){
    maskKey=key;const x=mtex.getContext("2d"),img=x.createImageData(256,256),w=s.M.map(weights);
    for(let i=0;i<65536;i++){for(let j=0;j<3;j++)img.data[i*4+j]=w[j]?w[j][i]*255:0;img.data[i*4+3]=255}
    x.putImageData(img,0,0);
    gl.activeTexture(gl.TEXTURE2);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mtex);gl.activeTexture(gl.TEXTURE0);
  }
  gl.uniform4fv(U.ma,[0,1,2].flatMap(i=>{const m=s.M[i];const a=m&&!m.off?m.am/100:0;return m?[m.ex/50*a,m.co/100*a,m.sa/100*a,m.wa/100*a]:[0,0,0,0]}));
  gl.uniform4fv(U.mb,[0,1,2].flatMap(i=>{const m=s.M[i],a=m&&!m.off?m.am/100:0;return m?[m.hi/100*a,m.sh/100*a,m.ti/100*a,0]:[0,0,0,0]}));
  const on=overlay&&!maskBox.closest(".card").hidden&&s===state;
  gl.uniform3f(U.ov,...[0,1,2].map(i=>+(on&&i===sel&&!!s.M[i])));
}
const maskSvg=document.createElementNS("http://www.w3.org/2000/svg","svg");maskSvg.id="mask-handles";maskSvg.style.display="none";stageEl.append(maskSvg);
let mhDrag=null;
function syncMaskHandles(){
  const m=active(),show=!!(image&&m&&(m.t===0||m.t===1)&&!maskBox.closest(".card").hidden&&!cropping&&!splitMode);
  maskSvg.style.display=show?"block":"none";
  if(!show){maskSvg.innerHTML="";return}
  const {l,t,w:W,h:H}=cvBox();if(!W||!H)return;
  Object.assign(maskSvg.style,{left:l+"px",top:t+"px",width:W+"px",height:H+"px"});
  maskSvg.setAttribute("viewBox",`0 0 ${W} ${H}`);
  const [bx0,by0,bx1,by1]=m.p;
  const [u0,v0]=invPerspUv(bx0,by0),[u1,v1]=invPerspUv(bx1,by1);
  const x0=u0*W,y0=v0*H,x1=u1*W,y1=v1*H;
  if(m.t===0){
    maskSvg.innerHTML=`<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="rgba(255,255,255,.75)" stroke-width="1.5" stroke-dasharray="5 4"/>`+
      `<circle cx="${x0}" cy="${y0}" r="7" fill="#f2b93b" stroke="#0e0e10" stroke-width="2"/>`+
      `<circle cx="${x1}" cy="${y1}" r="6" fill="#fff" stroke="#0e0e10" stroke-width="2"/>`+
      `<circle class="mh-hit" data-h="a" cx="${x0}" cy="${y0}" r="22" fill="transparent"/>`+
      `<circle class="mh-hit" data-h="b" cx="${x1}" cy="${y1}" r="22" fill="transparent"/>`;
  }else{
    const rx=Math.hypot((bx1-bx0)*canvas.width,(by1-by0)*canvas.height)/canvas.width*W;
    const ry=Math.hypot((bx1-bx0)*canvas.width,(by1-by0)*canvas.height)/canvas.height*H;
    const soft=.02+m.fe/100*.98,inS=Math.max(.05,1-soft);
    maskSvg.innerHTML=`<ellipse cx="${x0}" cy="${y0}" rx="${rx}" ry="${ry}" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="1.5" stroke-dasharray="5 4"/>`+
      `<ellipse cx="${x0}" cy="${y0}" rx="${rx*inS}" ry="${ry*inS}" fill="none" stroke="rgba(242,185,59,.6)" stroke-width="1"/>`+
      `<circle cx="${x0}" cy="${y0}" r="7" fill="#f2b93b" stroke="#0e0e10" stroke-width="2"/>`+
      `<circle cx="${x1}" cy="${y1}" r="6" fill="#fff" stroke="#0e0e10" stroke-width="2"/>`+
      `<circle class="mh-hit" data-h="c" cx="${x0}" cy="${y0}" r="22" fill="transparent"/>`+
      `<circle class="mh-hit" data-h="b" cx="${x1}" cy="${y1}" r="22" fill="transparent"/>`;
  }
}
maskSvg.addEventListener("pointerdown",ev=>{
  const h=ev.target.dataset?.h;const m=active();if(!h||!m)return;
  ev.stopPropagation();ev.preventDefault();maskSvg.setPointerCapture(ev.pointerId);
  mhDrag={h,p:[...m.p]};
});
maskSvg.addEventListener("pointermove",ev=>{
  if(!mhDrag)return;const m=active();if(!m)return;
  const [u,v]=at(ev),[x0,y0,x1,y1]=mhDrag.p;
  if(mhDrag.h==="a")setPart({p:[u,v,x1,y1]});
  else if(mhDrag.h==="b")setPart({p:[x0,y0,u,v]});
  else if(mhDrag.h==="c"){const dx=u-x0,dy=v-y0;setPart({p:[u,v,x1+dx,y1+dy]})}
  scheduleRender();
});
const mhDone=()=>{if(mhDrag){mhDrag=null;push()}};
maskSvg.addEventListener("pointerup",mhDone);maskSvg.addEventListener("pointercancel",mhDone);
const at=ev=>{const q=canvas.getBoundingClientRect();return perspUv((ev.clientX-q.left)/q.width,(ev.clientY-q.top)/q.height)};
canvas.addEventListener("pointerdown",ev=>{
  if(!ev.isPrimary)return;
  const m=active();if(!m||m.t>4||maskBox.closest(".card").hidden)return;
  ev.stopImmediatePropagation();canvas.setPointerCapture(ev.pointerId);
  const [u,v]=at(ev);drag={u,v};
  if(m.t<2)setPart({p:[u,v,u,v+.01]});
  else if(m.t===2){const s=stageEl.getBoundingClientRect();showBrushRing(ev.clientX-s.left,ev.clientY-s.top,m.fe,false);setPart({pts:[...m.pts,erasing?[u,v,1]:[u,v]]})}
  else{const d=baseCtx.getImageData(Math.min(255,u*256|0),Math.min(255,v*256|0),1,1).data;setPart({v:[d[0],d[1],d[2]]})}
  render();
},true);
canvas.addEventListener("pointermove",ev=>{
  const m=active();
  if(m?.t===2&&!maskBox.closest(".card").hidden&&(drag||ev.pointerType!=="touch")){const s=stageEl.getBoundingClientRect();showBrushRing(ev.clientX-s.left,ev.clientY-s.top,m.fe,false)}
  if(!drag)return;const [u,v]=at(ev);
  if(m.t<2)setPart({p:[drag.u,drag.v,u,v]});else if(m.t===2)setPart({pts:[...m.pts,erasing?[u,v,1]:[u,v]]});else return;
  scheduleRender();
});
const done=()=>{if(drag){drag=null;brushRing.hidden=true;push()}};
canvas.addEventListener("pointerup",done);canvas.addEventListener("pointercancel",done);
canvas.addEventListener("pointerleave",()=>{if(!drag)brushRing.hidden=true});
const mk2=el;
let chan="m",zone="s",point2=null,lastTap=0,wheelOn=false,lutKey;
const curveBox=mk2("div"),chBar=mk2("div","",curveBox),preBar=mk2("div","bar scroll",curveBox),cv=mk2("canvas","",stageEl);
chBar.id="chans";preBar.hidden=true;cv.id="tone";cv.hidden=true;
const chans={m:["RGB","#e8e8e8","#a0a0a0"],r:["Red","#f29085","#c9503f"],g:["Green","#7fd596","#479a5f"],b:["Blue","#7fa8f0","#2d63bd"],l:["Luminance","#e8e8e8","#a0a0a0"]},line=()=>[[0,0],[1,1]];
for(const k in chans){const b=mk2("button","",chBar);b.innerHTML=`<i style="background:${chans[k][2]}"></i><span>${chans[k][0]}</span>`;b.dataset.k=k;b.onclick=()=>{chan=k;toneUI()}}
[["Linear",line()],["Contrast",[[0,0],[.25,.18],[.75,.82],[1,1]]],["Fade",[[0,.12],[.3,.3],[1,.94]]],["Lift",[[0,0],[.5,.62],[1,1]]],["Deepen",[[0,0],[.5,.38],[1,1]]]].forEach(([label,p])=>{
  const b=mk2("button","",preBar);b.textContent=label;b.onclick=()=>{if(image)edit({CV:{...state.CV,[chan]:p}})}});
function curveFn(p=line()){
  const n=p.length,d=[],m=[];
  for(let i=0;i<n-1;i++)d[i]=(p[i+1][1]-p[i][1])/Math.max(1e-4,p[i+1][0]-p[i][0]);
  for(let i=0;i<n;i++)m[i]=i===0?d[0]:i===n-1?d[n-2]:d[i-1]*d[i]<=0?0:2/(1/d[i-1]+1/d[i]);
  return x=>{
    if(x<=p[0][0])return p[0][1];if(x>=p[n-1][0])return p[n-1][1];
    let i=0;while(x>p[i+1][0])i++;
    const h=Math.max(1e-4,p[i+1][0]-p[i][0]),t=(x-p[i][0])/h,t2=t*t,t3=t2*t;
    return Math.max(0,Math.min(1,(2*t3-3*t2+1)*p[i][1]+(t3-2*t2+t)*h*m[i]+(3*t2-2*t3)*p[i+1][1]+(t3-t2)*h*m[i+1]));
  };
}
const PAD=14,bins=document.createElement("canvas");bins.width=bins.height=128;
const spot=(ev,el)=>{const q=el.getBoundingClientRect();return [(ev.clientX-q.left)/q.width,(ev.clientY-q.top)/q.height]};
const clamp01=v=>Math.max(0,Math.min(1,v));
function histoPath(x,W,H){
  const t=bins.getContext("2d",{willReadFrequently:true});t.drawImage(canvas,0,0,128,128);
  const d=t.getImageData(0,0,128,128).data,n=new Float32Array(256);
  for(let i=0;i<d.length;i+=4){
    const v=chan==="r"?d[i]:chan==="g"?d[i+1]:chan==="b"?d[i+2]:Math.round(.21*d[i]+.72*d[i+1]+.07*d[i+2]);n[v]++}
  const smooth=Array.from(n,(_,i)=>(n[i-1]??n[i])*.25+n[i]*.5+(n[i+1]??n[i])*.25),max=Math.max(...smooth)||1;
  x.beginPath();x.moveTo(PAD,H-PAD);smooth.forEach((v,i)=>x.lineTo(PAD+i/255*(W-2*PAD),H-PAD-Math.sqrt(v/max)*(H-2*PAD)));x.lineTo(W-PAD,H-PAD);x.fill();
}
function drawTone(){
  if(cv.hidden||!image)return;
  const W=cv.clientWidth,H=cv.clientHeight,k=window.devicePixelRatio||1,bw=Math.round(W*k),bh=Math.round(H*k);
  if(!W||!H)return;
  if(cv.width!==bw||cv.height!==bh){cv.width=bw;cv.height=bh}
  const x=cv.getContext("2d");x.setTransform(k,0,0,k,0,0);x.clearRect(0,0,W,H);
  x.fillStyle=chans[chan][2]+"66";histoPath(x,W,H);
  const X=u=>PAD+u*(W-2*PAD),Y=v=>H-PAD-v*(H-2*PAD);
  x.strokeStyle="#ffffff80";x.lineWidth=1.5;x.beginPath();
  for(let i=0;i<=4;i++){x.moveTo(X(i/4),Y(0));x.lineTo(X(i/4),Y(1));x.moveTo(X(0),Y(i/4));x.lineTo(X(1),Y(i/4))}x.stroke();
  const p=state.CV[chan]||line(),f=curveFn(p);x.strokeStyle=chans[chan][1];x.lineWidth=2.5;x.beginPath();
  for(let i=0;i<=200;i++)x.lineTo(X(i/200),Y(f(i/200)));x.stroke();
  x.strokeStyle="#fff";x.lineWidth=1.5;for(const [u,v] of p){x.beginPath();x.arc(X(u),Y(v),9,0,7);x.stroke()}
}
const where=ev=>{const q=cv.getBoundingClientRect();return [clamp01((ev.clientX-q.left-PAD)/(q.width-2*PAD)),clamp01(1-(ev.clientY-q.top-PAD)/(q.height-2*PAD))]};
function movePoint(ev){
  const [u,v]=where(ev),pts=state.CV[chan].map(p=>[...p]),i=point2;
  const lo=i>0?pts[i-1][0]+.03:0,hi=i<pts.length-1?pts[i+1][0]-.03:1;
  pts[i]=[Math.max(lo,Math.min(hi,u)),v];
  state.CV={...state.CV,[chan]:pts};scheduleRender();drawTone();
}
cv.onpointerdown=ev=>{
  if(!image)return;cv.setPointerCapture(ev.pointerId);
  const [u,v]=where(ev),pts=state.CV[chan]||line();if(!state.CV[chan])state.CV={...state.CV,[chan]:pts};
  let i=pts.findIndex(p=>Math.hypot(p[0]-u,p[1]-v)<.08);
  if(i>0&&i<pts.length-1&&ev.timeStamp-lastTap<300){lastTap=0;edit({CV:{...state.CV,[chan]:pts.filter((_,j)=>j!==i)}});return}
  lastTap=ev.timeStamp;
  if(i<0){
    const near=pts.findIndex(p=>Math.abs(p[0]-u)<.04);
    if(near>=0)i=near;
    else{const next=[...pts,[u,v]].sort((a,b)=>a[0]-b[0]);i=next.findIndex(p=>p[0]===u);state.CV={...state.CV,[chan]:next}}
  }
  point2=i;movePoint(ev);
};
cv.onpointermove=ev=>{if(point2!==null)movePoint(ev)};
cv.onpointerup=cv.onpointercancel=()=>{if(point2!==null){point2=null;push()}};
card("Curves",curveBox);
const gradeBox=mk2("div"),zBar=mk2("div","bar",gradeBox),wheel=mk2("canvas","",gradeBox),info=mk2("p","",gradeBox);
wheel.id="wheel";wheel.width=wheel.height=300;wheel.style.cssText="display:block;width:170px;margin:8px auto 0;touch-action:none;border-radius:50%";
info.style.cssText="text-align:center;font-size:12px;color:var(--mute);margin:4px 0";
const zones={s:"Shadows",m:"Midtones",h:"Highlights",g:"Global"};
for(const k in zones){const b=mk2("button","",zBar);b.textContent=zones[k];b.dataset.k=k;b.onclick=()=>{zone=k;toneUI()}}
const gs=[["lum","Luminance",-100,0],["bl","Blending",0,50],["ba","Balance",-100,0]].map(([k,label,min,def])=>{
  const row=mk2("label","row",gradeBox);mk2("span","",row).textContent=label;
  const input=mk2("input","",row);input.type="range";input.min=min;input.max=100;input.dataset.def=def;const out=mk2("output","",row);
  input.oninput=()=>{const v=+input.value;out.value=v;state.CG=k==="lum"?{...state.CG,[zone]:[state.CG[zone][0],state.CG[zone][1],v]}:{...state.CG,[k]:v};scheduleRender()};
  input.onchange=push;return [k,input,out];
});
const wheelBg=document.createElement("canvas");wheelBg.width=wheelBg.height=300;
{const bx=wheelBg.getContext("2d"),c=bx.createConicGradient(0,150,150);for(let i=0;i<=6;i++)c.addColorStop(i/6,`hsl(${i*60} 90% 55%)`);bx.fillStyle=c;bx.beginPath();bx.arc(150,150,148,0,7);bx.fill();const g=bx.createRadialGradient(150,150,0,150,150,148);g.addColorStop(0,"#888");g.addColorStop(1,"#8880");bx.fillStyle=g;bx.fill()}
function drawWheel(){
  const x=wheel.getContext("2d");x.clearRect(0,0,300,300);x.drawImage(wheelBg,0,0);
  const [h,sat]=state.CG[zone],a=h*Math.PI/180,px=150+Math.cos(a)*sat*1.35,py=150+Math.sin(a)*sat*1.35;
  x.lineWidth=4;x.strokeStyle="#fff";x.beginPath();x.arc(px,py,13,0,7);x.stroke();
  info.textContent=`Hue ${Math.round(h)}°  ·  Saturation ${Math.round(sat)}. Double-tap to reset.`;
}
function moveWheel(ev){
  const [u,v]=spot(ev,wheel),dx=u-.5,dy=v-.5;
  const h=(Math.atan2(dy,dx)*180/Math.PI+360)%360,sat=Math.min(100,Math.hypot(dx,dy)*200);
  state.CG={...state.CG,[zone]:[h,sat,state.CG[zone][2]]};scheduleRender();drawWheel();
}
let lastWheel=0;
wheel.onpointerdown=ev=>{
  if(!image)return;
  if(ev.timeStamp-lastWheel<300){lastWheel=0;edit({CG:{...state.CG,[zone]:[0,0,state.CG[zone][2]]}});return}
  lastWheel=ev.timeStamp;wheelOn=true;wheel.setPointerCapture(ev.pointerId);moveWheel(ev);
};
wheel.onpointermove=ev=>{if(wheelOn)moveWheel(ev)};
wheel.onpointerup=wheel.onpointercancel=()=>{if(wheelOn){wheelOn=false;push()}};
card("Grading",gradeBox);
function toneUI(){
  for(const b of chBar.querySelectorAll("[data-k]"))b.setAttribute("aria-pressed",b.dataset.k===chan);
  for(const b of zBar.children)b.setAttribute("aria-pressed",b.dataset.k===zone);
  for(const [k,input,out] of gs)input.value=out.value=k==="lum"?state.CG[zone][2]:state.CG[k];
  drawTone();drawWheel();
}
function toneSync(s){
  const key=JSON.stringify(s.CV);
  if(key!==lutKey){
    lutKey=key;const f={};for(const k in chans)f[k]=curveFn(s.CV[k]);
    const d=new Uint8Array(1024);
    for(let i=0;i<256;i++){const v=f.m(i/255);d.set([f.r(v)*255+.5,f.g(v)*255+.5,f.b(v)*255+.5,f.l(i/255)*255+.5],i*4)}
    gl.activeTexture(gl.TEXTURE3);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,1,0,gl.RGBA,gl.UNSIGNED_BYTE,d);gl.activeTexture(gl.TEXTURE0);
  }
  gl.uniform4fv(U.cg,["s","m","h","g"].flatMap(k=>{
    const [h,sat,lum]=s.CG[k],c=[0,4,2].map(n=>Math.max(0,Math.min(1,Math.abs((h/60+n)%6-3)-1))),avg=(c[0]+c[1]+c[2])/3;
    return [...c.map(v=>(v-avg)*sat/100*.3),lum/100];
  }));
  gl.uniform2f(U.bb,s.CG.bl/100,s.CG.ba/100);
}
toneUI();
// crop icons
const sizes={"Original":[16,12],"1:1":[14,14],"4:5":[12,15],"16:9":[20,11],"4:3":[17,13],"3:4":[13,17],"3:2":[18,12],"2:3":[12,18],"9:16":[11,20],"5:4":[15,12]};
const chip=(b,label,inner)=>{b.innerHTML=inner+`<span>${label}</span>`;b.classList.add("chip")};
for(const b of $("crop").querySelectorAll("[data-a]")){const [w,h]=sizes[b.textContent];chip(b,b.textContent,`<i style="width:${w}px;height:${h}px"></i>`)}
// frames
const frameBar=document.createElement("div");frameBar.className="bar scroll";
[["None",""],["White","border:4px solid #fff"],["Black","border:4px solid #000;outline:1px solid #777"],["Polaroid","border:3px solid #fff;border-bottom-width:9px"],["Line","outline:1px solid #fff;outline-offset:-4px"],["Rounded","border-radius:8px"],["Film","border-block:5px dotted #fff"],["Gallery","border:3px solid #f8f7f4;border-bottom:10px solid #f8f7f4"]].forEach(([label,style],i)=>{
  const b=document.createElement("button");chip(b,label,`<i style="width:20px;height:24px;background:#555;${style}"></i>`);b.dataset.fs=i;b.onclick=()=>{if(image)edit({FS:i,FR:i?state.FR||35:0})};frameBar.append(b)});
const galleryRim=document.createElement("div");galleryRim.id="gallery-frame-rim";galleryRim.hidden=true;
const galleryBar=document.createElement("div");galleryBar.id="gallery-bar";galleryBar.hidden=true;
stageEl.append(galleryRim,galleryBar);
function exifText(){
  const cam=(curExif?.cam||wm.text?.trim()||"MAYAGO").toUpperCase();
  const specs=curExif?.specs||`${canvas.width} × ${canvas.height}`;
  return {cam,specs};
}
function syncGalleryPreview(){
  const on=!!image&&state.FS===7&&!cropping;
  galleryRim.hidden=galleryBar.hidden=!on;if(!on)return;
  const {l,t,w:W,h:H}=cvBox();
  const fw=Math.max(4,Math.round(Math.min(W,H)*(.018+state.FR/100*.04))),bot=Math.max(26,Math.round(fw*3.4));
  const {cam,specs}=exifText();
  Object.assign(galleryRim.style,{left:l+"px",top:t+"px",width:W+"px",height:H+"px",borderWidth:`${fw}px ${fw}px ${bot}px ${fw}px`});
  Object.assign(galleryBar.style,{left:(l+fw)+"px",top:(t+H-bot)+"px",width:Math.max(0,W-fw*2)+"px",height:bot+"px"});
  galleryBar.innerHTML="<strong></strong><span></span>";
  galleryBar.firstChild.textContent=cam;galleryBar.lastChild.textContent=specs;
}
card("Frames",frameBar,...rows(["FR"]));
// double exposure
const dblBox=document.createElement("div"),modeBar=document.createElement("div"),pickSecond=document.createElement("label");
modeBar.className="bar scroll";pickSecond.className="pick second";pickSecond.innerHTML='+ Second photo<input type="file" accept="image/*" hidden>';
let second=null,dp=null;
["Screen","Lighten","Multiply","Overlay","Darken","Add"].forEach((label,i)=>{const b=document.createElement("button");b.textContent=label;b.dataset.dm=i;b.onclick=()=>{if(second)edit({DM:i})};modeBar.append(b)});
let dblTex=gl.createTexture();
pickSecond.querySelector("input").onchange=async ev=>{
  const f=ev.target.files[0];ev.target.value="";if(!f||!image)return;
  const myEpoch=sessionEpoch,img=new Image(),url=URL.createObjectURL(f);img.src=url;
  try{await img.decode()}catch{URL.revokeObjectURL(url);if(myEpoch===sessionEpoch)$("msg").textContent="That file couldn’t be opened.";return}
  URL.revokeObjectURL(url);if(myEpoch!==sessionEpoch||!image)return;
  const k=Math.min(1,2048/Math.max(img.width,img.height)),c=document.createElement("canvas");c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,dblTex);texParams();
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.activeTexture(gl.TEXTURE0);
  second=c;edit({DX:60,DS:0,DP:[0,0]});render();
};
const tip=document.createElement("p");tip.textContent="Drag on the photo to move the second one.";tip.style.cssText="font-size:12px;color:var(--mute);margin:4px 0";
dblBox.append(pickSecond,modeBar,tip);card("Double",dblBox,...rows(["DX","DS"]));$("DX").min=0;
function extraSync(s){
  gl.uniform1f(U.FS,s.FS===7?0:s.FS||(s.FR>0?1:0));gl.uniform1f(U.DM,s.DM);
  if(!second){gl.uniform1f(U.DX,0);return}
  const a=canvas.width/canvas.height,b=second.width/second.height,z=Math.pow(2,s.DS/100);
  gl.uniform2f(U.dsc,(a>b?1:a/b)/z,(a>b?b/a:1)/z);gl.uniform2f(U.dof,s.DP[0],s.DP[1]);
}
function extraUI(){
  for(const b of frameBar.children)b.setAttribute("aria-pressed",+b.dataset.fs===state.FS);
  for(const b of modeBar.children)b.setAttribute("aria-pressed",!!second&&+b.dataset.dm===state.DM);
}
canvas.addEventListener("pointerdown",ev=>{
  if(!ev.isPrimary||!second||dblBox.closest(".card").hidden)return;
  ev.stopImmediatePropagation();canvas.setPointerCapture(ev.pointerId);dp={x:ev.clientX,y:ev.clientY,from:state.DP};
},true);
canvas.addEventListener("pointermove",ev=>{
  if(!dp)return;const q=canvas.getBoundingClientRect(),z=Math.pow(2,state.DS/100);
  state.DP=[dp.from[0]-(ev.clientX-dp.x)/q.width/z,dp.from[1]-(ev.clientY-dp.y)/q.height/z];scheduleRender();
});
for(const type of ["pointerup","pointercancel"])canvas.addEventListener(type,()=>{if(dp){dp=null;push()}});
const mkp=(tag,parent,text)=>el(tag,"",parent,text);
// free crop
const box=mkp("div",stageEl);box.id="crop-box";box.hidden=true;
mkp("span",box).className="grid";
for(const c of ["tl","tr","bl","br"])mkp("b",box).className=c;
const freeBtn=mkp("button",null,"Free crop");$("crop").prepend(freeBtn);
let rect=[0,0,1,1],held=null;
function placeBox(){const {l,t,w,h}=cvBox();
  Object.assign(box.style,{left:l+rect[0]*w+"px",top:t+rect[1]*h+"px",width:rect[2]*w+"px",height:rect[3]*h+"px"})}
function setCropping(on,apply){
  if(on===cropping||!image)return;cropping=on;box.hidden=!on;freeBtn.textContent=on?"✓ Apply crop":"Free crop";document.body.classList.toggle("cropping",on);
  if(on){rect=[...state.CR];Z=1;X=Y=0;place();render();requestAnimationFrame(()=>{if(cropping)placeBox()})}
  else if(apply)confirmClear({CR:rect,M:[],H:[]});else render();
}
freeBtn.onclick=()=>setCropping(!cropping,true);
box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);held={c:e.target.className,x:e.clientX,y:e.clientY,r:[...rect]}};
box.onpointermove=e=>{
  if(!held)return;const q=canvas.getBoundingClientRect(),dx=(e.clientX-held.x)/q.width,dy=(e.clientY-held.y)/q.height;
  let [x,y,w,h]=held.r,x2=x+w,y2=y+h;const lim=(v,a,b)=>Math.max(a,Math.min(b,v));
  if(!held.c){x=lim(x+dx,0,1-w);y=lim(y+dy,0,1-h);rect=[x,y,w,h]}
  else{if(held.c[1]==="l")x=lim(x+dx,0,x2-.1);else x2=lim(x2+dx,x+.1,1);if(held.c[0]==="t")y=lim(y+dy,0,y2-.1);else y2=lim(y2+dy,y+.1,1);rect=[x,y,x2-x,y2-y]}
  placeBox();
};
box.onpointerup=box.onpointercancel=()=>held=null;

// heal
const healBox=mkp("div"),healTip=mkp("p",healBox,"Tap a spot or blemish to remove it.");healTip.style.cssText="font-size:12px;color:var(--mute);margin:4px 0";
const healBar=mkp("div",healBox);healBar.className="bar";
mkp("button",healBar,"Remove last").onclick=()=>{if(state.H.length)edit({H:state.H.slice(0,-1)})};
mkp("button",healBar,"Clear all").onclick=()=>edit({H:[]});
const healRow=mkp("label",healBox);healRow.className="row";mkp("span",healRow,"Spot size");const healSize=mkp("input",healRow),healOut=mkp("output",healRow,"30");
const healRing=mkp("div",stageEl);healRing.id="heal-ring";healRing.hidden=true;
const healDia=()=>Math.max(6,(.008+healSize.value/100*.07)*Math.min(canvas.offsetWidth,canvas.offsetHeight)*2*Z);
const healActive=()=>image&&!healBox.closest(".card").hidden&&(document.body.classList.contains("open")||matchMedia("(min-width:900px)").matches);
healSize.type="range";healSize.min=5;healSize.max=100;healSize.value=30;healSize.setAttribute("aria-label","Spot heal size");
healSize.oninput=()=>{healOut.value=healSize.value;if(healActive()){const d=healDia(),b=cvBox();Object.assign(healRing.style,{left:b.l+b.w/2+"px",top:b.t+b.h/2+"px",width:d+"px",height:d+"px"});healRing.hidden=false}};
healSize.onchange=()=>healRing.hidden=true;
canvas.addEventListener("pointermove",e=>{
  if(!healActive()||e.pointerType==="touch")return;
  const s=stageEl.getBoundingClientRect(),d=healDia();
  Object.assign(healRing.style,{left:e.clientX-s.left+"px",top:e.clientY-s.top+"px",width:d+"px",height:d+"px"});
  healRing.hidden=false;
});
canvas.addEventListener("pointerleave",()=>healRing.hidden=true);
card("Heal",healBox);
canvas.addEventListener("pointerdown",e=>{
  if(!e.isPrimary||!healActive())return;
  e.stopImmediatePropagation();
  const q=canvas.getBoundingClientRect(),[u,v]=perspUv((e.clientX-q.left)/q.width,(e.clientY-q.top)/q.height);
  const r=Math.max(3,(.008+healSize.value/100*.07)*Math.min(canvas.width,canvas.height));
  edit({H:[...state.H,[u,v,r/Math.min(canvas.width,canvas.height)]]});
},true);
// export
const exBox=mkp("div"),exInfo=mkp("p",null);exInfo.style.cssText="font-size:12px;color:var(--mute);margin:8px 0 0";
function optionChips(label,list,set,initial){const lbl=mkp("p",exBox,label);lbl.style.cssText="font-size:12px;margin:6px 0 2px;color:var(--sub)";const bar=mkp("div",exBox);bar.className="bar";
  list.forEach(([text,value])=>{const b=mkp("button",bar,text);b.setAttribute("aria-pressed",value===initial);b.onclick=()=>{set(value);[...bar.children].forEach(o=>o.setAttribute("aria-pressed",o===b))}});return [lbl,bar]}
const fmtExt=f=>f==="image/png"?"png":f==="image/webp"?"webp":"jpg";
const fmtName=f=>f==="image/png"?"PNG":f==="image/webp"?"WebP":"JPEG";
optionChips("Size (long edge)",[["Full",2560],["1600 px",1600],["1080 px",1080]],v=>{exportEdge=v;updateExInfo()},2560);
optionChips("Format",[["JPEG","image/jpeg"],["PNG","image/png"],["WebP","image/webp"]],v=>{exportFmt=v;const hideQ=v==="image/png";qLbl.hidden=qBar.hidden=hideQ;updateExInfo()},"image/jpeg");
const [qLbl,qBar]=optionChips("Quality",[["High",.95],["Medium",.85],["Small",.7]],v=>exportQuality=v,.95);
const exNameLbl=mkp("p",exBox,"Filename");exNameLbl.style.cssText="font-size:12px;margin:8px 0 3px;color:var(--sub)";
const exName=mkp("input",exBox);exName.id="ex-name";exName.type="text";exName.maxLength=64;exName.placeholder="mayago-edit";exName.setAttribute("aria-label","Export filename");exName.style.cssText="width:100%;min-height:38px;padding:8px 11px;border-radius:10px;background:var(--well);color:var(--ink);border:1px solid var(--hair);font:13px/1 inherit";
const updateExInfo=()=>{if(image&&fileInfo){const {cw,ch}=dims(exportEdge);exInfo.textContent=`${fileInfo} · export ${cw} × ${ch} ${fmtName(exportFmt)}`;exifPill.textContent=curExif?[curExif.cam,curExif.specs].filter(Boolean).join(" · "):""}};
const exifPill=mkp("p",exBox);exifPill.id="exif-pill";
exBox.append(exInfo);
const wm={on:false,text:"© MAYANKH GOGOI",pos:"br",size:32,opacity:65};
{const w=lsGet("mayago_wm",null);if(w&&typeof w==="object"){if(typeof w.on==="boolean")wm.on=w.on;if(typeof w.text==="string")wm.text=w.text.slice(0,48);if(["tl","tr","bl","br"].includes(w.pos))wm.pos=w.pos;if(Number.isFinite(w.size))wm.size=Math.max(16,Math.min(64,Math.round(w.size)));if(Number.isFinite(w.opacity))wm.opacity=Math.max(15,Math.min(100,Math.round(w.opacity)))}}
const saveWm=()=>lsSet("mayago_wm",wm);
const wmPreview=document.createElement("div");wmPreview.id="wm-preview";wmPreview.hidden=true;stageEl.append(wmPreview);
const wmSec=mkp("div",exBox);wmSec.id="wm-sec";
const wmHdr=mkp("div",wmSec);wmHdr.className="mask-hdr";
const wmLbl=mkp("span",wmHdr,"WATERMARK / SIGNATURE");wmLbl.className="mask-lbl";
const wmToggle=mkp("button",wmHdr,wm.on?"On":"Off");wmToggle.id="wm-toggle";wmToggle.setAttribute("aria-pressed",wm.on);
const wmCtl=mkp("div",wmSec);wmCtl.id="wm-ctl";wmCtl.hidden=!wm.on;
const wmText=mkp("input",wmCtl);wmText.id="wm-text";wmText.type="text";wmText.maxLength=48;wmText.placeholder="© Your name or @handle";wmText.value=wm.text;wmText.setAttribute("aria-label","Watermark text");
const wmPosRow=mkp("div",wmCtl);wmPosRow.className="ai-row";
mkp("span",wmPosRow,"Corner");
const wmPosBar=mkp("div",wmPosRow);wmPosBar.className="bar";
[["TL","tl"],["TR","tr"],["BL","bl"],["BR","br"]].forEach(([lbl,val])=>{
  const b=mkp("button",wmPosBar,lbl);b.dataset.pos=val;b.setAttribute("aria-pressed",wm.pos===val);
  b.onclick=()=>{wm.pos=val;saveWm();[...wmPosBar.children].forEach(o=>o.setAttribute("aria-pressed",o===b));syncWmPreview()};
});
const wmRange=(label,min,max,val,fmt,onVal)=>{
  const row=mkp("div",wmCtl);row.className="ai-row";
  mkp("span",row,label);
  const inp=mkp("input",row);inp.type="range";inp.min=min;inp.max=max;inp.value=val;inp.setAttribute("aria-label","Watermark "+label);
  const out=mkp("span",row,fmt(val));out.style.cssText="min-width:34px;text-align:right;color:var(--gold)";
  inp.oninput=()=>{const v=+inp.value;out.textContent=fmt(v);onVal(v);saveWm();syncWmPreview()};
};
wmRange("Size",16,64,wm.size,v=>(v/10).toFixed(1)+"%",v=>wm.size=v);
wmRange("Opacity",15,100,wm.opacity,v=>v+"%",v=>wm.opacity=v);
function syncWmPreview(){
  const on=wm.on&&!!image&&!!wm.text.trim()&&!exBox.closest(".card").hidden;
  wmPreview.hidden=!on;if(!on)return;
  const {l,t,w,h}=cvBox(),st=canvas.parentElement;
  const pad=Math.round(Math.min(w,h)*.035);
  const fs=Math.max(9,Math.round(Math.min(w,h)*wm.size/1000));
  wmPreview.textContent=wm.text.trim();
  Object.assign(wmPreview.style,{
    fontSize:fs+"px",opacity:(wm.opacity/100).toFixed(2),
    left:wm.pos.endsWith("l")?(l+pad)+"px":"auto",
    right:wm.pos.endsWith("r")?(st.clientWidth-l-w+pad)+"px":"auto",
    top:wm.pos.startsWith("t")?(t+pad)+"px":"auto",
    bottom:wm.pos.startsWith("b")?(st.clientHeight-t-h+pad)+"px":"auto",
  });
}
function drawWatermark(ctx,W,H){
  const txt=wm.text.trim();if(!wm.on||!txt)return;
  const minE=Math.min(W,H),pad=minE*.035,fs=Math.max(12,Math.round(minE*wm.size/1000));
  ctx.save();
  ctx.font=`600 ${fs}px system-ui,-apple-system,"Segoe UI",sans-serif`;
  ctx.globalAlpha=Math.max(.1,Math.min(1,wm.opacity/100));
  ctx.fillStyle="#ffffff";
  ctx.shadowColor="rgba(0,0,0,.65)";ctx.shadowBlur=Math.max(3,fs*.28);ctx.shadowOffsetY=Math.max(1,fs*.06);
  ctx.textAlign=wm.pos.endsWith("l")?"left":"right";
  ctx.textBaseline=wm.pos.startsWith("t")?"top":"bottom";
  ctx.fillText(txt,wm.pos.endsWith("l")?pad:W-pad,wm.pos.startsWith("t")?pad:H-pad);
  ctx.restore();
}
wmToggle.onclick=()=>{wm.on=!wm.on;wmToggle.textContent=wm.on?"On":"Off";wmToggle.setAttribute("aria-pressed",wm.on);wmCtl.hidden=!wm.on;saveWm();syncWmPreview()};
wmText.oninput=()=>{wm.text=wmText.value;saveWm();syncWmPreview()};
const draftsSec=mkp("div",exBox);draftsSec.id="drafts-sec";
const draftsHdr=mkp("div",draftsSec);draftsHdr.className="mask-hdr";
const draftsLbl=mkp("span",draftsHdr,"RECENT DRAFTS");draftsLbl.className="mask-lbl";
const clearBtn=mkp("button",draftsHdr,"Clear session");clearBtn.id="clear-session";clearBtn.onclick=()=>clearSession();
const wipeAllBtn=mkp("button",draftsHdr,"Delete all data");wipeAllBtn.id="wipe-all-data";wipeAllBtn.onclick=()=>wipeAllData();
const draftsStrip=mkp("div",draftsSec);draftsStrip.id="drafts-strip";
card("Export",exBox);
// drafts & session cleanup
pickColor(0);
stageEl.append($("compare"));
const cards=[...$("side").querySelectorAll(".card")],tabs=document.createElement("nav");tabs.id="tabs";$("side").after(tabs);
function show(i){cards.forEach((c,j)=>c.hidden=i!==j);[...tabs.children].forEach((b,j)=>b.setAttribute("aria-pressed",i===j));const ttl=cards[i]?.querySelector("h2")?.textContent;if(ttl!=="Color"&&wbPicking){wbPicking=false;wbBtn.setAttribute("aria-pressed","false")}if(ttl!=="Effects"&&focusPicking){focusPicking=false;focusBtn.setAttribute("aria-pressed","false")}if(ttl!=="Color mixer"&&targeting){targeting=false;target.setAttribute("aria-pressed","false")}document.body.classList.toggle("masking",ttl==="Masking");document.body.classList.toggle("framing",ttl==="Frames");document.body.classList.toggle("exporting",ttl==="Export");$("side").scrollTop=0;if(ttl==="Light"&&image)histogram();requestAnimationFrame(syncOverlays)}
cards.forEach((c,i)=>{const b=document.createElement("button");b.textContent=c.querySelector("h2").textContent.replace("Color mixer","Mixer").replace("Color grading","Grade");b.onclick=()=>{
  const mobile=!matchMedia("(min-width:900px)").matches;
  if(mobile&&document.body.classList.contains("open")&&!document.body.classList.contains("all")&&b.getAttribute("aria-pressed")==="true"){$("close").click();return}
  show(i);document.body.classList.add("open");document.body.classList.remove("all");render();if(image)toneUI();
};tabs.append(b)});
show(1);
// reset button lives cleanly below #presets in Looks card
$("undo").onclick=()=>{activeLook=null;syncLookBar();state=clone(hist[--head]);sync()};
$("redo").onclick=()=>{activeLook=null;syncLookBar();state=clone(hist[++head]);sync()};
const origBadge=mkp("div",stageEl,"Original");origBadge.id="orig-badge";origBadge.hidden=true;
const grabHandle=document.createElement("div");grabHandle.id="grab";grabHandle.setAttribute("aria-hidden","true");grabHandle.innerHTML="<i></i>";$("side").prepend(grabHandle);
const cmp=$("compare");
const setCompare=on=>{if(!image)return;origBadge.hidden=!on;render(on?zero():state)};
cmp.onpointerdown=()=>setCompare(true);
cmp.onpointerup=cmp.onpointerleave=cmp.onpointercancel=()=>setCompare(false);
cmp.oncontextmenu=ev=>ev.preventDefault();
cmp.style.cssText="user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none";
let Z=1,X=0,Y=0,last=0,holdTimer=0,holdingOrig=false,holdStart=null;const pts=new Map();
const cancelHold=()=>{clearTimeout(holdTimer);holdTimer=0;holdStart=null;if(holdingOrig){holdingOrig=false;setCompare(false)}};
const splitBar=mkp("div",stageEl);splitBar.id="split-bar";splitBar.hidden=true;
const splitTags=mkp("div",stageEl);splitTags.id="split-tags";splitTags.hidden=true;splitTags.innerHTML="<span>Original</span><span>Edited</span>";
function placeSplit(){
  const show=splitMode&&!!image&&!cropping;
  splitBar.hidden=splitTags.hidden=!show;
  if(!show)return;
  const {l,t,w,h}=cvBox();
  Object.assign(splitBar.style,{left:l+splitPos*w+"px",top:t+"px",height:h+"px"});
}
let splitDrag=false;
splitBar.onpointerdown=e=>{splitDrag=true;splitBar.setPointerCapture(e.pointerId)};
splitBar.onpointermove=e=>{if(!splitDrag)return;const q=canvas.getBoundingClientRect();splitPos=Math.max(.02,Math.min(.98,(e.clientX-q.left)/q.width));scheduleRender()};
splitBar.onpointerup=splitBar.onpointercancel=()=>splitDrag=false;
const canvasToolActive=()=>{
  if(cropping||splitMode||wbPicking||focusPicking)return true;
  if(!document.body.classList.contains("open")&&!matchMedia("(min-width:900px)").matches)return false;
  return [maskBox,curveBox,dblBox,healBox].some(el=>!el.closest(".card").hidden);
};
function place(){
  const mx=(Z-1)*canvas.offsetWidth/2,my=(Z-1)*canvas.offsetHeight/2;
  X=Math.max(-mx,Math.min(mx,X));Y=Math.max(-my,Math.min(my,Y));
  canvas.style.transform=`translate(${X}px,${Y}px) scale(${Z})`;
  if(image)syncOverlays();
}
canvas.style.touchAction="none";
canvas.onpointerdown=a=>{
  canvas.setPointerCapture(a.pointerId);pts.set(a.pointerId,a);
  if(pts.size>1){last=0;cancelHold();return}
  if(a.timeStamp-last<300){cancelHold();Z=Z>1?1:3;X=Y=0;last=0;place();return}
  last=a.timeStamp;
  if(image&&Z===1&&!canvasToolActive()){
    holdStart={x:a.clientX,y:a.clientY};
    holdTimer=setTimeout(()=>{holdingOrig=true;setCompare(true);tick(1400)},260);
  }
};
canvas.onpointermove=a=>{
  const b=pts.get(a.pointerId);if(!b)return;
  if(holdStart&&Math.hypot(a.clientX-holdStart.x,a.clientY-holdStart.y)>8)cancelHold();
  if(holdingOrig)return;
  if(pts.size===1){X+=a.clientX-b.clientX;Y+=a.clientY-b.clientY}
  else{
    const o=[...pts.values()].find(v=>v.pointerId!==a.pointerId);
    const dist=v=>Math.hypot(v.clientX-o.clientX,v.clientY-o.clientY)||1;
    Z=Math.max(1,Math.min(6,Z*dist(a)/dist(b)));
  }
  pts.set(a.pointerId,a);place();
};
canvas.onpointerup=canvas.onpointercancel=a=>{pts.delete(a.pointerId);cancelHold()};
const idbOpen=()=>new Promise((res,rej)=>{try{const r=indexedDB.open("mayago-db",2);r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains("session"))db.createObjectStore("session");if(!db.objectStoreNames.contains("drafts"))db.createObjectStore("drafts",{keyPath:"id"})};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}catch(err){rej(err)}});
async function idbOp(store,mode,fn){try{const db=await idbOpen();const out=await new Promise((res,rej)=>{const tx=db.transaction(store,mode),st=tx.objectStore(store),rq=fn(st);if(rq&&typeof rq.onsuccess!=="undefined"){rq.onsuccess=()=>res(rq.result);rq.onerror=()=>rej(rq.error)}else{tx.oncomplete=()=>res(true);tx.onerror=()=>rej(tx.error)}});db.close();return out}catch{return null}}
const idbPut=(k,v)=>idbOp("session","readwrite",st=>{st.put(v,k)});
const idbGet=k=>idbOp("session","readonly",st=>st.get(k));
const idbDel=k=>idbOp("session","readwrite",st=>{st.delete(k)});
const draftPut=d=>idbOp("drafts","readwrite",st=>{st.put(d)});
const draftDel=id=>idbOp("drafts","readwrite",st=>{st.delete(id)});
const draftAll=async()=>((await idbOp("drafts","readonly",st=>st.getAll()))||[]).sort((a,b)=>(b.updated||0)-(a.updated||0));
let saveTimer=0,curDraftId=null,curBlob=null,curMeta=null;
const draftThumbCv=document.createElement("canvas");
function makeThumb(){
  if(!image||!canvas.width)return "";
  try{const s=96/Math.max(canvas.width,canvas.height);draftThumbCv.width=Math.max(1,Math.round(canvas.width*s));draftThumbCv.height=Math.max(1,Math.round(canvas.height*s));draftThumbCv.getContext("2d").drawImage(canvas,0,0,draftThumbCv.width,draftThumbCv.height);return draftThumbCv.toDataURL("image/jpeg",.72)}catch{return ""}
}
async function pruneDrafts(){
  const all=await draftAll();
  for(const old of all.slice(6))await draftDel(old.id);
}
async function saveDraftNow(){
  if(!image||!curBlob||!curDraftId)return;
  const myEpoch=sessionEpoch,id=curDraftId,blob=curBlob,meta=curMeta,edits=clone(state),thumb=makeThumb();
  await idbPut("edits",edits);if(myEpoch!==sessionEpoch)return;
  await idbPut("draftId",id);if(myEpoch!==sessionEpoch)return;
  await draftPut({id,blob,name:meta.name,size:meta.size,type:meta.type,thumb,edits,updated:Date.now()});if(myEpoch!==sessionEpoch)return;
  await pruneDrafts();if(myEpoch!==sessionEpoch)return;
  renderDrafts();
}
const saveEdits=()=>{if(!image)return;clearTimeout(saveTimer);saveTimer=setTimeout(saveDraftNow,650)};
document.addEventListener("visibilitychange",()=>{if(document.hidden&&saveTimer){clearTimeout(saveTimer);saveTimer=0;saveDraftNow()}});
addEventListener("pagehide",()=>{if(saveTimer){clearTimeout(saveTimer);saveTimer=0;saveDraftNow()}});
async function renderDrafts(){
  const list=await draftAll();
  draftsLbl.textContent=list.length?`RECENT DRAFTS · ${list.length}/6`:"RECENT DRAFTS";
  draftsStrip.replaceChildren(...list.map(d=>{
    const wrap=document.createElement("div");wrap.className="draft-card"+(d.id===curDraftId?" active":"");wrap.tabIndex=0;wrap.setAttribute("role","button");wrap.setAttribute("aria-label","Open draft "+(d.name||"photo"));
    const openDraft=()=>{if(!d.blob)return;const f=new File([d.blob],d.name||"photo.jpg",{type:d.type||d.blob.type||"image/jpeg"});loadFile(f,d.edits||zero(),d.id)};
    const im=document.createElement("img");im.src=d.thumb||"";im.alt=d.name||"Draft";im.style.cursor="pointer";
    wrap.onclick=openDraft;wrap.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();openDraft()}};
    const del=document.createElement("button");del.className="draft-del";del.textContent="×";del.setAttribute("aria-label","Delete draft");
    del.onclick=async ev=>{ev.stopPropagation();await draftDel(d.id);if(d.id===curDraftId)curDraftId=null;renderDrafts();toast("Draft removed")};
    wrap.append(im,del);return wrap;
  }));
}
function resetWorkspace(){
  if(imgUrl){URL.revokeObjectURL(imgUrl);imgUrl=null}
  if(imgTex){gl.deleteTexture(imgTex);imgTex=null}
  image=null;curBlob=null;curMeta=null;curDraftId=null;curExif=null;second=null;dp=null;cropping=false;box.hidden=true;freeBtn.textContent="Free crop";thumbCache.clear();thumbGeo="";geo="";basePx=null;basePxGeo="";fileInfo="";baseName="mayago-edit";if(typeof exName!=="undefined")exName.value="";
  wbPicking=false;wbBtn.setAttribute("aria-pressed","false");focusPicking=false;focusBtn.disabled=true;focusBtn.setAttribute("aria-pressed","false");targeting=false;target.setAttribute("aria-pressed","false");grab=null;clipWarn=false;$("histo").classList.remove("clip");$("histo").setAttribute("aria-pressed","false");clipHint.querySelector("b").textContent="";splitMode=false;splitPos=.5;splitBar.hidden=true;splitTags.hidden=true;brushRing.hidden=true;healRing.hidden=true;maskSvg.style.display="none";maskSvg.innerHTML="";galleryRim.hidden=true;galleryBar.hidden=true;wmPreview.hidden=true;cv.hidden=true;exifPill.textContent="";
  state=zero();hist=[zero()];head=0;depthData=null;depthGeo="";aiMasks.clear();thumbRun++;clearLook();addingMask=false;op=null;erasing=false;sel=0;maskUI();
  canvas.hidden=true;document.body.classList.remove("loaded","open","masking","curves","cropping","framing","exporting");cards.forEach(c=>c.hidden=true);
  [...tabs.children].forEach(b=>b.setAttribute("aria-pressed",false));
  document.querySelectorAll("#side input").forEach(i=>i.disabled=true);
  cmp.disabled=$("save").disabled=$("clear-top").disabled=$("undo").disabled=$("redo").disabled=true;if($("split-btn")){$("split-btn").disabled=true;$("split-btn").setAttribute("aria-pressed","false")}if($("turn"))$("turn").disabled=true;
  $("file-meta").textContent="";exInfo.textContent="";$("result").hidden=true;
}
async function clearSession(){
  if(!image&&!curDraftId){toast("No active session");return}
  if(!confirm("Delete the current editing photo from the workspace?\n\nYour other saved drafts stay safe in Recent Drafts."))return;
  sessionEpoch++;clearTimeout(saveTimer);if(renderRaf){cancelAnimationFrame(renderRaf);renderRaf=0}brushCache=null;snap=null;
  await idbDel("photo");await idbDel("edits");await idbDel("draftId");
  resetWorkspace();renderDrafts();toast("Session cleared");
}
async function wipeAllData(){
  if(!confirm("Delete ALL saved drafts, presets, watermark settings, and active photo from this device?\n\nThis cannot be undone."))return;
  sessionEpoch++;clearTimeout(saveTimer);if(renderRaf){cancelAnimationFrame(renderRaf);renderRaf=0}brushCache=null;snap=null;
  await Promise.all([idbOp("session","readwrite",st=>st.clear()),idbOp("drafts","readwrite",st=>st.clear())]);
  for(const k of ["looks","mayago_wm","mayago_ai_prefs","muted"])try{localStorage.removeItem(k)}catch{}
  looks=[];wm.on=false;wm.text="© MAYANKH GOGOI";wm.pos="br";wm.size=32;wm.opacity=65;wmText.value=wm.text;wmToggle.textContent="Off";wmToggle.setAttribute("aria-pressed","false");wmCtl.hidden=true;
  resetWorkspace();renderPresetStrip();renderDrafts();toast("All local data deleted");
}
async function loadFile(f,savedState,draftId){
  if(!f)return;
  if(f.size>30*1024*1024)toast("Large photo — decoding may take a moment…");
  const myEpoch=++sessionEpoch,url=URL.createObjectURL(f),img=new Image();
  try{
    img.src=url;await img.decode();
    if(myEpoch!==sessionEpoch){URL.revokeObjectURL(url);return}
    if(imgUrl)URL.revokeObjectURL(imgUrl);imgUrl=url;
    if(imgTex)gl.deleteTexture(imgTex);imgTex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,imgTex);texParams();
    geo="";brushCache=null;image=img;cropping=false;box.hidden=true;freeBtn.textContent="Free crop";document.body.classList.remove("cropping");second=null;dp=null;curBlob=f;curMeta={name:f.name,size:f.size,type:f.type};curDraftId=draftId||("d-"+Date.now());curExif=null;
    f.arrayBuffer?.().then(ab=>{if(myEpoch===sessionEpoch&&curBlob===f){curExif=readExif(ab);updateExInfo();syncGalleryPreview()}}).catch(()=>{});
    baseName=sanitizeFilename(f.name).slice(0,48)+"-mayago";if(typeof exName!=="undefined")exName.value=baseName;fileInfo=`${f.name} · ${img.width} × ${img.height} · ${(f.size/1048576).toFixed(1)} MB`;$("file-meta").textContent=`${img.width} × ${img.height}`;document.querySelectorAll("#side input").forEach(i=>i.disabled=false);Z=1;X=Y=0;place();
    const next=savedState?sanitizeState(savedState):zero();
    state=next;hist=[clone(next)];head=0;snap=clone(next);
    canvas.hidden=false;document.body.classList.add("loaded");$("msg").textContent="";cmp.disabled=$("save").disabled=$("clear-top").disabled=false;splitMode=false;splitPos=.5;wbPicking=false;wbBtn.setAttribute("aria-pressed","false");focusPicking=false;focusBtn.disabled=true;focusBtn.setAttribute("aria-pressed","false");depthData=null;depthGeo="";aiMasks.clear();thumbRun++;thumbCache.clear();thumbGeo="";activeLook=null;activePresetName="None";syncPresetCards();syncLookBar();if($("split-btn")){$("split-btn").disabled=false;$("split-btn").setAttribute("aria-pressed","false")}if($("turn"))$("turn").disabled=false;
    sync();addingMask=false;op=null;maskUI();if(typeof single==="function")single();updateExInfo();scheduleThumbs();
    idbPut("photo",{blob:f,name:f.name,size:f.size,type:f.type});
    if(!savedState){saveDraftNow()}else{idbPut("draftId",curDraftId);renderDrafts();toast("Session restored")}
    if(pendingLook){const lk=pendingLook;pendingLook=null;applyLook(lk,"Shared look");toast("Shared look applied — adjust Intensity")}
  }catch{URL.revokeObjectURL(url);$("msg").textContent="That file couldn’t be opened. Try a JPEG or PNG photo."}
}
$("file").onchange=ev=>{const f=ev.target.files[0];ev.target.value="";loadFile(f)};

stageEl.addEventListener("dragover",e=>{e.preventDefault();stageEl.classList.add("drag")});
stageEl.addEventListener("dragleave",e=>{if(!stageEl.contains(e.relatedTarget))stageEl.classList.remove("drag")});
stageEl.addEventListener("drop",e=>{e.preventDefault();stageEl.classList.remove("drag");const f=[...e.dataTransfer.files].find(x=>x.type.startsWith("image/"));if(f)loadFile(f)});
$("result").onclick=()=>$("result").hidden=true;
let isExporting=false;
$("save").onclick=()=>{
  if(isExporting||!image)return;
  isExporting=true;$("save").disabled=true;
  const prevOverlay=overlay;overlay=false;render(state,exportEdge);
  const scale=Math.min(1,exportEdge/Math.max(canvas.width,canvas.height)),out=document.createElement("canvas");
  const baseW=Math.round(canvas.width*scale),baseH=Math.round(canvas.height*scale);
  if(state.FS===7){
    const minE=Math.min(baseW,baseH),fw=Math.max(18,Math.round(minE*(.024+state.FR/100*.045))),bot=Math.max(Math.round(fw*3.4),Math.round(minE*.12));
    out.width=baseW+fw*2;out.height=baseH+fw+bot;
    const octx=out.getContext("2d");octx.fillStyle="#f8f7f4";octx.fillRect(0,0,out.width,out.height);
    octx.drawImage(canvas,fw,fw,baseW,baseH);
    const {cam,specs}=exifText(),cy=fw+baseH+bot*.5;
    octx.textAlign="center";octx.textBaseline="middle";
    const fs1=Math.max(14,Math.round(bot*.24)),fs2=Math.max(11,Math.round(bot*.17));
    octx.fillStyle="#141416";octx.font=`600 ${fs1}px system-ui,-apple-system,"Segoe UI",sans-serif`;octx.fillText(cam,out.width/2,cy-fs2*.65);
    octx.fillStyle="#62626b";octx.font=`500 ${fs2}px ui-monospace,"SF Mono",Menlo,monospace`;octx.fillText(specs,out.width/2,cy+fs1*.68);
  }else{
    out.width=baseW;out.height=baseH;
    const octx=out.getContext("2d");octx.drawImage(canvas,0,0,baseW,baseH);drawWatermark(octx,baseW,baseH);
  }
  overlay=prevOverlay;render();
  const safeBase=sanitizeFilename(exName.value||baseName);
  const doneExport=()=>{isExporting=false;$("save").disabled=!image};
  const finish=(blob,mime)=>{
    const fileName=`${safeBase}.${fmtExt(mime)}`,file=new File([blob],fileName,{type:mime});
    const kb=Math.round(blob.size/1024),sz=kb>1024?(kb/1024).toFixed(1)+" MB":kb+" KB";
    (async()=>{
      try{
        if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});toast(`Exported ${fileName} (${sz})`);return}catch(err){if(err.name==="AbortError")return}}
        if(!/iPhone|iPad|iPod/i.test(navigator.userAgent)){const a=document.createElement("a"),u=URL.createObjectURL(blob);a.href=u;a.download=fileName;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);toast(`Saved ${fileName} (${sz})`);return}
        const r=new FileReader();
        r.onload=()=>{$("result").src=r.result;$("result").hidden=false;$("msg").textContent="Press and hold the picture below to save it."};
        r.readAsDataURL(blob);
      }finally{doneExport()}
    })();
  };
  out.toBlob(blob=>{
    if(blob)finish(blob,exportFmt);
    else out.toBlob(fb=>{if(fb){toast(`${fmtName(exportFmt)} not supported — exported JPEG`);finish(fb,"image/jpeg")}else{doneExport();toast("Export failed — try a smaller size")}},"image/jpeg",exportQuality);
  },exportFmt,exportFmt==="image/png"?undefined:exportQuality);
};
if(gl){setup()}else{$("msg").textContent="This browser can’t run the editor. Open it in Chrome or Safari.";$("file").disabled=true}
canvas.addEventListener("webglcontextlost",ev=>{ev.preventDefault();$("msg").textContent="Low memory — restoring editor…"});
canvas.addEventListener("webglcontextrestored",()=>{
  if(!gl)return;setup();geo="";maskKey="";lutKey="";thumbCache.clear();thumbGeo="";
  if(image){imgTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,imgTex);texParams();dblTex=gl.createTexture();
    if(second){gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,dblTex);texParams();gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,second);gl.activeTexture(gl.TEXTURE0)}
    if(depthData){gl.activeTexture(gl.TEXTURE5);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,depthCanvas);gl.activeTexture(gl.TEXTURE0)}
    render();scheduleThumbs();}
  $("msg").textContent="";toast("Graphics restored");
});
addEventListener("unhandledrejection",()=>{toast("Something went wrong — please try again")});
if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const set=(id,d,label)=>{$(id).innerHTML=icon(d);$(id).setAttribute("aria-label",label)};
set("undo","M9 7L4 12l5 5M4 12h11a5 5 0 010 10","Undo");set("redo","M15 7l5 5-5 5M20 12H9a5 5 0 000 10","Redo");
set("save","M12 4v11M7 10l5 5 5-5M5 20h14","Save");set("compare","M12 3v18M4 6h5v12H4zM15 6h5v12h-5z","Hold to compare");
set("clear-top","M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M10 11v6M14 11v6","Delete current photo");
$("clear-top").onclick=()=>clearSession();
const pick=document.querySelector("label.pick");pick.firstChild.remove();pick.insertAdjacentHTML("afterbegin",icon("M12 5v14M5 12h14"));pick.setAttribute("aria-label","Open photo");
const quick=document.createElement("div");quick.id="quick";stageEl.after(quick);quick.append($("compare"));
const splitBtn=button("quick","",()=>{if(!image)return;splitMode=!splitMode;splitBtn.setAttribute("aria-pressed",splitMode);render()});splitBtn.id="split-btn";splitBtn.disabled=true;splitBtn.setAttribute("aria-pressed","false");set("split-btn","M12 3v18M8 9l-3 3 3 3M16 9l3 3-3 3","Split before and after");
const turnBtn=button("quick","",()=>confirmClear({r:(state.r+(state.f?3:1))%4,M:[],H:[],CR:[0,0,1,1]}));turnBtn.id="turn";turnBtn.disabled=true;set("turn","M20 11a8 8 0 10-2 6M20 4v7h-7","Rotate");
const paths={Heal:"M5 14L14 5a3.500 3.500 0 015 5l-9 9a3.500 3.500 0 01-5-5zM10 10l4 4",Export:"M12 15V3M8 7l4-4 4 4M5 13v8h14v-8",Frames:"M3 3h18v18H3zM7 7h10v10H7z",Double:"M9 3a7 7 0 100 14A7 7 0 009 3zM15 7a7 7 0 110 14 7 7 0 010-14z",Curves:"M4 20C12 20 12 4 20 4M4 4v16h16",Grading:"M9 4a6 6 0 100 12A6 6 0 009 4zM15 8a6 6 0 110 12 6 6 0 010-12z",Masking:"M12 3a9 9 0 100 18 9 9 0 000-18zM8 12a4 4 0 108 0 4 4 0 00-8 0z",Creative:"M4 20L15 9M14 4v3M12.500 5.500h3M19 8v4M17 10h4M19 16v2M18 17h2",Looks:"M12 3l2.5 6 6.5.5-5 4.5 1.5 6.5-5.5-3.500-5.500 3.500L8 14 3 9.500 9.500 9z",Light:"M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1",Color:"M12 3s7 7 7 11a7 7 0 01-14 0c0-4 7-11 7-11z",Effects:"M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z",Mixer:"M5 4v16M12 4v16M19 4v16M3 9h4M10 15h4M17 8h4",Noise:"M5 5h.1M12 6h.1M19 5h.1M8 12h.1M16 12h.1M5 19h.1M12 18h.1M19 19h.1",Crop:"M7 2v15h15M2 7h15v15"};
const dock=document.createElement("div");dock.id="dock";tabs.before(dock);dock.append(tabs);
button("dock","",()=>{tabs.scrollLeft=0;document.body.classList.toggle("all");void tabs.offsetWidth}).id="more";set("more","M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z","All tools");
button("quick","✕",()=>{document.body.classList.remove("open","masking","framing","exporting","cropping");if(cropping){cropping=false;box.hidden=true;freeBtn.textContent="Free crop"}cards.forEach(c=>c.hidden=true);[...tabs.children].forEach(b=>b.setAttribute("aria-pressed",false));requestAnimationFrame(()=>{syncGalleryPreview();syncWmPreview();syncMaskHandles()})}).id="close";
cards.forEach(c=>c.hidden=true);[...tabs.children].forEach(b=>{
  const n=b.textContent;b.setAttribute("aria-pressed",false);
  b.innerHTML=icon(paths[n]||paths.Looks)+`<span>${n}</span>`;
});
// swipe down on grab handle to dismiss mobile sheet (1:1 tracking + velocity fling)
{
  const side=$("side");let sy=0,ly=0,lt=0,dy=0,vy=0,dragging=false;
  const reset=()=>{side.style.transition="";side.style.transform=""};
  grabHandle.onpointerdown=e=>{if(matchMedia("(min-width:900px)").matches)return;grabHandle.setPointerCapture(e.pointerId);sy=ly=e.clientY;lt=e.timeStamp;dy=vy=0;dragging=true;side.style.transition="none"};
  grabHandle.onpointermove=e=>{if(!dragging)return;vy=(e.clientY-ly)/Math.max(1,e.timeStamp-lt);ly=e.clientY;lt=e.timeStamp;dy=Math.max(0,e.clientY-sy);side.style.transform=`translateY(${dy}px)`};
  grabHandle.onpointerup=grabHandle.onpointercancel=e=>{
    if(!dragging)return;dragging=false;
    if(dy>72||(dy>24&&vy>.45)){side.style.transition="transform 180ms cubic-bezier(.22,1,.36,1)";side.style.transform="translateY(110%)";setTimeout(()=>{reset();$("close").click()},180)}
    else{side.style.transition="transform 220ms cubic-bezier(.22,1,.36,1)";side.style.transform="translateY(0)";setTimeout(reset,230)}
  };
}
$("close").addEventListener("click",()=>render());
// sound and vibration
let audio,muted=false;
try{muted=localStorage.getItem("muted")==="1"}catch{}
function tick(f=1800){
  navigator.vibrate?.(5);if(muted)return;
  try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume();
  const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;o.frequency.value=f;g.gain.setValueAtTime(.06,t);g.gain.exponentialRampToValueAtTime(.001,t+.03);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.035)}catch{}
}
document.addEventListener("click",e=>{if(e.target.closest("button,label.pick"))tick(900)},true);
// ruler sliders
const proto=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value"),paints=[];
document.querySelectorAll("#side .row input[type=range]").forEach(input=>{
  const ruler=document.createElement("div"),strip=document.createElement("i"),lbl=input.parentElement.querySelector("span")?.textContent||"";
  ruler.className="ruler";ruler.tabIndex=0;ruler.setAttribute("role","slider");
  ruler.setAttribute("aria-label",lbl);ruler.setAttribute("aria-valuemin",input.min);ruler.setAttribute("aria-valuemax",input.max);
  ruler.append(strip);input.after(ruler);
  const def=input.dataset.def!==undefined?+input.dataset.def:(input.id==="LF"?50:0);let lastBg="";
  const paintRuler=()=>{const min=+input.min,v=+proto.get.call(input),out=$(input.id+"o"),w=(input.max-min)*3+3+"px";if(strip.style.width!==w)strip.style.width=w;strip.style.left=`calc(50% - ${(v-min)*3+1.5}px)`;
    const c=input.style.backgroundImage;if(c!==lastBg){lastBg=c;strip.style.backgroundImage="repeating-linear-gradient(90deg,rgba(255,255,255,.22) 0 1px,#0000 1px 9px),repeating-linear-gradient(90deg,rgba(255,255,255,.62) 0 1.5px,#0000 1.5px 45px)"+(c?","+c:"")}
    ruler.setAttribute("aria-valuenow",v);if(out)out.classList.toggle("nz",v!==def);input.parentElement.classList.toggle("nz",v!==def);
    const chip=input.closest(".card")?.querySelector(`.pick-row button[data-lbl="${lbl}"]`);if(chip)chip.classList.toggle("nz",v!==def)};
  Object.defineProperty(input,"value",{get:()=>proto.get.call(input),set:v=>{proto.set.call(input,v);paintRuler()}});
  paints.push(paintRuler);let from=null,lastRulerTap=0;
  const setVal=(v,commit)=>{v=Math.round(Math.max(+input.min,Math.min(+input.max,v)));const old=+input.value;if(v===old)return;
    if(Math.floor(v/5)!==Math.floor(old/5)||v===def)tick(v===def?2600:1800);
    input.value=v;input.dispatchEvent(new Event("input"));if(commit)input.dispatchEvent(new Event("change"))};
  ruler.onpointerdown=e=>{
    if(input.disabled)return;
    if(e.timeStamp-lastRulerTap<300){lastRulerTap=0;setVal(def,true);return}
    lastRulerTap=e.timeStamp;ruler.setPointerCapture(e.pointerId);from={x:e.clientX,v:+input.value,moved:false};
    setSliding(input.parentElement,true);
  };
  ruler.onpointermove=e=>{if(!from)return;const v=Math.round(Math.max(+input.min,Math.min(+input.max,from.v-(e.clientX-from.x)/3)));if(v!==+input.value){from.moved=true;setVal(v,false)}};
  ruler.onpointerup=ruler.onpointercancel=()=>{if(from?.moved)input.dispatchEvent(new Event("change"));from=null;setSliding(input.parentElement,false)};
  ruler.onkeydown=e=>{
    if(input.disabled)return;
    const step=e.shiftKey?10:1;
    if(e.key==="ArrowRight"||e.key==="ArrowUp"){e.preventDefault();setVal(+input.value+step,true)}
    else if(e.key==="ArrowLeft"||e.key==="ArrowDown"){e.preventDefault();setVal(+input.value-step,true)}
    else if(e.key==="Home"){e.preventDefault();setVal(+input.min,true)}
    else if(e.key==="End"){e.preventDefault();setVal(+input.max,true)}
    else if(e.key==="0"||e.key==="Backspace"){e.preventDefault();setVal(def,true)}
  };
});
addEventListener("keydown",e=>{
  if(!(e.metaKey||e.ctrlKey)||/input|textarea/i.test(e.target.tagName))return;
  if(e.key.toLowerCase()==="z"){e.preventDefault();(e.shiftKey?$("redo"):$("undo")).click()}
  else if(e.key.toLowerCase()==="y"){e.preventDefault();$("redo").click()}
});
// one slider at a time
const nameOf=r=>r.querySelector("span").textContent;
function single(){
  for(const c of cards){
    const rows=[...c.querySelectorAll(".row")];if(!rows.length)continue;
    let pick=c.querySelector(".pick-row");
    if(!pick){pick=document.createElement("div");pick.className="bar pick-row";rows[0].before(pick)}
    const list=rows.filter(r=>!r.hidden);
    if(!list.some(r=>nameOf(r)===c.dataset.cur))c.dataset.cur=list[0]?nameOf(list[0]):"";
    rows.forEach(r=>r.classList.toggle("off",nameOf(r)!==c.dataset.cur));
    pick.replaceChildren(...list.map(r=>{const n=nameOf(r),inp=r.querySelector("input"),val=+(inp?.value||0),def=inp?.dataset.def!==undefined?+inp.dataset.def:0,b=document.createElement("button");b.textContent=n;b.dataset.lbl=n;b.classList.toggle("nz",val!==def);b.setAttribute("aria-pressed",n===c.dataset.cur);
      b.onclick=()=>{c.dataset.cur=n;single()};return b}));
  }
  paints.forEach(p=>p());
}
$("side").addEventListener("click",e=>{if(!e.target.closest(".pick-row"))setTimeout(single)});
// action row
let snap=null;
[...tabs.children].forEach(b=>b.addEventListener("click",()=>{snap=clone(state);setTimeout(single)}));
const acts=document.createElement("div");acts.id="acts";$("dock").before(acts);
const act=(label,d,run)=>{const b=document.createElement("button");b.innerHTML=icon(d)+`<span>${label}</span>`;b.setAttribute("aria-label",label);b.onclick=run;acts.append(b);return b};
const tabNamed=n=>[...tabs.children].find(b=>b.textContent===n);
act("Cancel","M5 5l14 14M19 5L5 19",()=>{if(snap&&image){state=clone(snap);push()}$("close").click()});
act("Auto","M20 12a8 8 0 11-8-8M9 16l3-8 3 8M10 13.500h4M19 2v6M16 5h6",()=>$("auto-btn").click());
act("Mask","M12 5v14M5 12h14",()=>tabNamed("Masking").click());
const sound=act(muted?"Sound off":"Sound on","M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 010 6",()=>{muted=!muted;sound.querySelector("span").textContent=muted?"Sound off":"Sound on";try{localStorage.setItem("muted",muted?"1":"0")}catch{}});
act("Done","M4 13l5 5L20 6",()=>$("close").click());
// curve screen: graph over the photo, its own action row
const curveActs=[act("Channel","M9 9a6 6 0 100 12 6 6 0 000-12zM15 3a6 6 0 100 12 6 6 0 000-12z",()=>{preBar.hidden=true;chBar.hidden=false;curveMode()}),
  act("Presets","M9 4l10 3-4 13-10-3zM12 9h.1",()=>{preBar.hidden=false;chBar.hidden=true;curveMode()}),
  act("Masking","M12 4l9 5-9 5-9-5zM3 14l9 5 9-5",()=>tabNamed("Masking").click())];
acts.append([...acts.children].find(b=>b.textContent==="Done"));
function curveMode(){
  const on=document.body.classList.contains("open")&&!curveBox.closest(".card").hidden;
  document.body.classList.toggle("curves",on);cv.hidden=!on;
  curveActs[0].classList.toggle("sel",on&&!chBar.hidden);curveActs[1].classList.toggle("sel",on&&!preBar.hidden);
  if(on)requestAnimationFrame(drawTone);
}
if(matchMedia("(min-width:900px)").matches){show(1);document.body.classList.add("open");single()}
document.addEventListener("click",()=>setTimeout(()=>{if(cropping&&(!document.body.classList.contains("open")||freeBtn.closest(".card").hidden))setCropping(false);updateExInfo();curveMode();syncWmPreview();syncMaskHandles();syncGalleryPreview();scheduleThumbs();if(!healActive())healRing.hidden=true;if(!image||active()?.t!==2||maskBox.closest(".card").hidden)brushRing.hidden=true}));
addEventListener("resize",()=>{curveMode();syncOverlays()});
(async()=>{checkHashLook();renderDrafts();if(!gl||image)return;const p=await idbGet("photo");if(!p?.blob||image)return;const [e,did]=await Promise.all([idbGet("edits"),idbGet("draftId")]);if(image)return;const f=new File([p.blob],p.name||"photo.jpg",{type:p.type||p.blob.type||"image/jpeg"});loadFile(f,e||zero(),did||("d-"+Date.now()))})();
