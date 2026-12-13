
const LET='ABCDEFGHIJKLMNOP', RANKS='23456789TJQKA', SYM={S:'♠',H:'♥',D:'♦',C:'♣'};
const DEF={cardCount:8,memorizeSec:20,pickSec:30,rounds:3,placements:[10,8,6,5,4,3,2,1],participation:1,noPick:0,perfect:2,lettersEarly:false,currency:'tickets',party:(window.PARTY_ID||'')};
const HAND=['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush'];
const $=s=>document.querySelector(s);
let OFFSET=0;const _dn=Date.now.bind(Date);const now=()=>_dn()+OFFSET;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let db=null,user=null,myId=null,myName='',isHost=false,tab='play',gotState=false;
let S={phase:'lobby',round:0},CFG={...DEF},RES=null,SB={rounds:{},adj:{}},PL=[],PICKS={},KEY=null,LP=null;
let adv=false,saving=false,dirty=false,resetArm=0;
let FB=null,LG=null,LGOFF=null,PARTY=null,RUN=null;

/* ---------- poker ---------- */
const parse=c=>({r:RANKS.indexOf(c[0])+2,s:c[1]});
const rk=r=>r===10?'10':RANKS[r-2];
function ev(cs){
  const r=cs.map(c=>c.r).sort((a,b)=>b-a), flush=cs.every(c=>c.s===cs[0].s), cnt={};
  r.forEach(x=>cnt[x]=(cnt[x]||0)+1);
  const g=Object.keys(cnt).map(k=>[+k,cnt[k]]).sort((a,b)=>b[1]-a[1]||b[0]-a[0]);
  const u=[...new Set(r)]; let sh=0;
  if(u.length===5){ if(u[0]-u[4]===4) sh=u[0]; else if(u[0]===14&&u[1]===5) sh=5; }
  if(sh&&flush) return [8,sh];
  if(g[0][1]===4) return [7,g[0][0],g[1][0]];
  if(g[0][1]===3&&g[1][1]===2) return [6,g[0][0],g[1][0]];
  if(flush) return [5,...r];
  if(sh) return [4,sh];
  if(g[0][1]===3) return [3,g[0][0],g[1][0],g[2][0]];
  if(g[0][1]===2&&g[1][1]===2) return [2,g[0][0],g[1][0],g[2][0]];
  if(g[0][1]===2) return [1,g[0][0],g[1][0],g[2][0],g[3][0]];
  return [0,...r];
}
function cmp(a,b){for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]||0)-(b[i]||0);if(d)return d}return 0}
const handName=sc=>sc[0]===8&&sc[1]===14?'Royal flush':HAND[sc[0]];
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const newDeck=()=>{const d=[];for(const r of RANKS)for(const s of 'SHDC')d.push(r+s);return shuffle(d)};
function bestPossible(key){
  const comm=key.community.map(parse),cs=key.cards.map(parse);let best=null,letters=null;
  const n=cs.length;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const s=ev([...comm,cs[i],cs[j]]);if(!best||cmp(s,best)>0){best=s;letters=[LET[i],LET[j]]}}
  return {sc:best,letters};
}
function ptsFor(r){
  if(r.rank==null) return CFG.noPick;
  const pl=CFG.placements;
  return (r.rank<=pl.length?pl[r.rank-1]:CFG.participation)+(r.perfect?CFG.perfect:0);
}
function computeRound(key,picks,players){
  const comm=key.community.map(parse);
  const rows=players.map(p=>{
    const pk=picks[p.id];let sc=null,letters=null;
    if(pk&&pk.round===key.round&&Array.isArray(pk.letters)&&pk.letters.length===2&&pk.letters[0]!==pk.letters[1]&&pk.letters.every(l=>LET.indexOf(l)>=0&&LET.indexOf(l)<key.cards.length)){
      letters=pk.letters; sc=ev([...comm,...letters.map(l=>parse(key.cards[LET.indexOf(l)]))]);
    }
    return {id:p.id,name:p.name,letters,sc};
  });
  const best=bestPossible(key);
  const scored=rows.filter(r=>r.sc).sort((a,b)=>cmp(b.sc,a.sc));
  scored.forEach((r,i)=>{r.rank=i&&cmp(scored[i-1].sc,r.sc)===0?scored[i-1].rank:i+1});
  const out=rows.map(r=>{
    const o={id:r.id,name:r.name||'Player',letters:r.letters||[],rank:r.sc?r.rank:null,hand:r.sc?handName(r.sc):'No pick',
      perfect:!!(r.sc&&cmp(r.sc,best.sc)===0),hold:r.letters?r.letters.map(l=>key.cards[LET.indexOf(l)]):[]};
    o.pts=ptsFor(o);return o;
  });
  out.sort((a,b)=>(a.rank==null?999:a.rank)-(b.rank==null?999:b.rank)||a.name.localeCompare(b.name));
  return {round:key.round,community:key.community,cards:key.cards,best:{letters:best.letters,hand:handName(best.sc)},rows:out};
}
function botPick(p){
  const k=KEY,comm=k.community.map(parse),known=[];
  const n=k.cards.length;
  for(let i=0;i<n;i++) if(Math.random()<(p.mem||.5)) known.push(i);
  let bi=null,bs=null;
  for(let a=0;a<known.length;a++)for(let b=a+1;b<known.length;b++){
    const s=ev([...comm,parse(k.cards[known[a]]),parse(k.cards[known[b]])]);
    if(!bs||cmp(s,bs)>0){bs=s;bi=[known[a],known[b]]}
  }
  if(!bi){const x=Math.floor(Math.random()*n);let y;do{y=Math.floor(Math.random()*n)}while(y===x);bi=[x,y]}
  return bi.map(i=>LET[i]);
}

