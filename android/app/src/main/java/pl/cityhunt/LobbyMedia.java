package pl.cityhunt;

import android.app.Dialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.graphics.SurfaceTexture;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.OvershootInterpolator;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayDeque;
import java.util.HashSet;

/** Native, foreground-only lobby media playback. All methods run on the main thread. */
final class LobbyMedia {
 private final MainActivity activity;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final SharedPreferences prefs;
 private final ArrayDeque<String> pending=new ArrayDeque<>();
 private final HashSet<String> observed=new HashSet<>();
 private String room="";
 private boolean foreground=false;
 private Item active;
 private Runnable deferred;

 private static final class Item {
  final String id;
  Dialog dialog;
  MediaPlayer player;
  Surface surface;
  boolean prepared=false, started=false;
  Runnable timeout;
  Item(String id){this.id=id;}
 }
 LobbyMedia(MainActivity activity){
  this.activity=activity;
  prefs=activity.getSharedPreferences("cityhunt_native_lobby_media",Context.MODE_PRIVATE);
 }
 private int dp(float value){return Math.round(value*activity.getResources().getDisplayMetrics().density);}
 private boolean consumed(String id){
  try{JSONArray a=new JSONArray(prefs.getString("seen","[]"));for(int i=0;i<a.length();i++)if(id.equals(a.optString(i)))return true;}catch(Exception ignored){}
  return false;
 }
 private void remember(String id){
  if(consumed(id))return;
  try{
   JSONArray a=new JSONArray(prefs.getString("seen","[]")),n=new JSONArray();
   for(int i=Math.max(0,a.length()-127);i<a.length();i++)n.put(a.optString(i));
   n.put(id);prefs.edit().putString("seen",n.toString()).apply();
  }catch(Exception ignored){}
 }
 void resume(){foreground=true;sync();if(active!=null)start(active);}
 void pause(){
  foreground=false;
  if(active!=null&&active.prepared&&active.player!=null)try{active.player.pause();}catch(Exception ignored){}
 }
 void destroy(){foreground=false;pending.clear();deferred=null;dispose();handler.removeCallbacksAndMessages(null);}
 void afterPlayback(Runnable action){
  if(active!=null||!pending.isEmpty())deferred=action;
  else if(foreground)action.run();
  else deferred=action;
 }
 void sync(){
  JSONObject s=Core.state;
  String code=Core.get("code"), key=Core.get("url")+"|"+code+"|"+s.optString("me");
  boolean lobby=!code.isEmpty()&&"lobby".equals(s.optString("phase"))&&!Core.sessionInvalid;
  if(!lobby||!key.equals(room)){
   pending.clear();observed.clear();deferred=null;dispose();room=key;
  }
  if(!lobby||!foreground)return;
  long age=Core.lastContact==0?Long.MAX_VALUE:Math.max(0,SystemClock.elapsedRealtime()-Core.lastContact);
  long serverNow=s.optLong("now",0);
  JSONArray events=s.optJSONArray("lobbyClips");
  if(events!=null&&age<=120000&&serverNow>0){
   for(int i=0;i<events.length();i++){
    JSONObject e=events.optJSONObject(i);if(e==null)continue;
    String id=e.optString("id");long at=e.optLong("at",0);
    if(!id.matches("[0-9a-fA-F-]{36}")||at<=0||at>serverNow||serverNow-at+age>120000)continue;
    if(observed.add(id)&&!consumed(id))pending.addLast(id);
   }
  }
  pump();
 }
 private void pump(){
  if(!foreground||active!=null||activity.isFinishing()||activity.isDestroyed())return;
  if(!pending.isEmpty()){show(pending.removeFirst());return;}
  if(deferred!=null){Runnable action=deferred;deferred=null;action.run();}
 }
 private GradientDrawable background(int color,int border){
  GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(20));d.setStroke(dp(2),border);return d;
 }
 private void show(String id){
  final Item item=new Item(id);active=item;
  try{
   Dialog dialog=new Dialog(activity,android.R.style.Theme_Material_NoActionBar);item.dialog=dialog;
   dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
   FrameLayout root=new FrameLayout(activity);root.setBackgroundColor(0xe622091d);
   FrameLayout card=new FrameLayout(activity);card.setBackground(background(0xff21122b,0xffefb5df));card.setPadding(dp(6),dp(6),dp(6),dp(6));card.setElevation(dp(14));
   int screenW=activity.getResources().getDisplayMetrics().widthPixels,screenH=activity.getResources().getDisplayMetrics().heightPixels;
   int size=Math.max(dp(120),Math.min(dp(520),Math.min(screenW-dp(34),screenH-dp(100))));
   FrameLayout.LayoutParams cp=new FrameLayout.LayoutParams(size,size,Gravity.CENTER);root.addView(card,cp);
   TextureView texture=new TextureView(activity);texture.setOpaque(true);card.addView(texture,new FrameLayout.LayoutParams(-1,-1));
   TextView close=new TextView(activity);close.setText("×");close.setTextColor(Color.WHITE);close.setTextSize(27);close.setGravity(Gravity.CENTER);close.setContentDescription("Zamknij filmik");close.setBackground(background(0xdd321a38,0xffe6c6df));
   FrameLayout.LayoutParams xp=new FrameLayout.LayoutParams(dp(42),dp(42),Gravity.TOP|Gravity.RIGHT);xp.setMargins(0,dp(8),dp(8),0);card.addView(close,xp);
   close.setOnClickListener(v->{if(active==item){remember(item.id);finish(item);}});
   texture.setSurfaceTextureListener(new TextureView.SurfaceTextureListener(){
    @Override public void onSurfaceTextureAvailable(SurfaceTexture st,int w,int h){prepare(item,st);}
    @Override public void onSurfaceTextureSizeChanged(SurfaceTexture st,int w,int h){}
    @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture st){return true;}
    @Override public void onSurfaceTextureUpdated(SurfaceTexture st){}
   });
   dialog.setContentView(root);dialog.setCancelable(true);dialog.setCanceledOnTouchOutside(false);
   dialog.setOnCancelListener(d->{if(active==item){remember(item.id);finish(item);}});
   dialog.setOnDismissListener(d->{if(active==item){remember(item.id);finish(item);}});
   Window window=dialog.getWindow();if(window==null)throw new IllegalStateException("No dialog window");
   window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);window.setWindowAnimations(0);
   card.setTranslationY(screenH*.8f);card.setRotation(-7);card.setScaleX(.78f);card.setScaleY(.78f);card.setAlpha(0f);
   dialog.show();if(active!=item)return;window.setLayout(-1,-1);
   card.animate().translationY(0).rotation(0).scaleX(1).scaleY(1).alpha(1).setDuration(580).setInterpolator(new OvershootInterpolator(.9f)).start();
   item.timeout=()->{if(active==item){if(!item.started)failure(item,"timeout");else finish(item);}};handler.postDelayed(item.timeout,45000);
  }catch(Exception e){failure(item,e.toString());}
 }
 private void prepare(Item item,SurfaceTexture texture){
  if(active!=item||item.player!=null)return;
  try(AssetFileDescriptor fd=activity.getResources().openRawResourceFd(R.raw.lobby_surprise)){
   if(fd==null)throw new IllegalStateException("Missing local media");
   item.surface=new Surface(texture);
   MediaPlayer player=new MediaPlayer();item.player=player;
   player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build());
   player.setDataSource(fd.getFileDescriptor(),fd.getStartOffset(),fd.getLength());
   player.setSurface(item.surface);player.setVolume(1f,1f);
   player.setOnPreparedListener(mp->{if(active==item){item.prepared=true;start(item);}});
   player.setOnCompletionListener(mp->{if(active==item){remember(item.id);finish(item);}});
   player.setOnErrorListener((mp,what,extra)->{if(active==item)failure(item,"MediaPlayer error "+what+"/"+extra);return true;});
   player.prepareAsync();
  }catch(Exception e){failure(item,e.toString());}
 }
 private void start(Item item){
  if(active!=item||!foreground||!item.prepared||item.player==null)return;
  try{
   if(!item.player.isPlaying())item.player.start();
   if(!item.started){item.started=true;remember(item.id);}
  }catch(Exception e){failure(item,e.toString());}
 }
 private void failure(Item item,String detail){
  if(active!=item)return;
  Log.w("BunSeekMedia",detail);
  if(foreground)Toast.makeText(activity,"Nie udało się odtworzyć filmiku ("+detail+").",Toast.LENGTH_LONG).show();
  finish(item);
 }
 private void finish(Item item){
  if(active!=item)return;
  dispose();handler.post(()->sync());
 }
 private void dispose(){
  Item item=active;active=null;if(item==null)return;
  if(item.timeout!=null)handler.removeCallbacks(item.timeout);
  if(item.player!=null)try{item.player.release();}catch(Exception ignored){}
  if(item.surface!=null)try{item.surface.release();}catch(Exception ignored){}
  if(item.dialog!=null)try{item.dialog.setOnDismissListener(null);item.dialog.dismiss();}catch(Exception ignored){}
 }
}
