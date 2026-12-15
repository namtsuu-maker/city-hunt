export const CENTER={lat:53.45198,lon:17.53169};
export const RADII=[100,250,500,750,1000,1500];
export const distance=(a,b)=>{const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r;const h=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));};
const fail=(msg)=>{throw new Error(msg)};
const id=()=>crypto.randomUUID();
const cards=[['bonus','+5 min',5],['bonus','+10 min',10],['bonus','+15 min',15],['curse','Cisza radiowa — 5 min',5],['curse','Cisza radiowa — 10 min',10]];
function deck(){let a=[];for(let i=0;i<100;i++){let c=cards[i<40?0:i<65?1:i<70?2:i<90?3:4];a.push({id:id(),type:c[0],name:c[1],value:c[2]});}for(let i=a.length-1;i>0;i--){let j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
export function fresh(p,now){return p&&now-p.time<=20000&&p.acc<=25;}
function makePlayer(name){if(typeof name!=='string'||!name.trim()||name.trim().length>24)fail('Podaj nazwę (1–24 znaki).');return {id:id(),token:id()+id(),name:name.trim(),loc:null,team:"B"};}
export function newRoom(name,now,options={}){const p=makePlayer(name);p.team="A";const capacity=Number(options.capacity??4);if(!Number.isInteger(capacity)||capacity<2||capacity>8)fail("Wybierz 2–8 graczy.");const mode=options.mode??"solo";if(!["solo","teams"].includes(mode))fail("Nieprawidłowy tryb.");return {created:now,host:p.id,players:[p],round:-1,phase:'lobby',scores:[],history:[],hand:[],offer:[],deck:[],zone:null,found:[],cooldown:0,curseUntil:0,thermo:null,endgame:false,settings:{hide:25,limit:120,radius:150,capacity,mode},confirmed:[]};}
const mode=s=>s.settings.mode||'solo';
const capacity=s=>s.settings.capacity||4;
const hiders=s=>s.round<0?[]:mode(s)==='teams'?s.players.filter(p=>(p.team||'B')===(s.round===0?'A':'B')):s.players.slice(s.round,s.round+1);
const isHider=(s,p)=>hiders(s).some(x=>x.id===p.id);
const rounds=s=>mode(s)==='teams'?2:s.players.length;
function lobbyHider(s,p){return mode(s)==='teams'?(p.team||'B')==='A':s.players[0]?.id===p.id;}

export function publicView(s,p,now){const hiding=isHider(s,p);return {now,testQuestion:s.phase==='lobby'?(s.testQuestion||null):null,testRole:s.phase==='lobby'?(lobbyHider(s,p)?'hider':'seeker'):null,host:s.host===p.id,me:p.id,role:s.round<0?'lobby':hiding?'hider':'seeker',phase:s.phase,round:s.round+1,totalRounds:rounds(s),zoneLeader:hiding&&hiders(s)[0]?.id===p.id,confirmed:s.confirmed||[],hideUntil:s.hideUntil||0,searchStart:s.searchStart||0,searchEnd:s.searchEnd||0,settings:s.settings,players:s.players.map(x=>({id:x.id,name:x.name,team:x.team||"B",loc:(x.id===p.id||(s.phase==='search'&&!hiding&&!isHider(s,x)))&&fresh(x.loc,now)?x.loc:null})),zone:hiding?s.zone:null,history:s.history,hand:hiding?s.hand:[],offer:hiding?s.offer:[],handCount:s.hand.length,curseUntil:s.curseUntil,cooldown:s.cooldown,thermo:s.thermo,endgame:hiding?s.endgame:false,scores:s.scores,found:s.found,zoneSet:hiding&&!!s.zone};}
function resetRound(s,now){s.testQuestion=null;s.round++;s.phase='hide';s.hideUntil=now+s.settings.hide*60000;s.searchStart=0;s.searchEnd=0;s.zone=null;s.history=[];s.hand=[];s.offer=[];s.deck=deck();s.found=[];s.confirmed=[];s.cooldown=0;s.curseUntil=0;s.thermo=null;s.endgame=false;for(const p of s.players)p.loc=null;}
function finish(s,now){const bonus=s.hand.filter(c=>c.type==='bonus').reduce((n,c)=>n+c.value,0);const seconds=Math.floor(Math.max(0,Math.min(now,s.searchEnd)-s.searchStart)/1000);const hs=hiders(s);s.scores.push({id:mode(s)==='teams'?'team-'+hs[0].team:hs[0].id,name:mode(s)==='teams'?'Chowający w rundzie '+(s.round+1)+' ('+hs.map(x=>x.name).join(', ')+')':hs[0].name,seconds,bonus,total:seconds+bonus*60});s.phase=s.round===rounds(s)-1?'finished':'between';s.offer=[];s.thermo=null;for(const p of s.players)p.loc=null;s.zone=null;}
export function tick(s,now){if(s.phase==='hide'&&now>=s.hideUntil&&s.zone){s.phase='search';s.searchStart=s.hideUntil;s.searchEnd=s.searchStart+s.settings.limit*60000;return true;}if(s.phase==='search'&&now>=s.searchEnd){finish(s,now);return true;}return false;}
function loc(p,now){if(!fresh(p.loc,now))fail('Potrzebny świeży GPS z dokładnością do 25 m.');return p.loc;}
function question(s,p,now,entry,count){s.history.push({...entry,time:now,by:p.name});if(!s.settings.practice){s.cooldown=now+4*60000;s.offer=s.deck.splice(0,count);}}
export function apply(s,token,action,b,now){if(action==='join'){if(s.phase!=='lobby'||s.players.length>=capacity(s))fail('Pokój pełny lub gra trwa.');const p=makePlayer(b.name);s.players.push(p);return p;}
const p=s.players.find(x=>x.token===token);if(!p)fail('Nieprawidłowa sesja.');const hiding=isHider(s,p);
if(action==='leave'){if(s.phase==='lobby'){s.testQuestion=null;s.players=s.players.filter(x=>x.id!==p.id);if(s.host===p.id)s.host=s.players[0]?.id||null;}else if(s.phase==='finished'){p.loc=null;p.token=id();}else fail('Podczas rundy użyj Zakończ grę lub zatrzymaj GPS.');return p;}
if(action==='abort'){if(p.id!==s.host)fail('Tylko gospodarz.');s.phase='finished';s.zone=null;s.hand=[];s.offer=[];s.thermo=null;for(const x of s.players)x.loc=null;return p;}
if(action==='team'){if(s.phase!=='lobby'||mode(s)!=='teams')fail('Drużyny wybiera się w poczekalni.');if(!['A','B'].includes(b.team))fail('Nieprawidłowa drużyna.');const target=b.id?s.players.find(x=>x.id===b.id):p;if(!target||(target.id!==p.id&&p.id!==s.host))fail('Brak uprawnień.');if(target.team!==b.team){target.team=b.team;s.testQuestion=null;}return p;}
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
if(action==='start'){if(p.id!==s.host||s.phase!=='lobby'||s.players.length!==capacity(s))fail('Potrzeba '+capacity(s)+' graczy i gospodarza.');if(mode(s)==='teams'&&(!s.players.some(x=>x.team==='A')||!s.players.some(x=>x.team==='B')))fail('Obie drużyny muszą mieć graczy.');for(const [k,min,max] of [['hide',1,60],['limit',5,240],['radius',50,400]]){const v=Number(b[k]??s.settings[k]);if(!Number.isInteger(v)||v<min||v>max)fail('Nieprawidłowe ustawienia.');s.settings[k]=v;}s.settings.practice=b.practice===true;resetRound(s,now);return p;}
if(action==='next'){if(p.id!==s.host||s.phase!=='between')fail('Tylko gospodarz może rozpocząć rundę.');resetRound(s,now);return p;}
if(action==='sync'){if(['hide','search'].includes(s.phase)&&b.loc){const l=b.loc;if([l.lat,l.lon,l.acc,l.age].every(Number.isFinite)&&Math.abs(l.lat)<=90&&Math.abs(l.lon)<=180&&l.acc>0&&l.acc<=1000&&l.age>=0&&l.age<=20000&&!l.mock){p.loc={lat:l.lat,lon:l.lon,acc:l.acc,time:now-l.age};}else p.loc=null;}else p.loc=null;if(s.phase==='search'&&!hiding&&s.zone&&fresh(p.loc,now)&&distance(s.zone,p.loc)+p.loc.acc+s.zone.acc<=s.settings.radius)s.endgame=true;return p;}
if(action==='zone'){if(s.phase!=='hide'||!hiding||hiders(s)[0]?.id!==p.id||s.zone)fail('Strefę można ustawić raz w fazie ukrycia.');const l=loc(p,now);if(distance(CENTER,l)+l.acc>2000)fail('Poza pilotażowym obszarem gry (2 km od centrum).');s.zone={...l};if(s.settings.practice||now>=s.hideUntil){s.hideUntil=now;tick(s,now);}return p;}
if(s.phase!=='search')fail('Poszukiwania jeszcze nie trwają.');
if(action==='practiceReset'){if(!s.settings.practice||hiding)fail('Tylko szukający w trybie próbnym.');s.history=[];s.thermo=null;return p;}

if(action==='choose'){if(!hiding||!s.offer.length)fail('Brak kart do wyboru.');const c=s.offer.find(c=>c.id===b.id);if(!c)fail('Nieprawidłowa karta.');if(s.hand.length>=5){const i=s.hand.findIndex(c=>c.id===b.discard);if(i<0)fail('Wybierz kartę do odrzucenia.');s.hand.splice(i,1);}s.hand.push(c);s.offer=[];return p;}
if(action==='play'){if(!hiding)fail('Tylko chowający.');const i=s.hand.findIndex(c=>c.id===b.id&&c.type==='curse');if(i<0||now<s.curseUntil)fail('Karta niedostępna lub klątwa aktywna.');s.curseUntil=now+s.hand[i].value*60000;s.hand.splice(i,1);return p;}
if(action==='found'){if(hiding)fail('Szukający zgłasza znalezienie.');const l=loc(p,now);if(distance(l,s.zone)>s.settings.radius+60)fail('Musisz znajdować się blisko strefy.');if(!s.found.includes(p.id))s.found.push(p.id);return p;}
if(action==='confirm'){if(!hiding||!s.found.length)fail('Brak zgłoszenia od szukających.');s.confirmed??=[];if(!s.confirmed.includes(p.id))s.confirmed.push(p.id);if(hiders(s).every(x=>s.confirmed.includes(x.id)))finish(s,now);return p;}
if(action==='cancelFound'){if(!hiding)fail('Tylko chowający.');s.found=[];s.confirmed=[];return p;}
if(s.settings.practice&&s.history.length>=50&&['radar','direction','thermoStart'].includes(action))fail('Wyczyść testowe obszary przed kolejnym pytaniem.');
if(hiding||now<s.curseUntil||now<s.cooldown||s.offer.length)fail('Pytanie niedostępne: odczekaj lub poczekaj na wybór kart.');
const l=loc(p,now),z=s.zone,err=l.acc+z.acc;
if(action==='radar'){if(s.thermo)fail('Najpierw zakończ termometr.');const r=Number(b.radius);if(!RADII.includes(r))fail('Nieprawidłowy promień.');const d=distance(l,z);if(Math.abs(d-r)<=err)fail('GPS zbyt niepewny na granicy radaru.');question(s,p,now,{type:'radar',point:l,radius:r,answer:d<r,uncertainty:err},2);return p;}
if(action==='direction'){if(s.thermo)fail('Najpierw zakończ termometr.');const dir=b.dir;if(!['north','south','east','west'].includes(dir))fail('Nieprawidłowy kierunek.');const delta=(dir==='north'||dir==='south')?(z.lat-l.lat)*111195:(z.lon-l.lon)*111195*Math.cos(l.lat*Math.PI/180);if(Math.abs(delta)<=err)fail('Pozycja zbyt blisko linii podziału.');question(s,p,now,{type:'direction',point:l,dir,answer:(dir==='north'||dir==='east')?delta>0:delta<0,uncertainty:err},2);return p;}
if(action==='thermoStart'){if(s.thermo)fail('Termometr już trwa.');s.thermo={by:p.id,start:l};return p;}
if(action==='thermoEnd'){if(s.thermo?.by!==p.id)fail('Termometr musi zakończyć osoba, która go rozpoczęła.');const a=s.thermo.start;if(distance(a,l)-a.acc-l.acc<200)fail('Przejdź co najmniej 200 m z uwzględnieniem GPS.');const delta=distance(a,z)-distance(l,z);const e=a.acc+l.acc+2*z.acc;if(Math.abs(delta)<=e)fail('Zbyt niepewny wynik, przejdź dalej.');question(s,p,now,{type:'thermo',point:a,end:l,answer:delta>0,uncertainty:e},3);s.thermo=null;return p;}
if(action==='thermoCancel'){if(s.thermo?.by!==p.id)fail('Tylko autor termometru.');s.thermo=null;return p;}
fail('Nieznana akcja.');}
