import {test} from 'node:test';import assert from 'node:assert/strict';import {newRoom,apply,tick,publicView,CENTER,distance} from './game.mjs';
const t=1000000;
function ready(){let s=newRoom('A',t),a=s.players[0];for(let n of ['B','C','D'])apply(s,null,'join',{name:n},t);let b=s.players[1];apply(s,a.token,'start',{hide:1,limit:5,radius:150},t);let gps=(p,lat,lon,at)=>apply(s,p.token,'sync',{loc:{lat,lon,acc:5,age:0}},at);gps(a,CENTER.lat,CENTER.lon,t+500);apply(s,a.token,'zone',{},t+1000);tick(s,t+60000);gps(b,CENTER.lat+0.009,CENTER.lon,t+60000);return {s,a,b,gps,now:t+60000};}
test('four players, private coordinates and card selection',()=>{let {s,a,b,now}=ready();let v=publicView(s,b,now);assert.equal(v.zone,null);assert.equal(v.players[0].loc,null);assert.equal(v.hand.length,0);assert.ok(publicView(s,a,now).zone);apply(s,b.token,'radar',{radius:500},now);assert.equal(s.history[0].answer,false);assert.equal(s.offer.length,2);assert.equal(publicView(s,b,now).offer.length,0);apply(s,a.token,'choose',{id:s.offer[0].id},now);assert.equal(s.hand.length,1);assert.throws(()=>apply(s,b.token,'radar',{radius:1500},now+1000));});
test('uncertain radar rejected and spoof flag ignored',()=>{let {s,b,gps,now}=ready();gps(b,CENTER.lat+500/111195,CENTER.lon,now);assert.throws(()=>apply(s,b.token,'radar',{radius:500},now),/niepewny/);apply(s,b.token,'sync',{loc:{lat:CENTER.lat,lon:CENTER.lon,acc:5,age:0,mock:true}},now);assert.equal(b.loc,null);});
test('endgame and found requires confirmation, next role rotates',()=>{let {s,a,b,gps,now}=ready();gps(b,CENTER.lat,CENTER.lon,now);assert.equal(s.endgame,true);apply(s,b.token,'found',{},now);assert.equal(s.phase,'search');apply(s,a.token,'confirm',{},now+60000);assert.equal(s.phase,'between');assert.equal(s.scores[0].seconds,60);apply(s,a.token,'next',{},now+61000);assert.equal(publicView(s,b,now+61000).role,'hider');assert.equal(s.zone,null);});
test('thermometer and expiry',()=>{let {s,b,gps,now}=ready();apply(s,b.token,'thermoStart',{},now);gps(b,CENTER.lat+0.005,CENTER.lon,now+10000);apply(s,b.token,'thermoEnd',{},now+10000);assert.equal(s.history[0].answer,true);tick(s,now+300000);assert.equal(s.phase,'between');assert.equal(s.scores[0].seconds,300);});
test('unauthorized and excess players',()=>{let {s,b,now}=ready();assert.throws(()=>apply(s,'bad','sync',{},now));assert.throws(()=>apply(s,b.token,'abort',{},now));assert.throws(()=>apply(s,null,'join',{name:'E'},now));});

