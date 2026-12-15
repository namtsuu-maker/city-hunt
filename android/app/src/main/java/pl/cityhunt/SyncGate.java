package pl.cityhunt;
final class SyncGate {
 private boolean queued=false;
 private int failures=0;
 private long next=0;
 synchronized boolean acquire(long now,boolean manual){
  if(queued||(!manual&&now<next))return false;
  queued=true;return true;
 }
 synchronized void finish(long now,boolean ok){
  if(ok){failures=0;next=now+4000;}
  else{failures=Math.min(5,failures+1);next=now+Math.min(30000L,2000L<<failures);}
  queued=false;
 }
 synchronized void reset(){failures=0;next=0;}
 synchronized long waitMs(long now){return Math.max(0,next-now);}
}
