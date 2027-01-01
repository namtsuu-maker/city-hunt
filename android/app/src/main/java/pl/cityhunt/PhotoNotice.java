package pl.cityhunt;

import android.app.*;
import android.content.*;
import android.os.Build;
import org.json.JSONObject;

final class PhotoNotice {
 private static final int ID=52;
 private static final String CHANNEL="room_photo";
 private static String last="";
 static synchronized void clear(Context c){
  if(c==null)return;
  try{c.getSystemService(NotificationManager.class).cancel(ID);}catch(RuntimeException ignored){}
  last="";
 }
 static synchronized void update(Context c,JSONObject s){
  if(c==null)return;
  JSONObject q=s.optJSONObject("photoRequest");
  if(s.optJSONObject("pause")!=null||!Core.tracking||!"search".equals(s.optString("phase"))||!"hider".equals(s.optString("role"))||q==null){if(!last.isEmpty())clear(c);return;}
  String id=q.optString("id");if(id.isEmpty()||id.equals(last))return;
  try{
   if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
   NotificationManager nm=c.getSystemService(NotificationManager.class);
   nm.createNotificationChannel(new NotificationChannel(CHANNEL,"BunSeek — zdjęcia",NotificationManager.IMPORTANCE_DEFAULT));
   if(!nm.areNotificationsEnabled()||nm.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE)return;
   PendingIntent open=PendingIntent.getActivity(c,ID,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   Notification n=new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_camera).setContentTitle("Pytanie o zdjęcie").setContentText(q.optString("title")+" — otwórz BunSeek, aby odpowiedzieć.").setContentIntent(open).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setTimeoutAfter(180000).build();
   nm.notify(ID,n);last=id;
  }catch(RuntimeException ignored){}
 }
}