/* ---------- helpers ---------- */
function flash(t){const m=$('#msg');m.innerHTML='<div class="flash"></div>';m.firstChild.textContent=t;clearTimeout(flash.t);flash.t=setTimeout(()=>{m.innerHTML=''},6000)}
function total(id){let t=(SB.adj&&SB.adj[id])||0;const R=SB.rounds||{};for(const r in R)t+=(R[r]&&R[r][id])||0;return t}
const standings=()=>PL.map(p=>({...p,total:total(p.id)})).sort((a,b)=>b.total-a.total||String(a.name).localeCompare(String(b.name)));
const timeLeft=()=>S.endsAt?Math.max(0,Math.ceil((S.endsAt-now())/1000)):0;
function faceHTML(code,letter,cls){
  const c=parse(code),red=(c.s==='H'||c.s==='D')?' red':'';
  return `<div class="pc${red} ${cls||''}"><span class="rk">${rk(c.r)}</span><span class="st">${SYM[c.s]}</span>${letter?`<span class="lt">${letter}</span>`:''}</div>`;
}
const timerHTML=label=>`<div class="timerhead"><span class="lab">${label}</span><span class="big" data-timer></span></div><div class="tbar"><i></i></div>`;
function standingsHTML(limit,meId){
  const st=standings(),list=limit?st.slice(0,limit):st;
  let rank=0,prev=null;
  const items=list.map((p,i)=>{if(p.total!==prev){rank=i+1;prev=p.total}return `<li class="${p.id===meId?'me':''}"><span class="n">${rank}</span><span class="nm">${esc(p.name)}</span><span class="v">${p.total}</span></li>`}).join('');
  return `<ul class="lb">${items||'<li><span></span><span class="hint">No players yet</span><span></span></li>'}</ul>`;
}

/* ---------- party ledger ---------- */
// Each room pays its tickets into the party ledger (ledger.js). Keys include a run id that changes
// when the host resets, so a second game in the same room adds to balances instead of overwriting.
function connectLedger(){
  const code=window.Ledger?Ledger.cleanCode(CFG.party):'';
  if(LG&&LG.party===code)return;
  if(LGOFF){LGOFF();LGOFF=null}
  LG=FB&&code?Ledger.connect(FB.rdb,code):null;PARTY=null;
  if(LG)LGOFF=LG.watch(v=>{PARTY=v;sched()},()=>{});
  sched();
}
const partyBalance=id=>{if(!PARTY)return null;const b=Ledger.balances(PARTY.entries)[Ledger.part(id)];return b?b.total:0};
async function ensureRun(){
  if(RUN)return RUN;
  const s=await db.doc('game/ledgerRun').get();
  if(s.exists&&s.data()&&s.data().id){RUN=s.data().id;return RUN}
  RUN=now().toString(36);await db.doc('game/ledgerRun').set({id:RUN});return RUN;
}
async function syncLedger(sb){
  if(!LG||!isHost)return;
  const run=await ensureRun(),entries=[],R=sb.rounds||{},A=sb.adj||{},g='memory-poker';
  for(const r in R)for(const id in (R[r]||{}))entries.push({key:Ledger.key(g,ROOM,run,'r'+r,id),guest:id,amount:R[r][id],game:g,label:'Round '+r,room:ROOM});
  for(const id in A)entries.push({key:Ledger.key(g,ROOM,run,'adj',id),guest:id,amount:A[id],game:g,label:'Host adjustment',room:ROOM});
  await LG.setGuests(PL.map(p=>({id:p.id,name:p.name,bot:!!p.bot})));
  await LG.pay(entries);
}
const leaderboardUrl=()=>'leaderboard.html?party='+encodeURIComponent(LG?LG.party:'');

