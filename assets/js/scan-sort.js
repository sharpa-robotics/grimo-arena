// Stream complete rows of RGBA32UI texels to the GPU. Only positions, bounds
// and sort scratch space stay in the worker. Rows are never downloaded twice.
'use strict';
let xyz, blocks, ids, keys, count=0;
const blockSize = 256;
const bins = new Uint32Array(65536);

function append(data, {low,step}, endIndex) {
  const start=count;
  const packed=new Uint16Array(data);
  // All intermediate cuts are multiples of 2048, hence also of blockSize.
  for (let i=start, b=start/blockSize*4; i<endIndex; b+=4) {
    let x0=Infinity, y0=Infinity, z0=Infinity, x1=-Infinity, y1=-Infinity, z1=-Infinity;
    const end=Math.min(endIndex,i+blockSize);
    for (;i<end;++i) {
      const j=(i-start)*8;
      const x=low[0]+packed[j]*step[0];
      const y=low[1]+packed[j+1]*step[1];
      const z=low[2]+packed[j+2]*step[2];
      xyz[i*3]=x; xyz[i*3+1]=y; xyz[i*3+2]=z;
      x0=Math.min(x0,x); x1=Math.max(x1,x);
      y0=Math.min(y0,y); y1=Math.max(y1,y);
      z0=Math.min(z0,z); z1=Math.max(z1,z);
    }
    blocks[b]=(x0+x1)/2; blocks[b+1]=(y0+y1)/2; blocks[b+2]=(z0+z1)/2;
    blocks[b+3]=Math.hypot(x1-x0,y1-y0,z1-z0)/2;
  }
  count=endIndex;
  postMessage({data, row:start/2048, count}, [data]);
}

async function init({meta,url}) {
  const res=await fetch(url);
  if (!res.ok) throw new Error('Scan unavailable');
  const n=meta.count;
  xyz=new Float32Array(n*3);
  ids=new Uint32Array(n);
  keys=new Uint16Array(n);
  blocks=new Float32Array(Math.ceil(n/blockSize)*4);
  const reader=res.body.getReader();
  let rest, progress=0;
  for (const end of [...(meta.cuts || []), n]) {
    const bytes=new Uint8Array((Math.ceil(end/2048)*2048-count)*16);
    let offset=0;
    while (offset<bytes.length) {
      if (!rest?.length) {
        const {done,value}=await reader.read();
        if (done) throw new Error('Incomplete scan');
        rest=value;
      }
      const take=Math.min(bytes.length-offset,rest.length);
      bytes.set(rest.subarray(0,take),offset);
      rest=rest.subarray(take);
      offset+=take;
      if (count===0) {
        const next=Math.floor(offset*100/bytes.length);
        if (next!==progress) postMessage({progress:next});
        progress=next;
      }
    }
    append(bytes.buffer,meta,end);
    if (end<n) await new Promise(resolve=>setTimeout(resolve,0)); // service queued camera input
  }
  reader.releaseLock();
}

function sort({eye, forward, right, up, width, height, focal}) {
  const sx = .69 * width / focal, sy = .69 * height / focal;
  const mx = Math.hypot(1,sx), my = Math.hypot(1,sy);
  let n = 0;
  bins.fill(0);
  for (let b = 0, i = 0; i < count; b += 4, i += blockSize) {
    const x = blocks[b]-eye[0], y = blocks[b+1]-eye[1], z = blocks[b+2]-eye[2], r = blocks[b+3];
    const d = x*forward[0]+y*forward[1]+z*forward[2];
    if (d+r < .06 || Math.abs(x*right[0]+y*right[1]) > d*sx+mx*r ||
        Math.abs(x*up[0]+y*up[1]+z*up[2]) > d*sy+my*r) continue;
    const end = Math.min(count, i + blockSize);
    for (let k = i; k < end; ++k) {
      const px = xyz[k*3]-eye[0], py = xyz[k*3+1]-eye[1], pz = xyz[k*3+2]-eye[2];
      const depth = px*forward[0]+py*forward[1]+pz*forward[2];
      if (depth < .06 || Math.abs(px*right[0]+py*right[1]) > depth*sx ||
          Math.abs(px*up[0]+py*up[1]+pz*up[2]) > depth*sy) continue;
      const key = Math.min(65535, depth*3072 | 0);
      ids[n] = k; keys[n++] = key;
      bins[key]++;
    }
  }
  let offset = 0;
  for (let i = bins.length - 1; i >= 0; --i) {
    const size = bins[i];
    bins[i] = offset;
    offset += size;
  }
  const sorted = new Uint32Array(n);
  for (let i = 0; i < n; i++) sorted[bins[keys[i]]++] = ids[i];
  postMessage({ sorted }, [sorted.buffer]);
}

self.onmessage = ({data}) => {
  if (data.meta) init(data).catch(() => postMessage({error:true}));
  else sort(data);
};
