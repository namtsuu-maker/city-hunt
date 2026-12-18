import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,apply,publicView,tick,CENTER,HOST_TIMEOUT,PRESENCE_FRESH} from './game.mjs';
import worker,{GameRoom} from './worker.mjs';
import {profileId} from './profile.mjs';
const T=1000000;
function room(mode='solo'){
 const s=newRoom('Host',T,{capacity:3,mode,profileLink:{id:'host',avatar:'cat'}});
 const a=s.players[0],b=apply(s,null,'join',{name:'B'},T),c=apply(s,null,'join',{name:'C'},T);
 return {s,a,b,c};
}
function sync(s,p,t,loc){return apply(s,p.token,'sync',loc?{loc}:{},t);}
test('presence is independent of GPS and only authenticated requests update it',()=>{
 const {s,a,b}=room();let now=T+PRESENCE_FRESH+1;
 assert.equal(publicView(s,b,now).players[0].presence,'waiting');
 assert.throws(()=>apply(s,'fake','sync',{},now),/sesja/);
 assert.equal(a.lastSeen,T);
 sync(s,b,now);
 assert.equal(publicView(s,a,now).players[1].presence,'online');
 assert.equal(publicView(s,a,now).players[1].loc,null);
 assert.equal(publicView(s,a,T+HOST_TIMEOUT).players[0].presence,'offline');
 assert.ok(!JSON.stringify(publicView(s,b,now)).includes(a.token));
});
test('host timeout gives control to first connected participant without changing teams or order',()=>{
 const {s,a,b,c}=room('teams'),order=s.players.map(p=>[p.id,p.team]);
 sync(s,c,T+HOST_TIMEOUT-1);assert.equal(s.host,a.id);
 sync(s,b,T+HOST_TIMEOUT);assert.equal(s.host,b.id);
 assert.deepEqual(s.players.map(p=>[p.id,p.team]),order);
 assert.equal(publicView(s,c,T+HOST_TIMEOUT).hostId,b.id);
 assert.equal(s.hostChange.reason,'offline');
 sync(s,a,T+HOST_TIMEOUT+100);assert.equal(s.host,b.id);
 assert.throws(()=>apply(s,a.token,'team',{id:c.id,team:'A'},T+HOST_TIMEOUT+100),/gospodarz/);
 apply(s,b.token,'team',{id:c.id,team:'A'},T+HOST_TIMEOUT+200);
 assert.equal(c.team,'A');
});
test('no election if original host reconnects first, no role switch while host is online',()=>{
 const {s,a,b}=room();sync(s,a,T+HOST_TIMEOUT+100);
 sync(s,b,T+HOST_TIMEOUT+101);assert.equal(s.host,a.id);
 assert.equal(s.hostChange,undefined);
});
test('live round host transfer preserves zone, role, timers, cards and score',()=>{
 const {s,a,b}=room();apply(s,a.token,'start',{practice:true,hide:1,limit:10},T);
 sync(s,a,T,{...CENTER,age:0,acc:5});apply(s,a.token,'zone',{},T);
 const match=s.matchId,zone=structuredClone(s.zone),deadline=s.searchEnd;
 const card={id:'bonus',type:'bonus',name:'+5 min',value:5};s.hand.push(card);
 sync(s,b,T+HOST_TIMEOUT+1);
 assert.equal(s.host,b.id);assert.equal(s.matchId,match);assert.deepEqual(s.zone,zone);
 assert.equal(s.searchEnd,deadline);assert.equal(s.phase,'search');
 assert.deepEqual(s.hand,[card]);assert.equal(publicView(s,a,T+HOST_TIMEOUT+1).role,'hider');
 assert.equal(publicView(s,b,T+HOST_TIMEOUT+1).role,'seeker');
 assert.equal(publicView(s,b,T+HOST_TIMEOUT+1).zone,null);
 tick(s,deadline);assert.equal(s.phase,'between');assert.equal(s.scores[0].bonus,5);
 sync(s,b,deadline);apply(s,b.token,'next',{},deadline);assert.equal(s.phase,'hide');assert.equal(s.round,1);
});
test('legacy rooms start with a full grace period, then allow migration',()=>{
 const {s,a,b,c}=room();delete s.presenceSince;for(const p of s.players)delete p.lastSeen;
 const n=T+100*HOST_TIMEOUT;sync(s,b,n);assert.equal(s.host,a.id);assert.equal(publicView(s,b,n).players[0].presence,'unknown');
 sync(s,c,n+HOST_TIMEOUT-1);assert.equal(s.host,a.id);
 sync(s,b,n+HOST_TIMEOUT);assert.equal(s.host,b.id);
});
test('explicit host leave selects a connected player; finished leave cannot be resumed',()=>{
 const {s,a,b,c}=room();sync(s,c,T+50000);
 apply(s,a.token,'leave',{},T+50000);assert.equal(s.host,c.id);assert.equal(s.hostChange.reason,'left');
 const r=room();apply(r.s,r.a.token,'abort',{},T+1);apply(r.s,r.a.token,'leave',{},T+2);
 assert.throws(()=>apply(r.s,null,'resume',{profileLink:{id:'host'}},T+3),/nie należy/);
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
test('worker recovery authenticates profile, preserves room state, and revokes old token',async()=>{
 const {rooms,post}=harness();
 const key='d'.repeat(64),other='e'.repeat(64);
 assert.equal((await post('/profile',{op:'create',key,name:'Actual'})).status,200);
 assert.equal((await post('/profile',{op:'create',key:other,name:'Outsider'})).status,200);
 const a=await post('/create',{name:'Alias',capacity:2,profileKey:key});
 const b=await post('/room',{code:a.code,action:'join',name:'B'});
 const act=(action,body={})=>post('/room',{code:a.code,action,...body});
 assert.equal((await act('start',{token:a.token,practice:true})).status,200);
 await act('sync',{token:a.token,loc:{...CENTER,acc:5,age:0}});
 const before=await act('zone',{token:a.token});
 assert.equal(before.state.phase,'search');
 assert.equal((await act('resume',{profileLink:{id:await profileId(key)}})).status,400);
 assert.equal((await act('resume',{profileKey:other,token:a.token})).status,400);
 assert.equal((await act('resume',{profileKey:'bad'})).status,400);
 assert.equal((await act('join',{profileKey:key,name:'Alias'})).status,400);
 const saved=await rooms.get(a.code).storage.get('game');
 const recovered=await act('resume',{profileKey:key,name:'Fake alias'});
 assert.equal(recovered.status,200);assert.notEqual(recovered.token,a.token);
 assert.equal(recovered.state.me,a.state.me);assert.equal(recovered.state.role,'hider');
 assert.equal(recovered.state.players.length,2);assert.equal(recovered.state.players[0].name,'Alias');
 assert.deepEqual(recovered.state.zone,before.state.zone);assert.equal(recovered.state.searchStart,before.state.searchStart);
 assert.equal(recovered.state.players[0].loc,null);
 assert.ok(!JSON.stringify(recovered).includes(key));
 assert.ok(!JSON.stringify(recovered).includes(await profileId(key)));
 assert.equal((await rooms.get(a.code).storage.get('game')).matchId,saved.matchId);
 const old=await act('sync',{token:a.token});assert.equal(old.status,401);assert.equal(old.errorCode,'SESSION_INVALID');
 const current=await act('sync',{token:recovered.token});assert.equal(current.status,200);
 const seeker=await act('sync',{token:b.token});assert.equal(seeker.state.zone,null);
 assert.ok(!JSON.stringify(seeker).includes(recovered.token));
});
test('worker returns definitive room errors and restores a saved guest session without GPS',async()=>{
 const {post}=harness();const a=await post('/create',{name:'Host',capacity:2});
 const b=await post('/room',{code:a.code,action:'join',name:'Guest'});
 const again=await post('/room',{code:a.code,token:b.token,action:'sync'});
 assert.equal(again.status,200);assert.equal(again.state.me,b.state.me);assert.equal(again.state.players.length,2);
 assert.equal(again.state.players.find(p=>p.id===b.state.me).presence,'online');
 assert.equal(again.state.players.find(p=>p.id===b.state.me).loc,null);
 const missing=await post('/room',{code:'ABCDEF01',action:'sync',token:b.token});
 assert.equal(missing.status,404);assert.equal(missing.errorCode,'ROOM_GONE');
});
