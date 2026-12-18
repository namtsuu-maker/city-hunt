package pl.cityhunt;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;

/** Observes the default network only; room traffic still uses the normal HTTPS connection. */
final class NetworkWatch {
 private static volatile String status="unknown";
 private static ConnectivityManager manager;
 private static Network previous;
 static String status(){return status;}
 static boolean offline(){return "offline".equals(status);}
 static void start(Context context){
  try{
   manager=context.getSystemService(ConnectivityManager.class);
   if(manager==null)return;
   Handler main=new Handler(Looper.getMainLooper());
   // Queue a refresh on the main thread after connectivity callbacks.
   ConnectivityManager.NetworkCallback observer=new ConnectivityManager.NetworkCallback(){
    @Override public void onAvailable(Network n){main.post(NetworkWatch::refresh);}
    @Override public void onLost(Network n){main.post(NetworkWatch::refresh);}
    @Override public void onCapabilitiesChanged(Network n,NetworkCapabilities caps){main.post(NetworkWatch::refresh);}
   };
   manager.registerDefaultNetworkCallback(observer);
   main.post(NetworkWatch::refresh);
  }catch(RuntimeException ignored){status="unknown";}
 }
 private static void refresh(){
  try{
   Network active=manager.getActiveNetwork();
   NetworkCapabilities caps=active==null?null:manager.getNetworkCapabilities(active);
   String next=active==null?"offline":caps==null?"unknown":
    !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)?"offline":
    caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)?"online":"limited";
   boolean changed=!java.util.Objects.equals(active,previous)||!status.equals(next);
   previous=active;status=next;
   if(changed&&!offline()){
    Core.syncGate.reconnect();
    Core.scheduleSync(false);
   }
  }catch(RuntimeException ignored){status="unknown";}
 }
}
