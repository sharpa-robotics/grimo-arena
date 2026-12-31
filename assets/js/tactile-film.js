/* T14. A single decoder supplies the original camera image and all five maps.
   Values are the printed tenths of a newton from this exact film, not the
   separate D01 sphere trials. See tools/build_t14_readouts.py. */
(() => {
  'use strict';
  const root = document.getElementById('tactile-clips');
  if (!root) return;
  const find = s => root.querySelector(s);
  const video = find('video'), panel = find('.t14-readings');
  const chart = find('.t14-plot'), grid = find('.t14-grid');
  const scrub = chart.querySelector('input'), reset = find('.t14-reset');
  const time = find('.t14-time');
  const guide = document.getElementById('tactile-guide');
  const colors = ['#cf751c', '#0985ae', '#ca4379', '#389255', '#ac9020'];
  const version = new URL(document.currentScript.src).search;

  function fallback() {
    root.classList.remove('has-readings');
    panel.hidden = true;
    guide.textContent = 'Watch the force arrows and the five fingertip maps as D01 turns the bulb.';
    find('.signal-notes').hidden = true;
  }

  function start({fps, centres, fingers, tenthsN, webFrames}) {
    const lastFrame = webFrames - 1;
    if (fps !== 30 || !tenthsN[lastFrame] || fingers.length !== 5) throw Error('Unexpected T14 recording');
    const frames = tenthsN.slice(0, webFrames);
    const maxN = 25, endTime = lastFrame / fps;
    let selected = -1, last = -1;
    scrub.max = lastFrame;
    const curves = find('.t14-curves');
    curves.setAttribute('viewBox', '0 0 ' + lastFrame + ' 100');

    // Pinning a channel changes only visibility. All five values stay in sync.
    function select(index) {
      selected = index;
      reset.hidden = index < 0;
      channels.forEach(({button, path}, i) => {
        button.setAttribute('aria-pressed', String(index === i));
        path.classList.toggle('is-muted', index >= 0 && index !== i);
      });
    }

    function tick(value, horizontal) {
      const label = document.createElement('span');
      label.className = horizontal ? 't14-second' : 't14-newton';
      label.textContent = value + (horizontal && value === endTime ? ' s' : '');
      label.style[horizontal ? 'left' : 'bottom'] = (100 * value / (horizontal ? endTime : maxN)) + '%';
      grid.append(label);
    }
    for (let s = 0; s < endTime; s += 2) tick(s, true);
    tick(endTime, true);
    for (let n = 0; n <= 20; n += 10) tick(n, false);

    const channels = fingers.map((name, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', name);
      button.setAttribute('aria-pressed', 'false');
      button.style.setProperty('--channel', colors[i]);
      const tile = document.createElement('canvas');
      tile.width = tile.height = 136;
      tile.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = name;
      const value = document.createElement('b');
      button.append(tile, label, value);
      button.addEventListener('click', () => select(selected === i ? -1 : i));
      find('.t14-fingers').append(button);

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.style.stroke = colors[i];
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      path.setAttribute('d', frames.map((row, f) =>
        (f ? 'L' : 'M') + f + ' ' + (100 - 10 * row[i] / maxN)).join(' '));
      curves.append(path);
      return {button, value, path, ctx: tile.getContext('2d'), centre: centres[i]};
    });
    reset.addEventListener('click', () => {
      const active = channels[selected];
      select(-1);
      active?.button.focus({preventScroll: true});
    });

    function paint(source, frame) {
      if (last === frame) return;
      const row = frames[frame];
      const scale = (source.videoWidth || source.naturalWidth) / 1920;
      if (!scale) return;
      for (const [i, channel] of channels.entries()) {
        const {ctx, centre: [x, y], value} = channel;
        ctx.drawImage(source, (x - 68) * scale, (y - 68) * scale, 136 * scale, 136 * scale, 0, 0, 136, 136);
        value.textContent = row ? (row[i] / 10).toFixed(1) + ' N' : '–';
      }
      last = frame;
      chart.style.setProperty('--frame', (100 * frame / lastFrame) + '%');
      scrub.value = frame;
      time.textContent = (frame / fps).toFixed(2) + ' s';
      scrub.setAttribute('aria-valuetext', time.textContent +
        (row ? ', ' + row.map((v, i) => fingers[i] + ' ' + (v / 10).toFixed(1) + ' N').join(', ') : ''));
    }

    // Follow presented frames, including a single frame delivered by a paused seek.
    const clamp = f => Math.max(0, Math.min(lastFrame, f));
    const currentFrame = () => clamp(Math.floor(video.currentTime * fps + 1e-5));
    function refresh() {
      if (!video.seeking && video.readyState >= 2) paint(video, currentFrame());
    }
    if (video.requestVideoFrameCallback) {
      function presented(_, meta) {
        // A frame queued before a drag must not push the slider back.
        const frame = clamp(Math.round(meta.mediaTime * fps));
        if (!video.seeking && (!video.paused || frame === currentFrame())) paint(video, frame);
        video.requestVideoFrameCallback(presented);
      }
      video.requestVideoFrameCallback(presented);
    } else video.addEventListener('timeupdate', refresh);
    video.addEventListener('seeked', refresh);
    video.addEventListener('ended', refresh);
    video.addEventListener('loadeddata', refresh);
    video.addEventListener('error', fallback, {once: true});
    scrub.addEventListener('input', () => {
      video.dataset.userPaused = '1';
      video.pause();
      if (!video.src) video.src = video.dataset.src;
      video.currentTime = (scrub.valueAsNumber + .01) / fps;
    });
    // The poster is the clip's first frame (source frame sourceStartFrame).
    const still = new Image();
    still.onload = () => { if (last < 0) paint(still, 0); };
    still.src = video.poster;
    refresh();
    panel.hidden = false;
    root.classList.add('has-readings');
  }

  fetch('assets/tactile/t14-readouts.json' + version)
    .then(response => { if (!response.ok) throw Error('No T14 readouts'); return response.json(); })
    .then(start).catch(fallback);
})();
