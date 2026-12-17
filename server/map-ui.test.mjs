import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {newRoom,apply,publicView,tick,CENTER} from './game.mjs';
const html=readFileSync(new URL('../android/app/src/main/assets/index.html',import.meta.url),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const line=start=>js.split('\n').find(l=>l.startsWith(start));
class Node {
 constructor(){this.style={setProperty(k,v){this[k]=v;}};this.dataset={};this.children=[];this.classList={toggle:(k,on)=>{this[k]=on;}};this.clientWidth=312;this.clientHeight=380;}
 append(...nodes){for(const x of nodes){x.remove();this.children.push(x);x.parent=this;}}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 setAttribute(k,v){this[k]=v;}
 scrollIntoView(){}
}
function setup(){
 const els={},getElementById=id=>els[id]??=new Node();
 const document={getElementById,createElement:()=>new Node(),createElementNS:()=>new Node()};
 const ctx={document,bunEnabled:()=>true,bunMask:()=>{},exclusionPath:()=>'',prefs:{marker:'#315566',players:{}}};
 const code=['const $=','const time=','function make(','const colorOK=','const artWrap=','const catArt=','const cutePacks=','function markerFor(','const profileOptions=','function profileArt(','function merc(','function drawMap('].map(line).join('\n')+'\n'+js.slice(js.indexOf('let endgameSeen='),js.indexOf('function update(raw)'));
 runInNewContext(code,ctx);
 const s=newRoom('Hider',0,{capacity:3}),a=s.players[0];
 const b=apply(s,null,'join',{name:'B',profileLink:{id:'b',avatar:'cat',frame:'plain'}},0);
 const c=apply(s,null,'join',{name:'C'},0);
 apply(s,a.token,'start',{hide:1,limit:10,radius:150},0);
 function fix(p,m,t){apply(s,p.token,'sync',{loc:{...CENTER,lat:CENTER.lat+m/111195,acc:5,age:0}},60000+t);}
 fix(a,0,-58000);apply(s,a.token,'zone',{},3000);tick(s,60000);
 fix(b,180,0);fix(c,400,0);fix(a,0,0);
 function render(who,t,age=0){
  ctx.data={code:'TEST',state:publicView(s,who,60000+t),syncAge:age,tracking:true,gps:{...who.loc,age:0}};
  runInNewContext('snap=data;S=snap.state;liveStatus();endgameDraw();drawMap()',ctx);
 }
 return {els,ctx,a,b,c,s,render,fix,read:expr=>runInNewContext(expr,ctx)};
}
test('real map functions use existing profile art, distance to edge and persistent pins',()=>{
 const {els,a,b,fix,render,read}=setup();render(a,0);
 assert.equal(els.livePins.children.length,3);
 const pin=read("livePins.get(S.players[1].id)");
 assert.equal(pin.label.children[0].dataset.avatar,'cat');
 assert.match(pin.label.children[0].innerHTML,/<svg/);
 assert.equal(els.seekerFixes.children[1].children[2].textContent,'30 m do strefy');
 const start=pin.el.style.transform;
 fix(b,140,4000);render(a,4000);
 assert.equal(pin,read("livePins.get(S.players[1].id)"));assert.notEqual(pin.el.style.transform,start);
 assert.equal(pin.el.style.transitionDuration,'1250ms');
 assert.equal(els.seekerFixes.children[1].children[2].textContent,'W strefie');
 els.seekerFixes.children[1].onclick();assert.equal(pin.el.style.transitionDuration,'0ms');
 read('fitRunners()');assert.equal(els.livePins.children.length,3);
});
test('seekers see their team, no private distance, no old markers when GPS expires',()=>{
 const {els,b,render,read}=setup();render(b,0);
 assert.equal(els.livePins.children.length,2);
 assert.equal(els.zoneKey.hidden,true);
 assert.equal(read('zoneDistance(S.players[2].loc)'),'');
 assert.equal(els.seekerFixes.children[1].children[2].textContent,'Pokaż');
 render(b,0,21000);assert.equal(els.livePins.children.length,1);
 assert.match(els.fieldAlert.textContent,/serwera/);
 assert.equal(els.seekerFixes.children[1].disabled,true);
});
test('GPS warning clears when recovered; movement warning visible only to corresponding hider',()=>{
 const {els,a,b,c,s,fix,render}=setup();
 apply(s,c.token,'sync',{},61000);render(a,1000);assert.match(els.fieldAlert.textContent,/C/);
 fix(c,400,2000);render(a,2000);assert.equal(els.fieldAlert.hidden,true);
 fix(a,45,3000);fix(a,46,8500);render(a,8500);assert.match(els.fieldAlert.textContent,/ruch/);
 render(b,8500);assert.equal(els.fieldAlert.hidden,true);
});
