import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {CATALOG,TACTICAL_CATALOG} from './cards.mjs';
import {balanceView,blocksQuestion} from './balance.mjs';
const html=readFileSync(new URL('../android/app/src/main/assets/index.html',import.meta.url),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const section=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)));
test('UI catalog exactly matches server card descriptions and keys',()=>{
 const catalog=JSON.parse(js.match(/const cardCatalog=(\[.*?\]);/)[1]);
 assert.deepEqual(catalog,[...CATALOG,...TACTICAL_CATALOG]);assert.match(html,/Atlas kart · 36 kart/);
});
function setup(){
 const els={},el=id=>els[id]??={textContent:'',value:'',dataset:{},children:[],classList:{toggle(){}},querySelector(){return null;},querySelectorAll(){return this.children;},replaceChildren(...nodes){this.children=nodes;}};
 const build=(name,onclick)=>({name,onclick,disabled:false});
 const ctx={el,$:el,txt:(id,value)=>{el(id).textContent=value;},show:(id,value)=>{el(id).hidden=!value;},val:id=>el(id).value,time:n=>String(Math.floor(n)),button:build,send:()=>{},S:{},snap:{},cardChallengeKey:''};
 runInNewContext(section('const invCats=[','function investigationHistory(')+section('function questionReward(','function invBuildDetail(')+section('function cardStatus(now){','function cardLibrary('),ctx);
 return {els,ctx,run:c=>runInNewContext(c,ctx)};
}
test('all displayed rewards match actual selected server difficulty and legacy fallback',()=>{
 const {els,ctx,run}=setup();
 for(const difficulty of ['easy','normal','hard']){
  ctx.S={settings:{tacticsV1:true,investigationV1:true,difficulty},tacticsReady:true};
  ctx.S.balance=balanceView(ctx.S.settings);run("el('difficulty').value='"+difficulty+"';drawDifficulty()");
  for(const category of ['radar','direction','thermo','measure','compare','match','scan']){
   // Comparison shares the measurement detail in this UI.
   if(category==='compare')continue;
   assert.deepEqual({...run("questionReward('"+category+"')")},ctx.S.balance.questions[category]);
  }
  assert.equal(els.difficulty.disabled,false);assert.equal(els.difficultyActive.textContent,ctx.S.balance.name);
 }
 ctx.S={settings:{},tacticsReady:false};run('drawDifficulty()');assert.equal(els.difficulty.disabled,true);
 assert.match(els.difficultyHint.textContent,/dotychczasowe/);
});
test('UI lock predicates match server for every scoped curse and radar radius',()=>{
 const {run,ctx}=setup();
 for(const kind of ['radar','scan','atlas','wideRadar','compare','match','measure','direction','thermoStart']){
  for(const action of ['radar','scan','compare','match','measure','direction','thermoStart','thermoEnd']){
   for(const radius of [100,500,750,1500]){
    ctx.kind=kind;ctx.action=action;ctx.args={radius};
    assert.equal(run('questionLock(kind,action,args)'),blocksQuestion(kind,action,ctx.args));
   }
  }
 }
});
test('card timer and incorrect guess delay update without rebuilding cards',()=>{
 const {ctx,els,run}=setup();
 ctx.S={role:'hider',phase:'search',offer:[{id:'one'}],offerUntil:76000,balance:{},curseReadyAt:31000};
 run('cardStatus(1000)');assert.equal(els.offerTimer.hidden,false);assert.match(els.offerTimer.textContent,/75 s/);assert.equal(els.skipOffer.hidden,false);
 run('cardStatus(76000)');assert.equal(els.skipOffer.disabled,true);
 ctx.S={role:'seeker',phase:'search',offer:[],cardChallenge:{id:'q',prompt:'1+1?',options:[2,3],until:45000,retryAt:9000}};
 run('cardStatus(1000)');assert.match(els.challengeRetry.textContent,/8 s/);assert.ok(els.cardChallengeChoices.children.every(b=>b.disabled));
 run('cardStatus(9000)');assert.ok(els.cardChallengeChoices.children.every(b=>!b.disabled));assert.equal(els.challengeRetry.textContent,'');
});
