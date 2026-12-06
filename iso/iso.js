/* Iso — the hidden wall. Pieces burst out of the middle, land scattered at
   wild sizes, and can be thrown about. Every visit (and every Shuffle) deals
   a new layout. Data: ../data/iso.json, edited in Rig → Website → Iso wall. */
(() => {
  'use strict';
  const wall = document.getElementById('wall');
  const grid = document.querySelector('.iso-grid');
  const word = document.querySelector('.iso-word');
  const focusEl = document.getElementById('focus');
  const focusTitle = document.getElementById('focusTitle');
  const hint = document.getElementById('hint');
  const countEl = document.getElementById('count');
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SIZE = { s: 0.6, m: 1, l: 1.45, xl: 2 };
  const AUTO = [0.5, 0.6, 0.75, 0.9, 1.1, 1.4, 1.8, 2.4];

  if (matchMedia('(hover: none)').matches) hint.textContent = 'Drag them about · tap one to look closer';
  let W = innerWidth, H = innerHeight;
  let pieces = [];
  let topZ = 10;
  let focused = null;
  let par = { x: 0, y: 0, tx: 0, ty: 0 };

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ── layout: size by weight, then best-of-many scatter that dodges overlap
  function layout(stagger) {
    W = innerWidth; H = innerHeight;
    const n = pieces.length;
    if (!n) return;
    const top = 64;
    pieces.forEach((p, i) => {
      p.weight = p.data.size && SIZE[p.data.size] ? SIZE[p.data.size]
        : (i === 0 ? 2 : AUTO[Math.floor(Math.random() * AUTO.length)]);
    });
    const target = W * (H - top) * Math.min(1.15, 0.45 + 0.1 * n);
    const sumW2 = pieces.reduce((a, p) => a + p.weight * p.weight, 0);
    const k = target / sumW2;
    pieces.forEach(p => {
      const ar = p.ar;
      let a = k * p.weight * p.weight;
      let w = Math.sqrt(a * ar), h = w / ar;
      // never blow a raster up past 1.6x its pixels (SVGs scale freely)
      const cap = /\.svg$/i.test(p.data.src) || !p.data.w ? Infinity : (p.data.w * 1.6) / w;
      const fit = Math.min(1, (W * 0.66) / w, ((H - top) * 0.72) / h, cap);
      w *= fit; h *= fit;
      const minW = Math.min(W * 0.28, 90);
      if (w < minW) { w = minW; h = w / ar; }
      p.w = w; p.h = h;
    });
    // big first so the small ones can tuck into the gaps (and sit on top)
    const order = [...pieces].sort((a, b) => b.w * b.h - a.w * a.h);
    const placed = [];
    order.forEach((p, i) => {
      let best = null, bestScore = Infinity;
      for (let t = 0; t < 70; t++) {
        const x = rand(-p.w * 0.1, W - p.w * 0.9);
        const y = rand(top - p.h * 0.08, H - p.h * 0.88);
        let ov = 0;
        for (const q of placed) {
          const ox = Math.max(0, Math.min(x + p.w, q.x + q.w) - Math.max(x, q.x));
          const oy = Math.max(0, Math.min(y + p.h, q.y + q.h) - Math.max(y, q.y));
          ov += ox * oy;
        }
        // some randomness in the score lets pieces pile into each other on purpose
        const score = ov / (p.w * p.h) + Math.random() * 0.45;
        if (score < bestScore) { bestScore = score; best = { x, y }; }
      }
      placed.push({ x: best.x, y: best.y, w: p.w, h: p.h });
      p.tx = best.x; p.ty = best.y; p.ts = 1;
      p.z = 10 + i;
      p.delay = stagger ? i * 55 + rand(0, 60) : 0;
      p.depth = rand(0.25, 1);
      p.fd = Math.random();          // focal plane: how far this piece sits from the lens
      p.el.style.width = p.w + 'px';
      p.el.style.height = p.h + 'px';
      p.el.style.zIndex = p.z;
    });
    topZ = 10 + order.length;
    if (STILL) pieces.forEach(p => { p.x = p.tx; p.y = p.ty; p.s = 1; p.vx = p.vy = p.vs = 0; });
    kick();
  }

  // ── springs
  let running = false, last = 0, t0 = 0;
  function kick() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(step); } }
  function step(now) {
    const dt = Math.min(0.032, (now - last) / 1000); last = now;
    let busy = false;
    par.x += (par.tx - par.x) * Math.min(1, dt * 6);
    par.y += (par.ty - par.y) * Math.min(1, dt * 6);
    if (Math.abs(par.tx - par.x) > 0.05 || Math.abs(par.ty - par.y) > 0.05) busy = true;
    for (const p of pieces) {
      if (p.held) { busy = true; render(p); continue; }
      if (p.delay > 0) { p.delay -= dt * 1000; busy = true; render(p); continue; }
      const K = p.focus ? 170 : 120, D = p.focus ? 20 : 13;
      const ax = K * (p.tx - p.x) - D * p.vx;
      const ay = K * (p.ty - p.y) - D * p.vy;
      const as = 260 * (p.ts - p.s) - 22 * p.vs;
      p.vx += ax * dt; p.vy += ay * dt; p.vs += as * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.s += p.vs * dt;
      if (Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) > 0.3 || Math.abs(p.vx) + Math.abs(p.vy) > 2 ||
          Math.abs(p.ts - p.s) > 0.002 || Math.abs(p.vs) > 0.01) busy = true;
      render(p);
    }
    grid.style.setProperty('--gx', (par.x * 0.35) + 'px');
    grid.style.setProperty('--gy', (par.y * 0.35) + 'px');
    word.style.setProperty('--wx', (par.x * -0.6) + 'px');
    word.style.setProperty('--wy', (par.y * -0.6) + 'px');
    if (busy) requestAnimationFrame(step); else running = false;
  }
  function render(p) {
    const d = p.focus || p.held ? 0 : p.depth;
    p.el.style.transform = `translate3d(${p.x + par.x * d}px, ${p.y + par.y * d}px, 0) scale(${Math.max(0, p.s)})`;
  }

  // ── pointer: parallax, drag + throw, double-click / tap to look closer
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    par.tx = (e.clientX / W - 0.5) * -32;
    par.ty = (e.clientY / H - 0.5) * -24;
    kick();
  }, { passive: true });

  function goneHint() { hint.classList.add('is-gone'); }

  function wire(p) {
    let sx = 0, sy = 0, ox = 0, oy = 0, moved = 0, samples = [];
    p.el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !focused && !pieces.some(q => q.held)) lens(p); });
    p.el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') lensOff(); });
    p.el.addEventListener('pointerdown', e => {
      if (focused) return;
      lens(p);
      e.preventDefault();
      p.el.setPointerCapture(e.pointerId);
      p.held = true; p.delay = 0; p.s = p.ts = 1; p.vs = 0;
      p.el.classList.add('is-held');
      p.el.style.zIndex = ++topZ;
      // fold the parallax offset in so the piece doesn't jump under the finger
      p.x += par.x * p.depth; p.y += par.y * p.depth; p.depth = 0;
      sx = e.clientX; sy = e.clientY; ox = e.clientX - p.x; oy = e.clientY - p.y; moved = 0;
      samples = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
      kick();
    });
    p.el.addEventListener('pointermove', e => {
      if (!p.held) return;
      p.x = e.clientX - ox; p.y = e.clientY - oy;
      moved = Math.max(moved, Math.hypot(e.clientX - sx, e.clientY - sy));
      samples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (samples.length > 6) samples.shift();
      if (moved > 6) goneHint();
    });
    const drop = e => {
      if (!p.held) return;
      p.held = false;
      p.el.classList.remove('is-held');
      const a = samples[0], b = samples[samples.length - 1];
      const dt = Math.max(16, b.t - a.t) / 1000;
      p.vx = (b.x - a.x) / dt; p.vy = (b.y - a.y) / dt;
      if (performance.now() - b.t > 90) p.vx = p.vy = 0;   // let go after holding still: no throw
      p.tx = clamp(p.x + p.vx * 0.2, -p.w * 0.55, W - p.w * 0.45);
      p.ty = clamp(p.y + p.vy * 0.2, -p.h * 0.4, H - p.h * 0.45);
      p.depth = 0;   // stays where it was put, no parallax drift
      if (moved < 6 && e.type === 'pointerup' && e.pointerType !== 'mouse') openFocus(p);
      else if (e.pointerType !== 'mouse') lensOff();
      kick();
    };
    p.el.addEventListener('pointerup', drop);
    p.el.addEventListener('pointercancel', drop);
    p.el.addEventListener('dblclick', () => openFocus(p));
  }

  // ── lens: the piece under the pointer racks into focus, the rest fall away,
  //    each by its own focal distance plus how far it sits from the subject
  let lensOn = null, lensT = null;
  function lens(p) {
    clearTimeout(lensT);
    if (p === lensOn) return;
    lensOn = p;
    document.body.classList.toggle('is-lens', !!p);
    const diag = Math.hypot(W, H);
    for (const q of pieces) {
      if (!p || q === p) { q.el.style.setProperty('--blur', '0px'); q.el.style.setProperty('--dim', '1'); continue; }
      const dz = Math.abs(q.fd - p.fd);
      const dist = Math.hypot((q.tx + q.w / 2) - (p.tx + p.w / 2), (q.ty + q.h / 2) - (p.ty + p.h / 2)) / diag;
      const b = 1.2 + dz * 9 + Math.min(1, dist * 1.6) * 4;
      q.el.style.setProperty('--blur', b.toFixed(1) + 'px');
      q.el.style.setProperty('--dim', (1 - Math.min(0.28, b * 0.02)).toFixed(2));
    }
  }
  // ── idle rack-focus: nobody hovering → the lens drifts slowly from piece to piece
  let idleT = null, rackT = null, racking = false;
  function stopRack() {
    clearTimeout(rackT); rackT = null;
    if (racking) { racking = false; document.body.classList.remove('is-rack'); }
  }
  function rackNext() {
    if (focused || pieces.length < 2) return;
    // a new subject each time, never the same one twice running
    const pool = pieces.filter(q => q !== lensOn);
    const p = pool[Math.floor(Math.random() * pool.length)];
    lensOn = null;      // let lens() re-rack even if it picked the same piece as last time
    lens(p);
    rackT = setTimeout(rackNext, 3600 + Math.random() * 1400);
  }
  function startRack() {
    if (STILL || focused || pieces.length < 2 || document.hidden) return;
    if (pieces.some(q => q.held || q.el.matches(':hover'))) { idleT = setTimeout(startRack, 2600); return; }
    racking = true;
    document.body.classList.add('is-rack');
    rackNext();
  }
  function idleArm() {
    clearTimeout(idleT);
    const was = racking;
    stopRack();
    if (was && !pieces.some(q => q.el.matches(':hover'))) lens(null);
    idleT = setTimeout(startRack, 2600);
  }
  ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach(ev => addEventListener(ev, idleArm, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopRack(); else idleArm(); });

  function lensOff() { clearTimeout(lensT); lensT = setTimeout(() => { if (!focused && !pieces.some(q => q.held)) lens(null); }, 140); }

  function openFocus(p) {
    if (focused) return closeFocus();
    goneHint();
    focused = p;
    lens(p);
    p.home = { x: p.tx, y: p.ty };
    const px = /\.svg$/i.test(p.data.src) || !p.data.w ? Infinity : (p.data.w * 1.6) / p.w;
    const s = Math.max(1, Math.min((W * 0.84) / p.w, ((H - 120) * 0.84) / p.h, 3.2, px));
    p.focus = true;
    p.ts = s;
    p.tx = W / 2 - p.w / 2; p.ty = (H - 40) / 2 - p.h / 2 + 10;
    p.el.classList.add('is-focus');
    focusTitle.textContent = p.data.title || '';
    focusEl.hidden = false;
    document.body.classList.add('is-closeup');
    kick();
  }
  function closeFocus() {
    const p = focused; if (!p) return;
    focused = null;
    p.focus = false; p.ts = 1;
    p.tx = p.home.x; p.ty = p.home.y;
    p.el.classList.remove('is-focus');
    focusEl.hidden = true;
    document.body.classList.remove('is-closeup');
    lensOff();
    kick();
  }
  // the veil lives inside the wall's stacking layer, so the chosen piece can sit above it
  wall.appendChild(focusEl);
  focusEl.addEventListener('click', closeFocus);
  wall.addEventListener('click', e => { if (focused && e.target === wall) closeFocus(); });

  function shuffle() {
    if (focused) closeFocus();
    lens(null);
    goneHint();
    pieces.forEach(p => { p.vx += rand(-400, 400); p.vy += rand(-500, -150); });
    layout(true);
  }
  document.getElementById('shuffle').addEventListener('click', shuffle);
  addEventListener('keydown', e => {
    if (e.key === 'Escape') closeFocus();
    if (e.key === ' ' && !e.repeat) { e.preventDefault(); shuffle(); }
  });
  let rt = null;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (focused) closeFocus(); layout(false); }, 180); });

  // ── load
  fetch('../data/iso.json', { cache: 'no-cache' })
    .then(r => r.ok ? r.json() : { pieces: [] })
    .catch(() => ({ pieces: [] }))
    .then(d => {
      const list = (d.pieces || []).filter(p => p && p.src);
      countEl.textContent = list.length ? `${list.length} piece${list.length !== 1 ? 's' : ''}` : '';
      if (!list.length) {
        hint.hidden = true;
        const e = document.createElement('p');
        e.className = 'iso-empty';
        e.textContent = 'Nothing on the wall yet';
        document.body.appendChild(e);
        return;
      }
      pieces = list.map(data => {
        const el = document.createElement('figure');
        el.className = 'iso-piece';
        const img = new Image();
        img.src = '../' + data.src;
        img.alt = data.title || 'Isometric drawing';
        img.decoding = 'async';
        img.draggable = false;
        el.appendChild(img);
        wall.appendChild(el);
        const p = { el, data, ar: (data.w && data.h) ? data.w / data.h : 1, x: 0, y: 0, s: 0, vx: 0, vy: 0, vs: 0, depth: 0.5 };
        wire(p);
        return p;
      });
      W = innerWidth; H = innerHeight;
      layout(true);
      // burst out of the middle, where the triangle you clicked would land
      pieces.forEach(p => { p.x = W / 2 - p.w / 2; p.y = H / 2 - p.h / 2; p.s = 0; p.vx = rand(-900, 900); p.vy = rand(-1100, 300); });
      if (STILL) pieces.forEach(p => { p.x = p.tx; p.y = p.ty; p.s = 1; p.vx = p.vy = 0; });
      kick();
      setTimeout(goneHint, 9000);
      idleT = setTimeout(startRack, 3200);   // let the burst land, then start pulling focus
    });
})();