test('variable player limits, team assignment, shared zone and two rounds',()=>{
 let s=newRoom('A',t,{capacity:4,mode:'teams'}),a=s.players[0];for(let n of ['B','C','D'])apply(s,null,'join',{name:n},t);let [_,b,c,d]=s.players;
 assert.throws(()=>apply(s,null,'join',{name:'E'},t));assert.throws(()=>apply(s,b.token,'team',{id:c.id,team:'A'},t));apply(s,a.token,'team',{id:b.id,team:'A'},t);
 apply(s,a.token,'start',{hide:1,limit:5},t);assert.equal(publicView(s,b,t).role,'hider');assert.equal(publicView(s,c,t).role,'seeker');assert.equal(publicView(s,c,t).totalRounds,2);
 for(let p of [a,b])apply(s,p.token,'sync',{loc:{...CENTER,acc:5,age:0}},t);assert.throws(()=>apply(s,b.token,'zone',{},t));apply(s,a.token,'zone',{},t);tick(s,t+60000);
 for(let p of [a,b,c])apply(s,p.token,'sync',{loc:{...CENTER,acc:5,age:0}},t+60000);const v=publicView(s,c,t+60000);assert.equal(v.zone,null);assert.equal(v.players.find(p=>p.id===a.id).loc,null);assert.equal(v.players.find(p=>p.id===b.id).loc,null);
 apply(s,c.token,'found',{},t+60000);apply(s,a.token,'confirm',{},t+60001);assert.equal(s.phase,'search');apply(s,b.token,'confirm',{},t+60002);assert.equal(s.phase,'between');apply(s,a.token,'next',{},t+60003);assert.equal(publicView(s,c,t+60003).role,'hider');assert.equal(publicView(s,a,t+60003).role,'seeker');
});
test('two-player solo, exact capacity and finish after two rounds',()=>{
 let s=newRoom('A',t,{capacity:2}),a=s.players[0];assert.throws(()=>apply(s,a.token,'start',{},t));apply(s,null,'join',{name:'B'},t);assert.throws(()=>apply(s,null,'join',{name:'C'},t));apply(s,a.token,'start',{hide:1,limit:5},t);for(let r=0;r<2;r++){let p=s.players[r],now=t+r*400000;apply(s,p.token,'sync',{loc:{...CENTER,acc:5,age:0}},now);apply(s,p.token,'zone',{},now);tick(s,now+60000);tick(s,now+360000);if(r===0)apply(s,a.token,'next',{},t+400000);}assert.equal(s.phase,'finished');assert.equal(s.scores.length,2);
});
test('reject empty team at start',()=>{let s=newRoom('A',t,{capacity:2,mode:'teams'}),a=s.players[0],b=apply(s,null,'join',{name:'B'},t);apply(s,a.token,'team',{id:b.id,team:'A'},t);assert.throws(()=>apply(s,a.token,'start',{},t),/Obie drużyny/);});

test('worker create, join normalized code, lobby sync without GPS and missing room',async()=>{
 const {default:worker,GameRoom}=await import('./worker.mjs');let rooms=new Map();const env={ROOMS:{idFromName:c=>c,get(c){if(!rooms.has(c)){let data=new Map();rooms.set(c,new GameRoom({blockConcurrencyWhile:f=>f(),storage:{get:async k=>structuredClone(data.get(k)),put:async(k,v)=>data.set(k,structuredClone(v)),setAlarm:async()=>{},deleteAll:async()=>data.clear()}}));}return {fetch:(u,init)=>rooms.get(c).fetch(new Request(u,init))};}}};
 const post=(path,b)=>worker.fetch(new Request('https://test.invalid'+path,{method:'POST',body:JSON.stringify(b)}),env);
 let r=await post('/create',{name:'A',capacity:3,mode:'teams'});assert.equal(r.status,200);let a=await r.json();let code=a.code.toLowerCase().replace(/(.{4})/,'$1-');r=await post('/room',{action:'join',code,name:'B'});assert.equal(r.status,200);let b=await r.json();assert.equal(b.code,a.code);assert.equal(b.state.players.length,2);r=await post('/room',{action:'sync',code:a.code,token:a.token});assert.equal(r.status,200);let state=(await r.json()).state;assert.equal(state.players.length,2);assert.equal(state.players[1].loc,null);r=await post('/room',{action:'join',code:'00000000',name:'C'});assert.equal(r.status,404);
});