/* ---------- host actions ---------- */
const enq=(()=>{let c=Promise.resolve();return f=>{c=c.then(f).catch(e=>flash('Write failed: '+((e&&(e.message||e.code))||e)));return c}})();
async function startRound(){
  if(adv)return;adv=true;
  try{
    const n=Math.min(16,Math.max(4,CFG.cardCount||8)),d=newDeck(),cards=d.slice(0,n),comm=d.slice(n,n+3),round=(S.round||0)+1;
    await db.doc('private/key').set({round,cards,community:comm});
    KEY={round,cards,community:comm};
    await db.doc('game/state').set({phase:'memorize',round,n:cards.length,cards,community:null,dur:CFG.memorizeSec,endsAt:now()+CFG.memorizeSec*1000});
  }catch(e){flash('Could not start: '+((e&&(e.message||e.code))||e))}finally{adv=false}
}
async function goPick(){
  if(adv||!KEY)return;adv=true;
  try{
    await db.doc('game/state').set({phase:'pick',round:KEY.round,n:KEY.cards.length,cards:null,community:KEY.community,dur:CFG.pickSec,endsAt:now()+CFG.pickSec*1000});
    for(const p of PL.filter(p=>p.bot)) await db.doc('picks/'+p.id).set({round:KEY.round,letters:botPick(p),locked:true,at:now()});
  }catch(e){flash('Could not open picking: '+((e&&(e.message||e.code))||e))}finally{adv=false}
}
async function goReveal(){
  if(adv||!KEY)return;adv=true;
  try{
    const snap=await db.collection('picks').get(),picks={};
    snap.docs.forEach(d=>picks[d.id]=d.data());
    const res=computeRound(KEY,picks,PL);
    const sb={rounds:{...(SB.rounds||{}),[KEY.round]:Object.fromEntries(res.rows.map(r=>[r.id,r.pts]))},adj:SB.adj||{}};
    await db.doc('game/result').set(res);
    await db.doc('game/scoreboard').set(sb);
    try{await syncLedger(sb)}catch(e){flash('Scores saved, but the party ledger did not update: '+((e&&(e.message||e.code))||e))}
    await db.doc('game/state').set({phase:'reveal',round:KEY.round,n:KEY.cards.length,cards:KEY.cards,community:KEY.community,dur:0,endsAt:0});
  }catch(e){flash('Could not score: '+((e&&(e.message||e.code))||e))}finally{adv=false}
}
function rescore(){
  if(!RES||RES.round!==S.round)return;
  const rows=RES.rows.map(r=>({...r,pts:ptsFor(r)}));
  enq(async()=>{
    await db.doc('game/result').set({...RES,rows});
    const sb={rounds:{...(SB.rounds||{}),[RES.round]:Object.fromEntries(rows.map(r=>[r.id,r.pts]))},adj:SB.adj||{}};
    await db.doc('game/scoreboard').set(sb);
    await syncLedger(sb);
    flash('Round re-scored with the current settings.');
  });
}
function extend(){enq(()=>db.doc('game/state').set({...S,endsAt:Math.max(S.endsAt||0,now())+10000,dur:(S.dur||0)+10}))}
function finish(){enq(()=>db.doc('game/state').set({phase:'final',round:S.round,cards:null,community:null,dur:0,endsAt:0}))}
function resetGame(){
  enq(async()=>{
    await db.doc('game/state').set({phase:'lobby',round:0,cards:null,community:null,dur:0,endsAt:0});
    await db.doc('game/scoreboard').set({rounds:{},adj:{}});
    await db.doc('game/result').delete();
    await db.doc('private/key').delete();
    await db.doc('game/ledgerRun').delete();
    KEY=null;RUN=null;
    for(const p of PL) await db.doc('picks/'+p.id).delete();
  });
}
function adjust(id,d){const adj={...(SB.adj||{})};adj[id]=(adj[id]||0)+d;SB={...SB,adj};const sb={rounds:SB.rounds||{},adj};enq(async()=>{await db.doc('game/scoreboard').set(sb);await syncLedger(sb)});sched()}
function removePlayer(id){enq(async()=>{await db.doc('players/'+id).delete();await db.doc('picks/'+id).delete()})}
function addBots(n){
  const names=['Mina','Joon','Haru','Priya','Dev','Noor','Tess','Kofi','Lena','Omar','Yuki','Ravi','Ines','Theo','Zara','Milo','Anya','Bruno','Cleo','Dax'];
  const base=now();shuffle(names);
  enq(async()=>{for(let i=0;i<n;i++) await db.doc('players/bot-'+base+'-'+i).set({name:names[i%names.length]+(i>=names.length?' '+(Math.floor(i/names.length)+1):''),bot:true,mem:+(0.3+Math.random()*0.55).toFixed(2),joinedAt:base+i})});
}
function clearBots(){enq(async()=>{for(const p of PL.filter(p=>p.bot)){await db.doc('players/'+p.id).delete();await db.doc('picks/'+p.id).delete()}})}

