import {newRoom,publicView,apply,tick} from './game.mjs';
import {profileId,profileAction,profilePublic} from './profile.mjs';
import {PHOTO_BODY_LIMIT,cleanJpeg,photoKey,photoPermission} from './photos.mjs';
const json=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
const post=b=>({method:'POST',body:JSON.stringify(b)});
const profileStub=(env,id)=>env.ROOMS.get(env.ROOMS.idFromName('profile:'+id));
async function profileCall(env,id,b){const r=await profileStub(env,id).fetch('https://profile/internal',post(b));const p=await r.json();if(!r.ok||p.error)throw Error(p.error||'Profil chwilowo niedostępny.');return p;}
async function readBounded(req,max){
 if(Number(req.headers.get('content-length')||0)>max)throw Error('TOO_LARGE');
 const reader=req.body?.getReader();if(!reader)return '';
 const bytes=new Uint8Array(max);let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(total+value.length>max){await reader.cancel();throw Error('TOO_LARGE');}bytes.set(value,total);total+=value.length;}}finally{reader.releaseLock();}
 return new TextDecoder().decode(bytes.subarray(0,total));
}
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(req.method==='GET'&&url.pathname==='/')return json({service:'BunSeek',version:'0.5.5'});
 if(req.method!=='POST')return json({error:'POST required'},405);
 const photoRoute=url.pathname==='/room/photo';
 let b;try{b=JSON.parse(await readBounded(req,photoRoute?PHOTO_BODY_LIMIT:10000));}catch(e){return e.message==='TOO_LARGE'?json({error:'Zdjęcie lub żądanie jest za duże.'},413):json({error:'Nieprawidłowy JSON'},400);}
 if(!b||typeof b!=='object'||Array.isArray(b))return json({error:'Nieprawidłowe dane'},400);
 if(photoRoute!==['photoAnswer','photoGet'].includes(b.action))return json({error:'Nieprawidłowa ścieżka zdjęcia.'},400);
 try{
 if(url.pathname==='/profile'){if(!['create','get','edit'].includes(b.op))return json({error:'Nieznana akcja profilu.'},400);const id=await profileId(b.key);return json({profile:await profileCall(env,id,{op:b.op,name:b.name,avatar:b.avatar,frame:b.frame,title:b.title})});}
 // Do not trust profile identifiers or cosmetic data supplied by a room client.
 delete b.profileLink;
 if(b.profileKey&&(url.pathname==='/create'||(url.pathname==='/room'&&['join','resume'].includes(b.action)))){const id=await profileId(b.profileKey),p=await profileCall(env,id,{op:'get'});b.profileLink={id,...profilePublic(p)};
 // The profile credential authenticates identity, cosmetics and XP. The entry
 // form supplies a temporary room nickname; an empty field uses the profile name.
 if(b.name==null||(typeof b.name==='string'&&!b.name.trim()))b.name=p.name;}
 delete b.profileKey;
 if(url.pathname==='/create'){for(let i=0;i<5;i++){const code=crypto.randomUUID().replaceAll('-','').slice(0,8).toUpperCase();const res=await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room/create',post({name:b.name,code,capacity:b.capacity,mode:b.mode,profileLink:b.profileLink,cardsV2:b.cardsV2===true,investigationV1:b.investigationV1===true,practiceCardsV1:b.practiceCardsV1===true,locationsV2:b.locationsV2===true,tacticsV1:b.tacticsV1===true,photoV1:b.photoV1===true,qolV1:b.qolV1===true}));if(res.status!==409)return res;}return json({error:'Spróbuj ponownie'},503);}if(typeof b.code==='string')b.code=b.code.replace(/[\s-]/g,'').toUpperCase();if(!['/room','/room/photo'].includes(url.pathname)||!(/^[A-F0-9]{8}$/).test(b.code||''))return json({error:'Nieprawidłowy kod pokoju'},400);return env.ROOMS.get(env.ROOMS.idFromName(b.code)).fetch(photoRoute?'https://room/photo':'https://room/action',post(b));
 }catch(e){return json({error:e.message||'Błąd serwera'},400);}}};
