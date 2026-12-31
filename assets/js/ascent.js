/* Mirrored, independent rankings with one absolute success-rate scale. */
(() => {
  const chart = document.querySelector('#ascent');
  const plot = chart.querySelector('.ascent__plot');
  const axis = chart.querySelector('.ascent__axis');
  const detail = chart.querySelector('.ascent__detail');
  const action = detail.querySelector('button');
  const sides = ['agent', 'traditional'];
  let standings, pinned, active, lastSize;
  let top = 100;
  const pct = value => value.toFixed(1) + '%';
  // 0–40% fills the lower 60% of the height; the sparsely reached part above it is compressed.
  const knee = 40, kneeShare = 60;
  const share = value => value <= knee ? value / knee * kneeShare
    : kneeShare + (value - knee) / (top - knee) * (100 - kneeShare);

  // Fixed 0–100% scale, linear on each side of the knee; icons spread out beside it and their leads
  // point to the exact values.
  function drawAxis() {
    const step = 20;
    top = 100;
    axis.replaceChildren();
    for (let v = 0; v <= top; v += step) {
      const tick = document.createElement('span');
      tick.textContent = v + '%';
      tick.style.bottom = share(v) + '%';
      axis.append(tick);
    }
  }

  // Icons sit in one or two columns beside the axis, in score order, at their score where there is room
  // and pushed apart where scores are close. Each one gets a lead to its exact value on the axis that
  // bends only in the gap next to the axis, so no lead crosses an icon or another lead.
  // x is the distance from the centre of the plot.
  function layout(ranked, width, height) {
    const points = Array.from(ranked, ([row, rank]) => ({
      row, rank, value:height * (1 - share(row.results.avg.total.success) / 100)
    }));
    const n = points.length;
    let size = Math.min(34, Math.max(20, width * .09));
    if (n > 1) size = Math.max(18, Math.min(size, 2 * height / (n - 1) - 12));
    const pitch = size / 2 + 6;
    points.forEach((p, k) => { p.y = k ? Math.max(p.value, points[k - 1].y + pitch) : p.value; });
    if (n && points[n - 1].y > height) {
      points[n - 1].y = height;
      for (let k = n - 2; k >= 0; k--) points[k].y = Math.min(points[k].y, points[k + 1].y - pitch);
    }
    const axisEdge = width - axis.offsetLeft;
    const bend = Math.max(36, width * .14);
    const inner = axisEdge + bend + size / 2;
    // Leave room for the inner column's values.
    const outer = inner + size + Math.max(54, size * 1.3);
    let lastInner = -Infinity;
    for (const p of points) {
      // Use the outer column only when the inner one is still taken at this height.
      if (p.y - lastInner >= size + 6) { p.x = inner; lastInner = p.y; }
      else p.x = outer;
    }
    return {points, size, axisEdge, turn: axisEdge + bend - 6};
  }

  function hide() {
    pinned?.setAttribute('aria-pressed', 'false');
    active?.classList.remove('is-active');
    pinned = active = null;
    chart.querySelectorAll('.route__leads .is-active').forEach(el => el.classList.remove('is-active'));
    detail.hidden = true;
    chart.classList.remove('has-detail');
  }

  function show(button, point, side, stick) {
    if (pinned && !stick) return;
    hide();
    const {row,rank,x,y} = point;
    const total = row.results.avg.total;
    const values = ['A','B','C'].map(key => key + '  ' + pct(row.results[key].total.success));
    const score = total.stage == null ? '' : ' · Stage ' + total.stage.toFixed(1);
    detail.querySelector('strong').textContent = `#${rank}  ${standings.policyName(row.name)}  ·  ${pct(total.success)}`;
    const lines = detail.querySelectorAll('span');
    lines[0].textContent = values.join('   ');
    lines[1].textContent = row.type + score;
    const center = plot.clientWidth / 2 + (side === 'agent' ? -x : x);
    detail.style.left = `clamp(var(--card) / 2 + 6px, ${center}px, 100% - var(--card) / 2 - 6px)`;
    detail.style.top = y + 'px';
    detail.classList.toggle('is-below', y < 135);
    detail.hidden = false;
    action.hidden = !stick;
    active = button;
    active.classList.add('is-active');
    button.closest('.route').querySelector('.route__leads path[data-rank="' + rank + '"]')?.classList.add('is-active');
    chart.classList.add('has-detail');
    if (stick) {
      pinned = button;
      button.setAttribute('aria-pressed','true');
      action.onclick = () => { hide(); standings.inspect(row); };
    }
  }

  function drawRoute(side, width, height) {
    const route = chart.querySelector('.route--' + side);
    const trail = route.querySelector('.route__trail');
    const {points,size,axisEdge,turn} = layout(standings[side], width, height);
    const right = side === 'traditional';
    route.style.setProperty('--diameter', size + 'px');
    route.classList.toggle('is-empty', !points.length);
    if (!points.length) {
      trail.innerHTML = '<p class="route__empty">No ranked results yet</p>';
      return;
    }
    const list = document.createElement('ol');
    const local = d => right ? d : width - d;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'route__leads');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    let paths = '';
    for (const p of points) {
      const {row,rank,x,y} = p;
      const total = row.results.avg.total;
      const item = document.createElement('li');
      item.className = 'climber';
      item.style.left = local(x) + 'px';
      item.style.top = y + 'px';
      // Lead from the icon to its exact value on the axis.
      paths += `<path data-rank="${rank}" d="M${local(x - size / 2)} ${y}H${local(turn)}L${local(axisEdge)} ${p.value}"/>`
        + `<circle cx="${local(axisEdge)}" cy="${p.value}" r="2.6"/>`;
      const value = document.createElement('span');
      value.className = 'climber__value';
      value.textContent = pct(total.success);
      item.append(value);
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', `${right ? 'Imitation learning' : 'Robot-use agents'} rank ${rank}, ${standings.policyName(row.name)}, ${pct(total.success)} success`);
      button.setAttribute('aria-pressed','false');
      button.innerHTML = standings.methodMark(row.name);
      if (p === points[0]) {
        const caption = document.createElement('span');
        caption.className = 'climber__winner';
        caption.textContent = standings.policyName(row.name) + '  ·  ' + pct(total.success);
        item.append(caption);
      }
      const dismiss = () => { if (!pinned && active === button) hide(); };
      button.addEventListener('pointerenter', e => {
        if (e.pointerType === 'mouse') show(button, p, side, false);
      });
      button.addEventListener('pointerleave', dismiss);
      button.addEventListener('focus', () => {
        if (pinned && pinned !== button) hide();
        show(button, p, side, false);
      });
      button.addEventListener('blur', dismiss);
      button.addEventListener('click', e => {
        if (button === pinned) return hide();
        show(button, p, side, true);
        if (e.detail === 0) action.focus({preventScroll:true});
      });
      item.append(button);
      list.append(item);
    }
    svg.innerHTML = paths;
    trail.replaceChildren(svg, list);
  }
  document.addEventListener('pointerdown', e => {
    if (pinned && !detail.contains(e.target) && !e.target.closest('.climber')) hide();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && active) {
      if (detail.contains(document.activeElement)) pinned?.focus({preventScroll:true});
      hide();
    }
  });
  document.addEventListener('focusin', e => {
    if (pinned && !chart.contains(e.target)) hide();
  });

  function draw() {
    if (!standings || !plot.clientWidth) return;
    hide();
    chart.dataset.state = 'ready';
    drawAxis();
    lastSize = [plot.clientWidth,plot.clientHeight];
    sides.forEach(key => drawRoute(key, lastSize[0]/2, lastSize[1]));
  }
  chart.addEventListener('standings', e => { standings = e.detail; draw(); });
  new ResizeObserver(() => {
    if (lastSize && (plot.clientWidth !== lastSize[0] || plot.clientHeight !== lastSize[1])) draw();
  }).observe(plot);
})();
