import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../android/app/src/main/assets/index.html',import.meta.url),'utf8'),js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function setup(){
 const els={},calls=[];
 const el=id=>els[id]??={dataset:{},children:[],textContent:'',querySelectorAll(sel){return sel==='[data-qol-gps]'?this.gps||[]:this.battery||[];}};
 const ctx={el,$:el,txt:(id,value)=>{el(id).textContent=value;},show:(id,value)=>{el(id).hidden=!value;},send:(action,args)=>calls.push([action,args]),confirm:()=>true,S:{settings:{qolV1:true},phase:'hide',host:true,me:'a',round:1,hideUntil:100000,players:[]},snap:{code:'ABCD1234',syncAge:0,network:'online'}};
 const cut=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)));
 runInNewContext(cut('function validLink()','function remoteFix(')+cut('function gpsAgeInfo(','function myFix(')+cut('function togglePause(','function update(raw)'),ctx);
 return {ctx,els,calls,run:c=>runInNewContext(c,ctx)};
}
test('every player can pause; only initiator or host sees resume, and all gameplay panels freeze',()=>{
 const {ctx,els,calls,run}=setup();
 run('qolDraw(45000)');assert.equal(els.pauseBar.hidden,false);assert.equal(els.pauseButton.textContent,'Wstrzymaj');
 assert.equal(els.hideFinalBar.hidden,false);assert.match(els.hideFinalTime.textContent,/55 s/);
 run('togglePause()');assert.equal(calls.at(-1)[0],'pauseRound');
 ctx.S.pause={id:'pause-1',at:45000,by:'B',byId:'b'};run('qolDraw(150000)');
 assert.equal(els.hideFinalBar.hidden,true);assert.equal(els.timer.dataset.paused,'true');assert.equal(els.seekPanel.inert,true);assert.equal(els.cardsPanel.inert,true);assert.equal(els.confirmFound.inert,true);
 run('togglePause()');assert.equal(calls.at(-1)[0],'unpauseRound');assert.equal(calls.at(-1)[1].id,'pause-1');
 ctx.S.host=false;run('qolDraw(150000)');assert.equal(els.pauseBar.hidden,false);assert.equal(els.pauseButton.hidden,true);assert.match(els.pauseDetail.textContent,/Pauza: B/);const count=calls.length;run('togglePause()');assert.equal(calls.length,count);
 ctx.S.me='b';run('qolDraw(150000)');assert.equal(els.pauseButton.hidden,false);assert.equal(els.pauseButton.textContent,'Wznów grę');run('togglePause()');assert.equal(calls.at(-1)[0],'unpauseRound');assert.match(els.pauseDetail.textContent,/Pauza: Ty/);
 ctx.S.pause=null;ctx.S.hideUntil=204000;run('qolDraw(150000)');assert.equal(els.pauseBar.hidden,false);assert.equal(els.cardsPanel.inert,false);assert.match(els.hideFinalTime.textContent,/54 s/);run('togglePause()');assert.equal(calls.at(-1)[0],'pauseRound');
});
test('freshness advances even without visible coordinates, battery warns at thresholds and clears on disconnect',()=>{
 const {ctx,els,run}=setup();
 const gps={dataset:{qolGps:'h'}},battery={dataset:{qolBattery:'h'}};
 ctx.S.me='s';ctx.S.players=[{id:'h',name:'Hider',gpsStatus:'ok',gpsAgeMs:12000,battery:19,loc:null}];
 run('el("players").gps=[];el("players").battery=[]');els.players.gps=[gps];els.players.battery=[battery];
 run('qolDraw(50000)');assert.match(gps.textContent,/12 s temu/);assert.equal(gps.dataset.quality,'ok');assert.equal(els.batteryBar.hidden,false);assert.match(els.batteryNames.textContent,/Hider — 19%/);
 ctx.snap.syncAge=9000;ctx.S.players[0].battery=9;run('qolDraw(59000)');assert.match(gps.textContent,/21 s temu · nieaktualny/);assert.equal(els.batteryBar.dataset.critical,'true');
 ctx.snap.syncAge=21000;run('qolDraw(71000)');assert.equal(gps.dataset.quality,'unknown');assert.equal(els.batteryBar.hidden,true);assert.match(battery.textContent,/brak danych/);
 ctx.S.phase='between';run('qolDraw(71000)');assert.equal(els.hideFinalBar.hidden,true);assert.equal(els.pauseBar.hidden,true);
});
test('legacy clients keep controls and never see unavailable pause; round timers use fixed game time',()=>{
 const {ctx,els,run}=setup();ctx.S.settings.qolV1=false;run('qolDraw(45000)');assert.equal(els.pauseBar.hidden,true);assert.equal(els.hideFinalBar.hidden,true);assert.equal(els.cardsPanel.inert,false);
 assert.match(js,/serverNow=S.pause\?\.at\?\?realNow/);
 assert.match(js,/photoDraw\(serverNow\);qolDraw\(realNow\)/);
 assert.match(html,/qolV1:true,difficulty/);
});
