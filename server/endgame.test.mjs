import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,apply,tick,publicView,CENTER,ENDGAME_BUFFER} from './game.mjs';
const t=1000000;
function room(mode='solo'){
 const s=newRoom('Hider',t,{capacity:4,mode}),a=s.players[0];
 for(const name of ['B','C','D'])apply(s,null,'join',{name},t);
 const [_,b,c,d]=s.players;
 if(mode==='teams')apply(s,a.token,'team',{id:b.id,team:'A'},t);
 const gps=(p,meters,now,extra={})=>apply(s,p.token,'sync',{loc:{lat:CENTER.lat+meters/111195,lon:CENTER.lon,acc:5,age:0,...extra}},now);
 apply(s,a.token,'start',{hide:1,limit:5,radius:150},t);
 gps(a,0,t);
 apply(s,a.token,'zone',{},t);
 return {s,a,b,c,d,gps,now:t+60000};
}
test('search map shares seekers only, never hidden GPS or zone with seekers',()=>{
 const {s,a,b,c,d,gps,now}=room('teams');
 gps(c,500,now-1000);assert.equal(publicView(s,a,now-1000).players.find(p=>p.id===c.id).loc,null);
 tick(s,now);
 for(const p of [a,b,c,d])gps(p,500,now);
 for(const h of [a,b]){let v=publicView(s,h,now);assert.ok(v.players.find(p=>p.id===c.id).loc);assert.ok(v.players.find(p=>p.id===d.id).loc);}
 for(const q of [c,d]){let v=publicView(s,q,now);assert.equal(v.zone,null);for(const h of [a,b])assert.equal(v.players.find(p=>p.id===h.id).loc,null);assert.equal(v.proximityKnown,null);assert.equal(v.endgame,false);}
 assert.equal(publicView(s,a,now+20001).players.find(p=>p.id===c.id).loc,null);
});
test('dynamic 50 m buffer activates repeatedly and releases only when all are far',()=>{
 const {s,a,b,c,d,gps,now}=room();tick(s,now);assert.equal(ENDGAME_BUFFER,50);
 gps(b,220,now);gps(c,350,now);gps(d,350,now);
 assert.equal(s.endgame,false);assert.equal(s.proximityKnown,true);
 gps(b,199,now+1000);assert.equal(s.endgame,true);assert.equal(s.endgameSerial,1);
 gps(c,100,now+2000);gps(b,300,now+2000);assert.equal(s.endgame,true);assert.equal(s.endgameSerial,1);
 gps(c,205,now+3000);assert.equal(s.endgame,true,'uncertain boundary does not release');
 gps(c,230,now+4000);assert.equal(s.endgame,false);assert.equal(s.endgameSerial,2);
 gps(d,0,now+5000);assert.equal(s.endgame,true);assert.equal(s.endgameSerial,3);
 assert.equal(publicView(s,a,now+5000).endgameSerial,3);
 assert.equal(publicView(s,d,now+5000).endgameSerial,0);
});
test('lost, simulated, inaccurate and expired GPS cannot release an active stop',()=>{
 const {s,b,c,d,gps,now}=room();tick(s,now);
 gps(b,0,now);gps(c,300,now);gps(d,300,now);assert.equal(s.endgame,true);
 apply(s,b.token,'sync',{},now+1);assert.equal(s.endgame,true);assert.equal(s.proximityKnown,false);
 gps(b,400,now+2,{mock:true});assert.equal(s.endgame,true);
 gps(b,400,now+3,{acc:40});assert.equal(s.endgame,true);
 tick(s,now+21000);gps(b,400,now+21000);assert.equal(s.endgame,true);
 gps(c,400,now+21000);gps(d,400,now+21000);assert.equal(s.endgame,false);
});
test('fresh seeker already near at phase transition; next round resets stop',()=>{
 const {s,a,b,gps,now}=room();gps(b,10,now-1000);tick(s,now);assert.equal(s.endgame,true);
 tick(s,now+300000);apply(s,a.token,'next',{},now+300001);
 assert.equal(s.endgame,false);assert.equal(s.endgameSerial,0);assert.equal(s.proximityKnown,false);
 assert.equal(publicView(s,b,now+300001).endgame,false);
});