test('lobby test question, reply and role authorization without GPS',()=>{
 let s=newRoom('Hider',t,{capacity:2,mode:'teams'}),a=s.players[0],b=apply(s,null,'join',{name:'Seeker'},t);
 assert.equal(publicView(s,a,t).testRole,'hider');assert.equal(publicView(s,b,t).testRole,'seeker');
 assert.throws(()=>apply(s,a.token,'testAsk',{},t));
 apply(s,b.token,'testAsk',{},t);let q=publicView(s,a,t).testQuestion;assert.equal(q.by,'Seeker');assert.equal(q.answer,null);
 assert.throws(()=>apply(s,b.token,'testAsk',{},t));assert.throws(()=>apply(s,b.token,'testAnswer',{id:q.id,answer:true},t));
 assert.throws(()=>apply(s,a.token,'testAnswer',{id:'wrong',answer:true},t));
 apply(s,a.token,'testAnswer',{id:q.id,answer:true},t);assert.equal(publicView(s,b,t).testQuestion.answer,true);
 assert.equal(s.history.length,0);assert.equal(s.hand.length,0);assert.equal(s.cooldown,0);assert.equal(s.phase,'lobby');
 apply(s,b.token,'testAsk',{},t);q=s.testQuestion;apply(s,a.token,'testAnswer',{id:q.id,answer:false},t);assert.equal(publicView(s,b,t).testQuestion.answer,false);
 apply(s,b.token,'testAsk',{},t);apply(s,a.token,'start',{hide:1,limit:5},t);assert.equal(publicView(s,a,t).testQuestion,null);assert.throws(()=>apply(s,b.token,'testAsk',{},t));
});
test('solo lobby test question and cleanup on team change or leave',()=>{
 let s=newRoom('A',t,{capacity:2}),a=s.players[0],b=apply(s,null,'join',{name:'B'},t);
 apply(s,b.token,'testAsk',{},t);apply(s,a.token,'testAnswer',{id:s.testQuestion.id,answer:false},t);assert.equal(publicView(s,b,t).testQuestion.answer,false);
 apply(s,b.token,'leave',{},t);assert.equal(publicView(s,a,t).testQuestion,null);
 s=newRoom('A',t,{capacity:2,mode:'teams'});a=s.players[0];b=apply(s,null,'join',{name:'B'},t);apply(s,b.token,'testAsk',{},t);apply(s,a.token,'team',{id:b.id,team:'A'},t);assert.equal(s.testQuestion,null);
});

 test('practice uses real GPS, instant search, repeated questions and reset without cards',()=>{
 let s=newRoom('Hider',t,{capacity:2,mode:'teams'}),a=s.players[0],b=apply(s,null,'join',{name:'Seeker'},t);
 apply(s,a.token,'start',{practice:true,hide:25,limit:5},t);assert.equal(s.phase,'hide');assert.throws(()=>apply(s,a.token,'zone',{},t));
 apply(s,a.token,'sync',{loc:{...CENTER,acc:5,age:0}},t);apply(s,a.token,'zone',{},t+1);assert.equal(s.phase,'search');
 apply(s,b.token,'sync',{loc:{lat:CENTER.lat+0.009,lon:CENTER.lon,acc:5,age:0}},t+2);
 apply(s,b.token,'radar',{radius:500},t+2);apply(s,b.token,'radar',{radius:1500},t+2);apply(s,b.token,'direction',{dir:'south'},t+2);
 assert.deepEqual(s.history.map(q=>q.answer),[false,true,true]);assert.equal(s.offer.length,0);assert.equal(s.cooldown,0);assert.equal(publicView(s,b,t+2).zone,null);
 apply(s,b.token,'thermoStart',{},t+2);apply(s,b.token,'sync',{loc:{lat:CENTER.lat+0.005,lon:CENTER.lon,acc:5,age:0}},t+3);apply(s,b.token,'thermoEnd',{},t+3);assert.equal(s.history[3].answer,true);
 assert.throws(()=>apply(s,a.token,'practiceReset',{},t+3));apply(s,b.token,'practiceReset',{},t+3);assert.equal(s.history.length,0);
 });
 test('normal game cannot clear exclusions',()=>{let {s,b,now}=ready();assert.throws(()=>apply(s,b.token,'practiceReset',{},now));});
