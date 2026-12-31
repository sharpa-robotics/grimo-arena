/* Tutorial page: copy buttons, the task picker that rewrites the preview request, videos that play while visible,
   the agent-session animation, the method and branch switches and the chapter bar following the scroll position. */
(() => {
  'use strict';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (video) => {
    if (video.preload !== 'auto') video.preload = 'auto';
    const playing = video.play();
    if (playing) playing.catch(() => {});
  };

  // Copy buttons on requests and commands. navigator.clipboard exists only in secure contexts, and the
  // LAN editions are served over plain HTTP, so copying falls back to a hidden text area.
  const copyWithTextArea = (text) => {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;';
    document.body.append(area);
    area.select();
    area.setSelectionRange(0, text.length);
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (_) { copied = false; }
    area.remove();
    return copied;
  };
  const writeClipboard = async (text) => {
    if (window.isSecureContext && navigator.clipboard) {
      try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* use the text area */ }
    }
    return copyWithTextArea(text);
  };
  // The text to copy: without the parts written for the other branch.
  const visibleText = (node) => {
    const copied = node.cloneNode(true);
    const other = document.querySelector('.tut')?.dataset.branch === 'main' ? '.tut-on-bench' : '.tut-on-main';
    copied.querySelectorAll(other).forEach((part) => part.remove());
    return copied.textContent.trim();
  };
  // When the browser refuses both, select the text so Ctrl+C or Cmd+C copies it.
  const selectText = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  };
  const copy = async (button, node) => {
    const copied = await writeClipboard(visibleText(node));
    button.focus({ preventScroll: true });
    if (!copied) selectText(node);
    button.textContent = copied ? 'Copied' : 'Press Ctrl+C';
    button.classList.toggle('is-done', copied);
    setTimeout(() => { button.textContent = 'Copy'; button.classList.remove('is-done'); }, copied ? 1400 : 2600);
  };
  const addButton = (host, node) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tut-copy';
    button.textContent = 'Copy';
    button.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); copy(button, node); });
    host.append(button);
  };
  document.querySelectorAll('.tut-ask').forEach((ask) => addButton(ask, ask.querySelector('blockquote')));
  document.querySelectorAll('.tut-run').forEach((run) => addButton(run, run.querySelector('code')));

  // Task picker: a large player above 24 thumbnails; picking one rewrites the preview request and command.
  const TASKS = [
    ['T01', 'Return desk stationery', 'rearrange', 'return_desk_stationery'],
    ['T02', 'Return spice bottles', 'rearrange', 'return_spice_bottles'],
    ['T03', 'Set the tableware', 'rearrange', 'set_tableware'],
    ['T04', 'Shelve a desk book', 'rearrange', 'return_desk_books_to_shelf'],
    ['T05', 'Clear cans into the bin', 'rearrange', 'clear_cans_into_bin'],
    ['T06', 'Put the apple in the fridge', 'artic', 'put_apple_in_fridge'],
    ['T07', 'Take a box from the drawer', 'artic', 'take_box_from_bedside_drawer'],
    ['T08', 'Take a bowl from the cabinet', 'artic', 'take_item_from_cabinet'],
    ['T09', 'Plug in the adapter', 'assembly', 'plug_adapter_into_socket'],
    ['T10', 'Hand over a plate to the rack', 'assembly', 'plate_to_rack'],
    ['T11', 'Return the kettle to its base', 'assembly', 'return_kettle_to_base'],
    ['T12', 'Hang mugs on the rack', 'assembly', 'hang_mug_on_rack'],
    ['T13', 'Hang the hanger', 'assembly', 'hang_hanger'],
    ['T14', 'Install a light bulb', 'assembly', 'install_light_bulb'],
    ['T15', 'Grind pepper into the pan', 'assembly', 'grind_pepper_into_pan'],
    ['T16', 'Tongs: food into the pan', 'tool', 'tongs_food_to_pot'],
    ['T17', 'Flip food with a spatula', 'tool', 'flip_food_with_spatula'],
    ['T18', 'Sweep paper balls', 'tool', 'sweep_paper_balls'],
    ['T19', 'Open and close scissors', 'tool', 'open_close_scissors'],
    ['T20', 'Box to the upper shelf', 'wholebody', 'box_to_upper_shelf'],
    ['T21', 'Push the chair under the desk', 'wholebody', 'push_chair_under_desk'],
    ['T22', 'Box from floor to shelf', 'wholebody', 'box_to_shelf'],
    ['T23', 'Serve cups on a tray', 'wholebody', 'serve_cups'],
    ['T24', 'Pan from cabinet to stove', 'wholebody', 'pan_to_stove'],
  ];
  const CATEGORY = {
    rearrange: ['Rearrangement', '--c-rearrange'], artic: ['Articulation', '--c-artic'], assembly: ['Assembly', '--c-assembly'],
    tool: ['Tool use', '--c-tool'], wholebody: ['Whole-body', '--c-wholebody'],
  };
  const wall = document.getElementById('task-wall');
  const ask = document.getElementById('preview-ask');
  const scene = document.getElementById('preview-scene');
  if (wall && ask && scene) {
    wall.innerHTML = `
      <div class="tut-wall__stage tut-frame tut-frame--dark">
        <video data-auto muted loop playsinline preload="none"></video>
        <p class="tut-wall__label"><b></b><span></span><em></em></p>
      </div>
      <div class="tut-wall__grid"></div>`;
    const stage = wall.querySelector('video');
    const label = wall.querySelector('.tut-wall__label');
    const grid = wall.querySelector('.tut-wall__grid');
    let stageVisible = false;
    const tiles = TASKS.map(([id, name, cat], index) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'tut-tile';
      tile.title = `${id} · ${name}`;
      tile.setAttribute('aria-label', `${id}: ${name}`);
      tile.setAttribute('aria-pressed', 'false');
      tile.style.setProperty('--cat', `var(${CATEGORY[cat][1]})`);
      tile.innerHTML = `<img src="assets/poster/tasks/${id}.jpg" alt="" loading="lazy"><span>${id}</span>`;
      tile.addEventListener('click', () => select(index));
      grid.append(tile);
      return tile;
    });
    function select(index) {
      const [id, name, cat, slug] = TASKS[index];
      tiles.forEach((tile, i) => tile.setAttribute('aria-pressed', String(i === index)));
      stage.poster = `assets/poster/tasks/${id}.jpg`;
      stage.src = `assets/video/tasks/${id}.mp4`;
      if (stageVisible && !reduceMotion) play(stage);
      label.style.setProperty('--cat', `var(${CATEGORY[cat][1]})`);
      label.querySelector('b').textContent = id;
      label.querySelector('span').textContent = name;
      label.querySelector('em').textContent = CATEGORY[cat][0];
      ask.textContent = `Open ${id} for manual testing.`;
      scene.textContent = `${id}_${slug}.json`;
    }
    select(9);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => { stageVisible = entry.isIntersecting; }, { threshold: .33 }).observe(stage);
    }
  }

  // Photo / simulation comparison: the range input moves the split, the thumbnails switch the view.
  const compare = document.getElementById('pantry-compare');
  if (compare) {
    const range = compare.querySelector('input');
    const photo = compare.querySelector('.tut-compare__photo');
    const sim = compare.querySelector('.tut-compare__sim');
    const picks = [...document.querySelectorAll('.tut-compare__pick button')];
    range.addEventListener('input', () => compare.style.setProperty('--pos', `${range.value}%`));
    picks.forEach((button) => button.addEventListener('click', () => {
      const view = button.dataset.view;
      photo.src = `assets/tutorial/pantry_photo_${view}.jpg`;
      sim.src = `assets/tutorial/pantry_sim_${view}.jpg`;
      picks.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    }));
  }

  // Layout picker: the thumbnails switch the whole-room view.
  const rooms = document.getElementById('room-layouts');
  if (rooms) {
    const image = rooms.querySelector('img');
    const tag = rooms.querySelector('.tut-rooms__tag');
    const choices = [...document.querySelectorAll('.tut-rooms__pick button')];
    choices.forEach((button) => button.addEventListener('click', () => {
      image.src = `assets/tutorial/rearrange_room_${button.dataset.layout}.webp`;
      image.alt = `The whole Grimo room seen from above in simulation: ${button.textContent.trim().toLowerCase()}`;
      tag.textContent = button.textContent.trim();
      choices.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    }));
  }

  // Videos marked data-auto play while at least a third of them is on screen.
  const autoVideos = [...document.querySelectorAll('video[data-auto]')];
  if (reduceMotion) {
    autoVideos.forEach((video) => { video.controls = true; });
  } else if ('IntersectionObserver' in window) {
    const watcher = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => (isIntersecting ? play(target) : target.pause()));
    }, { threshold: .33 });
    autoVideos.forEach((video) => watcher.observe(video));
  }

  // Agent session: lines appear one after another the first time it scrolls into view.
  document.querySelectorAll('.tut-term').forEach((term) => {
    term.querySelectorAll('li').forEach((line, i) => line.style.setProperty('--i', i));
    if (reduceMotion || !('IntersectionObserver' in window)) { term.classList.add('is-play'); return; }
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { term.classList.add('is-play'); seen.disconnect(); }
    }, { threshold: .4 });
    seen.observe(term);
  });

  // Method switch (chapters 05 and 06): agent or imitation learning. Both switches and the chapter cards follow one
  // choice; the clicked switch stays where it was on screen. ?method=il opens the imitation-learning view.
  const page = document.querySelector('.tut[data-method]');
  const methodButtons = [...document.querySelectorAll('.tut-method button[data-method]')];
  if (page && methodButtons.length) {
    const setMethod = (method, anchor) => {
      const before = anchor ? anchor.getBoundingClientRect().top : 0;
      page.dataset.method = method;
      methodButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.method === method)));
      if (!anchor) return;
      const shift = anchor.getBoundingClientRect().top - before;
      if (shift) scrollBy({ top: shift, behavior: 'instant' });
      const url = new URL(location.href);
      if (method === 'agent') url.searchParams.delete('method'); else url.searchParams.set('method', method);
      history.replaceState(history.state, '', url);
    };
    methodButtons.forEach((button) => button.addEventListener('click', () => setMethod(button.dataset.method, button)));
    // The method links in chapter 02 open chapter 05 in that method's view.
    document.querySelectorAll('a[data-method]').forEach((link) => link.addEventListener('click', () => setMethod(link.dataset.method)));
    const asked = new URLSearchParams(location.search).get('method');
    if (asked === 'il' || asked === 'agent') {
      setMethod(asked);
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  }

  // Branch switch (internal edition): commands and notes for main (default) or d01-bench. The list beside the logo and
  // the links in the text follow one choice; what is being read stays where it was on screen.
  // ?branch=d01-bench opens the d01-bench view.
  const branchList = document.querySelector('.tut-branch select');
  if (page && branchList) {
    const setBranch = (branch, clicked) => {
      const other = branch === 'main' ? '.tut-on-bench' : '.tut-on-main';
      let anchor = clicked === branchList ? document.elementFromPoint(innerWidth / 2, innerHeight * .4) : clicked;
      while (anchor && anchor !== page && (anchor.matches(other) || anchor.closest(other))) anchor = anchor.parentElement;
      const before = anchor ? anchor.getBoundingClientRect().top : 0;
      page.dataset.branch = branch;
      branchList.value = branch;
      if (!clicked) return;
      const shift = anchor ? anchor.getBoundingClientRect().top - before : 0;
      if (shift) scrollBy({ top: shift, behavior: 'instant' });
      const url = new URL(location.href);
      if (branch === 'main') url.searchParams.delete('branch'); else url.searchParams.set('branch', branch);
      history.replaceState(history.state, '', url);
    };
    branchList.addEventListener('change', () => setBranch(branchList.value, branchList));
    document.querySelectorAll('button[data-branch]').forEach((button) => button.addEventListener('click', () => setBranch(button.dataset.branch, button)));
    // Links from before the branch was renamed say merge-main.
    const askedBranch = new URLSearchParams(location.search).get('branch');
    setBranch(['d01-bench', 'merge-main'].includes(askedBranch) ? 'd01-bench' : 'main');
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }

  // Track switch (chapter 02): the interface box shows what the chosen track sends and accepts.
  document.querySelectorAll('.tut-iface__core[data-track]').forEach((core) => {
    const buttons = [...core.querySelectorAll('.tut-track button')];
    buttons.forEach((button) => button.addEventListener('click', () => {
      core.dataset.track = button.dataset.track;
      buttons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    }));
  });

  // Chapter bar follows the scroll position.
  const links = [...document.querySelectorAll('.tut-bar a')];
  const sections = links.map((a) => document.querySelector(a.getAttribute('href')));
  const strip = document.querySelector('.tut-bar ol');
  let shown = -1;
  // On narrow screens the bar scrolls sideways: keep the current chapter in its middle.
  const reveal = (link) => {
    const bar = strip.getBoundingClientRect(), box = link.getBoundingClientRect();
    const left = strip.scrollLeft + box.left - bar.left - (bar.width - box.width) / 2;
    strip.scrollTo({ left, behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  const mark = () => {
    const line = innerHeight * .35;
    let current = -1;
    sections.forEach((section, i) => { if (section && section.getBoundingClientRect().top <= line) current = i; });
    links.forEach((a, i) => a.setAttribute('aria-current', String(i === current)));
    if (current !== shown) { shown = current; reveal(links[Math.max(current, 0)]); }
  };
  addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true });
  mark();
})();
