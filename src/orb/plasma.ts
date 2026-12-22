// Deterministically expose three photographic plates. Their only runtime cost
// is compositing; particle density does not depend on the size of the vault.
export function makePlasma(doc: Document) {
  const { sin, cos, floor, max, min, PI } = Math;
  const tau = 2 * PI;
  let seed = 357885;
  function rnd() {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  const scatter = () => rnd() + rnd() + rnd() - 1.5;
  const noise = Float32Array.from({length: 8192}, () => 2*rnd()-1);
  function n(x: number) {
    const i=floor(x), a=noise[i & 8191], u=x-i;
    return a + (noise[(i+1) & 8191] - a)*u*u*(3-2*u);
  }
  function layer(scale:number, half:number, paint: (dust: (x:number,y:number,f:number)=>void)=>void, hot=false) {
    const canvas=doc.createDocumentFragment().createEl("canvas");
    const w=canvas.width=canvas.height=half*2;
    const ctx=canvas.getContext("2d")!;
    const flux=new Float32Array(w*w);
    paint((x,y,f)=>{
      x=x*scale+half; y=y*scale+half;
      if(x<0||x>=w-1||y<0||y>=w-1||f<=0) return;
      const i=(y|0)*w+(x|0), u=x-(x|0), v=y-(y|0);
      flux[i]+=f*(1-u)*(1-v); flux[i+1]+=f*u*(1-v);
      flux[i+w]+=f*(1-u)*v; flux[i+w+1]+=f*u*v;
    });
    // Cold cobalt at low flux, cyan filaments, then white at the core.
    // Unlit texels stay transparent black for projection and additive blending.
    const photo=ctx.createImageData(w,w);
    const pix=photo.data;
    for(let i=0,j=0; i<flux.length; ++i,j+=4) {
      const v=flux[i];
      if(v<.5/255) continue;
      pix[j]=hot?94+158*v/(v+1.14):9+191*v/(v+2.65);
      pix[j+1]=hot?209+46*v/(v+.63):85+170*v/(v+.66);
      pix[j+2]=255;
      pix[j+3]=255*min(1,v);
    }
    ctx.putImageData(photo,0,0);
    const soft=doc.createDocumentFragment().createEl("canvas");
    soft.width=soft.height=w/4;
    const sm=soft.getContext("2d")!;
    sm.imageSmoothingQuality="medium";
    sm.drawImage(canvas,0,0,w/4,w/4);
    // Tint only the scattered light, with no opaque backdrop.
    sm.globalCompositeOperation="source-in";
    sm.fillStyle=hot?"#42aaff":"#0a63ff";
    sm.fillRect(0,0,w/4,w/4);
    const blur=doc.createDocumentFragment().createEl("canvas");
    blur.width=blur.height=w/4;
    const bl=blur.getContext("2d")!;
    ctx.save(); ctx.globalCompositeOperation="lighter";
    for(const [radius,power] of [[.003,.85],[.011,.73],[.047,.71]]) {
      bl.clearRect(0,0,w/4,w/4);
      bl.filter="blur("+radius*scale/4+"px)";
      bl.drawImage(soft,0,0);
      ctx.globalAlpha=power;
      ctx.drawImage(blur,0,0,w,w);
      sm.globalCompositeOperation="lighter";
      sm.globalAlpha=power; sm.drawImage(blur,0,0);
    }
    ctx.restore(); soft.width=blur.width=0;
    return {canvas, extent:half/scale};
  }

  const corona=layer(544,816, dust=>{
    // Filaments share low frequencies, diverge at the fine scales.
    const silhouette=new Float32Array(16384), intensity=new Float32Array(16384);
    for(let i=0;i<silhouette.length;i++){
      const a=i/2048;
      silhouette[i]=1+.017*n(7*a)+.013*n(28*a)+.006*n(101*a);
      intensity[i]=max(.038,.36+.21*cos(2*a+4.25)+.23*n(11*a)+.2*n(38*a)+.27*n(101*a));
    }
    const rim=(a:number)=>silhouette[(a*2048)|0];
    const heat=(a:number)=>intensity[(a*2048)|0];
    for(let j=0;j<1230;j++) {
      const a0=rnd()*tau, length=.01+.41*rnd()**2, phase=rnd()*6500;
      const spread=.004+.099*rnd()**2, orbit=spread*scatter();
      const power=(.17+1.91*rnd()**3)*(.046/(.022+spread));
      const count=length*805;
      for(let k=0;k<count;k++) {
        const u=k/count, a=a0+u*length;
        const b=rim(a)+orbit+(.008+spread*.38)*n(a*17+phase)+.007*n(70*a+phase)+.0027*scatter();
        const f=heat(a)*power*max(0,.56+n(69*a+phase)+.68*n(313*a+phase))*sin(PI*u);
        dust(b*cos(a),b*sin(a),f*(.36+2*rnd()**5));
      }
    }
    // Knots of unbound material and hot points.
    for(let i=0;i<1280;i++) {
      const a=tau*rnd(), rad=rim(a)+.116*scatter(), s=.004+.022*rnd()**2;
      const p=heat(a)*(.163+2.8*rnd()**3);
      for(let j=0;j<68;j++){
        const b=rad+s*scatter(), t=a+1.69*s*scatter();
        dust(b*cos(t),b*sin(t),p*rnd());
      }
    }
    // Oblique, ragged meridian fragments beyond the sphere.
    for(const [start,span,extra,slope] of [[1.78,1.29,.39,-.18],[3,1.1,.22,-.09],[4.22,.64,.28,.11],[5,.86,.123,-.055]]) {
      for(let j=0;j<5;j++){
        const offset=.031*j;
        for(let k=0;k<span*900;k++) {
          const a=start+k/900, r=.99+extra+slope*(a-start)-offset+.01*n(a*12)+.003*scatter();
          dust(r*cos(a),r*sin(a),(.38+.7*n(20*a+j*7)+scatter())*(j===0?.65:.144));
        }
      }
      for(let j=0;j<22*span;j++) {
        const a=start+j*span/floor(22*span)+.022*scatter(), h=(extra+slope*(a-start))*(.65+.35*rnd());
        const val=1.64*rnd()**2, bend=.127*scatter();
        for(let k=0;k<720;k++) {
          const u=rnd(), r=.77+(h+.22)*u+.003*scatter();
          const t=a+bend*(1-u)+.002*n(25*u+j)+.004*scatter();
          dust(r*cos(t),r*sin(t),val*rnd()*max(0,.49+.75*n(21*u+j)+.86*scatter())*(u>.95?3:1));
        }
      }
    }
  });
  // Extract discontinuous, feathered light fragments. Each is attached
  // to its own tangent plane in world space, never a screen-space rim.
  const sheets=Array.from({length:27},(_,j)=>{
    const canvas=doc.createDocumentFragment().createEl('canvas')
    const w=canvas.width=336,h=canvas.height=296
    const pen=canvas.getContext('2d')!,a=(j*2.399963+.36)%tau
    pen.save()
    pen.translate(w*.5,h*.42)
    pen.rotate(-a-PI/2)
    pen.translate(-544*cos(a),-544*sin(a))
    pen.drawImage(corona.canvas,-816,-816)
    pen.restore()
    pen.globalCompositeOperation='destination-in'
    const mask=pen.createRadialGradient(w*.5,h*.42,15,w*.5,h*.42,150)
    mask.addColorStop(0,'#fff');mask.addColorStop(.56,'#ffffffbb');mask.addColorStop(1,'#ffffff00')
    pen.fillStyle=mask;pen.fillRect(0,0,w,h)
    const longitude=j*2.399963+.31,z=1-2*(j+.5)/27
    const q=Math.sqrt(1-z*z),u=cos(longitude),v=sin(longitude),tilt=.4*sin(j*4)
    const tx=-v*cos(tilt)-z*u*sin(tilt),ty=u*cos(tilt)-z*v*sin(tilt),tz=q*sin(tilt)
    return {canvas,x:q*u,y:q*v,z,tx,ty,tz}
  })
  corona.canvas.width=corona.canvas.height=0
  const field=layer(500,600,dust=>{
    // Light grazing tilted shells is brightest near the apparent horizon.
    for(let j=0;j<224;j++) {
      const side=j%3, tilt=[-.43,-.11,.29][side]+scatter()*.06;
      const c=cos(tilt),s=sin(tilt), start=[3.11,.97,3.46][side]+.59*scatter();
      const major=[.623,.777,.898][side]+.064*scatter();
      const minor=[.44,.482,.293][side]+.053*scatter();
      const cx=[.096,-.036,.012][side],cy=[-.07,-.03,0][side];
      const len=rnd()*[2.73,3.56,2.68][side], key=rnd()*6500;
      const power=(.034+(.51*rnd()**2))*[.88,.51,.175][side];
      for(let k=0;k<len*427;k++){
        const a=start+k/427;
        const x=major*cos(a)+.008*n(a*14+key)+.003*scatter(), y=minor*sin(a)+.009*n(a*9+key)+.003*scatter();
        dust(cx+x*c-y*s,cy+x*s+y*c,power*max(0,.53+n(a*9+key)+scatter())*(.37+3*rnd()**5));
      }
    }
    for(let j=0;j<238;j++){
      const a=j%3===0?rnd()*tau:PI*(j%2)+.61*scatter()-.103, g=.187*scatter();
      const end=.42+.59*rnd(), bend=.18*scatter(), key=5000*rnd();
      const power=(.068+.881*rnd()**4)*(j%3===0?.48:1);
      for(let k=0;k<534;k++){
        const u=k/534, r=.067+u*end;
        const h=g+bend*r*r+.006*n(12*r+key)+.003*scatter();
        dust(r*cos(a)-h*sin(a),r*sin(a)+h*cos(a),power*(1-u*.67)*max(0,.47+n(13*r+key)+.85*scatter())*(.22+5*rnd()**5));
      }
    }
  });
  const vortex=layer(980,456,dust=>{
    for(let j=0;j<223;j++) {
      const angle=-.55+1.14*scatter(), c=cos(angle), s=sin(angle);
      const major=.135+.081*rnd(), minor=.089+.087*scatter();
      const start=rnd()*tau, length=.67+3.9*rnd(), key=5700*rnd();
      const power=.012+.39*rnd()**5, h=.071*scatter();
      for(let k=0;k<length*330;k++) {
        const u=k/(length*330), a=start+u*length;
        const d=.41+u*.69+.073*n(a*4+key)+.011*scatter();
        const x=d*(major*cos(a)-.052*sin(2*a))+.002*scatter();
        const y=d*(minor*sin(a)+.022*cos(3*a)+h)+.002*scatter();
        dust(x*c-y*s,x*s+y*c,power*sin(u*PI)*max(.05,.78+.87*n(a*5+key)+scatter()));
      }
    }
    for(let j=0;j<112;j++) {
      const a=rnd()*tau,r=.062+.25*rnd(), h=.081*scatter();
      for(let k=0;k<506;k++){
        const u=k/506, t=a-u*1.2, d=u*r+.054+h+.006*scatter();
        dust(d*cos(t),d*sin(t),rnd()**4*(1-u)*.91);
      }
    }
    // A wandering caustic and its outflow give the nucleus a bright, curled lip.
    for(let j=0;j<22;j++){
      const off=.019*scatter(), phase=350*rnd(), skew=.18*scatter();
      for(let k=0;k<1980;k++){
        const u=k/1980, a=u*9.5-2.11+skew;
        const d=.039+.136*u+off+.0022*scatter()+.003*n(17*u+phase);
        const x=.032-.037*u+d*cos(a), y=.011-.071*u+d*sin(a)+.019*sin(2*a);
        dust(x,y,(.24+rnd())*(.5+n(18*u+phase))*sin(PI*u));
      }
    }
    for(let j=0;j<39;j++){
      const off=.027*scatter(), key=300*rnd(), power=.16+.54*rnd()**2;
      for(let k=0;k<817;k++){
        const u=k/817;
        const x=-.434+.65*u, y=.057-.719*u+.551*u*u+off+.0025*scatter()+.006*n(8*u+key);
        dust(x,y,power*sin(PI*u)*max(.05,.56+n(u*18+key)+scatter()));
      }
    }
  },true);
  function draw(ctx: CanvasRenderingContext2D,r:number,t:number,m:readonly number[],glow=1) {
    if(!(r>0)) return;
    ctx.save();
    const alpha=ctx.globalAlpha*glow;
    ctx.globalCompositeOperation="lighter";
    ctx.shadowColor="transparent";
    ctx.filter="none";
    ctx.imageSmoothingEnabled=true;
    function plate(p:typeof field, angle:number, dx:number, dy:number, gain:number) {
      ctx.save(); ctx.translate(dx*r,dy*r); ctx.rotate(angle);
      const h=p.extent*r;
      ctx.globalAlpha=min(1,alpha*gain);
      ctx.drawImage(p.canvas,-h,-h,2*h,2*h);
      ctx.restore();
    }
    for(const s of sheets){
      const x=m[0]*s.x+m[1]*s.y+m[2]*s.z,y=m[3]*s.x+m[4]*s.y+m[5]*s.z,z=m[6]*s.x+m[7]*s.y+m[8]*s.z
      const tx=m[0]*s.tx+m[1]*s.ty+m[2]*s.tz,ty=m[3]*s.tx+m[4]*s.ty+m[5]*s.tz
      const scale=r/(1-.12*z),strength=.97-.69*z*z+.13*z
      if(Math.abs(tx*y-ty*x)<.055)continue
      ctx.save()
      ctx.translate(x*scale,y*scale)
      ctx.transform(tx,ty,-x,-y,0,0)
      ctx.globalAlpha=min(1,alpha*strength*min(1,Math.abs(tx*y-ty*x)*4.5))
      ctx.drawImage(s.canvas,-168*scale/544,-124*scale/544,336*scale/544,296*scale/544)
      ctx.restore()
    }
    for(const [a,b,normal] of [[0,1,2],[1,2,0],[2,0,1]]){
      const facing=Math.abs(m[6+normal])
      if(facing<.12)continue
      ctx.save()
      ctx.transform(m[a],m[a+3],m[b],m[b+3],m[normal]*r*.09,m[normal+3]*r*.09)
      plate(field,-.023*t+normal*2.4-4.8,0,0,Math.pow(facing,1.52))
      ctx.restore()
    }
    ctx.save()
    ctx.scale(.91,.91)
    plate(vortex,.123*t+.82*m[2]+.6*m[3]-.35*m[5],0,0,.87+.047*sin(1.7*t));
    ctx.restore()
    ctx.restore();
  }
  function destroy() {
    for(const s of sheets)s.canvas.width=s.canvas.height=0
    for(const p of [corona,field,vortex]) p.canvas.width=p.canvas.height=0;
  }
  return {draw,destroy};
}
