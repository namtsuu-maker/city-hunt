package pl.cityhunt;
import android.content.*;import android.location.Location;import android.os.*;import org.json.*;import java.net.*;import java.io.*;import java.nio.charset.StandardCharsets;import java.util.concurrent.*;
final class Core {
 static final ExecutorService queue=Executors.newSingleThreadExecutor();
 static volatile JSONObject state=new JSONObject(); static volatile Location location;
 static volatile String error=""; static volatile boolean tracking=false; static android.content.SharedPreferences prefs;
 static final SyncGate syncGate=new SyncGate();
 static Context appContext;
 static final java.util.concurrent.atomic.AtomicBoolean actionBusy=new java.util.concurrent.atomic.AtomicBoolean(false);
 static volatile long lastContact=0;
 static volatile String connectionError="",gpsIssue="";
 static volatile boolean sessionInvalid=false;
 static long syncAge(){return lastContact==0?-1:Math.max(0,SystemClock.elapsedRealtime()-lastContact);}
 static boolean canAct(){return RecoveryPolicy.canAct(syncAge(),sessionInvalid,NetworkWatch.offline(),connectionError);}
 static boolean isEntry(String action){return "create".equals(action)||"join".equals(action)||"resume".equals(action);}
 static boolean savedSession(){return RecoveryPolicy.usableSession(get("token"),get("code"));}
 static boolean wantsTracking(){return !get("token").isEmpty()&&get("token").equals(get("tracking_token"));}
 static boolean rememberTracking(){return savedSession()&&prefs.edit().putString("tracking_token",get("token")).commit();}
 static void forgetTracking(){prefs.edit().remove("tracking_token").commit();location=null;}
 static void stopTracking(){forgetTracking();if(appContext!=null)try{appContext.stopService(new Intent(appContext,TrackingService.class));}catch(RuntimeException ignored){}}
 static boolean shouldRestoreTracking(){
  return RecoveryPolicy.restoreGps(get("token"),get("tracking_token"),syncAge(),sessionInvalid,NetworkWatch.offline(),connectionError,state.optString("phase"),tracking);
 }
 // Keep the CPU available only for the in-flight location request on a locked screen.
 static PowerManager.WakeLock holdForSync(){
  if(!tracking||!wantsTracking()||appContext==null||!GpsPolicy.inRound(state.optString("phase")))return null;
  try{
   PowerManager pm=appContext.getSystemService(PowerManager.class);
   if(pm==null||pm.isInteractive())return null;
   PowerManager.WakeLock lock=pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"BunSeek:LocationSync");
   lock.acquire(15000L);return lock;
  }catch(RuntimeException ignored){return null;}
 }
 static void scheduleSync(boolean manual){
  if(!savedSession()||actionBusy.get()||(!manual&&sessionInvalid))return;
  if(NetworkWatch.offline()){if(!sessionInvalid)connectionError="Telefon nie ma połączenia z internetem.";return;}
  if(!syncGate.acquire(SystemClock.elapsedRealtime(),manual))return;
  final String token=get("token");
  final PowerManager.WakeLock lock=holdForSync();
  queue.execute(()->{boolean ok=false;try{
   if(token.equals(get("token"))&&!token.isEmpty())ok=request("sync",obj());else ok=true;
  }finally{syncGate.finish(SystemClock.elapsedRealtime(),ok);if(lock!=null)try{if(lock.isHeld())lock.release();}catch(RuntimeException ignored){}}});
 }
 static synchronized void init(Context c){
  if(prefs!=null)return;
  appContext=c.getApplicationContext();prefs=appContext.getSharedPreferences("cityhunt",0);NetworkWatch.start(appContext);
 }
 static String get(String k){return prefs.getString(k,k.equals("url")?BuildConfig.DEFAULT_SERVER:"");}
 static JSONObject obj(){return new JSONObject();}
 static JSONObject gps(){Location l=location;if(l==null)return null;try{JSONObject a=new JSONObject();a.put("lat",l.getLatitude());a.put("lon",l.getLongitude());a.put("acc",l.getAccuracy());a.put("age",Math.max(0,(SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos())/1000000));a.put("mock",Build.VERSION.SDK_INT>=31?l.isMock():l.isFromMockProvider());return a;}catch(Exception e){return null;}}
 static void invalidate(String msg){
  sessionInvalid=true;connectionError=msg;PhotoClient.clear();PhotoNotice.clear(appContext);QolNotice.clear(appContext);ConnectionNotice.clear(appContext);FieldNotice.clear(appContext);EndgameNotice.clear(appContext);stopTracking();
 }
 static boolean request(String action,JSONObject b){
  boolean sync="sync".equals(action),create="create".equals(action),entry=isEntry(action);
  try{
   if(NetworkWatch.offline())throw new IOException("Telefon nie ma połączenia z internetem.");
   if(!sync&&!entry&&!canAct()){
    error="Najpierw odzyskaj połączenie z pokojem. Polecenie nie zostało wysłane.";return false;
   }
   String base=get("url");
   if(!base.matches("https://[A-Za-z0-9.-]+(?::[0-9]+)?"))throw new Exception("Podaj adres HTTPS serwera, bez ścieżki.");
   if(entry)ProfileClient.attach(base,b);
   if("resume".equals(action)&&!b.has("profileKey"))throw new Exception("Odzyskiwanie wymaga profilu na oficjalnym serwerze BunSeek.");
   b.put("action",action);
   if(!entry){b.put("code",get("code"));b.put("token",get("token"));}
   if(sync&&GpsPolicy.inRound(state.optString("phase"))){int battery=QolNotice.battery(appContext);if(battery>=0)b.put("battery",battery);}
   if(sync&&tracking&&wantsTracking()&&GpsPolicy.inRound(state.optString("phase"))){JSONObject l=gps();if(l!=null&&!l.optBoolean("mock")&&l.optLong("age",Long.MAX_VALUE)<=20000)b.put("loc",l);}
   HttpURLConnection con=(HttpURLConnection)new URL(base+(create?"/create":"photoAnswer".equals(action)?"/room/photo":"/room")).openConnection();
   con.setInstanceFollowRedirects(false);con.setConnectTimeout(6000);con.setReadTimeout("photoAnswer".equals(action)?15000:6000);con.setRequestMethod("POST");con.setDoOutput(true);con.setRequestProperty("Content-Type","application/json");
   try{
    try(OutputStream out=con.getOutputStream()){out.write(b.toString().getBytes(StandardCharsets.UTF_8));}
    int status=con.getResponseCode();
    InputStream in=status<400?con.getInputStream():con.getErrorStream();if(in==null)throw new IOException("HTTP "+status);
    String body;
    try(InputStream src=in;ByteArrayOutputStream buf=new ByteArrayOutputStream()){byte[] a=new byte[4096];int n;while((n=src.read(a))!=-1)buf.write(a,0,n);body=buf.toString("UTF-8");}
    if(status>=500)throw new IOException("Serwer chwilowo niedostępny (HTTP "+status+").");
    JSONObject r=new JSONObject(body);
    if(r.has("error")){
     String msg=r.getString("error");
     if(!entry&&RecoveryPolicy.invalid(status,r.optString("errorCode"),msg))invalidate(msg);
     if(sync){connectionError=msg;return false;}
     error=msg;return false;
    }
    if(status!=200)throw new IOException("HTTP "+status);
    JSONObject next=r.getJSONObject("state");
    if(entry){
     String token=r.getString("token"),code=r.getString("code");
     if(!RecoveryPolicy.usableSession(token,code))throw new IOException("Nieprawidłowa odpowiedź sesji.");
     if(!prefs.edit().putString("token",token).putString("code",code).remove("tracking_token").commit())throw new IOException("Nie udało się trwale zapisać sesji.");
     syncGate.reconnect();
    }
    state=next;lastContact=SystemClock.elapsedRealtime();connectionError="";sessionInvalid=false;PhotoClient.reconcile();ConnectionNotice.clear(appContext);
    if(action.equals("leave")){clear();return true;}
    EndgameNotice.update(appContext,prefs,get("code"),state);FieldNotice.update(appContext,get("code"),state);PhotoNotice.update(appContext,state);QolNotice.update(appContext,get("code"),state);
    if("finished".equals(state.optString("phase"))){stopTracking();if(ProfileClient.official(base))ProfileClient.refresh(false);}
    if(!sync||error.startsWith("Połączenie:"))error="";
    return true;
   }finally{con.disconnect();}
  }catch(Exception e){
   String msg=e.getMessage()==null?"Nieznany błąd":e.getMessage();
   if(sync)connectionError=msg;
   else{
    error=msg;
    if(!entry&&(e instanceof IOException||e instanceof JSONException))connectionError="Nie potwierdzono operacji. Po odzyskaniu połączenia sprawdź stan gry przed ponowieniem.";
   }
   return false;
  }
 }
 static void clear(){
  stopTracking();PhotoClient.clear();PhotoNotice.clear(appContext);QolNotice.clear(appContext);ConnectionNotice.clear(appContext);FieldNotice.clear(appContext);EndgameNotice.clear(appContext);
  prefs.edit().remove("token").remove("code").remove("tracking_token").commit();
  state=new JSONObject();location=null;error="";lastContact=0;connectionError="";sessionInvalid=false;syncGate.reset();
 }
 static boolean notificationsEnabled(){try{return appContext.getSystemService(android.app.NotificationManager.class).areNotificationsEnabled();}catch(RuntimeException ignored){return false;}}
 static String snapshot(){try{
  JSONObject o=new JSONObject();o.put("state",state);o.put("url",get("url"));o.put("code",get("code"));o.put("tracking",tracking);o.put("gps",tracking?gps():null);o.put("error",error);o.put("syncAge",syncAge());o.put("connectionError",connectionError);o.put("sessionInvalid",sessionInvalid);o.put("retryMs",syncGate.waitMs(SystemClock.elapsedRealtime()));o.put("actionBusy",actionBusy.get());o.put("gpsIssue",gpsIssue);o.put("network",NetworkWatch.status());o.put("notifications",notificationsEnabled());o.put("trackingWanted",wantsTracking());o.put("profile",ProfileClient.snapshot());o.put("photo",PhotoClient.snapshot());return o.toString();
 }catch(Exception e){return "{}";}}
}
