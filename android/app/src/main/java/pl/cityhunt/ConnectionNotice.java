package pl.cityhunt;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Warn once per outage while the user has explicitly enabled background tracking. */
final class ConnectionNotice {
 private static final String CHANNEL="room_connection";
 private static final int ID=51;
 private static boolean shown=false,initialized=false;
 static synchronized void clear(Context c){
  if(c==null||(!shown&&initialized))return;
  try{c.getSystemService(NotificationManager.class).cancel(ID);}catch(RuntimeException ignored){}
  shown=false;initialized=true;
 }
 static synchronized void check(Context c){
  if(c==null)return;
  if(!Core.tracking||!Core.wantsTracking()||Core.sessionInvalid||!GpsPolicy.inRound(Core.state.optString("phase"))){
   clear(c);return;
  }
  long age=Core.syncAge();
  if(age<0||age<=20000){clear(c);return;}
  if(shown)return;
  try{
   if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
   NotificationManager nm=c.getSystemService(NotificationManager.class);
   NotificationChannel channel=new NotificationChannel(CHANNEL,"BunSeek — połączenie",NotificationManager.IMPORTANCE_DEFAULT);
   nm.createNotificationChannel(channel);
   if(!nm.areNotificationsEnabled()||nm.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE)return;
   PendingIntent open=PendingIntent.getActivity(c,ID,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   String detail="Próbujemy odzyskać połączenie. Stan rundy może być nieaktualny. Otwórz grę, aby sprawdzić.";
   Notification n=new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_alert).setContentTitle("BunSeek — brak kontaktu z pokojem").setContentText(detail).setStyle(new Notification.BigTextStyle().bigText(detail)).setContentIntent(open).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build();
   nm.notify(ID,n);shown=true;initialized=true;
  }catch(RuntimeException ignored){}
 }
}
