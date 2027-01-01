package com.aesterisk.lifeexp;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;

/** Explicit opt-in connected-device foreground service. No characteristic data, writes, pairing or address persistence. */
public final class WatchLinkService extends Service {
    private static final String CHANNEL="life-exp-watch-link";
    private static final int NOTICE=8123;
    private static volatile WatchLinkService instance;
    private static String state="off",deviceName="";
    private static boolean enabled;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private BluetoothDevice device;
    private BluetoothGatt gatt;
    private boolean wanted,paused,unavailable;
    private final WatchLinkRetry retry=new WatchLinkRetry();
    private String name="";

    static synchronized String statusJson(){
        org.json.JSONObject json=new org.json.JSONObject();
        try{json.put("active",enabled);json.put("state",state);json.put("name",deviceName);}catch(org.json.JSONException ignored){}
        return json.toString();
    }
    private static synchronized void publish(boolean active,String status,String name){
        enabled=active;state=status;deviceName=name;
    }
    static boolean pauseForDiagnostics(){
        WatchLinkService service=instance;
        if(service==null||!service.wanted||service.paused)return false;
        service.paused=true;service.closeLink();service.update("paused");return true;
    }
    static void resumeAfterDiagnostics(){
        WatchLinkService service=instance;
        if(service!=null&&service.wanted&&service.paused){service.paused=false;service.retry.reset();service.update("connecting");service.handler.postDelayed(service.reconnect,700L);}
    }
    static void connect(Context context,BluetoothDevice device,String name){
        Intent intent=new Intent(context,WatchLinkService.class).setAction("connect");
        intent.putExtra("address",device.getAddress());intent.putExtra("name",name);
        context.startForegroundService(intent);
    }
    static void disconnect(Context context){
        WatchLinkService service=instance;
        if(service!=null){service.wanted=false;service.unavailable=false;service.closeLink();publish(false,"off","");service.stopSelf();}
        else{publish(false,"off","");context.stopService(new Intent(context,WatchLinkService.class));}
    }
    @Override public void onCreate(){
        super.onCreate();instance=this;
        NotificationManager nm=(NotificationManager)getSystemService(Context.NOTIFICATION_SERVICE);
        if(nm!=null)nm.createNotificationChannel(new NotificationChannel(CHANNEL,"LIFE EXP watch connection",NotificationManager.IMPORTANCE_LOW));
    }
    @Override public IBinder onBind(Intent i){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null||"disconnect".equals(intent.getAction())){wanted=false;unavailable=false;closeLink();publish(false,"off","");stopSelf();return START_NOT_STICKY;}
        if(!"connect".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        unavailable=false;name=intent.getStringExtra("name");if(name==null)name="Watch";if(name.length()>100)name=name.substring(0,100);
        try{
            startForeground(NOTICE,notification("Connecting to your watch"));
            if(Build.VERSION.SDK_INT>=31&&checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED)throw new SecurityException();
            BluetoothManager manager=(BluetoothManager)getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter=manager==null?null:manager.getAdapter();
            String address=intent.getStringExtra("address");
            if(adapter==null||address==null||!BluetoothAdapter.checkBluetoothAddress(address)||!adapter.isEnabled())throw new IllegalStateException();
            closeLink();device=adapter.getRemoteDevice(address);paused=false;wanted=true;retry.reset();openLink();
        }catch(RuntimeException e){wanted=false;unavailable=true;closeLink();publish(false,"unavailable",name);stopSelf();}
        return START_NOT_STICKY;
    }
    private Notification notification(String text){
        Intent stop=new Intent(this,WatchLinkService.class).setAction("disconnect");
        PendingIntent action=PendingIntent.getService(this,1,stop,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("LIFE EXP watch link").setContentText(text).setOngoing(true)
            .addAction(new Notification.Action.Builder(null,"Disconnect",action).build()).build();
    }
    private void update(String status){
        publish(wanted,status,name);
        NotificationManager nm=(NotificationManager)getSystemService(Context.NOTIFICATION_SERVICE);
        if(nm!=null){
            String label="connected".equals(status)?"Watch connected":"paused".equals(status)?"Paused for a watch test":"reconnecting".equals(status)?"Reconnecting to your watch":"Connecting to your watch";
            try{nm.notify(NOTICE,notification(label));}catch(SecurityException ignored){}
        }
    }
    private final Runnable reconnect=new Runnable(){@Override public void run(){if(wanted&&!paused)openLink();}};
    private final Runnable timeout=new Runnable(){@Override public void run(){if(wanted&&!paused){closeLink();scheduleRetry();}}};
    private void openLink(){
        if(!wanted||paused||device==null)return;
        closeLink();update(retry.retrying()?"reconnecting":"connecting");
        try{
            gatt=device.connectGatt(this,false,callback,BluetoothDevice.TRANSPORT_LE);
            if(gatt==null){scheduleRetry();return;}
            handler.postDelayed(timeout,18000L);
        }catch(SecurityException|IllegalStateException e){scheduleRetry();}
    }
    private void scheduleRetry(){
        if(!wanted||paused)return;
        long delay=retry.nextDelay(SystemClock.elapsedRealtime());
        if(delay<0){wanted=false;unavailable=true;publish(false,"unavailable",name);stopSelf();return;}
        update("reconnecting");handler.postDelayed(reconnect,delay);
    }
    private final BluetoothGattCallback callback=new BluetoothGattCallback(){
        @Override public void onConnectionStateChange(final BluetoothGatt client,final int status,final int newState){
            handler.post(new Runnable(){@Override public void run(){
                if(client!=gatt||!wanted||paused)return;
                if(status==BluetoothGatt.GATT_SUCCESS&&newState==BluetoothProfile.STATE_CONNECTED){
                    handler.removeCallbacks(timeout);retry.connected(SystemClock.elapsedRealtime());update("connected");
                }else if(status!=BluetoothGatt.GATT_SUCCESS||newState==BluetoothProfile.STATE_DISCONNECTED){closeLink();scheduleRetry();}
            }});
        }
    };
    private void closeLink(){
        handler.removeCallbacks(reconnect);handler.removeCallbacks(timeout);
        BluetoothGatt old=gatt;gatt=null;
        if(old!=null){try{old.disconnect();}catch(SecurityException ignored){}try{old.close();}catch(SecurityException ignored){}}
    }
    @Override public void onDestroy(){
        wanted=false;paused=false;closeLink();handler.removeCallbacksAndMessages(null);device=null;
        if(instance==this){instance=null;publish(false,unavailable?"unavailable":"off",unavailable?name:"");}stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
}
