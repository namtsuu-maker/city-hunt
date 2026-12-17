package pl.cityhunt;

/** Location times use elapsed realtime. Never prefer a rough network fix over a usable GPS fix. */
final class GpsPolicy {
 static boolean accept(long prev,float accuracy,long next,float nextAccuracy,long now){
  if(next>now||now-next>20000||!Float.isFinite(nextAccuracy)||nextAccuracy<=0)return false;
  if(prev<0)return true;
  if(next<prev)return false;
  if(next==prev)return nextAccuracy<accuracy;
  if(now-prev>20000)return true;
  if(accuracy<=25&&nextAccuracy>25)return false;
  if(nextAccuracy<=25&&accuracy>25)return true;
  return nextAccuracy<=accuracy+5||next-prev>=8000;
 }
 static boolean inRound(String phase){return "hide".equals(phase)||"search".equals(phase);}
}
