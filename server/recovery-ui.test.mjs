import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../android/app/src/main/assets/index.html',import.meta.url),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function setup(){
 const els={},el=id=>els[id]??={textContent:'',dataset:{},children:[],classList:{toggle:(k,on)=>{els[id][k]=on;}},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]}};
 const calls=[];
 const ctx={el,show:(id,v)=>{el(id).hidden=!v;},txt:(id,v)=>el(id).textContent=v,$:el,val:id=>el(id).value||'',make:(tag,t,k)=>({tag,textContent:t,k,dataset:{},children:[],append(...nodes){this.children.push(...nodes)}}),profileArt:()=>({}),send:(a,b)=>calls.push([a,b]),confirm:()=>true,alert:msg=>calls.push(['alert',msg]),Native:{reset:()=>calls.push(['reset'])},S:{},snap:{}};
 const section=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)));
 runInNewContext(section('function resumeRoom(', 'function resetLocalSession(')+section('function resetLocalSession(', '\n}',)+ '\n}',ctx);
 runInNewContext(section('function presenceLabel(', '\nconst navItems=')+section('function drawConnection(', '\nconst invPoints='),ctx);
 return {els,ctx,calls,run:(code)=>runInNewContext(code,ctx)};
}
test('connection diagnostics distinguish recovery, offline and invalid session',()=>{
 const {els,ctx,run}=setup();
 ctx.snap={code:'ABCD1234',syncAge:-1,network:'online',profile:{hasKey:true,official:true},trackingWanted:true};
 run('drawConnection()');assert.equal(els.connectionTitle.textContent,'Synchronizacja…');
 ctx.snap.network='offline';run('drawConnection()');assert.equal(els.connectionTitle.textContent,'Brak internetu');assert.equal(els.diagNetwork.textContent,'Brak połączenia');assert.equal(els.recoverSession.hidden,true);
 ctx.snap.sessionInvalid=true;ctx.snap.network='online';run('drawConnection()');assert.equal(els.recoverSession.hidden,false);
 ctx.snap.sessionInvalid=false;ctx.snap.syncAge=0;ctx.snap.tracking=true;ctx.snap.gps={age:500,acc:8};run('drawConnection()');
 assert.equal(els.connectionTitle.textContent,'Połączono');assert.match(els.diagGps.textContent,/±8 m/);assert.equal(els.recoverSession.hidden,true);
});
test('host and presence labels follow state, stale snapshots become unknown',()=>{
 const {els,ctx,run}=setup();ctx.snap={syncAge:0,network:'online'};
 ctx.S={me:'b',hostId:'b',host:true,now:100,players:[{id:'a',name:'A',presence:'offline'},{id:'b',name:'B',presence:'online'}],hostChange:{host:'b',at:100,reason:'offline'}};
 run('drawProfilePlayers();drawHostStatus()');
 assert.match(els.hostName.textContent,/B \(Ty\)/);assert.match(els.hostChangeText.textContent,/Przekazano/);
 assert.equal(els.players.children[0].children[0].children[1].dataset.status,'offline');
 assert.match(els.players.children[1].children[0].children[0].textContent,/Host/);
 ctx.snap.syncAge=21000;run('drawProfilePlayers()');assert.equal(els.players.children[0].children[0].children[1].dataset.status,'unknown');
});
test('profile recovery uses only valid room code; reset retains code for reentry',()=>{
 const {els,ctx,run,calls}=setup();
 ctx.snap={code:'ABCD1234',url:'https://test.invalid'};
 run('resumeRoom(true)');assert.equal(calls[0][0],'resume');assert.equal(calls[0][1].code,'ABCD1234');
 run('resetLocalSession()');assert.equal(els.codeInput.value,'ABCD1234');assert.equal(calls[1][0],'reset');
 els.codeInput.value='wrong';run('resumeRoom(false)');assert.equal(calls[2][0],'alert');
});
