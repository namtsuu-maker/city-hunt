import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,apply,publicView,CENTER,tick} from './game.mjs';
function setup(){
 const s=newRoom('H1',100000,{capacity:4,mode:'teams'}),a=s.players[0];
 for(const name of ['H2','B','C'])apply(s,null,'join',{name},100000);
 const [,h,b,c]=s.players;
 apply(s,a.token,'team',{id:h.id,team:'A'},100000);
 apply(s,a.token,'start',{hide:1,limit:10,radius:150},100000);
 const gps=(p,m,t,extra={})=>apply(s,p.token,'sync',{loc:{...CENTER,lat:CENTER.lat+m/111195,acc:5,age:0,...extra}},160000+t);
 const view=(p,t)=>JSON.parse(JSON.stringify(publicView(s,p,160000+t)));
 gps(a,0,-58000);apply(s,a.token,'zone',{},103000);
 tick(s,160000);gps(c,400,0);gps(b,195,0);gps(a,0,100);gps(h,20,100);
 return {s,a,h,b,c,gps,view};
}
test('movement is confirmed by two distinct precise fixes and private to each hider',()=>{
 const {s,a,h,b,gps,view}=setup();
 assert.equal(view(a,100).motion,'watching');
 gps(a,35,5000);assert.equal(view(a,5000).motion,'watching');
 gps(a,35,9000,{age:4000});assert.equal(view(a,9000).motion,'watching');
 gps(a,36,9500);assert.equal(view(a,9500).motion,'moved');
 assert.equal(view(h,9500).motion,'watching');
 const u=view(b,9500);assert.equal(u.motion,undefined);assert.equal(u.zone,null);
 assert.equal(u.players[0].loc,null);assert.equal(u.players[0].gpsStatus,'ok');
 assert.ok(!JSON.stringify(u).includes('anchor'));assert.ok(!JSON.stringify(u).includes('candidate'));
 assert.equal(s.scores.length,0);assert.equal(s.phase,'search');
 gps(a,2,13000);assert.equal(view(a,13000).motion,'watching');
});
test('drift, weak fixes, a single jump, and simulated readings cannot confirm movement',()=>{
 const {a,gps,view}=setup();
 gps(a,17,4100);gps(a,15,8200);gps(a,50,12300);gps(a,0,16400);
 assert.equal(view(a,16400).motion,'watching');
 gps(a,30,21000,{acc:19});assert.equal(view(a,21000).motion,'waiting');
 gps(a,40,26000,{mock:true});assert.equal(view(a,26000).motion,'waiting');
 gps(a,30,31000);assert.equal(view(a,31000).motion,'watching');
});
test('loss of GPS keeps stop active, release and new stop reset reference, end clears all',()=>{
 const {s,a,h,b,c,gps,view}=setup();
 gps(a,44,4100);gps(a,45,8300);assert.equal(view(a,8300).motion,'moved');
 gps(b,400,24000);assert.equal(view(a,24000).endgame,true);
 assert.equal(view(a,24000).players[3].gpsStatus,'stale');
 gps(c,350,24001);assert.equal(view(a,24001).endgame,false);
 assert.equal(view(a,24001).motion,undefined);assert.equal(a.motion,undefined);
 gps(b,0,25000);gps(a,80,25100,{age:2000});assert.equal(view(a,25100).motion,'waiting');
 gps(a,80,25500);assert.equal(view(a,25500).motion,'watching');
 apply(s,a.token,'abort',{},186000);
 assert.ok(s.players.every(x=>!x.loc&&!x.motion));assert.equal(view(h,26000).players[0].gpsStatus,undefined);
});
test('status reports missing, weak, fresh, expired and restored GPS without sharing hider locations',()=>{
 const {s,a,b,c,gps,view}=setup();
 const status=t=>view(b,t).players[0].gpsStatus;
 apply(s,a.token,'sync',{},160500);assert.equal(status(500),'missing');
 gps(a,0,1000,{acc:26});assert.equal(status(1000),'weak');
 gps(a,0,1500);assert.equal(status(21500),'ok');assert.equal(status(21501),'stale');
 gps(a,0,22000);assert.equal(status(22000),'ok');assert.equal(view(b,22000).players[0].loc,null);
 gps(c,350,23000,{acc:26});assert.equal(view(a,23000).players[3].loc,null);
});
test('worker integration: practice mode, endgame alert, movement and GPS recovery after lost sync',async()=>{
 const {default:worker,GameRoom}=await import('./worker.mjs');
 const rooms=new Map();
 const env={ROOMS:{idFromName:c=>c,get(c){
  if(!rooms.has(c)){
   const memory=new Map();
   const storage={get:async k=>structuredClone(memory.get(k)),put:async(k,v)=>memory.set(k,structuredClone(v)),setAlarm:async()=>{}};
   rooms.set(c,new GameRoom({blockConcurrencyWhile:f=>f(),storage},env));
  }
  return {fetch:(u,init)=>rooms.get(c).fetch(new Request(u,init))};
 }}};
 async function post(path,payload){
  const res=await worker.fetch(new Request('https://test.invalid'+path,{method:'POST',body:JSON.stringify(payload)}),env);
  const data=await res.json();assert.equal(res.status,200,data.error);return data;
 }
 let t=1000000;const saved=Date.now;Date.now=()=>t;
 try{
  const a=await post('/create',{name:'H',capacity:2});
  const b=await post('/room',{name:'B',action:'join',code:a.code});
  const act=async(p,action,other={})=>(await post('/room',{code:a.code,token:p.token,action,...other})).state;
  const sync=(p,m)=>act(p,'sync',m==null?{}:{loc:{...CENTER,lat:CENTER.lat+m/111195,acc:5,age:0}});
  await act(a,'start',{practice:true,radius:150});
  await sync(a,0);await act(a,'zone');await sync(b,180);
  let u=await sync(a,0);assert.ok(u.endgame);assert.equal(u.motion,'watching');
  t+=5000;await sync(a,45);t+=5000;u=await sync(a,46);assert.equal(u.motion,'moved');
  const v=await sync(b,null);assert.equal(v.zone,null);assert.equal(v.motion,undefined);assert.equal(v.players[0].loc,null);
  u=await sync(a,46);assert.equal(u.players[1].gpsStatus,'missing');assert.equal(u.endgame,true);
  await sync(b,300);u=await sync(a,46);assert.equal(u.endgame,false);assert.equal(u.motion,undefined);
 }finally{Date.now=saved;}
});
