/* Rollouts page: every evaluation video in assets/data/rollouts.json (tools/build_rollouts.py), one outcome code per
   episode. ?policy=<entry>&task=<id> shows one entry's featured clips of a task under every condition and a grid of all
   its episodes; ?task=<id>&cond=<A|B|C|D>&layout=<1–50> shows every entry on one task, condition and layout.
   Condition D (hard) has videos of two layouts per task, named per task in assets/data/rollouts_d.json
   (tools/build_rollouts_d.py).
   Scores and ranks come from main.js (window.GRIMO_SITE). */
(function () {
  'use strict';
  const site = window.GRIMO_SITE;
  const root = document.getElementById('ro');
  if (!site || !root) return;
  const { TASKS, CATEGORIES, CONDITIONS, VIDEO, methodMark, policyName, compareScores } = site;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CLIPS = 'https://huggingface.co/datasets/Sharpa-Robotics/GrimoArena-assets/resolve/main/rollouts/';
  // D joins A, B and C once its videos are loaded; it has none with reasoning time counted.
  const LABELS = { ...CONDITIONS, ...site.HARD_CONDITIONS };
  const HARD = Object.keys(site.HARD_CONDITIONS || {});
  const baseConds = Object.keys(CONDITIONS);
  let conds = baseConds;
  const head = { kicker: $('#ro-kicker'), title: $('#ro-title'), meta: $('#ro-meta'), side: $('#ro-side') };
  const body = $('#ro-body');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');

  let manifest = null, rows = [], ranks = new Map(), rowsVersion = '';
  // Manifests by results version, see #data-version in main.js.
  const manifests = {};
  // Clips the lightbox steps through: one list per group of cards or episode grid.
  let lists = [];
  let epsCond = 'A';
  const state = {};
  function readURL() {
    const q = new URLSearchParams(location.search);
    state.policy = q.get('policy') || '';
    state.task = TASKS.some((t) => t.id === q.get('task')) ? q.get('task') : TASKS[0].id;
    state.cond = [...baseConds, ...HARD].includes(q.get('cond')) ? q.get('cond') : baseConds[0];
    const layout = Number(q.get('layout'));
    state.layout = Number.isInteger(layout) && layout >= 1 && layout <= 50 ? layout - 1 : null;
  }
  function href(next) {
    const s = { ...state, ...next };
    const q = s.policy ? { policy: s.policy, task: s.task }
      : { task: s.task, cond: s.cond, ...(s.layout == null ? {} : { layout: s.layout + 1 }) };
    return '?' + new URLSearchParams({ ...q, ...site.versionQuery(), ...site.langQuery() }).toString();
  }
  function go(next, push = true) {
    const url = href(next);
    Object.assign(state, next);
    history[push ? 'pushState' : 'replaceState'](null, '', url);
    render();
    if (push) scrollTo({ top: 0, behavior: 'instant' });
  }

  const taskIndex = (id) => TASKS.findIndex((t) => t.id === id);
  const rate = (row, cond, id) => row.results[cond]?.tasks[taskIndex(id)];
  const pct = (s) => (s && Number.isFinite(s.success) ? s.success.toFixed(1) : '—');
  const condLabel = (c) => `${c} · ${LABELS[c].label}`;
  const layoutCount = () => manifest.layouts || 50;
  // Featured layouts of a condition; D names its own two per task.
  const featured = (c, id = state.task) => {
    const layouts = manifest.featured?.[c];
    return (Array.isArray(layouts) ? layouts : layouts?.[id]) || [0, 1];
  };
  // The public edition has only the featured clips of the conditions in manifest.partial.
  const isPartial = (c) => !!manifest.partial?.includes(c);
  const layoutsOf = (c) => (isPartial(c) ? featured(c) : [...Array(layoutCount()).keys()]);
  const currentLayout = () => (layoutsOf(state.cond).includes(state.layout) ? state.layout : featured(state.cond)[0]);
  const codesOf = (name, id, c) => manifest.entries[name]?.tasks[id]?.[c] || '';
  // Time-lapse factor of an entry's clips; hour-long episodes use a higher one.
  const speedOf = (name) => manifest.entries[name]?.speed || manifest.speed;
  // Agents pool independent rounds; their codes and clips run round after round.
  const roundsOf = (name) => manifest.entries[name]?.rounds || 1;
  const roundCodes = (name, id, c, round) => [...codesOf(name, id, c).slice(round * layoutCount(), (round + 1) * layoutCount())];
  // One episode from its outcome code: S for success, L for a success over a time limit, else the number of stages
  // reached; - for no video.
  // Without a round, the first round that has a video of the layout.
  function clipFor(name, id, c, layout, round) {
    const entry = manifest.entries[name];
    if (!entry) return null;
    const rounds = roundsOf(name);
    if (round == null) {
      for (let r = 0; r < rounds; r++) {
        const clip = clipFor(name, id, c, layout, r);
        if (clip) return clip;
      }
      return null;
    }
    const code = codesOf(name, id, c)[round * layoutCount() + layout];
    if (!code || code === '-') return null;
    const stem = `${entry.dirs?.[c] || entry.dir}/${id}/${c}${layout}${rounds > 1 ? 'r' + (round + 1) : ''}`;
    const success = code === 'S';
    const stages = manifest.stages?.[id] || 0, late = code === 'L';
    return { layout, round: rounds > 1 ? round + 1 : 0, speed: speedOf(name), success, late, reached: success ? 0 : late ? stages : Number(code),
      stages, clip: stem + '.mp4', poster: stem + '.jpg' };
  }
  const clipName = (clip) => `Layout ${clip.layout + 1}${clip.round ? ' · Round ' + clip.round : ''}`;
  function badge(clip) {
    if (clip.success) return ['Success', 'ro-badge--success'];
    if (clip.late) return ['Over time limit', ''];
    if (clip.stages) return [`Stage ${clip.reached}/${clip.stages}`, ''];
    return ['Failed', ''];
  }
  const episodeClass = (clip) => (!clip ? 'is-x' : clip.success ? 'is-s' : clip.reached ? 'is-p' : 'is-f');
  function clipCard(list, info, caption = '') {
    const i = lists[list].push(info) - 1;
    const [text, cls] = badge(info.clip);
    return `<figure class="ro-card"><button class="ro-clip" type="button" data-list="${list}" data-index="${i}"
        aria-label="${esc(info.label)} · ${esc(text)}">
      <img src="${CLIPS + info.clip.poster}" alt="" width="320" height="240" loading="lazy" decoding="async">
      <span class="ro-badge ${cls}">${text}</span></button>${caption}</figure>`;
  }
  function pickSelect(id, label, options, value, cls = 'ro-pick') {
    return `<label class="${cls}"><span>${label}</span>` +
      `<select id="${id}">${options.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  }
  const taskOptions = () => TASKS.map((t) => [t.id, `${t.id} ${t.name}`]);
  const ranked = () => [...rows].sort((a, b) => (ranks.get(a) ?? 1e9) - (ranks.get(b) ?? 1e9));
  const play = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1v8l7-4z"/></svg>';
  const chevron = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
  const check = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 6.4l2.2 2.2 4.6-5"/></svg>';
  const legend = `<p class="ro-legend"><span class="ro-ep__ok">${check}</span>Success` +
    '<span class="ro-legend__bar"><i></i></span>Stages reached</p>';

  // Every episode of an entry, task and condition: a thumbnail per layout. A green frame and tick mark a success;
  // the bar along the bottom shows how many stages the episode reached.
  // A round without episodes of a task (no valid program submitted within the time limit) counts as failed, as on the
  // leaderboard.
  function episodeCount(row, task, c, rounds = [...Array(roundsOf(row.name)).keys()]) {
    let s = 0, n = 0;
    for (const r of rounds) {
      const codes = roundCodes(row.name, task.id, c, r);
      const played = codes.filter((x) => x !== '-').length;
      s += codes.filter((x) => x === 'S').length;
      n += played || (roundsOf(row.name) > 1 ? layoutCount() : 0);
    }
    return `${s}/${n}`;
  }
  function episodeCells(row, task, c, round, list) {
    let cells = '';
    for (let layout = 0; layout < layoutCount(); layout++) {
      const clip = clipFor(row.name, task.id, c, layout, round);
      if (!clip) { cells += '<span class="ro-ep is-x"></span>'; continue; }
      const [text] = badge(clip);
      const fill = clip.success ? 100 : clip.stages ? Math.round((100 * clip.reached) / clip.stages) : 0;
      const i = lists[list].push({ clip, title: policyName(row.name), id: `${task.id} · ${condLabel(c)} · ${clipName(clip)}` }) - 1;
      cells += `<button class="ro-ep ${episodeClass(clip)}" type="button" data-list="${list}" data-index="${i}"
        aria-label="Play ${esc(policyName(row.name))} · ${task.id} · ${c} · ${clipName(clip)} · ${text}">` +
        `<img src="${CLIPS + clip.poster}" alt="" width="320" height="240" loading="lazy" decoding="async">` +
        (clip.success || clip.stages ? `<span class="ro-ep__bar"><i style="width:${fill}%"></i></span>` : '') +
        (clip.success ? `<span class="ro-ep__ok">${check}</span>` : '') +
        `<span class="ro-ep__play">${play}</span><span class="ro-ep__num">${layout + 1}</span></button>`;
    }
    return `<div class="ro-eps__cells">${cells}</div>`;
  }
  function episodeGrid(row, task, c) {
    const list = lists.push([]) - 1;
    const rounds = roundsOf(row.name);
    let html = '';
    for (let r = 0; r < rounds; r++) {
      const played = roundCodes(row.name, task.id, c, r).some((x) => x !== '-');
      if (rounds > 1) {
        html += `<p class="ro-round">Round ${r + 1}` +
          (played ? `<b>${episodeCount(row, task, c, [r])}</b></p>` : '<span>No valid program within the 6-hour limit · Failed</span></p>');
      }
      if (played || rounds === 1) html += episodeCells(row, task, c, r, list);
    }
    return `<div data-eps-grid="${c}"${c === epsCond ? '' : ' hidden'}>${html}</div>`;
  }
  function episodeSection(row, task) {
    const full = conds.filter((c) => !isPartial(c));
    if (!full.includes(epsCond)) epsCond = full[0];
    if (!conds.includes(epsCond)) epsCond = conds[0];
    const tabs = full.map((c) => `<button class="seg__btn" type="button" role="tab" data-eps="${c}" aria-selected="${c === epsCond}">` +
      `${c}<span> · ${LABELS[c].label}</span><b>${episodeCount(row, task, c)}</b></button>`).join('');
    return `<section class="ro-eps" aria-label="All episodes">
        <div class="ro-eps__head"><p class="ro-eps__title">All episodes${full.length > 1 ? '' : ` · ${LABELS[full[0]].label}`}</p>${legend}</div>
        ${full.length > 1 ? `<div class="seg ro-eps__tabs" role="tablist" aria-label="Condition">${tabs}</div>` : ''}
        ${full.map((c) => episodeGrid(row, task, c)).join('')}
      </section>`;
  }

  function renderPolicy(row) {
    const rank = ranks.get(row);
    const avg = row.results.avg?.total;
    document.title = `${policyName(row.name)} · Rollouts · GrimoArena`;
    head.kicker.removeAttribute('style');
    head.kicker.textContent = 'Rollouts';
    head.title.innerHTML = methodMark(row.name) + `<span>${esc(policyName(row.name))}</span>`;
    head.meta.textContent = [site.version() ? '' : rank ? `Rank ${rank}` : 'Unranked', row.typeLabel, row.rounds > 1 ? `${row.rounds} rounds` : '',
      avg ? `${avg.success.toFixed(1)}% average${site.version() ? ' of A, B and C' : ''}` : row.layouts ? `${pct(row.results.A?.total)}% under A` : ''].filter(Boolean).join(' · ');
    head.side.innerHTML = pickSelect('ro-policy-select', 'Policy', ranked().map((r) => [r.name, policyName(r.name)]), row.name);

    const task = TASKS[taskIndex(state.task)];
    let list = '';
    for (const [key, cat] of Object.entries(CATEGORIES)) {
      list += `<p class="ro-tasks__cat" style="--dot:${cat.color}">${esc(cat.label)}</p>`;
      for (const t of TASKS.filter((x) => x.cat === key)) {
        list += `<a class="ro-task" href="${href({ task: t.id })}" data-task="${t.id}"${t.id === task.id ? ' aria-current="true"' : ''}>` +
          `<b>${t.id}</b><span>${esc(t.name)}</span><i>${pct(rate(row, row.layouts ? 'A' : 'avg', t.id))}</i></a>`;
      }
    }
    const cardList = lists.push([]) - 1;
    // An entry with a few layouts shows all of them, only for the conditions it was tested under.
    // D is on show only for an entry with videos of it.
    const hasClips = (c) => Object.values(manifest.entries[row.name]?.tasks || {}).some((codes) => /[^-]/.test(codes[c] || ''));
    const shown = row.layouts ? conds.filter((c) => row.results[c]) : conds.filter((c) => !HARD.includes(c) || hasClips(c));
    const full = conds.filter((c) => !isPartial(c));
    const fullList = full.length > 1 ? full.slice(0, -1).join(', ') + ' and ' + full.at(-1) : full[0];
    let grid = shown.map((c) => `<p class="ro-col${row.layouts ? ' ro-col--all' : ''}">${condLabel(c)}<span>${pct(rate(row, c, task.id))}${rate(row, c, task.id) ? '%' : ''}</span></p>`).join('');
    for (const slot of row.layouts ? Array(row.layouts).keys() : [0, 1]) {
      for (const c of shown) {
        const layout = row.layouts ? slot : featured(c)[slot];
        const clip = clipFor(row.name, task.id, c, layout);
        grid += clip ? clipCard(cardList, { clip, title: policyName(row.name), id: `${task.id} · ${condLabel(c)} · ${clipName(clip)}`,
          label: `${policyName(row.name)} · ${task.id} · ${c} · ${clipName(clip)}` },
          `<figcaption class="ro-layout">${clipName(clip)}</figcaption>`) : '<div class="ro-card"></div>';
      }
    }
    const has = manifest.entries[row.name]?.tasks[task.id];
    const rounds = roundsOf(row.name);
    body.dataset.view = 'policy';
    body.innerHTML = `<nav class="ro-tasks" aria-label="Tasks">${list}</nav>
      <div class="ro-panel">
        ${pickSelect('ro-task-select', 'Task', taskOptions(), task.id, 'ro-task-pick')}
        <div class="ro-panel__head"><h2><b>${task.id}</b>${esc(task.name)}</h2>
          <a class="ro-link" href="${href({ policy: '', task: task.id })}">All policies →</a></div>
        ${has ? `<p class="ro-note">${row.layouts ? `All ${row.layouts} layouts.`
          : `Two layouts per condition; all ${layoutCount()}${rounds > 1 ? ` layouts × ${rounds} rounds` : ''}${full.length < conds.length ? ' of ' + fullList : ''} are below.`} Videos at ${speedOf(row.name)}× speed.</p>
        <div class="ro-grid ro-grid--policy" style="--cols:${shown.length}">${grid}</div>
        ${row.layouts ? '' : episodeSection(row, task)}`
        : `<p class="ro-empty">${rounds > 1 ? 'No valid program within the 6-hour limit in any round · Failed' : 'No videos yet.'}</p>`}
      </div>`;
  }

  function renderTask() {
    const task = TASKS[taskIndex(state.task)];
    const cat = CATEGORIES[task.cat];
    document.title = `${task.id} ${task.name} · Rollouts · GrimoArena`;
    head.kicker.style.setProperty('--dot', cat.color);
    head.kicker.textContent = `${task.id} · ${cat.label} · ${site.limitText(task)}`;
    head.title.textContent = task.name;
    head.meta.textContent = window.GRIMO_INSTRUCTIONS?.[task.id] || '';
    head.side.innerHTML = `<button class="ro-demo" type="button" data-demo="${task.id}" aria-label="Play the demonstration of ${task.id}">
        <img src="${VIDEO.poster(task.id)}" alt="" loading="lazy"><span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2v12l10-6z"/></svg>Demonstration</span></button>` +
      pickSelect('ro-task-select', 'Task', taskOptions(), task.id);

    const i = taskIndex(task.id);
    const layout = currentLayout();
    const order = ranked().sort((a, b) => {
      const x = a.results[state.cond]?.tasks[i], y = b.results[state.cond]?.tasks[i];
      if (!x || !y) return Number(!x) - Number(!y);
      // Entries with a few layouts come after the ranked ones.
      return Number(!!a.layouts) - Number(!!b.layouts) || compareScores(x, y);
    });
    const cardList = lists.push([]) - 1;
    const grid = order.map((row) => {
      const clip = clipFor(row.name, task.id, state.cond, layout);
      if (!clip) return '';
      const score = rate(row, state.cond, task.id);
      return clipCard(cardList, { clip, title: policyName(row.name), id: `${task.id} · ${condLabel(state.cond)} · ${clipName(clip)}`,
        label: `${policyName(row.name)} · ${task.id} · ${state.cond} · ${clipName(clip)}` },
        `<figcaption>${methodMark(row.name)}<a href="${href({ policy: row.name })}">${esc(policyName(row.name))}</a>` +
        `<span title="Success rate on ${task.id}, ${LABELS[state.cond].label}">` +
        `${row.layouts && score ? `${Math.round(score.success * row.layouts / 100)}/${row.layouts}` : `${pct(score)}${score ? '%' : ''}`}</span></figcaption>`);
    }).join('');
    const seg = conds.map((c) => `<button class="seg__btn" type="button" role="tab" data-cond="${c}" aria-selected="${c === state.cond}">` +
      `<span>${c} · </span>${LABELS[c].label}</button>`).join('');
    const layouts = layoutsOf(state.cond).map((l) => [l, `Layout ${l + 1}`]);
    // Name the entries on show whose clips run faster than the rest.
    const fast = order.filter((r) => speedOf(r.name) !== manifest.speed && clipFor(r.name, task.id, state.cond, layout))
      .map((r) => ` (${esc(policyName(r.name))}: ${speedOf(r.name)}×)`).join('');
    body.dataset.view = 'task';
    body.innerHTML = `<div class="ro-controls">
        <div class="seg" role="tablist" aria-label="Condition">${seg}</div>
        <div class="ro-layout-pick">
          <button class="ro-step" type="button" data-layout-step="-1" aria-label="Previous layout">${chevron('M10 3L5 8l5 5')}</button>
          ${pickSelect('ro-layout-select', 'Layout', layouts, layout, 'ro-pick ro-pick--inline')}
          <button class="ro-step" type="button" data-layout-step="1" aria-label="Next layout">${chevron('M6 3l5 5-5 5')}</button>
        </div>
      </div>
      ${grid ? `<p class="ro-note">Layout ${layout + 1} of ${layoutCount()} · ${manifest.speed}× speed${fast} · Ordered by success rate on this task</p>
      <div class="ro-grid ro-grid--task">${grid}</div>`
      : '<p class="ro-empty">No videos yet.</p>'}`;
  }

  function render() {
    // Results and videos of one version load separately: wait for both.
    if (!manifest || !rows.length || rowsVersion !== site.version()) return;
    lists = [];
    conds = [...baseConds, ...HARD.filter((c) => manifest.featured?.[c])];
    if (!conds.includes(state.cond)) state.cond = conds[0];
    const row = state.policy && rows.find((r) => r.name === state.policy);
    if (state.policy && !row) state.policy = '';
    row ? renderPolicy(row) : renderTask();
    root.hidden = false;
  }

  /* Hover plays a card's clip in place; a click on a card or an episode cell opens it in the lightbox. */
  const infoOf = (el) => lists[el.dataset.list]?.[el.dataset.index];
  function preview(button, on) {
    let video = $('video', button);
    if (on && !video) {
      video = document.createElement('video');
      Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto' });
      video.src = CLIPS + infoOf(button).clip.clip;
      video.addEventListener('playing', () => button.classList.add('is-playing'));
      button.append(video);
    }
    if (!video) return;
    if (on) video.play().catch(() => {});
    else { video.pause(); button.classList.remove('is-playing'); }
  }
  body.addEventListener('pointerover', (e) => {
    const button = e.target.closest('.ro-clip');
    if (button && fine.matches && !button.contains(e.relatedTarget)) preview(button, true);
  });
  body.addEventListener('pointerout', (e) => {
    const button = e.target.closest('.ro-clip');
    if (button && !button.contains(e.relatedTarget)) preview(button, false);
  });

  const box = $('#ro-box'), boxVideo = $('#ro-box-video');
  let current = null, opener = null;
  function show(list, i) {
    const items = lists[list];
    const index = (i + items.length) % items.length;
    current = { list, index };
    const info = items[index];
    const [text] = badge(info.clip);
    box.classList.remove('is-demo');
    $('#ro-box-id').textContent = info.id;
    $('#ro-box-title').textContent = info.title;
    $('#ro-box-cat').textContent = text;
    $('#ro-box-cat').style.setProperty('--dot', info.clip.success ? '#3fbf7f' : 'rgba(255,255,255,.5)');
    $('#ro-box-foot').textContent = `${info.clip.speed}× speed · ← → to switch, Esc to close`;
    body.querySelectorAll('.ro-ep.is-current').forEach((el) => el.classList.remove('is-current'));
    body.querySelector(`.ro-ep[data-list="${list}"][data-index="${index}"]`)?.classList.add('is-current');
    boxVideo.poster = CLIPS + info.clip.poster;
    boxVideo.src = CLIPS + info.clip.clip;
    open();
  }
  function showDemo(id) {
    const t = TASKS[taskIndex(id)];
    current = null;
    box.classList.add('is-demo');
    $('#ro-box-id').textContent = t.id;
    $('#ro-box-title').textContent = t.name;
    $('#ro-box-cat').textContent = 'Demonstration';
    $('#ro-box-cat').style.setProperty('--dot', CATEGORIES[t.cat].color);
    $('#ro-box-foot').textContent = 'Teleoperated demonstration at real speed · Esc to close';
    boxVideo.poster = VIDEO.poster(t.id);
    boxVideo.src = VIDEO.task(t.id);
    open();
  }
  function open() {
    body.querySelectorAll('.ro-clip').forEach((b) => preview(b, false));
    if (!box.open) { box.showModal(); document.documentElement.classList.add('ro-open'); }
    boxVideo.play().catch(() => {});
  }
  box.addEventListener('close', () => {
    boxVideo.pause();
    boxVideo.removeAttribute('src');
    boxVideo.load();
    document.documentElement.classList.remove('ro-open');
    body.querySelectorAll('.ro-ep.is-current').forEach((el) => el.classList.remove('is-current'));
    const last = current && body.querySelector(`[data-list="${current.list}"][data-index="${current.index}"]`);
    (last || opener)?.focus({ preventScroll: true });
  });
  box.addEventListener('click', (e) => {
    if (e.target === box || e.target.closest('[data-close]')) box.close();
    const step = e.target.closest('[data-step]');
    if (step && current) show(current.list, current.index + Number(step.dataset.step));
  });
  box.addEventListener('keydown', (e) => {
    if (!current || e.target.closest('select')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      show(current.list, current.index + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });

  root.addEventListener('click', (e) => {
    const clip = e.target.closest('.ro-clip, button.ro-ep');
    if (clip) { opener = clip; return show(Number(clip.dataset.list), Number(clip.dataset.index)); }
    const demo = e.target.closest('[data-demo]');
    if (demo) { opener = demo; return showDemo(demo.dataset.demo); }
    const tab = e.target.closest('[data-eps]');
    if (tab) {
      epsCond = tab.dataset.eps;
      body.querySelectorAll('[data-eps]').forEach((el) => el.setAttribute('aria-selected', String(el === tab)));
      body.querySelectorAll('[data-eps-grid]').forEach((el) => { el.hidden = el.dataset.epsGrid !== epsCond; });
      return;
    }
    const seg = e.target.closest('.seg__btn[data-cond]');
    if (seg) {
      const cond = seg.dataset.cond;
      return go({ cond, layout: layoutsOf(cond).includes(state.layout) ? state.layout : null }, false);
    }
    const step = e.target.closest('[data-layout-step]');
    if (step) {
      const layouts = layoutsOf(state.cond);
      const n = layouts.length;
      return go({ layout: layouts[(layouts.indexOf(currentLayout()) + Number(step.dataset.layoutStep) + n) % n] }, false);
    }
    const link = e.target.closest('a[href^="?"]');
    if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      const q = new URLSearchParams(link.getAttribute('href'));
      go({ policy: q.get('policy') || '', task: q.get('task') || state.task }, true);
    }
  });
  root.addEventListener('change', (e) => {
    if (e.target.id === 'ro-policy-select') go({ policy: e.target.value });
    if (e.target.id === 'ro-task-select') go({ task: e.target.value });
    if (e.target.id === 'ro-layout-select') go({ layout: Number(e.target.value) }, false);
  });
  window.addEventListener('popstate', () => { readURL(); site.showVersion(site.versionInURL()); render(); });

  function update() {
    const s = site.standings();
    rows = s.policies;
    ranks = s.ranks;
    rowsVersion = s.version;
    render();
  }
  readURL();
  window.addEventListener('grimo-scores', update);
  const back = $('.ro-top a');
  // Direct-RUA has one entry per version, as in main.js. With reasoning time counted, a success over a limit becomes L.
  function versionManifest(data, version) {
    const live = data.entries['Direct-RUA (real-time)'];
    if (!live) return data;
    delete data.entries['Direct-RUA (real-time)'];
    if (!version) return data;
    data.entries['Direct-RUA'] = live;
    // The Code-RUAs have no videos with reasoning time counted: the clips here are those of the other version.
    data.entries = Object.fromEntries(Object.entries(data.entries).filter(([name]) => !site.reasoning()?.entries[name]?.measured));
    for (const [name, entry] of Object.entries(site.reasoning()?.entries || {})) {
      for (const [c, tasks] of Object.entries(entry.late)) for (const [id, layouts] of Object.entries(tasks)) {
        const codes = [...(data.entries[name]?.tasks[id]?.[c] || '')];
        for (const layout of layouts) if (codes[layout] === 'S') codes[layout] = 'L';
        if (codes.length) data.entries[name].tasks[id][c] = codes.join('');
      }
    }
    return data;
  }
  // Videos of condition D: two layouts per task, each entry's in a folder of their own (entry.dirs).
  async function addHard(data) {
    try {
      const response = await fetch('assets/data/rollouts_d.json', { cache: 'no-cache' });
      if (!response.ok) return;
      const hard = await response.json();
      for (const [name, extra] of Object.entries(hard.entries)) {
        const entry = data.entries[name];
        if (!entry || (entry.rounds || 1) !== (extra.rounds || 1)) continue;
        entry.dirs = { ...entry.dirs, [hard.condition]: extra.dir };
        for (const [id, codes] of Object.entries(extra.tasks)) entry.tasks[id] = { ...entry.tasks[id], ...codes };
      }
      data.featured = { ...data.featured, [hard.condition]: hard.featured };
      data.partial = [...(data.partial || []), hard.condition];
    } catch (error) {
      console.warn('Rollouts of D unavailable', error);
    }
  }
  async function loadManifest() {
    const version = site.version();
    back.href = 'leaderboard.html' + (version ? '?' + new URLSearchParams({ version }) : '') + '#results';
    manifest = manifests[version] || null;
    if (!manifest) {
      try {
        const response = await fetch(site.dataFile('rollouts'), { cache: 'no-cache' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        await site.loadReasoning();
        if (!version) await addHard(data);
        manifests[version] = versionManifest(data, version);
      } catch (error) {
        console.warn('Rollouts unavailable', error);
        manifests[version] = { entries: {}, layouts: 50, speed: 4 };
      }
      if (version !== site.version()) return;
      manifest = manifests[version];
    }
    if (site.standings().policies.length) update(); else render();
  }
  window.addEventListener('grimo-version', loadManifest);
  loadManifest();
})();
