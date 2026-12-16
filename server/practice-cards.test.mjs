import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,apply,publicView,CENTER,tick} from './game.mjs';
import {CATALOG} from './cards.mjs';
const t=1000000;
function ready(practice=true,compatible=true){
 const flags={cardsV2:true,investigationV1:true,practiceCardsV1:true};
 const s=newRoom('A',t,{capacity:2,...flags}),a=s.players[0],b=apply(s,null,'join',{name:'B',...flags,practiceCardsV1:compatible},t);
 apply(s,a.token,'start',{hide:1,limit:10,practice,...flags},t);
 apply(s,a.token,'sync',{loc:{...CENTER,acc:3,age:0}},t);apply(s,a.token,'zone',{},t);tick(s,t+60000);
 const now=t+60000;apply(s,b.token,'sync',{loc:{lat:CENTER.lat+.009,lon:CENTER.lon,acc:3,age:0}},now);return {s,a,b,now};
}
const card=key=>({...CATALOG.find(c=>c.key===key),id:key});
function ask(q,action='radar',args={radius:500}){apply(q.s,q.b.token,action,args,q.now);}
function choose(q){apply(q.s,q.a.token,'choose',{id:q.s.offer[0].id},q.now);}
test('compatible practice: rewards, private hand, no ordinary cooldown and sequential questions',()=>{let q=ready();assert.equal(q.s.settings.practiceCardsV1,true);ask(q);assert.equal(q.s.offer.length,2);assert.equal(q.s.cooldown,0);assert.equal(q.s.history[0].draw,2);assert.equal(publicView(q.s,q.b,q.now).offer.length,0);assert.throws(()=>ask(q));choose(q);ask(q,'scan',{radius:100});assert.equal(q.s.offer.length,4);assert.equal(q.s.offerKeep,2);choose(q);assert.throws(()=>ask(q));choose(q);assert.equal(q.s.hand.length,3);ask(q);assert.equal(q.s.cooldown,0);});
test('practice supports abilities, active curses and solving challenges',()=>{let q=ready();q.s.hand=[card('draw2'),card('radar3'),card('quiz3')];apply(q.s,q.a.token,'play',{id:'draw2'},q.now);ask(q);assert.equal(q.s.offer.length,4);choose(q);apply(q.s,q.a.token,'play',{id:'radar3'},q.now);assert.throws(()=>ask(q));ask(q,'direction',{dir:'south'});choose(q);q.now+=180001;apply(q.s,q.b.token,'sync',{loc:{lat:CENTER.lat+.009,lon:CENTER.lon,acc:3,age:0}},q.now);apply(q.s,q.a.token,'play',{id:'quiz3'},q.now);assert.throws(()=>ask(q));let c=q.s.cardChallenge;apply(q.s,q.b.token,'solveCard',{id:c.id,answer:c.answer},q.now);ask(q);assert.equal(q.s.cooldown,0);});
test('only deliberate delay curse creates cooldown in practice; normal game retains four minutes',()=>{let q=ready();q.s.hand=[card('slow')];apply(q.s,q.a.token,'play',{id:'slow'},q.now);ask(q);assert.equal(q.s.cooldown,q.now+180000);choose(q);assert.throws(()=>ask(q));q=ready(false);ask(q);assert.equal(q.s.cooldown,q.now+240000);});
test('old client safely retains reward-free practice',()=>{let q=ready(true,false);assert.equal(q.s.settings.practiceCardsV1,false);ask(q);assert.equal(q.s.offer.length,0);assert.equal(q.s.cooldown,0);ask(q);});
test('practice card bonuses score but never grant profile receipts',()=>{let q=ready();q.s.players.forEach((p,i)=>p.profile={id:'p'+i});q.s.hand=[card('nap10')];tick(q.s,q.s.searchEnd);assert.equal(q.s.scores[0].bonus,10);const n=q.s.searchEnd+1;apply(q.s,q.a.token,'next',{},n);apply(q.s,q.b.token,'sync',{loc:{...CENTER,acc:3,age:0}},n);apply(q.s,q.b.token,'zone',{},n);tick(q.s,q.s.searchEnd);assert.equal(q.s.phase,'finished');assert.equal(q.s.awards,undefined);});
