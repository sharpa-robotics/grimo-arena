// Render the 3 x 2 cubemap directly from the browser-decoded WebP. Only one
// triangle is needed. Clamp inside each face to avoid sampling a neighboring one.
const vertex = `#version 300 es
void main(){
  vec2 uv=vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform vec3 forward, right, up;
uniform vec2 center;
uniform float focal;
uniform sampler2D atlas;
out vec4 color;
void main(){
  vec2 pixel=gl_FragCoord.xy-center;
  vec3 p=forward*focal+right*pixel.x+up*pixel.y;
  vec3 a=abs(p);
  vec2 uv, tile;
  if(a.x>=a.y && a.x>=a.z){
    tile=p.x>0.?vec2(0.,0.):vec2(2.,0.);
    uv=vec2(-p.y/p.x,-p.z/a.x);
  } else if(a.y>=a.z){
    tile=p.y>0.?vec2(1.,0.):vec2(0.,1.);
    uv=vec2(p.x/p.y,-p.z/a.y);
  } else {
    tile=p.z>0.?vec2(1.,1.):vec2(2.,1.);
    uv=vec2(-p.y/a.z,p.x/p.z);
  }
  float pad=1.5/float(textureSize(atlas,0).x);
  vec2 coord=clamp(uv*.5+.5,pad,1.-pad);
  color=texture(atlas,(tile+coord)/vec2(3.,2.));
}`;

export function createPanorama(canvas, lost) {
  const gl=canvas.getContext('webgl2',{alpha:false,depth:false,antialias:false,preserveDrawingBuffer:true});
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE)<4224) return;
  const program=gl.createProgram();
  for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return;
  canvas.addEventListener('webglcontextlost',lost,{once:true});
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  const loc={};
  for (const key of ['center','focal','forward','right','up']) loc[key]=gl.getUniformLocation(program,key);
  let last;
  function draw(image,view) {
    const {width,height,focal}=view;
    if (canvas.width!==width || canvas.height!==height) {
      canvas.width=width;
      canvas.height=height;
    }
    gl.viewport(0,0,width,height);
    gl.uniform2f(loc.center,width/2,height/2);
    if (last!==image) {
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      if (gl.getError()!==gl.NO_ERROR) return false;
      last=image;
    }
    gl.uniform1f(loc.focal,focal);
    for (const key of ['forward','right','up']) gl.uniform3fv(loc[key],view[key]);
    gl.drawArrays(gl.TRIANGLES,0,3);
    return true;
  }
  draw.release=()=>{
    if (!last) return;
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    last=null;
  };
  return draw;
}
