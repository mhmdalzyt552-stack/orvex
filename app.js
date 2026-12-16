// ORVEX site: the 3D mark (plain WebGL, no libraries) and the scroll / drag motion.
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const BASE = window.ORVEX_BASE || '';     // set by the WordPress plugin, empty elsewhere
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

// ---------------------------------------------------------------- the mark, pulled into 3D
function mark() {
  const canvas = $('#gl'), gl = canvas.getContext('webgl', { antialias: true, premultipliedAlpha: true });
  if (!gl) { document.documentElement.classList.add('no-webgl'); return; }
  // the six faces of the logo (100 x 100 box, the same as the program's), each with its depth
  const faces = [
    { p: [[4,18],[27,18],[50,58],[50,88]], a: '#B3A4FF', b: '#7B4DFF', z: [-9, 9] },
    { p: [[96,18],[73,18],[50,58],[50,88]], a: '#F0A3BD', b: '#FF3D81', z: [-9, 9] },
    { p: [[17,18],[27,18],[50,58],[50,72]], a: '#7F61D0', b: '#5B3CB0', z: [8, 13] },
    { p: [[83,18],[73,18],[50,58],[50,72]], a: '#D3587F', b: '#B03A6A', z: [8, 13] },
    { p: [[50,12],[50,48],[39,30]], a: '#FFFFFF', b: '#E9E4FF', z: [-5, 15] },
    { p: [[50,12],[61,30],[50,48]], a: '#E4DCFD', b: '#CFC3FA', z: [-5, 15] }
  ];
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const data = [];
  const vert = (x, y, z, n, c) => data.push((x - 50) / 42, (50 - y) / 42, z / 42, ...n, ...c);
  for (const f of faces) {
    const A = rgb(f.a), B = rgb(f.b), ys = f.p.map(q => q[1]), lo = Math.min(...ys), hi = Math.max(...ys);
    const col = y => A.map((v, i) => v + (B[i] - v) * ((y - lo) / (hi - lo)));
    const [back, front] = f.z;
    for (let i = 1; i < f.p.length - 1; i++) for (const [z, n] of [[front, [0,0,1]], [back, [0,0,-1]]])
      for (const q of [f.p[0], f.p[i], f.p[i + 1]]) vert(q[0], q[1], z, n, col(q[1]));
    const cx = f.p.reduce((s, q) => s + q[0], 0) / f.p.length, cy = f.p.reduce((s, q) => s + q[1], 0) / f.p.length;
    f.p.forEach((q, i) => {
      const r = f.p[(i + 1) % f.p.length]; let nx = r[1] - q[1], ny = r[0] - q[0];
      const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
      if (nx * ((q[0] + r[0]) / 2 - cx) + ny * (cy - (q[1] + r[1]) / 2) < 0) { nx = -nx; ny = -ny; }
      const dim = y => col(y).map(v => v * .62);
      for (const [p, z] of [[q, front], [r, front], [r, back], [q, front], [r, back], [q, back]]) vert(p[0], p[1], z, [nx, ny, 0], dim(p[1]));
    });
  }
  const markCount = data.length / 9;
  // dust: a ring around the mark and stars behind it
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const dust = [];
  for (let i = 0; i < 900; i++) {
    const ring = i < 450, a = rnd() * Math.PI * 2, c = rgb(rnd() < .5 ? '#B3A4FF' : '#FF7AA8');
    const r = ring ? 1.75 + rnd() * .75 : 2 + rnd() * 6;
    dust.push(Math.cos(a) * r, ring ? (rnd() - .5) * .16 : (rnd() - .5) * 7, Math.sin(a) * r, ring ? 1 : 0, rnd() * 2.6 + .8, 0, ...c);
  }

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    ['pos', 'nor', 'col'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.linkProgram(p); return p;
  };
  const common = `uniform float yaw,pitch,aspect,dist,lift,scale;
    vec3 turn(vec3 v){float c=cos(yaw),s=sin(yaw);v=vec3(c*v.x+s*v.z,v.y,c*v.z-s*v.x);c=cos(pitch);s=sin(pitch);return vec3(v.x,c*v.y-s*v.z,s*v.y+c*v.z);}
    vec4 project(vec3 v){float z=dist-v.z;float f=2.6;return vec4(v.x*f/aspect,(v.y+lift*z/dist)*f,(z-dist)*.12*z,z);}`;
  const solid = program(`attribute vec3 pos,nor,col;varying vec3 n,c,w;${common}
      void main(){vec3 v=turn(pos*scale);n=turn(nor);c=col;w=v;gl_Position=project(v);}`,
    `precision mediump float;varying vec3 n,c,w;uniform float time;
      void main(){vec3 N=normalize(n);vec3 L=normalize(vec3(-.45,.6,.75));float d=max(dot(N,L),0.);
        vec3 V=normalize(vec3(0.,0.,4.)-w);float s=pow(max(dot(reflect(-L,N),V),0.),26.);float rim=pow(1.-max(dot(N,V),0.),2.5);
        float sweep=smoothstep(.22,0.,abs(w.x+w.y*.6-mod(time*.9,7.)+3.5));
        gl_FragColor=vec4(c*(.52+.6*d)+s*.55+rim*vec3(.45,.25,.8)+sweep*.28,1.);}`);
  const points = program(`attribute vec3 pos,nor,col;varying vec3 c;varying float a;${common}
      uniform float time,dpr;
      void main(){float t=time*(nor.x>.5?.22:.025);float cs=cos(t),sn=sin(t);vec3 v=vec3(cs*pos.x+sn*pos.z,pos.y,cs*pos.z-sn*pos.x);
        if(nor.x>.5){v*=scale;float k=.42;v=vec3(v.x,v.y*cos(k)-v.z*sin(k),v.y*sin(k)+v.z*cos(k));}
        v=turn(v);c=col;a=clamp(.35+v.z*.22,.08,.9);gl_Position=project(v);gl_PointSize=nor.y*dpr*dist/max(dist-v.z,.6);}`,
    `precision mediump float;varying vec3 c;varying float a;
      void main(){float d=length(gl_PointCoord-.5)*2.;float k=smoothstep(1.,0.,d)*a;gl_FragColor=vec4(c*k,k);}`);

  const buffer = arr => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return b; };
  const markBuf = buffer(data), dustBuf = buffer(dust);
  const bind = b => { gl.bindBuffer(gl.ARRAY_BUFFER, b); [0, 1, 2].forEach(i => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }); };

  let w = 0, h = 0, dpr = 1, mx = 0, my = 0, sx = 0, sy = 0, visible = true;
  const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * dpr; canvas.height = h * dpr; };
  size(); addEventListener('resize', () => { size(); if (calm) draw(0); });
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);

  const uni = (p, name, v) => gl.uniform1f(gl.getUniformLocation(p, name), v);
  function draw(ms) {
    const t = ms / 1000, scroll = clamp(scrollY / (h || 1));
    sx += (mx - sx) * .05; sy += (my - sy) * .05;
    const intro = calm ? 1 : ease(clamp(t / 1.6)), narrow = w < h;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const set = p => { gl.useProgram(p); uni(p, 'yaw', Math.sin(t * .6) * .45 + sx * 1.3 + (1 - intro) * 5 + scroll * 3.2); uni(p, 'pitch', sy * .7 - .06 + scroll * .5);
      uni(p, 'aspect', w / h); uni(p, 'dist', narrow ? 9.5 : 7.2); uni(p, 'lift', narrow ? 1.15 : .92); uni(p, 'scale', (.55 + .45 * intro) * (narrow ? 1 : .92)); uni(p, 'time', t); };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); set(solid); bind(markBuf); gl.drawArrays(gl.TRIANGLES, 0, markCount);
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); set(points); uni(points, 'dpr', dpr); bind(dustBuf); gl.drawArrays(gl.POINTS, 0, dust.length / 9); gl.depthMask(true);
  }
  if (calm) draw(2000);
  else (function frame(ms) { if (visible) draw(ms || 0); requestAnimationFrame(frame); })(0);
}

