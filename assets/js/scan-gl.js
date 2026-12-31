// Project each Gaussian's three axes through the camera Jacobian. A Cholesky
// factor maps the square primitive to the projected 2D covariance ellipse.
const vertex = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D tex;
uniform vec3 low, stepSize, eye, forward, right, up;
uniform vec2 viewport;
uniform float focal;
layout(location=0) in uint idx;
out vec2 delta;
flat out vec4 color;
void main() {
  uvec4 t = texelFetch(tex, ivec2(idx & 2047u, idx >> 11u), 0);
  vec3 p = low + stepSize * vec3(t.x & 65535u, t.x >> 16u, t.y & 65535u) - eye;
  float depth = dot(p, forward);
  vec2 center = vec2(dot(p,right), dot(p,up)) / depth;
  vec3 scale = exp(vec3((t.y >> 16u) & 255u, t.y >> 24u, t.z & 255u) / 16.0 - 13.0);
  vec3 r = (vec3((t.z >> 8u)&255u, (t.z >> 16u)&255u, t.z >> 24u)-128.0)/127.0;
  float f = 2.0 / (1.0+dot(r,r));
  float x = r.x*f, y = r.y*f, z = r.z*f, w = f-1.0;
  mat3 axes = mat3(
    1.0-2.0*(y*y+z*z), 2.0*(x*y+w*z), 2.0*(x*z-w*y),
    2.0*(x*y-w*z), 1.0-2.0*(x*x+z*z), 2.0*(y*z+w*x),
    2.0*(x*z+w*y), 2.0*(y*z-w*x), 1.0-2.0*(x*x+y*y));
  vec3 du = ((right - center.x*forward)*axes) * scale * (focal/depth);
  vec3 dv = ((up - center.y*forward)*axes) * scale * (focal/depth);
  float a = dot(du,du)+.30, b = dot(du,dv), c = dot(dv,dv)+.30;
  if (depth < .06 || max(a,c)>viewport.x*viewport.x*.25) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float l = sqrt(a);
  delta = (vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.0-1.0)*3.25;
  vec2 offset = vec2(l*delta.x, (b/l)*delta.x+sqrt(max(.001,c-b*b/a))*delta.y);
  gl_Position = vec4(2.0*(center*focal+offset)/viewport, 0., 1.);
  color = vec4(t.w&255u, (t.w>>8u)&255u, (t.w>>16u)&255u, t.w>>24u)/255.0;
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 delta;
flat in vec4 color;
out vec4 pixel;
void main() {
  float r2 = dot(delta,delta);
  if (r2>10.56) discard;
  float alpha = min(.995,color.a*exp(-.5*r2));
  pixel = vec4(color.rgb*alpha, alpha);
}`;

// Resolve the stationary frame once, after all transparent layers have blended.
// A small, bounded luminance correction restores edge contrast lost to the
// Gaussian footprint and browser downsampling. Leave flat surfaces alone.
const resolveVertex = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2.0*p-1.0, 0.0, 1.0);
}`;
const resolveFragment = `#version 300 es
precision highp float;
uniform highp sampler2D image;
out vec4 pixel;
float luma(vec3 rgb) { return dot(rgb, vec3(.2126,.7152,.0722)); }
void main() {
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(image, 0));
  vec3 c = texture(image,uv).rgb;
  vec3 nearby = (textureOffset(image,uv,ivec2(2,0)).rgb + textureOffset(image,uv,ivec2(-2,0)).rgb
               + textureOffset(image,uv,ivec2(0,2)).rgb + textureOffset(image,uv,ivec2(0,-2)).rgb) * .25;
  float edge = luma(c-nearby);
  float detail = clamp(edge * .55, -.038, .038) * smoothstep(.003, .018, abs(edge));
  pixel = vec4(c + detail, 1.0);
}`;

function link(gl, vs, fs) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vs], [gl.FRAGMENT_SHADER,fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s,source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

// Keep a single reusable render target, and skip this pass entirely in motion.
// Half-float blending avoids rounding every low-opacity contribution to 8 bits.
function createResolve(gl) {
  const program = link(gl, resolveVertex, resolveFragment);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program,'image'),1);
  const floatColor = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const target=gl.createFramebuffer(), image=gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,image);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  let width=0, height=0;
  return {
    begin(w,h) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,target);
      if (width===w && height===h) return true;
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D,0,floatColor ? gl.RGBA16F : gl.RGBA8,w,h,0,
                    gl.RGBA,floatColor ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,null);
      gl.activeTexture(gl.TEXTURE0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,image,0);
      if (gl.getError()!==gl.NO_ERROR || gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        gl.deleteTexture(image);
        gl.deleteFramebuffer(target);
        gl.deleteProgram(program);
        return false;
      }
      width=w; height=h;
      return true;
    },
    finish() {
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.disable(gl.BLEND);
      gl.useProgram(program);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
  };
}

export function createRenderer(canvas, meta, url, {onProgress, onReady, onDraw, onFailure}) {
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, depth:false, preserveDrawingBuffer:true});
  if (!gl) throw new Error('WebGL 2 unavailable');
  const program = link(gl, vertex, fragment);
  let resolve;
  try { resolve=createResolve(gl); }
  catch (error) { console.warn('Scan detail pass unavailable, rendering directly.',error); }
  gl.useProgram(program);
  const locations = new Map();
  function uniform(name) {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program,name));
    return locations.get(name);
  }
  gl.uniform3fv(uniform('low'), meta.low);
  gl.uniform3fv(uniform('stepSize'), meta.step);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32UI,2048,Math.ceil(meta.count/2048));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.enableVertexAttribArray(0);
  gl.vertexAttribIPointer(0,1,gl.UNSIGNED_INT,0,0);
  gl.vertexAttribDivisor(0,1);
  gl.clearColor(.77,.77,.77,1);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);

  const worker = new Worker(new URL('scan-sort.js' + new URL(import.meta.url).search,import.meta.url));
  worker.onerror = onFailure;
  canvas.addEventListener('webglcontextlost', onFailure, {once:true});
  let current, pending;
  function draw(view) {
    if (current) { pending = view; return; }
    current = view;
    worker.postMessage(view);
  }
  worker.onmessage = ({data}) => {
    if (data.error) return onFailure();
    if (data.progress !== undefined) return onProgress(data.progress);
    if (data.data) {
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,data.row,2048,data.data.byteLength/32768,
                    gl.RGBA_INTEGER,gl.UNSIGNED_INT,new Uint32Array(data.data));
      if (gl.getError() !== gl.NO_ERROR) return onFailure();
      onReady(data.count);
      return;
    }
    const {width,height,focal,moving} = current;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width=width; canvas.height=height;
      gl.viewport(0,0,width,height);
    }
    if (!moving && resolve && !resolve.begin(width,height)) resolve=null;
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const name of ['eye','forward','right','up']) gl.uniform3fv(uniform(name),current[name]);
    gl.uniform2f(uniform('viewport'),width,height);
    gl.uniform1f(uniform('focal'),focal);
    gl.bufferData(gl.ARRAY_BUFFER,data.sorted,gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,data.sorted.length);
    if (!moving && resolve) resolve.finish();
    if (gl.getError() !== gl.NO_ERROR) return onFailure();
    onDraw();
    current = null;
    if (pending) { const next = pending; pending = null; draw(next); }
  };
  return {
    draw,
    start() { worker.postMessage({meta,url}); },
    dispose() {
      worker.terminate();
      canvas.removeEventListener('webglcontextlost', onFailure);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  };
}
