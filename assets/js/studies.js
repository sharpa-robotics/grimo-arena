/* The USD scene stays offline. Each study loads a WebP still and one indexed frame pack. */
(() => {
  'use strict';
  const root = document.getElementById('assets');
  const $ = sel => root.querySelector(sel);
  const model = $('.study__model');
  const stage = $('.study__stage');
  const hint = $('#study-hint');
  const picker = $('.assets');
  const browse = $('.study__all');
  const map = $('#room-map');
  const view = $('.study__switch');
  const error = $('.study__error');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const revision = new URL(document.currentScript.src).search;
  const url = path => 'assets/studies/' + path + revision;
  const assetFile = (key, suffix) => (items.get(key)?.folder || '') + key + suffix;
  const cover = key => url(assetFile(key, '-0.webp'));
  const pageSize = 5;
  const defaultHint = hint.textContent;
  const motion = {
    fridge:   ['Mini fridge', 'Hinge'],
    drawer:   ['Bedside drawer', 'Slide', 'Open', 'Close', 'Drag right to pull the drawer out, or tap it to open and close.'],
    cabinet:  ['Kitchen cabinet', '2 doors', 'Open', 'Close', 'Drag either handle outwards or tap a door. Each side moves independently.'],
    tongs:    ['Kitchen tongs', 'Hinge', 'Grip', 'Release', 'Drag right to squeeze the tongs or left to release them.'],
    scissors: ['Scissors', 'Hinge', 'Open', 'Close', 'Drag right to open the scissors. Tap them to open or close fully.'],
    kettle:   ['Electric kettle', 'Lift', 'Lift', 'Lower', 'Drag right to lift the kettle from its base. Tap it to set it back down.'],
    chair:    ['Office chair', 'Swivel', 'Turn', 'Turn', 'Drag to swivel the seat, or tap it for a quarter turn.'],
    box:      ['Storage box', 'Lid', 'Lift', 'Lower', 'Drag right to lift the lid. Tap the lid to raise or lower it.'],
    mill:     ['Pepper mill', 'Twist', 'Twist', 'Reset', 'Drag to turn the wooden cap. Tap it for a half turn.'],
    switch:   ['Kettle switch', 'Switch', 'Press', 'Reset', 'Tap the switch to press or reset it. Drag to see the lever move.']
  };
  const items = new Map();
  const bundles = new Map();
  const saved = new Map();
  let keys = [], active, selection = 0, frames = [];

  function makeButton(text, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', onClick);
    return button;
  }

  function thumbnail(key) {
    const img = new Image(144, 103);
    img.loading = 'lazy';
    img.alt = '';
    img.src = cover(key);
    return img;
  }

  function showPage(key) {
    const start = Math.floor(keys.indexOf(key) / pageSize) * pageSize;
    if (picker.dataset.start !== String(start)) {
      picker.dataset.start = start;
      picker.replaceChildren(...keys.slice(start, start + pageSize).map(id => {
        const item = items.get(id);
        const button = makeButton('', () => inspect(id));
        button.dataset.asset = id;
        const name = document.createElement('span');
        const info = document.createElement('small');
        info.textContent = item.kind + '   /   ' + item.limit + item.units;
        name.append(item.label, info);
        button.append(thumbnail(id), name);
        return button;
      }));
    }
    for (const button of picker.children) {
      button.setAttribute('aria-pressed', String(button.dataset.asset === key));
    }
  }

  // One controller per independent degree of freedom. Both doors share one frame pack
  // with a fixed camera and meet at the cabinet's centre partition.
  const rightScene = $('.study__scene'), rightRow = $('.study__controls');
  const leftScene = rightScene.cloneNode(true), leftRow = rightRow.cloneNode(true);
  leftRow.hidden = leftScene.hidden = true;
  stage.prepend(leftScene);
  rightRow.before(leftRow);

  function controller(scene, row, isLeft) {
    const image = scene.querySelector('img');
    const pin = scene.querySelector('.study__pin');
    const slider = row.querySelector('.study__range');
    const readout = row.querySelector('.study__value');
    const toggle = row.querySelector('.study__toggle');
    const side = row.querySelector('.study__side');
    let item, label, track, last, index, target, raf, drag, moved;
    const direction = isLeft ? -1 : 1;

    function stop() {
      cancelAnimationFrame(raf);
      scene.classList.remove('is-moving');
      target = null;
    }
    function prepare(next) {
      stop();
      drag = null;
      index = 0;
      scene.disabled = toggle.disabled = slider.disabled = true;
      scene.hidden = row.hidden = isLeft && !next.leftTrack;
      if (scene.hidden) return;
      item = next;
      track = isLeft ? item.leftTrack : item.track;
      last = item.offsets.length - (item.loop ? 0 : 1);
      slider.max = last;
      pin.hidden = !track;
      image.src = cover(item.key);
      side.hidden = !item.leftTrack;
      side.textContent = isLeft ? 'Left door' : 'Right door';
      label = item.label + (item.leftTrack ? ' ' + side.textContent.toLowerCase() : '');
      slider.setAttribute('aria-label', label + (item.turn ? ' rotation' : ' position'));
    }
    function display(next) {
      index = Math.max(0, Math.min(last, Math.round(next)));
      if (image.src !== frames[index]) image.src = frames[index];
      if (track) {
        let [x, y] = track[index];
        if (item.leftTrack) x = 2 * x - (isLeft ? 0 : 100);
        scene.style.setProperty('--x', x + '%');
        scene.style.setProperty('--y', y + '%');
      }
      const amount = Math.round(item.limit * index / last * 100) / 100;
      const value = amount + item.units;
      readout.textContent = value;
      slider.value = index;
      slider.setAttribute('aria-valuetext', value);
      slider.style.setProperty('--progress', (100 * index / last) + '%');
      const action = (target ?? index) > last / 2 ? item.reverse : item.forward;
      toggle.textContent = action;
      scene.setAttribute('aria-label', action + ' ' + label);
      toggle.setAttribute('aria-label', action + ' ' + label);
    }
    function flip() {
      if (scene.disabled) return;
      const position = target ?? index;
      stop();
      let to = position > last / 2 ? 0 : last;
      if (item.turn) {
        if (index === last) display(0);
        to = Math.min(last, (Math.floor((position % last) * 4 / last) + 1) * last / 4);
      }
      if (reduced.matches) { display(to); return; }
      const start = performance.now(), from = index;
      const duration = 185 + 680 * Math.abs(to - from) / last;
      target = to;
      scene.classList.add('is-moving');
      const tick = now => {
        const t = Math.max(0, Math.min(1, (now - start) / duration));
        display(from + (to - from) * t * t * (3 - 2 * t));
        if (t < 1) raf = requestAnimationFrame(tick);
        else stop();
      };
      raf = requestAnimationFrame(tick);
    }

    scene.addEventListener('pointerdown', e => {
      if (e.button !== 0 || scene.disabled || drag) return;
      moved = false;
      drag = { id: e.pointerId, x: e.clientX, start: index };
      scene.setPointerCapture(e.pointerId);
    });
    scene.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = (e.clientX - drag.x) * direction;
      if (!moved && Math.abs(dx) < 4) return;
      if (!moved) stop();
      moved = true;
      const delta = dx * last / (stage.clientWidth * (item.turn ? .8 : .33));
      const pos = drag.start + delta;
      display(item.turn && (pos < 0 || pos > last) ? (pos % last + last) % last : pos);
    });
    scene.addEventListener('lostpointercapture', () => { drag = null; });
    scene.addEventListener('click', e => { if (!moved || !e.detail) flip(); });
    toggle.addEventListener('click', flip);
    slider.addEventListener('input', () => { stop(); display(Number(slider.value)); });
    return {
      prepare, position: () => index,
      enable(initial = 0) {
        if (row.hidden) return;
        display(initial);
        scene.disabled = slider.disabled = toggle.disabled = false;
      }
    };
  }
  const controls = [controller(leftScene, leftRow, true), controller(rightScene, rightRow, false)];

  async function fetchFile(path, type) {
    const res = await fetch(url(path));
    if (!res.ok) throw new Error(path);
    return res[type]();
  }

  function failed() {
    error.hidden = false;
    root.classList.remove('is-ready');
    root.setAttribute('aria-busy', 'false');
  }

  async function inspect(key) {
    showMap(false);
    if (active === key && error.hidden) return;
    const token = ++selection;
    if (frames.length) saved.set(active, controls.map(c => c.position()));
    active = key;
    const item = items.get(key);
    error.hidden = true;
    root.classList.remove('is-ready');
    root.setAttribute('aria-busy', 'true');
    model.classList.toggle('is-double', Boolean(item.leftTrack));
    hint.textContent = item.hint;
    showPage(key);
    controls.forEach(c => c.prepare(item));
    for (const frame of frames) if (frame.startsWith('blob:')) URL.revokeObjectURL(frame);
    frames = [];
    try {
      if (!bundles.has(key)) {
        const bytes = await fetchFile(assetFile(key, '.bin'), 'blob');
        if (bytes.size !== item.offsets.at(-1)) throw new Error('Incomplete frame pack');
        if (token !== selection) return;
        // Bound retained compressed data even when browsing the entire library.
        if (bundles.size >= 6) bundles.delete(bundles.keys().next().value);
        bundles.set(key, bytes);
      }
      const bytes = bundles.get(key);
      frames = item.offsets.map((end, i, offsets) => !i
        ? new URL(cover(key), document.baseURI).href
        : URL.createObjectURL(bytes.slice(offsets[i - 1], end, 'image/webp')));
      if (item.loop) frames.push(frames[0]);
      controls.forEach((c, i) => c.enable(saved.get(key)?.[i]));
      root.classList.add('is-ready');
      root.setAttribute('aria-busy', 'false');
    } catch (_) { if (token === selection) failed(); }
  }

  function showMap(open) {
    map.hidden = !open;
    model.hidden = open;
    view.setAttribute('aria-expanded', String(open));
    view.querySelector('span').textContent = open ? 'Asset view' : 'Room view';
    if (open) hint.textContent = 'Select a point in the room or browse the library to inspect an object.';
    else if (active) hint.textContent = items.get(active).hint;
  }
  function installMap() {
    // Coordinates in the original room photograph, before its right-aligned crop.
    const pins = {chair:[29.7,46], drawer:[43.3,39.3], fridge:[60.5,35.5], cabinet:[73,48],
      kettle:[66,40], hanger_1:[31.7,25], sofa:[42,69], coffee_table:[51,57],
      dining_table:[79,62], blue_chair:[83,82]};
    for (const [key, [x,y]] of Object.entries(pins)) {
      const pin = makeButton('', () => { inspect(key); view.focus({preventScroll:true}); });
      const label = document.createElement('span');
      label.textContent = items.get(key).label;
      pin.append(label);
      pin.dataset.object = key;
      pin.style.setProperty('--x', x + '%');
      pin.style.setProperty('--y', y + '%');
      $('.room-scene').append(pin);
    }
    view.addEventListener('click', () => showMap(map.hidden));
  }

  const library = $('#asset-library');
  const grid = $('.catalog__grid');
  const filters = $('.catalog__filters');
  const search = $('.catalog__search input');
  let group = 'All';
  function filter() {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    for (const button of grid.children) {
      const item = items.get(button.dataset.entry);
      const text = [item.label, item.kind, item.group, button.textContent].join(' ').toLowerCase();
      button.hidden = (group !== 'All' && group !== item.group) || !text.includes(query);
      if (!button.hidden) count++;
    }
    for (const button of filters.children) button.setAttribute('aria-pressed', String(group === button.dataset.group));
    $('.catalog__empty').hidden = Boolean(count);
    grid.scrollTop = 0;
  }
  function populateLibrary() {
    const groups = new Set(['All']);
    for (const [key,item] of items) {
      groups.add(item.group);
      const button = makeButton(item.label, () => { library.close(); inspect(key); });
      button.prepend(thumbnail(key));
      button.dataset.entry = key;
      grid.append(button);
    }
    for (const name of groups) {
      const button = makeButton(name, () => { group = name; filter(); });
      button.dataset.group = name;
      filters.append(button);
    }
    search.addEventListener('input', filter);
    search.addEventListener('keydown', e => {
      if (e.key === 'Enter') grid.querySelector('button:not([hidden])')?.click();
    });
    $('.catalog__empty button').addEventListener('click', () => {
      group = 'All'; search.value = ''; filter(); search.focus();
    });
    $('.catalog__close').addEventListener('click', () => library.close());
    library.addEventListener('click', e => { if (e.target === library) library.close(); });
  }
  browse.addEventListener('click', () => {
    if (!grid.children.length) populateLibrary();
    for (const button of grid.children) button.setAttribute('aria-pressed', String(button.dataset.entry === active));
    group = 'All';
    search.value = '';
    filter();
    library.showModal();
    if (matchMedia('(pointer:fine)').matches) search.focus({preventScroll:true});
    const chosen = grid.querySelector('[aria-pressed="true"]');
    if (chosen.offsetTop + chosen.offsetHeight > grid.clientHeight) {
      grid.scrollTop = chosen.offsetTop - 5;
    }
  });

  async function init() {
    root.setAttribute('aria-busy', 'true');
    error.hidden = true;
    view.disabled = true;
    try {
      const [poses, turns] = await Promise.all([fetchFile('poses.json', 'json'), fetchFile('turns.json', 'json')]);
      for (const [key, [label,kind,forward='Open',reverse='Close',hint=defaultHint]] of Object.entries(motion)) {
        const units = ['drawer','box','kettle'].includes(key) ? ' cm' : '°';
        items.set(key, {key, label, kind, forward, reverse, units, hint, group:'Motion', turn:key === 'chair', ...poses[key]});
      }
      for (const [key, data] of Object.entries(turns)) {
        items.set(key, {key, ...data, kind:'Rotate', limit:360, units:'°', forward:'Turn', reverse:'Turn',
          turn:true, loop:true, hint:'Drag to rotate the model, or tap for a quarter turn.'});
      }
      keys = [...items.keys()];
      const requested = new URLSearchParams(location.search).get('asset');
      browse.disabled = view.disabled = false;
      for (const button of root.querySelectorAll('[data-page]')) {
        button.disabled = false;
        button.addEventListener('click', () => {
          const pages = Math.ceil(keys.length / pageSize);
          const page = Math.floor(keys.indexOf(active) / pageSize);
          inspect(keys[((page + Number(button.dataset.page) + pages) % pages) * pageSize]);
        });
      }
      installMap();
      inspect(items.has(requested) ? requested : keys[0]);
    } catch (_) { failed(); }
  }
  error.querySelector('button').addEventListener('click', () => active ? inspect(active) : init());
  const observer = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) {
      observer.disconnect();
      init();
    }
  }, {rootMargin:'550px 0px'});
  observer.observe(root);
})();
