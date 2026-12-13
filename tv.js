/* TV screen: a read-only view of the room for the shared screen.
   Open ?room=CODE&tv=1 on the device connected to the TV. It never writes to the database
   and does not take a seat, so it does not show up as a player. Loaded before game.js, and uses its helpers once the page starts. */

function startTV(){
  isTV=true;
  document.documentElement.classList.add('tvmode');
  $('#tv').hidden=false;
  try{navigator.wakeLock&&navigator.wakeLock.request('screen').catch(()=>{})}catch(e){}
  // wake locks drop when the tab is hidden; ask again when it comes back
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)try{navigator.wakeLock&&navigator.wakeLock.request('screen').catch(()=>{})}catch(e){}});
  const err=e=>flash('Lost connection to the game ('+((e&&e.code)||'error')+').');
  db.doc('game/state').onSnapshot(s=>{gotState=true;S=s.exists?s.data():{phase:'lobby',round:0};sched()},err);
  db.doc('game/config').onSnapshot(s=>{CFG={...DEF,...(s.exists?s.data():{})};sched()},err);
  db.doc('game/result').onSnapshot(s=>{RES=s.exists?s.data():null;sched()},err);
  db.doc('game/scoreboard').onSnapshot(s=>{SB=s.exists?s.data():{rounds:{},adj:{}};sched()},err);
  db.collection('players').onSnapshot(s=>{PL=s.docs.map(d=>({id:d.id,...d.data()}));sched()},err);
  // only used to count who has locked in; the letters are never shown
  db.collection('picks').onSnapshot(s=>{PICKS={};s.docs.forEach(d=>PICKS[d.id]=d.data());sched()},err);
  // a click toggles full screen
  $('#tv').addEventListener('click',()=>{
    try{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen();}catch(e){}
  });
}

// columns so 8, 12 and 16 cards each sit in two rows; other counts wrap sensibly
const tvCols=n=>n<=4?n:n<=8?Math.ceil(n/2):n<=12?6:8;

function tvHead(label,timed){
  return `<div class="tv-head"><div><div class="tv-kicker">Memory Poker · Room ${esc(ROOM)}${S.round?` · Round ${S.round} of ${CFG.rounds}`:''}</div><div class="tv-title">${label}</div></div>`+
    (timed?`<div class="tv-clock"><span class="big" data-timer></span></div>`:'')+`</div>`+
    (timed?`<div class="tbar tv-bar"><i></i></div>`:'');
}

function tvStandings(limit,withRound){
  const st=standings(),list=limit?st.slice(0,limit):st;
  const mine=withRound&&RES&&RES.round===S.round?Object.fromEntries(RES.rows.map(r=>[r.id,r])):{};
  let rank=0,prev=null;
  const items=list.map((p,i)=>{
    if(p.total!==prev){rank=i+1;prev=p.total}
    const r=mine[p.id];
    return `<li class="${rank<=3?'podium p'+rank:''}"><span class="n">${rank}</span><span class="nm">${esc(p.name)}${r?`<span class="sub">${esc(r.hand)}${r.perfect?' ★':''}</span>`:''}</span>`+
      (r?`<span class="gain">+${r.pts}</span>`:'<span></span>')+`<span class="v">${p.total}</span></li>`;
  }).join('');
  const more=limit&&st.length>limit?`<li class="more"><span></span><span class="nm">+ ${st.length-limit} more</span><span></span><span></span></li>`:'';
  return `<ul class="tv-lb">${items||'<li><span></span><span class="nm">No players yet</span><span></span><span></span></li>'}${more}</ul>`;
}

function renderTV(){
  const el=$('#tv'),ph=S.phase,n=S.n||(S.cards&&S.cards.length)||16,cur=esc(CFG.currency);
  el.style.setProperty('--cols',tvCols(n));
  let h='';
  if(!gotState){
    h=tvHead('Connecting…',false);
  } else if(ph==='lobby'){
    let img='';try{img=qrDataUrl(10)}catch(e){}
    h=tvHead('Scan to join',false)+`<div class="tv-lobby"><div class="tv-qr">${img?`<img src="${img}" alt="QR code to join">`:''}<div class="tv-code">${esc(ROOM)}</div><div class="tv-url">${esc(joinUrl().replace(/^https?:\/\//,''))}</div></div>`+
      `<div class="tv-side"><div class="tv-sub">${PL.length} at the table</div><div class="tv-names">${PL.map(p=>`<span>${esc(p.name)}</span>`).join('')||'<em>Waiting for players</em>'}</div></div></div>`;
  } else if(ph==='memorize'){
    h=tvHead('Memorize the cards',true)+`<div class="tv-felt"><div class="tv-cards">${(S.cards||[]).map((c,i)=>faceHTML(c,CFG.lettersEarly?LET[i]:'')).join('')}</div></div>`+
      `<p class="tv-note">The cards flip over and get letters when time runs out.</p>`;
  } else if(ph==='pick'){
    const locked=PL.filter(p=>{const k=PICKS[p.id];return k&&k.round===S.round&&k.locked}).length;
    h=tvHead('Pick two on your phone',true)+`<div class="tv-pick"><div><div class="tv-sub">Shared cards</div><div class="tv-felt"><div class="tv-comm">${(S.community||[]).map(c=>faceHTML(c)).join('')}</div></div>`+
      `<div class="tv-count"><b>${locked}</b> of ${PL.length} locked in</div></div>`+
      `<div><div class="tv-sub">Hidden cards</div><div class="tv-felt"><div class="tv-cards">${LET.slice(0,n).split('').map(l=>`<div class="pc back"><span>${l}</span></div>`).join('')}</div></div></div></div>`;
  } else if(ph==='reveal'){
    if(!RES||RES.round!==S.round){
      h=tvHead('Scoring…',false);
    } else {
      const bestL=RES.best.letters;
      h=tvHead(`Round ${RES.round} reveal`,false)+`<div class="tv-reveal"><div>`+
        `<div class="tv-sub">Shared cards</div><div class="tv-felt"><div class="tv-comm">${RES.community.map(c=>faceHTML(c)).join('')}</div></div>`+
        `<div class="tv-sub">The grid</div><div class="tv-felt"><div class="tv-cards">${RES.cards.map((c,i)=>faceHTML(c,LET[i],bestL.includes(LET[i])?'best':'dim')).join('')}</div></div>`+
        `<p class="tv-note">Best available: <b>${esc(RES.best.hand)}</b> with ${esc(bestL.join(' + '))} (blue ring).</p></div>`+
        `<div><div class="tv-sub">Standings · ${cur}</div>${tvStandings(8,true)}</div></div>`;
    }
  } else if(ph==='final'){
    h=tvHead('Final standings',false)+`<div class="tv-final"><p class="tv-note">${cur} earned across ${S.round} round${S.round===1?'':'s'}.</p>${tvStandings(10,false)}</div>`;
  } else {
    h=tvHead(esc(ph),false);
  }
  el.innerHTML=h;
}
