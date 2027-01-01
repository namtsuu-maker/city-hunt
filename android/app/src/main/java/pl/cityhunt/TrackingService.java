package pl.cityhunt;
import android.app.*;import android.content.*;import android.location.*;import android.os.*;import android.Manifest;import android.content.pm.PackageManager;
public class TrackingService extends Service implements LocationListener {
 final Handler h=new Handler(Looper.getMainLooper()); LocationManager lm; volatile boolean running=false; final Runnable poll=new Runnable(){public void run(){if(!running)return;if(!Core.wantsTracking()||Core.sessionInvalid){stopSelf();return;}ConnectionNotice.check(TrackingService.this);Core.scheduleSync(false);h.postDelayed(this,2000);}};
 @Override public int onStartCommand(Intent intent,int flags,int startId){Core.init(this);if(intent!=null&&"stop".equals(intent.getAction())){Core.forgetTracking();stopSelf();return START_NOT_STICKY;}if(!Core.wantsTracking()||Core.sessionInvalid){stopSelf();return START_NOT_STICKY;}if(running)return START_NOT_STICKY; if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){stopSelf();return START_NOT_STICKY;}NotificationManager nm=getSystemService(NotificationManager.class);nm.createNotificationChannel(new NotificationChannel("gps","GPS BunSeek",NotificationManager.IMPORTANCE_LOW));PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,TrackingService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);Notification n=new Notification.Builder(this,"gps").setContentTitle("BunSeek — GPS aktywny").setContentText("GPS i synchronizacja działają w tle. Dotknij, aby wrócić.").setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentIntent(open).setOngoing(true).addAction(new Notification.Action.Builder(null,"Zatrzymaj GPS",stop).build()).build();startForeground(11,n);running=true;Core.tracking=true;Core.location=null;lm=getSystemService(LocationManager.class);boolean registered=false;
 for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER})try{lm.requestLocationUpdates(provider,provider.equals(LocationManager.GPS_PROVIDER)?2000:5000,0,this);registered=true;}catch(Exception ignored){}
 if(!registered){Core.error="GPS: nie udało się uruchomić dostawców lokalizacji.";stopSelf();return START_NOT_STICKY;}
 updateProviderStatus();h.post(poll);return START_NOT_STICKY;}
 private void updateProviderStatus(){try{Core.gpsIssue=lm!=null&&(lm.isProviderEnabled(LocationManager.GPS_PROVIDER)||lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER))?"":"Lokalizacja systemowa wyłączona. Włącz ją w telefonie.";}catch(Exception e){Core.gpsIssue="Nie można sprawdzić ustawień GPS.";}if(!Core.gpsIssue.isEmpty()){Core.location=null;if(running)Core.scheduleSync(false);}}
 @Override public void onProviderEnabled(String provider){updateProviderStatus();}
 @Override public void onProviderDisabled(String provider){updateProviderStatus();}
 @Override public void onLocationChanged(Location l){if(!running||!Core.wantsTracking()||l==null||!l.hasAccuracy()||!Float.isFinite(l.getAccuracy())||l.getAccuracy()<=0)return;long age=SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos();if(age<0||age>20000000000L)return;boolean mock=Build.VERSION.SDK_INT>=31?l.isMock():l.isFromMockProvider();if(mock){Core.location=null;Core.gpsIssue="Wykryto symulowaną lokalizację.";Core.scheduleSync(false);return;}
  Core.gpsIssue="";Location old=Core.location;
  if(GpsPolicy.accept(old==null?-1:old.getElapsedRealtimeNanos()/1000000L,old==null?0:old.getAccuracy(),l.getElapsedRealtimeNanos()/1000000L,l.getAccuracy(),SystemClock.elapsedRealtime())){
   Core.location=new Location(l);
   if(GpsPolicy.inRound(Core.state.optString("phase")))Core.scheduleSync(false);
  }
 }
 @Override public void onDestroy(){running=false;Core.tracking=false;Core.location=null;ConnectionNotice.clear(this);PhotoNotice.clear(this);QolNotice.clear(this);FieldNotice.clear(this);
  // No coordinates after stop. Let the server expire the last fix immediately if online.
  if(!Core.sessionInvalid&&GpsPolicy.inRound(Core.state.optString("phase")))Core.scheduleSync(true);
  Core.gpsIssue="";h.removeCallbacksAndMessages(null);if(lm!=null)try{lm.removeUpdates(this);}catch(Exception ignored){}stopForeground(true);super.onDestroy();}
 @Override public IBinder onBind(Intent i){return null;}
}
