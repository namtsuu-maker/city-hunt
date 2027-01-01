import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,apply,publicView,tick,CENTER,HOST_TIMEOUT} from './game.mjs';
import worker,{GameRoom} from './worker.mjs';
const T=1000000,flags={cardsV2:true,investigationV1:true,practiceCardsV1:true,locationsV2:true,tacticsV1:true,photoV1:true,qolV1:true};
const fix={...CENTER,acc:3,age:0},away={...fix,lat:CENTER.lat+.009};
function room({practice=false,compatible=true,search=true}={}){
 const s=newRoom('Hider',T,{capacity:2,...flags}),a=s.players[0],b=apply(s,null,'join',{name:'Seeker',...flags,qolV1:compatible},T);
 assert.equal(publicView(s,a,T).qolReady,compatible);
 apply(s,a.token,'start',{...flags,practice,hide:1,limit:10},T);
 const at=T+60000;
 apply(s,a.token,'sync',{loc:fix,battery:80},T);
 if(search){apply(s,a.token,'zone',{},T);tick(s,at);apply(s,b.token,'sync',{loc:away,battery:78},at);}
 return {s,a,b,at};
}
function pause(r,now){apply(r.s,r.a.token,'pauseRound',{},now);return r.s.pause.id;}
function unpause(r,id,now){apply(r.s,r.a.token,'unpauseRound',{id},now);}
test('pause negotiation refuses old clients; hide timer stays frozen after deadline',()=>{
 const old=room({compatible:false,search:false});assert.throws(()=>pause(old,T+1000),/Pauza/);
 const r=room({search:false}),{s,a,b}=r;const p=T+20000,resume=T+120000,original=s.hideUntil;
 const id=pause(r,p);assert.equal(publicView(s,b,p).pause.id,id);assert.equal(s.hideUntil-p,40000);
 assert.equal(tick(s,resume),false);assert.equal(s.phase,'hide');
 assert.throws(()=>apply(s,a.token,'zone',{},resume),/wstrzymana/);
 apply(s,b.token,'sync',{loc:away,battery:10},resume);
 assert.equal(publicView(s,a,resume).players[1].battery,10);
 // New player cannot resume; host may finish pause with the current ID only.
 assert.throws(()=>apply(s,b.token,'unpauseRound',{id},resume),/gospodarz/);
 assert.throws(()=>unpause(r,'old-id',resume),/pauzę/);
 // Keep host connected to avoid normal host failover during our 100s test.
 // b synced after host timeout; if elected, use the actual authenticated host.
 if(s.host===b.id)apply(s,b.token,'unpauseRound',{id},resume);else unpause(r,id,resume);
 assert.equal(s.hideUntil,original+resume-p);assert.equal(s.hideUntil-resume,40000);assert.equal(s.pause,null);
});
test('pause freezes search, cooldown, effects, challenge, offer, photo and retry with stable event IDs',()=>{
 const r=room(),{s,a,b,at}=r,t=at+1000,d=75000;
 apply(s,b.token,'radar',{radius:500},at);
 s.cardLocks={radar:t+40000,expired:t-1};s.curseUntil=t+60000;s.curseReadyAt=t+65000;
 s.cardChallenge={id:'challenge',name:'Test',prompt:'1+1',options:[2,3],answer:2,until:t+30000,retryAt:t+10000};
 s.photoRequest={id:'photo',until:t+45000};s.thermo={by:b.id};
 const before={start:s.searchStart,end:s.searchEnd,cool:s.cooldown,cd:s.cooldownId,offer:s.offerUntil,offerId:s.offerId,photo:s.photoRequest.until,round:s.qolRound,curse:s.curseUntil,ready:s.curseReadyAt};
 const id=pause(r,t);assert.equal(s.thermo,null);assert.equal(publicView(s,b,t+d).endgame,false);
 assert.equal(tick(s,t+d),false);assert.equal(publicView(s,b,t+d).cardChallenge.id,'challenge');assert.equal(publicView(s,b,t+d).cardEffects.length,1);
 for(const action of ['radar','found','confirm','play','choose','skipOffer','photoAnswer','photoCancel','solveCard','practiceReset'])assert.throws(()=>apply(s,b.token,action,{},t+d),/wstrzymana/);
 apply(s,a.token,'sync',{loc:fix,battery:60},t+d);unpause(r,id,t+d);
 assert.equal(s.searchStart,before.start+d);assert.equal(s.searchEnd,before.end+d);
 assert.equal(s.cooldown,before.cool+d);assert.equal(s.cooldownId,before.cd);assert.equal(s.offerUntil,before.offer+d);assert.equal(s.offerId,before.offerId);
 assert.equal(s.photoRequest.until,before.photo+d);assert.equal(s.cardLocks.radar,t+40000+d);assert.equal(s.cardLocks.expired,t-1);
 assert.equal(s.curseUntil,before.curse+d);assert.equal(s.curseReadyAt,before.ready+d);assert.equal(s.cardChallenge.until,t+30000+d);assert.equal(s.cardChallenge.retryAt,t+10000+d);
 assert.equal(s.qolRound,before.round);assert.equal(s.lastPauseId,id);
 tick(s,s.searchEnd);assert.equal(s.phase,'between');assert.equal(s.scores[0].seconds,600);
});
test('reject old app resuming a QoL room, host migration works during pause, abort clears pause',()=>{
 const r=room(),{s,a,b,at}=r;const id=pause(r,at);
 a.profile={id:'a'};assert.throws(()=>apply(s,null,'resume',{profileLink:{id:'a'},...flags,qolV1:false},at+1000),/0.5.4/);
 const later=at+HOST_TIMEOUT+1;apply(s,b.token,'sync',{loc:away},later);assert.equal(s.host,b.id);
 // New host can resume even if the original initiator is offline.
 apply(s,b.token,'unpauseRound',{id},later);assert.equal(s.pause,null);
 apply(s,b.token,'pauseRound',{},later+1000);apply(s,b.token,'abort',{},later+1001);assert.equal(s.phase,'finished');assert.equal(s.pause,null);
});
test('battery is bounded, expires, and last GPS age is public without private coordinates',()=>{
 const {s,a,b,at}=room();apply(s,a.token,'sync',{loc:fix,battery:19},at);
 let v=publicView(s,b,at+5000).players.find(p=>p.id===a.id);
 assert.equal(v.battery,19);assert.equal(v.gpsAgeMs,5000);assert.equal(v.loc,null);assert.equal(v.gpsStatus,'ok');
 apply(s,a.token,'sync',{battery:9},at+6000);
 v=publicView(s,b,at+7000).players.find(p=>p.id===a.id);assert.equal(v.loc,null);assert.equal(v.gpsAgeMs,7000);assert.equal(v.gpsStatus,'missing');assert.equal(v.battery,9);
 assert.equal(publicView(s,b,at+67001).players.find(p=>p.id===a.id).battery,null);
 for(const invalid of [-1,101,20.5,'10',null]){
  apply(s,a.token,'sync',{battery:invalid},at+8000);
  assert.equal(publicView(s,b,at+8000).players.find(p=>p.id===a.id).battery,null);
 }
});
test('paused GPS never creates false movement and pause duration never adds to score',()=>{
 const r=room(),{s,a,b,at}=r;
 apply(s,b.token,'sync',{loc:{...fix,lat:CENTER.lat+.0001}},at+1000);
 assert.equal(s.endgame,true);
 const id=pause(r,at+2000);apply(s,a.token,'sync',{loc:{...fix,lat:CENTER.lat+.0004}},at+3000);assert.equal(publicView(s,a,at+3000).endgame,false);
 assert.equal(a.motion,undefined);
 apply(s,b.token,'sync',{loc:fix},at+32000);apply(s,a.token,'sync',{loc:fix},at+32000);
 unpause(r,id,at+32000);assert.equal(s.endgame,true);assert.equal(a.motion,undefined);
 apply(s,a.token,'sync',{loc:fix},at+33000);assert.equal(publicView(s,a,at+33000).motion,'watching');
});
function harness(){
 const rooms=new Map();
 const env={ROOMS:{idFromName:c=>c,get(c){
  if(!rooms.has(c)){
   const memory=new Map(),storage={get:async k=>structuredClone(memory.get(k)),put:async(k,v)=>memory.set(k,structuredClone(v)),delete:async k=>memory.delete(k),setAlarm:async()=>{},deleteAll:async()=>memory.clear()};
   let chain=Promise.resolve();storage.transaction=async f=>f(storage);
   rooms.set(c,{storage,room:new GameRoom({blockConcurrencyWhile:f=>{const p=chain.then(f);chain=p.catch(()=>{});return p;},storage},env)});
  }
  return {fetch:(u,init)=>rooms.get(c).room.fetch(new Request(u,init))};
 }}};
 return {rooms,async post(path,b){const r=await worker.fetch(new Request('https://test.invalid'+path,{method:'POST',body:JSON.stringify(b)}),env);return {status:r.status,...await r.json()};}};
}
test('real Worker routes negotiate pause, prevent photo upload during pause and keep request on resume',async()=>{
 const {post}=harness();
 const a=await post('/create',{name:'H',capacity:2,...flags}),act=(action,body)=>post('/room',{code:a.code,action,...body});
 const b=await act('join',{name:'S',...flags});assert.equal(b.state.qolReady,true);
 assert.equal((await act('start',{token:a.token,practice:true,...flags})).status,200);
 await act('sync',{token:a.token,loc:fix,battery:15});await act('zone',{token:a.token});await act('sync',{token:b.token,loc:away,battery:70});
 const q=await act('photoAsk',{token:b.token,kind:'ground'});assert.equal(q.status,200,q.error);
 const id=q.state.photoRequest.id,paused=await act('pauseRound',{token:b.token});assert.equal(paused.status,200);assert.equal(paused.state.pause.byId,b.state.me);
 const rejected=await post('/room/photo',{code:a.code,action:'photoAnswer',token:a.token,id,image:'bad'});assert.equal(rejected.status,400);assert.match(rejected.error,/wstrzymana/);
 const view=await act('sync',{token:b.token,battery:10,loc:away});assert.equal(view.state.pause.id,paused.state.pause.id);assert.equal(view.state.players.find(p=>p.id===b.state.me).battery,10);
 const resumed=await act('unpauseRound',{token:a.token,id:paused.state.pause.id});assert.equal(resumed.status,200);assert.equal(resumed.state.photoRequest.id,id);
 assert.equal(resumed.state.pause,null);
});

