package pl.cityhunt;

import android.os.SystemClock;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.concurrent.atomic.AtomicBoolean;

/** Profile credential never leaves private preferences except over HTTPS to the configured build server. */
final class ProfileClient {
 private static final String KEY="profile_key",PENDING="profile_pending_key",CACHE="profile_cache";
 private static final AtomicBoolean busy=new AtomicBoolean();
 private static volatile JSONObject profile;
 private static volatile String message="";
 private static volatile long lastFetch=0,lastAttempt=0;
 private static volatile boolean initialized=false;
 static void init(){if(initialized)return;synchronized(ProfileClient.class){if(initialized)return;try{String cache=Core.get(CACHE);if(!cache.isEmpty()&&!Core.get(KEY).isEmpty())profile=new JSONObject(cache);}catch(Exception ignored){}initialized=true;}}
 static String key(){return Core.get(KEY);}
 static boolean official(String base){return !BuildConfig.DEFAULT_SERVER.isEmpty()&&base.equals(BuildConfig.DEFAULT_SERVER);}
 static void attach(String base,JSONObject b)throws Exception{b.remove("profileKey");if(official(base)&&!key().isEmpty())b.put("profileKey",key());}
 static JSONObject snapshot(){init();JSONObject o=new JSONObject();try{o.put("hasKey",!key().isEmpty());o.put("pending",!Core.get(PENDING).isEmpty());o.put("busy",busy.get());o.put("message",message);o.put("fresh",lastFetch>0);o.put("data",profile==null?JSONObject.NULL:profile);o.put("official",official(Core.get("url")));}catch(Exception ignored){}return o;}
 private static String randomKey(){byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);StringBuilder out=new StringBuilder(64);for(byte b:bytes)out.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return out.toString();}
 static void refresh(boolean manual){init();if(key().isEmpty())return;if(!manual&&lastAttempt>0&&SystemClock.elapsedRealtime()-lastAttempt<20000)return;action("get","{}");}
 static void action(String op,String raw){init();if(!op.equals("create")&&!op.equals("get")&&!op.equals("edit")&&!op.equals("restore"))return;if(raw==null||raw.length()>2048||!busy.compareAndSet(false,true))return;lastAttempt=SystemClock.elapsedRealtime();message="";
  Core.queue.execute(()->{try{
   if(!op.equals("get")&&!Core.get("token").isEmpty())throw new IOException("Najpierw opuść pokój gry, aby zmienić profil.");
   JSONObject b=new JSONObject(raw);String credential=key();
   if(op.equals("create")){
    if(!credential.isEmpty())throw new IOException("Masz już profil. Użyj edycji lub odzyskiwania.");
    String name=b.optString("name","").trim();if(name.isEmpty()||name.length()>24)throw new IOException("Podaj pseudonim (1–24 znaki).");
    credential=Core.get(PENDING);if(credential.isEmpty()){credential=randomKey();if(!Core.prefs.edit().putString(PENDING,credential).commit())throw new IOException("Nie udało się zapisać kodu profilu.");}
   }else if(op.equals("restore")){credential=b.optString("key","").replaceAll("[\\s-]","").toLowerCase(java.util.Locale.ROOT);b=new JSONObject();}
   if(!credential.matches("[a-f0-9]{64}"))throw new IOException("Kod odzyskiwania musi mieć 64 znaki (0–9, a–f).");
   b.put("op",op.equals("restore")?"get":op);b.put("key",credential);
   JSONObject result=request(b);
   android.content.SharedPreferences.Editor edit=Core.prefs.edit().putString(KEY,credential).putString(CACHE,result.toString());if(op.equals("create")||op.equals("restore"))edit.remove(PENDING);
   if(!edit.commit())throw new IOException("Nie udało się zapisać profilu na telefonie.");
   profile=result;lastFetch=SystemClock.elapsedRealtime();message=op.equals("restore")?"Profil odzyskany.":op.equals("create")?"Profil utworzony. Zapisz prywatny kod odzyskiwania.":op.equals("edit")?"Profil zapisany.":"Profil zsynchronizowany.";
  }catch(Exception e){message=e.getMessage()==null?"Nie udało się połączyć z profilem.":e.getMessage();}finally{busy.set(false);}});
 }
 private static JSONObject request(JSONObject b)throws Exception{
  String base=BuildConfig.DEFAULT_SERVER;if(!base.matches("https://[A-Za-z0-9.-]+"))throw new IOException("Ta kompilacja nie ma skonfigurowanego serwera profili.");
  HttpURLConnection c=(HttpURLConnection)new URL(base+"/profile").openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(6000);c.setReadTimeout(6000);c.setUseCaches(false);c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");try{
   try(OutputStream out=c.getOutputStream()){out.write(b.toString().getBytes(StandardCharsets.UTF_8));}
   int status=c.getResponseCode();InputStream input=status==200?c.getInputStream():c.getErrorStream();if(input==null)throw new IOException("Profil: HTTP "+status);
   ByteArrayOutputStream buf=new ByteArrayOutputStream();try(InputStream in=input){byte[] a=new byte[4096];int n;while((n=in.read(a))!=-1){if(buf.size()+n>262144)throw new IOException("Odpowiedź profilu zbyt duża.");buf.write(a,0,n);}}
   JSONObject r=new JSONObject(buf.toString("UTF-8"));if(status!=200||r.has("error"))throw new IOException(r.optString("error","Profil: HTTP "+status));return r.getJSONObject("profile");
  }finally{c.disconnect();}
 }
}
