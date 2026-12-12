import {startEngine,cleanEngine,analyze,value,cached} from './engine.js'
const $=id=>document.getElementById(id)
const say=text=>$('notice').textContent=text
function add(parent,tag,text){
 const el=document.createElement(tag)
 el.textContent=text
 parent.append(el)
 return el
}
function button(parent,label,fn){
 const b=add(parent,'button',label)
 b.onclick=fn
 return b
}
const read=(key,fallback)=>JSON.parse(localStorage.getItem(key)||'null')??fallback
let user=localStorage.getItem('lab-user')||'', token=sessionStorage.getItem('lab-access')||''
const key=()=> 'lab-training-v1:'+user
const load=()=>read(key(),{lists:[],plans:[],history:[],themes:{}})
let data=load(), games=read('lab-games-v1',[])
function save(){
 try{localStorage.setItem(key(),JSON.stringify(data))}
 catch{say('Browser storage full. Latest changes are temporary.')}
 draw()
}
const base='https://lichess.org'
const redirect=location.origin+location.pathname
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)))
const client_id='wuhpondiscord-chesslab-training'
async function login(){
 const verifier=random(),state=random()
 const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))
 sessionStorage.setItem('lab-auth',JSON.stringify({verifier,state}))
 location.assign(base+'/oauth?'+new URLSearchParams({client_id,redirect_uri:redirect,response_type:'code',scope:'puzzle:read',state,code_challenge:challenge,code_challenge_method:'S256'}))
}
function disconnect(){
 sessionStorage.removeItem('lab-access')
 token=''
 draw()
}
async function authorize(){
 const q=new URLSearchParams(location.search)
 if(!q.has('code')&&!q.has('error'))return
 history.replaceState(null,'',redirect)
 const auth=JSON.parse(sessionStorage.getItem('lab-auth')||'null')
 sessionStorage.removeItem('lab-auth')
 if(!auth||auth.state!==q.get('state')||!q.get('code'))throw Error('Login cancelled or expired. Connect again.')
 const res=await fetch(base+'/api/token',{method:'POST',body:new URLSearchParams({client_id,code:q.get('code'),code_verifier:auth.verifier,grant_type:'authorization_code',redirect_uri:redirect})})
 if(!res.ok)throw Error('Login failed. Connect again.')
 const access=(await res.json()).access_token
 const account=await request('account',access)
 user=account.id
 localStorage.setItem('lab-user',user)
 data=load()
 token=access
 sessionStorage.setItem('lab-access',token)
}
async function request(path,access=token){
 if(!access)throw Error('Connect Lichess first.')
 if(Date.now()<Number(localStorage.getItem('lab-pause')))throw Error('Lichess is rate limiting requests. Try again in a minute.')
 const r=await fetch(base+'/api/'+path,{headers:{Authorization:'Bearer '+access},cache:'no-store',signal:AbortSignal.timeout(30000)})
 if(r.status===429){
  localStorage.setItem('lab-pause',Date.now()+60000)
  throw Error('Lichess requested a pause. Try again in one minute.')
 }
 if(r.status===401||r.status===403){disconnect();throw Error('Please reconnect Lichess.')}
 if(!r.ok)throw Error('Lichess request failed ('+r.status+'). Check the selected opening or try again.')
 if(path.startsWith('puzzle/activity'))return (await r.text()).trim().split('\n').filter(Boolean).map(s=>JSON.parse(s))
 return r.json()
}
let working=false
async function run(fn){
 if(working)return
 working=true
 for(const id of ['builder','login','sync','plan'])$(id).disabled=true
 say('Working…')
 try{await fn()}catch(e){say(e.message)}
 finally{working=false;$('builder').disabled=$('login').disabled=$('plan').disabled=false;draw()}
}
async function sync(){
 // Keep a rolling history and overlap the last successful sync.
 const start=Date.now(),month=start-30*86400000
 const since=Math.max(0,(data.last||month)-60000)
 const rows=await request('puzzle/activity?since='+since)
 const history=new Map(data.history.map(h=>[h.id,h]))
 for(const {date,puzzle,win} of rows){
  if(typeof win!=='boolean'||!Number.isFinite(date))continue
  const {id,rating,themes}=puzzle
  if(!(history.get(id)?.date>=date))history.set(id,{id,date,win,rating,themes})
  for(const list of data.lists){
   const item=list.items.find(i=>i.id===id)
   if(item&&date>=item.added&&date>(item.date||0))Object.assign(item,{date,win})
  }
 }
 data.history=[...history.values()].filter(h=>h.date>=month)
 data.last=start
 save()
 data.themes=(await request('puzzle/dashboard/30')).themes
 say('Results synced. Playlist contents unchanged.')
 save()
}
$('login').onclick=()=>token?disconnect():run(login)
$('sync').onclick=()=>run(sync)
let returned=false
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&token&&!working&&(returned||Date.now()-(data.last||0)>300000)){returned=false;run(sync)}
})
const labels={auto:'Suggested focus',mix:'Mixed',review:'Recent misses',fork:'Forks',pin:'Pins',skewer:'Skewers',mate:'Mating attacks',defensiveMove:'Defense',hangingPiece:'Hanging pieces',discoveredAttack:'Discovered attacks',sacrifice:'Sacrifices',endgame:'Endgames',promotion:'Promotion',quietMove:'Quiet moves'}
for(const [id,label] of Object.entries(labels))$('theme').add(new Option(label,id))
function groups(values,field){
 const m=new Map()
 for(const v of values){const k=field(v);if(!m.has(k))m.set(k,[]);m.get(k).push(v)}
 return [...m].sort((a,b)=>b[1].length-a[1].length)
}
function suggest(){
 const recent=games.slice(0,40)
 const recurring=groups(recent.filter(g=>g.family&&g.errors?.some(e=>e.ply<=30)),g=>g.family)[0]
 const family=recurring?.[1].length>=2?recurring[0]:''
 const misses=(family?recurring[1]:recent).flatMap(g=>g.errors||[]).filter(e=>!family||e.ply<=30)
 const scores=[]
 for(const theme of Object.keys(labels).slice(3)){
  const count=misses.filter(m=>m.theme===theme).length
  const r=data.themes[theme]?.results
  const weakness=!family&&r?.nb>=5?(r.nb-r.firstWins)/(r.nb+5):0
  if(count||weakness)scores.push({theme,count,r,score:count+3*weakness})
 }
 const best=scores.sort((a,b)=>b.score-a.score)[0]
 const theme=best?.theme||'mix'
 return {theme,family,reason:(best?best.count+' likely misses in recent games. '+(best.r?best.r.firstWins+'/'+best.r.nb+' first wins on Lichess over 30 days. ':''):'Start with mixed practice. ')+(family?'Early mistakes in '+recurring[1].length+' games in the '+family+'.':'')}
}
function openingKey(name){
 return name.normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').replace(/[^a-zA-Z0-9-]+/g,'_')
}
async function extend(list,fresh=false){
 const n=$('size').valueAsNumber
 if(!$('size').reportValidity()||!Number.isInteger(n))throw Error('Choose 1–20 puzzles.')
 const {theme,family,difficulty}=list
 const review=theme==='review'
 if(!token)throw Error('Connect Lichess to build a playlist.')
 if(review&&family)throw Error('Clear the opening to review recent misses.')
 const used=new Set((review?[list]:data.lists).flatMap(l=>l.items.map(i=>i.id)))
 let pool
 if(review)pool=data.history.filter(h=>!h.win).sort((a,b)=>b.date-a.date)
 else{
  const angle=family?openingKey(family):theme
  const result=await request('puzzle/batch/'+encodeURIComponent(angle)+'?difficulty='+difficulty+'&nb='+Math.min(50,n*(family?2:1)+3))
  pool=(result.puzzles||[]).map(p=>p.puzzle)
  if(family)pool.sort((a,b)=>Number(b.themes.includes(theme))-Number(a.themes.includes(theme)))
 }
 const batch=[]
 for(const p of pool){
  if(!p||!/^\w{5}$/.test(p.id)||used.has(p.id))continue
  used.add(p.id)
  batch.push({id:p.id,rating:p.rating,themes:p.themes,added:Date.now()})
  if(batch.length===n)break
 }
 if(!batch.length)throw Error('No matching puzzles available. Try a different focus or sync first.')
 list.items.push(...batch)
 if(fresh)data.lists.unshift(list)
 say('Added '+batch.length+' of '+n+' requested puzzles to '+list.name+'.')
 save()
}
$('generate').onclick=()=>run(async()=>{
 const auto=$('theme').value==='auto',s=suggest()
 const theme=auto?s.theme:$('theme').value
 const family=$('family').value.trim()||(auto?s.family:'')
 if(family&&!families.has(family))throw Error('Select an opening from the suggestions.')
 const name=$('name').value.trim()||[family,labels[theme]].filter(Boolean).join(' · ')
 await extend({id:random(),name,theme,family,difficulty:$('difficulty').value,items:[]},true)
})
$('plan').onclick=()=>{
 const name=$('planName').value.trim()
 if(!name)return say('Enter a plan name first.')
 data.plans.unshift({name,ids:[]})
 $('planName').value=''
 save()
}
function progress(parent,items){
 const solved=items.filter(i=>i.win).length
 add(parent,'small',items.filter(i=>i.date).length+' attempted · '+solved+' solved of '+items.length)
 const bar=add(parent,'progress','')
 bar.max=items.length||1
 bar.value=solved
 bar.setAttribute('aria-label','Solved')
}
function draw(){
 $('login').textContent=token?'Disconnect':'Connect Lichess'
 $('sync').disabled=working||!token
 $('plan').disabled=working||!user
 $('identity').textContent=(user?(token?'Connected as ':'Saved for ')+user:'Offline')+(data.last?' · Last sync '+new Date(data.last).toLocaleString():'')
 const s=suggest()
 $('focus').textContent=[s.family,labels[s.theme]].filter(Boolean).join(' · ')
 $('summary').textContent=s.reason
 $('plans').replaceChildren()
 for(const plan of data.plans){
  const el=add($('plans'),'article','')
  add(el,'h3',plan.name)
  const lists=plan.ids.map(id=>data.lists.find(l=>l.id===id)).filter(Boolean)
  progress(el,lists.flatMap(l=>l.items))
  const ol=add(el,'ol','')
  lists.forEach((l,i)=>{
   const li=add(ol,'li','')
   add(li,'a',l.name).href='#set-'+l.id
   if(i)button(li,'↑',()=>{plan.ids.splice(i,1);plan.ids.splice(i-1,0,l.id);save()})
   button(li,'Remove',()=>{plan.ids.splice(i,1);save()})
  })
  const select=add(el,'select','')
  select.setAttribute('aria-label','Playlist for '+plan.name)
  select.add(new Option('Choose playlist…',''))
  for(const l of data.lists)if(!plan.ids.includes(l.id))select.add(new Option(l.name,l.id))
  button(el,'Add playlist',()=>{if(select.value){plan.ids.push(select.value);save()}})
 }
 $('lists').textContent=data.lists.length?'':'Generate your first playlist above.'
 for(const l of data.lists){
  const el=add($('lists'),'article','')
  el.id='set-'+l.id
  add(el,'h3',l.name)
  add(el,'p',[l.family,labels[l.theme],l.theme==='review'?'':l.difficulty].filter(Boolean).join(' · '))
  progress(el,l.items)
  const ol=add(el,'ol','')
  for(const item of l.items){
   const li=add(ol,'li','')
   const link=add(li,'a','Open on Lichess · '+item.rating)
   link.href=base+'/training/'+item.id
   link.target='_blank'
   link.rel='noopener noreferrer'
   link.onclick=()=>{returned=true}
   add(li,'small',item.date?' · '+(item.win?'Solved':'Missed')+' · '+new Date(item.date).toLocaleDateString():' · Pending')
  }
  button(el,'Add more',()=>run(()=>extend(l))).disabled=working
 }
}
draw()
run(async()=>{await authorize();if(token)await sync();else say('Connect for personalized puzzles or log a finished game below.')})
let Chess,board,selected,ready=false,reviewing=false
const families=new Set(),names=new Map()
const position=g=>g.fen().split(' ').slice(0,4).join(' ')
async function setup(){
 $('entry').disabled=true
 $('engine').textContent='Loading board…'
 const lib=await cached('https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js')
 const url=URL.createObjectURL(new Blob([await lib.text()],{type:'text/javascript'}))
 Chess=(await import(url)).Chess
 URL.revokeObjectURL(url)
 board=new Chess()
 render()
 const file=await fetch('./openings.tsv')
 if(!file.ok)throw Error('Opening catalog unavailable. Reload to retry.')
 const rows=(await file.text()).trim().split('\n').map(line=>line.trim().split('\t'))
 for(const [,name] of rows)families.add(name.split(':')[0])
 for(const family of [...families].sort())$('families').append(new Option(family,family))
 $('entry').disabled=false
 $('engine').textContent='Indexing opening positions…'
 const g=new Chess()
 let prev=[],i=0
 for(const [eco,name,line] of rows){
  const moves=line.replace(/\d+\./g,'').trim().split(/\s+/)
  let j=0
  while(j<prev.length&&prev[j]===moves[j])j++
  while(prev.length>j){g.undo();prev.pop()}
  try{
   for(const m of moves.slice(j)){g.move(m);prev.push(m)}
   names.set(position(g),{eco,name,family:name.split(':')[0]})
  }catch{continue}
  if(++i%40===0)await new Promise(r=>setTimeout(r,0))
 }
 ready=true
 $('engine').textContent='Ready to review'
 render()
 reviews()
}
function render(){
 $('board').replaceChildren()
 const targets=selected?board.moves({square:selected,verbose:true}):[]
 const squares=Array.from({length:64},(_,i)=>'abcdefgh'[i%8]+(8-Math.floor(i/8)))
 if($('side').value==='b')squares.reverse()
 for(const sq of squares){
  const p=board.get(sq)
  const b=button($('board'),p?'♚♛♜♝♞♟'['kqrbnp'.indexOf(p.type)]:targets.some(m=>m.to===sq)?'·':'',()=>{
   if(p?.color===board.turn())selected=selected===sq?null:sq
   else{
    const choices=targets.filter(m=>m.to===sq)
    if(choices.length){
     const promotion=choices.length>1?prompt('Promote to q, r, b or n','q'):undefined
     const m=choices.find(m=>m.promotion===promotion)
     if(m)board.move(m)
    }
    selected=null
   }
   render()
  })
  b.title=sq
  b.setAttribute('aria-label',sq+(p?' '+p.color+p.type:''))
  if((sq.charCodeAt(0)+Number(sq[1]))%2===0)b.classList.add('dark')
  if(p?.color==='w')b.classList.add('white')
  if(selected===sq)b.classList.add('picked')
 }
 $('log').textContent=board.history().join(' ')||'Select a piece and its destination.'
 $('save').disabled=!ready||!board.history().length
}
$('side').onchange=render
$('undo').onclick=()=>{board.undo();selected=null;render()}
$('save').onclick=()=>{
 const g=new Chess(),moves=board.history()
 let opening={}
 for(const m of moves){g.move(m);opening=names.get(position(g))||opening}
 const record={...opening,moves,side:$('side').value,speed:$('speed').value,opponent:$('opponent').value.trim(),date:Date.now()}
 games.unshift(record)
 try{localStorage.setItem('lab-games-v1',JSON.stringify(games))}
 catch{games.shift();$('engine').textContent='Storage full. Game was not saved.';return}
 board.reset();selected=null;render()
 review(record)
}
function classify(g,best,reply){
 if(best.kind==='mate'&&best.score>0)return 'mate'
 if(reply?.kind==='mate'&&reply.score>0||g.isCheck())return 'defensiveMove'
 const after=new Chess(g.fen()),m=after.move(best.pv[0])
 if(m.promotion)return 'promotion'
 const targets=after.board().flat().filter(p=>p&&p.color!==m.color&&p.type!=='p'&&after.attackers(p.square,m.color).includes(m.to))
 if(targets.length>=2)return 'fork'
 if(m.captured&&!after.isAttacked(m.to,after.turn()))return 'hangingPiece'
 if(after.board().flat().filter(Boolean).length<=10)return 'endgame'
 return 'mix'
}
async function review(record){
 if(reviewing)return
 reviewing=true
 $('entry').disabled=true
 reviews()
 try{
  cleanEngine()
  await startEngine()
  const errors=[],g=new Chess()
  for(const [i,san] of record.moves.entries()){
   $('engine').textContent='Reviewing move '+(i+1)+' of '+record.moves.length
   if(g.turn()!==record.side){g.move(san);continue}
   const before=new Chess(g.fen())
   const [best]=await analyze(g,10,1)
   const m=g.move(san)
   if(!best?.pv?.length)throw Error('Incomplete analysis')
   if(best.pv[0]===m.lan||g.isCheckmate())continue
   const reply=g.isGameOver()?null:(await analyze(g,10,1))[0]
   if(!reply&&!g.isGameOver())throw Error('Missing reply')
   const loss=value(best)+(reply?value(reply):0)
   if(loss>=140)errors.push({ply:i+1,san,theme:classify(before,best,reply),better:before.move(best.pv[0]).san})
  }
  record.errors=errors
  localStorage.setItem('lab-games-v1',JSON.stringify(games))
  $('engine').textContent='Review complete · '+errors.length+' possible mistakes'
 }catch(e){$('engine').textContent='Game saved. Review incomplete. '+e.message}
 finally{cleanEngine();reviewing=false;$('entry').disabled=false;reviews();draw()}
}
function reviews(){
 const panel=$('reviews')
 panel.textContent=games.length?'':'No games logged yet.'
 for(const [label,rows] of groups(games,g=>(g.family||'Unclassified')+' · '+(g.side==='w'?'White':'Black')+' · '+g.speed)){
  const done=rows.filter(g=>g.errors)
  add(panel,'p',label+' — '+done.length+' reviewed, '+done.flatMap(g=>g.errors).length+' possible mistakes')
 }
 for(const [name,rows] of groups(games.filter(g=>g.opponent&&g.family),g=>g.opponent.toLowerCase())){
  for(const [line,matches] of groups(rows,g=>(g.side==='w'?'Black':'White')+' · '+g.family)){
   if(matches.length>=3)add(panel,'p',name+' played '+line+' in '+matches.length+' logged games.')
  }
 }
 for(const g of games){
  const el=add(panel,'article','')
  add(el,'h3',[(g.eco||''),g.name||'Unclassified',g.opponent,g.speed,g.side==='w'?'White':'Black'].filter(Boolean).join(' · '))
  add(el,'small',g.moves.join(' '))
  if(!g.errors)button(el,'Review saved game',()=>review(g)).disabled=reviewing||!ready
  else if(!g.errors.length)add(el,'p','No major drops detected.')
  else for(const e of g.errors)add(el,'p',Math.ceil(e.ply/2)+(g.side==='w'?'. ':'… ')+e.san+' → '+e.better+' · '+(e.theme==='mix'?'Review decision':'Possible '+labels[e.theme].toLowerCase()))
 }
}
reviews()
setup().catch(e=>$('engine').textContent=e.message)
