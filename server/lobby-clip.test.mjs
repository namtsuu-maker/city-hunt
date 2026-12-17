import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,apply,publicView} from './game.mjs';
const t=1000000;
const events=(s,p,now=t)=>publicView(s,p,now).lobbyClips;
const join=(s,name,now=t)=>apply(s,null,'join',{name},now);
test('Yuto exact nickname, case insensitive and trimmed, triggers for every present player including joiner',()=>{
 for(const name of ['Yuto','yuto','YUTO','yUtO','  Yuto  ']){
  const s=newRoom('Host',t,{capacity:4}),a=s.players[0],b=join(s,'Other'),y=join(s,name);
  const event=events(s,a)[0];assert.ok(event.id);assert.equal(event.at,t);
  assert.deepEqual(events(s,b),[event]);assert.deepEqual(events(s,y),[event]);
  assert.deepEqual(Object.keys(event).sort(),['at','id']);
  apply(s,a.token,'sync',{},t+10);assert.deepEqual(events(s,a,t+10),[event]);
 }
});
test('other names do not trigger, including substrings and similar spellings',()=>{
 const s=newRoom('Yutoo',t,{capacity:8}),a=s.players[0];
 for(const name of ['Yu to','Yuto123','xYuto','yut','Yūto','player Yuto','Yut0'])join(s,name);
 assert.deepEqual(events(s,a),[]);
});
test('a later guest does not receive historical event; repeated Yuto joins create independent events',()=>{
 const s=newRoom('Host',t,{capacity:4}),a=s.players[0],y=join(s,'YUTO');
 const event=events(s,a)[0],b=join(s,'Later',t+5);
 assert.deepEqual(events(s,b,t+5),[]);
 apply(s,y.token,'leave',{},t+10);
 const y2=join(s,'Yuto',t+15);
 const next=events(s,a,t+15)[1];assert.notEqual(event.id,next.id);
 assert.deepEqual(events(s,b,t+15),[next]);assert.deepEqual(events(s,y2,t+15),[next]);
});
test('host nickname triggers on creation, events expire and do not enter an active round',()=>{
 const s=newRoom('Yuto',t,{capacity:2}),a=s.players[0];
 assert.equal(events(s,a).length,1);const b=join(s,'Ordinary');
 assert.deepEqual(events(s,b),[]);assert.deepEqual(events(s,a,t+120001),[]);
 apply(s,a.token,'start',{hide:1,limit:5},t+100);
 assert.deepEqual(events(s,a,t+100),[]);assert.deepEqual(s.lobbyClips,[]);
 assert.throws(()=>join(s,'Yuto',t+101));assert.deepEqual(events(s,b,t+101),[]);
});
test('full lobby rejects Yuto without creating an event',()=>{
 const s=newRoom('Host',t,{capacity:2}),a=s.players[0];join(s,'Other');assert.throws(()=>join(s,'Yuto'));
 assert.deepEqual(events(s,a),[]);
});
