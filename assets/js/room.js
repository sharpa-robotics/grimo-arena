/* Room view: drag to turn and tilt the furnished room. Runs after studies.js, which owns the markers and the view switch.
   assets/room/ (tools/render_room.py) holds pictures of the room rendered from 30 directions at each of 7 heights, and a
   light copy of its geometry. Between pictures, the neighbouring ones are projected onto that geometry and blended, so
   every angle is available and still shows the rendered room. Without a graphics card the closest picture is shown instead.
   Until it is ready, or if loading fails, the original photograph and its markers stay as they are. */
(() => {
  'use strict';
  const study = document.getElementById('assets');
  const map = document.getElementById('room-map');
  if (!study || !map) return;
  const revision = new URL(document.currentScript.src).search;
  const load = async (name, as) => {
    const res = await fetch('assets/room/' + name + revision);
    if (!res.ok) throw new Error(res.url);
    return as ? res[as]() : res;
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(pointer: coarse)').matches;
  const scene = map.querySelector('.room-scene');
  const view = study.querySelector('.study__switch');
  const hint = document.getElementById('study-hint');
  const RAD = Math.PI / 180;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const mod = (x, n) => ((x % n) + n) % n;

  const row = document.createElement('div');
  row.className = 'room-turn';
  row.innerHTML = ['Turn', 'Tilt'].map((name) => `<label><span>${name}</span>
    <input type="range" class="study__range" min="0" max="359" value="0" aria-label="${name} the room" disabled>
    <output class="study__value" aria-live="off">0°</output></label>`).join('');
  const sliders = row.querySelectorAll('input');

  let data, painter;
  const pictures = [];                        // the encoded views, by number, as they arrive
  const aim = [0, 0], pos = [0, 0], speed = [0, 0];       // [turn, tilt] in degrees; the turn runs clockwise from the opening view
  let raf = 0, last = 0, drag = null, moved = false;
  const limit = (i, x) => i ? clamp(x, data.pitches[0], data.pitches.at(-1)) : x;

  /* ---------- camera: the same path as look() and path() in render_room.py ---------- */
  function camera(yaw, pitch) {
    const { path, centre, ratio, aspect } = data;
    const n = path.shift[0].length, u = mod(yaw, 360) / 360 * n, i = Math.floor(u), fu = u - i;
    const v = (pitch - path.low) / path.rise, j = clamp(Math.floor(v), 0, path.dist.length - 2), fv = v - j;
    const mix = (a, b, t) => a + (b - a) * t;
    const shifts = [j, j + 1].map((k) => mix(path.shift[k][i % n], path.shift[k][(i + 1) % n], fu));
    const dist = mix(path.dist[j], path.dist[j + 1], fv);
    const a = (data.start - yaw) * RAD, e = pitch * RAD;
    const away = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
    const right = [-Math.sin(a), Math.cos(a), 0];
    const up = [-Math.cos(a) * Math.sin(e), -Math.sin(a) * Math.sin(e), Math.cos(e)];
    const eye = centre.map((c, k) => c + away[k] * dist + (k === 2 ? mix(...shifts, fv) : 0));
    const line = (axis, scale) => [...axis.map((x) => x * scale), -scale * (axis[0] * eye[0] + axis[1] * eye[1] + axis[2] * eye[2])];
    const depth = line(away, -1), near = dist - data.depth, far = dist + data.depth;
    const z = depth.map((x) => x * (far + near) / (far - near));
    z[3] -= 2 * far * near / (far - near);
    // rows of the projection; walls: those between the camera and the room are gone
    return { eye, rows: [line(right, 2 * ratio), line(up, 2 * ratio / aspect), z, depth],
      walls: data.walls.map(([x, y, at]) => eye[0] * x + eye[1] * y <= at) };
  }
  function project({ rows }, p) {
    const [x, y, , w] = rows.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3]);
    return [50 + 50 * x / w, 50 - 50 * y / w];
  }

  /* ---------- rendered views ---------- */
  const angles = (k) => [k % data.yaws * 360 / data.yaws, data.pitches[Math.floor(k / data.yaws)]];
  // The four views around an angle, with their shares.
  function around([yaw, pitch]) {
    const n = data.yaws, u = mod(yaw, 360) / 360 * n, i = Math.floor(u), fu = u - i, rings = data.pitches;
    let j = 0;
    while (j < rings.length - 2 && pitch >= rings[j + 1]) j++;
    const fv = (pitch - rings[j]) / (rings[j + 1] - rings[j]);
    return [[i, j, (1 - fu) * (1 - fv)], [i + 1, j, fu * (1 - fv)], [i, j + 1, (1 - fu) * fv], [i + 1, j + 1, fu * fv]]
      .filter((c) => c[2] > 1e-4).map(([a, b, w]) => [b * n + a % n, w]);
  }
  function apart(k, [yaw, pitch]) {
    const [y, p] = angles(k);
    return Math.hypot(mod(y - yaw + 180, 360) - 180, p - pitch);
  }
  const nearest = (numbers, at) => [...numbers].map((k) => [apart(k, at), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

  /* ---------- drawing ---------- */
  const VERTEX = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 at;
    uniform vec3 low, size; uniform mat4 cam, key[4]; uniform float back;
    out vec4 seen[4]; out vec3 place;
    void main() {
      vec4 p = vec4(low + at * size, 1.);
      place = p.xyz;
      for (int i = 0; i < 4; i++) seen[i] = key[i] * p;
      gl_Position = cam * p;
      gl_Position.z += back * gl_Position.w;
      gl_PointSize = 2.;
    }`;
  const FRAGMENT = `#version 300 es
    precision highp float; precision highp sampler2DShadow;
    in vec4 seen[4]; in vec3 place; out vec4 colour;
    uniform vec4 share; uniform vec3 eye[4]; uniform vec2 texel; uniform float bias;
    uniform sampler2D view0, view1, view2, view3;
    uniform sampler2DShadow deep0, deep1, deep2, deep3;
    // A little wider than one sample: the geometry is approximate, so the edges of nearer things are avoided.
    float open(sampler2DShadow deep, vec3 p) {
      float a = textureLod(deep, p, 0.);
      a = min(a, textureLod(deep, p + vec3(texel.x, 0, 0), 0.)); a = min(a, textureLod(deep, p - vec3(texel.x, 0, 0), 0.));
      a = min(a, textureLod(deep, p + vec3(0, texel.y, 0), 0.)); a = min(a, textureLod(deep, p - vec3(0, texel.y, 0), 0.));
      return a;
    }
    vec3 spot(vec4 at) { vec3 p = at.xyz / at.w * .5 + .5; p.z -= bias; return p; }
    float clear = 0.;
    vec4 look(sampler2D view, sampler2DShadow deep, vec4 at, float part, vec3 from, vec3 up) {
      vec3 p = spot(at);
      vec3 c = textureLod(view, vec2(p.x, 1. - p.y), 0.).rgb;
      float w = part * open(deep, p), facing = abs(dot(up, normalize(from - place)));
      clear += w;
      w *= facing * facing + 1e-3;            // the flatter a view sees the surface, the less detail it has of it
      return vec4(c * w, w);
    }
    // No view sees this spot well. Take what is there if it is only beside an edge, otherwise continue the surroundings.
    vec4 fill(sampler2D view, sampler2DShadow deep, vec4 at, float part) {
      vec3 p = spot(at);
      if (textureLod(deep, p - vec3(0, 0, bias), 0.) > .5) return vec4(textureLod(view, vec2(p.x, 1. - p.y), 0.).rgb, 1) * part;
      vec4 sum = vec4(0);
      for (float r = 2.; r < 60.; r *= 1.3) {
        for (int i = 0; i < 12; i++) {
          float a = float(i) * .5236 + r;
          vec3 q = p + vec3(vec2(cos(a), sin(a)) * r * texel, 0);
          sum += vec4(textureLod(view, vec2(q.x, 1. - q.y), 0.).rgb, 1) * open(deep, q) / r;
        }
        if (sum.a * r > 3.) return vec4(sum.rgb / sum.a, 1) * part / r;
      }
      if (sum.a > 0.) return vec4(sum.rgb / sum.a, 1) * part / 99.;
      return vec4(textureLod(view, vec2(p.x, 1. - p.y), 0.).rgb, 1) * part * 1e-4;
    }
    void main() {
      vec3 up = normalize(cross(dFdx(place), dFdy(place)));
      vec4 sum = vec4(0);
      if (share.x > 0.) sum += look(view0, deep0, seen[0], share.x, eye[0], up);
      if (share.y > 0.) sum += look(view1, deep1, seen[1], share.y, eye[1], up);
      if (share.z > 0.) sum += look(view2, deep2, seen[2], share.z, eye[2], up);
      if (share.w > 0.) sum += look(view3, deep3, seen[3], share.w, eye[3], up);
      sum /= max(sum.a, 1e-9);
      if (clear < .02) {
        vec4 more = vec4(0);
        if (share.x > 0.) more += fill(view0, deep0, seen[0], share.x);
        if (share.y > 0.) more += fill(view1, deep1, seen[1], share.y);
        if (share.z > 0.) more += fill(view2, deep2, seen[2], share.z);
        if (share.w > 0.) more += fill(view3, deep3, seen[3], share.w);
        sum = mix(more / max(more.a, 1e-9), sum, clear / .02);
      }
      colour = vec4(sum.rgb, 1);
    }`;
  const EMPTY = '#version 300 es\nprecision lowp float; void main() {}';

  // room.mesh: differences between neighbouring numbers, low bytes before high bytes, compressed.
  async function geometry() {
    const { verts, tris } = data.mesh;
    const stream = (await load('room.mesh')).body.pipeThrough(new DecompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const n = tris * 3, faces = new Uint32Array(n), points = new Uint16Array(verts * 3);
    for (let i = 0, v = 0; i < n; i++) faces[i] = v = v + (bytes[i] | bytes[n + i] << 8 | bytes[2 * n + i] << 16 | bytes[3 * n + i] << 24) | 0;
    const m = verts * 3, at = n * 4;
    for (let c = 0; c < 3; c++) {
      for (let i = 0, v = 0; i < verts; i++) {
        const k = at + c * verts + i;
        points[i * 3 + c] = v = v + (bytes[k] | bytes[k + m] << 8) & 65535;
      }
    }
    return { faces, points };
  }

  function projector({ faces, points }, lost, giveUp) {
    const surface = document.createElement('canvas');
    const gl = surface.getContext('webgl2', { antialias: true, alpha: false, failIfMajorPerformanceCaveat: true });
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    if (!gl || /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) return null;
    const size = [data.width, data.height], limit = small ? 9 : 18;
    const cache = new Map();                  // view number → its picture and what it can see, oldest use first
    const queue = new Set(), bitmaps = [];
    let slow = 0, stuck = 0, hopeless = 0, scale = 1;

    const compile = (fragment) => {
      const program = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      const at = {};
      for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
        const { name } = gl.getActiveUniform(program, i);
        at[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
      }
      gl.useProgram(program);
      gl.uniform3fv(at.low, data.mesh.low);
      gl.uniform3fv(at.size, data.mesh.size);
      return { program, at };
    };
    const solid = compile(EMPTY), main = compile(FRAGMENT);
    for (let i = 0; i < 4; i++) { gl.uniform1i(main.at['view' + i], i); gl.uniform1i(main.at['deep' + i], 4 + i); }
    gl.uniform2f(main.at.texel, 1 / size[0], 1 / size[1]);
    gl.uniform1f(main.at.bias, .02 / (2 * data.depth));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 6, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    const target = gl.createFramebuffer();
    const { groups, verts, wires } = data.mesh, WIRES = groups.length - 1;
    const part = (g) => gl.drawElements(gl.TRIANGLES, groups[g][1], gl.UNSIGNED_INT, groups[g][0] * 4);
    const columns = ({ rows }) => [0, 1, 2, 3].flatMap((c) => rows.map((r) => r[c]));
    const texture = (unit) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.LINEAR);
      return t;
    };

    function keep(k, bitmap) {
      const cam = camera(...angles(k));
      const picture = texture(0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, bitmap);
      bitmap.close();
      const deep = texture(4);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, ...size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, deep, 0);
      gl.viewport(0, 0, ...size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(solid.program);
      gl.uniformMatrix4fv(solid.at.cam, false, columns(cam));
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 2);
      part(0);
      part(WIRES);
      cam.walls.forEach((on, w) => { if (on) part(w + 1); });
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.uniform1f(solid.at.back, .03 / data.depth);
      gl.drawArrays(gl.POINTS, verts - wires, wires);     // wires are thinner than a pixel
      gl.uniform1f(solid.at.back, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      cache.set(k, { cam, picture, deep, born: performance.now() });
    }
    function trim(most, used) {
      for (const [k, { picture, deep }] of cache) {
        if (cache.size <= most) break;
        if (used.has(k)) continue;
        gl.deleteTexture(picture);
        gl.deleteTexture(deep);
        cache.delete(k);
      }
    }
    // Decode the views around the reader's angle, the closest first.
    function fetchAround(at) {
      const wanted = nearest(pictures.keys(), at).filter((k) => pictures[k]).slice(0, limit - 4);
      for (const k of wanted) {
        if (queue.size >= (small ? 2 : 4)) break;
        if (cache.has(k) || queue.has(k)) continue;
        queue.add(k);
        createImageBitmap(pictures[k]).then((b) => { bitmaps.push([k, b]); }, () => { queue.delete(k); delete pictures[k]; }).finally(move);
      }
    }
    surface.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost(); });

    return {
      surface,
      rest() { trim(4, new Set()); },
      // Returns true while a better picture is on its way.
      draw(at, lead, dt) {
        const next = bitmaps.shift();         // at most one new view per frame
        if (next) { keep(...next); queue.delete(next[0]); }
        fetchAround(lead);
        if (!cache.size) return queue.size > 0;
        const now = performance.now(), list = [];
        let rest = 1, fading = false;
        for (const [k, w] of around(at)) {
          const seen = cache.get(k);
          if (!seen) continue;
          const grown = cache.size < 2 ? 1 : clamp((now - seen.born) / 180, 0, 1);
          if (grown < 1) fading = true;
          if (grown) list.push([seen, w * grown]);
          rest -= w * grown;
          cache.delete(k); cache.set(k, seen);            // most recently used
        }
        if (rest > 1e-3 && list.length < 4) {             // something is still missing: use what there is
          const other = nearest(cache.keys(), at).map((k) => cache.get(k)).find((seen) => !list.some((x) => x[0] === seen));
          if (other) list.push([other, Math.max(rest, 1e-3)]);
        }
        trim(limit, new Set(around(at).map((x) => x[0])));

        // Twice the layout size on ordinary screens; less if this device cannot keep up.
        const width = Math.round(Math.min(data.width, scene.clientWidth * Math.max(2, devicePixelRatio)) * scale);
        if (width && surface.width !== width) { surface.width = width; surface.height = Math.round(width * data.aspect); }
        const cam = camera(...at), share = [0, 0, 0, 0], keys = [], eyes = [];
        gl.viewport(0, 0, surface.width, surface.height);
        gl.clearColor(...data.ground.map((c) => c / 255), 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(main.program);
        for (let i = 0; i < 4; i++) {
          const [seen, w] = list[i] || [list[0][0], 0];
          keys.push(...columns(seen.cam));
          eyes.push(...seen.cam.eye);
          share[i] = w;
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, seen.picture);
          gl.activeTexture(gl.TEXTURE4 + i);
          gl.bindTexture(gl.TEXTURE_2D, seen.deep);
        }
        gl.uniformMatrix4fv(main.at.cam, false, columns(cam));
        gl.uniformMatrix4fv(main.at.key, false, keys);
        gl.uniform3fv(main.at.eye, eyes);
        gl.uniform4fv(main.at.share, share);
        part(0);
        part(WIRES);
        cam.walls.forEach((on, w) => {        // a wall takes its colour only from views that show it
          const own = share.map((x, i) => list[i]?.[0].cam.walls[w] ? x : 0);
          if (!on || !Math.max(...own)) return;
          gl.uniform4fv(main.at.share, own);
          part(w + 1);
        });
        place(cam, at);

        // Frames far apart can also mean a page in the background, so time the drawing itself before changing anything.
        if (dt) {
          slow = slow * .9 + (dt > 26 ? .1 : 0);
          stuck = Math.max(0, stuck + (dt > 110 ? Math.min(dt, 800) : -20));
        }
        if (slow > .6 && scale > .5 || stuck > 1500) {
          const start = performance.now();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
          const took = performance.now() - start;
          if (took > 250 && ++hopeless > 1) { giveUp(); return false; }        // the first time may be the start-up
          if (took <= 250) hopeless = 0;
          if (took > 18 && scale > .5) scale *= .75;
          slow = 0;
          stuck = hopeless && 1400;
        }
        return fading || queue.size > 0;
      },
    };
  }

  // Without WebGL 2 or a graphics card: the closest picture.
  function album() {
    const surface = document.createElement('canvas');
    const pen = surface.getContext('2d');
    surface.width = data.width;
    surface.height = data.height;
    let shown = -1, busy = false;
    return {
      surface,
      rest() {},
      draw(at) {
        const k = nearest(pictures.keys(), at).find((i) => pictures[i]);
        if (busy || k === shown || k === undefined) return busy;
        busy = true;
        createImageBitmap(pictures[k]).then((b) => {
          pen.drawImage(b, 0, 0);
          b.close();
          shown = k;
          place(camera(...angles(k)), angles(k));
        }).catch(() => {}).finally(() => { busy = false; move(); });
        return true;
      },
    };
  }

  // Markers follow their objects and step back while something else hides them.
  function place(cam, [yaw, pitch]) {
    const { low, rise, shift } = data.path, n = shift[0].length;
    const bit = clamp(Math.round((pitch - low) / rise), 0, shift.length - 1) * n + Math.round(mod(yaw, 360) / 360 * n) % n;
    for (const pin of scene.querySelectorAll('button')) {
      const known = data.pins[pin.dataset.object];
      pin.classList.toggle('is-behind', !known || !(parseInt(known.seen[bit >> 2], 16) >> (3 - bit % 4) & 1));
      if (!known) continue;
      const [x, y] = project(cam, known.at);
      pin.style.setProperty('--x', x.toFixed(3) + '%');
      pin.style.setProperty('--y', y.toFixed(3) + '%');
    }
  }

  function label() {
    sliders.forEach((slider, i) => {
      const at = i ? Math.round(aim[1]) : Math.round(mod(aim[0], 360)) % 360, text = at + '°';
      if (document.activeElement !== slider || drag) slider.value = at;
      slider.style.setProperty('--progress', 100 * (at - slider.min) / (slider.max - slider.min) + '%');
      slider.setAttribute('aria-valuetext', text);
      slider.nextElementSibling.textContent = text;
    });
  }

  /* ---------- motion ---------- */
  function tick(now) {
    const passed = now - last, dt = Math.min(50, passed);
    last = now;
    for (const i of [0, 1]) {
      if (speed[i] && !drag) {
        const to = aim[i] + speed[i] * dt;
        aim[i] = limit(i, to);
        speed[i] = aim[i] === to && Math.abs(speed[i]) > .005 ? speed[i] * Math.exp(-dt / 300) : 0;
      }
      pos[i] += (aim[i] - pos[i]) * (calm.matches ? 1 : 1 - Math.exp(-dt / 60));
      if (!speed[i] && Math.abs(aim[i] - pos[i]) < .02) pos[i] = aim[i];
    }
    label();
    const still = !drag && !speed[0] && !speed[1] && pos[0] === aim[0] && pos[1] === aim[1];
    // Look ahead a little, so the next views are ready when the room gets there.
    const lead = [0, 1].map((i) => limit(i, pos[i] + clamp((aim[i] - pos[i]) * 1.5 + speed[i] * 150, -25, 25)));
    const more = painter?.draw(pos, lead, still ? 0 : passed);
    raf = painter && !map.hidden && (!still || more) ? requestAnimationFrame(tick) : 0;
  }
  function move() {
    if (raf || !painter) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  scene.addEventListener('pointerdown', (e) => {
    moved = false;
    if (e.button !== 0 || !painter || drag) return;
    speed.fill(0);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: [...aim], trail: [] };
  });
  scene.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const by = [e.clientX - drag.x, e.clientY - drag.y];
    if (!moved) {
      if (Math.hypot(...by) < 4) return;
      // A finger moving up or down scrolls the page. Once it has started sideways it moves the room freely.
      if (e.pointerType === 'touch' && Math.abs(by[1]) > Math.abs(by[0])) { drag = null; return; }
      moved = true;
      scene.setPointerCapture(e.pointerId);
      scene.classList.add('is-turning');
    }
    // The room follows the hand: half a turn across the picture, and pulling down shows it from higher up.
    for (const i of [0, 1]) {
      const to = drag.from[i] + by[i] * 180 / scene.clientWidth;
      aim[i] = limit(i, to);
      drag.from[i] += aim[i] - to;            // at the end of the tilt, turning back responds at once
    }
    drag.trail.push([e.timeStamp, ...aim]);
    while (drag.trail[0][0] < e.timeStamp - 90) drag.trail.shift();
    move();
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'lostpointercapture' && e.target !== scene) return;     // a touch leaving the marker for the scene
    const first = drag.trail[0], end = drag.trail.at(-1);
    drag = null;
    scene.classList.remove('is-turning');
    if (!moved) return;
    if (e.type === 'pointerup' && !calm.matches && first && end[0] > first[0] && e.timeStamp - end[0] < 60) {
      for (const i of [0, 1]) speed[i] = clamp((end[i + 1] - first[i + 1]) / (end[0] - first[0]), -.2, .2);
    }
    move();
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) scene.addEventListener(type, drop);
  // Letting go over a marker is not a click on it.
  scene.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  scene.addEventListener('dragstart', (e) => e.preventDefault());
  sliders.forEach((slider, i) => slider.addEventListener('input', () => {
    speed.fill(0);
    aim[i] = i ? Number(slider.value) : Math.floor(aim[0] / 360) * 360 + Number(slider.value);
    move();
  }));

  /* ---------- loading ---------- */
  let first, rest;
  // The opening picture and the marker positions: small, fetched as the section comes near.
  function prepare() {
    first ||= (async () => {
      const [info, picture] = await Promise.all([load('room.json', 'json'), load('room-0.webp', 'blob')]);
      const cover = new Image();
      cover.className = 'room-cover';
      cover.alt = '';
      cover.src = URL.createObjectURL(picture);
      await cover.decode();
      data = info;
      pictures[data.order[0]] = picture;
      aim[1] = pos[1] = data.pitches[data.home];
      sliders[1].min = data.pitches[0];
      sliders[1].max = data.pitches.at(-1);
      scene.classList.add('is-orbit');
      scene.append(cover);
      map.querySelector(':scope > p').replaceWith(row);
      label();
      place(camera(...pos), pos);
    })().catch(() => { first = null; });
    return first;
  }
  async function start() {
    let mesh;
    try { mesh = await geometry(); } catch { /* the album does not need it */ }
    const show = (next) => {
      painter = next;
      scene.append(painter.surface);
      for (const slider of sliders) slider.disabled = false;
      move();
    };
    const replace = (make, wait) => {         // the cover is still there meanwhile
      const old = painter;
      painter = null;
      old?.surface.remove();
      setTimeout(() => show(make()), wait);
    };
    const make = () => {
      // The browser can take the graphics card away (try again), or it can be far too slow for this (stay with the album).
      try { if (mesh) return projector(mesh, () => replace(make, 500), () => replace(album, 0)) || album(); }
      catch (e) { console.warn('Room view:', e.message); }
      return album();
    };
    show(make());
  }
  // All views, usable as they stream in.
  function fill() {
    rest ||= (async () => {
      await prepare();
      if (!data) throw new Error('no room');
      if (!painter) await start();
      const reader = (await load('room.bin')).body.getReader();
      let parts = [], got = 0, n = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        if (n === data.ends.length || got < data.ends[n]) continue;
        const bytes = new Blob(parts);
        parts = [bytes];
        for (; n < data.ends.length && got >= data.ends[n]; n++) {
          pictures[data.order[n]] = bytes.slice(n ? data.ends[n - 1] : 0, data.ends[n], 'image/webp');
        }
        move();
      }
    })().catch(() => {
      rest = null;                            // opening the room view again makes another attempt
      if (!painter || pictures.filter(Boolean).length > 40) return;
      painter.surface.remove();
      painter = null;
      aim[0] = pos[0] = 0;
      aim[1] = pos[1] = data.pitches[data.home];
      for (const slider of sliders) slider.disabled = true;
      label();
      place(camera(...pos), pos);
    });
    return rest;
  }

  new IntersectionObserver((entries, io) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); prepare(); }
  }, { rootMargin: '300px 0px' }).observe(study);
  for (const type of ['pointerenter', 'focus']) view.addEventListener(type, fill, { once: true });
  // studies.js opens and closes the map; follow it here.
  new MutationObserver(() => {
    const open = !map.hidden;
    if (open) {
      fill();
      prepare().then(() => {
        if (!data || map.hidden) return;
        place(camera(...pos), pos);           // the markers exist by now
        move();
        hint.textContent = 'Drag in any direction to look around the room, then select a point to inspect an object.';
      });
    } else painter?.rest();
    if (!calm.matches) (open ? map : study.querySelector('.study__model')).animate({ opacity: [0, 1] }, { duration: 450, easing: 'ease-out' });
  }).observe(map, { attributes: true, attributeFilter: ['hidden'] });
})();
