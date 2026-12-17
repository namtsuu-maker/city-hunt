package pl.cityhunt;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** One separate, private notification. Never replace the Endgame alert. */
final class FieldNotice {
 private static final String CHANNEL="round_status";
 private static final int ID=50;
 private static String last="",room="";
 private static long entered;
 static synchronized void clear(Context c){
  if(c==null)return;
  try{c.getSystemService(NotificationManager.class).cancel(ID);}catch(Exception ignored){}
  last="";room="";
 }
 static synchronized void update(Context c,String code,JSONObject s){
  if(c==null)return;
  try{
   if(!Core.tracking||code.isEmpty()||!"search".equals(s.optString("phase"))){
    if(!room.isEmpty())clear(c);
    return;
   }
   long now=s.optLong("now");
   String key=code+"|"+s.optString("me")+"|"+s.optLong("searchStart");
   if(!key.equals(room)){clear(c);room=key;entered=now;}
   boolean moved="hider".equals(s.optString("role"))&&s.optBoolean("endgame")&&"moved".equals(s.optString("motion"));
   StringBuilder missing=new StringBuilder();
   JSONArray people=s.optJSONArray("players");
   if(people!=null&&now-entered>=20000)for(int i=0;i<people.length();i++){
    JSONObject p=people.optJSONObject(i);
    if(p==null||"ok".equals(p.optString("gpsStatus","ok")))continue;
    if(missing.length()>0)missing.append(", ");
    missing.append(p.optString("id").equals(s.optString("me"))?"Ty":p.optString("name"));
   }
   String marker=moved?"stop-"+s.optInt("endgameSerial"):missing.toString();
   if(last.equals(marker))return;
   NotificationManager nm=c.getSystemService(NotificationManager.class);
   if(marker.isEmpty()){nm.cancel(ID);last="";return;}
   if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
   NotificationChannel ch=new NotificationChannel(CHANNEL,"BunSeek — GPS i ruch",NotificationManager.IMPORTANCE_DEFAULT);
   nm.createNotificationChannel(ch);
   if(!nm.areNotificationsEnabled()||nm.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE)return;
   PendingIntent open=PendingIntent.getActivity(c,ID,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   String title=moved?"Endgame — GPS wykrył ruch":"Brak dokładnego GPS";
   String detail=moved?"Pozostań w bezpiecznym miejscu. Pomiar jest orientacyjny.":missing.toString();
   Notification n=new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle(title).setContentText(detail).setStyle(new Notification.BigTextStyle().bigText(detail)).setContentIntent(open).setAutoCancel(true).setOnlyAlertOnce(!moved).setVisibility(Notification.VISIBILITY_PRIVATE).setTimeoutAfter(90000).build();
   nm.notify(ID,n);last=marker;
  }catch(Exception ignored){/* A disabled channel must not affect game sync. */}
 }
}