/* ---------- settings ---------- */
const SET={cards:'#s-cards',mem:'#s-mem',pick:'#s-pick',rounds:'#s-rounds',cur:'#s-cur',pl:'#s-pl',part:'#s-part',nopick:'#s-nopick',perf:'#s-perf',early:'#s-early',party:'#s-party'};
function syncSettings(){
  const set=(k,v)=>{const el=$(SET[k]);if(el&&document.activeElement!==el){if(el.type==='checkbox')el.checked=!!v;else el.value=v}};
  set('cards',CFG.cardCount);set('mem',CFG.memorizeSec);set('pick',CFG.pickSec);set('rounds',CFG.rounds);set('cur',CFG.currency);
  set('pl',CFG.placements.join(','));set('part',CFG.participation);set('nopick',CFG.noPick);set('perf',CFG.perfect);set('early',CFG.lettersEarly);set('party',CFG.party);
}
function readSettings(){
  const n=(sel,d,lo,hi)=>{const v=parseInt($(sel).value,10);return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d};
  const pl=$(SET.pl).value.split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isFinite);
  return {cardCount:n(SET.cards,8,4,16),memorizeSec:n(SET.mem,20,3,120),pickSec:n(SET.pick,30,5,180),rounds:n(SET.rounds,3,1,20),currency:($(SET.cur).value.trim()||'tickets').slice(0,14),
    placements:pl.length?pl:DEF.placements,participation:n(SET.part,1,-99,99),noPick:n(SET.nopick,0,-99,99),perfect:n(SET.perf,0,-99,99),lettersEarly:$(SET.early).checked,party:Ledger.cleanCode($(SET.party).value)};
}
$('#h-set').addEventListener('change',()=>{const c=readSettings();CFG=c;enq(()=>db.doc('game/config').set(c));syncSettings();sched()});

