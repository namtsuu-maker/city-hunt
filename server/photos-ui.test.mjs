import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../android/app/src/main/assets/index.html',import.meta.url),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const section=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)));
function setup(){
 const els={},calls=[];
 function make(tag,text,cls){return {tag,textContent:text||'',className:cls,children:[],dataset:{},append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},removeAttribute(attr){delete this[attr]},scrollIntoView(){}};}
 const el=id=>els[id]??=make('div','');
 const ctx={$:el,txt:(id,value)=>{el(id).textContent=value;},show:(id,value)=>{el(id).hidden=!value;},make,button:(t,fn)=>({...make('button',t),onclick:fn}),send:(a,b)=>calls.push([a,b.id]),snap:{code:'ABCD',photo:{}},S:{phase:'search',role:'hider',settings:{photoV1:true},photoLimit:8,photos:[]},validLink:()=>true,requestAnimationFrame:fn=>fn(),goPage:()=>{},Native:{
  photoDraft:id=>{calls.push(['draft',id]);return 'abcd'},photoImage:id=>{calls.push(['image',id]);return 'efgh'},photoCapture:id=>calls.push(['capture',id]),photoSend:id=>calls.push(['send',id]),photoDiscard:id=>calls.push(['discard',id]),photoLoad:id=>calls.push(['load',id])
 }};
 runInNewContext(section("let photoGalleryKey=","function invSelect(")+section('function investigationHistory(','let photoGalleryKey='),ctx);
 return {ctx,els,calls,run:c=>runInNewContext(c,ctx)};
}
test('photo UI supports camera, preview, discard, send, expiration, and a distinct next question',()=>{
 const {ctx,els,calls,run}=setup();
 ctx.S.photoRequest={id:'one',title:'Podłoże',instruction:'Pokaż grunt',by:'S',until:181000};
 run('photoDraw(1000)');assert.equal(els.photoPanel.hidden,false);assert.equal(els.photoBanner.hidden,false);assert.equal(els.photoCaptureBtn.disabled,false);assert.equal(els.photoCancelBtn.hidden,true);assert.match(els.photoTime.textContent,/180 s/);
 run('photoCapture()');assert.deepEqual(calls.at(-1),['capture','one']);
 ctx.snap.photo={draftId:'one',draftStatus:'ready',draftVersion:1};
 run('photoDraw(2000)');assert.equal(els.photoDraftPanel.hidden,false);assert.equal(els.photoDraftImage.src,'data:image/jpeg;base64,abcd');assert.equal(els.photoSendBtn.disabled,false);
 run('photoSend()');assert.deepEqual(calls.at(-1),['send','one']);
 run('photoDraw(181000)');assert.equal(els.photoSendBtn.disabled,true);
 ctx.S.photoRequest={id:'two',title:'Niebo',instruction:'Pokaż niebo',by:'S',until:400000};
 run('photoDraw(182000)');assert.equal(els.photoDraftPanel.hidden,true);assert.equal(els.photoDraftImage.src,undefined);assert.equal(els.photoTitle.textContent,'Niebo');
 assert.equal(els.photoCaptureBtn.disabled,false);run('photoCapture()');assert.deepEqual(calls.at(-1),['capture','two']);
 ctx.snap.photo={draftId:'two',draftStatus:'ready',draftVersion:2};run('photoDraw(183000)');assert.equal(els.photoDraftImage.src,'data:image/jpeg;base64,abcd');
 run('photoDiscard()');assert.deepEqual(calls.at(-1),['discard','two']);
});
test('seeker gallery opens correct image, no camera, stale or non-JPEG URLs cleared',()=>{
 const {ctx,els,calls,run}=setup();ctx.S.role='seeker';
 ctx.S.photos=[{id:'one',title:'Podłoże',by:'H'},{id:'two',title:'Niebo',by:'H'}];
 run('photoDraw(1000)');assert.equal(els.photoHiderActions.hidden,true);
 els.photoGallery.children[1].children[1].onclick();assert.deepEqual(calls.at(-1),['load','two']);
 ctx.snap.photo={viewId:'two',viewStatus:'ready'};run('photoDraw(2000)');
 assert.equal(els.photoViewTitle.textContent,'Niebo');assert.equal(els.photoReceivedImage.src,'data:image/jpeg;base64,efgh');
 assert.equal(run("photoSetImage('photoReceivedImage','https://example.com/image.jpg')"),false);
 ctx.S.phase='between';run('photoDraw(3000)');assert.equal(els.photoPanel.hidden,true);assert.equal(els.photoReceivedImage.src,undefined);
 assert.equal(els.photoViewer.hidden,true);
});
test('new category is negotiated and not included in geometric masking',()=>{
 const {run}=setup();
 assert.equal(run("investigationHistory({type:'photo',label:'Niebo'})"),'Niebo: ZDJĘCIE');
 assert.match(js,/a==='photoAsk'/);assert.match(js,/invSelected==='photo'&&!S.settings.photoV1/);
 assert.match(js,/history=history.filter\(q=>q.type!=='photo'\)/);
 assert.equal((js.match(/photoV1:true/g)||[]).length,2);assert.match(html,/tacticsV1:true,photoV1:true,qolV1:true,difficulty/);
});
