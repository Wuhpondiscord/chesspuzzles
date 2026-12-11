const $=id=>document.getElementById(id);
const msg=s=>$('message').textContent=s;
const cdn='https://cdn.jsdelivr.net/npm/';
const sfSources=[
 './engine/stockfish-19-lite-single',
 'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/stockfish-19-lite-single',
 'https://unpkg.com/stockfish@19.0.1/bin/stockfish-19-lite-single'
];
const pieceSources=['https://assets-themes.chess.com/image/ejgfv/150/','https://images.chesscomfiles.com/chess-themes/pieces/neo/150/'];
const lib=cdn+'chess.js@1.4.0/dist/esm/chess.js';
let engineReject;
let Chess,worker,listener,game,puzzle,selected,hintedTarget,flipped=false,busy=false,finished=false;
let stats={solved:0,attempts:0,streak:0};
try{Object.assign(stats,JSON.parse(localStorage.getItem('chesslab-stats')||'{}'))}catch{}
function save(){for(const k of Object.keys(stats))$(k).textContent=stats[k];try{localStorage.setItem('chesslab-stats',JSON.stringify(stats))}catch{}}
save();
const pick=a=>a[Math.floor(Math.random()*a.length)];
const uci=m=>m.from+m.to+(m.promotion||'');
const play=(g,s)=>g.move({from:s.slice(0,2),to:s.slice(2,4),promotion:s[4]||'q'});
const clone=g=>new Chess(g.fen());
const pieces={p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'};
function render(){
 $('board').replaceChildren();
 if(!game)return;
 let files=flipped?'hgfedcba':'abcdefgh',ranks=flipped?'12345678':'87654321';
 let targets=selected?game.moves({square:selected,verbose:true}).map(m=>m.to):[];
 for(const rank of ranks)for(const file of files){
  const sq=file+rank,p=game.get(sq),b=document.createElement('button');
  b.className='sq '+((file.charCodeAt(0)+Number(rank))%2?'light':'dark')+(p?(p.color==='w'?' white':' black'):'')+(selected===sq?' selected':'')+(hintedTarget===sq?' hint-target':'')+(targets.includes(sq)?' legal':'');
  if(p){
   b.classList.add('occupied');
   const img=document.createElement('img');img.className='piece-image';img.alt='';img.draggable=false;
   let source=0;const load=()=>{img.src=pieceSources[source]+p.color+p.type+'.png'};
   img.onerror=()=>{if(++source<pieceSources.length)load();else{img.remove();b.append(document.createTextNode(pieces[p.type]))}};
   b.append(img);load();
  }
  b.setAttribute('aria-label',sq+(p?' '+p.color+' '+p.type:''));
  if(file===files[0]){const c=document.createElement('span');c.className='coord rank';c.textContent=rank;b.append(c)}
  if(rank===ranks[7]){const c=document.createElement('span');c.className='coord file';c.textContent=file;b.append(c)}
  b.draggable=Boolean(p&&p.color===game.turn());
  b.onclick=()=>clickSquare(sq);
  b.ondragstart=e=>{if(busy||finished||!puzzle){e.preventDefault();return}selected=sq;e.dataTransfer?.setData('text/plain',sq);if(e.dataTransfer)e.dataTransfer.effectAllowed='move'};
  b.ondragover=e=>{if(selected)e.preventDefault()};
  b.ondrop=e=>{e.preventDefault();const from=e.dataTransfer?.getData('text/plain')||selected;if(from){selected=from;clickSquare(sq)}};
  b.ondragend=()=>{if(!busy&&selected===sq){selected=null;render()}};
  $('board').append(b);
 }
 $('turn').textContent=(game.turn()==='w'?'White':'Black')+' to move';
 $('history').textContent=game.history().join(' ')||'No moves yet';
}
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
async function init(){
 $('retry-engine').hidden=true;$('new').disabled=true;cleanEngine();
 try{
  if(!Chess){const js=await cached(lib);const mod=URL.createObjectURL(await js.blob());Chess=(await import(mod)).Chess;URL.revokeObjectURL(mod);}
  game=new Chess();render();
 }catch(e){$('engine').textContent='Unavailable';msg('Chess.js could not load: '+e.message);return}
 $('new').disabled=false;
 $('engine').textContent='Checking Stockfish cache…';
 try{
  await startEngine();$('engine').textContent='Stockfish 19 Lite · ready';
  msg('Rated Practice is ready. Generated analysis is available with Stockfish.');
 }catch(e){
  $('engine').textContent='Stockfish unavailable';$('retry-engine').hidden=false;
  msg('Rated Practice and Opening Practice work without Stockfish. '+e.message);
 }
 $('new').disabled=false;
}
async function analyze(g,depth=10,n=3){
 const lines=await command(['setoption name MultiPV value '+Math.min(n,g.moves().length),'position fen '+g.fen(),'go depth '+depth],s=>s.startsWith('bestmove '));
 const rows=new Map();
 for(const l of lines){const m=l.match(/depth (\d+).*?multipv (\d+).*?score (cp|mate) (-?\d+).*? pv (.+)/);if(m)rows.set(+m[2],{depth:+m[1],kind:m[3],score:+m[4],pv:m[5].trim().split(' ')})}
 return [...rows.entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
}
const value=x=>x.kind==='cp'?x.score:Math.sign(x.score)*(100000-Math.abs(x.score)*100);
const openings={'Jobava London':['d4 d5 Nc3 Nf6 Bf4','d4 Nf6 Nc3 d5 Bf4'],'Italian Game':['e4 e5 Nf3 Nc6 Bc4','e4 e5 Nf3 Nc6 Bc4 Nf6'],'Scotch Game':['e4 e5 Nf3 Nc6 d4','e4 e5 Nf3 Nc6 d4 exd4'],'Queen’s Gambit':['d4 d5 c4','d4 d5 c4 e6'],'Caro-Kann':['e4 c6 d4 d5','e4 c6 d4 d5 Nc3'],'Sicilian Defense':['e4 c5 Nf3 d6','e4 c5 Nf3 Nc6']};
openings["Queen's Gambit"]=openings['Queen’s Gambit'];
function seed(){
 const g=new Chess();const name=pick(Object.keys(openings));for(const m of pick(openings[name]).split(' '))g.move(m);
 return g;
}
function randomEndgame(mode,d){
 // Generate legal KQK/KRK positions; reject impossible previous-turn checks.
 for(let i=0;i<1000;i++){
 const g=new Chess();g.clear();let squares=[...Array(64)].map((_,j)=>'abcdefgh'[j%8]+(1+Math.floor(j/8)));
 const take=()=>squares.splice(Math.floor(Math.random()*squares.length),1)[0];
 const wk=take(),bk=take(),q=take();
 if(Math.max(Math.abs(wk.charCodeAt(0)-bk.charCodeAt(0)),Math.abs(+wk[1]-+bk[1]))<=1)continue;
 g.put({type:'k',color:'w'},wk);g.put({type:'k',color:'b'},bk);g.put({type:d===2?'r':'q',color:'w'},q);
 const fen=g.fen().split(' ');fen[1]=mode==='defend'?'b':'w';fen[2]='-';
 try{const pos=new Chess(fen.join(' '));const other=fen.slice();other[1]=fen[1]==='w'?'b':'w';if(new Chess(other.join(' ')).isCheck())continue;if(pos.isGameOver())continue;return pos}catch{}
 }throw Error('Could not generate endgame');
}
let seen=new Set();try{seen=new Set(JSON.parse(localStorage.getItem('chesslab-seen')||'[]'))}catch{}
function remember(fen){seen.add(fen.split(' ').slice(0,4).join(' '));try{localStorage.setItem('chesslab-seen',JSON.stringify([...seen].slice(-500)))}catch{}}
const fresh=g=>!seen.has(g.fen().split(' ').slice(0,4).join(' '));
function setBusy(v){busy=v;$('new').disabled=v;for(const id of ['reset','hint','solution'])$(id).disabled=v||!puzzle}
const packNames={mates:'Mates',mixed:'Mixed Tactics',defense:'Defense'};
function ratedSeenKey(pack,band){return 'chesslab-rated-seen:'+pack+':'+band}
async function generateRated(){
 if(busy)return;setBusy(true);finished=true;selected=null;puzzle=null;
 try{
  const pack=$('rated-pack').value,band=$('rating-band').value;
  const url='./puzzles/packs/'+pack+'/'+band+'.json';
  const response=await fetch(url,{cache:'no-cache',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('Rated pack unavailable. Build the static packs from the Lichess export.');
  const data=await response.json();
  const items=(data.puzzles||[]).filter(p=>{
   if(pack!=='mates')return true;
   const pieceCount=(p.fen.split(' ')[0].match(/[pnbrqk]/gi)||[]).length;
   return pieceCount>=8&&p.moves.length>=4;
  });
  if(!items.length)throw Error('This pack has no puzzles in this rating band yet. Try another band or pack.');
  const key=ratedSeenKey(pack,band);let seen=[];
  try{seen=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  const unseen=items.filter(p=>!seen.includes(p.id));
  const restarted=unseen.length===0,choice=pick(restarted?items:unseen);
  const moves=choice.moves;
  if(!Array.isArray(moves)||moves.length<2)throw Error('This rated puzzle has an invalid solution line.');
  const position=new Chess(choice.fen);play(position,moves[0]);
  const line=moves.slice(1);
  puzzle={mode:'rated',isRated:true,id:choice.id,title:'Puzzle rating '+Number(choice.rating).toLocaleString()+' · '+packNames[pack],fen:position.fen(),solution:line,solutionIndex:0,accepted:[line[0]],initialAccepted:[line[0]],rows:[{pv:line}],initialRows:[{pv:line}],player:position.turn(),depth:0,rating:choice.rating,ratingDeviation:choice.ratingDeviation,themes:choice.themes,gameUrl:choice.gameUrl};
  seen=restarted?[]:seen;seen.push(choice.id);try{localStorage.setItem(key,JSON.stringify(seen))}catch{}
  restart();
  msg((restarted?'Pack completed; beginning a fresh round. ':'')+'Find the best move. Puzzle rating '+Number(choice.rating).toLocaleString()+'.');
 }catch(e){msg(e.message)}finally{setBusy(false)}
}
async function generate(){return $('experience').value==='rated'?generateRated():generateGenerated()}
async function generateGenerated(){
 if(busy)return;setBusy(true);finished=true;selected=null;puzzle=null;
 const mode=$('mode').value,d=+$('difficulty').value,depth=[9,12,15][d];
 try{
 if(mode!=='opening'&&!worker)throw Error('Generated Lab analysis needs Stockfish. Rated Practice and Opening Practice work without it.');
 let candidate=null;
 if(mode==='opening'){
 const name=$('opening').value==='random'?pick(Object.keys(openings)):$('opening').value;
 const line=pick(openings[name]).split(' ');let g=new Chess();
 const cutoff=Math.max(1,line.length-1);for(const m of line.slice(0,cutoff))g.move(m);
 const expected=clone(g).move(line[cutoff]);const rows=[{depth:0,kind:'cp',score:0,pv:[uci(expected)]}];
 candidate={g,rows,accepted:[uci(expected)],title:name+' · play the book move',mode};
 }else{
 let g=seed();
 for(let i=0;i<150;i++){
 msg('Generating '+mode+' puzzle… candidate '+(i+1)+'/150');
 if(mode==='mate'||mode==='endgame')g=randomEndgame(mode,d);
 else{
 if(g.isGameOver()||g.history().length>85)g=seed();
 const moves=g.moves({verbose:true});if(!moves.length){g=seed();continue}g.move(pick(moves));
 if(g.isGameOver()||g.history().length<10)continue;
 }
 if(!fresh(g))continue;
 if(mode==='defend'&&!g.isCheck())continue;
 if(mode==='mate'&&d===0&&!g.moves({verbose:true}).some(m=>m.san.endsWith('#')))continue;
 const rows=await analyze(g,mode==='mate'?Math.max(depth,13):depth);
 if(!rows.length)continue;
 const best=rows[0],gap=rows[1]?value(best)-value(rows[1]):99999;
 let ok=false,title='';
 if(mode==='mate'){ok=best.kind==='mate'&&best.score===[1,2,3][d];title='Find mate in '+[1,2,3][d]}
 if(mode==='defend'){ok=(best.kind==='cp'&&best.score>-600)&&(d===0||gap>=[0,50,100][d]);title='Escape check with the best defense'}
 if(mode==='tactic'){ok=gap>=[80,120,180][d]&&value(best)>-200;title='Find the strongest move'}
 if(mode==='endgame'){ok=best.kind==='mate'&&best.score>0;title='Convert a winning endgame'}
 if(!ok)continue;
 const accepted=rows.filter(x=>mode==='mate'?x.kind==='mate'&&x.score===best.score:value(best)-value(x)<=[35,22,12][d]).map(x=>x.pv[0]);
 if(mode==='mate'&&d===0)for(const m of g.moves({verbose:true}))if(m.san.endsWith('#'))accepted.push(uci(m));
 candidate={g:clone(g),rows,accepted,title,mode};break;
 }
 }
 if(!candidate)throw Error('No matching position found. Try again or select another difficulty.');
 puzzle={...candidate,fen:candidate.g.fen(),initialAccepted:candidate.accepted.slice(),initialRows:candidate.rows,depth,player:candidate.g.turn()};
 remember(puzzle.fen);restart();msg('Your move. Click a piece and its destination, or drag the piece to a square.');
 }catch(e){msg(e.message)}finally{setBusy(false)}
}
function restart(){if(!puzzle)return;game=new Chess(puzzle.fen);puzzle.accepted=puzzle.initialAccepted.slice();puzzle.rows=puzzle.initialRows;if(puzzle.isRated)puzzle.solutionIndex=0;selected=null;hintedTarget=null;finished=false;flipped=puzzle.player==='b';$('task').textContent=puzzle.title;render()}
async function clickSquare(sq){
 if(busy||finished||!puzzle)return;
 hintedTarget=null;
 const p=game.get(sq);
 if(p?.color===game.turn()){selected=selected===sq?null:sq;render();return}
 if(!selected)return;
 let options=game.moves({square:selected,verbose:true}).filter(m=>m.to===sq);
 if(!options.length){selected=null;render();return}
 let m=options[0];if(options.length>1){const choice=prompt('Promote to q, r, b or n','q');m=options.find(x=>x.promotion===choice)||options.find(x=>x.promotion==='q')}
 selected=null;render();stats.attempts++;
 if(!puzzle.accepted.includes(uci(m))){stats.streak=0;save();msg('Legal move, but not the target solution. Try again.');return}
 game.move(m);render();
 if(puzzle.isRated){advanceRated();return}
 if(puzzle.mode!=='mate'||game.isCheckmate()){win();return}
 setBusy(true);
 try{
 const reply=await analyze(game,puzzle.depth+2,1);if(!reply.length)throw Error('No engine response');
 play(game,reply[0].pv[0]);render();
 if(game.isGameOver())throw Error('Unexpected terminal position. Retry.');
 const rows=await analyze(game,puzzle.depth+2,Math.min(5,game.moves().length));
 if(!rows.length||rows[0].kind!=='mate'||rows[0].score<=0)throw Error('Mate not confirmed at this search depth. Retry.');
 puzzle.rows=rows;puzzle.accepted=rows.filter(x=>x.kind==='mate'&&x.score===rows[0].score).map(x=>x.pv[0]);
 for(const m of game.moves({verbose:true}))if(m.san.endsWith('#'))puzzle.accepted.push(uci(m));
 msg('Correct. Opponent replied; find the next mating move.');
 }catch(e){finished=true;msg(e.message)}finally{save();setBusy(false)}
}
function advanceRated(){
 puzzle.solutionIndex++;
 if(puzzle.solutionIndex>=puzzle.solution.length){win();return}
 try{
  play(game,puzzle.solution[puzzle.solutionIndex++]);render();
  if(puzzle.solutionIndex>=puzzle.solution.length){win();return}
  puzzle.accepted=[puzzle.solution[puzzle.solutionIndex]];
  msg('Correct. Opponent replied; continue the line.');
 }catch(e){finished=true;msg('Solution line error: '+e.message)}
}
function win(){finished=true;stats.solved++;stats.streak++;save();msg('Correct! Puzzle solved. Generate another or retry.')}
$('new').onclick=generate;$('flip').onclick=()=>{flipped=!flipped;render()};
$('experience').onchange=()=>{$('rated-controls').hidden=$('experience').value!=='rated';$('generated-controls').hidden=$('experience').value!=='generated';$('task').textContent=$('experience').value==='rated'?'Rated Practice':'Generated Lab';msg($('experience').value==='rated'?'Choose a puzzle pack and rating band.':'Choose a Generated Lab activity.')};
const refreshRated=()=>{if($('experience').value==='rated'&&Chess)generateRated()};
$('rated-pack').onchange=refreshRated;$('rating-band').onchange=refreshRated;
$('reset').onclick=()=>{if(!busy&&puzzle){restart();msg('Try again.')}};
$('hint').onclick=()=>{if(busy||!puzzle)return;if(finished)restart();selected=puzzle.accepted[0].slice(0,2);hintedTarget=puzzle.accepted[0].slice(2,4);render();msg('Move the highlighted piece to the green square.')};
$('solution').onclick=async()=>{
 if(busy||!puzzle)return;
 const g=new Chess(finished||puzzle.isRated?puzzle.fen:game.fen()),line=[];
 const pv=puzzle.mode==='opening'||!puzzle.rows?.length?[puzzle.accepted[0]]:puzzle.rows[0].pv;
 finished=true;setBusy(true);
 try{
  for(const s of pv.slice(0,12)){try{line.push(play(g,s).san);game=new Chess(g.fen());render();await new Promise(resolve=>setTimeout(resolve,450))}catch{break}}
  stats.streak=0;save();msg('Solution: '+line.join(' ')+'. Retry to play it again.');
 }finally{setBusy(false)}
};
$('retry-engine').onclick=init;
$('experience').onchange();
init();