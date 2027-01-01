package pl.cityhunt;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Room-scoped reminders from confirmed server snapshots. Persist event IDs, not photos or GPS. */
final class QolNotice {
 private static final String CHANNEL="bunseek_game_alerts";
 private static final int PAUSE=61,COOLDOWN=62,PHOTO=63,HIDE=64,BATTERY=65;
 private static final int[] NOTICES={PAUSE,COOLDOWN,PHOTO,HIDE,BATTERY};
 static int battery(Context c){
  if(c==null)return -1;
  try{
   Intent b=c.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
   if(b==null)return -1;
   int level=b.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL,-1),scale=b.getIntExtra(android.os.BatteryManager.EXTRA_SCALE,-1);
   return level<0||scale<=0||level>scale?-1:Math.round(level*100f/scale);
  }catch(RuntimeException e){return -1;}
 }
 static synchronized void clear(Context c){
  if(c==null)return;
  try{NotificationManager nm=c.getSystemService(NotificationManager.class);for(int n:NOTICES)nm.cancel(n);}catch(RuntimeException ignored){}
 }
 private static boolean post(Context c,int id,String title,String message){
  try{
   if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return false;
   NotificationManager nm=c.getSystemService(NotificationManager.class);
   NotificationChannel channel=new NotificationChannel(CHANNEL,"BunSeek — rozgrywka",NotificationManager.IMPORTANCE_HIGH);
   channel.enableVibration(true);
   nm.createNotificationChannel(channel);
   if(!nm.areNotificationsEnabled()||nm.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
   PendingIntent open=PendingIntent.getActivity(c,id,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   Notification n=new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(message).setStyle(new Notification.BigTextStyle().bigText(message)).setContentIntent(open).setCategory(Notification.CATEGORY_EVENT).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setTimeoutAfter(120000).build();
   nm.notify(id,n);return true;
  }catch(RuntimeException e){return false;}
 }
 private static void cancel(Context c,int id){try{c.getSystemService(NotificationManager.class).cancel(id);}catch(RuntimeException ignored){}}
 static synchronized void update(Context c,String code,JSONObject s){
  if(c==null)return;
  try{
   String phase=s.optString("phase"),round=s.optString("qolRound","");
   if(code.isEmpty()||round.isEmpty()||"null".equals(round)||!("hide".equals(phase)||"search".equals(phase))){clear(c);return;}
   android.content.SharedPreferences prefs=c.getSharedPreferences("cityhunt_qol_events",0);
   String key=Core.get("url")+"|"+code+"|"+s.optString("me")+"|"+round;
   boolean same=key.equals(prefs.getString("room",""));
   if(!same){clear(c);prefs.edit().clear().putString("room",key).commit();}
   JSONObject pause=s.optJSONObject("pause");
   long now=s.optLong("now"),gameNow=pause==null?now:pause.optLong("at",now);
   if(pause!=null){
    String id=pause.optString("id","");
    if(!id.isEmpty()&&!id.equals(prefs.getString("pause",""))&&post(c,PAUSE,"Gra wstrzymana","Pauza: "+pause.optString("by","Gracz")+". Pozostań w bezpiecznym miejscu."))prefs.edit().putString("pause",id).apply();
    cancel(c,COOLDOWN);cancel(c,HIDE);
   }else{
    String last=s.optString("lastPauseId","");
    if(!last.isEmpty()&&last.equals(prefs.getString("pause",""))&&!last.equals(prefs.getString("resume",""))&&post(c,PAUSE,"Gra wznowiona","Możecie wrócić do rozgrywki."))prefs.edit().putString("resume",last).apply();
   }
   if("hide".equals(phase)){
    long remaining=s.optLong("hideUntil")-gameNow;
    if(pause==null&&remaining>0&&remaining<=60000&&!prefs.getBoolean("hideWarn",false)&&post(c,HIDE,"Ostatnia minuta ukrywania","Do rozpoczęcia poszukiwań pozostało maksymalnie 60 sekund."))prefs.edit().putBoolean("hideWarn",true).apply();
   }else cancel(c,HIDE);
   if("search".equals(phase)&&"seeker".equals(s.optString("role"))){
    String cd=s.optString("cooldownId","");
    long until=s.optLong("cooldown");
    if(!cd.isEmpty()&&!"null".equals(cd)&&until>0){
     if(until>gameNow)prefs.edit().putString("cooldownPending",cd).apply();
     else if(pause==null&&cd.equals(prefs.getString("cooldownPending",""))&&!cd.equals(prefs.getString("cooldownDone",""))){
      String detail=s.optBoolean("waitingForCards")?"Chowający nadal wybiera karty.":s.optLong("curseUntil")>now||s.optJSONObject("cardChallenge")!=null?"Klątwa lub wyzwanie nadal może blokować pytania.":"Możesz wrócić do centrum śledztwa.";
      if(post(c,COOLDOWN,"Cooldown pytania zakończony",detail))prefs.edit().putString("cooldownDone",cd).apply();
     }
    }
    JSONArray photos=s.optJSONArray("photos");JSONObject latest=photos==null||photos.length()==0?null:photos.optJSONObject(photos.length()-1);
    if(latest!=null){
     String id=latest.optString("id");
     if(!id.isEmpty()&&!id.equals(prefs.getString("photo",""))&&post(c,PHOTO,"Nowa odpowiedź fotograficzna",latest.optString("title","Zdjęcie")+" — otwórz BunSeek, aby zobaczyć."))prefs.edit().putString("photo",id).apply();
    }
   }else{cancel(c,COOLDOWN);cancel(c,PHOTO);}
   // Host receives team alerts; every player receives their own. Re-arm only above 25%.
   JSONArray players=s.optJSONArray("players");StringBuilder low=new StringBuilder();android.content.SharedPreferences.Editor edit=prefs.edit();boolean changed=false;
   if(players!=null)for(int i=0;i<players.length();i++){
    JSONObject p=players.optJSONObject(i);if(p==null)continue;String id=p.optString("id");if(id.isEmpty()||(!s.optBoolean("host")&&!id.equals(s.optString("me"))))continue;
    int battery=p.optInt("battery",-1);
    if(battery<0||battery>100)continue;
    String marker="battery:"+id;int seen=prefs.getInt(marker,0),level=battery<=10?2:battery<=20?1:0;
    if(battery>=25&&seen!=0){edit.remove(marker);changed=true;}
    if(level>seen){if(low.length()>0)low.append(", ");low.append(id.equals(s.optString("me"))?"Ty":p.optString("name")).append(" — ").append(battery).append("%");edit.putInt(marker,level);}
   }
   if(low.length()>0){if(post(c,BATTERY,"Niski poziom baterii",low.toString()))edit.apply();}
   else if(changed)edit.apply();
  }catch(RuntimeException ignored){/* A notification must never break synchronization. */}
 }
}