// Profiles reuse the existing SQLite-backed Durable Object namespace, with a
// disjoint address prefix. No migration or additional Cloudflare secrets.
export class GameRoom{constructor(ctx,env){this.ctx=ctx;this.env=env;}
 async settle(awards){const result=await Promise.allSettled(awards.map(x=>profileCall(this.env,x.id,{op:'credit',receipt:x.receipt})));return awards.filter((x,i)=>result[i].status!=='fulfilled');}
 // The image and its room-state reference are committed together.
 async saveGame(s,previous=[],upload=null){
  const remaining=new Set((s.photos||[]).map(x=>x.id)),removed=previous.filter(id=>!remaining.has(id));
  if(!removed.length&&!upload){await this.ctx.storage.put('game',s);return;}
  await this.ctx.storage.transaction(async tx=>{
   if(upload)await tx.put(photoKey(upload.id),upload.image);
   for(const id of removed)await tx.delete(photoKey(id));
   await tx.put('game',s);
  });
 }
 async alarm(){await this.ctx.blockConcurrencyWhile(async()=>{
  let s=await this.ctx.storage.get('game'),out=await this.ctx.storage.get('outbox');
  let awards=s?.awards||out?.awards||[],until=out?.until||Date.now()+7*86400000;
  let pending=await this.settle(awards);
  if(pending.length&&Date.now()<until){
   for(const p of s?.photos||[])await this.ctx.storage.delete(photoKey(p.id));
   await this.ctx.storage.put('outbox',{awards:pending,until});await this.ctx.storage.delete('game');await this.ctx.storage.setAlarm(Date.now()+3600000);
  }else await this.ctx.storage.deleteAll();
 });}
 async fetch(req){return this.ctx.blockConcurrencyWhile(async()=>{try{
  const url=new URL(req.url),b=await req.json();
  if(url.hostname==='profile'&&url.pathname==='/internal')return json(await profileAction(this.ctx.storage,b));
  const now=Date.now();let s=await this.ctx.storage.get('game');
  if(url.pathname==='/create'){
   if(s||await this.ctx.storage.get('outbox'))return json({error:'Kod zajęty'},409);
   s=newRoom(b.name,now,b);await this.ctx.storage.put('game',s);await this.ctx.storage.setAlarm(now+24*60*60*1000);
   return json({code:b.code,token:s.players[0].token,state:publicView(s,s.players[0],now)});
  }
  if(!s)return json({error:'Pokój nie istnieje',errorCode:'ROOM_GONE'},404);
  let before=(s.photos||[]).map(x=>x.id);
  if(tick(s,now)){await this.saveGame(s,before);before=(s.photos||[]).map(x=>x.id);}
  if(url.pathname==='/photo'){
   if(b.action==='photoGet'){
    photoPermission(s,b.token,b.id);
    const image=await this.ctx.storage.get(photoKey(b.id));
    if(typeof image!=='string')return json({error:'Zdjęcie zostało usunięte.'},404);
    return json({id:b.id,image});
   }
   if(b.action!=='photoAnswer')return json({error:'Nieprawidłowa akcja zdjęcia.'},400);
   const p=s.players.find(x=>x.token===b.token&&!x.left);
   if(!p)throw Error('Nieprawidłowa sesja.');
   // Check role, request and expiry before touching the payload.
   if(s.pause)throw Error('Gra jest wstrzymana przez gracza.');
   if(s.phase!=='search'||!s.settings.photoV1||s.photoRequest?.id!==b.id||publicView(s,p,now).role!=='hider')throw Error('Nie masz aktywnego pytania o zdjęcie.');
   const image=cleanJpeg(b.image);
   const sender=apply(s,b.token,'photoAnswer',{id:b.id,verifiedPhoto:true},now);
   await this.saveGame(s,before,{id:b.id,image});
   return json({code:b.code,state:publicView(s,sender,now)});
  }
  if(['photoAnswer','photoGet'].includes(b.action))return json({error:'Użyj ścieżki zdjęcia.'},400);
  const p=apply(s,b.token,b.action,b,now);await this.saveGame(s,before);
  if(s.awards?.length){s.awards=await this.settle(s.awards);await this.ctx.storage.put('game',s);}
  return json({code:b.code,...(['join','resume'].includes(b.action)?{token:p.token}:{}),state:publicView(s,p,now)});
 }catch(e){return e.message==='Nieprawidłowa sesja.'?json({error:e.message,errorCode:'SESSION_INVALID'},401):json({error:e.message||'Błąd serwera'},400);}});}
}