test('every authenticated player can pause; only initiator or current host can resume, without resetting a live pause',()=>{
 const s=newRoom('Host',T,{capacity:3,...flags}),a=s.players[0],b=apply(s,null,'join',{name:'B',...flags},T),c=apply(s,null,'join',{name:'C',...flags},T);
 apply(s,a.token,'start',{...flags,hide:1,limit:10},T);
 assert.throws(()=>apply(s,'fake','pauseRound',{},T+1000),/sesja/);
 apply(s,b.token,'pauseRound',{},T+1000);let q=s.pause;
 assert.equal(q.byId,b.id);assert.equal(publicView(s,c,T+1000).pause.by,'B');
 apply(s,c.token,'pauseRound',{},T+2000);assert.deepEqual(s.pause,q);
 assert.throws(()=>apply(s,c.token,'unpauseRound',{id:q.id},T+3000),/gospodarz/);
 assert.throws(()=>apply(s,b.token,'unpauseRound',{id:'wrong'},T+3000),/pauzę/);
 apply(s,b.token,'unpauseRound',{id:q.id},T+4000);assert.equal(s.pause,null);
 apply(s,c.token,'pauseRound',{},T+5000);q=s.pause;assert.equal(q.byId,c.id);
 apply(s,a.token,'unpauseRound',{id:q.id},T+6000);assert.equal(s.pause,null);
 assert.equal(s.hideUntil,T+60000+4000);
});