/* ---------- host render ---------- */
function renderHost(){
  const ph=S.phase,names={lobby:'Lobby',memorize:'Memorize',pick:'Pick two',reveal:'Reveal',final:'Final standings'};
  const picked=PL.filter(p=>{const k=PICKS[p.id];return k&&k.round===S.round&&k.letters&&k.letters.length===2}).length;
  const locked=PL.filter(p=>{const k=PICKS[p.id];return k&&k.round===S.round&&k.locked}).length;
  let btns='';
  if(ph==='lobby') btns=`<button class="btn" data-act="start"${PL.length?'':' disabled'}>Start round ${(S.round||0)+1}</button>`;
  if(ph==='memorize') btns=`<button class="btn" data-act="skip">Skip to picking</button><button class="btn ghost" data-act="more">+10 sec</button>`;
  if(ph==='pick') btns=`<button class="btn" data-act="end">End picking now</button><button class="btn ghost" data-act="more">+10 sec</button>`;
  if(ph==='reveal') btns=`<button class="btn" data-act="${S.round>=CFG.rounds?'finish':'start'}">${S.round>=CFG.rounds?'Show final standings':'Start round '+(S.round+1)}</button>`+(S.round>=CFG.rounds?`<button class="btn ghost" data-act="start">Play another round</button>`:`<button class="btn ghost" data-act="finish">Finish game</button>`)+`<button class="btn ghost" data-act="rescore">Re-score round</button>`;
  if(ph==='final') btns=`<button class="btn" data-act="reset2">New game, keep players</button>`;
  const timed=ph==='memorize'||ph==='pick';
  const chipBtns=[8,12,16].map(n=>`<button class="btn sm${CFG.cardCount===n?'':' ghost'}" data-act="cards" data-n="${n}">${n}${n===16?' · sudden death':''}</button>`).join('');
  const chips=(ph==='lobby'||ph==='reveal')?`<div class="row" style="margin-top:12px"><span class="hint">Cards next round</span>${chipBtns}</div>`:'';
  $('#h-top').innerHTML=`<div class="timerhead"><span class="lab">${names[ph]||ph}</span>${timed?'<span class="big" data-timer></span>':''}</div>`+(timed?'<div class="tbar"><i></i></div>':'')+
    `<div class="stat" style="margin:8px 0 14px"><div><b>${PL.length}</b> <span>at the table</span></div><div><b>${S.round||0}</b> <span>of ${CFG.rounds} rounds</span></div>`+
    (ph==='pick'?`<div><b>${picked}</b> <span>picked, ${locked} locked</span></div>`:'')+`</div><div class="row">${btns}</div>`+chips+
    (LG?`<p class="hint" style="margin-top:12px">Tickets pay into party <b>${esc(LG.party)}</b>. <a href="${esc(leaderboardUrl())}" target="_blank" rel="noopener">Open the party leaderboard</a></p>`:`<p class="hint" style="margin-top:12px">No party code set, so tickets stay in this room. Add one in Game settings.</p>`)+
    (ph==='lobby'?`<p class="hint" style="margin-top:12px">Players open the same link, enter a name and wait here. Keep this page open during rounds, since this device runs the timers.</p>`:'');
  const mine=RES&&RES.round===S.round?Object.fromEntries(RES.rows.map(r=>[r.id,r])):{};
  const cur=esc(CFG.currency);
  $('#h-list').innerHTML=standings().map(p=>{
    const r=mine[p.id],k=PICKS[p.id],st=ph==='pick'?(k&&k.round===S.round&&k.letters&&k.letters.length===2?(k.locked?'locked':'picked'):'no pick'):(r?`+${r.pts} this round`:'');
    return `<li><div><div class="who">${esc(p.name)}${p.bot?'<span class="tag">BOT</span>':''}</div><div class="meta">${p.total} ${cur}${st?' · '+st:''}</div></div>
      <div class="adj"><button class="btn ghost sm" data-act="adj" data-id="${esc(p.id)}" data-d="-5" aria-label="Minus 5">−5</button><button class="btn ghost sm" data-act="adj" data-id="${esc(p.id)}" data-d="-1" aria-label="Minus 1">−1</button><button class="btn ghost sm" data-act="adj" data-id="${esc(p.id)}" data-d="1" aria-label="Plus 1">+1</button><button class="btn ghost sm" data-act="adj" data-id="${esc(p.id)}" data-d="5" aria-label="Plus 5">+5</button><button class="btn ghost sm" data-act="rm" data-id="${esc(p.id)}" aria-label="Remove player">✕</button></div></li>`;
  }).join('')||'<li><span class="hint">Nobody has joined yet. Add test bots to rehearse.</span></li>';
  const rc=$('#h-res');
  if(ph==='reveal'&&RES&&RES.round===S.round){
    rc.hidden=false;
    rc.innerHTML=`<h2>Round ${RES.round} results</h2><p>Best available: ${esc(RES.best.hand)} with ${esc(RES.best.letters.join(' + '))}.</p><div class="scroll"><table><tr><th>#</th><th>Player</th><th>Picks</th><th>Hand</th><th>${cur}</th></tr>`+
      RES.rows.map(r=>`<tr><td>${r.rank==null?'–':r.rank}</td><td>${esc(r.name)}</td><td>${esc((r.letters||[]).join(' '))}</td><td>${esc(r.hand)}${r.perfect?' ★':''}</td><td><b>+${r.pts}</b></td></tr>`).join('')+`</table></div>`;
  } else {rc.hidden=true;rc.innerHTML=''}
  $('#cur').textContent=CFG.currency;
}
$('#hv').addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
  if(a==='start')startRound();else if(a==='skip')goPick();else if(a==='end')goReveal();else if(a==='more')extend();
  else if(a==='finish')finish();else if(a==='rescore')rescore();else if(a==='reset2')resetGame();
  else if(a==='adj')adjust(b.dataset.id,+b.dataset.d);else if(a==='rm')removePlayer(b.dataset.id);
  else if(a==='addbots')addBots(Math.min(20,Math.max(1,parseInt($('#botn').value,10)||12)));
  else if(a==='clearbots')clearBots();
  else if(a==='copy')copyLink();else if(a==='present')showBig();
  else if(a==='cards'){CFG={...CFG,cardCount:+b.dataset.n};const c=CFG;enq(()=>db.doc('game/config').set(c));syncSettings();sched()}
  else if(a==='reset'){
    if(now()<resetArm){resetArm=0;b.textContent='Reset game and scores';resetGame()}
    else{resetArm=now()+3500;b.textContent='Tap again to confirm';setTimeout(()=>{if(resetArm&&now()>=resetArm-100){resetArm=0;b.textContent='Reset game and scores'}},3600)}
  }
});

