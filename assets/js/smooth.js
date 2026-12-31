/* Transition layer, 2026-12-15. Runs after main.js and studies.js without changing them.
   Wherever a picture or a block used to be replaced in one frame, hold the old one and dissolve it. */
(() => {
  'use strict';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const EASE = 'cubic-bezier(.22, 1, .36, 1)';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  function dissolve(hold, ms = 700) {
    if (!hold || hold.dataset.going) return;
    hold.dataset.going = '1';
    const fade = hold.animate({ opacity: [1, 0] }, { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
    fade.onfinish = fade.oncancel = () => hold.remove();
  }

  /* ── Films ─────────────────────────────────────────────────────────────── */
  // Black fades to skip, in seconds [start, loop end].
  // quicksilver starts at 1.5 s, when the second robot fades in (the single-robot opening is skipped).
  const TRIM = { droid_d01: [0, .62], scene_trailer: [.55, .75], tactile_t14: [0, 0], quicksilver: [1.5, .12] };
  const trim = (video) => TRIM[(video.currentSrc || video.src).match(/([^/]+)\.mp4/)?.[1]] || [0, .12];

  // The picture on screen now, kept on top of the video.
  function holdFrame(video) {
    const plate = video.parentElement;
    $$('.plate__hold', plate).forEach((old) => old.remove());
    if (video.readyState < 2 || !video.videoWidth) return null;
    const scale = Math.min(1, video.clientWidth * devicePixelRatio / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.className = 'plate__hold';
    canvas.style.objectPosition = getComputedStyle(video).objectPosition;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    plate.append(canvas);
    return canvas;
  }

  // Dissolve once the video shows a frame that satisfies ready(time).
  function whenShown(video, ready, done) {
    let over = false;
    const finish = () => { if (!over) { over = true; done(); } };
    setTimeout(finish, 5000);
    if (!video.requestVideoFrameCallback) { video.addEventListener('seeked', finish, { once: true }); return; }
    const check = (_, meta) => {
      if (over) return;
      if (ready(meta.mediaTime)) finish();
      else video.requestVideoFrameCallback(check);
    };
    video.requestVideoFrameCallback(check);
  }

  function smoothLoop(video) {
    video.loop = false;
    let turning = false, inPoint = 0;
    const restart = () => {
      if (turning || !Number.isFinite(video.duration)) return;
      turning = true;
      const hold = holdFrame(video);
      inPoint = trim(video)[0];
      // Read this before seeking: a seek away from the end clears 'ended'.
      const ended = video.ended;
      video.currentTime = inPoint;
      if (ended) video.play().catch(() => {});
      whenShown(video, (t) => t < inPoint + 1, () => { dissolve(hold, 900); turning = false; });
    };
    const due = () => video.currentTime >= video.duration - trim(video)[1];
    const watch = () => {
      if (!video.paused && !video.seeking && due()) restart();
      if (video.requestVideoFrameCallback && !video.paused) video.requestVideoFrameCallback(watch);
    };
    video.addEventListener('playing', watch);
    video.addEventListener('timeupdate', () => { if (!video.paused && !video.seeking && due()) restart(); });
    video.addEventListener('ended', restart);
  }

  function prepareFilm(video) {
    if (video.loop) smoothLoop(video);
    video.addEventListener('loadedmetadata', () => {
      const start = trim(video)[0];
      if (start && video.currentTime < start) video.currentTime = start;
    });

    // The poster is a frame from the middle of the clip: dissolve it instead of cutting to the first frame.
    if (video.poster && video.closest('.plate')) {
      const still = new Image();
      still.className = 'plate__hold';
      still.alt = '';
      still.src = video.poster;
      still.style.objectPosition = getComputedStyle(video).objectPosition;
      video.parentElement.append(still);
      video.addEventListener('playing', () => {
        whenShown(video, (t) => t >= trim(video)[0] - .05, () => dissolve(still));
      }, { once: true });
      video.addEventListener('seeking', () => { if (video.paused) dissolve(still, 300); });
    }
  }
  $$('main .plate > video[data-src], #cover-room').forEach(prepareFilm);

  /* ── Task library: filter and view ─────────────────────────────────────── */
  const grid = $('#task-grid');
  function regroup(bar) {
    if (!bar) return;
    let height, ghost;
    bar.addEventListener('click', (e) => {
      if (!e.target.closest('button[aria-pressed="false"]')) { ghost = null; return; }
      height = grid.offsetHeight;
      ghost = grid.cloneNode(true);
      ghost.removeAttribute('id');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
    }, true);
    bar.addEventListener('click', () => {
      if (!ghost) return;
      const old = ghost, next = grid.offsetHeight;
      ghost = null;
      Object.assign(old.style, { position: 'absolute', left: grid.offsetLeft + 'px', top: grid.offsetTop + 'px', width: grid.offsetWidth + 'px', pointerEvents: 'none' });
      grid.after(old);
      dissolve(old, 260);
      old.style.overflow = 'hidden';
      for (const el of [old, grid]) el.animate({ height: [height + 'px', next + 'px'] }, { duration: 650, easing: EASE });
      $$('.task:not(.is-hidden)', grid).forEach((tile, i) => tile.animate(
        { opacity: [0, 1], transform: ['translateY(14px)', 'none'] },
        { duration: 600, delay: 80 + Math.min(i, 11) * 28, easing: EASE, fill: 'backwards' }));
    });
  }
  if (grid) {
    grid.parentElement.style.position = 'relative';
    regroup($('.filters'));
    regroup($('.view-switch'));
  }

  /* ── Full abstract ─────────────────────────────────────────────────────── */
  const abstract = $('details.abstract');
  if (abstract) {
    const body = document.createElement('div');
    body.style.overflow = 'hidden';
    body.append(...$$(':scope > p', abstract));
    abstract.append(body);
    let moving;
    $('summary', abstract).addEventListener('click', (e) => {
      e.preventDefault();
      moving?.cancel();
      const opening = !abstract.open;
      abstract.open = true;
      const full = body.scrollHeight + 'px';
      moving = body.animate(opening ? { height: ['0px', full], opacity: [0, 1] } : { height: [full, '0px'], opacity: [1, 0] },
        { duration: opening ? 650 : 420, easing: EASE });
      moving.onfinish = () => { if (!opening) abstract.open = false; };
    });
  }

  /* ── Asset viewer ──────────────────────────────────────────────────────── */
  const study = $('#assets');
  if (study) {
    const stage = $('.study__stage', study);
    let hold;
    const keep = () => {
      hold?.remove();
      const box = stage.getBoundingClientRect();
      if (!box.width || !study.classList.contains('is-ready')) { hold = null; return; }
      const canvas = document.createElement('canvas');
      canvas.className = 'plate__hold';
      canvas.style.zIndex = 2;
      canvas.width = Math.round(box.width * devicePixelRatio);
      canvas.height = Math.round(box.height * devicePixelRatio);
      const pen = canvas.getContext('2d');
      pen.scale(devicePixelRatio, devicePixelRatio);
      for (const scene of $$('.study__scene', stage).reverse()) {
        if (scene.hidden) continue;
        const part = scene.getBoundingClientRect(), img = $('img', scene), at = img.getBoundingClientRect();
        if (!img.complete || !img.naturalWidth) continue;
        pen.save();
        pen.beginPath();
        pen.rect(part.left - box.left, part.top - box.top, part.width, part.height);
        pen.clip();
        pen.drawImage(img, at.left - box.left, at.top - box.top, at.width, at.height);
        pen.restore();
      }
      stage.append(canvas);
      hold = canvas;
      setTimeout(() => dissolve(canvas), 6000);
    };
    const release = async () => {
      const old = hold;
      if (!old || !study.classList.contains('is-ready')) return;
      hold = null;
      await Promise.all($$('.study__scene:not([hidden]) img', stage).map((img) => img.decode().catch(() => {})));
      dissolve(old, 600);
    };
    study.addEventListener('click', (e) => {
      const picked = e.target.closest('.assets button[aria-pressed="false"], [data-page], .catalog__grid button[aria-pressed="false"]');
      if (picked) keep();
    }, true);
    study.addEventListener('click', () => { if (hold) requestAnimationFrame(release); });
    new MutationObserver(release).observe(study, { attributes: true, attributeFilter: ['class'] });

    // Side by side, the viewer (picture and controls) is as tall as the text column: its width follows from the
    // picture's aspect ratio, so the picture is never cropped and the drag points stay on the model.
    const viewer = $('.study__viewer', study), copy = $('.study__copy', study);
    const wide = matchMedia('(min-width: 861px)');
    const fitViewer = () => {
      if (!wide.matches) { viewer.style.maxWidth = ''; return; }
      const sh = stage.offsetHeight;
      if (!sh || !stage.offsetWidth) return;                       // the room map is showing
      const extra = viewer.offsetHeight - sh;                      // controls under the picture
      const width = Math.round(Math.max(320, copy.offsetHeight - extra) * stage.offsetWidth / sh);
      viewer.style.maxWidth = width + 'px';
    };
    new ResizeObserver(() => requestAnimationFrame(fitViewer)).observe(copy);
    new ResizeObserver(() => requestAnimationFrame(fitViewer)).observe(stage);
    wide.addEventListener('change', fitViewer);
  }
})();

/* Robot: side by side, the text column is at least as tall as the film picture; the spec rows share the spare
   height (smooth.css), so the table ends level with the picture whenever the text fits. */
(() => {
  const plate = document.querySelector('#robot .plate');
  const text = document.querySelector('#robot .feature__text');
  if (!plate || !text || !('ResizeObserver' in window)) return;
  const fit = () => text.style.setProperty('--robot-h', `${plate.offsetHeight}px`);
  new ResizeObserver(() => requestAnimationFrame(fit)).observe(plate);
})();
