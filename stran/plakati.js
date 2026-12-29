/* Trije dogodki, ki jih se ne izdamo. Za vsakim plakatom se nekaj dogaja, z misko ali prstom pogledas noter, a samo za hip:
   1 priprta vrata, 2 zaroseno steklo, 3 zavesa. Brez dotika zivijo sami; prva slika je berljiva tudi pri miru.
   Podobe so namenoma brez pomena: v kodi ni imena, datuma ali namiga. Svetlobo racuna graficna kartica (WebGL, en skupen canvas za vse tri),
   zanko in gumb za ustavitev poganja OutlyRisba (stran.js). Brez WebGL ostane mirujoce ozadje iz slog.css. */
(() => {
  const plakati = [...document.querySelectorAll('.plakat')].filter(e => /plakat--[123]/.test(e.className)); if (!plakati.length || !window.OutlyRisba) return;
  const G = document.createElement('canvas'), gl = G.getContext('webgl', { alpha: false, antialias: false }); if (!gl) return;

  /* p: x 0-1, y 0-1,333 (navzdol); t cas; u stanje plakata (glej RISE spodaj); rosa: kje je steklo obrisano */
  const SKUPNO = `precision highp float; uniform vec2 mere; uniform float t; uniform vec4 u; uniform sampler2D rosa;
    float nak(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float sum(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(nak(i), nak(i + vec2(1, 0)), f.x), mix(nak(i + vec2(0, 1)), nak(i + vec2(1, 1)), f.x), f.y); }
    float dim(vec2 p){ return sum(p) * .5 + sum(p * 2.1 + 7.3) * .3 + sum(p * 4.3 + 3.1) * .2; }
    float palica(vec2 p, vec2 a, vec2 b, float r){ vec2 q = p - a, s = b - a; return length(q - s * clamp(dot(q, s) / dot(s, s), 0., 1.)) - r; }
    float zlij(float a, float b, float k){ float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
    float clovek(vec2 p, float r, float roka, float m){ p.x += p.y * .1 * (roka + .3); float d = length(p * vec2(1.2, .96)) - r; d = zlij(d, palica(p, vec2(0, r * .8), vec2(0, r * 1.7), r * .42), r * .35);
      float tr = palica(p, vec2(-r * .95, r * 2.5), vec2(r * .95, r * 2.5), r * .78); tr = zlij(tr, palica(p, vec2(-r * .42, r * 3.2), vec2(-r * .3, r * 16.), r * 1.02), r * .8); tr = zlij(tr, palica(p, vec2(r * .42, r * 3.2), vec2(r * .3, r * 16.), r * 1.02), r * .8); d = zlij(d, tr, r * .7);
      if (roka != 0.) { d = zlij(d, palica(p, vec2(roka * r * 1.25, r * 2.35), vec2(roka * r * 2.35, r * .8), r * .5), r * .5); d = zlij(d, palica(p, vec2(roka * r * 2.35, r * .8), vec2(roka * r * 1.75, -r * 1.6), r * .38), r * .25); }
      return smoothstep(m, -m, d); }
    vec3 film(vec3 c, vec2 p){ c *= 1. - .42 * dot(p - vec2(.5, .66), p - vec2(.5, .66)) * 1.7; c = max(c, 0.); c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(.4545)); return c + (nak(gl_FragCoord.xy + fract(t) * 91.) - .5) * .035; }
    vec3 slika(vec2 p);
    void main(){ vec2 p = vec2(gl_FragCoord.x, mere.y - gl_FragCoord.y) / mere.x; gl_FragColor = vec4(film(slika(p), p), 1.); }`;

  // u.x = kot vrat
  const VRATA = `const float L = .23, D = .77, ZG = .2, TLA = 1.06; const vec3 TOPLA = vec3(1., .36, .07), VROCA = vec3(1., .74, .38);
    float ljudje(vec2 p, float m){ float s = 0.; for (int i = 0; i < 4; i++) { float f = float(i), x = L - .12 + mod(t * (.035 + f * .013) + f * .235, D - L + .22), r = .043 + f * .007; s = max(s, clovek(p - vec2(x, .5 - f * .018 - abs(sin(t * 2.8 + f * 1.4)) * .016), r, i == 1 ? 1. : i == 2 ? -1. : 0., m + (3. - f) * .006) * (.8 + f * .066)); } return s; }
    vec3 soba(vec2 p, float m){ float s = exp(-3.2 * length((p - vec2(L + .13, .47)) * vec2(1.2, .8))); vec3 c = mix(vec3(.75, .12, .015), VROCA * 1.55, s) + TOPLA * .22; c *= .5 + .95 * dim(p * vec2(4., 2.6) + vec2(t * .07, t * .11)); return mix(c, vec3(.02, .002, .002), ljudje(p, m)); }
    vec3 slika(vec2 p){
      float a = u.x, W = D - L, OKO = .62, g = 1. / (1. + .72 * sin(a)), rx = .5 + (D - W * cos(a) - .5) * g, reza = max(rx - L, 0.), moc = smoothstep(0., .16, reza); vec3 c;
      float vx = max(max(L - p.x, p.x - D), 0.), vy = max(max(ZG - p.y, p.y - TLA), 0.);
      if (p.y > TLA) {   // tla: svetloba skozi rezo, sence ljudi in odsev na lakiranem lesu
        float s = (p.y - TLA) / .273, x0 = .5 + (p.x - .5 + s * .2) / (1. + s * 1.25), w = .006 + .045 * s, k = smoothstep(L - w, L + w, x0) * smoothstep(rx + w, rx - w, x0), les = .55 + .45 * sum(vec2(x0 * 90., p.y * 7.)), fuga = smoothstep(.0, .035, abs(fract(x0 * 8.) - .5));
        c = vec3(.022, .003, .003) * les + k * (1. - .93 * ljudje(vec2(x0, .75), .012 + s * .03)) * mix(VROCA, TOPLA, s * .8) * (1.35 / (1. + s * 1.9)) * les;
        vec3 o = soba(vec2(p.x, TLA - (p.y - TLA) * 1.4), .05); c += o * .13 * smoothstep(L - .02, L + .03, p.x) * smoothstep(rx + .05, rx - .02, p.x) * (1. - s); c += TOPLA * .1 * moc * exp(-6. * abs(x0 - L - reza * .5)); c *= mix(.45, 1., fuga);
      } else if (vx + vy > 0.) {   // zid in okvir
        float d = max(vx, vy), okv = smoothstep(.062, .058, d), rob = smoothstep(.006, 0., abs(d - .058)) + smoothstep(.005, 0., abs(d - .02)); vec2 naj = vec2(clamp(p.x, L, max(rx, L)), clamp(p.y, ZG, TLA)); float sij = exp(-length(p - naj) * 7.5) * moc;
        c = vec3(.05, .006, .009) * (.55 + .8 * dim(p * 9.)) * (1. - .45 * p.y); c = mix(c, vec3(.032, .004, .005), okv); c += TOPLA * sij * (okv > .5 ? .3 + rob * .9 : .16 + .12 * dim(p * 24.)); c += TOPLA * .015 * rob;
      } else {
        float k = (D - p.x) / max(D - rx, .001), z = mix(ZG, OKO + (ZG - OKO) * g, k), b = mix(TLA, OKO + (TLA - OKO) * g, k);
        if (p.x > rx && p.y > z && p.y < b) {   // krilo vrat: temen lak, svetloba se ujame na robu, na letvah in na kljuki
          vec2 l = vec2(k, (p.y - z) / (b - z)); float letev = 0., polje = 0.; for (int i = 0; i < 2; i++) { vec2 q = abs(l - vec2(.5, i == 0 ? .27 : .74)) - vec2(.31, i == 0 ? .19 : .18); float e = max(q.x, q.y * 1.6); letev += smoothstep(.02, 0., abs(e)) * (q.x > q.y * 1.6 ? sign(l.x - .5) : .5 - float(l.y < (i == 0 ? .27 : .74))); polje += step(e, 0.); }
          c = vec3(.075, .009, .012) * (.7 + .6 * sum(vec2(l.x * 60., l.y * 5.))) * (1. - .3 * polje); c += TOPLA * (.05 + pow(k, 5.) * .34) * moc * (.7 + .3 * polje) + TOPLA * max(-letev, 0.) * .28 * moc + vec3(.09, .012, .014) * max(letev, 0.); c += VROCA * 2.2 * smoothstep(.985, 1., k) * moc;
          vec2 kl = vec2(D + (rx - D) * .885, mix(z, b, .53)); vec2 q = (p - kl) / vec2(.02 * max(.5, cos(a)), .02); float r2 = dot(q, q); c *= 1. - .6 * smoothstep(3., .6, dot(q - vec2(.25, .4), q - vec2(.25, .4))); if (r2 < 1.) { vec3 n = vec3(q, sqrt(1. - r2)); c = vec3(.3, .1, .025) * (.25 + n.z * .4) + VROCA * pow(max(dot(n, normalize(vec3(-.75, -.35, .55))), 0.), 14.) * 2.4 + TOPLA * smoothstep(.35, 1., -n.x) * .9 * moc; }
        } else c = soba(p, .008) * mix(.35, 1., smoothstep(0., .03, p.x - L));
      }
      float m = exp(-9. * abs(p.x - L - reza * .45)) * exp(-1.6 * abs(p.y - .62)); return c + TOPLA * m * moc * .3 * dim(p * 3. + vec2(t * .09, -t * .05));   // dim v zraku
    }`;

  // rosa.a = koliko je steklo obrisano
  const STEKLO = `vec3 barva(float f){ return f < .36 ? vec3(1., .03, .05) : f < .62 ? vec3(1., .4, .1) : f < .86 ? vec3(.02, .75, .66) : vec3(1., .8, .6); }
    vec3 prizor(vec2 p, float m){
      vec3 c = mix(vec3(.004, .05, .058), vec3(.001, .012, .018), p.y / 1.333); for (int i = 0; i < 3; i++) { float f = float(i), k = sin(t * (.5 + f * .17) + f * 2.1) * .5, x = .18 + f * .32 + p.y * k, w = .03 + p.y * .1 + m; c += barva(i == 1 ? .1 : .75) * .2 * exp(-pow((p.x - x) / w, 2.)) * exp(-p.y * 1.1) * (.6 + .4 * sin(t * 2.8 + f)); }
      for (int i = 0; i < 13; i++) { float f = float(i); vec2 q = vec2(fract(f * .618 + .07), .07 + fract(f * .381) * .72) + .02 * vec2(sin(t * .4 + f), cos(t * .33 + f * 2.)); float r = .022 + .05 * fract(f * .73), d = length(p - q), n = r / (r + m * .8); c += barva(fract(f * .29 + .11)) * smoothstep(r + m, r - m - .004, d) * (.55 + .5 * smoothstep(r * .5, r, d)) * n * n * (.65 + .5 * sin(t * 2.8 + f * 1.9)) * 1.25; }
      c += mix(vec3(.75, .05, .05), vec3(.03, .55, .5), smoothstep(.2, .8, p.x + .15 * sin(t * .5))) * exp(-pow((p.y - .8) / .26, 2.)) * (.42 + .12 * sin(t * 2.8));
      for (int i = 0; i < 6; i++) { float f = float(i), v = floor(f / 3.), r = .056 + v * .022; vec2 q = vec2(fract(f * .39 + .12) * 1.06 - .03 + sin(t * .5 + f) * .02, .72 + v * .17 - abs(sin(t * 2.8 + f * 1.3)) * .022); float roka = mod(f, 3.) == 0. ? 1. : mod(f, 3.) == 1. && v > .5 ? -1. : 0., a = clovek(p - q, r, roka, .006 + m * .26), z = clovek(p - q - vec2(.005, .009), r, roka, .012 + m * .26); c = mix(c, vec3(.002, .013, .016) + barva(fract(f * .37)) * max(a - z, 0.) * .45, a * .97); }
      return c; }
    vec3 kaplja(vec2 p, float n, float s){ vec2 q = p * n, i = floor(q); float h = nak(i + s), r = .1 + .27 * fract(h * 7.7); vec2 o = vec2(fract(h * 13.1), fract(h * 31.7)) * .5 - .25, d = (fract(q) - .5 - o) / r; d.y *= .86; float m = smoothstep(1., .82, length(d)) * step(.66, h); return vec3(d * m, m); }
    vec4 polzi(vec2 p, float s, float k){ float n = 6. + s * 3., x = p.x * n + s * 1.7, i = floor(x), h = nak(vec2(i, s + 3.)), T = t * (.045 + .05 * h) + h * 7., y = fract(T) * 1.7 - .15 + .03 * sin(T * 21.), vij = .5 + .25 * sin(p.y * 9. + h * 40.) * .6, r = .1 + .06 * h; vec2 d = vec2((fract(x) - vij) / r, (p.y - y) * n / (r * 1.25)); d.y *= d.y < 0. ? .62 : 1.; float m = smoothstep(1., .85, length(d)), sled = smoothstep(r * .75, r * .35, abs(fract(x) - vij)) * smoothstep(y, y - .03, p.y) * smoothstep(y - .55, y - .05, p.y); return vec4(d * m, m, sled) * step(.35, h); }
    vec3 slika(vec2 p){
      float o = texture2D(rosa, vec2(p.x, p.y / 1.3333)).a; vec3 a = kaplja(p, 17., 1.), b = kaplja(p + .37, 31., 5.); vec4 d = polzi(p, 0., 1.), e = polzi(p, 1., 1.); a *= 1. - .8 * o; b *= (1. - o) * .8;
      vec2 lom = a.xy + b.xy * .7 + d.xy + e.xy; float voda = clamp(max(max(a.z, b.z), max(d.z, e.z)), 0., 1.), cisto = clamp(max(max(o, voda), max(d.w, e.w) * .85), 0., 1.);
      vec3 megla = prizor(p, .1) * 1.7 + vec3(.028, .1, .1) * (.55 + .7 * dim(p * 3.5)) + vec3(.02, .03, .03) * sum(p * 160.), oster = prizor(p - lom * .13, .01) * 1.5 + voda * vec3(.03, .07, .07);
      vec3 c = mix(megla, oster, cisto); c += vec3(.22, .34, .34) * smoothstep(.12, .4, o) * smoothstep(.75, .42, o) * (.25 + .9 * sum(p * 60.)) * .5;   // voda se nabere na robu sledi
      float blesk = pow(max(dot(normalize(vec3(lom, .62)), normalize(vec3(-.5, -.68, .52))), 0.), 26.) * voda; return c * (1. - .4 * voda * smoothstep(.5, 1., length(lom))) + vec3(.9, 1., .96) * blesk * .95; }`;

  // u.x = odprtost, u.y = kje se razmakne, u.z = kje se kdo dotika zavese od zadaj
  const ZAVESA = `const vec3 TOPLA = vec3(1., .4, .1);
    vec3 zadaj(vec2 p){ vec3 c = mix(vec3(.72, .13, .02), vec3(1.7, 1., .46), exp(-2.6 * length((p - vec2(u.y, .4)) * vec2(1.3, .8)))) * (.55 + .8 * dim(p * vec2(3., 2.) - vec2(t * .06, t * .1))); for (int i = 0; i < 4; i++) { float f = float(i), s = mod(f, 2.) * 2. - 1., x = mod(t * (.045 + f * .02) * s + f * .31, 1.3) - .15; c = mix(c, vec3(.025, .003, .002), clovek(p - vec2(x, .5 + f * .03 - abs(sin(t * 2.8 + f)) * .015), .05 + f * .008, s, .022 - f * .004) * (.85 + f * .05)); } return c; }
    vec3 slika(vec2 p){
      float g = u.x * (.16 + 1.02 * smoothstep(0., .7, p.y) - .2 * smoothstep(.95, 1.3, p.y)), sr = mix(.5, u.y, smoothstep(0., .5, p.y)) + sin(t * .9 + p.y * 2.6) * .012 * p.y, s = p.x < sr ? -1. : 1., rob = sr + s * g, d = (p.x - rob) * s, dolz = (.5 + s * .56 - rob) * s, k = d / dolz;
      float hoja = exp(-pow((p.x - u.z) / .13, 2.)) * exp(-pow((p.y - .66) / .4, 2.)), faza = pow(max(k, 0.), .86) * 5.6 + (sum(vec2(k * 4. + s * 9., p.y * 1.1 + 2.)) - .5) * .75 * (.3 + p.y) + sin(t * .75 + k * 4. + p.y * 1.8 + s) * .09 + (p.x - u.z) * hoja * 2.4, v = cos(faza * 6.2832), rebro = v * .5 + .5, spod = 1.215 + .02 * v + .006 * sin(t * .75 + k * 6.);
      vec3 c; float svet = smoothstep(0., .12, u.x);
      if (p.y > spod || d < 0.) {
        c = zadaj(p); if (p.y > spod && d >= 0.) c = TOPLA * (.75 + .5 * svet) * (.5 + .5 * smoothstep(.09, 0., p.y - spod));
        float cevlji = 0.; for (int i = 0; i < 4; i++) { float f = float(i), x = mod(t * (.03 + f * .012) * (mod(f, 2.) * 2. - 1.) + f * .27, 1.2) - .1; cevlji = max(cevlji, smoothstep(.045, .03, abs(p.x - x)) * smoothstep(1.262, 1.25, p.y + abs(sin(t * 2.2 + f)) * .006)); } if (d >= 0.) c *= 1. - .93 * cevlji;
        if (p.y > 1.255) { float q = (p.y - 1.255) / .078; c = vec3(.02, .003, .003) + TOPLA * (.42 * exp(-q * 1.6) + (.75 * svet - g) * exp(-pow((p.x - sr) / (.05 + g * 1.3 + q * .05), 2.))) * (1. - .8 * cevlji) * (.6 + .4 * sum(vec2(p.x * 70., p.y * 9.))); }
      } else {
        float raz = 1. - .55 * hoja; vec3 n = normalize(vec3(sin(faza * 6.2832) * 1.55 * raz * s, .12 - hoja * .2, .62)); float luc = max(dot(n, normalize(vec3(-.55, -.45, .7))), 0.), zadnja = max(dot(n, normalize(vec3(.8, -.1, .35))), 0.), jama = mix(.1, 1., smoothstep(.0, .75, rebro)), lasje = pow(1. - n.z, 1.6);
        float vlakno = .84 + .32 * sum(vec2(k * dolz * 260., p.y * 46.)); vec3 zamet = vec3(.5, .006, .02); c = zamet * (.05 + 1.25 * luc * luc + .22 * zadnja) * jama; c += vec3(1., .07, .07) * lasje * .3 * luc * jama; c += vec3(1., .3, .2) * pow(luc, 9.) * .34; c *= vlakno * mix(.38, 1.12, smoothstep(-.1, .62, p.y)) * mix(1., .6, smoothstep(.8, 1.3, p.y)); c += vec3(.5, .02, .02) * hoja * rebro * .4;
        c += TOPLA * (exp(-d * 30.) * 1.5 + exp(-d * 7.) * .34 * (.35 + rebro)) * svet; c += TOPLA * .5 * exp(-(spod - p.y) * 38.) * (.4 + rebro);
      }
      float zarek = exp(-pow((p.x - sr) / (.035 + g * .9 + p.y * .1), 2.)); return c + TOPLA * zarek * svet * .26 * smoothstep(0., .5, p.y) * (.4 + dim(p * 3. + t * .08)); }`;

  const sestavi = telo => {
    const p = gl.createProgram(); for (const [v, k] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0, 1); }'], [gl.FRAGMENT_SHADER, SKUPNO + telo]]) { const s = gl.createShader(v); gl.shaderSource(s, k); gl.compileShader(s); gl.attachShader(p, s); }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null; return { p, m: Object.fromEntries(['mere', 't', 'u', 'rosa'].map(n => [n, gl.getUniformLocation(p, n)])) };
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

  const blizu = (a, b, dt, hitro) => a + (b - a) * (dt ? 1 - Math.exp(-dt * hitro) : 1), { sin } = Math;
  // stanje: odpri 1 = odprto, 0 = zivi sam, manj kot 0 = se zapira; prst v enotah plakata ali null
  const RISE = {
    1: () => { let kot = .4; return { telo: VRATA, korak: (cas, dt, odpri) => { kot = blizu(kot, odpri > 0 ? 1.12 : odpri < 0 ? .05 : .4 + .07 * sin(cas * .8) + .03 * sin(cas * 2.1), dt, odpri < 0 ? 9 : 5); return [kot, 0, 0, 0]; } }; },
    2: () => {
      const c = document.createElement('canvas'), W = 240, H = 320; c.width = W; c.height = H; const r = c.getContext('2d'); let prej = null, dlan = null, cez = 2.4;
      const lisa = (x, y, v, moc) => { const g = r.createRadialGradient(x, y, v * .45, x, y, v); g.addColorStop(0, `rgba(0,0,0,${moc})`); g.addColorStop(1, 'rgba(0,0,0,0)'); r.fillStyle = g; r.fillRect(x - v, y - v, v * 2, v * 2); };
      const odtis = (x, y, moc) => { for (const [dx, dy, a, b, k] of [[-5, 20, 17, 21, -.2], [9, 22, 15, 20, .2], [-24, -17, 6.4, 13, -.3], [-26, -33, 5.6, 9, -.32], [-9, -26, 6.8, 14, -.08], [-10, -45, 6, 10, -.08], [7, -26, 6.6, 14, .1], [9, -44, 5.8, 9.5, .1], [21, -17, 6, 12, .3], [26, -31, 5.2, 8, .32], [31, 13, 6.4, 14, .85], [40, 3, 5.6, 8, .85]]) { r.save(); r.translate(x + dx, y + dy); r.rotate(k); r.scale(a / 10, b / 10); lisa(0, 0, 14, moc); r.restore(); } };
      odtis(142, 132, .95); for (let i = 0; i < 9; i++) lisa(140 + i * .8, 178 + i * 8, 17 - i * 1.3, .5);
      return { telo: STEKLO, rosa: c, korak: (cas, dt, odpri, prst) => {
        if (dt) { r.globalCompositeOperation = 'destination-out'; r.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt * .5)})`; r.fillRect(0, 0, W, H); r.globalCompositeOperation = 'source-over'; }
        if (prst) { const o = prej || prst, n = Math.max(1, Math.ceil(Math.hypot(prst[0] - o[0], prst[1] - o[1]) * W / 6)); for (let i = 1; i <= n; i++) lisa((o[0] + (prst[0] - o[0]) * i / n) * W, (o[1] + (prst[1] - o[1]) * i / n) * W, 40, .75); prej = prst; } else prej = null;
        // nekdo z druge strani pritisne dlan na steklo in jo potegne dol
        cez -= dt; if (cez < 0 && !prst) { dlan = { x: W * (.3 + (cas * 7.3 % 1) * .42), y: H * (.3 + (cas * 3.1 % 1) * .2), t: 0 }; cez = 5.6; }
        if (dlan && dt) { dlan.t += dt; if (dlan.t < .5) odtis(dlan.x, dlan.y, .16); else if (dlan.t < 1.6) lisa(dlan.x + (dlan.t - .5) * 6, dlan.y + 32 + (dlan.t - .5) * 74, 18 - (dlan.t - .5) * 6, .3); else dlan = null; }
        return [0, 0, 0, 0]; } };
    },
    3: () => { let sirina = .03, kje = .5; return { telo: ZAVESA, korak: (cas, dt, odpri, prst) => { const cilj = odpri > 0 ? .3 : odpri < 0 ? .004 : .034 + .04 * Math.max(0, sin(cas * .8 + 1.2)) ** 3; sirina = blizu(sirina, cilj, dt, cilj < sirina ? 5 : 6); kje = blizu(kje, prst ? Math.min(.72, Math.max(.28, prst[0])) : .5 + .04 * sin(cas * .37), dt, 5); return [sirina, kje, .5 + .43 * sin(cas * .42 + 2.2), 0]; } }; }
  };

  let sestavljeni = {}, gostota = Math.min(1.6, Math.max(1.4, devicePixelRatio || 1))   /* vsaj 1,4: gladki robovi */, pocasi = 0;
  G.addEventListener('webglcontextlost', () => { sestavljeni = null; });
  plakati.forEach(el => {
    const n = +el.className.match(/plakat--(\d)/)[1], s = RISE[n](); let w = 0, h = 0, cas = 3.4 + n * 2.1, prst = null, od = 0, zadnji = 0;
    const r = window.OutlyRisba(el, {
      meri: (a, b) => { w = a; h = b; },
      risi: (px, dt) => {
        if (!sestavljeni) return; const p = sestavljeni[n] ??= sestavi(s.telo); if (!p) return;
        // odpri: 0 samo zivi, 1 odprto; po dobri sekundi se zapre in se odpre znova, ce prst vztraja
        cas += dt; let odpri = 0; if (prst) { od += dt; const f = od % 3.6; odpri = !dt || f < 1.7 ? 1 : f < 2.7 ? -1 : 0; } else if (zadnji > 0 && dt) { zadnji -= dt; odpri = zadnji > .9 ? 1 : -1; }
        // sibka graficna kartica: manj pik, isto gibanje
        if (dt > .04) { if (++pocasi > 24 && gostota > .7) { gostota *= .8; pocasi = 0; } } else if (dt) pocasi = Math.max(0, pocasi - .5);
        const u = s.korak(cas, dt, odpri, prst), W = Math.round(w * gostota), H = Math.round(h * gostota); if (G.width !== W || G.height !== H) { G.width = W; G.height = H; }
        gl.viewport(0, 0, W, H); gl.useProgram(p.p); if (s.rosa) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.rosa);
        gl.uniform2f(p.m.mere, W, H); gl.uniform1f(p.m.t, cas); gl.uniform4f(p.m.u, ...u); gl.uniform1i(p.m.rosa, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); px.drawImage(G, 0, 0, w, h);
      }
    });
    const gumb = el.closest('button') || el, sledi = ev => { const o = el.getBoundingClientRect(); if (!prst) od = 0; prst = [(ev.clientX - o.left) / o.width, (ev.clientY - o.top) / o.width]; r?.osvezi(); }, spusti = () => { if (prst && od < .8) zadnji = 1.9 - od; prst = null; r?.osvezi(); };
    gumb.addEventListener('pointermove', sledi); gumb.addEventListener('pointerdown', ev => { od = 0; sledi(ev); }); ['pointerleave', 'pointercancel', 'pointerup'].forEach(d => gumb.addEventListener(d, ev => { if (d !== 'pointerup' || ev.pointerType !== 'mouse') spusti(); }));
    // tipkovnica (klik brez miske): odpre se na sredini in po dobri sekundi zapre, tudi ce je gibanje ustavljeno
    let ura = 0; gumb.addEventListener('click', ev => { if (ev.detail) return; od = 0; prst = [.5, .62]; r?.osvezi(); clearTimeout(ura); ura = setTimeout(spusti, 1500); });
  });
})();
