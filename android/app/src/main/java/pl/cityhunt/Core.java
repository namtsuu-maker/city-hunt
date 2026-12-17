package pl.cityhunt;
import android.content.*;import android.location.Location;import android.os.*;import org.json.*;import java.net.*;import java.io.*;import java.nio.charset.StandardCharsets;import java.util.concurrent.*;
final class Core {
 static final ExecutorService queue=Executors.newSingleThreadExecutor(); static volatile JSONObject state=new JSONObject(); static volatile Location location; static volatile String error=""; static volatile boolean tracking=false; static android.content.SharedPreferences prefs;
 static final SyncGate syncGate=new SyncGate();
 static Context appContext;
 static final java.util.concurrent.atomic.AtomicBoolean actionBusy=new java.util.concurrent.atomic.AtomicBoolean(false);
 static volatile long lastContact=0;
 static volatile String connectionError="",gpsIssue="";
 static volatile boolean sessionInvalid=false;
 // Keep the CPU available only for the in-flight location request on a locked screen.
 static PowerManager.WakeLock holdForSync(){
  if(!tracking||appContext==null||!GpsPolicy.inRound(state.optString("phase")))return null;
  try{
   PowerManager pm=appContext.getSystemService(PowerManager.class);
   if(pm==null||pm.isInteractive())return null;
   PowerManager.WakeLock lock=pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"BunSeek:LocationSync");
   lock.acquire(15000L);return lock;
  }catch(RuntimeException ignored){return null;}
 }
 static void scheduleSync(boolean manual){
  if(get("token").isEmpty()||(!manual&&(sessionInvalid||actionBusy.get())))return;
  if(!syncGate.acquire(SystemClock.elapsedRealtime(),manual))return;
  final String token=get("token");
  final PowerManager.WakeLock lock=holdForSync();
  queue.execute(()->{boolean ok=false;try{if(token.equals(get("token"))&&!token.isEmpty())ok=request("sync",obj());else ok=true;}finally{syncGate.finish(SystemClock.elapsedRealtime(),ok);if(lock!=null)try{if(lock.isHeld())lock.release();}catch(RuntimeException ignored){}}});
 }
 static void init(Context c){appContext=c.getApplicationContext();if(prefs==null)prefs=appContext.getSharedPreferences("cityhunt",0);}
 static String get(String k){return prefs.getString(k,k.equals("url")?BuildConfig.DEFAULT_SERVER:"");} static JSONObject obj(){return new JSONObject();}
 static JSONObject gps(){Location l=location;if(l==null)return null;try{JSONObject a=new JSONObject();a.put("lat",l.getLatitude());a.put("lon",l.getLongitude());a.put("acc",l.getAccuracy());a.put("age",Math.max(0,(SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos())/1000000));a.put("mock",Build.VERSION.SDK_INT>=31?l.isMock():l.isFromMockProvider());return a;}catch(Exception e){return null;}}
 static boolean request(String action,JSONObject b){boolean sync=action.equals("sync");try{String base=get("url");if(!base.matches("https://[A-Za-z0-9.-]+(?::[0-9]+)?"))throw new Exception("Podaj adres HTTPS serwera, bez ścieżki.");boolean create=action.equals("create");if(create||action.equals("join"))ProfileClient.attach(base,b);b.put("action",action);if(!create){if(!action.equals("join"))b.put("code",get("code"));b.put("token",get("token"));}if(sync&&tracking&&GpsPolicy.inRound(state.optString("phase"))){JSONObject l=gps();if(l!=null&&!l.optBoolean("mock")&&l.optLong("age",Long.MAX_VALUE)<=20000)b.put("loc",l);}HttpURLConnection con=(HttpURLConnection)new URL(base+(create?"/create":"/room")).openConnection();con.setInstanceFollowRedirects(false);con.setConnectTimeout(6000);con.setReadTimeout(6000);con.setRequestMethod("POST");con.setDoOutput(true);con.setRequestProperty("Content-Type","application/json");try{try(OutputStream out=con.getOutputStream()){out.write(b.toString().getBytes(StandardCharsets.UTF_8));}int status=con.getResponseCode();InputStream in=status<400?con.getInputStream():con.getErrorStream();if(in==null)throw new IOException("HTTP "+status);String body;try(InputStream src=in;ByteArrayOutputStream buf=new ByteArrayOutputStream()){byte[] a=new byte[4096];int n;while((n=src.read(a))!=-1)buf.write(a,0,n);body=buf.toString("UTF-8");}JSONObject r=new JSONObject(body);if(r.has("error")){
 String msg=r.getString("error");
 if(sync){connectionError=msg;sessionInvalid=status==404&&msg.equals("Pokój nie istnieje")||msg.equals("Nieprawidłowa sesja.");if(sessionInvalid){FieldNotice.clear(appContext);EndgameNotice.clear(appContext);}return false;}
 throw new Exception(msg);
}if(status!=200)throw new IOException("HTTP "+status);if(r.has("token"))prefs.edit().putString("token",r.getString("token")).putString("code",r.getString("code")).apply();state=r.getJSONObject("state");EndgameNotice.update(appContext,prefs,get("code"),state);FieldNotice.update(appContext,get("code"),state);if(state.optString("phase").equals("finished")&&ProfileClient.official(base))ProfileClient.refresh(false);lastContact=SystemClock.elapsedRealtime();connectionError="";sessionInvalid=false;if(action.equals("leave"))clear();if(!sync||error.startsWith("Połączenie:"))error="";return true;}finally{con.disconnect();}}catch(Exception e){String msg=e.getMessage()==null?"Nieznany błąd":e.getMessage();if(sync){connectionError=msg;}else{error=msg;if(e instanceof IOException||e instanceof JSONException)connectionError="Nie potwierdzono operacji. Odśwież pokój przed ponowieniem.";}return false;}}
 static void clear(){FieldNotice.clear(appContext);EndgameNotice.clear(appContext);prefs.edit().remove("token").remove("code").apply();state=new JSONObject();location=null;error="";lastContact=0;connectionError="";sessionInvalid=false;syncGate.reset();}
 static String snapshot(){try{JSONObject o=new JSONObject();o.put("state",state);o.put("url",get("url"));o.put("code",get("code"));o.put("tracking",tracking);o.put("gps",tracking?gps():null);o.put("error",error);o.put("syncAge",lastContact==0?-1:Math.max(0,SystemClock.elapsedRealtime()-lastContact));o.put("connectionError",connectionError);o.put("sessionInvalid",sessionInvalid);o.put("retryMs",syncGate.waitMs(SystemClock.elapsedRealtime()));o.put("actionBusy",actionBusy.get());o.put("gpsIssue",gpsIssue);o.put("profile",ProfileClient.snapshot());return o.toString();}catch(Exception e){return "{}";}}
}
