/* The task arena and the opening film use the same 24 tasks in category order.
   The arena selects a spread in the book. Preview playback is always explicit.
   In the film, the O rotates and the book folds into the E as the camera pulls back.
   Data comes from main.js and assets/data/task_instructions.js. */
(function () {
  'use strict';
  const site = window.GRIMO_SITE;
  const root = document.getElementById('grimoire');
  if (!site) return;
  const { TASKS, CATEGORIES, VIDEO, openLightbox, fmt } = site;
  const INSTR = window.GRIMO_INSTRUCTIONS || {};
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stacked = window.matchMedia('(max-width: 800px)');
  const NS = 'http://www.w3.org/2000/svg';
  const START_ID = 'T04';                                         // the intro's first spread: the shelved-book task the film opens on
  const SECTION_START_ID = 'T01';                                 // the Tasks section opens on the first task
  const GROUP_GAP = 0.07;                                         // radians between category groups

  // Dial order: by category (same order as CATEGORIES), then by task number.
  const ORDER = Object.keys(CATEGORIES);
  const ring = ORDER.flatMap((c) => TASKS.filter((t) => t.cat === c));
  const N = ring.length;
  const START = Math.max(0, ring.findIndex((t) => t.id === START_ID));
  const SECTION_START = Math.max(0, ring.findIndex((t) => t.id === SECTION_START_ID));
  const step = (2 * Math.PI - GROUP_GAP * ORDER.length) / N;
  const ang = [];
  let a0 = -Math.PI / 2 + GROUP_GAP / 2;
  ORDER.forEach((c) => {
    const n = ring.filter((t) => t.cat === c).length;
    for (let k = 0; k < n; k++) ang.push(a0 + step * (k + 0.5));
    a0 += step * n + GROUP_GAP;
  });
  const degOf = (i) => (ang[i] * 180) / Math.PI + 90;            // needle drawn pointing up (−90°)

  const roman = (n) => [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
    .reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
  function el(tag, attrs, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function h(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  if (root) initSection();
  initIntroBook();

  // Projection of the top ring and the court in tools/render_arena.py.
  function buildArena() {
    const svg = el('svg', {viewBox:'0 0 504 372', class:'arena', 'aria-hidden':'true'});
    const cx = 252, ratio = .615, rise = Math.sqrt(1 - ratio * ratio);
    const cy = 186 - 32 * rise, drop = 27 * rise;
    const pitch = 2 * Math.PI / N;
    const pos = (a, r, z=0) => [cx + r*Math.cos(a), cy + r*ratio*Math.sin(a) + z];
    const xy = (...args) => pos(...args).map(n => n.toFixed(2)).join(' ');
    const wedge = (a, b, outer, inner, z=0) =>
      `M${xy(a,outer)}A${outer} ${outer*ratio} 0 0 1 ${xy(b,outer)}L${xy(b,inner,z)}A${inner} ${inner*ratio} 0 0 0 ${xy(a,inner,z)}Z`;
    const sectors = ring.map((t,i) => {
      const a = Math.PI + pitch*i, b = a + pitch;
      const g = el('g', {class:'arena__sector', style:`--c:${CATEGORIES[t.cat].color}`, 'data-i':i});
      const [x,y] = pos(a + pitch/2, 201);
      g.append(el('title', {}, `${t.id} · ${t.name}`),
        el('path', {d:wedge(a+.002,b-.002,224,174), class:'arena__block'}),
        el('path', {d:wedge(a+.015,b-.015,174,110,drop), class:'arena__seats'}),
        el('path', {d:wedge(a+.003,b-.003,180,175), class:'arena__lip'}),
        el('text', {x,y,class:'arena__num'}, t.id.slice(1)),
        el('path', {d:wedge(a,b,229,110,drop), fill:'transparent'}));
      svg.append(g);
      return g;
    });
    svg.append(el('ellipse',{cx,cy:cy+drop,rx:110,ry:110*ratio,class:'arena__floor'}));
    return {svg, sectors};
  }

  function initSection() {
    const arenaBox = root.querySelector('.grimoire__arena');
    const {svg, sectors} = buildArena();
    arenaBox.append(svg);
    arenaBox.setAttribute('aria-valuemax', N);
    const book = root.querySelector('.book');
    const index = root.querySelector('.book__index');
    const page = root.querySelector('.book__task');
    const count = root.querySelector('.grimoire__count');
    const live = root.querySelector('.grimoire__live');
    const tour = root.querySelector('.grimoire__again');
    const projection = root.querySelector('.projection');
    const light = projection.querySelector('.projection__light');
    const played = new Set();
    let cur = SECTION_START, drag = null, video = null, turn = null, timer = null;

    const categories = ORDER.map(key => {
      const c = CATEGORIES[key];
      const button = h('button');
      button.type = 'button';
      button.textContent = c.label;
      button.style.setProperty('--c', c.color);
      button.addEventListener('click', () => turnTo(ring.findIndex(t => t.cat === key)));
      root.querySelector('.grimoire__categories').append(button);
      return button;
    });

    // Rise from the court only after a choice settles. Scrubbing updates the data immediately.
    function project(delay = 0) {
      projection.getAnimations({subtree:true}).forEach(anim => anim.cancel());
      if (reduceMotion || drag || timer) return;
      const opts = {delay, duration:420, easing:'cubic-bezier(.2,.7,.2,1)', fill:'backwards'};
      light.animate([{opacity:0, transform:'scale(.38,.04)'}, {opacity:1, transform:'none'}], opts);
    }

    function mark(i, delay = 0) {
      const t = ring[i], c = CATEGORIES[t.cat];
      sectors.forEach((g, k) => g.classList.toggle('is-active', k === i));
      categories.forEach((btn, k) => btn.setAttribute('aria-pressed', String(ORDER[k] === t.cat)));
      arenaBox.style.setProperty('--active', c.color);
      projection.querySelector('.projection__task').textContent = t.id;
      project(delay);
      const description = [t.id, t.name].join(' · ');
      arenaBox.setAttribute('aria-valuenow', i + 1);
      arenaBox.setAttribute('aria-valuetext', description);
      count.textContent = `${String(i + 1).padStart(2, '0')} / ${N}`;
      if (!drag && !timer) live.textContent = description;
    }

    function taskPage(t) {
      const c = CATEGORIES[t.cat];
      const panel = h('article', 'pg');
      panel.style.setProperty('--c', c.color);
      panel.innerHTML = `<div class="book__head">
          <span class="book__label"><b>${t.id}</b><span class="pg__divider">/</span>${esc(c.label)}</span>
          <span class="pg__limit">Time limit <b>${t.limit} s</b></span>
        </div>
        <button type="button" class="pg__plate" aria-label="Preview ${esc(t.name)} at ${t.speed}× speed">
          <img src="${VIDEO.poster(t.id)}" alt="" decoding="async" width="960" height="540">
          <span class="pg__speed">Preview · ${t.speed}×</span>
          <span class="pg__play" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg>
            <svg viewBox="0 0 24 24"><path d="M4 10a8 8 0 1 1 1.3 7M4 4v6h6"/></svg>
          </span>
          <span class="pg__progress"><i></i></span>
        </button>
        <h3 class="pg__title">${esc(t.name)}</h3>
        ${INSTR[t.id] ? `<button type="button" class="pg__spell">“${esc(INSTR[t.id])}” <span class="pg__recast"></span></button>` : ''}
        <div class="book__foot">
          <button type="button" class="pg__watch">Watch full demonstration
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 19 19 5M7 5h12v12"/></svg>
          </button>
          <span>${fmt(t.dur)}</span>
        </div>`;
      const plate = panel.querySelector('.pg__plate');
      const spell = panel.querySelector('.pg__spell');
      const markPlayed = () => {
        const replay = played.has(t.id);
        panel.classList.toggle('is-replay', replay);
        if (!spell) return;
        spell.title = replay ? 'Replay the preview' : 'Play the preview';
        spell.querySelector('.pg__recast').textContent = replay ? '↻ cast again' : '▶︎ cast';
      };
      markPlayed();
      plate.addEventListener('click', () => {
        if (!video || video.ended) startVideo(plate, t, markPlayed);
      });
      spell?.addEventListener('click', () => startVideo(plate, t, markPlayed));
      panel.querySelector('.pg__watch').addEventListener('click', () => {
        stopTour();
        openLightbox(t.id);
      });
      return panel;
    }

    // Only a click starts the preview. Keep the same frame on a scroll away and back.
    function startVideo(plate, t, markPlayed) {
      stopTour();
      if (!video) {
        const v = h('video');
        Object.assign(v, {muted:true, playsInline:true, poster:VIDEO.poster(t.id)});
        v.src = VIDEO.preview(t.id);
        const bar = plate.querySelector('.pg__progress i');
        v.addEventListener('timeupdate', () => {
          if (v.duration) bar.style.transform = `scaleX(${v.currentTime / v.duration})`;
        });
        v.addEventListener('playing', () => {
          played.add(t.id);
          markPlayed();
          plate.classList.add('is-playing');
        });
        v.addEventListener('ended', () => plate.classList.remove('is-playing'));
        plate.querySelector('img').replaceWith(v);
        video = v;
      } else video.currentTime = 0;
      video.play().catch(() => plate.classList.remove('is-playing'));
    }

    // The left page stays interactive. Fold inert snapshots over the gutter,
    // leaving the actual controls and their keyboard focus in place.
    function turnPage(to, dir, ms) {
      turn?.cancel();
      if (video) { video.pause(); video = null; }
      const forward = dir > 0;
      const fold = !stacked.matches && !reduceMotion && !drag && ms > 0;
      const previous = page.firstElementChild;
      const copyIndex = () => {
        const copy = index.cloneNode(true);
        copy.querySelector('#arena-hint').removeAttribute('id');
        if (!timer) copy.querySelector('.projection').classList.add('is-folding');
        return copy;
      };
      const front = fold && !forward ? copyIndex() : null;
      cur = to;
      mark(cur, fold ? ms * .88 : 0);
      page.replaceChildren(taskPage(ring[cur]));
      if (!fold) {
        if (!reduceMotion && !drag) page.animate([{opacity:.35},{opacity:1}], {duration:180});
        return;
      }
      const leaf = h('div', 'leaf' + (forward ? '' : ' leaf--backward'));
      leaf.inert = true;
      leaf.setAttribute('aria-hidden', 'true');
      const sheet = panel => {
        const face = h('div', 'book__task paper--b');
        face.append(panel);
        return face;
      };
      leaf.append(forward ? sheet(previous) : front, forward ? copyIndex() : sheet(page.firstElementChild.cloneNode(true)));
      if (!forward) {
        previous.inert = true;
        previous.setAttribute('aria-hidden', 'true');
        previous.classList.add('pg--under');
        page.append(previous);
      }
      book.append(leaf);
      turn = leaf.animate([{transform:'rotateY(0deg)'},{transform:`rotateY(${-180*dir}deg)`}],
        {duration:ms, easing:'cubic-bezier(.4,.04,.22,1)',fill:'forwards'});
      const anim = turn;
      anim.onfinish = anim.oncancel = () => {
        leaf.remove();
        previous.remove();
        if (turn === anim) turn = null;
      };
    }
    function stopTour() {
      clearTimeout(timer);
      timer = null;
      tour.textContent = 'Turn all pages';
    }
    function turnTo(to) {
      stopTour();
      if (cur !== to) turnPage(to, (to-cur+N)%N <= N/2 ? 1 : -1, 480);
      else if (!drag) project();
    }
    function nextTask(dir) { turnTo((cur + dir + N) % N); }
    tour.addEventListener('click', () => {
      if (timer) { stopTour(); mark(cur); return; }
      tour.textContent = 'Stop turning';
      let n = 0;
      function advance() {
        const ms = 360 + 340 * (1 + Math.cos(2*Math.PI*(n+.5)/N));
        timer = ++n < N ? setTimeout(advance, ms) : null;
        if (!timer) stopTour();
        turnPage((cur+1)%N, 1, ms*.84);
      }
      advance();
    });

    // Each numbered stone and its seating block form a single target.
    svg.addEventListener('click', e => {
      const target = e.target.closest('[data-i]');
      if (target) turnTo(Number(target.dataset.i));
    });
    svg.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || !e.target.closest('.arena__sector, .arena__floor')) return;
      drag = {id:e.pointerId, x:e.clientX, y:e.clientY, first:cur, floor:e.target.matches('.arena__floor')};
    });
    svg.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX-drag.x;
      if (!drag.moved) {
        if (Math.hypot(dx, e.clientY-drag.y) < 5) return;
        drag.moved = true;
        svg.setPointerCapture(e.pointerId);
        root.classList.add('is-dragging');
      }
      if (drag.floor) {
        const offset = Math.round(dx / 27);
        turnTo(((drag.first + offset) % N + N) % N);
      } else {
        const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('.arena__sector');
        if (hit && svg.contains(hit)) turnTo(Number(hit.dataset.i));
      }
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      root.classList.remove('is-dragging');
      if (moved) {
        project();
        live.textContent = arenaBox.getAttribute('aria-valuetext');
      }
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('lostpointercapture', endDrag);
    root.querySelectorAll('[data-turn]').forEach(b => b.addEventListener('click', () => nextTask(+b.dataset.turn)));
    arenaBox.addEventListener('keydown', e => {
      switch (e.key) {
        case 'ArrowRight': case 'ArrowUp': nextTask(1); break;
        case 'ArrowLeft': case 'ArrowDown': nextTask(-1); break;
        case 'Home': turnTo(0); break;
        case 'End': turnTo(N - 1); break;
        default: return;
      }
      e.preventDefault();
    });
    let preloaded = false;
    new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) { video?.pause(); return; }
      if (video && !video.ended) video.play().catch(() => {});
      if (!preloaded) {
        preloaded = true;
        project();
        ring.forEach(t => { const img = new Image(); img.src = VIDEO.poster(t.id); });
      }
    }, {threshold:.2}).observe(page);
    page.append(taskPage(ring[cur]));
    window.addEventListener('grimo-scores', () => mark(cur));
    mark(cur);
  }

  /* ── Intro: a small book above the title turns its pages and becomes the title's icon ──
     From when the robot has shelved the book and the camera pulls back (4.2 s into the 14 s intro), the title is up.
     The book above it turns through the tasks from T04 round to T24, speeding up and then slowing down. About 2 s
     before the end the pages clear, a home and then a star stand up from the fold, and the book shrinks into the icon
     beside the name, which moves aside for it, as the video ends (icon: tools/build_brand.py).
     Driven by the intro video's own clock. Times count back from the end of intro.mp4 (14 s); retime them if the film changes. */
  function initIntroBook() {
    const intro = document.getElementById('intro');
    const video = document.getElementById('intro-video');
    if (!intro || !video || reduceMotion) return;
    const slot = intro.querySelector('.intro__title .wordmark__icon');
    const box = intro.querySelector('.intro__end .container');
    if (!slot || !box) return;
    // Times are seconds before the end of the 14 s film (parallel_rooms_v7c). The book is on the shelf and the
    // camera pulls back at 4.2 s. The pages stop in time for the icon to land on the last frame.
    const FROM_END = { show: 9.8, start: 9.5, stop: 2.5, close: 2.2 };
    const SPAN = FROM_END.start - FROM_END.stop;                    // s the pages take from T04 to T24
    // From the film's task round to T24, the last tick before upright (a full turn when the film's task is T24).
    const TOTAL = ((((degOf(N - 1) - degOf(START)) % 360) + 360) % 360) || 360;
    // Speed as a share of the average: 0.4 at the start, up to 1.5 halfway, back down to 0.45 on T04; quintic with no
    // jerk at either end.
    const S0 = 0.4, S1 = 0.45;
    const K3 = 10 * (1 - S0) - 4 * (S1 - S0), K4 = 7 * (S1 - S0) - 15 * (1 - S0), K5 = 6 * (1 - S0) - 3 * (S1 - S0);
    const turnedAt = (p) => TOTAL * (S0 * p + K3 * p ** 3 + K4 * p ** 4 + K5 * p ** 5);            // degrees
    const speedAt = (p) => (TOTAL * (S0 + 3 * K3 * p ** 2 + 4 * K4 * p ** 3 + 5 * K5 * p ** 4)) / SPAN;  // degrees per s

    // The book: a small copy of the Tasks section's book, one spread per task.
    const book = h('div', 'ibook');
    book.setAttribute('aria-hidden', 'true');
    const pl = h('div', 'ibook__page ibook__page--l');
    const plFront = h('div', 'ibook__face');
    pl.append(plFront);
    const pr = h('div', 'ibook__page ibook__page--r');
    const prFront = h('div', 'ibook__face');
    pr.append(prFront);
    book.append(pl, pr);
    box.prepend(book);
    // The same icon at the size of the book, for the change and the flight.
    const icon = slot.cloneNode(true);
    icon.setAttribute('class', 'ibook__icon');
    intro.append(icon);
    const [iBook, iHome, iStar] = ['book', 'home', 'star'].map((n) => icon.querySelector(`.gb-${n}`));

    // The task at an angle of the task ring (degrees): the last one passed.
    const byDeg = ring.map((_, i) => [((degOf(i) % 360) + 360) % 360, i]).sort((x, y) => x[0] - y[0]);
    function pointedAt(deg) {
      const a = (((deg % 360) + 360) % 360) + 0.5;
      let best = byDeg[byDeg.length - 1][1];
      for (const [d, i] of byDeg) { if (d <= a) best = i; else break; }
      return best;
    }

    const leftHTML = (i) => `<span class="ib__head">The Grimoire</span>`
      + `<span class="ib__plate"><img src="${VIDEO.poster(ring[i].id)}" alt="" decoding="async"></span>`
      + `<span class="ib__cap">Plate ${roman(i + 1)}</span><span class="ib__folio">${2 * i + 1}</span>`;
    function rightHTML(i) {
      const t = ring[i], c = CATEGORIES[t.cat], spell = INSTR[t.id];
      return `<span class="ib__id" style="--c:${c.color}">${t.id}</span><span class="ib__name">${esc(t.name)}</span>`
        + `<span class="ib__cat" style="--c:${c.color}">${esc(c.label)}</span><span class="ib__rule"></span>`
        + (spell ? `<span class="ib__spell">“${esc(spell)}”</span>` : '') + `<span class="ib__folio">${2 * i + 2}</span>`;
    }
    const setPages = (i) => { plFront.innerHTML = leftHTML(i); prFront.innerHTML = rightHTML(i); };

    let shown = -1, target = -1, flipping = false, flipMs = 200;  // page turns get quicker as the turning speeds up
    function showPage(i) {
      target = i;
      if (shown < 0 || !intro.classList.contains('is-titled')) { if (!flipping) { shown = i; setPages(i); } return; }
      if (!flipping) flipNext();
    }
    function flipNext() {                                         // one page at a time; skips tasks it cannot keep up with
      if (target === shown || landed || closing) { flipping = false; return; }
      flipping = true;
      const from = shown, to = target;
      shown = to;
      const leaf = h('div', 'ibook__leaf');
      leaf.append(h('div', 'ibook__face', rightHTML(from)), h('div', 'ibook__face ibook__face--back', leftHTML(to)));
      prFront.innerHTML = rightHTML(to);
      book.append(leaf);
      const a = leaf.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }],
        { duration: flipMs, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' });
      a.onfinish = () => { plFront.innerHTML = leftHTML(to); leaf.remove(); flipNext(); };
      a.oncancel = () => { leaf.remove(); flipping = false; };
    }

    let landed = intro.classList.contains('is-ended');           // section link / reload: the plain title
    let run = 0, preloaded = false;
    let closing = 0;                                               // set once the book has started to turn into the icon
    const seen = () => intro.classList.contains('is-titled') && intro.getBoundingClientRect().bottom > 0 && !document.hidden;
    if (landed) book.style.visibility = 'hidden';
    function render() {
      if (landed) return;
      const D = video.duration || 14;
      const t = video.currentTime;
      if (!preloaded && t >= D - FROM_END.show - 3) {             // the 24 plates, a few seconds before they are needed
        preloaded = true;
        ring.forEach((task) => { new Image().src = VIDEO.poster(task.id); });
      }
      const on = t >= D - FROM_END.show;
      if (on !== intro.classList.contains('is-titled')) {
        intro.classList.toggle('is-titled', on);
        intro.classList.toggle('book-pending', on);
      }
      if (closing) return;
      const p = Math.min(1, Math.max(0, (t - (D - FROM_END.start)) / SPAN));
      flipMs = Math.max(70, Math.min(200, (12000 / speedAt(p)) * 0.8));    // ~0.8 of the time between tasks
      showPage(pointedAt(degOf(START) + turnedAt(p)));
      if (p >= 1 && seen()) {                                       // on T24
        const token = closing = ++run;
        bookToIcon(token, (FROM_END.stop - FROM_END.close) * 1000).then(() => { if (token === run) rest(); }).catch(() => {});
      }
    }
    function land() {                                              // the video has ended, or was skipped
      landed = true;
      if (closing && video.ended) return;                          // the icon is about to land
      run++;
      rest();
    }
    function rest() {                                              // the finished title
      book.style.visibility = 'hidden';
      intro.classList.remove('book-pending', 'book-landing');
      cleanUp();
    }

    // The pages clear, the home and the star stand up from the fold, then the whole shrinks into the title's icon.
    async function bookToIcon(token, wait) {
      const live = () => { if (token !== run) throw new Error('cancelled'); };
      const play = (node, frames, duration, delay = 0, easing = 'ease') =>
        node.animate(frames, { duration, delay, easing, fill: 'both' }).finished;
      await new Promise((r) => setTimeout(r, wait)); live();       // let the last page finish turning
      book.querySelectorAll('.ibook__leaf').forEach((n) => n.remove());
      setPages(N - 1);
      // The icon's book is 94 of its 100 units wide, from x = 3, and stands on y = 91.
      const F = intro.getBoundingClientRect(), L = pl.getBoundingClientRect(), R = pr.getBoundingClientRect();
      const bd = parseFloat(getComputedStyle(pl, '::before').left) * -1 || 0;
      const unit = (R.right - L.left + 2 * bd) / 94;
      const x = L.left - bd - 3 * unit - F.left, y = L.bottom + bd - 91 * unit - F.top;
      Object.assign(icon.style, { left: `${x}px`, top: `${y}px`, width: `${100 * unit}px`, height: `${100 * unit}px` });
      icon.classList.add('is-on');
      const lying = 44 * unit / (L.height + 2 * bd);               // the icon's book is lower than the pages
      const ink = [...plFront.children, ...prFront.children];
      await Promise.all([
        ...ink.map((n) => play(n, [{ opacity: 1 }, { opacity: 0 }], 240)),
        play(book, [{ transform: 'none', opacity: 1 }, { transform: `scaleY(${lying})`, opacity: 1, offset: 0.7 }, { transform: `scaleY(${lying})`, opacity: 0 }], 420, 120),
        play(iBook, [{ opacity: 0 }, { opacity: 1 }], 160, 300),
        play(iHome, [{ transform: 'scale(.5, 0)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: 'scale(1.02, 1.1)', offset: 0.6 }, { transform: 'scale(.995, .97)', offset: 0.82 }, { transform: 'none', opacity: 1 }], 560, 440, 'ease-out'),
        play(iStar, [{ transform: 'rotate(-90deg) scale(0)' }, { transform: 'rotate(8deg) scale(1.35)', offset: 0.6 }, { transform: 'none' }], 420, 800, 'ease-out'),
      ]);
      live();
      const T = slot.getBoundingClientRect();
      intro.classList.add('book-landing');                         // the name moves aside
      await play(icon, [{ transform: 'none' }, { transform: `translate(${T.left - F.left - x}px, ${T.top - F.top - y}px) scale(${T.width / (100 * unit)})` }],
        700, 60, 'cubic-bezier(.55, 0, .15, 1)');
      live();
    }

    function cleanUp() {
      [icon, book].forEach((n) => n.getAnimations({ subtree: true }).forEach((a) => a.cancel()));
      icon.classList.remove('is-on');
    }
    function unland() {                                              // the film starts over
      landed = false;
      closing = 0;
      run++;
      intro.classList.remove('is-titled', 'book-pending', 'book-landing');
      cleanUp();
      book.querySelectorAll('.ibook__leaf').forEach((n) => n.remove());
      book.style.visibility = '';
      flipping = false;
      shown = -1;
      render();
    }
    new MutationObserver(() => {
      const ended = intro.classList.contains('is-ended') || intro.classList.contains('is-leaving');   // leaving: skipped
      if (ended && !landed) { render(); land(); } else if (!ended && landed) unland();
    }).observe(intro, { attributes: true, attributeFilter: ['class'] });

    let raf = 0;
    const loop = () => { render(); raf = requestAnimationFrame(loop); };
    video.addEventListener('playing', () => { cancelAnimationFrame(raf); loop(); });
    video.addEventListener('pause', () => cancelAnimationFrame(raf));
    // Closing while the book becomes the icon must also reset the animation for the next viewing.
    intro.addEventListener('close', unland);
    video.addEventListener('seeked', render);
    render();
  }
})();
