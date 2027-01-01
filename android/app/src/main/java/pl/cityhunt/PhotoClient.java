package pl.cityhunt;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

/** Photos are kept in private memory and never included in the recurring game snapshot. */
final class PhotoClient {
 private static final int MAX_BYTES=90000,MAX_SIDE=960;
 private static final ExecutorService media=Executors.newFixedThreadPool(2);
 private static final class Image {
  final String token,id,data,status,message;
  Image(String token,String id,String data,String status,String message){this.token=token;this.id=id;this.data=data;this.status=status;this.message=message;}
 }
 private static volatile Image draft,view;
 private static volatile boolean captureBusy;
 static boolean idOK(String id){return id!=null&&id.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");}
 static boolean tokenOK(String token){return token!=null&&!token.isEmpty()&&token.equals(Core.get("token"))&&!Core.sessionInvalid;}
 static boolean pending(String id){
  JSONObject s=Core.state,q=s.optJSONObject("photoRequest");
  return idOK(id)&&Core.savedSession()&&!Core.sessionInvalid&&"search".equals(s.optString("phase"))&&"hider".equals(s.optString("role"))&&q!=null&&id.equals(q.optString("id"))&&q.optLong("until")>(s.optJSONObject("pause")!=null?s.optJSONObject("pause").optLong("at"):s.optLong("now")+Math.max(0,Core.syncAge()));
 }
 static boolean available(String id){
  JSONObject s=Core.state;if(!idOK(id)||!Core.savedSession()||Core.sessionInvalid||!"search".equals(s.optString("phase")))return false;
  JSONArray photos=s.optJSONArray("photos");if(photos==null)return false;
  for(int i=0;i<photos.length();i++){JSONObject p=photos.optJSONObject(i);if(p!=null&&id.equals(p.optString("id")))return true;}
  return false;
 }
 static synchronized boolean beginCapture(String id){
  if(Core.state.optJSONObject("pause")!=null||captureBusy||!pending(id)||!Core.canAct())return false;
  captureBusy=true;draft=null;return true;
 }
 static synchronized void captureRestored(){captureBusy=true;}
 static synchronized void captureEnded(){captureBusy=false;}
 static synchronized void clear(){draft=null;view=null;captureBusy=false;}
 static synchronized void reconcile(){
  if(draft!=null&&(!tokenOK(draft.token)||(!Core.state.optString("phase").isEmpty()&&!pending(draft.id))))draft=null;
  if(view!=null&&(!tokenOK(view.token)||!available(view.id)))view=null;
 }
 static synchronized void discard(String id){if(draft!=null&&draft.id.equals(id))draft=null;}
 static synchronized void closeView(){view=null;}
 static String draftImage(String id){Image d=draft;return d!=null&&d.id.equals(id)&&tokenOK(d.token)&&pending(id)&&"ready".equals(d.status)?d.data:"";}
 static String receivedImage(String id){Image v=view;return v!=null&&v.id.equals(id)&&tokenOK(v.token)&&available(id)&&"ready".equals(v.status)?v.data:"";}
 static JSONObject snapshot(){
  JSONObject o=new JSONObject();try{
   Image d=draft,v=view;o.put("captureBusy",captureBusy);
   if(d!=null&&tokenOK(d.token)&&pending(d.id)){o.put("draftId",d.id);o.put("draftStatus",d.status);o.put("draftMessage",d.message);o.put("draftVersion",d.data.hashCode());}
   if(v!=null&&tokenOK(v.token)&&available(v.id)){o.put("viewId",v.id);o.put("viewStatus",v.status);o.put("viewMessage",v.message);}
  }catch(Exception ignored){}return o;
 }
 static void process(String token,String id,File file,Bitmap fallback){
  media.execute(()->{
   try{
    if(!tokenOK(token)||!idOK(id))return;
    if(!Core.state.optString("phase").isEmpty()&&!pending(id))return;
    Bitmap source=null;
    if(file!=null&&file.length()>0){
     if(file.length()>32L*1024*1024)throw new IOException("Zdjęcie jest za duże.");
     BitmapFactory.Options size=new BitmapFactory.Options();size.inJustDecodeBounds=true;BitmapFactory.decodeFile(file.getPath(),size);
     if(size.outWidth<1||size.outHeight<1)throw new IOException("Nie udało się odczytać zdjęcia.");
     BitmapFactory.Options opt=new BitmapFactory.Options();opt.inSampleSize=1;
     while(Math.max(size.outWidth,size.outHeight)/opt.inSampleSize>1920)opt.inSampleSize*=2;
     source=BitmapFactory.decodeFile(file.getPath(),opt);
     if(source!=null)source=orient(source,file);
    }
    if(source==null)source=fallback;
    if(source==null)throw new IOException("Aparat nie zwrócił zdjęcia. Spróbuj ponownie.");
    String encoded=encode(source);
    synchronized(PhotoClient.class){if(tokenOK(token)&&(Core.state.optString("phase").isEmpty()||pending(id)))draft=new Image(token,id,encoded,"ready","");}
   }catch(Exception|OutOfMemoryError e){
    synchronized(PhotoClient.class){if(tokenOK(token))draft=new Image(token,id,"","error","Nie udało się przygotować zdjęcia. Spróbuj ponownie.");}
   }finally{
    if(file!=null)file.delete();
    captureEnded();
   }
  });
 }
 private static Bitmap orient(Bitmap b,File file){
  try{
   int o=new ExifInterface(file.getPath()).getAttributeInt(ExifInterface.TAG_ORIENTATION,ExifInterface.ORIENTATION_NORMAL);
   Matrix m=new Matrix();
   switch(o){
    case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:m.setScale(-1,1);break;
    case ExifInterface.ORIENTATION_ROTATE_180:m.setRotate(180);break;
    case ExifInterface.ORIENTATION_FLIP_VERTICAL:m.setScale(1,-1);break;
    case ExifInterface.ORIENTATION_TRANSPOSE:m.setRotate(90);m.postScale(-1,1);break;
    case ExifInterface.ORIENTATION_ROTATE_90:m.setRotate(90);break;
    case ExifInterface.ORIENTATION_TRANSVERSE:m.setRotate(-90);m.postScale(-1,1);break;
    case ExifInterface.ORIENTATION_ROTATE_270:m.setRotate(-90);break;
    default:return b;
   }
   Bitmap rotated=Bitmap.createBitmap(b,0,0,b.getWidth(),b.getHeight(),m,true);
   if(rotated!=b)b.recycle();return rotated;
  }catch(IOException|RuntimeException ignored){return b;}
 }
 private static Bitmap scale(Bitmap b,int side){
  int w=b.getWidth(),h=b.getHeight();float f=Math.min(1f,(float)side/Math.max(w,h));
  Bitmap next=Bitmap.createScaledBitmap(b,Math.max(1,Math.round(w*f)),Math.max(1,Math.round(h*f)),true);
  if(next!=b)b.recycle();return next;
 }
 private static String encode(Bitmap source)throws IOException{
  Bitmap b=scale(source,MAX_SIDE);
  try{
   for(int attempt=0;attempt<5;attempt++){
    for(int q:new int[]{84,72,60,48,36}){
     ByteArrayOutputStream out=new ByteArrayOutputStream();
     if(!b.compress(Bitmap.CompressFormat.JPEG,q,out))throw new IOException("Nie udało się zapisać JPEG.");
     if(out.size()<=MAX_BYTES)return Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);
    }
    b=scale(b,Math.max(1,(int)(Math.max(b.getWidth(),b.getHeight())*.76)));
   }
   throw new IOException("Nie udało się zmniejszyć zdjęcia.");
  }finally{b.recycle();}
 }
 static void send(String id){
  Image d=draft;
  if(Core.state.optJSONObject("pause")!=null||!idOK(id)||d==null||!id.equals(d.id)||!tokenOK(d.token)||!pending(id)||!"ready".equals(d.status)||!Core.canAct()){
   Core.error="Brak aktualnego zdjęcia lub połączenia. Odśwież pytanie.";return;
  }
  if(!Core.actionBusy.compareAndSet(false,true))return;
  Core.queue.execute(()->{try{
   if(Core.state.optJSONObject("pause")!=null||!tokenOK(d.token)||!pending(id))return;
   JSONObject b=new JSONObject();b.put("id",id);b.put("image",d.data);
   if(Core.request("photoAnswer",b)){synchronized(PhotoClient.class){if(draft==d)draft=null;}}
  }catch(Exception e){Core.error="Nie udało się wysłać zdjęcia.";}
   finally{Core.actionBusy.set(false);if(!Core.sessionInvalid&&!Core.connectionError.isEmpty())Core.scheduleSync(true);}
  });
 }
 static synchronized void load(String id){
  if(!available(id)||!Core.canAct()){Core.error="Odśwież połączenie z pokojem przed pobraniem zdjęcia.";return;}
  if(view!=null&&id.equals(view.id)&&tokenOK(view.token)&&!"error".equals(view.status))return;
  String token=Core.get("token"),code=Core.get("code"),base=Core.get("url");
  Image ticket=new Image(token,id,"","loading","");view=ticket;
  media.execute(()->{
   Image result;
   try{result=new Image(token,id,download(base,code,token,id),"ready","");}
   catch(Exception e){result=new Image(token,id,"","error","Nie udało się pobrać zdjęcia. Dotknij go ponownie.");}
   synchronized(PhotoClient.class){if(view==ticket&&tokenOK(token)&&available(id))view=result;}
  });
 }
 private static String download(String base,String code,String token,String id)throws Exception{
  if(!base.matches("https://[A-Za-z0-9.-]+(?::[0-9]+)?"))throw new IOException("Serwer");
  JSONObject b=new JSONObject();b.put("action","photoGet");b.put("code",code);b.put("token",token);b.put("id",id);
  HttpURLConnection con=(HttpURLConnection)new URL(base+"/room/photo").openConnection();
  con.setInstanceFollowRedirects(false);con.setConnectTimeout(6000);con.setReadTimeout(12000);con.setRequestMethod("POST");con.setDoOutput(true);con.setUseCaches(false);con.setRequestProperty("Content-Type","application/json");
  try{
   try(OutputStream out=con.getOutputStream()){out.write(b.toString().getBytes(StandardCharsets.UTF_8));}
   if(con.getResponseCode()!=200)throw new IOException("HTTP");
   ByteArrayOutputStream data=new ByteArrayOutputStream();
   try(InputStream in=con.getInputStream()){byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1){if(data.size()+n>125000)throw new IOException("Limit");data.write(buf,0,n);}}
   JSONObject response=new JSONObject(data.toString("UTF-8"));String image=response.getString("image");
   if(!id.equals(response.optString("id"))||image.length()>120000||!image.matches("[A-Za-z0-9+/]+={0,2}"))throw new IOException("Format");
   byte[] raw=Base64.decode(image,Base64.DEFAULT);if(raw.length>MAX_BYTES||raw.length<4||raw[0]!=(byte)0xff||raw[1]!=(byte)0xd8)throw new IOException("JPEG");
   return image;
  }finally{con.disconnect();}
 }
}
