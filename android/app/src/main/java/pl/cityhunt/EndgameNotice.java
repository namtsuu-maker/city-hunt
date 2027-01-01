package pl.cityhunt;
import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONObject;

final class EndgameNotice {
 private static final String CHANNEL="endgame";
 private static final int NOTICE=47;
 static void clear(Context c){
  if(c==null)return;
  try{c.getSystemService(NotificationManager.class).cancel(NOTICE);}catch(Exception ignored){}
 }
 static void update(Context c,SharedPreferences prefs,String code,JSONObject state){
  if(c==null||prefs==null)return;
  try{
   if(state.optJSONObject("pause")!=null||!"hider".equals(state.optString("role"))||!"search".equals(state.optString("phase"))||code.isEmpty()){
    clear(c);return;
   }
   if(!state.has("endgameSerial"))return; // Old worker.
   boolean stop=state.optBoolean("endgame");
   int serial=state.optInt("endgameSerial",0);
   if(!stop&&(serial==0||!state.optBoolean("proximityKnown")))return;
   String key=prefs.getString("url","")+":"+code+":"+state.optInt("round")+":"+state.optLong("searchStart")+":"+serial+":"+stop;
   if(key.equals(prefs.getString("endgameNoticeKey","")))return;
   if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
   NotificationManager nm=c.getSystemService(NotificationManager.class);
   NotificationChannel channel=new NotificationChannel(CHANNEL,"BunSeek — Endgame",NotificationManager.IMPORTANCE_HIGH);
   channel.enableVibration(true);
   nm.createNotificationChannel(channel);
   if(!nm.areNotificationsEnabled()||nm.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE)return;
   PendingIntent open=PendingIntent.getActivity(c,47,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   String title=stop?"ENDGAME — zatrzymaj się!":"Endgame zakończony";
   String detail=stop?"Szukający jest w strefie lub do 50 m od jej granicy. Pozostań w bezpiecznym miejscu.":"Wszyscy szukający oddalili się. Możesz znów poruszać się wewnątrz strefy.";
   Notification n=new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_alert).setContentTitle(title).setContentText(detail).setStyle(new Notification.BigTextStyle().bigText(detail)).setContentIntent(open).setAutoCancel(true).setCategory(Notification.CATEGORY_EVENT).setVisibility(Notification.VISIBILITY_PRIVATE).build();
   nm.notify(NOTICE,n);
   prefs.edit().putString("endgameNoticeKey",key).apply();
  }catch(Exception ignored){/* A notification failure must never break GPS synchronization. */}
 }
}
