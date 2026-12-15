package pl.cityhunt;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

/** Release metadata and APK come from the configured repository, not the game server. */
final class Updater {
 private static final long MAX_APK=100L*1024*1024;
 private static final ExecutorService IO=Executors.newSingleThreadExecutor();
 private final Activity a;
 private boolean checked=false,busy=false,permissionPending=false;
 private File pending;
 Updater(Activity activity){a=activity;}
 private boolean alive(){return !a.isFinishing()&&!a.isDestroyed();}
 private boolean canInstall(){
    if(Core.get("token").isEmpty())return true;
    String phase=Core.state.optString("phase","");
    return phase.equals("lobby")||phase.equals("between")||phase.equals("finished");
   }
 private void alert(String title,String message){if(alive())new AlertDialog.Builder(a).setTitle(title).setMessage(message).setPositiveButton("OK",null).show();}
 void onResume(){
  if(permissionPending){permissionPending=false;if(a.getPackageManager().canRequestPackageInstalls()&&pending!=null)install(pending);else {pending=null;alert("Aktualizacja","Nie udzielono zgody na instalację. Możesz spróbować ponownie.");}}
  if(!checked){checked=true;a.getWindow().getDecorView().postDelayed(()->check(false),1000);}
 }
 private String base(){return "https://github.com/"+BuildConfig.UPDATE_REPO+"/releases/";}
 void check(boolean manual){
  if(!alive()||busy)return;
  if(BuildConfig.UPDATE_REPO.isEmpty()){if(manual)alert("Aktualizacje","Ta kompilacja nie jest połączona z repozytorium wydań. Użyj wersji z GitHub Actions.");return;}
  busy=true;
  IO.execute(()->{try{
   JSONObject m=new JSONObject(new String(fetchSmall(base()+"latest/download/update.json?check="+System.currentTimeMillis()),java.nio.charset.StandardCharsets.UTF_8));
   int code=m.getInt("versionCode");String version=m.getString("versionName"),hash=m.getString("sha256"),tag=m.getString("tag");
   if(!version.matches("[0-9]+\\.[0-9]+\\.[0-9]+")||!tag.equals("v"+version)||!hash.matches("[a-fA-F0-9]{64}"))throw new IOException("Nieprawidłowy manifest wydania.");
   a.runOnUiThread(()->{busy=false;if(!alive())return;if(code<=BuildConfig.VERSION_CODE){if(manual)alert("Aktualizacje","Masz najnowszą wersję: "+BuildConfig.VERSION_NAME);return;}
    new AlertDialog.Builder(a).setTitle("Dostępna aktualizacja").setMessage("Twoja wersja: "+BuildConfig.VERSION_NAME+"\nNowa wersja: "+version+"\nUstawienia zostaną zachowane.").setNegativeButton("Później",null).setPositiveButton("Pobierz i zainstaluj",(d,w)->download(code,tag,hash)).show();});
  }catch(Exception e){a.runOnUiThread(()->{busy=false;if(manual)alert("Nie udało się sprawdzić aktualizacji",e.getMessage());});}});
 }
 private static HttpURLConnection connect(String address) throws IOException {
  URL url=new URL(address);
  for(int i=0;i<8;i++){
   String host=url.getHost().toLowerCase(java.util.Locale.ROOT);
   if(!url.getProtocol().equals("https")||!(host.equals("github.com")||host.equals("release-assets.githubusercontent.com")||host.equals("objects.githubusercontent.com"))||url.getUserInfo()!=null||(url.getPort()!=-1&&url.getPort()!=443))throw new IOException("Niedozwolony adres aktualizacji.");
   HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setRequestProperty("Cache-Control","no-cache, no-store, max-age=0");c.setRequestProperty("Pragma","no-cache");c.setConnectTimeout(15000);c.setReadTimeout(30000);c.setRequestProperty("User-Agent","CityHunt-Android");int status=c.getResponseCode();
   if(status>=300&&status<400){String next=c.getHeaderField("Location");c.disconnect();if(next==null)throw new IOException("Brak adresu pliku.");url=new URL(url,next);continue;}
   if(status!=200){c.disconnect();throw new IOException("HTTP "+status);}return c;
  }throw new IOException("Zbyt wiele przekierowań.");
 }
 private static byte[] fetchSmall(String url)throws Exception{HttpURLConnection c=connect(url);try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){if(out.size()+n>65536)throw new IOException("Manifest zbyt duży.");out.write(b,0,n);}return out.toByteArray();}finally{c.disconnect();}}
 private void download(int code,String tag,String hash){
  if(busy)return;busy=true;
  ProgressDialog p=new ProgressDialog(a);p.setTitle("Pobieranie aktualizacji");p.setMessage("Weryfikacja pliku APK…");p.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);p.setMax(100);p.setIndeterminate(true);p.setCancelable(false);p.show();
  IO.execute(()->{File f=null;try{
   File dir=new File(a.getCacheDir(),"updates");if(!dir.exists()&&!dir.mkdirs())throw new IOException("Brak miejsca na aktualizację.");f=new File(dir,"CityHunt.apk");
   HttpURLConnection c=connect(base()+"download/"+tag+"/CityHunt.apk");MessageDigest digest=MessageDigest.getInstance("SHA-256");long len=c.getContentLengthLong(),total=0;if(len>MAX_APK){c.disconnect();throw new IOException("Plik zbyt duży.");}
   try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(f)){byte[] b=new byte[32768];int n,last=-1;while((n=in.read(b))!=-1){total+=n;if(total>MAX_APK)throw new IOException("Plik zbyt duży.");out.write(b,0,n);digest.update(b,0,n);if(len>0){int pct=(int)(100*total/len);if(pct!=last){last=pct;a.runOnUiThread(()->{if(alive()){p.setIndeterminate(false);p.setProgress(pct);}});}}}if(len>0&&total!=len)throw new IOException("Niepełne pobranie.");}finally{c.disconnect();}
   StringBuilder h=new StringBuilder();for(byte b:digest.digest())h.append(String.format(java.util.Locale.ROOT,"%02x",b&255));if(!h.toString().equalsIgnoreCase(hash))throw new IOException("Suma kontrolna APK nie zgadza się.");
   verify(f,code);File ready=f;a.runOnUiThread(()->{busy=false;if(alive()){p.dismiss();install(ready);}});
  }catch(Exception e){if(f!=null)f.delete();a.runOnUiThread(()->{busy=false;if(alive()){p.dismiss();alert("Aktualizacja nieudana",e.getMessage());}});}});
 }
 @SuppressWarnings("deprecation") private void verify(File f,int code)throws Exception {
  PackageManager pm=a.getPackageManager();int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
  PackageInfo archive=pm.getPackageArchiveInfo(f.getAbsolutePath(),flags),installed=pm.getPackageInfo(a.getPackageName(),flags);
  if(archive==null||!a.getPackageName().equals(archive.packageName)||archive.versionCode!=code||code<=installed.versionCode)throw new IOException("APK nie jest prawidłową nowszą wersją City Hunt.");
  Signature[] x=Build.VERSION.SDK_INT>=28?archive.signingInfo==null?null:archive.signingInfo.getApkContentsSigners():archive.signatures;
  Signature[] y=Build.VERSION.SDK_INT>=28?installed.signingInfo==null?null:installed.signingInfo.getApkContentsSigners():installed.signatures;
  if(x==null||y==null||x.length==0||!new HashSet<>(Arrays.asList(x)).equals(new HashSet<>(Arrays.asList(y))))throw new IOException("Podpis APK jest inny. Instalacja została zablokowana.");
 }
 private void install(File f){
  if(!alive())return;if(!canInstall()){alert("Aktualizacje","Instalacja jest dostępna po zakończeniu rundy. Jeśli pokój nie jest zsynchronizowany, odśwież go lub usuń nieaktywną sesję.");return;}
  try{if(!a.getPackageManager().canRequestPackageInstalls()){pending=f;permissionPending=true;a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName())));return;}
   pending=null;Uri uri=FileProvider.getUriForFile(a,a.getPackageName()+".updates",f);Intent i=new Intent(Intent.ACTION_VIEW);i.setDataAndType(uri,"application/vnd.android.package-archive");i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);a.startActivity(i);
  }catch(Exception e){permissionPending=false;alert("Instalacja nieudana",e.getMessage());}
 }
}
