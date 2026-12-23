export const PHOTO_SECONDS=180;
export const PHOTO_MAX=8;
export const PHOTO_BYTES=90000;
export const PHOTO_BODY_LIMIT=125000;
export const PHOTO_PROMPTS=Object.freeze([
 {id:'ground',title:'Podłoże pod łapami',instruction:'Pokaż fragment nawierzchni widocznej z miejsca, w którym się chowasz.'},
 {id:'skyline',title:'Niebo i horyzont',instruction:'Pokaż kawałek nieba i widoczną linię drzew lub zabudowy z aktualnego miejsca.'},
 {id:'detail',title:'Detal otoczenia',instruction:'Pokaż jeden widoczny detal roślinności lub publicznej infrastruktury.'},
 {id:'view',title:'Widok przed Tobą',instruction:'Pokaż bezpieczny fragment widoku przed sobą, bez osób, tablic rejestracyjnych i wnętrz prywatnych.'}
]);
export const photoKey=id=>'photo:'+id;
export function isPhotoId(id){return typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);}
export function expirePhoto(s,now){
 if(s.phase!=='search'||!s.photoRequest||s.photoRequest.until>now)return false;
 s.photoNotice={text:'Czas na zdjęcie upłynął. Pytanie anulowano bez nagrody.',until:now+30000};
 s.photoRequest=null;return true;
}
export function clearPhotos(s){s.photos=[];s.photoRequest=null;s.photoNotice=null;}
export function photoPermission(s,token,id){
 const p=s.players.find(x=>x.token===token&&!x.left);
 if(!p)throw Error('Nieprawidłowa sesja.');
 if(s.phase!=='search'||!s.settings.photoV1||!isPhotoId(id)||!(s.photos||[]).some(x=>x.id===id))throw Error('Zdjęcie nie jest dostępne w tej rundzie.');
 return p;
}
// Native camera output is re-encoded as a small baseline JPEG. Strip APP/COM segments,
// including EXIF/GPS, and reject malformed images, extra data and oversized dimensions.
export function cleanJpeg(input){
 const bad=()=>{throw Error('Nieprawidłowe zdjęcie JPEG. Zrób je ponownie.');};
 if(typeof input!=='string'||input.length<12||input.length>Math.ceil(PHOTO_BYTES/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/).test(input)||input.length%4!==0)bad();
 let raw;try{raw=atob(input);}catch{bad();}
 if(raw.length>PHOTO_BYTES||raw.charCodeAt(0)!==255||raw.charCodeAt(1)!==216)bad();
 const u=i=>raw.charCodeAt(i),word=i=>(u(i)<<8)|u(i+1);
 let i=2,out=raw.slice(0,2),frame=false;
 while(i<raw.length){
  if(u(i)!==255)bad();const start=i;
  while(u(i)===255)i++;
  const marker=u(i++);if(!Number.isFinite(marker)||i+2>raw.length)bad();
  const length=word(i),end=i+length;if(length<2||end>raw.length)bad();
  if(marker===0xc0){
   if(frame||length<11||u(i+2)!==8)bad();
   const h=word(i+3),w=word(i+5),n=u(i+7);
   if(w<1||h<1||w>960||h>960||![1,3].includes(n)||length!==8+3*n)bad();frame=true;
  }
  if(marker===0xda){
   if(!frame||length<8)bad();
   let j=end;
   while(j<raw.length){
    if(u(j++)!==255)continue;
    while(u(j)===255)j++;
    const m=u(j++);
    if(m===0||m>=0xd0&&m<=0xd7)continue;
    if(m===0xd9&&j===raw.length)return btoa(out+raw.slice(start,j));
    bad();
   }
   bad();
  }
  if(marker===0xc0||marker===0xdb||marker===0xc4||marker===0xdd)out+=raw.slice(start,end);
  else if(!(marker>=0xe0&&marker<=0xef||marker===0xfe))bad();
  i=end;
 }
 bad();
}
