const $=id=>document.getElementById(id);
let worker,listener,engineReject;
export {worker,cleanEngine,startEngine,analyze,value,cached};
const sfSources=[
 './engine/stockfish-19-lite-single',
 'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/stockfish-19-lite-single',
 'https://unpkg.com/stockfish@19.0.1/bin/stockfish-19-lite-single'
];
async function cached(url,check){
 let cache;try{cache=await caches.open('chesslab-deps-v1');const hit=await cache.match(url);if(hit&&(!check||await check(hit.clone())))return hit}catch{}
 const res=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!res.ok||check&&!(await check(res.clone())))throw Error('Invalid or unavailable download: '+url);
 if(cache)try{await cache.put(url,res.clone())}catch{}return res;
}
function command(lines,end,timeout=30000){
 return new Promise((resolve,reject)=>{
  let output=[];const fail=e=>{clearTimeout(timer);listener=null;engineReject=null;reject(e)};let timer=setTimeout(()=>fail(Error('Engine timeout')),timeout);engineReject=fail;
  listener=line=>{output.push(line);if(end(line)){clearTimeout(timer);listener=null;engineReject=null;resolve(output)}};
  for(const line of lines)worker.postMessage(line);
 });
}
let engineURLs=[];
async function validWasm(res){const a=new Uint8Array(await res.arrayBuffer());return a.length>8&&a[0]===0&&a[1]===97&&a[2]===115&&a[3]===109}
async function validScript(res){const t=await res.text();return t.length>1000&&!/^\s*</.test(t)}
function cleanEngine(){worker?.terminate();worker=null;for(const u of engineURLs)URL.revokeObjectURL(u);engineURLs=[]}
async function startEngine(){
 const errors=[];
 for(const base of sfSources){
  try{
   $('engine').textContent='Loading Stockfish…';
   const [script,wasm]=await Promise.all([cached(base+'.js',validScript),cached(base+'.wasm',validWasm)]);
   const wasmURL=URL.createObjectURL(new Blob([await wasm.arrayBuffer()],{type:'application/wasm'}));
   const engineURL=URL.createObjectURL(new Blob([await script.text()],{type:'text/javascript'}));
   engineURLs=[engineURL,wasmURL];
   worker=new Worker(engineURL+'#'+encodeURIComponent(wasmURL));
   worker.onmessage=e=>{for(const line of String(e.data).split(/\r?\n/))listener?.(line.trim())};
   worker.onerror=e=>{engineReject?.(Error(e.message||'Worker failed'))};
   await command(['uci'],s=>s==='uciok',20000);
   await command(['setoption name Hash value 16','isready'],s=>s==='readyok',20000);
   return;
  }catch(e){errors.push(base+': '+e.message);cleanEngine()}
 }
 throw Error('Stockfish could not initialize from any source. '+errors.join(' | '));
}
async function analyze(g,depth=10,n=3){
 const lines=await command(['setoption name MultiPV value '+Math.min(n,g.moves().length),'position fen '+g.fen(),'go depth '+depth],s=>s.startsWith('bestmove '));
 const rows=new Map();
 for(const l of lines){const m=l.match(/depth (\d+).*?multipv (\d+).*?score (cp|mate) (-?\d+).*? pv (.+)/);if(m)rows.set(+m[2],{depth:+m[1],kind:m[3],score:+m[4],pv:m[5].trim().split(' ')})}
 return [...rows.entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
}
const value=x=>x.kind==='cp'?x.score:Math.sign(x.score)*(100000-Math.abs(x.score)*100);
