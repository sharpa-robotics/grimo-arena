/* The fixed cubemaps cover startup while the free camera streams the scan.
   They also work without WebGL 2. Both views use the same projection. */
(() => {
  'use strict';
  const root = document.querySelector('#room-scan');
  if (!root) return;
  const base = new URL('../scan/', document.currentScript.src);
  const version = new URL(document.currentScript.src).search;
  // Only bump the asset revision when rebuilding the scan, not for JS changes.
  const resource = file => new URL(file + '?v=20261216look',base).href;
  const glModule = new URL('scan-gl.js' + version,document.currentScript.src).href;
  const panoModule = new URL('scan-panorama.js' + version,document.currentScript.src).href;
  const $ = selector => root.querySelector(selector);
  const scan = $('#lab-scan'), stage = $('.scan__stage'), screen = $('.scan__surface');
  let canvas = $('canvas'), ctx, gpuPanorama;
  const previews = new Map();
  const limited = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType);
  const views = $('.scan__views'), help = $('#scan-help'), status = $('.scan__status');
  const mode = $('.scan__move'), tabs = [...root.querySelectorAll('.explorer__tabs button')];
  const touch=matchMedia('(pointer: coarse)'), narrow=matchMedia('(max-width: 680px)');
  const rad = Math.PI/180, clamp = (v,min,max) => Math.max(min,Math.min(v,max));
  let meta, eye, yaw, pitch, fov, selected = 0, atlas, pixels, loading;
  let renderer, glCanvas, free=false, ready=false, complete=false;
  let progressTimer, activation=0;
  let frame, idle, messageTimeout, inMotion;
  const keys = new Set(), pointers = new Map();

  function message(text = '', duration = 0) {
    clearTimeout(messageTimeout);
    status.textContent = text;
    status.hidden = !text;
    if (duration) messageTimeout = setTimeout(() => message(), duration);
  }
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(button => {
      const active = button === tab;
      button.setAttribute('aria-pressed',active);
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      panel.hidden = !active;
      if (!active) panel.querySelector('video')?.pause();
    });
    $('.explorer__type').textContent = scan.hidden ? 'Simulation' : '3D Gaussian splatting';
    if (!scan.hidden) redraw();
    else keys.clear();
  }));

  function camera(moving, live) {
    const w=stage.clientWidth, h=stage.clientHeight;
    const dpr=window.devicePixelRatio || 1;
    // Supersample directly from the splats. Bound both axes and total pixels
    // for portrait/fullscreen views. Avoid supersampling the preview texture.
    let ratio;
    if (live) {
      const mobile=touch.matches;
      const longEdge=moving ? (mobile ? 1440 : 1920) : (mobile ? 2560 : 3840);
      const pixels=mobile ? 3686400 : 8294400;
      ratio=Math.min(longEdge/Math.max(w,h), Math.sqrt(pixels/(w*h)),
                     moving ? Math.max(1.3,dpr) : Math.max(2,dpr*1.25));
    } else {
      const max=moving && !gpuPanorama ? 840 : 2160;
      ratio=Math.min(max/Math.max(w,h), moving ? dpr : Math.max(dpr,1.5));
    }
    const width=Math.round(w*ratio), height=Math.round(h*ratio);
    const a = yaw*rad, b = pitch*rad, c = Math.cos(a), s = Math.sin(a);
    const t = Math.cos(b), u = Math.sin(b);
    return {width,height,eye,moving,forward:[t*c,t*s,u],right:[s,-c,0],up:[-u*c,-u*s,t],
            focal:height/(2*Math.tan(fov*rad/2))};
  }

  function useCPU() {
    if (ctx) return;
    const replacement=canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas=replacement;
    ctx=canvas.getContext('2d',{alpha:false});
    gpuPanorama=null;
    redraw();
  }

  function drawPanorama(view,moving) {
    if (gpuPanorama && !gpuPanorama(atlas.img,view)) useCPU();
    if (ctx) {
      if (!atlas.data) {
        const img=atlas.img;
        const buffer=document.createElement('canvas');
        buffer.width=img.width; buffer.height=img.height;
        const c=buffer.getContext('2d',{alpha:false,willReadFrequently:true});
        c.drawImage(img,0,0);
        atlas.data=new Uint32Array(c.getImageData(0,0,img.width,img.height).data.buffer);
        buffer.width=buffer.height=1;
      }
      panorama(view,moving);
    }
    canvas.hidden=false;
    if (glCanvas) glCanvas.hidden=true;
  }

  // CPU fallback. Cast a ray per pixel onto the closest cube face (+X,+Y,-X,-Y,+Z,-Z).
  // Interpolate within that face at rest. No equirectangular pole distortion.
  function panorama({width:w,height:h,forward:F,right:R,up:U,focal}, moving) {
    const {data,side} = atlas, stride = side*3;
    if (!pixels || canvas.width !== w || canvas.height !== h) {
      canvas.width=w; canvas.height=h;
      pixels = ctx.createImageData(w,h);
      pixels.words = new Uint32Array(pixels.data.buffer);
    }
    const out = pixels.words;
    let offset=0;
    for (let j=0; j<h; j++) {
      const v=(h-1)*.5-j;
      const x0=F[0]*focal+U[0]*v, y0=F[1]*focal+U[1]*v, z=F[2]*focal+U[2]*v;
      const az=Math.abs(z);
      for (let i=0; i<w; i++) {
        const u=i-(w-1)*.5, x=x0+R[0]*u, y=y0+R[1]*u;
        const ax=Math.abs(x), ay=Math.abs(y);
        let face, a, b;
        if (ax>=ay && ax>=az) {
          face=x>0?0:2; a=-y/x; b=-z/ax;
        } else if (ay>=az) {
          face=y>0?1:3; a=x/y; b=-z/ay;
        } else {
          face=z>0?4:5; a=-y/az; b=x/z;
        }
        const px=Math.max(0,Math.min(side-1.001,(a+1)*side*.5-.5));
        const py=Math.max(0,Math.min(side-1.001,(b+1)*side*.5-.5));
        const start=(face%3)*side+(face>=3?stride*side:0);
        if (moving) {
          out[offset++]=data[start+Math.round(px)+Math.round(py)*stride];
          continue;
        }
        const ix=px|0, iy=py|0, k=start+ix+iy*stride;
        const fx=px-ix, fy=py-iy, p=data[k], q=data[k+1], r=data[k+stride], s=data[k+stride+1];
        const w0=(1-fx)*(1-fy), w1=fx*(1-fy), w2=(1-fx)*fy, w3=fx*fy;
        const red=(p&255)*w0+(q&255)*w1+(r&255)*w2+(s&255)*w3;
        const green=((p>>8)&255)*w0+((q>>8)&255)*w1+((r>>8)&255)*w2+((s>>8)&255)*w3;
        const blue=((p>>16)&255)*w0+((q>>16)&255)*w1+((r>>16)&255)*w2+((s>>16)&255)*w3;
        out[offset++]=0xff000000 | (red+.5)|((green+.5)<<8)|((blue+.5)<<16);
      }
    }
    ctx.putImageData(pixels,0,0);
  }

  function redraw(moving = false) {
    inMotion=moving;
    clearTimeout(idle);
    if (moving) idle=setTimeout(() => redraw(),110);
    if (frame) return;
    frame=requestAnimationFrame(() => {
      frame=null;
      if (!meta || !stage.clientWidth || !stage.clientHeight) return;
      // Keep the sharp panorama until a translation needs parallax or the
      // whole texture is resident. No lower-detail flash on entering Free move.
      if (free && ready && (complete || eye!==meta.views[selected][1] || atlas?.index!==selected)) {
        renderer.draw(camera(inMotion,true));
      } else if (atlas?.index===selected) drawPanorama(camera(inMotion,false),inMotion);
    });
  }

  function imageFor(index, small) {
    if (small && previews.has(index)) return previews.get(index);
    const url=resource(index+(small?'-small':'')+'.webp');
    const job=(async ()=>{
      // Upload a decoded bitmap directly. Passing a large HTMLImageElement
      // to texImage2D can decode the WebP a second time on the main thread.
      if (typeof createImageBitmap==='function') {
        const response=await fetch(url);
        if (!response.ok) throw new Error('Room view unavailable');
        return createImageBitmap(await response.blob());
      }
      const img=new Image();
      img.src=url;
      await img.decode();
      return img;
    })();
    if (small) {
      previews.set(index,job);
      job.catch(()=>previews.delete(index));
    }
    return job;
  }

  // Start preview and full resolution together. A late result must never
  // replace a newer view or downgrade a full-resolution frame.
  async function loadAtlas(index) {
    if ((atlas?.index===index && !atlas.small) || loading?.index===index) return;
    const request=loading={index};
    const current=()=>loading===request && selected===index && !(free && complete);
    const show=(img,small)=>{
      if (!current() || (small && atlas?.index===index && !atlas.small)) {
        if (!small) img.close?.();
        return;
      }
      if (atlas && !atlas.small) atlas.img.close?.();
      atlas={index, img, small, side:img.width/3};
      if (!free) message();
      redraw();
    };
    const preview=imageFor(index,true).then(img=>show(img,true)).catch(()=>{});
    try {
      show(await imageFor(index,false),false);
    } catch {
      await preview;
      if (current() && !free && atlas?.index!==index) message('Could not load view. Select it to retry.',3500);
    } finally {
      if (loading===request) loading=null;
    }
  }

  function preset(i) {
    if (!meta) return;
    if (loading?.index!==i) loading=null;
    selected=i;
    [,eye,yaw,pitch,fov]=meta.views[i];
    if (stage.clientWidth / stage.clientHeight < 1.4) {
      if (!i) yaw -= 10;
      fov += 9;
    }
    [...views.children].forEach((b,j) => b.setAttribute('aria-pressed', i===j));
    if (!free) message();
    if (!(free && complete)) loadAtlas(i);
    redraw();
  }

  function movementHint() {
    if (!ready || !free) return;
    if (narrow.matches) help.textContent=touch.matches?'Drag to look\nTwo-finger pan':'Drag to look\nWASD to move';
    else help.textContent=touch.matches?'Drag to look · Two fingers to move':'Drag to look · Double-click to step · WASD to move';
  }
  narrow.addEventListener('change',movementHint);
  touch.addEventListener('change',movementHint);

  function setMode(value, discard = false) {
    free=value;
    if (!free && (discard || !complete)) dispose();
    mode.setAttribute('aria-pressed',value);
    mode.title=value?'Return to the fixed camera':(ready?'Move through the scan':'Load the 3D scan for free movement (43 MiB)');
    mode.lastElementChild.textContent=value?'Exit free move':'Free move';
    if (value && ready) movementHint();
    else help.textContent='Drag to look around';
    if (!value) {
      keys.clear();
      eye=meta.views[selected][1];
      loadAtlas(selected);
      message();
    }
    redraw();
  }

  function dispose() {
    activation++;
    clearTimeout(progressTimer);
    renderer?.dispose();
    renderer=null;
    ready=complete=false;
    glCanvas?.remove();
    glCanvas=null;
  }

  function failed() {
    if (!free) { dispose(); return; }
    setMode(false,true);
    message('3D mode unavailable. You can still explore all six views.',3800);
  }

  let percent=0;
  function progress() {
    if (!free || ready) return;
    mode.lastElementChild.textContent='Cancel · '+percent+'%';
    mode.title='Cancel loading the 3D scan';
    help.textContent='Loading 3D scan…';
  }

  // Automatic entry and subsequent manual toggles use one cancellable load.
  // Only an explicit interaction should focus the viewer or change scroll behaviour.
  async function enterFree() {
    if (free) return;
    setMode(true);
    if (ready) return;
    const id=++activation;
    message();
    percent=0;
    progressTimer=setTimeout(function update() {
      if (free && !ready && activation===id) {
        progress();
        progressTimer=setTimeout(update,120);
      }
    },300);
    try {
      const {createRenderer}=await import(glModule);
      if (!free || id!==activation) return;
      glCanvas=document.createElement('canvas');
      glCanvas.hidden=true;
      glCanvas.setAttribute('aria-hidden','true');
      screen.append(glCanvas);
      renderer=createRenderer(glCanvas,meta,resource('room.bin'), {
        onProgress(value) { if (id===activation) percent=value; },
        onReady(count) {
          if (id!==activation) return;
          complete=count===meta.count;
          if (!ready) {
            ready=true;
            clearTimeout(progressTimer);
            setMode(true);
          } else if (free) redraw();
        },
        onDraw() {
          if (id!==activation || !free || !stage.clientWidth) return;
          glCanvas.hidden=false;
          canvas.hidden=true;
          // Retain the decoded view for immediate switching, but release its
          // GPU texture and backing buffers once the complete scan is visible.
          if (complete && canvas.width>1) {
            gpuPanorama?.release();
            canvas.width=canvas.height=1;
            pixels=null;
            if (atlas) atlas.data=null;
          }
        },
        onFailure() { if (id===activation) failed(); }
      });
      renderer.start();
    } catch {
      if (id===activation) failed();
    }
  }

  mode.addEventListener('click', () => {
    screen.focus({preventScroll:true});
    if (free) setMode(false);
    else enterFree();
  });
  views.addEventListener('pointerover',e=>{
    if (complete && free) return;
    const index=[...views.children].indexOf(e.target);
    if (index>=0 && !limited) imageFor(index,true).catch(()=>{});
  });

  function move(forward, sideways, rise = 0) {
    if (!free || !ready) return;
    const c=Math.cos(yaw*rad), s=Math.sin(yaw*rad);
    eye=[clamp(eye[0]+forward*c+sideways*s,-4.72,3.20),
         clamp(eye[1]+forward*s-sideways*c,-1.82,1.93),
         clamp(eye[2]+rise,-.91,.92)];
  }
  function zoom(factor) {
    if (!meta) return;
    fov=clamp(fov*factor,22,86);
    redraw(true);
  }
  function drag(dx,dy,pan) {
    if (free && ready && pan) move(0,-dx*2/stage.clientHeight,dy*2/stage.clientHeight);
    else {
      // Look in the drag direction, like the arrow keys. Positive yaw faces
      // left, and screen Y increases downwards while positive pitch looks up.
      const degreesPerPixel = fov / stage.clientHeight;
      yaw -= dx * degreesPerPixel;
      pitch = clamp(pitch - dy * degreesPerPixel, -89, 89);
    }
    redraw(true);
  }
  screen.addEventListener('pointerdown', e => {
    if (!meta || (e.button!==0 && !(free && e.button===2))) return;
    screen.focus({preventScroll:true});
    screen.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  });
  screen.addEventListener('pointermove',e => {
    const last=pointers.get(e.pointerId);
    if (!last) return;
    pointers.set(e.pointerId,e);
    const dx=e.clientX-last.clientX, dy=e.clientY-last.clientY;
    if (pointers.size===2) {
      const other=[...pointers.values()].find(p=>p!==e);
      const distance=p=>Math.max(2,Math.hypot(other.clientX-p.clientX,other.clientY-p.clientY));
      zoom(distance(last)/distance(e));
      if (free) move(-dy/stage.clientHeight,-dx/stage.clientHeight);
    } else drag(dx,dy,e.shiftKey || e.buttons===2);
  });
  for (const type of ['lostpointercapture','pointercancel','pointerup']) {
    screen.addEventListener(type,e => { if (pointers.delete(e.pointerId)) redraw(); });
  }
  screen.addEventListener('dblclick',e => {
    if (!free || !ready) return;
    // A step along the clicked ray also works without a keyboard.
    const rect=screen.getBoundingClientRect();
    const f=rect.height/(2*Math.tan(fov*rad/2));
    const x=(e.clientX-rect.left-rect.width/2)/f;
    const y=(rect.height/2-e.clientY+rect.top)/f;
    const d=.42/Math.hypot(1,x,y), c=Math.cos(pitch*rad), s=Math.sin(pitch*rad);
    move(d*(c-y*s),d*x,d*(s+y*c));
    redraw();
  });
  screen.addEventListener('contextmenu',e=>{ if (free) e.preventDefault(); });
  screen.addEventListener('wheel',e => {
    if (document.activeElement!==screen && !expanded() && !e.ctrlKey) return;
    e.preventDefault();
    zoom(Math.exp(clamp(e.deltaY*(e.deltaMode ? .035 : .0015),-.28,.28)));
  },{passive:false});
  let tickTime, ticker;
  function tick(time) {
    ticker=null;
    if (!keys.size) return;
    const dt=Math.min((time-tickTime)/1000,.06);
    tickTime=time;
    const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
    move(axis('w','s')*dt*1.4,axis('d','a')*dt*1.4,axis('e','q')*dt);
    yaw+=axis('arrowleft','arrowright')*dt*65;
    pitch=clamp(pitch+axis('arrowup','arrowdown')*dt*65,-89,89);
    redraw(true);
    ticker=requestAnimationFrame(tick);
  }
  function cameraKey(e) {
    if (!meta || e.altKey || e.ctrlKey || e.metaKey) return;
    const key=e.key.toLowerCase();
    if (key==='home' || key==='r') preset(selected);
    else if (key==='+' || key==='=') zoom(.85);
    else if (key==='-') zoom(1/.85);
    else if (key.startsWith('arrow') || (free && /^[wasdqe]$/.test(key))) {
      keys.add(key);
      if (!ticker) {
        const now=performance.now();
        tickTime=now-28;
        tick(now);
      }
    } else return;
    e.preventDefault();
  }
  screen.addEventListener('keydown',cameraKey);
  // A mouse user can start walking without clicking first. Do not steal focus
  // or capture keystrokes from text inputs, a film dialog or another control.
  document.addEventListener('keydown',e=>{
    if (e.target===screen || !free || !ready || scan.hidden || !screen.matches(':hover')) return;
    if (!/^[wasdqe]$/i.test(e.key) || !e.target.matches?.('body, html, a[href="#environment"], a[href="#room-scan"]')) return;
    cameraKey(e);
  });
  document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  screen.addEventListener('pointerleave',()=>{ if (document.activeElement!==screen) keys.clear(); });
  screen.addEventListener('blur',()=>keys.clear());
  window.addEventListener('blur',()=>keys.clear());

  const full=$('[data-scan=full]');
  function expanded() { return document.fullscreenElement===scan || scan.classList.contains('is-full'); }
  function fullLabel() {
    full.title=expanded()?'Exit full screen':'Full screen';
    full.setAttribute('aria-label',full.title);
    redraw();
  }
  document.addEventListener('fullscreenchange',fullLabel);
  document.addEventListener('keydown',e=>{
    if (e.key==='Escape' && scan.classList.contains('is-full')) {
      scan.classList.remove('is-full');
      fullLabel();
    }
  });
  full.addEventListener('click',async () => {
    if (document.fullscreenElement===scan) await document.exitFullscreen();
    else if (scan.classList.contains('is-full')) scan.classList.remove('is-full');
    else {
      try { await scan.requestFullscreen(); }
      catch { scan.classList.add('is-full'); }
    }
    fullLabel();
    screen.focus({preventScroll:true});
  });
  $('.scan__tools').addEventListener('click', e=>{
    const action=e.target.closest('button')?.dataset.scan;
    if (!action || action==='full') return;
    if (action==='reset') preset(selected);
    else zoom(action==='in' ? .80 : 1.25);
    screen.focus({preventScroll:true});
  });
  new ResizeObserver(()=>redraw()).observe(stage);
  const lazy=new IntersectionObserver(async entries=>{
    if (!entries.some(e=>e.isIntersecting)) return;
    lazy.disconnect();
    try {
      imageFor(0,true).catch(()=>{});
      const [res,pano]=await Promise.all([
        fetch(resource('room.json')), import(panoModule).catch(()=>null)
      ]);
      gpuPanorama=pano?.createPanorama(canvas,useCPU);
      if (!gpuPanorama) useCPU();
      if (!res.ok) throw new Error();
      meta=await res.json();
      meta.views.forEach(([name],i)=>{
        const b=document.createElement('button');
        b.type='button';
        b.textContent=name;
        b.onclick=()=>{ preset(i); screen.focus({preventScroll:true}); };
        views.append(b);
      });
      mode.hidden=false;
      preset(0);
      enterFree();
    } catch {
      message(location.protocol === 'file:'
        ? 'Open the site via HTTP to load the room scan.'
        : 'Scan unavailable. Select Sim scene to view the simulation.');
    }
  },{rootMargin:limited ? '0px' : '800px 0px'});
  lazy.observe(stage);
})();