// ---------------------------------------------------------------- scroll: the progress line and the desktop scene
function scroll() {
  const scene = $('#desktop'), device = $('#device'), caps = $$('.cap'), bar = $('#progress'); let queued = false;
  const paint = () => {
    queued = false;
    bar.style.width = clamp(scrollY / (document.documentElement.scrollHeight - innerHeight)) * 100 + '%';
    const r = scene.getBoundingClientRect(), p = clamp(-r.top / (r.height - innerHeight));
    const up = ease(clamp((p + .06) / .2));                       // the screen stands up
    const step = p < .3 ? 0 : p < .52 ? 1 : p < .76 ? 2 : 3;
    caps.forEach((c, i) => c.classList.toggle('on', i === step));
    const window_ = (a, b) => ease(clamp((p - a) / .07)) * (1 - ease(clamp((p - b) / .06)));
    const dock = window_(.3, .5), start = window_(.52, .74), music = ease(clamp((p - .76) / .08));
    const set = (k, v) => device.style.setProperty(k, v);
    set('--rx', (52 * (1 - up) + (dock + start + music) * 9) + 'deg');
    set('--ry', (-14 * dock + 14 * start - 8 * music) + 'deg');
    set('--s', .8 + .2 * up - .08 * (start + music));
    set('--clock', (up * (1 - start)).toFixed(3)); set('--dock', dock.toFixed(3)); set('--start', start.toFixed(3)); set('--music', music.toFixed(3));
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
  addEventListener('resize', paint); paint();
}

// ---------------------------------------------------------------- the ring of programs
function ring() {
  const wrap = $('#ringWrap'), el = $('#ring'), cards = $$('figure', el), step = 360 / cards.length;
  let angle = 0, target = 0, drag = null, held = 0, visible = false;
  const place = () => {
    const r = Math.round(el.offsetWidth / 2 / Math.tan(Math.PI / cards.length)) + 34;
    cards.forEach((c, i) => c.style.transform = `rotateY(${i * step}deg) translateZ(${r}px)`);
    el.dataset.r = r;
  };
  const paint = () => {
    el.style.transform = `translateZ(${-el.dataset.r}px) rotateY(${angle}deg)`;
    cards.forEach((c, i) => { const front = Math.cos((i * step + angle) * Math.PI / 180); c.style.opacity = (.22 + .78 * clamp((front + .4) / 1.4)).toFixed(2); });
  };
  wrap.addEventListener('pointerdown', e => { drag = { x: e.clientX, a: target }; wrap.classList.add('drag'); wrap.setPointerCapture(e.pointerId); });
  wrap.addEventListener('pointermove', e => { if (drag) target = drag.a + (e.clientX - drag.x) * .32; });
  const let_go = () => { if (!drag) return; drag = null; wrap.classList.remove('drag'); target = Math.round(target / step) * step; held = performance.now(); };
  wrap.addEventListener('pointerup', let_go); wrap.addEventListener('pointercancel', let_go);
  $$('[data-turn]').forEach(b => b.addEventListener('click', () => { target = Math.round(target / step) * step + step * +b.dataset.turn; held = performance.now(); }));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(wrap);
  addEventListener('resize', () => { place(); paint(); }); place(); paint();
  setInterval(() => { if (visible && !drag && !calm && performance.now() - held > 5000) target -= step; }, 3200);
  (function frame() { if (visible) { angle += (target - angle) * (calm ? 1 : .09); paint(); } requestAnimationFrame(frame); })();
}

// ---------------------------------------------------------------- small things
function extras() {
  // the wall of covers behind Game Mode: pieces of the library picture's poster row
  const plane = $('#plane');
  for (let i = 0; i < 48; i++) { const c = document.createElement('i'); c.style.backgroundImage = `url(${BASE}assets/wall${(i * 3 + (i >> 3)) % 8}.webp)`; c.style.backgroundPosition = `${(i * 37) % 100}% 50%`; plane.appendChild(c); }

  if (!calm && matchMedia('(pointer: fine)').matches) $$('.tilt').forEach(t => {
    t.addEventListener('pointermove', e => { const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      t.style.setProperty('--tx', (-y * 10).toFixed(2) + 'deg'); t.style.setProperty('--ty', (x * 12).toFixed(2) + 'deg'); });
    t.addEventListener('pointerleave', () => { t.style.removeProperty('--tx'); t.style.removeProperty('--ty'); });
  });

  // clocks
  const img = $('#clockImg'), dots = $('#dots'); let now = 0, timer;
  const show = i => { now = (i + 6) % 6; img.classList.add('turn'); setTimeout(() => { img.src = `${BASE}assets/clock${now}.webp`; img.classList.remove('turn'); }, calm ? 0 : 260); $$('button', dots).forEach((b, k) => b.classList.toggle('on', k === now)); };
  const run = () => { clearInterval(timer); if (!calm) timer = setInterval(() => show(now + 1), 2800); };
  for (let i = 0; i < 6; i++) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'شكل ' + (i + 1)); b.onclick = () => { show(i); run(); }; dots.appendChild(b); }
  dots.firstChild.classList.add('on'); run();

  // the beat: bars move, the panel shakes with the kick (a phone vibrates too)
  const eq = $('#eq'), shaker = $('#shaker'), button = $('#beat'); let playing = null;
  for (let i = 0; i < 22; i++) eq.appendChild(document.createElement('i'));
  const bars = $$('i', eq);
  button.addEventListener('click', () => {
    if (playing) { clearInterval(playing); playing = null; button.textContent = 'شغّل الإيقاع'; bars.forEach(b => b.style.height = ''); shaker.style.translate = ''; return; }
    button.textContent = 'وقّف الإيقاع'; let n = 0;
    playing = setInterval(() => {
      const kick = n % 4 === 0;
      bars.forEach((b, i) => b.style.height = (12 + Math.abs(Math.sin(n * .7 + i * .55)) * (kick ? 88 : 46)) + '%');
      shaker.style.translate = kick && !calm ? `${n % 8 ? 7 : -7}px 0` : '0 0';
      if (kick && navigator.vibrate) navigator.vibrate(45);
      n++;
    }, 125);
  });

  const io = new IntersectionObserver(a => a.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
  $$('.rv').forEach((e, i) => { e.style.transitionDelay = (i % 3) * .08 + 's'; io.observe(e); });
}

try { mark(); } catch (e) { console.error(e); document.documentElement.classList.add('no-webgl'); }
scroll(); ring(); extras();
})();
