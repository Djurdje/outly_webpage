// LED-stena: črke (pisava Quickie ali logotip) so okna na LED zaslon.
// Oblika črk pride iz SVG poti na strani (enaka v vseh brskalnikih), zato LED pisave ne rabi.
// V njih teče posnetek z našega dogodka, zapisan kot 84 majhnih sivih sličic v eni sliki (posnetek.webp).
// Vrstice so visoke po »teži«: tista v fokusu zraste, druge se stisnejo.
(() => {
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `
precision highp float;
uniform vec2 R,X;uniform float T,N,G,Z,B,E,K;uniform float Y[5];uniform vec4 L,V,C,A;uniform vec3 P,W;uniform sampler2D M,F;
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float kader(vec2 u,float i){vec2 g=vec2(mod(i,A.x),floor(i/A.x));u=clamp(u,vec2(.008),vec2(.992));return texture2D(F,(g+u)/A.xy).r;}
float film(vec2 u){u.x=abs(mod(u.x+1.,2.)-1.);return mix(kader(u,A.z),kader(u,A.w),B);}
vec3 barva(float l){vec3 a=vec3(.085,.14,.40),b=vec3(.298,.463,1.),c=vec3(.72,.81,1.);return l<.45?mix(a,b,l/.45):l<.82?mix(b,c,(l-.45)/.37):mix(c,vec3(1.),(l-.82)/.18);}
void vrsta(float y,out float i,out float v){i=-1.;v=0.;for(int k=0;k<4;k++){if(float(k)>=N)break;float a=Y[k],b=Y[k+1]-G;if(y>=a&&y<b){i=float(k);v=(y-a)/(b-a);}}}
float iz(vec4 q,float i){return i<.5?q.x:i<1.5?q.y:i<2.5?q.z:q.w;}
void main(){
  vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y),c=(floor(p/Z)+.5)*Z,q=(p-c)/Z;
  float i,v,ci,cv;vrsta(p.y,i,v);vrsta(c.y,ci,cv);float pr=ci<0.?0.:iz(V,ci),lu=i<0.?0.:iz(L,i);
  float x=(c.x-X.x)/(X.y-X.x);
  // program: 0 = posnetek, 1 = posnetek od blizu (strop), 2 = glasnost, 3 = kvadratki, 4 = množica in sken
  vec2 u=c/R*C.xy+C.zw;float l;
  if(pr<.5)l=film(u);
  else if(pr<1.5)l=film(vec2(x*1.5,cv*.30));
  else if(pr<2.5){float s=floor(x*44.),h=.30+.34*sin(T*2.3+s*.61)+.26*sin(T*3.7-s*1.13)+.18*sin(T*1.1+s*2.7);l=smoothstep(1.-h-.05,1.-h+.02,cv)*(.55+.55*(1.-cv));l*=step(.16,fract(x*44.));}
  else if(pr<3.5){vec2 s=floor(vec2(c.x,c.y-Y[2])/(Z*(R.x/Z<130.?2.:4.)));float h=hash(s+floor(T*.7+hash(s*1.7)*3.));l=h>.87?.76:h>.52?.34:.11;}
  else{l=film(vec2(x*1.5+.2,.40+cv*.26))*.9;float d=x-(.5+.62*sin(T*1.15));l+=exp(-d*d*2600.)*1.1+exp(-d*d*90.)*.22;}
  l=clamp((l-.045)*1.55,0.,1.);
  // val od kazalca ali sredine in svetloba ob kazalcu
  float dp=length((c-P.xy)/R.y),dw=length((c-W.xy)/R.y);
  l+=.30*exp(-pow((dw-W.z*1.5)*9.,2.))*(1.-W.z)+P.z*.34*exp(-dp*dp*30.);
  l=clamp(l,0.,1.);
  // vsaka vrstica ima svojo zvezno koordinato, sicer se na robovih pokažejo tanke črte
  float m=0.,mx=clamp((p.x-X.x)/(X.y-X.x),0.,1.);
  for(int k=0;k<4;k++){if(float(k)>=N)break;float a=Y[k],b=Y[k+1]-G,h=texture2D(M,vec2(mx,(float(k)+mix(.0274,.9726,clamp((p.y-a)/(b-a),0.,1.)))/4.)).r;if(p.y>=a&&p.y<b)m=h;}
  if(p.x<=X.x||p.x>=X.y)m=0.;
  m=smoothstep(.35,.65,m);
  float ln=.33+.67*pow(l,.92),rn=mix(.37,.54,l),ro=.17+.20*l,aa=1.15/Z,d=length(q);
  vec3 on=mix(vec3(.125,.195,.50),barva(ln),smoothstep(rn+aa,rn-aa,d));
  vec3 un=mix(vec3(.066,.088,.185),vec3(.18,.245,.53),smoothstep(.36+aa,.36-aa,d));
  vec3 oz=mix(vec3(.0392,.051,.0941),mix(vec3(.066,.088,.170),vec3(.13,.20,.52),l),smoothstep(ro+aa,ro-aa,d)*K);
  vec3 o=mix(oz,mix(un,on,lu),m);
  // zatemnitev ostane modra, podlaga pa enaka kot na strani
  vec3 os=vec3(.0392,.051,.0941);o=os+(o-os)*mix(vec3(.13,.19,.46),vec3(1.),clamp((E-.2)/.8,0.,1.));
  gl_FragColor=vec4(o,1.);
}`;
  const ATLAS = { src: '/stran/slike/posnetek.webp', st: 12, vr: 7, n: 84, fps: 12, w: 150, h: 267 };
  const miruj = matchMedia('(prefers-reduced-motion: reduce)');
  const stene = []; let tece = false, stoji = false, slika = null;
  const slikaPripravljena = new Promise((d, n) => { const i = new Image(); i.decoding = 'async'; i.crossOrigin = 'anonymous'; i.onload = () => d(slika = i); i.onerror = n; i.src = ATLAS.src; }); slikaPripravljena.catch(() => { });

  function Led(cv, moz) {
    const gl = cv.getContext('webgl', { antialias: false, alpha: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const s = { cv, moz, teze: [1, 1, 1, 1], hitr: [0, 0, 0, 0], cilj: [1, 1, 1, 1], luc: [1, 1, 1, 1], lucC: [1, 1, 1, 1], svet: 1, kaz: [0, 0, 0], kazC: 0, val: 1, valX: 0, valY: 0, vidna: true, cas: 0 };
    const senc = (t, k) => { const o = gl.createShader(t); gl.shaderSource(o, k); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
    let tM = null; const u = {};
    const pripravi = () => {
      const pr = gl.createProgram(); gl.attachShader(pr, senc(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, senc(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      for (const k of 'R X T N G Z B E K Y L V C A P W M F'.split(' ')) u[k] = gl.getUniformLocation(pr, k);
      const tek = (e, f) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
      tM = tek(0, gl.LINEAR_MIPMAP_LINEAR); tek(1, gl.LINEAR); gl.uniform1i(u.M, 0); gl.uniform1i(u.F, 1);
      const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) { gl.activeTexture(gl.TEXTURE0); gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
      gl.activeTexture(gl.TEXTURE1); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, slika);
    };
    pripravi();

    // maska: vsaka vrstica je raztegnjena na 2048 x 512, da senčilnik samo še določi višino
    const maska = () => {
      const c = document.createElement('canvas'); c.width = c.height = 2048; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 2048); x.fillStyle = '#fff';
      s.vrste.forEach((v, i) => { const [bx, by, bw, bh] = v.okvir, sx = 2044 / bw, sy = 484 / bh; x.setTransform(sx, 0, 0, sy, 2 - bx * sx, i * 512 + 14 - by * sy); x.fill(new Path2D(v.pot)); });
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tM); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    };
    let kljuc = '';
    s.meri = () => {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; const o = moz.okno(w, h), d = Math.min(devicePixelRatio || 1, w < 700 ? 2 : Math.max(1, Math.min(2, Math.sqrt(3.6e6 / (w * h)))));
      s.w = w; s.h = h; s.d = d; s.o = o; const cw = Math.round(w * d), ch = Math.round(h * d); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; gl.viewport(0, 0, cw, ch); }
      const v = moz.vrste(), nov = v.map(p => p.pot).join('|'); if (nov !== kljuc) { kljuc = nov; s.vrste = v; maska(); }
      s.risi();
    };
    s.korak = dt => {
      s.cas += dt; const n = s.vrste.length;
      for (let i = 0; i < n; i++) { s.hitr[i] += ((s.cilj[i] - s.teze[i]) * 46 - s.hitr[i] * 10.5) * dt; s.teze[i] += s.hitr[i] * dt; s.luc[i] += (s.lucC[i] - s.luc[i]) * Math.min(1, dt * 7); }
      s.kaz[2] += (s.kazC - s.kaz[2]) * Math.min(1, dt * 6); s.val += dt / 2.6; if (s.val > 1.6) { s.val = 0; s.valX = s.kazC ? s.kaz[0] : (moz.sredina || [.5, .5])[0] * s.w; s.valY = s.kazC ? s.kaz[1] : (moz.sredina || [.5, .5])[1] * s.h; }
    };
    s.risi = () => {
      if (!s.w) return; const { d, o } = s, n = s.vrste.length, vs = s.teze.slice(0, n).reduce((p, q) => p + Math.max(.05, q), 0), Y = new Float32Array(5); let y = o.vrh; Y[0] = y * d; for (let i = 0; i < n; i++) { y += (o.dno - o.vrh + o.reza) * Math.max(.05, s.teze[i]) / vs; Y[i + 1] = y * d; }
      const f = (s.cas * ATLAS.fps) % ATLAS.n, i0 = Math.floor(f), W = cv.width, H = cv.height, del = moz.izrez || .60, sx = (W / H) * del * ATLAS.h / ATLAS.w;
      gl.uniform2f(u.R, W, H); gl.uniform2f(u.X, o.levo * d, o.desno * d); gl.uniform1f(u.T, s.cas); gl.uniform1f(u.N, n); gl.uniform1f(u.G, o.reza * d); gl.uniform1f(u.Z, Math.max(3, Math.round(o.dioda * d))); gl.uniform1f(u.B, f - i0); gl.uniform1f(u.E, s.svet); gl.uniform1f(u.K, moz.ozadje ?? 1);
      gl.uniform1fv(u.Y, Y); gl.uniform4fv(u.L, s.luc); gl.uniform4fv(u.V, moz.programi || [0, 0, 0, 0]); gl.uniform4f(u.C, sx, del, sx > 1 ? 0 : (1 - sx) * .62, moz.odmik ?? .015); gl.uniform4f(u.A, ATLAS.st, ATLAS.vr, i0, (i0 + 1) % ATLAS.n);
      gl.uniform3f(u.P, s.kaz[0] * d, s.kaz[1] * d, s.kaz[2]); gl.uniform3f(u.W, s.valX * d, s.valY * d, Math.min(1, s.val)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); s.mrtva = true; cv.closest('[data-led]')?.classList.remove('sveti'); });
    cv.addEventListener('webglcontextrestored', () => { try { pripravi(); } catch { return; } s.mrtva = false; kljuc = ''; cv.width = 1; s.meri(); cv.closest('[data-led]')?.classList.add('sveti'); zazeni(); });
    // opazujemo tudi crke: ko se besedilo pod njimi podaljsa (podatki o dogodku), se premaknejo, platno pa ostane enako veliko
    const mere = new ResizeObserver(() => s.meri()); [cv, ...cv.closest('[data-led]').querySelectorAll('.crke,.noga__logo')].forEach(e => mere.observe(e));
    new IntersectionObserver(([e]) => { s.vidna = e.isIntersecting; zazeni(); }, { rootMargin: '80px' }).observe(cv);
    stene.push(s); s.meri(); return s;
  }

  let prej = 0;
  const zanka = t => { if (miruj.matches || stoji) { tece = false; return; } const dt = Math.min(.05, (t - prej) / 1000 || .016); prej = t; let dela = false; for (const s of stene) if (s.vidna && !s.mrtva) { dela = true; s.pred?.(t / 1000, dt); s.korak(dt); s.risi(); } if (dela && !document.hidden) requestAnimationFrame(zanka); else tece = false; };
  const zazeni = () => { if (tece || stoji || miruj.matches || document.hidden) return; tece = true; prej = performance.now(); requestAnimationFrame(zanka); };
  document.addEventListener('visibilitychange', zazeni); miruj.addEventListener('change', zazeni);

  window.LedStena = async (cv, moz) => {
    try { await slikaPripravljena; } catch { return null; } let s = null;
    try { s = Led(cv, moz); } catch (e) { console.warn('LED-stena ne dela:', e.message); }
    if (!s) return null; if (miruj.matches) { s.cas = moz.mirniCas ?? 0; s.val = 1; s.teze = s.cilj.slice(); s.luc = s.lucC.slice(); s.risi(); } zazeni(); if (stoji) umiri(); return s;
  };
  // ustavljeno: cas stoji, vrstice so takoj na svojem mestu
  const umiri = () => stene.forEach(s => { if (s.mrtva || !s.w) return; s.teze = s.cilj.slice(); s.hitr.fill(0); s.luc = s.lucC.slice(); s.risi(); });
  window.LedStena.ustavi = v => { stoji = v; if (v) umiri(); else zazeni(); };
})();
