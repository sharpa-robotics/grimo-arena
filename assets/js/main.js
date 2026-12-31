/* Site script for index.html, leaderboard.html and rollouts.html: task browser, lazy video, teaser, lightbox, leaderboard
   (full page and the preview on the project page), nav, intro. Each part runs only if its elements exist. */
(function () {
  'use strict';

  /* ── Data ──────────────────────────────────────────────────────────────
     Task names come from the captions of D01_24tasks_montage.mp4.
     Categories and evaluation time limits (`limit`, seconds) follow the setting grimo24_v1.
     `dur` is the length of the full clip in seconds (tools/build_media.py
     writes the same numbers to media-manifest.json); `speed` is the speed-up
     baked into the *_preview.mp4 loop, round(dur / 9).                     */
  const CATEGORIES = {
    rearrange: { label: 'Rearrangement',           short: 'Rearrange',    color: 'var(--c-rearrange)' },
    artic:     { label: 'Articulation',            short: 'Articulation', color: 'var(--c-artic)' },
    assembly:  { label: 'Assembly',                short: 'Assembly',     color: 'var(--c-assembly)' },
    tool:      { label: 'Tool use',                short: 'Tool use',     color: 'var(--c-tool)' },
    wholebody: { label: 'Whole-body coordination', short: 'Whole-body',   color: 'var(--c-wholebody)' },
  };
  // Assembly subtypes, as in the paper (Sec. III, Assembly).
  const SUBTYPES = { insertion: 'Insertion', hooking: 'Hooking', twisting: 'Twisting' };
  const catLabel = (t) => CATEGORIES[t.cat].label + (t.sub ? ' · ' + SUBTYPES[t.sub] : '');

  const TASKS = [
    { id: 'T01', name: 'Return desk stationery',        cat: 'rearrange', limit: 100, dur: 36.43, speed: 4 },
    { id: 'T02', name: 'Return spice bottles',          cat: 'rearrange', limit: 130, dur: 40.63, speed: 5 },
    { id: 'T03', name: 'Set the tableware',             cat: 'rearrange', limit: 120, dur: 27.80, speed: 3 },
    { id: 'T04', name: 'Shelve a desk book',            cat: 'rearrange', limit: 80,  dur: 21.53, speed: 2 },
    { id: 'T05', name: 'Clear cans into the bin',       cat: 'rearrange', limit: 100, dur: 38.67, speed: 4 },
    { id: 'T06', name: 'Put the apple in the fridge',   cat: 'artic',     limit: 120, dur: 54.80, speed: 6 },
    { id: 'T07', name: 'Take a box from the drawer',    cat: 'artic',     limit: 100, dur: 56.07, speed: 6 },
    { id: 'T08', name: 'Take a bowl from the cabinet',  cat: 'artic',     limit: 180, dur: 54.63, speed: 6 },
    { id: 'T09', name: 'Plug in the adapter',           cat: 'assembly', sub: 'insertion',  limit: 60,  dur: 17.23, speed: 2 },
    { id: 'T10', name: 'Hand over a plate to the rack', cat: 'assembly', sub: 'insertion',  limit: 60,  dur: 32.50, speed: 4 },
    { id: 'T11', name: 'Return the kettle to its base', cat: 'assembly', sub: 'insertion',  limit: 60,  dur: 34.83, speed: 4 },
    { id: 'T12', name: 'Hang mugs on the rack',         cat: 'assembly', sub: 'hooking',  limit: 60,  dur: 35.80, speed: 4 },
    { id: 'T13', name: 'Hang the hanger',               cat: 'assembly', sub: 'hooking',  limit: 90,  dur: 24.33, speed: 3 },
    { id: 'T14', name: 'Install a light bulb',          cat: 'assembly', sub: 'twisting',  limit: 160, dur: 54.90, speed: 6 },
    { id: 'T15', name: 'Grind pepper into the pan',     cat: 'assembly', sub: 'twisting',  limit: 100, dur: 35.20, speed: 4 },
    { id: 'T16', name: 'Tongs: food into the pan',      cat: 'tool',      limit: 50,  dur: 19.13, speed: 2 },
    { id: 'T17', name: 'Flip food with a spatula',      cat: 'tool',      limit: 80,  dur: 23.80, speed: 3 },
    { id: 'T18', name: 'Sweep paper balls',             cat: 'tool',      limit: 80,  dur: 22.63, speed: 3 },
    { id: 'T19', name: 'Open and close scissors',       cat: 'tool',      limit: 70,  dur: 27.80, speed: 3 },
    { id: 'T20', name: 'Box to the upper shelf',        cat: 'wholebody', limit: 70,  dur: 23.27, speed: 3 },
    { id: 'T21', name: 'Push the chair under the desk', cat: 'wholebody', limit: 70,  dur: 19.33, speed: 2 },
    { id: 'T22', name: 'Box from floor to shelf',       cat: 'wholebody', limit: 100, dur: 44.70, speed: 5 },
    { id: 'T23', name: 'Serve cups on a tray',          cat: 'wholebody', limit: 180, dur: 93.00, speed: 10 },
    { id: 'T24', name: 'Pan from cabinet to stove',     cat: 'wholebody', limit: 100, dur: 61.93, speed: 7 },
  ];

  // D01 Eval · Grimo24 overview
  const CONDITIONS = {
    A: { label: 'Positions',  note: 'A, positions: new initial states, lighting and room as in data collection' },
    B: { label: 'Lighting',   note: 'B, lighting: the same layouts under other ceiling lights (a stress test)' },
    C: { label: 'Scene',      note: 'C, scene: the same layouts in scenes with a different appearance' },
  };
  // Condition D is evaluated like A, B and C and counts equally in the average. Its results come from
  // assets/data/leaderboard_d.json (tools/sync_d_group.py); two layouts per task have videos.
  const HARD = 'D';
  const HARD_CONDITIONS = {
    D: { label: 'Hard', note: 'D, hard: a stress test whose settings are kept private' },
  };
  const LABELS = { ...CONDITIONS, ...HARD_CONDITIONS };
  // Policies with a pretrained tactile stream.
  const TACTILE_POLICIES = ['touchwam', 'ftp1'];
  // Boards besides the overall one; group entries by policy type.
  const BOARDS = {
    all:       { note: 'The average weights A, B, C and D equally. Policies with incomplete results remain unranked.' },
    classic:   { note: 'Classic imitation learning (IL): policies trained from scratch on the GrimoArena demonstrations, such as ACT or Diffusion Policy.' },
    'vla-wam': { note: 'Vision-language-action and world-action models: pretrained on other data, then fine-tuned on the GrimoArena demonstrations.' },
    agent:     { note: 'Robot-use agents (RUA): a foundation model controls the robot without demonstrations. RAX and ASPIRE are Code-RUAs, whose program is frozen before evaluation. Direct-RUA acts live during the episode.' },
  };
  let policies = [];
  // On the leaderboard page: the same entries with reasoning time counted.
  let countedPolicies = [];

  const VIDEO = {
    task: (id) => `assets/video/tasks/${id}.mp4`,
    preview: (id) => `assets/video/tasks/${id}_preview.mp4`,
    poster: (id) => `assets/poster/tasks/${id}.jpg`,
  };

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

  /* ── Lazy, viewport-aware muted loops ──────────────────────────────────── */
  const loadIO = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const v = e.target;
      if (v.dataset.src && !v.getAttribute('src')) {
        if (v.preload !== 'metadata') v.preload = 'auto';
        v.src = v.dataset.src;
      }
      loadIO.unobserve(v);
    }
  }, { rootMargin: '400px 0px' });

  const playIO = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const v = e.target;
      // Task previews wait behind an open lightbox.
      const behindLightbox = v.closest('.task__btn') && document.getElementById('lightbox')?.open;
      if (e.isIntersecting && !v.dataset.userPaused && !v.ended && !behindLightbox) {
        if (!v.getAttribute('src') && v.dataset.src) v.src = v.dataset.src;
        const p = v.play(); if (p) p.catch(() => {});
      } else if (!e.isIntersecting) {
        v.pause();
      }
    }
  }, { threshold: 0.2 });

  function watchVideo(v) {
    if (v.controls) return;
    // Every task preview on screen plays its loop; off-screen and filtered-out tiles pause.
    // Reduced motion keeps the posters.
    const tile = v.closest('.task__btn');
    if (tile) {
      if (reduceMotion) return;
      loadIO.observe(v);
      playIO.observe(v);
      return;
    }
    // Reduced motion starts on the poster. Full task clips still open on demand.
    if (reduceMotion) {
      v.dataset.userPaused = '1';
    }
    loadIO.observe(v);
    playIO.observe(v);
    if (v.closest('.plate')) addPlaybackButton(v);
  }

  /* ── Task browser ──────────────────────────────────────────────────────── */
  const grid = $('#task-grid');
  let visible = TASKS.slice();

  // One label per category, in the grid's first column beside its tasks; assembly also lists its subtypes.
  function groupHeader(t) {
    const tasks = TASKS.filter((x) => x.cat === t.cat);
    const range = (list) => list.length > 1 ? list[0].id + '–' + list[list.length - 1].id : list[0].id;
    const li = document.createElement('li');
    li.className = 'task-group';
    li.dataset.cat = t.cat;
    li.setAttribute('aria-hidden', 'true');
    li.style.setProperty('--cat', CATEGORIES[t.cat].color);
    li.style.setProperty('--rows', Math.ceil(tasks.length / 5));
    let subs = '';
    const kinds = [...new Set(tasks.map((x) => x.sub).filter(Boolean))];
    if (kinds.length) {
      subs = '<span class="task-group__subs">' + kinds.map((k) =>
        `<span><b>${SUBTYPES[k]}</b>${range(tasks.filter((x) => x.sub === k))}</span>`).join('') + '</span>';
    }
    li.innerHTML = `<span class="task-group__name">${CATEGORIES[t.cat].label}</span>`
      + `<span class="task-group__meta">${range(tasks)} · ${tasks.length} tasks</span>${subs}`;
    return li;
  }

  function buildTasks() {
    const frag = document.createDocumentFragment();
    TASKS.forEach((t, i) => {
      const c = CATEGORIES[t.cat];
      const prev = TASKS[i - 1];
      if (!prev || prev.cat !== t.cat) frag.appendChild(groupHeader(t));
      const li = document.createElement('li');
      li.className = 'task reveal';
      li.dataset.cat = t.cat;
      li.dataset.id = t.id;
      li.innerHTML = `
        <button class="task__btn" type="button" aria-label="${t.id}: ${t.name}. Play full clip">
          <div class="task__plate" style="background-image:url('${VIDEO.poster(t.id)}')">
            <video muted loop playsinline preload="none" data-src="${VIDEO.preview(t.id)}"
                   poster="${VIDEO.poster(t.id)}" aria-hidden="true"></video>
            <span class="task__speed">${t.speed}×</span>
            <span class="task__play"><span><svg viewBox="0 0 16 16"><path d="M5 3.2v9.6L13 8z"/></svg></span></span>
          </div>
          <span class="task__id">${t.id}</span>
          <span class="task__cat" style="--cat:${c.color}">${catLabel(t)}</span>
          <span class="task__duration">${fmt(t.dur)}</span>
          <span class="task__name">${t.name}</span>
        </button>`;
      li.querySelector('button').addEventListener('click', () => openLightbox(t.id));
      frag.appendChild(li);
    });
    grid.appendChild(frag);
  }

  function buildFilters() {
    const bar = $('.filters');
    const counts = TASKS.reduce((m, t) => ((m[t.cat] = (m[t.cat] || 0) + 1), m), {});
    const make = (key, label, n) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.filter = key;
      b.setAttribute('aria-pressed', key === 'all' ? 'true' : 'false');
      if (CATEGORIES[key]) b.style.setProperty('--cat', CATEGORIES[key].color);
      b.innerHTML = `${label}<span class="chip__count">${n}</span>`;
      b.addEventListener('click', () => applyFilter(key));
      bar.appendChild(b);
    };
    make('all', 'All tasks', TASKS.length);
    Object.entries(CATEGORIES).forEach(([k, c]) => make(k, c.label, counts[k] || 0));
  }

  function applyFilter(key) {
    $$('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === key)));
    visible = TASKS.filter((t) => key === 'all' || t.cat === key);
    const ids = new Set(visible.map((t) => t.id));
    $$('.task-group', grid).forEach((li) => li.classList.toggle('is-hidden', key !== 'all' && li.dataset.cat !== key));
    const lead = $('.task-group:not(.is-hidden)', grid);
    $$('.task-group', grid).forEach((li) => li.classList.toggle('is-lead', li === lead));
    $$('.task', grid).forEach((li) => {
      const show = ids.has(li.dataset.id);
      li.classList.toggle('is-hidden', !show);
      if (show) li.classList.add('is-in');
      else $('video', li).pause();
    });
  }

  /* ── Lightbox ──────────────────────────────────────────────────────────── */
  const lb = $('#lightbox');
  const lbVideo = $('#lb-video');
  let current = null;

  function openLightbox(id) {
    const t = TASKS.find((x) => x.id === id);
    if (!t) return;
    current = id;
    const c = CATEGORIES[t.cat];
    $('#lb-id').textContent = t.id;
    $('#lb-title').textContent = t.name;
    $('#lb-cat').textContent = catLabel(t);
    $('#lb-cat').style.setProperty('--dot', c.color);
    $('#lb-dur').textContent = fmt(t.dur);
    $('#lb-limit').textContent = `${t.limit} s`;
    lbVideo.poster = VIDEO.poster(t.id);
    lbVideo.src = VIDEO.task(t.id);
    showDetails(t.id);
    if (!lb.open) {
      $$('.task__btn video').forEach((v) => v.pause());
      lb.showModal(); document.documentElement.classList.add('lb-open');
    }
    const p = lbVideo.play(); if (p) p.catch(() => {});
  }

  // Randomization, success condition and stages of each task, written from the scene files (task_details.json).
  let details = null;
  const html = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function loadDetails() {
    details ??= fetch('assets/data/task_details.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => d.tasks)
      .catch(() => { details = null; return {}; });
    return details;
  }
  async function showDetails(id) {
    const box = $('#lb-details');
    if (!box) return;
    const d = (await loadDetails())[id];
    if (current !== id) return;
    if (!d) { box.innerHTML = ''; return; }
    const ranges = d.randomization.map((r) => `<tr${r.robot ? ' class="is-robot"' : ''}><th>${html(r.name)}</th>`
      + `<td>${html(r.x)}</td><td>${html(r.y)}</td><td>${html(r.yaw)}</td></tr>`).join('');
    const follow = d.followers.length ? `<p class="lb-details__note"><b>Moves along</b> ${d.followers.map((f) =>
      `${html(f.name)} with the ${html(f.follows)}`).join('; ')}.</p>` : '';
    const poses = d.poses.length ? `<p class="lb-details__note"><b>Drawn per episode</b> ${d.poses.map((p) =>
      `${html(p.group)}: ${p.options.map(html).join(' or ')}`).join('; ')}.</p>` : '';
    const rules = (list) => `<ul class="lb-rules">${list.map((r) => `<li>${html(r)}</li>`).join('')}</ul>`;
    const required = d.success.required_stages.length
      ? ` after the required stage${d.success.required_stages.length > 1 ? 's' : ''} ${d.success.required_stages.map(html).join(', ')}` : '';
    const stages = d.stages.map((s, i) => `<li class="${s.final ? 'is-final' : ''}">
        <span class="lb-stage__n">${i + 1}</span>
        <div><p class="lb-stage__name">${html(s.name)}${s.required && !s.final ? '<em>required</em>' : ''}
          <span class="lb-stage__pts">${s.points ? s.points + ' pts' : 'not scored'}</span></p>
        ${rules(s.rules)}<p class="lb-stage__hold">held ${s.hold_s} s</p></div></li>`).join('');
    box.innerHTML = `
      <p class="lb-details__instr">“${html(d.instruction)}”</p>
      <div class="lb-details__grid">
        <div class="lb-details__col">
          <h4>Randomization</h4>
          <p class="lb-details__lead">Each episode shifts the start from the recorded one, uniformly within these ranges; x and y run along and across the robot's starting heading.</p>
          <table class="lb-ranges"><thead><tr><th></th><th>x</th><th>y</th><th>yaw</th></tr></thead><tbody>${ranges}</tbody></table>
          ${follow}${poses}
        </div>
        <div class="lb-details__col">
          <h4>Success</h4>
          <img class="lb-details__img" src="${html(d.success_image)}" alt="The end state of ${html(d.name)}" loading="lazy" width="720" height="480">
          <p class="lb-details__lead">All of these hold for ${d.success.hold_s} s${required}, within the ${d.limit_s} s time limit.</p>
          ${rules(d.success.rules)}
        </div>
        <div class="lb-details__col">
          <h4>Stages</h4>
          <p class="lb-details__lead">The stage score gives partial credit: a success scores 100, a failed episode the points of the stages it reached. A stage marked required must also be reached for success; the others only score.</p>
          <ol class="lb-stages">${stages}</ol>
        </div>
      </div>`;
  }

  function step(delta) {
    const list = visible.length ? visible : TASKS;
    const i = list.findIndex((t) => t.id === current);
    const next = list[(i + delta + list.length) % list.length];
    openLightbox(next.id);
  }

  function closeLightbox() { if (lb.open) lb.close(); }
  // Clean up however the dialog gets closed (Esc, button, backdrop, close()). Watching the `open`
  // attribute is synchronous enough to rely on; the `close` event can arrive late in background tabs.
  function onLightboxClosed() {
    if (lb.open || current === null) return;
    document.documentElement.classList.remove('lb-open');
    lbVideo.pause(); lbVideo.removeAttribute('src'); lbVideo.load(); current = null;
    // Observing again reports each tile's visibility, so the previews on screen resume.
    if (!reduceMotion) $$('.task__btn video').forEach((v) => { playIO.unobserve(v); playIO.observe(v); });
  }
  if (lb) {
    new MutationObserver(onLightboxClosed).observe(lb, { attributes: true, attributeFilter: ['open'] });
    lb.addEventListener('close', onLightboxClosed);
    lb.addEventListener('click', (e) => {
      if (e.target === lb) closeLightbox();                       // click on backdrop
      const s = e.target.closest('[data-step]'); if (s) step(Number(s.dataset.step));
      if (e.target.closest('[data-close]')) closeLightbox();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (!lb || !lb.open) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });

  /* ── Inline footage ─────────────────────────────────────────────────────── */
  // A shared control row keeps the images (including the tactile readouts) unobstructed.
  function addPlaybackButton(video) {
    const frame = video.closest('.plate');
    const controls = document.createElement('div');
    controls.className = 'transport';
    controls.innerHTML = `
      <button class="transport__toggle" type="button" aria-label="Play video">
        <svg class="pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M11 3v10"/></svg>
        <svg class="play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2v12L14 8z"/></svg>
      </button>
      <input type="range" min="0" value="0" step="0.01" aria-label="Seek video">
      <span class="transport__clock" aria-hidden="true"></span>${'sound' in video.dataset ? `
      <button class="transport__sound" type="button">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 7.5v5h3.2L10.5 16V4L6.2 7.5z"/><path class="on" d="M13.2 7.2a4 4 0 0 1 0 5.6m2.3-7.9a7.2 7.2 0 0 1 0 10.2"/><path class="off" d="m13.4 7.8 4.4 4.4m0-4.4-4.4 4.4"/></svg><span></span>
      </button>` : ''}
      <button class="transport__expand" type="button" aria-label="Full screen">
        <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 7V2h5m4 0h5v5M2 11v5h5m4 0h5v-5"/></svg>
      </button>`;
    frame.after(controls);
    const download = $('.transport__download', frame.parentElement);     // only the public edition has one
    if (download) controls.insertBefore(download, $('.transport__expand', controls));
    const toggle = $('button', controls);
    const range = $('input', controls);
    const clock = $('.transport__clock', controls);
    const expand = $('.transport__expand', controls);
    const sync = () => {
      toggle.classList.toggle('is-paused', video.paused);
      toggle.setAttribute('aria-label', video.paused ? 'Play video' : 'Pause video');
      const time = video.currentTime, duration = video.duration;
      range.disabled = !Number.isFinite(duration) || duration <= 0;
      if (range.disabled) return;
      range.max = duration;
      range.value = time;
      range.style.setProperty('--progress', (100 * time / duration) + '%');
      clock.textContent = fmt(Math.floor(time)) + ' / ' + fmt(duration);
      range.setAttribute('aria-valuetext', clock.textContent);
    };
    const changePlayback = () => {
      if (video.paused) {
        delete video.dataset.userPaused;
        if (!video.src) video.src = video.dataset.src;
        video.play().catch(sync);
      } else {
        video.dataset.userPaused = '1';
        video.pause();
      }
    };
    const sound = $('.transport__sound', controls);
    if (sound) {
      const syncSound = () => {
        const on = !video.muted && video.volume > 0;
        sound.classList.toggle('is-on', on);
        sound.setAttribute('aria-pressed', on);
        sound.setAttribute('aria-label', on ? 'Mute the film' : 'Play the film with sound');
        $('span', sound).textContent = on ? 'Sound on' : 'Sound off';
      };
      sound.addEventListener('click', () => {
        video.muted = !video.muted;
        if (!video.muted && video.paused) changePlayback();
      });
      video.addEventListener('volumechange', syncSound);
      syncSound();
    }
    toggle.addEventListener('click', changePlayback);
    video.addEventListener('click', () => { if (!video.controls) changePlayback(); });
    range.addEventListener('input', () => { video.currentTime = +range.value; sync(); });
    // Some embedded browsers expose requestFullscreen but reject it. In that
    // case, enlarge the same figure in place so playback and seeking continue.
    const figure = frame.closest('#film, #reel, .t14-stage');
    const canEnlarge = !!figure?.showPopover;
    expand.hidden = !document.fullscreenEnabled && !video.webkitEnterFullscreen && !canEnlarge;
    if (canEnlarge) {
      figure.addEventListener('toggle', event => {
        if (event.newState !== 'closed') return;
        figure.removeAttribute('popover');
        expand.setAttribute('aria-label', 'Full screen');
      });
    }
    expand.addEventListener('click', async () => {
      if (canEnlarge && figure.matches(':popover-open')) return figure.hidePopover();
      if (document.fullscreenEnabled) {
        video.controls = true;
        try {
          await video.requestFullscreen();
          if (document.fullscreenElement === video) return;
        } catch (_) { /* Use the in-page viewer below. */ }
        video.controls = false;
      } else if (video.webkitEnterFullscreen) {
        return video.webkitEnterFullscreen();
      }
      if (canEnlarge) {
        figure.popover = 'auto';
        figure.showPopover();
        expand.setAttribute('aria-label', 'Exit full screen');
        expand.focus({ preventScroll: true });
      }
    });
    video.addEventListener('fullscreenchange', () => { video.controls = document.fullscreenElement === video; });
    ['loadedmetadata', 'timeupdate', 'play', 'playing', 'pause', 'ended', 'seeked', 'emptied'].forEach(event => video.addEventListener(event, sync));
    if (video.closest('#reel')) addReelChapters(video, controls);
    sync();
  }

  /* Task chapters under the All 24 tasks reel: click or drag across them to jump to a task's first frame. */
  // Seconds in montage.mp4 just after each task's caption has crossfaded in (white caption text matched frame by frame).
  const REEL_STARTS = [0, 5.02, 9.05, 14.65, 17.25, 21.72, 30.32, 35.82, 46.88, 52.35, 59.68, 65.25,
                       69.68, 74.48, 79.82, 84.05, 86.95, 92.55, 97.98, 103.72, 109.25, 114.78, 120.32, 125.88];
  function addReelChapters(video, controls) {
    const row = document.createElement('div');
    row.className = 'chapters';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Tasks in this reel. Click to jump, drag to scrub.');
    const segs = TASKS.map((task, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chapters__task';
      btn.style.setProperty('--cat', CATEGORIES[task.cat].color);
      btn.setAttribute('aria-label', task.id + ': ' + task.name + ' (' + CATEGORIES[task.cat].label + ')');
      btn.innerHTML = `<span class="chapters__bar"><span class="chapters__fill"></span></span>` +
        `<span class="chapters__num">${i + 1}</span>`;
      row.append(btn);
      return { btn, fill: $('.chapters__fill', btn) };
    });
    const tip = document.createElement('div');
    tip.className = 'chapters__tip';
    tip.setAttribute('aria-hidden', 'true');
    row.append(tip);
    // One label per category, spanning its tasks (the five categories are contiguous in the reel).
    const groups = document.createElement('div');
    groups.className = 'chapters__groups';
    const groupEls = Object.keys(CATEGORIES).map((key) => {
      const first = TASKS.findIndex(t => t.cat === key);
      const last = TASKS.length - 1 - [...TASKS].reverse().findIndex(t => t.cat === key);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'chapters__group';
      el.style.setProperty('--cat', CATEGORIES[key].color);
      el.innerHTML = `<span class="chapters__long">${CATEGORIES[key].label}</span><span class="chapters__short">${CATEGORIES[key].short}</span>`;
      el.title = CATEGORIES[key].label + ' · ' + TASKS[first].id + '–' + TASKS[last].id;
      el.addEventListener('click', () => seek(REEL_STARTS[first]));
      groups.append(el);
      return { el, first, last, key };
    });
    controls.append(row);
    controls.append(groups);

    const total = () => (Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 132.5);
    const endOf = (i) => (i + 1 < REEL_STARTS.length ? REEL_STARTS[i + 1] : total());
    const indexAtTime = (t) => {
      let i = REEL_STARTS.length - 1;
      while (i > 0 && t + 0.02 < REEL_STARTS[i]) i--;
      return i;
    };
    const layout = () => {
      segs.forEach(({ btn }, i) => {
        btn.style.left = (100 * REEL_STARTS[i] / total()) + '%';
        btn.style.width = (100 * (endOf(i) - REEL_STARTS[i]) / total()) + '%';
      });
      groupEls.forEach(({ el, first, last }) => {
        el.style.left = (100 * REEL_STARTS[first] / total()) + '%';
        el.style.width = (100 * (endOf(last) - REEL_STARTS[first]) / total()) + '%';
      });
    };

    let current = -1;
    const render = () => {
      const t = video.currentTime, i = indexAtTime(t);
      segs.forEach(({ fill }, k) => {
        const u = k < i ? 1 : k > i ? 0 : Math.min(1, Math.max(0, (t - REEL_STARTS[k]) / (endOf(k) - REEL_STARTS[k])));
        fill.style.transform = `scaleX(${u})`;
      });
      if (i === current) return;
      if (current >= 0) segs[current].btn.removeAttribute('aria-current');
      segs[i].btn.setAttribute('aria-current', 'true');
      groupEls.forEach(({ el, key }) => el.toggleAttribute('data-current', key === TASKS[i].cat));
      current = i;
    };
    let frame = 0;
    const loop = () => { render(); frame = video.paused ? 0 : requestAnimationFrame(loop); };
    video.addEventListener('play', () => { cancelAnimationFrame(frame); loop(); });
    ['timeupdate', 'seeked', 'emptied', 'pause'].forEach(event => video.addEventListener(event, render));

    const seek = (t) => {
      if (!video.src) video.src = video.dataset.src;
      video.currentTime = Math.min(total() - 0.05, Math.max(0, t));
      render();
    };
    const timeAt = (x) => {
      const box = row.getBoundingClientRect();
      return Math.min(0.999, Math.max(0, (x - box.left) / box.width)) * total();
    };
    const showTip = (x, t) => {
      const box = row.getBoundingClientRect();
      const i = indexAtTime(t);
      tip.style.setProperty('--cat', CATEGORIES[TASKS[i].cat].color);
      tip.innerHTML = `<i></i><b>${TASKS[i].id}</b>${TASKS[i].name}<em>${fmt(Math.floor(t))}</em>`;
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.min(box.width - half, Math.max(half, x - box.left)) + 'px';
      row.classList.add('is-tipping');
    };
    // A press jumps to the start of the task under it; dragging scrubs continuously.
    let press = null;
    row.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      row.setPointerCapture(e.pointerId);
      press = { x: e.clientX, scrubbing: false };
      row.classList.add('is-active');
      showTip(e.clientX, REEL_STARTS[indexAtTime(timeAt(e.clientX))]);
    });
    row.addEventListener('pointermove', (e) => {
      if (press && (press.scrubbing || Math.abs(e.clientX - press.x) > 4)) {
        press.scrubbing = true;
        const t = timeAt(e.clientX);
        seek(t);
        showTip(e.clientX, t);
      } else if (!press && e.pointerType === 'mouse') {
        showTip(e.clientX, REEL_STARTS[indexAtTime(timeAt(e.clientX))]);
      }
    });
    const release = (e) => {
      if (press && !press.scrubbing && e.type === 'pointerup') seek(REEL_STARTS[indexAtTime(timeAt(press.x))]);
      press = null;
      row.classList.remove('is-active');
      if (e.pointerType !== 'mouse') row.classList.remove('is-tipping');
    };
    row.addEventListener('pointerup', release);
    row.addEventListener('pointercancel', release);
    row.addEventListener('pointerleave', () => { if (!press) row.classList.remove('is-tipping'); });
    segs.forEach(({ btn }, i) => btn.addEventListener('click', (e) => { if (e.detail === 0) seek(REEL_STARTS[i]); }));
    video.addEventListener('loadedmetadata', layout);
    layout();
    render();
  }

  /* Tactile film */
  const tv = $('#tactile-video');

  // Library layout is independent of the task filters.
  const views = $$('.view-switch button');
  views.forEach(btn => btn.addEventListener('click', () => {
    views.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    grid.classList.toggle('is-list', btn.dataset.view === 'list');
  }));

  /* ── Navigation and section indicator ──────────────────────────────────── */
  const nav = $('.topnav');
  const cover = $('#project');
  const menu = $('.topnav__menu');
  const menuQuery = matchMedia('(max-width: 860px)');
  const setMenu = (open) => {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  };
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  menuQuery.addEventListener('change', () => setMenu(false));
  document.addEventListener('click', (e) => {
    if (!nav.contains(e.target) || e.target.closest('a')) setMenu(false);
  });
  nav.addEventListener('focusout', (e) => { if (!nav.contains(e.relatedTarget)) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); menu.focus(); }
  });

  if (cover) {
    let lastSection;
    const links = $$('.topnav__links a');
    const chapters = $$('main > section[id]');
    const updateNav = () => {
      const onCover = cover.getBoundingClientRect().bottom > nav.offsetHeight;
      nav.classList.toggle('topnav--cover', onCover);
      nav.classList.toggle('is-scrolled', window.scrollY > 8);
      let current = '';
      if (!onCover) {
        for (const el of chapters) {
          if (el.getBoundingClientRect().top > window.innerHeight * .4) break;
          current = '#' + el.id;
        }
        if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) current = '#cite';
      }
      if (current === lastSection) return;
      lastSection = current;
      for (const link of links) {
        // Links to other pages have no hash; Leaderboard names its section on this page.
        const active = !!current && current === (link.dataset.section || link.hash);
        link.classList.toggle('is-active', active);
        if (active) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    };
    window.addEventListener('scroll', updateNav, { passive: true });
    window.addEventListener('resize', updateNav);
    updateNav();
  }

  /* ── Misc ──────────────────────────────────────────────────────────────── */
  $$('[data-soon]').forEach((a) => {
    a.removeAttribute('href');
    a.setAttribute('aria-disabled', 'true');
  });

  const copyBtn = $('#copy-bib');
  if (copyBtn) copyBtn.addEventListener('click', async () => {
    const text = $('#bibtex').innerText.trim();
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      const r = document.createRange(); r.selectNodeContents($('#bibtex'));
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); document.execCommand('copy'); sel.removeAllRanges();
    }
    copyBtn.textContent = 'Copied'; copyBtn.classList.add('is-done');
    setTimeout(() => { copyBtn.textContent = 'Copy'; copyBtn.classList.remove('is-done'); }, 1600);
  });

  /* ── Leaderboard ───────────────────────────────────────────────────────── */
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const conditionKeys = Object.keys(LABELS);
  const keys = ['avg', ...conditionKeys];
  const families = Object.keys(CATEGORIES);
  const categoryTasks = families.map(f => TASKS.flatMap((t, i) => t.cat === f ? [i] : []));
  const allTasks = TASKS.map((_, i) => i);
  const conditionColumns = [
    {key:'avg', label:'Average', title:'Equal weight for A, B, C and D. All four are required.', sort:true},
    ...conditionKeys.map(c => ({key:c, label:`<span class="lb-cond">${c}</span>${LABELS[c].label}`,
      title:LABELS[c].note, sort:true})),
  ];

  // Use the valid episodes and unrounded stage scores from D01 Eval.
  function summary(records, indices, getStage) {
    const counts = [];
    for (const record of records) {
      let s = 0, n = 0;
      for (const i of indices) {
        const wins = record.wins[i], trials = record.trials[i];
        if (!Number.isInteger(trials) || trials <= 0 || !Number.isInteger(wins) || wins < 0 || wins > trials) return null;
        s += wins;
        n += trials;
      }
      counts.push({s, n});
    }
    const stages = records.map(getStage);
    const stage = stages.every(Number.isFinite)
      ? stages.reduce((sum, value) => sum + value, 0) / stages.length
      : null;
    const legacy = records.some(record => record.legacy);
    // With unequal denominators a pooled interval would describe a different estimate.
    if (counts.some(c => c.n !== counts[0].n)) {
      const success = 100 * counts.reduce((sum, c) => sum + c.s / c.n, 0) / counts.length;
      const detail = counts.map((c,i) => conditionKeys[i] + ' ' + c.s + '/' + c.n).join(' · ') + ' · Equal weights';
      return {success, detail, stage, legacy};
    }
    const s = counts.reduce((sum, c) => sum + c.s, 0), n = counts.length * counts[0].n;
    const p = s / n, z = 1.96, den = 1 + z * z / n;
    const mid = (p + z * z / (2 * n)) / den;
    const half = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n) / den;
    const lo = Math.max(0, mid - half) * 100, hi = Math.min(1, mid + half) * 100;
    const detail = `${s}/${n} successful · Wilson 95% interval ${lo.toFixed(1)}–${hi.toFixed(1)}%`;
    return {success:100 * p, lo, hi, detail, stage, legacy};
  }

  /* Results of condition D (an entry of leaderboard_d.json) in the shape of a leaderboard record, or null without
     episodes. An imitation-learning entry whose evaluation has not finished counts as 0, as in the leaderboard table. */
  function hardRecord(d, internal) {
    const sum = list => list.reduce((a, b) => a + b, 0);
    const trials = sum(d.trials), expected = sum(d.expected);
    // A Code-RUA entry pools several rounds and says how many; an imitation-learning entry has none.
    if (d.rounds == null && trials !== expected) {
      const zero = TASKS.map(() => 0);
      return {wins:zero, trials:d.expected, stage:0, categories:categoryTasks.map(() => 0), tasks:zero,
        unfinished:internal ? `Evaluation not finished: ${trials}/${expected} episodes so far, shown as 0 until it is` : ''};
    }
    if (!d.ran) return null;
    const mean = indices => indices.every(i => Number.isFinite(d.stage[i])) ? sum(indices.map(i => d.stage[i])) / indices.length : null;
    return {wins:d.wins, trials:d.trials, stage:mean(allTasks), categories:categoryTasks.map(mean), tasks:d.stage};
  }
  function withHard(entries, hard) {
    if (!hard) return entries;
    const byName = new Map(hard.entries.map(e => [e.name, e]));
    return entries.map(entry => {
      const record = byName.has(entry.name) && hardRecord(byName.get(entry.name), hard.edition !== 'public');
      return record ? {...entry, results:{...entry.results, [HARD]:record}} : entry;
    });
  }

  // D has no results with reasoning time counted: the average then covers A, B and C.
  function prepareEntry(entry, counted) {
    const results = {};
    for (const key of keys) {
      const conditions = key !== 'avg' ? [key] : counted ? Object.keys(CONDITIONS) : conditionKeys;
      if (conditions.some(c => !entry.results[c] || entry.pending?.includes(c))) continue;
      const records = conditions.map(c => entry.results[c]);
      results[key] = {
        total: summary(records, allTasks, r => r.stage),
        cats: categoryTasks.map((tasks, i) => summary(records, tasks, r => r.categories[i])),
        tasks: TASKS.map((_, i) => summary(records, [i], r => r.tasks[i])),
      };
    }
    const unfinished = entry.results[HARD]?.unfinished;
    if (unfinished != null && results[HARD]) {
      for (const score of [results[HARD].total, ...results[HARD].cats, ...results[HARD].tasks]) {
        if (score) Object.assign(score, {detail:unfinished, quiet:true, lo:null, hi:null});
      }
    }
    const board = {'Classic IL':'classic', Agent:'agent', 'Direct-RUA':'agent', VLA:'vla-wam', WAM:'vla-wam'}[entry.type];
    // The data call RAX and ASPIRE "Agent"; both are Code-RUAs.
    const wins = Object.fromEntries(Object.entries(entry.results).map(([c, record]) => [c, record.wins]));
    const type = entry.type === 'Agent' ? 'Code-RUA' : entry.type;
    const typeLabel = TACTILE_POLICIES.includes(entry.name) ? `${type} · tactile` : type;
    return { ...entry, type, typeLabel, board, results, wins };
  }
  const average = r => r.results.avg?.total;
  // Version of the results on show: '' unless the page has a switch (#data-version) and the URL names another version.
  const versionButtons = $$('#data-version [data-version]');
  const versionInURL = () => {
    const wanted = new URLSearchParams(location.search).get('version') || '';
    return versionButtons.some(b => b.dataset.version === wanted) ? wanted : '';
  };
  let version = versionInURL();
  const dataFile = name => `assets/data/${name}${version ? '.' + version : ''}.json`;
  // The Chinese pages (lang.js) keep their language in the address.
  const langQuery = () => document.documentElement.classList.contains('zh') ? {lang: 'zh'} : {};
  const versionQuery = () => version ? {version} : {};
  function showVersion(next) {
    const changed = next !== version;
    version = next;
    versionButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.version === version)));
    if (changed) window.dispatchEvent(new Event('grimo-version'));
  }
  versionButtons.forEach(b => b.addEventListener('click', () => {
    const url = new URL(location.href);
    b.dataset.version ? url.searchParams.set('version', b.dataset.version) : url.searchParams.delete('version');
    history.replaceState(null, '', url);
    showVersion(b.dataset.version);
  }));
  showVersion(version);
  // The leaderboard page ranks the paused results only: there the switch changes the table by task. The rollouts page
  // follows the switch as a whole.
  const switchesTasksOnly = !!$('#lb-table');
  // Results with reasoning time counted (tools/build_reasoning.py); null where the page neither compares nor switches.
  let reasoning = null;
  const RUA = 'Direct-RUA', RUA_LIVE = 'Direct-RUA (real-time)';
  // The leaderboard page reports reasoning time under this condition only, as the paper does.
  const COUNTED = 'A';
  const loadJSON = async (path, signal) => {
    const response = await fetch(path, {cache:'no-cache', signal});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  };
  let reasoningLoad = null;
  const loadReasoning = () => reasoningLoad ??= (versionButtons.length || $('#reasoning') ? loadJSON('assets/data/reasoning.json') : Promise.resolve(null))
    .then(data => { reasoning = data; }).catch(error => { reasoningLoad = null; throw error; });
  const limitText = t => version && reasoning
    ? `${reasoning.limits[t.id][0]} s execution · ${reasoning.limits[t.id][1]} s with reasoning` : `${t.limit} s`;
  /* Entries of one version. Direct-RUA has one entry per version. With reasoning time counted, successes over a time
     limit are taken off. The Code-RUAs show only the conditions they were measured under. */
  function versionEntries(entries, counted) {
    if (!counted) return entries.filter(e => e.name !== RUA_LIVE);
    const live = entries.some(e => e.name === RUA_LIVE);
    return entries.filter(e => !live || e.name !== RUA).map(entry => {
      const name = entry.name === RUA_LIVE ? RUA : entry.name;
      const results = {}, measured = reasoning?.entries[name]?.measured;
      for (const [c, record] of Object.entries(entry.results)) {
        if (measured) {
          if (measured[c]) results[c] = {...record, ...measured[c]};
          continue;
        }
        const late = reasoning?.entries[name]?.late[c] || {};
        results[c] = {...record, wins:record.wins.map((w, i) => w - (late[TASKS[i].id]?.length || 0))};
        // Its stage score was measured with one hour per episode.
        if (name === RUA) Object.assign(results[c], {stage:null, categories:record.categories.map(() => null), tasks:record.tasks.map(() => null)});
      }
      return {...entry, name, results};
    });
  }
  // Version that the loaded results belong to.
  let shownVersion = '';
  // Entries with a few layouts per task (entry.layouts) are marked and never count as the best result.
  const limitedMark = r => r.layouts ? '<sup class="lb-limited" title="Fewer episodes, see the note below the table">†</sup>' : '';

  // Shared by the task projection, table ordering, rank numbers and best-cell emphasis.
  // Use the full values for both comparisons. Only the final display is rounded.
  function compareScores(a, b, metric = 'success') {
    return b[metric] - a[metric] || (metric === 'success' ? (b.stage ?? -1) - (a.stage ?? -1) : 0);
  }
  function bestScore(scores, metric = 'success') {
    return scores.filter(s => Number.isFinite(s?.[metric])).sort((a, b) => compareScores(a, b, metric))[0];
  }
  function taskLeader(id) {
    const i = TASKS.findIndex(t => t.id === id);
    const scores = policies.map(p => p.results.avg?.tasks[i]);
    const best = bestScore(scores);
    if (!best) return null;
    const names = policies.filter((_, k) => scores[k] && compareScores(scores[k], best) === 0).map(p => p.name);
    return {names, success:best.success, stage:best.stage};
  }
  function rankByAverage(rows) {
    const ranks = new Map();
    const sorted = rows.filter(row => average(row) && !row.layouts).sort((a,b) => compareScores(average(a), average(b)));
    sorted.forEach((row, i) => {
      const tied = i > 0 && compareScores(average(sorted[i-1]), average(row)) === 0;
      ranks.set(row, tied ? ranks.get(sorted[i-1]) : i+1);
    });
    return ranks;
  }

  function scoreCell(row, condition, result, metric, best, overview = false, heat = null, first = false) {
    const primary = overview && condition === 'avg';
    const stage = metric === 'stage';
    const value = result?.[metric];
    if (value == null) {
      const missing = row.pending?.includes(condition) ? 'Running' : 'NR';
      return `<td${first ? ' class="lb-first"' : ''}><span class="lb-na">${missing}</span></td>`;
    }
    const rules = !result.legacy ? 'Current stage rules' : condition === 'avg' ? 'Includes earlier stage rules' : 'Earlier stage rules';
    const note = result.quiet ? result.detail : stage ? rules : result.detail + (result.stage == null ? '' :
      ' · Stage score ' + result.stage.toFixed(1));
    const label = value.toFixed(1) + (!stage && overview ? '%' : '');
    const meter = !primary || stage || result.lo == null ? '' : `<span class="lb-meter" aria-hidden="true"><i style="--v:${value/100}"></i><b style="--lo:${result.lo/100};--hi:${result.hi/100}"></b></span>`;
    const tint = heat == null ? '' : ` style="--heat:${heat.toFixed(3)}"`;
    return `<td class="lb-cell${primary ? ' lb-main' : ''}${first ? ' lb-first' : ''}${!row.layouts && best && compareScores(result, best, metric) === 0 ? ' best' : ''}"${tint} title="${note}"><span class="lb-score">${label}</span>${meter}</td>`;
  }

  // Original files and their provenance are listed in assets/img/methods/SOURCES.md.
  // Checkpoint labels are separate from the project or team's unmodified artwork.
  const marks = new Map([
    ['touchwam', ['phanes.png', 'TouchWAM · Phanes AI site icon']],
    ['phoenix', ['openphoenix.webp', 'OpenPhoenix Team']],
    ['dm05', ['dexmal.png', 'DM0.5 · Dexmal']],
    ['openwam', ['openwam.png', 'OpenWAM']],
    ['openwam (g24kd20)', ['openwam.png', 'OpenWAM']],
    ['openwam (tactile)', ['openwam.png', 'OpenWAM · tactile variant', 'T']],
    ['pi0.5', ['physical-intelligence.webp', 'Physical Intelligence · π0.5', '0.5']],
    ['pi0', ['physical-intelligence.webp', 'Physical Intelligence · π0', '0']],
    ['internw0_delta', ['internw0.svg', 'InternW0']],
    ['lingbot_vla', ['robbyant.webp', 'LingBot-VLA · Robbyant']],
    ['dp', ['diffusion-policy.png', 'Diffusion Policy · project site icon']],
    ['GR00T N1.7', ['nvidia.webp', 'GR00T N1.7 · NVIDIA']],
    ['t_rex', ['t-rex.svg', 'T-Rex']],
    ['RAX', ['rax.svg', 'RAX · project site icon']],
    ['ASPIRE', ['aspire.svg', 'ASPIRE · NVIDIA GEAR project site icon']]
  ]);
  // Names as the paper writes them. Data, links and video folders keep the evaluator's names.
  const displayNames = new Map([
    ['touchwam', 'TouchWAM'], ['ftp1', 'FTP-1'], ['internw0_delta', 'InternW0-Δ'], ['phoenix', 'Phoenix'],
    ['openwam', 'OpenWAM'], ['fastwam', 'FastWAM'], ['dm05', 'DM0.5'], ['pi0.5', 'π0.5'], ['pi0', 'π0'],
    ['molmoact2', 'MolmoAct2'], ['lingbot_vla', 'LingBot-VLA'], ['dp', 'DP'], ['act', 'ACT'], ['t_rex', 'T-Rex']
  ]);
  /** Display name of an entry; a checkpoint suffix such as " (tactile)" is kept. */
  function policyName(name) {
    const [, base, suffix = ''] = name.match(/^(.*?)( \(.+\))?$/);
    return (displayNames.get(base) ?? base) + suffix;
  }
  function methodMark(name, inTable = false) {
    const mark = marks.get(name);
    if (!mark) {
      // No project mark: the initial in a ring.
      const initial = policyName(name).match(/[A-Za-z0-9]/)?.[0].toUpperCase() ?? '';
      return `<span class="method-mark method-mark--letter" aria-hidden="true"><span>${esc(initial)}</span></span>`;
    }
    const [file, source, version] = mark;
    return `<span class="method-mark" aria-hidden="true"${version ? ' data-version="' + esc(version) + '"' : ''}>` +
      `<img src="assets/img/methods/${file}" alt="" width="24" height="24"${inTable ? ' title="' + esc(source) + '"' : ''}></span>`;
  }
  // Videos of each entry and task: rollouts.html, built by tools/build_rollouts.py.
  // Links in the table by task keep the switch's version.
  const rolloutsLink = (policy, task, byTask = false) => 'rollouts.html?' + new URLSearchParams(
    {...(policy ? {policy, ...(task ? {task} : {})} : {task}), ...(byTask ? versionQuery() : {}), ...langQuery()}).toString();
  // A visible cue that a row opens its videos; the name link already serves keyboards and screen readers.
  const playLink = (href) => `<a class="lb-play" href="${href}" tabindex="-1" aria-hidden="true">` +
    '<svg viewBox="0 0 10 10"><path d="M2 1v8l7-4z"/></svg><span>Videos</span></a>';
  const signedChange = x => (Math.abs(x) < .05 ? '' : x < 0 ? '−' : '+') + Math.abs(x).toFixed(1);
  // The result under COUNTED with reasoning time counted and its change in points; a dash where the result is kept.
  function countedCell(row, ranked, metric) {
    const result = row?.results[COUNTED]?.total, value = result?.[metric], excluded = ranked.results[COUNTED]?.total[metric];
    if (value == null || excluded == null) return '<td class="lb-counted"><span class="lb-na">NR</span><span class="lb-change"></span></td>';
    const tested = !!reasoning?.entries[row.name], change = value - excluded;
    return `<td class="lb-counted" title="${metric === 'stage' ? 'Reasoning time counted' : result.detail}"><span>${value.toFixed(1)}${metric === 'stage' ? '' : '%'}</span>` +
      `<span class="lb-change${tested && change <= -2 ? ' is-drop' : ''}">${tested ? signedChange(change) : '–'}</span></td>`;
  }
  function renderSummary(table, rows, ranks, metric, sortKey, sortDir) {
    const preview = table.id === 'lb-preview';
    // The result with reasoning time counted stands last, outside the preview on the home page.
    const live = preview ? null : new Map(countedPolicies.map(r => [r.name, r]));
    const columns = [{key:'rank', label:'Rank'}, {key:'name', label:'Policy', sort:true}, {key:'type', label:'Type'},
      ...conditionColumns];
    if (live) columns.push({key:'counted', sort:true,
      label:`<span class="lb-cond">${COUNTED}</span><span class="lb-counted__name">${CONDITIONS[COUNTED].label}</span>`,
      title:`${CONDITIONS[COUNTED].label} with reasoning time counted`});
    const head = columns.map(c => {
      const sorted = c.key === sortKey ? (sortDir < 0 ? 'descending' : 'ascending') : '';
      const button = !preview && c.sort ? `<button class="lb-sort" type="button" data-key="${c.key}">${c.label}</button>` : c.label;
      return `<th class="${keys.includes(c.key) ? '' : c.key === 'counted' ? 'lb-counted' : 'l'}" scope="col"${c.title ? ' title="' + esc(c.title) + '"' : ''}${sorted ? ' aria-sort="' + sorted + '"' : ''}>${button}${c.key === 'counted' ? '<span class="lb-change">Change</span>' : ''}</th>`;
    }).join('');
    const best = Object.fromEntries(keys.map(c => [c, bestScore(rows.filter(r => !r.layouts).map(r => r.results[c]?.total), metric)]));
    const body = rows.map(r => {
      const rank = ranks.get(r);
      return `<tr data-policy="${esc(r.name)}">
        <td class="l">${rank ? '<span class="lb-rank lb-rank--' + rank + '">' + rank + '</span>' : '—'}</td>
        <th class="l" scope="row">${preview ? '' : methodMark(r.name, true)}<a class="lb-policy" href="${rolloutsLink(r.name)}">${esc(policyName(r.name))}${limitedMark(r)}</a>${playLink(rolloutsLink(r.name))}</th>
        <td class="l lb-soft">${esc(r.typeLabel)}</td>
        ${keys.map(c => scoreCell(r, c, r.results[c]?.total, metric, best[c], true)).join('')}${live ? countedCell(live.get(r.name), r, metric) : ''}
      </tr>`;
    }).join('');
    const empty = `<tr class="lb-empty"><td colspan="${columns.length}">No results reported for this board.</td></tr>`;
    const groups = live ? '<tr class="lb-groups"><td></td><td></td><td></td><td colspan="' + conditionColumns.length + '"><span>Reasoning time excluded</span></td><td class="lb-counted"><span>Reasoning time counted</span></td></tr>' : '';
    table.innerHTML = `<thead>${groups}<tr>${head}</tr></thead><tbody>${body || empty}</tbody>`;
  }

  function buildLeaderboardPreview() {
    const table = $('#lb-preview');
    if (!table) return;
    const ranks = rankByAverage(policies);
    const top = [...ranks.keys()].slice(0, 5);
    if (!top.length) return;
    table.parentElement.hidden = false;
    renderSummary(table, top, ranks, 'success');
  }

  /* Bar chart of every policy with results for all conditions, grouped as in the paper and best average first. The
     rates under D are so low that every D bar carries its number. */
  const BENCH_GROUPS = [
    {label:'Robot-use agents', kind:'rua', families:[{key:'RUA'}]},
    {label:'Imitation learning', kind:'il', families:[
      {key:'Tactile', label:'Tactile'}, {key:'WAM', label:'World action models'},
      {key:'VLA', label:'Vision-language-action'}, {key:'Classic IL', label:'Classic'}]},
  ];
  const benchFamily = r => TACTILE_POLICIES.includes(r.name) ? 'Tactile' : r.board === 'agent' ? 'RUA' : r.type;
  function buildBenchChart() {
    const figure = $('#bench');
    if (!figure) return;
    const rows = [...rankByAverage(policies).keys()];
    if (!rows.length) return;
    const rate = (r, c) => r.results[c].total.success;
    const max = Math.max(20, 20 * Math.ceil(Math.max(...rows.flatMap(r => conditionKeys.map(c => rate(r, c)))) / 20));
    const ticks = Array.from({length: max / 20 + 1}, (_, i) => 20 * i);
    $('.bench__legend', figure).innerHTML = conditionKeys.map(c =>
      `<span title="${esc(LABELS[c].note)}"><i data-kind="rua" data-cond="${c}"></i><i data-kind="il" data-cond="${c}"></i>${c}&ensp;${esc(LABELS[c].label)}</span>`).join('');
    const column = r => {
      const text = conditionKeys.map(c => `${c} ${LABELS[c].label} ${rate(r, c).toFixed(1)}%`);
      return `<a class="bench__policy" href="${rolloutsLink(r.name)}" aria-label="${esc(policyName(r.name) + ': ' + text.join(', '))}">` +
        `<span class="bench__bars">${conditionKeys.map(c => `<i data-cond="${c}" style="--v:${rate(r, c) / max}">${c === 'A' || c === HARD ? `<b>${rate(r, c).toFixed(1)}</b>` : ''}</i>`).join('')}</span>` +
        `<span class="bench__name">${esc(policyName(r.name))}</span>` +
        `<span class="bench__tip" aria-hidden="true"><strong>${esc(policyName(r.name))}</strong>${conditionKeys.map(c =>
          `<span><i data-cond="${c}"></i>${esc(LABELS[c].label)}<em>${rate(r, c).toFixed(1)}%</em></span>`).join('')}</span></a>`;
    };
    $('.bench__plot', figure).innerHTML =
      `<div class="bench__grid" aria-hidden="true">${ticks.map(t => `<span style="--v:${t / max}">${t}</span>`).join('')}</div>` +
      BENCH_GROUPS.map(g => {
        const families = g.families.map(f => ({...f, rows: rows.filter(r => benchFamily(r) === f.key)})).filter(f => f.rows.length);
        if (!families.length) return '';
        const size = families.reduce((sum, f) => sum + f.rows.length, 0);
        return `<section class="bench__group" data-kind="${g.kind}" style="--n:${size}" aria-label="${g.label}"><div class="bench__families">` +
          families.map(f => `<div class="bench__family" style="--n:${f.rows.length}"><div class="bench__policies">${f.rows.map(column).join('')}</div>` +
            `<span class="bench__label">${f.label || g.label}</span></div>`).join('') +
          `</div>${families.length > 1 ? `<h3 class="bench__title">${g.label}</h3>` : ''}</section>`;
      }).join('');
    figure.hidden = false;
  }

  // cond 'all' shows A, B and C side by side for every entry; cells are tinted by value relative to the table's best.
  function renderMatrix(rows, cond, metric) {
    const matrix = $('#lb-matrix');
    const isStage = metric === 'stage';
    const all = cond === 'all';
    // The public edition has no videos with reasoning time counted: the table then links nowhere.
    const videos = !version || 'videos' in $('#data-version').dataset;
    const link = (href, text) => videos ? `<a href="${href}">${text}</a>` : text;
    const conds = all ? conditionKeys : [cond];
    const listed = conditionKeys.slice(0, -1).join(', ') + ' and ' + conditionKeys.at(-1);
    const title = isStage ? 'Stage score (0–100)' : 'Success rate (%)';
    matrix.setAttribute('aria-label', title + ' by task and category · ' +
      (all ? listed : cond === 'avg' ? 'Average' : LABELS[cond].label));
    $('#lb-detail-note').textContent = (isStage ? 'Stage score out of 100' : 'Success rate (%)') +
      (all ? ' under ' + listed : '') + ' · Bold marks the best' + (all ? ' per condition' : '') +
      ' · Darker cells score higher' + (videos ? ' · Select a cell to watch its videos.' : '.') + (version ? ` Reasoning time counted, condition ${COUNTED} only.` : '');
    matrix.classList.toggle('lb-matrix--all', all);
    matrix.classList.toggle('lb-matrix--plain', !videos);
    const lines = [['lb-sum', 'All tasks', r => r.total, '']];
    families.forEach((f, i) => {
      lines.push(['lb-group', esc(CATEGORIES[f].label), r => r.cats[i], '']);
      categoryTasks[i].forEach(j => {
        const t = TASKS[j];
        lines.push(['', `${link(rolloutsLink('', t.id, true), `<b>${t.id}</b>${esc(t.name)}`)}<span class="lb-limit">${version && reasoning ? reasoning.limits[t.id].join(' / ') : t.limit} s</span>`,
          r => r.tasks[j], t.id]);
      });
    });
    let top = 0;
    for (const [, , get] of lines) for (const r of rows.filter(r => !r.layouts)) for (const c of conds) {
      const value = r.results[c] && get(r.results[c])?.[metric];
      if (Number.isFinite(value)) top = Math.max(top, value);
    }
    const heat = result => Number.isFinite(result?.[metric]) && top > 0 ? Math.min(1, result[metric] / top) : null;
    const body = lines.map(([cls, label, get, task]) => {
      const values = conds.map(c => rows.map(r => r.results[c] && get(r.results[c])));
      const best = values.map(v => bestScore(v.filter((_, i) => !rows[i].layouts), metric));
      const cells = rows.map((r, i) => conds.map((c, k) =>
        scoreCell(r, c, values[k][i], metric, best[k], false, heat(values[k][i]), all && k === 0)).join('')).join('');
      return `<tr class="${cls}"${task ? ` data-task="${task}"` : ''}><th class="lb-task" scope="row">${label}</th>${cells}</tr>`;
    }).join('');
    const names = rows.map(r => `<th scope="col"${all ? ` colspan="${conds.length}" class="lb-entry"` : policyName(r.name).length < 6 ? ' class="lb-short"' : ''}>${link(rolloutsLink(r.name, '', true), esc(policyName(r.name)) + limitedMark(r))}</th>`).join('');
    const sub = all ? `<tr class="lb-conds">${rows.map(() => conds.map((c, k) =>
      `<th scope="col"${k === 0 ? ' class="lb-first"' : ''} title="${esc(LABELS[c].label)}">${c}</th>`).join('')).join('')}</tr>` : '';
    matrix.innerHTML = `<thead><tr><th class="lb-task lb-corner" scope="col"${all ? ' rowspan="2"' : ''}>${version ? 'Task · execution / total limit' : 'Task · time limit'}</th>${names}</tr>${sub}</thead><tbody>${body}</tbody>`;
    matrix.onclick = e => {
      const cell = e.target.closest('td');
      const task = cell?.parentElement.dataset.task;
      if (task && videos) location.href = rolloutsLink(rows[Math.floor((cell.cellIndex - 1) / conds.length)].name, task, true);
    };
  }

  /* Success rate of every policy under COUNTED without and with reasoning time, largest drop first. */
  function buildReasoning() {
    const section = $('#reasoning');
    if (!section || !reasoning) return;
    const rows = [];
    for (const [name, entry] of Object.entries(reasoning.entries)) {
      const c = COUNTED;
      const [paused, live] = [policies, countedPolicies].map(list => list.find(r => r.name === name));
      const wins = r => r?.wins[c]?.reduce((sum, w) => sum + w, 0);
      // The counts belong to one checkpoint: leave a policy out once the leaderboard shows another.
      if (wins(paused) !== entry.paused[c] || wins(live) !== entry.counted[c]) {
        console.warn(`Reasoning time: ${name} changed, run tools/build_reasoning.py`);
        continue;
      }
      const rate = counts => 100 * counts[c] / entry.trials[c];
      rows.push({row:paused, seconds:entry.seconds, a:rate(entry.paused), b:rate(entry.counted)});
    }
    if (!rows.length) return;
    rows.sort((x, y) => (x.b - x.a) - (y.b - y.a));
    const step = 10, max = step / 2 * Math.ceil(Math.max(...rows.map(r => Math.max(r.a, r.b))) / (step / 2));
    const ticks = Array.from({length:Math.floor(max / step) + 1}, (_, i) => step * i);
    $('#rt-table').innerHTML = `<thead><tr><th scope="col">Policy</th><th scope="col">Per call</th>` +
      `<th scope="col" class="rt__plot"><span class="rt__axis" aria-hidden="true">${ticks.map(t => `<span style="--v:${t / max}">${t}</span>`).join('')}</span></th>` +
      `<th scope="col">Excluded</th><th scope="col">Counted</th><th scope="col">Change</th></tr></thead><tbody>` +
      rows.map(({row, seconds, a, b}) => `<tr><th scope="row">${methodMark(row.name, true)}${esc(policyName(row.name))}${limitedMark(row)}</th>` +
        `<td class="rt__time">${seconds < 10 ? seconds.toFixed(2) : seconds} s</td>` +
        `<td class="rt__plot"><span class="rt__track" aria-hidden="true" style="--a:${a / max};--b:${b / max};--lo:${Math.min(a, b) / max};--hi:${Math.max(a, b) / max};--step:${step / max}"><u></u><i></i><b></b></span></td>` +
        `<td class="rt__from">${a.toFixed(1)}%</td><td class="rt__to">${b.toFixed(1)}%</td>` +
        `<td class="rt__change${b - a <= -2 ? ' is-drop' : ''}">${signedChange(b - a)}</td></tr>`).join('') + '</tbody>';
    section.hidden = false;
  }

  function buildLeaderboard() {
    const table = $('#lb-table');
    if (!table) return;
    let board = 'all', metric = 'success', cond = 'avg', sortKey = 'avg', sortDir = -1;
    const count = c => policies.filter(r => r.results[c]?.total).length;
    const group = b => policies.filter(r => b === 'all' || r.board === b);
    const value = r => sortKey === 'name' ? policyName(r.name).toLowerCase() :
      (sortKey === 'counted' ? countedPolicies.find(p => p.name === r.name)?.results[COUNTED]?.total : r.results[sortKey]?.total)?.[metric];
    function render() {
      const rows = group(board);
      const ranks = rankByAverage(rows);
      rows.sort((a,b) => {
        if (sortKey === 'rank') return (ranks.get(a) ?? rows.length + 1) - (ranks.get(b) ?? rows.length + 1);
        const x = value(a), y = value(b);
        if (x == null || y == null) return Number(x == null) - Number(y == null);
        if (keys.includes(sortKey)) return -sortDir * compareScores(a.results[sortKey].total, b.results[sortKey].total, metric);
        return (x === y ? 0 : x < y ? -1 : 1) * sortDir;
      });
      const stage = metric === 'stage';
      $('#lb-board-note').textContent = BOARDS[board].note + ' The simulation pauses while a policy reasons.';
      $('#lb-legend').textContent = stage ? 'Stage score out of 100.' : 'Hover over a rate for episode counts, a Wilson 95% interval and the stage score.';
      const limited = rows.find(r => r.layouts);
      $('#lb-limited').hidden = !limited;
      if (limited) $('#lb-limited').textContent = `† GPT-6.3 Astra under ${conditionKeys.filter(c => limited.results[c]).join(', ')} only: ${limited.layouts} layouts per task, up to 1 hour per episode ` +
        'including model calls.';
      table.setAttribute('aria-label', (stage ? 'Stage score' : 'Success rate') + ' by policy and condition');
      renderSummary(table, rows, ranks, metric, sortKey, sortDir);
      $('#lb-tasks').hidden = !rows.length;
      // Same column order in both versions, so that switching compares cells in place.
      const shown = version ? rows.map(r => countedPolicies.find(p => p.name === r.name)).filter(Boolean) : rows;
      if (rows.length) renderMatrix(shown, version ? COUNTED : cond, metric);
      // With reasoning time counted only one condition is on show; the reader's choice returns with the other version.
      $$('#lb-cond button').forEach(b => {
        b.disabled = !!version && b.dataset.cond !== COUNTED;
        b.setAttribute('aria-selected', String(b.dataset.cond === (version ? COUNTED : cond)));
      });
    }
    table.addEventListener('click', e => {
      const button = e.target.closest('.lb-sort');
      const row = e.target.closest('tr[data-policy]');
      if (!button && row && !e.target.closest('a') && !getSelection().toString()) location.href = rolloutsLink(row.dataset.policy);
      if (!button) return;
      const key = button.dataset.key;
      sortDir = key === sortKey ? -sortDir : key === 'name' ? 1 : -1;
      sortKey = key;
      render();
      $(`[data-key="${key}"]`, table).focus({preventScroll:true});
    });
    function select(selector, field, update, state = 'aria-selected') {
      const buttons = $$(selector);
      buttons.forEach(btn => btn.addEventListener('click', () => {
        buttons.forEach(b => b.setAttribute(state, String(b.dataset[field] === btn.dataset[field])));
        update(btn.dataset[field]);
        render();
      }));
    }
    select('.lb-board', 'board', v => { board = v; });
    select('#lb-cond button', 'cond', v => { cond = v; });
    select('[data-metric]', 'metric', v => {
      metric = v;
      // The secondary metric does not change the official ranking.
      sortKey = metric === 'stage' ? 'rank' : 'avg';
      sortDir = metric === 'stage' ? 1 : -1;
    }, 'aria-pressed');
    function inspect(row) {
      if (board !== 'all' && board !== row.board) $('[data-board="all"]').click();
      const target = Array.from(table.tBodies[0].rows).find(el => el.dataset.policy === row.name);
      if (!target) return;
      target.tabIndex = -1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center', inline:'nearest', behavior:reduceMotion ? 'instant' : 'smooth'});
    }
    window.addEventListener('grimo-version', () => { if (policies.length) render(); });
    return data => {
      $('#lb-count').textContent = count('avg');
      $$('[data-count]').forEach(el => { el.textContent = group(el.dataset.count).length; });
      render();
      const ranked = boards => rankByAverage(policies.filter(row => boards.includes(row.board)));
      $('#ascent').dispatchEvent(new CustomEvent('standings', {detail:{
        agent:ranked(['agent']), traditional:ranked(['classic','vla-wam']), inspect, methodMark, policyName
      }}));
    };
  }

  // Only the server contacts D01 Eval. Keep the reader's filters and task selection on refresh.
  function watchLeaderboard(updateTable) {
    const stamp = $('#lb-updated');
    const format = new Intl.DateTimeFormat('en-GB', {
      timeZone:'Asia/Singapore', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'
    });
    let previous = '', busy = false, stale = false;
    async function refresh() {
      if (busy) return;
      if (document.hidden && previous && !stale) return;
      busy = true;
      const asked = version;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        await loadReasoning();
        const both = switchesTasksOnly && versionButtons.length;
        const [data, live, hard] = await Promise.all([
          loadJSON(switchesTasksOnly ? 'assets/data/leaderboard.json' : dataFile('leaderboard'), controller.signal),
          both ? loadJSON('assets/data/leaderboard.unpaused.json', controller.signal) : null,
          // The average needs D, except with reasoning time counted.
          !switchesTasksOnly && asked ? null : loadJSON('assets/data/leaderboard_d.json', controller.signal)]);
        if (asked !== version) return;
        stale = false;
        const time = format.format(new Date(data.syncedAt));
        const key = JSON.stringify([switchesTasksOnly || asked, data.setting, data.entries, live?.entries, hard?.entries]);
        if (key !== previous) {
          // D has results only with reasoning time excluded.
          const counted = !switchesTasksOnly && asked;
          const next = versionEntries(counted ? data.entries : withHard(data.entries, hard), counted).map(entry => prepareEntry(entry, counted));
          if (!next.some(average)) throw new Error('Missing completed results');
          policies = next;
          shownVersion = asked;
          countedPolicies = live ? versionEntries(live.entries, true).map(entry => prepareEntry(entry, true)) : [];
          updateTable?.(data);
          buildReasoning();
          buildBenchChart();
          buildLeaderboardPreview();
          window.dispatchEvent(new Event('grimo-scores'));
          previous = key;
        }
        if (stamp) stamp.textContent = time;
      } catch (error) {
        if ((!previous || stale) && stamp) stamp.textContent = 'Unavailable';
        if (!previous && $('#ascent')) $('#ascent').dataset.state = 'unavailable';
        console.warn('Leaderboard refresh failed', error);
      } finally {
        clearTimeout(timeout);
        busy = false;
        if (asked !== version) refresh();
      }
    }
    refresh();
    window.addEventListener('grimo-version', () => { if (!switchesTasksOnly) { stale = true; refresh(); } });
    setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }

  /* ── Cover gallery: manual scene selection, muted room loop. */
  function initGallery() {
    if (!cover) return;
    const scenes = $$('.scene', cover);
    const room = $('#cover-room', cover);
    const toggle = $('.scenes__toggle', cover);
    const download = $('.scenes__download', cover);     // only the public edition has one
    const intro = $('#intro');
    let index = 0;
    let inView = false;
    let userPaused = reduceMotion;
    function updateRoom() {
      const active = scenes[index].contains(room);
      toggle.hidden = !active;
      if (download) download.hidden = !active;
      if (!active || !inView || userPaused || document.hidden || intro.open) {
        room.pause();
      } else {
        room.play().catch(updateToggle);
      }
    }
    function updateToggle() {
      toggle.setAttribute('aria-label', room.paused ? 'Play room video' : 'Pause room video');
      $('path', toggle).setAttribute('d', room.paused ? 'M4 2v12L14 8z' : 'M4 2h3v12H4zM10 2h3v12h-3z');
    }
    room.addEventListener('play', updateToggle);
    room.addEventListener('pause', updateToggle);
    toggle.addEventListener('click', () => {
      userPaused = !room.paused;
      updateRoom();
    });
    // At #abstract the last strip of the cover is still behind the fixed nav.
    const minVisible = .2;
    new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= minVisible;
      updateRoom();
    }, { threshold: minVisible }).observe(room);
    document.addEventListener('visibilitychange', updateRoom);
    intro.addEventListener('close', updateRoom);
    $('#intro-video').addEventListener('play', updateRoom);

    function move(delta) {
      scenes[index].classList.remove('is-current');
      index = (index + delta + scenes.length) % scenes.length;
      scenes[index].classList.add('is-current');
      $('.scenes__index').textContent = String(index + 1).padStart(2, '0');
      $('.scenes__caption .sr-only').textContent = scenes[index].dataset.scene;
      $('.scenes__line').style.setProperty('--position', (100 * index) + '%');
      updateRoom();
    }
    $$('[data-scene-step]').forEach((btn) => btn.addEventListener('click', () => move(Number(btn.dataset.sceneStep))));
    $('.scenes').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        move(e.key === 'ArrowRight' ? 1 : -1);
      }
    });
    let start;
    cover.addEventListener('touchstart', (e) => {
      start = e.touches.length === 1 ? e.touches[0] : null;
    }, { passive: true });
    cover.addEventListener('touchend', (e) => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
      start = null;
    });
  }

  /* ── Opening film and voluntary replays. grimoire.js animates the title in the dialog. */
  function initFilm() {
    const intro = $('#intro');
    if (!intro) return;
    const video = $('#intro-video');
    const bar = $('.intro__progress span');
    const toggle = $('.intro__toggle');
    const togglePath = $('path', toggle);
    const close = $('.intro__close', intro);
    const skip = $('.intro__skip', intro);
    const title = $('.intro__title', intro);
    const report = $('.report-title', cover);
    // Keep a single source for the lockup. Only the film copy is animated.
    title.append($('.wordmark', report).cloneNode(true));
    const subtitle = $('.report-subtitle', cover).cloneNode(true);
    subtitle.className = 'intro__subtitle';
    title.after(subtitle);
    let opening = false;
    let bufferTimer, exitTimer;

    // Portrait crop follows the robot shelving the book, then the room as the camera pulls out.
    // Each key is [seconds into intro.mp4 (parallel_rooms_v7c), horizontal object-position in percent].
    const PAN = [[0, 40], [3.4, 36], [4.6, 34], [6, 42], [8, 50], [14, 50]];
    const portrait = window.matchMedia('(max-aspect-ratio: 1/1)');
    const panAt = (t) => {
      let k = 1;
      while (k < PAN.length - 1 && t > PAN[k][0]) k++;
      const [t0, p0] = PAN[k - 1], [t1, p1] = PAN[k];
      const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
      return p0 + (p1 - p0) * u * u * (3 - 2 * u);
    };
    const pan = (t) => { video.style.objectPosition = portrait.matches ? `${panAt(t).toFixed(2)}% 50%` : ''; };

    const vfc = 'requestVideoFrameCallback' in video;
    let frame = 0;
    function draw(now, meta) {
      const time = meta ? meta.mediaTime : video.currentTime;
      pan(time);
      if (video.duration) bar.style.transform = 'scaleX(' + Math.min(1, time / video.duration) + ')';
      frame = vfc ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    }
    function stopFrames() {
      if (vfc) video.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
    }
    function updateControls() {
      const ended = video.ended || !!video.error;
      intro.classList.toggle('is-ended', ended);
      intro.classList.toggle('is-paused', video.paused);
      toggle.setAttribute('aria-label', ended ? 'Replay film' : video.paused ? 'Play film' : 'Pause film');
      togglePath.setAttribute('d', ended ? 'M3 4v6h6M3.7 10a8.5 8.5 0 1 1 .8 6' :
        video.paused ? 'M6 4v16l13-8z' : 'M8.5 6v12m7-12v12');
    }
    function stopBufferTimer() { clearTimeout(bufferTimer); }
    function watchBuffer() {
      stopBufferTimer();
      if (opening && !video.paused) {
        // A missing or stalled film must never trap the viewer in a modal.
        bufferTimer = setTimeout(() => intro.close(), 12000);
      }
    }
    function play() {
      if (video.error) video.load();
      if (video.ended) video.currentTime = 0;
      video.play().catch((error) => {
        if (!intro.open || error.name === 'AbortError') return;
        stopBufferTimer();
        if (error.name === 'NotAllowedError') intro.classList.add('needs-play');
        else if (opening) intro.close();
        updateControls();
      });
      updateControls();
    }
    function showFilm(required) {
      opening = required;
      close.hidden = required;
      skip.hidden = !required;
      toggle.hidden = false;
      const page = document.documentElement;
      page.style.setProperty('--film-gutter', (window.innerWidth - page.clientWidth) + 'px');
      intro.showModal();
      video.currentTime = 0;
      pan(0);
      bar.style.transform = 'scaleX(0)';
      play();
    }
    function enterReport() {
      // After the opening film the page always starts at the cover, even when the address
      // still carries a section link (for example #abstract from an earlier click).
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      window.scrollTo({ top: 0, behavior: 'instant' });
      // Align the finished wordmark with the cover during the dissolve.
      if (reduceMotion) { intro.close(); return; }
      const from = $('.wordmark', title).getBoundingClientRect();
      const to = $('.wordmark', report).getBoundingClientRect();
      const end = $('.intro__end', intro).getBoundingClientRect();
      const onCover = to.top >= 0 && to.bottom <= innerHeight;
      intro.style.setProperty('--title-origin', `${from.left - end.left}px ${from.top - end.top}px`);
      intro.style.setProperty('--title-scale', onCover && from.width ? to.width / from.width : 1);
      intro.style.setProperty('--title-x', (onCover ? to.left - from.left : 0) + 'px');
      intro.style.setProperty('--title-y', (onCover ? to.top - from.top : 0) + 'px');
      intro.classList.add('is-leaving');
      exitTimer = setTimeout(() => intro.close(), 880);
    }
    // The opening film can be skipped (button or Esc); skipping counts as having seen it.
    function skipFilm() {
      if (!opening || intro.classList.contains('is-leaving')) return;
      try { sessionStorage.setItem('grimo.intro.seen', '1'); } catch {}
      clearTimeout(exitTimer);
      stopBufferTimer();
      video.pause();
      skip.hidden = true;
      toggle.hidden = true;
      enterReport();
    }
    skip.addEventListener('click', skipFilm);
    // Scrolling down (wheel, upward swipe, ↓ / PageDown) also skips the opening film.
    intro.addEventListener('wheel', (e) => { if (e.deltaY > 0) skipFilm(); }, { passive: true });
    let touchY = null;
    intro.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
    intro.addEventListener('touchmove', (e) => {
      if (touchY !== null && touchY - e.touches[0].clientY > 40) { touchY = null; skipFilm(); }
    }, { passive: true });
    intro.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowDown' || e.code === 'PageDown') { e.preventDefault(); skipFilm(); }
    });
    intro.addEventListener('cancel', (e) => { if (opening) { e.preventDefault(); skipFilm(); } });
    intro.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !e.repeat && !toggle.hidden) { e.preventDefault(); toggle.click(); }
    });
    $('.film-launch').addEventListener('click', () => showFilm(false));
    toggle.addEventListener('click', () => video.paused ? play() : video.pause());
    close.addEventListener('click', () => intro.close());
    intro.addEventListener('close', () => {
      opening = false;
      document.documentElement.style.removeProperty('--film-gutter');
      clearTimeout(exitTimer);
      stopBufferTimer();
      stopFrames();
      video.pause();
      video.currentTime = 0;
      intro.classList.remove('is-ended', 'is-leaving', 'needs-play');
    });
    video.addEventListener('play', watchBuffer);
    video.addEventListener('waiting', watchBuffer);
    video.addEventListener('playing', () => {
      if (opening) {
        try { sessionStorage.setItem('grimo.intro.seen', '1'); } catch {}
      }
      stopBufferTimer();
      intro.classList.remove('needs-play');
      stopFrames();
      draw();
      updateControls();
    });
    for (const event of ['pause', 'ended', 'error']) {
      video.addEventListener(event, () => { stopBufferTimer(); stopFrames(); updateControls(); });
    }
    video.addEventListener('error', () => { if (opening) intro.close(); });
    video.addEventListener('ended', () => {
      if (!opening) return;
      toggle.hidden = true;
      skip.hidden = true;
      exitTimer = setTimeout(enterReport, 1450);
    });
    if (document.documentElement.dataset.openFilm) showFilm(true);
    window.addEventListener('pagehide', () => { if (intro.open) intro.close(); });
    document.documentElement.classList.remove('intro-pending');
  }

  /* ── Boot ──────────────────────────────────────────────────────────────── */
  // Shared with assets/js/grimoire.js (the task dial and book in the Tasks section).
  window.GRIMO_SITE = {
    TASKS, CATEGORIES, CONDITIONS, HARD_CONDITIONS, VIDEO, openLightbox, fmt, taskLeader, methodMark, policyName, compareScores,
    methodLogo: name => marks.has(name) ? methodMark(name) : '',
    limitText, loadReasoning, reasoning: () => reasoning,
    dataFile, versionQuery, langQuery, showVersion, versionInURL, version: () => version,
    standings: () => ({policies, ranks: rankByAverage(policies), version: shownVersion})
  };
  if (grid) { buildFilters(); buildTasks(); }
  watchLeaderboard(buildLeaderboard());
  initGallery();
  initFilm();
  // On direct links, don't let the reel or bulb installation play behind the opening film.
  const opening = $('#intro');
  $$('video[data-src]').forEach(video => {
    if (opening?.open && (video === tv || video.closest('#film, #reel'))) {
      opening.addEventListener('close', () => watchVideo(video), { once: true });
    } else watchVideo(video);
  });

  const revealIO = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); revealIO.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  $$('.reveal').forEach((el) => revealIO.observe(el));
})();
