package pl.cityhunt;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.IOException;

final class RoomCamera {
 static final int REQUEST=53;
 private final Activity activity;
 private String requestId="",token="",filename="";
 RoomCamera(Activity activity,Bundle state){
  this.activity=activity;
  File dir=directory();File[] files=dir.listFiles();if(files!=null)for(File f:files)if(System.currentTimeMillis()-f.lastModified()>3600000)f.delete();
  if(state!=null){
   requestId=state.getString("camera_request","");token=state.getString("camera_token","");filename=state.getString("camera_file","");
   if(PhotoClient.idOK(requestId)&&file()!=null&&PhotoClient.tokenOK(token))PhotoClient.captureRestored();else reset();
  }
 }
 private File directory(){return new File(activity.getCacheDir(),"room-photo");}
 private File file(){return filename.matches("capture-[A-Za-z0-9_-]+\\.jpg")?new File(directory(),filename):null;}
 private Uri uri(File f){return FileProvider.getUriForFile(activity,BuildConfig.APPLICATION_ID+".updates",f);}
 void launch(String id){
  if(activity.isFinishing()||activity.isDestroyed()||!PhotoClient.beginCapture(id)){Core.error="Pytanie o zdjęcie nie jest już aktywne lub aparat jest zajęty.";return;}
  try{
   File dir=directory();if(!dir.exists()&&!dir.mkdirs())throw new IOException("Folder");
   File f=File.createTempFile("capture-",".jpg",dir);filename=f.getName();requestId=id;token=Core.get("token");
   Uri output=uri(f);
   Intent capture=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
   capture.putExtra(MediaStore.EXTRA_OUTPUT,output);capture.setClipData(ClipData.newRawUri("Zdjęcie BunSeek",output));
   capture.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
   activity.startActivityForResult(capture,REQUEST);
  }catch(Exception e){File f=file();if(f!=null)f.delete();reset();PhotoClient.captureEnded();Core.error="Nie można otworzyć aparatu w tym telefonie.";}
 }
 void save(Bundle out){out.putString("camera_request",requestId);out.putString("camera_token",token);out.putString("camera_file",filename);}
 private void reset(){requestId="";token="";filename="";}
 void result(int resultCode,Intent data){
  File f=file();String id=requestId,owner=token;reset();
  if(f!=null)try{activity.revokeUriPermission(uri(f),Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);}catch(RuntimeException ignored){}
  if(resultCode!=Activity.RESULT_OK||!PhotoClient.idOK(id)||!PhotoClient.tokenOK(owner)){if(f!=null)f.delete();PhotoClient.captureEnded();return;}
  Bitmap fallback=null;
  if(data!=null&&data.getExtras()!=null){Object value=data.getExtras().get("data");if(value instanceof Bitmap)fallback=(Bitmap)value;}
  PhotoClient.process(owner,id,f,fallback);
 }
}
