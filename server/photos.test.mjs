import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{GameRoom} from './worker.mjs';
import {newRoom,apply,publicView,tick,CENTER} from './game.mjs';
import {cleanJpeg,photoKey,PHOTO_MAX,PHOTO_PROMPTS} from './photos.mjs';
const JPEG='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAYACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwC/RRRXzJwBRRRQAUUUUAFFFFAH/9k=';
const raw=Buffer.from(JPEG,'base64');
const exif=Buffer.from('Exif\0\0PRIVATE_GPS');
const head=Buffer.from([255,225,0,exif.length+2]);
const withExif=Buffer.concat([raw.subarray(0,2),head,exif,raw.subarray(2)]).toString('base64');
const flags={cardsV2:true,investigationV1:true,practiceCardsV1:true,locationsV2:true,tacticsV1:true,photoV1:true};
const fix={lat:CENTER.lat+.009,lon:CENTER.lon,acc:3,age:0};
const T=1000000;
function room(practice=true,compatible=true,difficulty='normal'){
 const s=newRoom('Hider',T,{capacity:2,...flags}),a=s.players[0],b=apply(s,null,'join',{name:'Seeker',...flags,photoV1:compatible},T);
 assert.equal(publicView(s,b,T).photoReady,compatible);
 apply(s,a.token,'start',{...flags,practice,hide:1,limit:10,difficulty},T);
 apply(s,a.token,'sync',{loc:{...CENTER,acc:3,age:0}},T);
 apply(s,a.token,'zone',{},T);const now=T+60000;tick(s,now);
 apply(s,b.token,'sync',{loc:fix},now);
 return {s,a,b,now};
}
function ask(r,kind='ground'){apply(r.s,r.b.token,'photoAsk',{kind},r.now);return r.s.photoRequest;}
test('JPEG sanitizer strips location metadata, rejects invalid and oversized images',()=>{
 const clean=cleanJpeg(withExif),bytes=Buffer.from(clean,'base64');
 assert.equal(clean,cleanJpeg(JPEG));assert.ok(!bytes.includes(exif));assert.equal(bytes[0],255);assert.equal(bytes.at(-1),217);
 for(const bad of ['', 'not a photo', 'a'.repeat(120004), raw.subarray(0,-2).toString('base64'), Buffer.concat([raw,Buffer.from('extra')]).toString('base64')])assert.throws(()=>cleanJpeg(bad),/JPEG/);
 const large=Buffer.from(raw);const sof=large.indexOf(Buffer.from([255,192]));large.writeUInt16BE(961,sof+7);assert.throws(()=>cleanJpeg(large.toString('base64')),/JPEG/);
 const progressive=Buffer.from(raw);progressive[sof+1]=194;assert.throws(()=>cleanJpeg(progressive.toString('base64')),/JPEG/);
});
test('photo requests require compatible clients and fresh seeker GPS; reward only for a verified answer',()=>{
 const old=room(true,false);assert.equal(old.s.settings.photoV1,false);assert.throws(()=>ask(old),/0.5.3/);
 for(const level of ['easy','normal','hard']){
  const r=room(false,true,level);
  assert.throws(()=>apply(r.s,r.a.token,'photoAsk',{kind:'ground'},r.now));
  assert.throws(()=>ask(r,'invalid'),/rodzaj/);
  const q=ask(r);assert.equal(q.until,r.now+180000);assert.equal(r.s.history.length,0);assert.equal(r.s.cooldown,0);assert.equal(r.s.offer.length,0);
  assert.throws(()=>ask(r),/zdjęcie/);assert.throws(()=>apply(r.s,r.a.token,'photoAnswer',{id:q.id},r.now));
  assert.throws(()=>apply(r.s,r.b.token,'photoAnswer',{id:q.id,verifiedPhoto:true},r.now));
  apply(r.s,r.a.token,'photoAnswer',{id:q.id,verifiedPhoto:true},r.now);
  const terms=publicView(r.s,r.a,r.now).balance.questions.photo;
  assert.equal(r.s.cooldown,r.now+terms.minutes*60000);assert.equal(r.s.offer.length,terms.draw);assert.equal(r.s.offerKeep,terms.keep);
  assert.equal(r.s.history[0].photoId,q.id);assert.equal(r.s.photos[0].id,q.id);assert.equal(r.s.photoRequest,null);
  assert.throws(()=>apply(r.s,r.a.token,'photoAnswer',{id:q.id,verifiedPhoto:true},r.now));
 }
});
test('cancel, decline and expiration are free; all prompt types work and limit cannot be bypassed',()=>{
 const r=room();let q=ask(r);
 assert.throws(()=>apply(r.s,r.a.token,'photoCancel',{id:q.id},r.now));
 apply(r.s,r.b.token,'photoCancel',{id:q.id},r.now);assert.equal(r.s.offer.length,0);
 q=ask(r);apply(r.s,r.a.token,'photoDecline',{id:q.id},r.now);assert.equal(r.s.history.length,0);
 q=ask(r);tick(r.s,q.until);assert.equal(r.s.photoRequest,null);assert.equal(r.s.offer.length,0);assert.equal(r.s.cooldown,0);
 r.now=q.until;apply(r.s,r.b.token,'sync',{loc:fix},r.now);
 const ids=[];
 for(let i=0;i<PHOTO_MAX;i++){
  q=ask(r,PHOTO_PROMPTS[i%PHOTO_PROMPTS.length].id);ids.push(q.id);
  apply(r.s,r.a.token,'photoAnswer',{id:q.id,verifiedPhoto:true},r.now);
  apply(r.s,r.a.token,'skipOffer',{id:r.s.offerId},r.now);
 }
 assert.equal(new Set(ids).size,PHOTO_MAX);
 apply(r.s,r.b.token,'practiceReset',{},r.now);assert.equal(r.s.photos.length,PHOTO_MAX);assert.throws(()=>ask(r),/Limit/);
 tick(r.s,r.s.searchEnd);assert.equal(r.s.photos.length,0);
});
function harness(){
 const rooms=new Map();
 const env={ROOMS:{idFromName:c=>c,get(c){
  if(!rooms.has(c)){
   const memory=new Map(),storage={get:async k=>structuredClone(memory.get(k)),put:async(k,v)=>memory.set(k,structuredClone(v)),delete:async k=>memory.delete(k),setAlarm:async()=>{},deleteAll:async()=>memory.clear()};
   let chain=Promise.resolve();storage.transaction=async f=>f(storage);
   rooms.set(c,{storage,room:new GameRoom({blockConcurrencyWhile:f=>{const p=chain.then(f);chain=p.catch(()=>{});return p;},storage},env)});
  }
  return {fetch:(u,init)=>rooms.get(c).room.fetch(new Request(u,init))};
 }}};
 return {rooms,async post(path,b){const r=await worker.fetch(new Request('https://test.invalid'+path,{method:'POST',body:JSON.stringify(b)}),env);return {status:r.status,...await r.json()};}};
}
test('real Worker routes: upload, retrieve, privacy, invalid files, duplicate and round deletion',async()=>{
 const {rooms,post}=harness();
 const a=await post('/create',{name:'H',capacity:2,...flags});
 const act=(action,body={})=>post('/room',{code:a.code,action,...body});
 const b=await act('join',{name:'S',...flags});
 assert.equal(b.state.photoReady,true);
 assert.equal((await act('start',{token:a.token,practice:true,...flags})).status,200);
 await act('sync',{token:a.token,loc:{...CENTER,acc:3,age:0}});
 assert.equal((await act('zone',{token:a.token})).state.phase,'search');
 await act('sync',{token:b.token,loc:fix});
 const asked=await act('photoAsk',{token:b.token,kind:'skyline'});assert.equal(asked.status,200,asked.error);
 const id=asked.state.photoRequest.id;
 const media=(action,token,extra={})=>post('/room/photo',{code:a.code,action,token,id,...extra});
 assert.equal((await act('photoAnswer',{token:a.token,id,verifiedPhoto:true,image:JPEG})).status,400);
 assert.equal((await media('photoAnswer','wrong',{image:JPEG})).status,401);
 assert.equal((await media('photoAnswer',b.token,{image:JPEG})).status,400);
 assert.equal((await media('photoAnswer',a.token,{image:'bad'})).status,400);
 assert.equal((await media('photoAnswer',a.token,{image:'a'.repeat(125001)})).status,413);
 assert.equal((await media('photoAnswer',a.token,{id:crypto.randomUUID(),image:JPEG})).status,400);
 const pre=await act('sync',{token:a.token});assert.equal(pre.state.photoRequest.id,id);assert.equal(pre.state.offer.length,0);
 const upload=await media('photoAnswer',a.token,{image:withExif});assert.equal(upload.status,200,upload.error);assert.equal(upload.state.offer.length,3);assert.equal(upload.state.photoRequest,null);
 assert.ok(!JSON.stringify(upload).includes(cleanJpeg(withExif)));
 const state=await act('sync',{token:b.token});assert.equal(state.state.photos[0].id,id);assert.ok(!JSON.stringify(state).includes(cleanJpeg(withExif)));
 for(const token of [a.token,b.token])assert.equal((await media('photoGet',token)).image,cleanJpeg(withExif));
 assert.equal((await media('photoGet','wrong')).status,401);
 assert.equal((await media('photoGet',b.token,{id:crypto.randomUUID()})).status,400);
 assert.equal((await media('photoAnswer',a.token,{image:JPEG})).status,400);
 assert.equal((await act('abort',{token:a.token})).status,200);
 assert.equal(await rooms.get(a.code).storage.get(photoKey(id)),undefined);
 assert.equal((await media('photoGet',b.token)).status,400);
});
