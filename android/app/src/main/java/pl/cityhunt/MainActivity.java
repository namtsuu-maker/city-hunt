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
   String[] names={"meow","kitten","purr","pop","bell","bunny"};int[] ids={R.raw.click_meow,R.raw.click_kitten,R.raw.click_purr,R.raw.click_pop,R.raw.click_bell,R.raw.click_bunny};
   for(int i=0;i<names.length;i++)clickIds.put(names[i],clickPool.load(this,ids[i],1));
  }catch(Exception ignored){if(clickPool!=null){clickPool.release();clickPool=null;}}
 }
 private void soundClick(String name,int volume){if(clickPool==null||volume<=0)return;Integer id=clickIds.get(name);if(id==null||!readySounds.contains(id))return;long now=android.os.SystemClock.elapsedRealtime();if(now-lastClick<65)return;lastClick=now;float gain=Math.min(100,volume)/100f;if(clickStream!=0)clickPool.stop(clickStream);clickStream=clickPool.play(id,gain,gain,1,0,1f);}
 WebView web; Updater updater; Handler handler=new Handler(Looper.getMainLooper()); Runnable refresh=new Runnable(){public void run(){if(web!=null)web.evaluateJavascript("window.update && window.update("+JSONObject.quote(Core.snapshot())+")",null);handler.postDelayed(this,1000);}};
 @Override public void onCreate(Bundle b){super.onCreate(b);Core.init(this);updater=new Updater(this);initClickSounds();getWindow().setStatusBarColor(0xff111827);getWindow().setNavigationBarColor(0xff111827);web=new WebView(this);web.setBackgroundColor(0xff111827);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);s.setCacheMode(WebSettings.LOAD_DEFAULT);s.setUserAgentString(s.getUserAgentString()+" CityHunt/"+BuildConfig.VERSION_NAME+" (pl.cityhunt)");web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){if(r.isForMainFrame()&&r.getUrl().toString().equals("file:///android_asset/index.html"))return false;return true;}});web.setWebChromeClient(new WebChromeClient());web.addJavascriptInterface(new Bridge(),"Native");setContentView(web);if(Build.VERSION.SDK_INT>=35){web.setOnApplyWindowInsetsListener((v,i)->{android.graphics.Insets a=i.getInsets(android.view.WindowInsets.Type.systemBars());v.setPadding(a.left,a.top,a.right,a.bottom);return i;});}web.loadUrl("file:///android_asset/index.html");}
 final Runnable lobbyPoll=new Runnable(){public void run(){if(!Core.tracking&&!Core.get("token").isEmpty())Core.queue.execute(()->{if(!Core.tracking&&!Core.get("token").isEmpty())Core.request("sync",Core.obj());});handler.postDelayed(this,5000);}};
 @Override protected void onResume(){super.onResume();handler.post(refresh);handler.post(lobbyPoll);updater.onResume();}
 @Override protected void onPause(){if(clickPool!=null&&clickStream!=0)clickPool.stop(clickStream);handler.removeCallbacks(refresh);handler.removeCallbacks(lobbyPoll);super.onPause();}
 @Override protected void onDestroy(){if(clickPool!=null){clickPool.release();clickPool=null;}handler.removeCallbacksAndMessages(null);if(web!=null){web.removeJavascriptInterface("Native");web.destroy();web=null;}super.onDestroy();}
 void startTracking(){if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},21);return;}startForegroundService(new Intent(this,TrackingService.class));if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},22);}
 @Override public void onRequestPermissionsResult(int r,String[] p,int[] g){super.onRequestPermissionsResult(r,p,g);if(r==21){if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED)startTracking();else Core.error="Włącz dokładną lokalizację w ustawieniach Androida.";}}
 class Bridge {
 @JavascriptInterface public void playClick(String name,int volume){runOnUiThread(()->soundClick(name,volume));}

 @JavascriptInterface public String appearanceLoad(){return getSharedPreferences("cityhunt_appearance",MODE_PRIVATE).getString("prefs","{}");}
 @JavascriptInterface public void appearanceSave(String json){if(json!=null&&json.length()<=12000){try{new JSONObject(json);getSharedPreferences("cityhunt_appearance",MODE_PRIVATE).edit().putString("prefs",json).apply();}catch(Exception ignored){}}}
 @JavascriptInterface public String appVersion(){return BuildConfig.VERSION_NAME;}
 @JavascriptInterface public void appearanceBars(String hex,boolean light){if(hex==null||!hex.matches("#[0-9a-fA-F]{6}"))return;runOnUiThread(()->{int color=android.graphics.Color.parseColor(hex);getWindow().setStatusBarColor(color);getWindow().setNavigationBarColor(color);int flags=getWindow().getDecorView().getSystemUiVisibility();flags=light?flags|ViewFlags():flags&~ViewFlags();getWindow().getDecorView().setSystemUiVisibility(flags);});}
 private int ViewFlags(){return android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;}
 @JavascriptInterface public void openRollback(){runOnUiThread(()->new AlertDialog.Builder(MainActivity.this).setTitle("Rollback kodu").setMessage("Właściciel repozytorium: uruchom City Hunt 0.3.8 Cute Motion z opcją rollback-037. Powstanie wydanie 0.3.9 z kodem Android 0.3.7 dla wszystkich graczy. Nie cofa serwera. Możesz też natychmiast wybrać klasyczny układ w ustawieniach.").setNegativeButton("Anuluj",null).setPositiveButton("Otwórz GitHub",(d,w)->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/namtsuu-maker/city-hunt/actions/workflows/cityhunt-cute-motion-038.yml")));}catch(Exception e){Core.error="Nie można otworzyć GitHuba.";}}).show());}

 @JavascriptInterface public void checkUpdates(){runOnUiThread(()->updater.check(true));}
 @JavascriptInterface public void track(){runOnUiThread(()->startTracking());}
 @JavascriptInterface public void stop(){runOnUiThread(()->stopService(new Intent(MainActivity.this,TrackingService.class)));}
 @JavascriptInterface public void reset(){runOnUiThread(()->stopService(new Intent(MainActivity.this,TrackingService.class)));Core.queue.execute(()->Core.clear());}
 @JavascriptInterface public void copyCode(){runOnUiThread(()->{android.content.ClipboardManager cm=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);cm.setPrimaryClip(ClipData.newPlainText("Kod pokoju",Core.get("code")));});}
 @JavascriptInterface public void dismiss(){Core.error="";}
 @JavascriptInterface public void send(String action,String json){Core.queue.execute(()->{try{JSONObject b=new JSONObject(json);if(action.equals("create")||action.equals("join")){if(!Core.get("token").isEmpty())throw new Exception("Najpierw opuść obecny pokój.");String u=b.getString("url").trim().replaceAll("/+$","");Core.prefs.edit().putString("url",u).apply();b.remove("url");}Core.request(action,b);if(action.equals("create")&&!Core.get("code").isEmpty()&&Core.error.isEmpty()){String code=Core.get("code");runOnUiThread(()->{if(isFinishing()||isDestroyed())return;new AlertDialog.Builder(MainActivity.this).setTitle("Kod pokoju").setMessage(code+"\n\nWyślij ten kod pozostałym graczom.").setPositiveButton("Kopiuj",(dialog,which)->copyCode()).setNegativeButton("Zamknij",null).show();});}}catch(Exception e){Core.error=e.getMessage();}});}
 }
}
