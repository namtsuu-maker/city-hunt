package pl.cityhunt;
final class SyncGate {
 private boolean queued=false,reconnectPending=false;
 private int failures=0;
 private long next=0;
 synchronized boolean acquire(long now,boolean manual){
  if(queued||(!manual&&now<next))return false;
  queued=true;return true;
 }
 synchronized void finish(long now,boolean ok){
  if(ok){failures=0;next=now+4000;}
  else if(reconnectPending){failures=0;next=now;}
  else{failures=Math.min(5,failures+1);next=now+Math.min(30000L,2000L<<failures);}
  queued=false;reconnectPending=false;
 }
 synchronized void reconnect(){failures=0;next=0;reconnectPending=queued;}
 synchronized void reset(){failures=0;next=0;reconnectPending=false;}
 synchronized long waitMs(long now){return Math.max(0,next-now);}
}