/* ---------- player ---------- */
function getLP(){return LP&&LP.round===S.round?LP:{round:S.round,letters:[],locked:false}}
async function savePick(){
  if(saving){dirty=true;return}saving=true;
  try{do{dirty=false;const p=getLP();await db.doc('picks/'+myId).set({round:p.round,letters:p.letters,locked:p.locked,at:now()})}while(dirty)}
  catch(e){flash('Your pick did not save. Tap again.')}finally{saving=false}
}
function tapLetter(l){
  if(S.phase!=='pick'||timeLeft()<=0)return;
  const p=getLP();if(p.locked)return;
  const letters=[...p.letters],i=letters.indexOf(l);
  if(i>=0)letters.splice(i,1);else{if(letters.length>=2)letters.shift();letters.push(l)}
  LP={round:S.round,letters,locked:false};sched();savePick();
}
function toggleLock(){
  if(S.phase!=='pick'||timeLeft()<=0)return;
  const p=getLP();if(p.letters.length<2)return;
  LP={round:S.round,letters:p.letters,locked:!p.locked};sched();savePick();
}
function renderPlayer(){
  const el=$('#pv'),me=PL.find(p=>p.id===myId),cur=esc(CFG.currency);
  if(!myId){el.innerHTML='<div class="card"><h2>Seat not found</h2><p>Reload the page. If it keeps happening, check that browser storage is allowed.</p></div>';el.dataset.mode='';return}
  if(!me){
    if(el.dataset.mode==='join')return;
    el.dataset.mode='join';
    el.innerHTML=`<div class="card"><h2>Join the table</h2><p>Pick the name the group will see on the scoreboard.</p><label for="nm">Your name</label><input id="nm" type="text" maxlength="20" value="${esc(myName)}" autocomplete="off"><div style="margin-top:12px"><button class="btn block" id="joinbtn">Take a seat</button></div></div>`;
    const go=()=>{const v=($('#nm').value.trim()||'Guest').slice(0,20);try{localStorage.setItem('mp-name',v)}catch(e){}$('#joinbtn').disabled=true;db.doc('players/'+myId).set({name:v,joinedAt:now()}).catch(()=>{$('#joinbtn').disabled=false;flash('Could not join. Check your connection and try again.')})};
    $('#joinbtn').onclick=go;$('#nm').onkeydown=e=>{if(e.key==='Enter')go()};
    return;
  }
  el.dataset.mode='play';
  const ph=S.phase,tot=total(myId),pb=partyBalance(myId);
  let h=`<div class="row" style="justify-content:space-between;margin-bottom:12px"><b>${esc(me.name)}</b><span class="row" style="gap:6px">${pb!=null?`<span class="chip" title="Your balance across the whole party">Party ${pb}</span>`:''}<span class="chip">${tot} ${cur}</span></span></div>`;
  if(ph==='lobby'){
    h+=`<div class="card"><h2>You're in</h2><p>Waiting for the host to start. Keep this screen open.</p><div class="names">${PL.map(p=>`<span>${esc(p.name)}</span>`).join('')}</div></div>`;
  } else if(ph==='memorize'){
    h+=`<div class="card">${timerHTML('Memorize')}<div class="table"><div class="cards">${(S.cards||[]).map((c,i)=>faceHTML(c,CFG.lettersEarly?LET[i]:'')).join('')}</div></div><p class="hint" style="margin-top:10px">The cards flip over and get letters when time runs out.</p></div>`;
  } else if(ph==='pick'){
    const p=getLP(),done=timeLeft()<=0;
    h+=`<div class="card">${timerHTML('Pick two')}<div class="h3" style="margin-top:0">Shared cards</div><div class="table"><div class="comm">${(S.community||[]).map(c=>faceHTML(c)).join('')}</div></div>
      <div class="h3">Tap the two hidden cards to add</div><div class="table"><div class="cards">${LET.slice(0,S.n||16).split('').map(l=>{const i=p.letters.indexOf(l);return `<button class="pc back${i>=0?' sel':''}" data-l="${l}" aria-pressed="${i>=0}" aria-label="Card ${l}">${i>=0?`<span class="num">${i+1}</span>`:''}${l}</button>`}).join('')}</div></div>
      <div class="picksum">${p.letters.length?'Your picks: '+esc(p.letters.join('  +  ')):'No cards chosen yet'}</div>
      <button class="btn block${p.locked?' ghost':''}" data-lock${p.letters.length<2||done?' disabled':''}>${done?'Time is up':p.locked?'Locked in. Tap to change':'Lock in my picks'}</button></div>`;
  } else if(ph==='reveal'){
    if(!RES||RES.round!==S.round){h+=`<div class="card"><h2>Scoring</h2><p>Hang on.</p></div>`}
    else{
      const r=RES.rows.find(x=>x.id===myId),mineL=r?(r.letters||[]):[],bestL=RES.best.letters;
      h+=`<div class="card"><div class="h3" style="margin-top:0">Round ${RES.round}</div>`;
      if(r&&r.rank!=null){
        h+=`<div class="res"><span class="rank">#${r.rank}</span><span>of ${RES.rows.filter(x=>x.rank!=null).length} · ${esc(r.hand)}</span><span class="pts">+${r.pts} ${cur}</span></div>
          <div class="hold">${RES.community.map(c=>faceHTML(c)).join('')}${r.hold.map(c=>faceHTML(c,'','mine')).join('')}</div>`+(r.perfect?`<p style="color:var(--good)">Best hand available. Bonus earned.</p>`:'');
      } else h+=`<div class="res"><span class="rank">–</span><span>No pick locked</span><span class="pts">+${r?r.pts:0} ${cur}</span></div>`;
      h+=`<p>Best available from the grid: ${esc(RES.best.hand)} with ${esc(bestL.join(' + '))}.</p>
        <div class="h3">The grid</div><div class="table"><div class="cards">${RES.cards.map((c,i)=>faceHTML(c,LET[i],(mineL.includes(LET[i])?'mine ':'')+(bestL.includes(LET[i])?'best':'')+(!mineL.includes(LET[i])&&!bestL.includes(LET[i])?' dim':''))).join('')}</div></div>
        <p class="hint" style="margin-top:8px">Gold ring: your picks. Blue ring: the best pair.</p></div>
        <div class="card"><h2>Standings</h2>${standingsHTML(8,myId)}</div>`;
    }
  } else if(ph==='final'){
    h+=`<div class="card"><h2>Final standings</h2><p>${cur} earned across ${S.round} rounds.</p>${standingsHTML(0,myId)}${LG?`<p style="margin-top:12px"><a href="${esc(leaderboardUrl())}">See the party leaderboard</a></p>`:''}</div>`;
  }
  el.innerHTML=h;
}
$('#pv').addEventListener('click',e=>{
  const b=e.target.closest('[data-l]');if(b){tapLetter(b.dataset.l);return}
  if(e.target.closest('[data-lock]'))toggleLock();
});

