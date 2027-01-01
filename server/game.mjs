import {landmark,groupPoints,nearest,locationCatalog,LOCATION_VERSION,NEW_RADII,SCAN_RADII,THERMO_DISTANCES} from './investigation.mjs';
import {expandedDeck,drawExpanded,publicEffects,activeChallenge,makeChallenge} from './cards.mjs';
import {OFFER_TIMEOUT,CURSE_GRACE,CHALLENGE_RETRY,validLevel,terms,balanceView,blocksQuestion} from './balance.mjs';
import {PHOTO_SECONDS,PHOTO_MAX,PHOTO_PROMPTS,expirePhoto,clearPhotos} from './photos.mjs';
export const CENTER={lat:53.45198,lon:17.53169};
export const RADII=[100,250,500,750,1000,1500];
export const distance=(a,b)=>{const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r;const h=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));};
const fail=(msg)=>{throw new Error(msg)};
const id=()=>crypto.randomUUID();
const cards=[['bonus','+5 min',5],['bonus','+10 min',10],['bonus','+15 min',15],['curse','Cisza radiowa — 5 min',5],['curse','Cisza radiowa — 10 min',10]];
function deck(){let a=[];for(let i=0;i<100;i++){let c=cards[i<40?0:i<65?1:i<70?2:i<90?3:4];a.push({id:id(),type:c[0],name:c[1],value:c[2]});}for(let i=a.length-1;i>0;i--){let j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
export function fresh(p,now){return p&&now-p.time<=20000&&p.acc<=25;}
export const ENDGAME_BUFFER=50;
// An ephemeral, audience-scoped lobby event. Never expose the recipient list to clients.
const LOBBY_CLIP_TTL=120000;
export const HOST_TIMEOUT=90000;
export const PRESENCE_FRESH=20000;
function presence(p,now){
 if(p.left)return 'left';
 if(!Number.isFinite(p.lastSeen))return 'unknown';
 const age=Math.max(0,now-p.lastSeen);
 return age<=PRESENCE_FRESH?'online':age<HOST_TIMEOUT?'waiting':'offline';
}
// Keep membership, teams and round order intact. Legacy rooms get a full grace period.
function touchPresence(s,p,now){
 if(!Number.isFinite(s.presenceSince))s.presenceSince=now;
 p.lastSeen=now;
 if(s.phase==='finished')return;
 const host=s.players.find(x=>x.id===s.host);
 if(host&&now-(host.lastSeen??s.presenceSince)<HOST_TIMEOUT)return;
 const available=s.players.find(x=>presence(x,now)==='online');
 if(available&&available.id!==s.host){
  s.host=available.id;
  s.hostChange={id:id(),at:now,host:available.id,reason:'offline'};
 }
}
const paused=s=>!!s.pause;
const roundClock=(s,now)=>s.pause?.at??now;
function shiftActive(s,key,at,delta){if(Number.isFinite(s[key])&&s[key]>at)s[key]+=delta;}
function pauseRound(s,p,now){
 if(!s.settings.qolV1||!['hide','search'].includes(s.phase))fail('Pauza jest dostępna tylko podczas zgodnej rundy.');
 if(s.pause)return;
 s.pause={id:id(),at:now,by:p.name,byId:p.id};
 // A temperature walk cannot continue across an emergency stop.
 s.thermo=null;
 for(const x of s.players)delete x.motion;
}
function unpauseRound(s,p,b,now){
 if(!s.pause||s.pause.id!==b.id||(p.id!==s.host&&p.id!==s.pause.byId))fail('Aktualną pauzę może zakończyć osoba, która ją włączyła, lub gospodarz.');
 const at=s.pause.at,delta=Math.max(0,now-at);
 if(s.phase==='hide')s.hideUntil+=delta;
 if(s.phase==='search'){
  s.searchStart+=delta;s.searchEnd+=delta;
  for(const key of ['cooldown','curseUntil','offerUntil','curseReadyAt'])shiftActive(s,key,at,delta);
  for(const key of Object.keys(s.cardLocks||{}))shiftActive(s.cardLocks,key,at,delta);
  if(s.cardChallenge?.until>at){shiftActive(s.cardChallenge,'until',at,delta);shiftActive(s.cardChallenge,'retryAt',at,delta);}
  if(s.photoRequest?.until>at)s.photoRequest.until+=delta;
 }
 s.lastPauseId=s.pause.id;s.pause=null;s.resumedAt=now;
 // Re-anchor movement from current GPS, never from a previous pause.
 for(const x of s.players)delete x.motion;
 if(s.endgame){s.stopAt=now;s.endgameSerial=(s.endgameSerial||0)+1;}
 updateEndgame(s,now);
}
function resumePlayer(s,b,now){
 // Only the Worker can attach profileLink after checking the secret credential.
 if(!b.profileLink?.id)fail('Odzyskiwanie wymaga zalogowanego profilu BunSeek.');
 const p=s.players.find(x=>x.profile?.id===b.profileLink.id&&!x.left);
 if(!p)fail('Ten profil nie należy do tego pokoju.');
 if(s.settings.tacticsV1&&b.tacticsV1!==true)fail("Zaktualizuj aplikację do 0.5.2, aby odzyskać pokój.");
 if(s.settings.photoV1&&b.photoV1!==true)fail('Zaktualizuj aplikację do 0.5.3, aby odzyskać pokój ze zdjęciami.');
 if(s.settings.qolV1&&b.qolV1!==true)fail('Zaktualizuj aplikację do 0.5.4, aby odzyskać pokój.');
 if(s.phase==="lobby"){p.tacticsV1=b.tacticsV1===true;p.photoV1=b.photoV1===true;p.qolV1=b.qolV1===true;}
 p.loc=null;delete p.lastGpsAt;delete p.battery;delete p.batteryAt;
 p.token=id()+id(); // invalidate the old device's room token
 touchPresence(s,p,now);
 updateEndgame(s,now);
 return p;
}
function lobbyClip(s,p,now){
 if(p.name.trim().toLowerCase()!=='yuto')return;
 const event={id:id(),at:now,recipients:s.players.map(x=>x.id)};
 s.lobbyClips=[...(s.lobbyClips||[]).filter(e=>now-e.at<=LOBBY_CLIP_TTL),event].slice(-24);
}
function makePlayer(name){if(typeof name!=='string'||!name.trim()||name.trim().length>24)fail('Podaj nazwę (1–24 znaki).');return {id:id(),token:id()+id(),name:name.trim(),loc:null,team:"B"};}
export function newRoom(name,now,options={}){const p=makePlayer(name);p.team="A";p.cardsV2=options.cardsV2===true;p.investigationV1=options.investigationV1===true;p.practiceCardsV1=options.practiceCardsV1===true;p.locationsV2=options.locationsV2===true;p.tacticsV1=options.tacticsV1===true;p.photoV1=options.photoV1===true;p.qolV1=options.qolV1===true;if(options.profileLink)p.profile=options.profileLink;const capacity=Number(options.capacity??4);if(!Number.isInteger(capacity)||capacity<2||capacity>8)fail("Wybierz 2–8 graczy.");const mode=options.mode??"solo";if(!["solo","teams"].includes(mode))fail("Nieprawidłowy tryb.");p.lastSeen=now;const s={created:now,presenceSince:now,host:p.id,players:[p],round:-1,phase:'lobby',scores:[],history:[],hand:[],offer:[],deck:[],zone:null,found:[],cooldown:0,curseUntil:0,thermo:null,endgame:false,settings:{hide:25,limit:120,radius:150,capacity,mode},confirmed:[]};lobbyClip(s,p,now);return s;}
const mode=s=>s.settings.mode||'solo';
const capacity=s=>s.settings.capacity||4;
const hiders=s=>s.round<0?[]:mode(s)==='teams'?s.players.filter(p=>(p.team||'B')===(s.round===0?'A':'B')):s.players.slice(s.round,s.round+1);
const isHider=(s,p)=>hiders(s).some(x=>x.id===p.id);
const rounds=s=>mode(s)==='teams'?2:s.players.length;
// Dynamic stop rule: any seeker within the zone plus 50 m activates it.
 // Only release when every seeker has a fresh fix confidently outside.
// A private, per-hider reminder, never used for scoring or shared with opponents.
function gpsQuality(l,now){
 if(!l)return 'missing';
 if(now-l.time>20000)return 'stale';
 return l.acc>25?'weak':'ok';
}
function checkMovement(s,p,now){
 if(paused(s)||!s.endgame||s.phase!=='search'||!isHider(s,p))return;
 const l=p.loc;
 let m=p.motion;
 if(!m||m.serial!==s.endgameSerial)m=p.motion={serial:s.endgameSerial,warning:false};
 if(!fresh(l,now)||l.acc>15||l.time<s.stopAt){delete m.candidate;return;}
 if(!m.anchor){m.anchor={...l};m.last=l.time;return;}
 if(l.time<=m.last)return;
 if(l.time-m.last>20000)delete m.candidate;
 m.last=l.time;
 const d=distance(m.anchor,l),margin=m.anchor.acc+l.acc;
 if(d<=margin+8){
  delete m.candidate;
  if(d<=margin+4)m.warning=false;
  return;
 }
 // Confirm with a second distinct observation. One jump or repeated old fixes do not qualify.
 if(!m.candidate||l.time-m.candidate.time>20000){m.candidate={...l};return;}
 if(l.time-m.candidate.time<4000)return;
 if(distance(m.candidate,l)>8*(l.time-m.candidate.time)/1000+l.acc+m.candidate.acc){m.candidate={...l};return;}
 m.warning=true;
}
function updateEndgame(s,now){
 if(paused(s)||s.phase!=='search'||!s.zone)return false;
 const seekers=s.players.filter(p=>!isHider(s,p)), limit=s.settings.radius+ENDGAME_BUFFER;
 const known=seekers.length>0&&seekers.every(p=>fresh(p.loc,now));
 const near=seekers.some(p=>fresh(p.loc,now)&&distance(s.zone,p.loc)<=limit);
 const allFar=known&&seekers.every(p=>distance(s.zone,p.loc)-p.loc.acc-s.zone.acc>limit);
 const active=near||(!allFar&&!!s.endgame);
 const changed=active!==!!s.endgame;
 if(changed){
  s.endgameSerial=(s.endgameSerial||0)+1;
  s.stopAt=active?now:0;
  for(const p of s.players)delete p.motion;
 }
 const dirty=changed||s.proximityKnown!==known||s.endgame!==active;
 s.endgame=active;s.proximityKnown=known;
 return dirty;
}
function lobbyHider(s,p){return mode(s)==='teams'?(p.team||'B')==='A':s.players[0]?.id===p.id;}

// Only disclose cumulative player statistics after the match is over.
export function finalResult(s){
 if(s.phase!=='finished')return null;
 const completed=!s.aborted&&s.scores.length===rounds(s)&&s.scores.length>0;
 const rows=[...s.scores].sort((a,b)=>b.total-a.total||String(a.id).localeCompare(String(b.id)));
 const ranked=rows.map((r,i)=>({id:r.id,name:r.name,seconds:r.seconds,bonus:r.bonus,total:r.total,rank:rows.findIndex(x=>x.total===r.total)+1}));
 const winnerIds=completed?ranked.filter(x=>x.rank===1).map(x=>x.id):[];
 const players=s.players.map(p=>{const side=mode(s)==='teams'?'team-'+p.team:p.id,r=ranked.find(x=>x.id===side),v=p.progress;return {id:p.id,name:p.name,team:p.team,avatar:p.profile?.avatar||'bunny',frame:p.profile?.frame||'plain',winner:winnerIds.includes(side),rank:completed?r?.rank??null:null,hidden:v?.hidden??r?.seconds??null,bestHide:v?.bestHide??r?.seconds??null,found:v?.found??null,questions:v?.questions??null,meters:Number.isFinite(v?.meters)?Math.round(v.meters):null,bonus:r?.bonus??null,total:r?.total??null};});
 return {id:s.matchId||String(s.created),completed,practice:!!s.settings.practice,mode:mode(s),roundsDone:rows.length,roundsTotal:rounds(s),winners:players.filter(x=>x.winner).map(x=>({id:x.id,name:x.name,team:x.team,avatar:x.avatar,frame:x.frame})),ranking:ranked,players};
}
export function publicView(s,p,now){const hiding=isHider(s,p),gameNow=roundClock(s,now),active=['hide','search'].includes(s.phase);return {now,pause:s.pause||null,qolRound:s.settings.qolV1?s.qolRound||null:null,lastPauseId:s.lastPauseId||null,cooldownId:s.cooldownId||null,qolReady:s.phase==='lobby'&&s.players.every(x=>x.qolV1===true),lobbyClips:s.phase==='lobby'?(s.lobbyClips||[]).filter(e=>now-e.at<=LOBBY_CLIP_TTL&&e.recipients.includes(p.id)).map(e=>({id:e.id,at:e.at})):[],testQuestion:s.phase==='lobby'?(s.testQuestion||null):null,testRole:s.phase==='lobby'?(lobbyHider(s,p)?'hider':'seeker'):null,host:s.host===p.id,hostId:s.host,hostChange:s.hostChange||null,me:p.id,role:s.round<0?'lobby':hiding?'hider':'seeker',phase:s.phase,round:s.round+1,totalRounds:rounds(s),zoneLeader:hiding&&hiders(s)[0]?.id===p.id,confirmed:s.confirmed||[],hideUntil:s.hideUntil||0,searchStart:s.searchStart||0,searchEnd:s.searchEnd||0,settings:s.settings,tacticsReady:s.phase==='lobby'&&s.players.every(x=>x.tacticsV1===true&&x.locationsV2===true&&x.investigationV1===true&&x.cardsV2===true),balance:balanceView(s.settings),photoReady:s.phase==='lobby'&&s.players.every(x=>x.photoV1===true&&x.tacticsV1===true),photoPrompts:s.settings.photoV1?PHOTO_PROMPTS:[],photoLimit:s.settings.photoV1?PHOTO_MAX:0,photoRequest:s.phase==='search'&&s.settings.photoV1?s.photoRequest||null:null,photos:s.phase==='search'&&s.settings.photoV1?s.photos||[]:[],photoNotice:s.phase==='search'&&s.photoNotice?.until>now?s.photoNotice.text:null,offerUntil:s.settings.tacticsV1&&s.offer.length?s.offerUntil||0:0,curseReadyAt:hiding&&s.settings.tacticsV1?s.curseReadyAt||0:0,locationCatalog:p.locationsV2?locationCatalog():undefined,curseNotices:!hiding&&s.phase==='search'?(s.curseNotices||[]).filter(e=>now-e.at<=30000):[],cardEffects:publicEffects(s,gameNow),cardChallenge:activeChallenge(s,gameNow),cardExtra:hiding?s.cardExtra||0:0,cardBank:hiding?s.cardBank||0:0,cardDelay:hiding?s.cardDelay||0:0,players:s.players.map(x=>({id:x.id,name:x.name,team:x.team||"B",presence:presence(x,now),...(x.profile?{avatar:x.profile.avatar,frame:x.profile.frame,title:x.profile.title}:{}),role:s.round<0?null:isHider(s,x)?'hider':'seeker',gpsStatus:s.phase==='search'||active&&s.settings.qolV1?gpsQuality(x.loc,now):undefined,gpsAgeMs:active&&s.settings.qolV1&&Number.isFinite(x.lastGpsAt)?Math.max(0,now-x.lastGpsAt):null,battery:active&&s.settings.qolV1&&Number.isFinite(x.batteryAt)&&now-x.batteryAt<=60000?x.battery:null,loc:(x.id===p.id||(s.phase==='search'&&!isHider(s,x)))&&fresh(x.loc,now)?x.loc:null})),zone:hiding?s.zone:null,history:s.history,hand:hiding?s.hand:[],offer:hiding?s.offer:[],offerKeep:hiding&&s.offer.length?(s.offerKeep||1):0,offerId:hiding&&s.offer.length?(s.offerId||null):null,waitingForCards:!!s.offer.length,handCount:s.hand.length,curseUntil:s.curseUntil,cooldown:s.cooldown,thermo:s.thermo,endgame:hiding&&!paused(s)&&s.phase==='search'&&!!s.endgame,endgameSerial:hiding&&s.phase==='search'?(s.endgameSerial||0):0,proximityKnown:hiding&&s.phase==='search'?!!s.proximityKnown:null,endgameBuffer:hiding?ENDGAME_BUFFER:null,motion:hiding&&!paused(s)&&s.phase==='search'&&s.endgame?(p.motion?.serial===s.endgameSerial&&p.motion.warning?'moved':!fresh(p.loc,now)||p.loc.acc>15||p.motion?.serial!==s.endgameSerial||!p.motion.anchor?'waiting':'watching'):undefined,scores:s.scores,result:finalResult(s),found:s.found,zoneSet:hiding&&!!s.zone};}
function curseNotice(s,p,c,now){
 s.curseSerial=(s.curseSerial||0)+1;
 const event={id:id(),serial:s.curseSerial,cardId:c.id,at:now,round:s.round+1,by:p.name,avatar:p.profile?.avatar||'bunny',frame:p.profile?.frame||'plain',name:c.name,description:c.description||('Blokuje wszystkie nowe pytania na '+c.value+' minut.'),type:c.type};
 s.curseNotices=[...(s.curseNotices||[]),event].slice(-12);
}
function resetRound(s,now){s.pause=null;s.resumedAt=0;s.lastPauseId=null;s.qolRound=s.settings.qolV1?id():null;s.cooldownId=null;s.lobbyClips=[];s.curseNotices=[];s.curseSerial=0;s.testQuestion=null;s.round++;clearPhotos(s);s.phase='hide';s.hideUntil=now+s.settings.hide*60000;s.searchStart=0;s.searchEnd=0;s.zone=null;s.history=[];s.hand=[];s.offer=[];s.offerKeep=0;s.offerId=null;s.offerUntil=0;s.curseReadyAt=0;s.deck=s.settings.cardsV2?expandedDeck(s.settings.tacticsV1===true):deck();s.cardLocks={};s.cardChallenge=null;s.cardExtra=0;s.cardDelay=0;s.cardBank=0;s.found=[];s.confirmed=[];s.cooldown=0;s.curseUntil=0;s.thermo=null;s.endgame=false;s.endgameSerial=0;s.stopAt=0;s.proximityKnown=false;for(const p of s.players){p.loc=null;delete p.motion;delete p.lastGpsAt;delete p.battery;delete p.batteryAt;}}
function prepareAwards(s,now){if(!s.matchId||s.settings.practice||s.scores.length!==rounds(s))return;const best=Math.max(...s.scores.map(x=>x.total));const winners=s.scores.filter(x=>x.total===best).map(x=>x.id);const names=s.players.map(x=>x.name);s.awards=s.players.filter(x=>x.profile&&x.progress).map(x=>({id:x.profile.id,receipt:{match:s.matchId,at:now,mode:mode(s),players:names,winners:s.scores.filter(q=>q.total===best).map(q=>q.name),won:winners.includes(mode(s)==='teams'?'team-'+x.team:x.id),hidden:x.progress.hidden,bestHide:x.progress.bestHide,found:x.progress.found,questions:x.progress.questions,meters:Math.round(x.progress.meters),score:s.scores.find(q=>q.id===(mode(s)==='teams'?'team-'+x.team:x.id))?.total||0}}));}
function finish(s,now,confirmed=false){s.pause=null;const bonus=s.hand.filter(c=>c.type==='bonus').reduce((n,c)=>n+c.value,0)+(s.cardBank||0);const seconds=Math.floor(Math.max(0,Math.min(now,s.searchEnd)-s.searchStart)/1000);const hs=hiders(s);for(const x of hs)if(x.progress){x.progress.hidden+=seconds;x.progress.bestHide=Math.max(x.progress.bestHide,seconds);}if(confirmed)for(const x of s.players)if(x.progress&&s.found.includes(x.id)&&!isHider(s,x))x.progress.found+=hs.length;s.scores.push({id:mode(s)==='teams'?'team-'+hs[0].team:hs[0].id,name:mode(s)==='teams'?'Chowający w rundzie '+(s.round+1)+' ('+hs.map(x=>x.name).join(', ')+')':hs[0].name,seconds,bonus,total:seconds+bonus*60});s.phase=s.round===rounds(s)-1?'finished':'between';if(s.phase==='finished')prepareAwards(s,now);clearOffer(s);clearPhotos(s);s.thermo=null;for(const p of s.players){p.loc=null;delete p.motion;}s.zone=null;}
export function tick(s,now){if(paused(s))return false;if(s.phase==='hide'&&now>=s.hideUntil&&s.zone){s.phase='search';s.searchStart=s.hideUntil;s.searchEnd=s.searchStart+s.settings.limit*60000;updateEndgame(s,now);return true;}if(s.phase==='search'&&now>=s.searchEnd){expireOffer(s,s.searchEnd);finish(s,now);return true;}const expired=expireOffer(s,now),photoExpired=expirePhoto(s,now);return updateEndgame(s,now)||expired||photoExpired;}
function loc(p,now){if(!fresh(p.loc,now))fail('Potrzebny świeży GPS z dokładnością do 25 m.');return p.loc;}
function clearOffer(s){s.offer=[];s.offerKeep=0;s.offerId=null;s.offerUntil=0;}
function beginOffer(s,now,draw,keep){
 s.offer=s.settings.cardsV2?drawExpanded(s,draw):s.deck.splice(0,draw);
 s.offerKeep=Math.min(keep,s.offer.length);s.offerId=s.offer.length?id():null;
 s.offerUntil=s.settings.tacticsV1&&s.offer.length?now+OFFER_TIMEOUT:0;
}
function expireOffer(s,now){
 if(s.phase!=='search'||!s.settings.tacticsV1||!s.offer.length||!s.offerUntil||now<s.offerUntil)return false;
 // Auto-keep only into free slots. Never discard an existing hand card.
 const count=Math.max(0,Math.min(s.offerKeep||1,s.offer.length,5-s.hand.length));
 s.hand.push(...s.offer.slice(0,count));clearOffer(s);return true;
}
function question(s,p,now,entry,count){
 if(p.progress)p.progress.questions++;
 const reward=terms(s.settings,entry.type,count),cardsEnabled=!s.settings.practice||s.settings.practiceCardsV1;
 const draw=reward.draw+(s.cardExtra||0),keep=reward.keep;
 s.history.push({...entry,time:now,by:p.name,...(s.settings.investigationV1&&cardsEnabled?{draw,keep,...(s.settings.tacticsV1?{cooldownMinutes:reward.minutes+(s.cardDelay||0)}:{})}:{})});
 if(cardsEnabled){
  const extraDelay=s.cardDelay||0,delay=reward.minutes+extraDelay;
  s.cooldown=delay?now+delay*60000:0;s.cooldownId=delay&&s.settings.qolV1?id():null;s.cardDelay=0;
  if(extraDelay&&s.settings.tacticsV1)s.curseReadyAt=now+CURSE_GRACE;
  beginOffer(s,now,draw,keep);s.cardExtra=0;
 }
}
function canCastCurse(s,now){
 if(now<s.curseUntil||publicEffects(s,now).length||activeChallenge(s,now)||s.cardDelay)fail('Klątwy i wyzwania nie kumulują się.');
 if(s.settings.tacticsV1&&now<(s.curseReadyAt||0))fail('Odczekaj chwilę przed kolejną klątwą.');
}

export function apply(s,token,action,b,now){if(action==='resume')return resumePlayer(s,b,now);if(action==='join'){if(s.phase!=='lobby'||s.players.length>=capacity(s))fail('Pokój pełny lub gra trwa.');if(b.profileLink&&s.players.some(x=>x.profile?.id===b.profileLink.id))fail("Ten profil jest już w pokoju.");const p=makePlayer(b.name);p.cardsV2=b.cardsV2===true;p.investigationV1=b.investigationV1===true;p.practiceCardsV1=b.practiceCardsV1===true;p.locationsV2=b.locationsV2===true;p.tacticsV1=b.tacticsV1===true;p.photoV1=b.photoV1===true;p.qolV1=b.qolV1===true;if(b.profileLink)p.profile=b.profileLink;s.players.push(p);touchPresence(s,p,now);lobbyClip(s,p,now);return p;}
const p=s.players.find(x=>x.token===token&&!x.left);if(!p)fail('Nieprawidłowa sesja.');touchPresence(s,p,now);if(!paused(s)){expireOffer(s,now);expirePhoto(s,now);}const hiding=isHider(s,p);
if(action==='pauseRound'){pauseRound(s,p,now);return p;}
if(action==='unpauseRound'){unpauseRound(s,p,b,now);return p;}
if(paused(s)&&!['sync','abort'].includes(action))fail('Gra jest wstrzymana przez gracza.');
if(action==='leave'){if(s.phase==='lobby'){s.testQuestion=null;s.players=s.players.filter(x=>x.id!==p.id);if(s.host===p.id){const next=s.players.find(x=>presence(x,now)==='online')||s.players[0];s.host=next?.id||null;s.hostChange=next?{id:id(),at:now,host:next.id,reason:'left'}:null;}}else if(s.phase==='finished'){p.loc=null;p.token=id();p.left=true;}else fail('Podczas rundy użyj Zakończ grę lub zatrzymaj GPS.');return p;}
if(action==='abort'){if(p.id!==s.host)fail('Tylko gospodarz.');if(s.phase==='finished')return p;s.aborted=true;s.phase='finished';s.pause=null;s.zone=null;s.hand=[];clearOffer(s);clearPhotos(s);s.thermo=null;for(const x of s.players){x.loc=null;delete x.motion;}return p;}
if(action==='team'){if(s.phase!=='lobby'||mode(s)!=='teams')fail('Drużyny wybiera się w poczekalni.');if(p.id!==s.host)fail('Tylko gospodarz przydziela drużyny.');if(!['A','B'].includes(b.team))fail('Nieprawidłowa drużyna.');const target=b.id?s.players.find(x=>x.id===b.id):p;if(!target)fail('Nie znaleziono gracza.');if(target.team!==b.team){target.team=b.team;s.testQuestion=null;}return p;}
if(action==='testAsk'){
 if(s.phase!=='lobby'||lobbyHider(s,p))fail('Pytanie testowe wysyła szukający w poczekalni.');
 if(!s.players.some(x=>lobbyHider(s,x)))fail('Brak chowających.');
 if(s.testQuestion&&s.testQuestion.answer===null)fail('Poczekaj na odpowiedź.');
 s.testQuestion={id:id(),by:p.name,time:now,answer:null};return p;
}
if(action==='testAnswer'){
 if(s.phase!=='lobby'||!lobbyHider(s,p))fail('Odpowiada chowający w poczekalni.');
 if(!s.testQuestion||s.testQuestion.id!==b.id||s.testQuestion.answer!==null||typeof b.answer!=='boolean')fail('Brak aktywnego pytania lub nieprawidłowa odpowiedź.');
 s.testQuestion.answer=b.answer;s.testQuestion.answeredBy=p.name;return p;
}
if(action==='start'){if(p.id!==s.host||s.phase!=='lobby'||s.players.length!==capacity(s))fail('Potrzeba '+capacity(s)+' graczy i gospodarza.');if(mode(s)==='teams'&&(!s.players.some(x=>x.team==='A')||!s.players.some(x=>x.team==='B')))fail('Obie drużyny muszą mieć graczy.');if(b.tacticsV1===true&&b.difficulty!=null&&!validLevel(b.difficulty))fail('Nieprawidłowy poziom trudności.');for(const [k,min,max] of [['hide',1,60],['limit',5,240],['radius',50,400]]){const v=Number(b[k]??s.settings[k]);if(!Number.isInteger(v)||v<min||v>max)fail('Nieprawidłowe ustawienia.');s.settings[k]=v;}s.settings.practice=b.practice===true;s.settings.cardsV2=b.cardsV2===true&&s.players.every(x=>x.cardsV2===true);s.settings.investigationV1=s.settings.cardsV2&&b.investigationV1===true&&s.players.every(x=>x.investigationV1===true);s.settings.practiceCardsV1=s.settings.practice&&s.settings.cardsV2&&b.practiceCardsV1===true&&s.players.every(x=>x.practiceCardsV1===true);s.settings.locationsV2=s.settings.investigationV1&&b.locationsV2===true&&s.players.every(x=>x.locationsV2===true);s.settings.locationVersion=s.settings.locationsV2?LOCATION_VERSION:null;s.settings.tacticsV1=s.settings.locationsV2&&b.tacticsV1===true&&s.players.every(x=>x.tacticsV1===true);s.settings.difficulty=s.settings.tacticsV1?(b.difficulty||'normal'):'normal';s.settings.photoV1=s.settings.tacticsV1&&b.photoV1===true&&s.players.every(x=>x.photoV1===true);s.settings.qolV1=b.qolV1===true&&s.players.every(x=>x.qolV1===true);s.matchId=id();for(const x of s.players)x.progress={hidden:0,bestHide:0,found:0,questions:0,meters:0};resetRound(s,now);return p;}
if(action==='next'){if(p.id!==s.host||s.phase!=='between')fail('Tylko gospodarz może rozpocząć rundę.');resetRound(s,now);return p;}
if(action==='sync'){if(s.settings.qolV1&&['hide','search'].includes(s.phase)){if(Number.isInteger(b.battery)&&b.battery>=0&&b.battery<=100){p.battery=b.battery;p.batteryAt=now;}else{delete p.battery;delete p.batteryAt;}}if(['hide','search'].includes(s.phase)&&b.loc){const l=b.loc;if([l.lat,l.lon,l.acc,l.age].every(Number.isFinite)&&Math.abs(l.lat)<=90&&Math.abs(l.lon)<=180&&l.acc>0&&l.acc<=1000&&l.age>=0&&l.age<=20000&&!l.mock){const next={lat:l.lat,lon:l.lon,acc:l.acc,time:now-l.age};const prev=p.loc;if(!paused(s)&&p.progress&&prev&&prev.time>=(s.resumedAt||0)&&prev.acc<=25&&next.acc<=25){const dt=(next.time-prev.time)/1000,d=distance(prev,next);if(dt>0&&dt<=20&&d<=dt*8+prev.acc+next.acc)p.progress.meters+=Math.max(0,d-Math.max(prev.acc,next.acc));}p.loc=next;p.lastGpsAt=next.time;}else p.loc=null;}else p.loc=null;updateEndgame(s,now);checkMovement(s,p,now);return p;}
if(action==='zone'){if(s.phase!=='hide'||!hiding||hiders(s)[0]?.id!==p.id||s.zone)fail('Strefę można ustawić raz w fazie ukrycia.');const l=loc(p,now);if(distance(CENTER,l)+l.acc>2000)fail('Poza pilotażowym obszarem gry (2 km od centrum).');s.zone={...l};if(s.settings.practice||now>=s.hideUntil){s.hideUntil=now;tick(s,now);}return p;}
if(s.phase!=='search')fail('Poszukiwania jeszcze nie trwają.');
if(action==='photoAnswer'||action==='photoCancel'||action==='photoDecline'){
 const q=s.photoRequest;
 if(!s.settings.photoV1||!q||q.id!==b.id||now>=q.until)fail('To pytanie o zdjęcie nie jest już aktywne.');
 if(action==='photoCancel'||action==='photoDecline'){
  if(action==='photoCancel'?hiding:!hiding)fail('Nie możesz anulować tego pytania.');
  s.photoRequest=null;s.photoNotice={text:action==='photoCancel'?'Szukający anulowali pytanie.':'Chowający odmówili wykonania zdjęcia.',until:now+30000};return p;
 }
 if(!hiding||b.verifiedPhoto!==true)fail('Zdjęcie może przesłać tylko chowający.');
 const asker=s.players.find(x=>x.id===q.byId&&!x.left);if(!asker)fail('Brak autora pytania.');
 s.photos??=[];if(s.photos.length>=PHOTO_MAX)fail('Limit zdjęć w rundzie został osiągnięty.');
 s.photos.push({id:q.id,kind:q.kind,title:q.title,at:now,by:p.name});
 s.photoRequest=null;s.photoNotice={text:'Zdjęcie jest już dostępne.',until:now+30000};
 question(s,asker,now,{type:'photo',photoId:q.id,label:q.title},3);return p;
}
if(action==='practiceReset'){if(!s.settings.practice||hiding)fail('Tylko szukający w trybie próbnym.');s.history=s.history.filter(q=>q.type==='photo');s.thermo=null;return p;}

if(action==='choose'){if(!hiding||!s.offer.length)fail('Brak kart do wyboru.');const c=s.offer.find(c=>c.id===b.id);if(!c)fail('Nieprawidłowa karta.');if(s.hand.length>=5){const i=s.hand.findIndex(c=>c.id===b.discard);if(i<0)fail('Wybierz kartę do odrzucenia.');s.hand.splice(i,1);}s.hand.push(c);s.offerKeep=Math.max(0,(s.offerKeep||1)-1);s.offer=s.offerKeep?s.offer.filter(x=>x.id!==c.id):[];if(!s.offer.length)clearOffer(s);return p;}
if(action==='skipOffer'){if(!s.settings.tacticsV1||!hiding||!s.offer.length||b.id!==s.offerId)fail('Brak aktywnego doboru do pominięcia.');clearOffer(s);return p;}
if(action==='play'){
 if(s.photoRequest)fail('Najpierw odpowiedz na pytanie o zdjęcie lub je odrzuć.');
 if(!hiding||(s.settings.practice&&!s.settings.practiceCardsV1))fail('Karty są dostępne dla chowających w obsługiwanym trybie gry.');
 const i=s.hand.findIndex(c=>c.id===b.id),c=s.hand[i];if(!c||!['curse','ability','challenge'].includes(c.type))fail('Karta niedostępna.');
 if(!s.settings.cardsV2||!c.effect){if(c.type!=='curse'||now<s.curseUntil)fail('Karta niedostępna lub klątwa aktywna.');s.curseUntil=now+c.value*60000;curseNotice(s,p,c,now);s.hand.splice(i,1);return p;}
 if(s.offer.length)fail('Najpierw wybierz kartę z doboru.');
 if(c.type==='curse'){
  canCastCurse(s,now);
  if(c.effect==='radio')s.curseUntil=now+c.value*60000;
  else if(c.effect==='delay')s.cardDelay=c.value;
  else {s.cardLocks??={};s.cardLocks[c.effect]=now+c.value*60000;}
  if(s.settings.tacticsV1&&c.effect!=='delay')s.curseReadyAt=now+c.value*60000+CURSE_GRACE;
 }else if(c.type==='ability'){
  if(c.effect==='extra'){if(s.cardExtra)fail('Dodatkowy dobór już aktywny.');s.cardExtra=c.value;}
  else if(c.effect==='boost'||c.effect==='double'){const target=s.hand.find(x=>x.id===b.target&&x.type==='bonus');if(!target||target.value>=30)fail('Wybierz kartę czasową poniżej 30 minut.');target.value=Math.min(30,c.effect==='double'?target.value*2:target.value+c.value);target.description='Wzmocniony bonus: +'+target.value+' min do wyniku rundy.';}
  else if(c.effect==='redraw'){beginOffer(s,now,c.value,1);}
  else if(c.effect==='bank')s.cardBank=(s.cardBank||0)+c.value;
  else fail('Nieznana zdolność.');
 }else if(c.type==='challenge'){
  canCastCurse(s,now);
  s.cardChallenge=makeChallenge(c,now);
  if(s.settings.tacticsV1)s.curseReadyAt=s.cardChallenge.until+CURSE_GRACE;
 }
 if(c.type==='curse'||c.type==='challenge')curseNotice(s,p,c,now);
 s.hand.splice(i,1);return p;
}
if(action==='solveCard'){const c=s.cardChallenge;if(hiding||!c||c.id!==b.id||c.until<=now||!Number.isInteger(b.answer)||!c.options.includes(b.answer))fail('Wyzwanie nieaktywne.');if(s.settings.tacticsV1&&now<(c.retryAt||0))fail('Poczekaj na kolejną próbę.');if(b.answer!==c.answer){if(!s.settings.tacticsV1)fail('Niepoprawna odpowiedź. Spróbuj ponownie.');c.retryAt=now+CHALLENGE_RETRY;return p;}s.cardChallenge=null;if(s.settings.tacticsV1)s.curseReadyAt=now+CURSE_GRACE;return p;}

if(action==='found'){if(hiding)fail('Szukający zgłasza znalezienie.');const l=loc(p,now);if(distance(l,s.zone)>s.settings.radius+60)fail('Musisz znajdować się blisko strefy.');if(!s.found.includes(p.id))s.found.push(p.id);return p;}
if(action==='confirm'){if(!hiding||!s.found.length)fail('Brak zgłoszenia od szukających.');s.confirmed??=[];if(!s.confirmed.includes(p.id))s.confirmed.push(p.id);if(hiders(s).every(x=>s.confirmed.includes(x.id)))finish(s,now,true);return p;}
if(action==='cancelFound'){if(!hiding)fail('Tylko chowający.');s.found=[];s.confirmed=[];return p;}
if(s.settings.practice&&s.history.length>=50&&['radar','direction','thermoStart','measure','compare','match','scan','photoAsk'].includes(action))fail('Wyczyść testowe obszary przed kolejnym pytaniem.');
if(action==='thermoCancel'){if(s.thermo?.by!==p.id)fail('Tylko autor termometru.');s.thermo=null;return p;}
if(s.photoRequest)fail('Najpierw zakończ pytanie o zdjęcie.');
if(hiding||now<s.curseUntil||now<s.cooldown||s.offer.length)fail('Pytanie niedostępne: odczekaj lub poczekaj na wybór kart.');
if(activeChallenge(s,now))fail('Najpierw rozwiąż wyzwanie lub poczekaj na jego koniec.');
if(publicEffects(s,now).some(e=>blocksQuestion(e.kind,action,b)))fail('To pytanie jest chwilowo zablokowane przez klątwę.');
const l=loc(p,now),z=s.zone,err=l.acc+z.acc;
if(action==='photoAsk'){
 if(!s.settings.photoV1)fail('Pytania ze zdjęciami wymagają wersji 0.5.3 u wszystkich uczestników.');
 if(s.thermo)fail('Najpierw zakończ termometr.');
 if((s.photos||[]).length>=PHOTO_MAX)fail('Limit zdjęć w tej rundzie został osiągnięty.');
 const prompt=PHOTO_PROMPTS.find(x=>x.id===b.kind);if(!prompt)fail('Wybierz prawidłowy rodzaj zdjęcia.');
 s.photoRequest={id:id(),kind:prompt.id,title:prompt.title,instruction:prompt.instruction,by:p.name,byId:p.id,until:Math.min(now+PHOTO_SECONDS*1000,s.searchEnd)};
 s.photoNotice=null;return p;
}
if(['measure','compare','match','scan'].includes(action)&&!s.settings.investigationV1)fail('Wszyscy gracze muszą dołączyć w wersji 0.4.1+.');
if(['measure','compare','match'].includes(action)&&(!s.settings.locationsV2||s.settings.locationVersion!==LOCATION_VERSION))fail('Pomiary i dopasowanie wymagają nowego pokoju oraz wersji 0.4.4+ u wszystkich graczy.');
if(action==='radar'||action==='scan'){if(s.thermo)fail('Najpierw zakończ termometr.');const r=Number(b.radius),allowed=action==='scan'?SCAN_RADII:s.settings.investigationV1?NEW_RADII:RADII;if(!allowed.includes(r))fail('Nieprawidłowy promień.');const d=distance(l,z);if(Math.abs(d-r)<=err)fail('GPS zbyt niepewny na granicy radaru.');question(s,p,now,{type:action,point:l,radius:r,answer:d<r,uncertainty:err},2);return p;}
if(action==='measure'){if(s.thermo)fail('Najpierw zakończ termometr.');const ref=landmark(b.ref),r=distance(l,ref),d=distance(z,ref),margin=err+2*ref.margin;if(Math.abs(d-r)<=margin)fail('Niepewny pomiar: GPS lub położenie punktu odniesienia.');question(s,p,now,{type:'measure',point:ref,radius:r,answer:d<r,uncertainty:margin,label:'Bliżej punktu: '+ref.name},3);return p;}
if(action==='compare'){if(s.thermo)fail('Najpierw zakończ termometr.');const a=landmark(b.a),bref=landmark(b.b);if(a.id===bref.id)fail('Wybierz dwa różne punkty.');const delta=distance(z,bref)-distance(z,a),margin=2*z.acc+a.margin+bref.margin;if(Math.abs(delta)<=margin)fail('GPS zbyt niepewny na granicy porównania.');question(s,p,now,{type:'compare',point:a,end:bref,answer:delta>0,uncertainty:margin,label:'Bliżej '+a.name+' niż '+bref.name},3);return p;}
if(action==='match'){if(s.thermo)fail('Najpierw zakończ termometr.');const points=groupPoints(b.group),ref=nearest(l,points,distance),hidden=nearest(z,points,distance);question(s,p,now,{type:'match',point:ref,others:points.filter(x=>x.id!==ref.id),answer:ref.id===hidden.id,uncertainty:2*z.acc+ref.margin+Math.max(...points.filter(x=>x.id!==ref.id).map(x=>x.margin)),label:'Ten sam najbliższy punkt z grupy co Ty ('+ref.name+')'},3);return p;}
if(action==='direction'){if(s.thermo)fail('Najpierw zakończ termometr.');const dir=b.dir;if(!['north','south','east','west'].includes(dir))fail('Nieprawidłowy kierunek.');const delta=(dir==='north'||dir==='south')?(z.lat-l.lat)*111195:(z.lon-l.lon)*111195*Math.cos(l.lat*Math.PI/180);if(Math.abs(delta)<=err)fail('Pozycja zbyt blisko linii podziału.');question(s,p,now,{type:'direction',point:l,dir,answer:(dir==='north'||dir==='east')?delta>0:delta<0,uncertainty:err},2);return p;}
if(action==='thermoStart'){if(s.thermo)fail('Termometr już trwa.');const meters=s.settings.investigationV1?Number(b.meters??200):200;if(!THERMO_DISTANCES.includes(meters))fail('Nieprawidłowy dystans termometru.');s.thermo={by:p.id,start:l,meters};return p;}
if(action==='thermoEnd'){if(s.thermo?.by!==p.id)fail('Termometr musi zakończyć osoba, która go rozpoczęła.');const a=s.thermo.start;const meters=s.thermo.meters||200;if(distance(a,l)-a.acc-l.acc<meters)fail('Przejdź co najmniej '+meters+' m z uwzględnieniem GPS.');const delta=distance(a,z)-distance(l,z);const e=a.acc+l.acc+2*z.acc;if(Math.abs(delta)<=e)fail('Zbyt niepewny wynik, przejdź dalej.');question(s,p,now,{type:'thermo',point:a,end:l,meters,answer:delta>0,uncertainty:e},3);s.thermo=null;return p;}

fail('Nieznana akcja.');}
