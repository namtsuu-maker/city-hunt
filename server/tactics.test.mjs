import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,apply,publicView,tick,CENTER} from './game.mjs';
import {CATALOG,TACTICAL_CATALOG,expandedDeck,drawExpanded} from './cards.mjs';
import {terms,blocksQuestion,LEVELS,OFFER_TIMEOUT,CURSE_GRACE,CHALLENGE_RETRY} from './balance.mjs';
const T=1000000,flags={cardsV2:true,investigationV1:true,practiceCardsV1:true,locationsV2:true,tacticsV1:true};
const card=key=>({...([...CATALOG,...TACTICAL_CATALOG].find(c=>c.key===key)),id:key});
function setup(difficulty='normal',practice=false,compatible=true){
 const s=newRoom('H',T,{capacity:2,...flags}),a=s.players[0],b=apply(s,null,'join',{name:'S',...flags,tacticsV1:compatible},T);
 assert.equal(publicView(s,a,T).tacticsReady,compatible);
 apply(s,a.token,'start',{...flags,difficulty,practice,hide:1,limit:10},T);
 apply(s,a.token,'sync',{loc:{...CENTER,acc:3,age:0}},T);
 apply(s,a.token,'zone',{},T);tick(s,T+60000);
 const now=T+60000;apply(s,b.token,'sync',{loc:{lat:CENTER.lat+.009,lon:CENTER.lon,acc:3,age:0}},now);
 return {s,a,b,now};
}
const ask=(r,at=r.now,action='radar',args={radius:500})=>apply(r.s,r.b.token,action,args,at);
const choose=(r,at=r.now,other={})=>apply(r.s,r.a.token,'choose',{id:r.s.offer[0].id,...other},at);
test('36-card modern deck, classic 30-card deck and matching refill',()=>{
 assert.equal(CATALOG.length,30);assert.equal(TACTICAL_CATALOG.length,6);
 assert.equal(new Set([...CATALOG,...TACTICAL_CATALOG].map(c=>c.key)).size,36);
 for(const tactics of [false,true]){
  const d=expandedDeck(tactics),keys=new Set(d.map(c=>c.key));assert.equal(keys.size,tactics?36:30);
  assert.equal(new Set(d.map(c=>c.id)).size,d.length);
  const s={settings:{tacticsV1:tactics},deck:[]},drawn=drawExpanded(s,2);
  assert.equal(new Set([...s.deck,...drawn].map(c=>c.key)).size,tactics?36:30);
 }
});
test('all levels advertise and enforce the same rewards and actual cooldown',()=>{
 const expected={easy:[1,1,2],normal:[2,1,3],hard:[3,1,5]};
 for(const [level,[draw,keep,minutes]] of Object.entries(expected)){
  let r=setup(level);assert.equal(r.s.settings.difficulty,level);assert.equal(r.s.settings.tacticsV1,true);
  const rules=publicView(r.s,r.b,r.now).balance;
  assert.equal(rules.name,LEVELS[level].name);
  assert.deepEqual(rules.questions.radar,{draw,keep,minutes});
  ask(r);assert.equal(r.s.cooldown,r.now+minutes*60000);assert.equal(r.s.offer.length,draw);
  assert.equal(r.s.offerKeep,keep);assert.equal(r.s.history[0].cooldownMinutes,minutes);
  assert.equal(publicView(r.s,r.b,r.now).offer.length,0);
  assert.equal(publicView(r.s,r.b,r.now).offerUntil,r.now+OFFER_TIMEOUT);
  choose(r);assert.throws(()=>ask(r,r.now+1000),/niedostępne/);
  const scan=terms(r.s.settings,'scan');assert.deepEqual(scan,{draw:level==='easy'?3:level==='hard'?5:4,keep:level==='easy'?1:2,minutes:level==='easy'?4:level==='hard'?7:5});
 }
});
test('mixed versions retain classic balance, cards and untimed offers',()=>{
 const r=setup('hard',false,false);assert.equal(r.s.settings.tacticsV1,false);assert.equal(publicView(r.s,r.b,r.now).balance,null);
 ask(r);assert.equal(r.s.offer.length,2);assert.equal(r.s.cooldown,r.now+240000);assert.equal(r.s.offerUntil,0);
 tick(r.s,r.now+OFFER_TIMEOUT);assert.equal(r.s.offer.length,2);
 assert.throws(()=>apply(r.s,r.a.token,'skipOffer',{id:r.s.offerId},r.now),/Brak/);
});
test('modern practice has cards and no normal cooldown for every difficulty',()=>{
 for(const level of Object.keys(LEVELS)){const r=setup(level,true);ask(r);assert.equal(r.s.cooldown,0);assert.equal(publicView(r.s,r.a,r.now).balance.questions.radar.minutes,0);choose(r);ask(r);assert.equal(r.s.cooldown,0);}
});
test('host only; invalid difficulty rejected before a round begins',()=>{
 const s=newRoom('A',T,{capacity:2,...flags}),a=s.players[0],b=apply(s,null,'join',{name:'B',...flags},T);
 assert.throws(()=>apply(s,b.token,'start',{...flags,difficulty:'hard'},T));
 assert.throws(()=>apply(s,a.token,'start',{...flags,difficulty:'__proto__'},T),/trudności/);
 assert.equal(s.phase,'lobby');
});
test('offer timeout auto-keeps eligible cards once and never discards existing hand',()=>{
 const r=setup('normal',true);r.s.hand=[card('tea'),card('cookie'),card('rest'),card('berry')];
 ask(r,r.now,'scan',{radius:100});const first=r.s.offer[0];assert.equal(r.s.offerKeep,2);
 assert.equal(publicView(r.s,r.b,r.now).offer.length,0);
 tick(r.s,r.now+OFFER_TIMEOUT-1);assert.equal(r.s.offer.length,4);
 tick(r.s,r.now+OFFER_TIMEOUT);assert.equal(r.s.offer.length,0);assert.equal(r.s.offerUntil,0);
 assert.equal(r.s.hand.length,5);assert.equal(r.s.hand.at(-1).id,first.id);assert.equal(r.s.hand[0].id,'tea');
 tick(r.s,r.now+OFFER_TIMEOUT+1);assert.equal(r.s.hand.length,5);
 assert.throws(()=>apply(r.s,r.a.token,'choose',{id:first.id,discard:'tea'},r.now+OFFER_TIMEOUT+1),/Brak/);
});
test('partial selection keeps only remaining award; skip is authenticated and bound to offer ID',()=>{
 const r=setup('normal',true);ask(r,r.now,'scan',{radius:100});choose(r);
 assert.equal(r.s.hand.length,1);const next=r.s.offer[0];tick(r.s,r.now+OFFER_TIMEOUT);
 assert.equal(r.s.hand.length,2);assert.equal(r.s.hand[1].id,next.id);
 apply(r.s,r.b.token,'sync',{loc:{lat:CENTER.lat+.009,lon:CENTER.lon,acc:3,age:0}},r.now+OFFER_TIMEOUT);
 ask(r,r.now+OFFER_TIMEOUT);const id=r.s.offerId;
 assert.throws(()=>apply(r.s,r.b.token,'skipOffer',{id},r.now+OFFER_TIMEOUT),/Brak/);
 assert.throws(()=>apply(r.s,r.a.token,'skipOffer',{id:'old'},r.now+OFFER_TIMEOUT),/Brak/);
 apply(r.s,r.a.token,'skipOffer',{id},r.now+OFFER_TIMEOUT);assert.equal(r.s.offer.length,0);
 assert.equal(r.s.hand.length,2);
});
test('timeout before round end counts automatically selected bonus exactly once',()=>{
 const r=setup('normal',true);r.s.deck=[card('tea'),card('radio5')];ask(r);
 tick(r.s,r.s.searchEnd);assert.equal(r.s.scores[0].bonus,3);assert.equal(r.s.phase,'between');assert.equal(r.s.offerUntil,0);
});
test('new curses have distinct notices and enforce exact scopes, including wide radar',()=>{
 const tests={ruler3:[['measure',{}]],mirror3:[['compare',{}]],sign4:[['match',{}]],veil4:[['scan',{radius:100}]],atlas4:[['measure',{}],['compare',{}],['match',{}]],range4:[['radar',{radius:750}],['radar',{radius:1500}]]};
 for(const [key,locked] of Object.entries(tests)){
  const r=setup('normal',true),c=card(key);r.s.hand=[c];apply(r.s,r.a.token,'play',{id:c.id},r.now);
  const v=publicView(r.s,r.b,r.now);assert.equal(v.cardEffects[0].kind,c.effect);assert.equal(v.curseNotices[0].name,c.name);assert.equal(v.curseNotices[0].description,c.description);
  for(const [action,args] of locked)assert.throws(()=>ask(r,r.now,action,args),/zablokowane/);
  ask(r,r.now,'radar',{radius:500});assert.equal(r.s.history.length,1);
 }
 assert.equal(blocksQuestion('wideRadar','radar',{radius:500}),false);
 assert.equal(blocksQuestion('wideRadar','scan',{radius:100}),false);
 assert.equal(blocksQuestion('scan','radar',{radius:500}),false);
 assert.equal(blocksQuestion('radar','scan',{radius:100}),true);
});
test('curse recovery window prevents chaining; separate animations retain correct card IDs',()=>{
 const r=setup('normal',true),a=card('veil4'),b=card('ruler3');r.s.hand=[a,b];
 apply(r.s,r.a.token,'play',{id:a.id},r.now);
 const first=r.s.curseNotices.at(-1),end=r.now+a.value*60000;
 assert.throws(()=>apply(r.s,r.a.token,'play',{id:b.id},end),/Odczekaj/);
 apply(r.s,r.a.token,'play',{id:b.id},end+CURSE_GRACE);
 const second=publicView(r.s,r.b,end+CURSE_GRACE).curseNotices.at(-1);
 assert.notEqual(second.id,first.id);assert.equal(second.serial,2);assert.equal(second.name,b.name);
});
test('incorrect challenge persists team retry delay, correct answer after delay, and no secret leak',()=>{
 const r=setup('normal',true);r.s.hand=[card('quiz1'),card('veil4')];apply(r.s,r.a.token,'play',{id:'quiz1'},r.now);
 const q=r.s.cardChallenge;apply(r.s,r.b.token,'solveCard',{id:q.id,answer:q.options.find(n=>n!==q.answer)},r.now);
 const v=publicView(r.s,r.b,r.now).cardChallenge;assert.equal(v.retryAt,r.now+CHALLENGE_RETRY);assert.equal(v.answer,undefined);
 assert.throws(()=>apply(r.s,r.b.token,'solveCard',{id:q.id,answer:q.answer},r.now+CHALLENGE_RETRY-1),/Poczekaj/);
 apply(r.s,r.b.token,'solveCard',{id:q.id,answer:q.answer},r.now+CHALLENGE_RETRY);
 assert.equal(r.s.cardChallenge,null);assert.equal(r.s.curseReadyAt,r.now+CHALLENGE_RETRY+CURSE_GRACE);
 assert.throws(()=>apply(r.s,r.a.token,'play',{id:'veil4'},r.now+CHALLENGE_RETRY),/Odczekaj/);
});
test('worker negotiates tactics through create and join and applies timer across requests',async()=>{
 const {default:worker,GameRoom}=await import('./worker.mjs');
 const rooms=new Map();
 const env={ROOMS:{idFromName:c=>c,get(c){
  if(!rooms.has(c)){
   const memory=new Map(),storage={get:async k=>structuredClone(memory.get(k)),put:async(k,v)=>memory.set(k,structuredClone(v)),setAlarm:async()=>{}};
   rooms.set(c,{storage,room:new GameRoom({blockConcurrencyWhile:f=>f(),storage},env)});
  }
  return {fetch:(u,init)=>rooms.get(c).room.fetch(new Request(u,init))};
 }}};
 async function post(path,payload){
  const res=await worker.fetch(new Request('https://test.invalid'+path,{method:'POST',body:JSON.stringify(payload)}),env);
  const data=await res.json();assert.equal(res.status,200,data.error);return data;
 }
 let now=T;const original=Date.now;Date.now=()=>now;
 try{
  const a=await post('/create',{name:'H',capacity:2,...flags});
  const b=await post('/room',{code:a.code,action:'join',name:'S',...flags});
  assert.equal(b.state.tacticsReady,true);
  const act=(p,action,data={})=>post('/room',{code:a.code,token:p.token,action,...data});
  const start=await act(a,'start',{...flags,practice:true,difficulty:'hard'});
  assert.equal(start.state.balance.difficulty,'hard');
  await act(a,'sync',{loc:{...CENTER,acc:3,age:0}});await act(a,'zone');
  await act(b,'sync',{loc:{lat:CENTER.lat+.009,lon:CENTER.lon,acc:3,age:0}});
  const q=await act(b,'radar',{radius:500});assert.equal(q.state.offerUntil,T+OFFER_TIMEOUT);
  assert.equal(q.state.offer.length,0);
  now+=OFFER_TIMEOUT;
  const after=await act(a,'sync');assert.equal(after.state.hand.length,1);assert.equal(after.state.offer.length,0);
  const again=await act(a,'sync');assert.equal(again.state.hand.length,1);
 }finally{Date.now=original;}
});