/* ---------- ticking and rendering ---------- */
function tickUI(){
  const t=timeLeft(),dur=Math.max(1,S.dur||1);
  document.querySelectorAll('[data-timer]').forEach(e=>{e.textContent=t;e.classList.toggle('urgent',t>0&&t<=5)});
  document.querySelectorAll('.tbar i').forEach(i=>{i.style.width=Math.min(100,t/dur*100)+'%'});
}
let raf=0;
function sched(){if(raf)return;raf=requestAnimationFrame(()=>{raf=0;
  if(isHost)renderHost();
  if(!isHost||tab==='play')renderPlayer();
  tickUI();
})}
setInterval(()=>{
  tickUI();
  if(isHost&&S.endsAt&&now()>=S.endsAt+300){
    if(S.phase==='memorize')goPick();else if(S.phase==='pick')goReveal();
  }
},250);
// players' view refreshes at the moment time runs out so the lock button disables
setInterval(()=>{if((S.phase==='pick')&&timeLeft()===0&&(!isHost||tab==='play'))sched()},1000);

function setTab(t){
  tab=t;
  document.querySelectorAll('#tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===t)));
  $('#hv').hidden=t!=='host';$('#pv').hidden=t!=='play';sched();
}
$('#tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)setTab(b.dataset.tab)});

/* ---------- invites ---------- */
function joinUrl(){return location.origin+location.pathname+'?room='+ROOM}
function qrDataUrl(size){const qr=qrcode(0,'M');qr.addData(joinUrl());qr.make();return qr.createDataURL(size,2)}
function renderInvite(){
  let img='';
  try{img=qrDataUrl(6)}catch(e){}
  $('#h-invite').innerHTML=`<h2>Invite players</h2><div class="invite"><div class="qr">${img?`<img src="${img}" alt="QR code to join">`:''}</div><div><div class="h3" style="margin-top:0">Room code</div><div class="code">${esc(ROOM)}</div><p class="hint" style="word-break:break-all">${esc(joinUrl())}</p><div class="row"><button class="btn sm" data-act="copy">Copy link</button><button class="btn sm ghost" data-act="present">Show on screen</button></div></div></div>`;
}
function copyLink(){
  const url=joinUrl();
  (navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(()=>flash('Link copied.'),()=>flash('Copy this link: '+url));
}
function showBig(){
  try{$('#bigqr').src=qrDataUrl(12)}catch(e){}
  $('#bigcode').textContent=ROOM;$('#big').hidden=false;
}
$('#big').addEventListener('click',()=>{$('#big').hidden=true});

/* ---------- landing ---------- */
function showLanding(fb){
  $('#role').textContent='';$('#landing').hidden=false;
  const CH='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  $('#host-new').onclick=async()=>{
    $('#host-new').disabled=true;
    let code,tries=0;
    do{code='';for(let i=0;i<4;i++)code+=CH[Math.floor(Math.random()*CH.length)];tries++}
    while(tries<8&&await fb.roomExists(code).catch(()=>false));
    try{localStorage.setItem('mp-host-'+code,'1')}catch(e){}
    location.href='?room='+code;
  };
  const join=()=>{const c=$('#join-code').value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);if(c)location.href='?room='+c};
  $('#join-btn').onclick=join;
  $('#join-code').onkeydown=e=>{if(e.key==='Enter')join()};
}

/* ---------- start ---------- */
(async()=>{
  const params=new URLSearchParams(location.search),cfg=window.FIREBASE_CONFIG;
  if(!cfg||!cfg.databaseURL||/YOUR/.test(cfg.databaseURL)||!window.firebase){
    $('#msg').innerHTML='<div class="flash">Firebase is not set up yet. Fill in firebase-config.js (see the README).</div>';
    $('#role').textContent='setup needed';return;
  }
  const fb=window.storeInit(cfg);FB=fb;
  if(!ROOM){showLanding(fb);return}
  db=fb.room(ROOM);
  fb.onOffset(o=>{OFFSET=o});
  try{
    myId=localStorage.getItem('mp-id');
    if(!myId){myId='p'+Math.random().toString(36).slice(2,10)+Date.now().toString(36);localStorage.setItem('mp-id',myId)}
    myName=localStorage.getItem('mp-name')||'';
  }catch(e){myId='p'+Math.random().toString(36).slice(2,12)}
  try{
    isHost=localStorage.getItem('mp-host-'+ROOM)==='1'||params.get('host')==='1';
    if(isHost)localStorage.setItem('mp-host-'+ROOM,'1');
  }catch(e){isHost=params.get('host')==='1'}
  $('#role').textContent=(isHost?'host · ':'room ')+ROOM;
  if(isHost){
    $('#tabs').hidden=false;setTab('host');renderInvite();
    try{navigator.wakeLock&&navigator.wakeLock.request('screen').catch(()=>{})}catch(e){}
  } else setTab('play');
  const err=e=>flash('Lost connection to the game ('+((e&&e.code)||'error')+').');
  const slow=setTimeout(()=>{if(!gotState)flash('Still trying to reach the game…')},10000);
  db.doc('game/state').onSnapshot(s=>{gotState=true;clearTimeout(slow);S=s.exists?s.data():{phase:'lobby',round:0};
    if(LP&&LP.round!==S.round)LP=null;sched()},err);
  db.doc('game/config').onSnapshot(s=>{CFG={...DEF,...(s.exists?s.data():{})};if(isHost)syncSettings();connectLedger();sched()},err);
  db.doc('game/result').onSnapshot(s=>{RES=s.exists?s.data():null;sched()},err);
  db.doc('game/scoreboard').onSnapshot(s=>{SB=s.exists?s.data():{rounds:{},adj:{}};sched()},err);
  db.collection('players').onSnapshot(s=>{PL=s.docs.map(d=>({id:d.id,...d.data()}));sched()},err);
  if(isHost){
    db.collection('picks').onSnapshot(s=>{PICKS={};s.docs.forEach(d=>PICKS[d.id]=d.data());sched()},err);
    db.doc('private/key').onSnapshot(s=>{KEY=s.exists?s.data():null},err);
    db.doc('game/ledgerRun').onSnapshot(s=>{RUN=s.exists&&s.data()?s.data().id:null},err);
    syncSettings();
  }
  db.doc('picks/'+myId).onSnapshot(s=>{
    if(s.exists){const d=s.data();if(!LP||LP.round!==d.round){if(d.round===S.round)LP={round:d.round,letters:d.letters||[],locked:!!d.locked}}}
    sched();
  },()=>{});
})();
