package pl.cityhunt;
import android.app.*;import android.os.*;import android.content.*;import android.content.pm.PackageManager;import android.Manifest;import android.webkit.*;import android.net.Uri;import org.json.*;
public class MainActivity extends Activity {
 private android.media.SoundPool clickPool;
 private final java.util.Map<String,Integer> clickIds=new java.util.HashMap<>();
 private final java.util.Set<Integer> readySounds=new java.util.HashSet<>();
 private int clickStream=0; private long lastClick=0;
 private void initClickSounds(){
  try{clickPool=new android.media.SoundPool.Builder().setMaxStreams(1).setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_MEDIA).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build();
   clickPool.setOnLoadCompleteListener((pool,id,status)->{if(status==0)readySounds.add(id);});
   String[] names={"meow","kitten","purr","pop","bell","bunny","curse"};int[] ids={R.raw.click_meow,R.raw.click_kitten,R.raw.click_purr,R.raw.click_pop,R.raw.click_bell,R.raw.click_bunny,R.raw.click_curse};
   for(int i=0;i<names.length;i++)clickIds.put(names[i],clickPool.load(this,ids[i],1));
  }catch(Exception ignored){if(clickPool!=null){clickPool.release();clickPool=null;}}
 }
 private void soundClick(String name,int volume){if(clickPool==null||volume<=0)return;Integer id=clickIds.get(name);if(id==null||!readySounds.contains(id))return;long now=android.os.SystemClock.elapsedRealtime();if(now-lastClick<65)return;lastClick=now;float gain=Math.min(100,volume)/100f;if(clickStream!=0)clickPool.stop(clickStream);clickStream=clickPool.play(id,gain,gain,1,0,1f);}
 private boolean restoreAttempted=false,resumed=false;
 private void restoreTrackingIfNeeded(){
  if(!resumed||restoreAttempted||!Core.shouldRestoreTracking())return;
  restoreAttempted=true;
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED)return;
  // Android permits starting a location foreground service from the visible activity.
  startTrackingService(false);
 }
 WebView web; Updater updater; RoomCamera roomCamera; LobbyMedia lobbyMedia; Handler handler=new Handler(Looper.getMainLooper()); Runnable refresh=new Runnable(){public void run(){restoreTrackingIfNeeded();if(lobbyMedia!=null)lobbyMedia.sync();if(web!=null)web.evaluateJavascript("window.update && window.update("+JSONObject.quote(Core.snapshot())+")",null);handler.postDelayed(this,1000);}};
 @Override public void onCreate(Bundle b){super.onCreate(b);Core.init(this);roomCamera=new RoomCamera(this,b);updater=new Updater(this);lobbyMedia=new LobbyMedia(this);initClickSounds();getWindow().setStatusBarColor(0xff111827);getWindow().setNavigationBarColor(0xff111827);web=new WebView(this);web.setBackgroundColor(0xff111827);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);s.setCacheMode(WebSettings.LOAD_DEFAULT);s.setUserAgentString(s.getUserAgentString()+" CityHunt/"+BuildConfig.VERSION_NAME+" (pl.cityhunt)");web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){if(r.isForMainFrame()&&r.getUrl().toString().equals("file:///android_asset/index.html"))return false;return true;}});web.setWebChromeClient(new WebChromeClient());web.addJavascriptInterface(new Bridge(),"Native");android.widget.FrameLayout frame=new android.widget.FrameLayout(this);frame.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));setContentView(frame);if(Build.VERSION.SDK_INT>=35){frame.setOnApplyWindowInsetsListener((v,i)->{android.graphics.Insets a=i.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout());android.graphics.Insets keyboard=i.getInsets(android.view.WindowInsets.Type.ime());v.setPadding(a.left,a.top,a.right,Math.max(a.bottom,keyboard.bottom));return i;});frame.requestApplyInsets();}web.loadUrl("file:///android_asset/index.html");}
 final Runnable lobbyPoll=new Runnable(){public void run(){if(!Core.tracking)Core.scheduleSync(false);handler.postDelayed(this,2000);}};
 @Override protected void onResume(){super.onResume();resumed=true;restoreAttempted=false;if(lobbyMedia!=null)lobbyMedia.resume();handler.post(refresh);handler.post(lobbyPoll);Core.scheduleSync(true);ProfileClient.refresh(false);updater.onResume();}
 @Override protected void onPause(){resumed=false;if(lobbyMedia!=null)lobbyMedia.pause();if(clickPool!=null&&clickStream!=0)clickPool.stop(clickStream);handler.removeCallbacks(refresh);handler.removeCallbacks(lobbyPoll);super.onPause();}
 @Override protected void onDestroy(){if(lobbyMedia!=null)lobbyMedia.destroy();if(clickPool!=null){clickPool.release();clickPool=null;}handler.removeCallbacksAndMessages(null);if(web!=null){web.removeJavascriptInterface("Native");web.destroy();web=null;}super.onDestroy();}
 private void showRoomCode(String code){
  if(isFinishing()||isDestroyed()||!code.equals(Core.get("code"))||!"lobby".equals(Core.state.optString("phase")))return;
  new AlertDialog.Builder(this).setTitle("Kod pokoju").setMessage(code+"\n\nWyślij ten kod pozostałym graczom.").setPositiveButton("Kopiuj",(dialog,which)->{android.content.ClipboardManager cm=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);cm.setPrimaryClip(ClipData.newPlainText("Kod pokoju",code));}).setNegativeButton("Zamknij",null).show();
 }
 void startTracking(){
  if(!Core.savedSession()||Core.sessionInvalid||"finished".equals(Core.state.optString("phase"))){Core.error="Najpierw połącz się z aktywnym pokojem.";return;}
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},21);return;}
  startTrackingService(true);
 }
 private void startTrackingService(boolean explicit){
  if(explicit&&!Core.rememberTracking()){Core.error="Nie udało się zapisać ustawienia GPS.";return;}
  if(!Core.wantsTracking()||Core.sessionInvalid)return;
  try{startForegroundService(new Intent(this,TrackingService.class));}catch(Exception e){Core.error="Nie można uruchomić GPS: "+e.getMessage();return;}
  if(explicit&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},22);
 }
 @Override public void onRequestPermissionsResult(int r,String[] p,int[] g){super.onRequestPermissionsResult(r,p,g);if(r==21){if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED)startTracking();else Core.error="Włącz dokładną lokalizację w ustawieniach Androida.";}}
 @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);if(roomCamera!=null)roomCamera.save(out);}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==RoomCamera.REQUEST&&roomCamera!=null)roomCamera.result(result,data);}
 class Bridge {
 @JavascriptInterface public void photoCapture(String id){runOnUiThread(()->roomCamera.launch(id));}
 @JavascriptInterface public String photoDraft(String id){return PhotoClient.draftImage(id);}
 @JavascriptInterface public void photoDiscard(String id){PhotoClient.discard(id);}
 @JavascriptInterface public void photoSend(String id){PhotoClient.send(id);}
 @JavascriptInterface public void photoLoad(String id){PhotoClient.load(id);}
 @JavascriptInterface public String photoImage(String id){return PhotoClient.receivedImage(id);}
 @JavascriptInterface public void photoClose(){PhotoClient.closeView();}

 @JavascriptInterface public void profileAction(String op,String json){ProfileClient.action(op,json);}
 @JavascriptInterface public void profileShowKey(){runOnUiThread(()->{String key=ProfileClient.key();if(key.isEmpty()||isFinishing()||isDestroyed())return;new AlertDialog.Builder(MainActivity.this).setTitle("Prywatny kod odzyskiwania").setMessage("Ten kod działa jak hasło. Nie wysyłaj go innym graczom.\n\n"+key).setNegativeButton("Zamknij",null).setPositiveButton("Kopiuj kod",(dialog,which)->{android.content.ClipboardManager cm=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);ClipData clip=ClipData.newPlainText("Kod odzyskiwania BunSeek",key);if(Build.VERSION.SDK_INT>=24){android.os.PersistableBundle extras=new android.os.PersistableBundle();extras.putBoolean("android.content.extra.IS_SENSITIVE",true);clip.getDescription().setExtras(extras);}cm.setPrimaryClip(clip);}).show();});}
 @JavascriptInterface public void playClick(String name,int volume){runOnUiThread(()->soundClick(name,volume));}

 @JavascriptInterface public String appearanceLoad(){return getSharedPreferences("cityhunt_appearance",MODE_PRIVATE).getString("prefs","{}");}
 @JavascriptInterface public void appearanceSave(String json){if(json!=null&&json.length()<=12000){try{new JSONObject(json);getSharedPreferences("cityhunt_appearance",MODE_PRIVATE).edit().putString("prefs",json).apply();}catch(Exception ignored){}}}
 @JavascriptInterface public String appVersion(){return BuildConfig.VERSION_NAME;}
 @JavascriptInterface public void appearanceBars(String hex,boolean light){if(hex==null||!hex.matches("#[0-9a-fA-F]{6}"))return;runOnUiThread(()->{int color=android.graphics.Color.parseColor(hex);getWindow().setStatusBarColor(color);getWindow().setNavigationBarColor(color);int flags=getWindow().getDecorView().getSystemUiVisibility();flags=light?flags|ViewFlags():flags&~ViewFlags();getWindow().getDecorView().setSystemUiVisibility(flags);});}
 private int ViewFlags(){return android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;}
 @JavascriptInterface public void openRollback(){runOnUiThread(()->new AlertDialog.Builder(MainActivity.this).setTitle("Rollback kodu").setMessage("Właściciel repozytorium może przywrócić poprzedni kod jako nowe wydanie z wyższym numerem. Nie uruchamiaj starszego workflow rollback 0.4.6 — numer 0.4.7 jest już zajęty. Nie cofa to serwera. Możesz też natychmiast wybrać klasyczny układ w ustawieniach.").setNegativeButton("Anuluj",null).setPositiveButton("Otwórz GitHub",(d,w)->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/namtsuu-maker/city-hunt/actions")));}catch(Exception e){Core.error="Nie można otworzyć GitHuba.";}}).show());}

 @JavascriptInterface public void checkUpdates(){runOnUiThread(()->updater.check(true));}
 @JavascriptInterface public void syncNow(){Core.scheduleSync(true);}
 @JavascriptInterface public void track(){runOnUiThread(()->startTracking());}
 @JavascriptInterface public void stop(){runOnUiThread(Core::stopTracking);}
 @JavascriptInterface public void reset(){if(!Core.actionBusy.compareAndSet(false,true))return;Core.queue.execute(()->{try{Core.clear();}finally{Core.actionBusy.set(false);}});}
 @JavascriptInterface public void copyCode(){runOnUiThread(()->{android.content.ClipboardManager cm=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);cm.setPrimaryClip(ClipData.newPlainText("Kod pokoju",Core.get("code")));});}
 @JavascriptInterface public void dismiss(){Core.error="";}
 @JavascriptInterface public void send(String action,String json){if("photoAnswer".equals(action)||"photoGet".equals(action))return;if(!Core.isEntry(action)&&!Core.canAct()){Core.error="Odzyskaj połączenie z pokojem przed wysłaniem polecenia.";Core.scheduleSync(false);return;}if(!Core.actionBusy.compareAndSet(false,true))return;Core.queue.execute(()->{try{JSONObject b=new JSONObject(json);if(Core.isEntry(action)){if(!Core.get("token").isEmpty()&&!(action.equals("resume")&&Core.sessionInvalid&&Core.get("code").equals(b.optString("code"))))throw new Exception("Najpierw opuść obecny pokój.");String u=b.getString("url").trim().replaceAll("/+$","");Core.prefs.edit().putString("url",u).apply();b.remove("url");}boolean ok=Core.request(action,b);if(ok&&action.equals("create")&&!Core.get("code").isEmpty()&&Core.error.isEmpty()){String code=Core.get("code");runOnUiThread(()->{if(isFinishing()||isDestroyed())return;if(lobbyMedia!=null){lobbyMedia.sync();lobbyMedia.afterPlayback(()->showRoomCode(code));}else showRoomCode(code);});}}catch(Exception e){Core.error=e.getMessage();}finally{Core.actionBusy.set(false);if(!Core.sessionInvalid&&!Core.connectionError.isEmpty())Core.scheduleSync(true);}});}
 }
}
