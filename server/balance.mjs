import {REWARDS} from './investigation.mjs';
export const OFFER_TIMEOUT=75000;
export const CURSE_GRACE=30000;
export const CHALLENGE_RETRY=8000;
export const LEVELS=Object.freeze({
 easy:{name:'Łatwy dla szukających',draw:-1,delay:-1},
 normal:{name:'Standardowy',draw:0,delay:0},
 hard:{name:'Trudny dla szukających',draw:1,delay:2}
});
const minutes={radar:3,direction:3,thermo:4,measure:4,compare:4,match:4,scan:5,photo:4};
export function validLevel(level){return typeof level==='string'&&Object.hasOwn(LEVELS,level);}
export function terms(settings,type,legacyCount=2){
 const reward=type==='photo'&&settings.photoV1?[3,1]:settings.investigationV1?REWARDS[type]:null;
 const modern=settings.tacticsV1===true,level=validLevel(settings.difficulty)?LEVELS[settings.difficulty]:LEVELS.normal;
 const enabled=!settings.practice||settings.practiceCardsV1;
 if(!enabled)return {draw:0,keep:0,minutes:0};
 const draw=Math.max(1,(reward?.[0]??legacyCount)+(modern?level.draw:0));
 const keep=Math.min(draw,(reward?.[1]??1)-(modern&&level===LEVELS.easy&&type==='scan'?1:0));
 return {draw,keep,minutes:settings.practice?0:modern?Math.max(1,(minutes[type]??4)+level.delay):4};
}
export function balanceView(settings){
 if(!settings.tacticsV1)return null;
 return {difficulty:settings.difficulty,name:LEVELS[settings.difficulty]?.name||LEVELS.normal.name,
  offerSeconds:OFFER_TIMEOUT/1000,curseGraceSeconds:CURSE_GRACE/1000,
  questions:Object.fromEntries([...Object.keys(REWARDS),...(settings.photoV1?['photo']:[])].map(type=>[type,terms(settings,type)]))};
}
// Legacy radar curses also cover scanning. New curses have individually scoped blocks.
export function blocksQuestion(kind,action,args={}){
 return kind===action||(kind==='radar'&&action==='scan')||
  (kind==='atlas'&&['measure','compare','match'].includes(action))||
  (kind==='wideRadar'&&action==='radar'&&Number(args.radius)>500);
}
