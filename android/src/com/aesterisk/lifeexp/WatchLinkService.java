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
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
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
import java.io.File;
import java.util.UUID;

/** Opt-in remembered watch link, with verified read-only queries and a private pending inbox. */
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
    private static final String PREF="life_exp_watch_link_private";
    private final WatchAutoSync sync=new WatchAutoSync(handler,new Runnable(){@Override public void run(){if(wanted&&!paused){closeLink();scheduleRetry();}}});
    private static File spoolDirectory(Context context){return new File(context.getNoBackupFilesDir(),"watch-auto-v1");}
    static void forgetSelection(Context context){forget(context);}
    private static void forget(Context context){
        // Invalidate queued connection intents before removing the private inbox.
        context.getSharedPreferences(PREF,MODE_PRIVATE).edit().clear().commit();
        WatchAutoInbox.disable(spoolDirectory(context));
    }
    static void restoreRemembered(Context context){
        if(instance!=null)return;
        android.content.SharedPreferences p=context.getSharedPreferences(PREF,MODE_PRIVATE);
        String address=p.getString("address","");if(!BluetoothAdapter.checkBluetoothAddress(address))return;
        String generation=p.getString("generation","");
        // Build 222 remembered the selected watch but had no durable inbox.
        if(!WatchAutoSpool.validToken(generation)){
            generation=UUID.randomUUID().toString();
            WatchAutoInbox.disable(spoolDirectory(context));
            if(!p.edit().putString("generation",generation).commit())return;
        }
        Intent intent=new Intent(context,WatchLinkService.class).setAction("connect").putExtra("address",address).putExtra("name",p.getString("name","Watch")).putExtra("generation",generation);
        try{context.startForegroundService(intent);}catch(RuntimeException ignored){}
    }

    static synchronized String statusJson(){
        org.json.JSONObject json=new org.json.JSONObject();
        try{json.put("active",enabled);json.put("state",state);json.put("name",deviceName);}catch(org.json.JSONException ignored){}
        return json.toString();
    }
    private static synchronized void publish(boolean active,String status,String name){
        enabled=active;state=status;deviceName=name;
    }
    // MainActivity posts this to the same main looper that serializes GATT.
    static void syncNow(){
        WatchLinkService service=instance;
        if(service!=null&&service.wanted&&!service.paused&&"connected".equals(state))service.sync.syncNow();
    }
    static boolean pauseForDiagnostics(){
        WatchLinkService service=instance;
        if(service==null||!service.wanted||service.paused)return false;
        service.paused=true;service.closeLink();WatchAutoInbox.state("paused");service.update("paused");return true;
    }
    static void resumeAfterDiagnostics(){
        WatchLinkService service=instance;
        if(service!=null&&service.wanted&&service.paused){service.paused=false;service.retry.reset();service.update("connecting");service.handler.postDelayed(service.reconnect,700L);}
    }
    static void connect(Context context,BluetoothDevice device,String name){
        String address=device.getAddress(),generation=UUID.randomUUID().toString();
        if(!BluetoothAdapter.checkBluetoothAddress(address))throw new IllegalArgumentException("Invalid watch");
        // Explicit selection always starts a new generation, even for the
        // same address, so pending data cannot cross a changed watch.
        forget(context);
        if(!context.getSharedPreferences(PREF,MODE_PRIVATE).edit().putString("address",address)
            .putString("name",name==null?"Watch":name).putString("generation",generation).commit())throw new IllegalStateException("Could not remember watch");
        Intent intent=new Intent(context,WatchLinkService.class).setAction("connect");
        intent.putExtra("address",address);intent.putExtra("name",name);intent.putExtra("generation",generation);
        try{context.startForegroundService(intent);}catch(RuntimeException e){forget(context);throw e;}
    }
    static void disconnect(Context context){
        WatchAutoInbox.disable();forget(context);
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
        if(intent==null||"disconnect".equals(intent.getAction())){WatchAutoInbox.disable();forget(this);wanted=false;unavailable=false;closeLink();publish(false,"off","");stopSelf();return START_NOT_STICKY;}
        if(!"connect".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        try{
            startForeground(NOTICE,notification("Connecting to your watch"));
            // Restore or selection may have been posted before sign-out or
            // disconnect. Never allow a stale intent to revive a forgotten link.
            android.content.SharedPreferences preferences=getSharedPreferences(PREF,MODE_PRIVATE);
            String generation=intent.getStringExtra("generation");
            if(!WatchAutoSpool.validToken(generation)||!generation.equals(preferences.getString("generation",""))
                ||!preferences.getString("address","").equals(intent.getStringExtra("address"))){
                // An existing newer link belongs to another generation; leave it alone.
                if(!wanted){stopSelf();}else update(state);
                return START_NOT_STICKY;
            }
            unavailable=false;name=intent.getStringExtra("name");if(name==null)name="Watch";if(name.length()>100)name=name.substring(0,100);
            WatchAutoInbox.begin(spoolDirectory(this),generation);
            if(Build.VERSION.SDK_INT>=31&&checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED)throw new SecurityException();
            BluetoothManager manager=(BluetoothManager)getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter=manager==null?null:manager.getAdapter();
            String address=intent.getStringExtra("address");
            if(adapter==null||address==null||!BluetoothAdapter.checkBluetoothAddress(address)||!adapter.isEnabled())throw new IllegalStateException();
            closeLink();device=adapter.getRemoteDevice(address);paused=false;wanted=true;retry.reset();
            openLink();
        }catch(RuntimeException e){wanted=false;unavailable=true;closeLink();WatchAutoInbox.state("retry");publish(false,"unavailable",name);stopSelf();}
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
        if(delay<0){wanted=false;unavailable=true;WatchAutoInbox.state("retry");publish(false,"unavailable",name);stopSelf();return;}
        WatchAutoInbox.state("retry");update("reconnecting");handler.postDelayed(reconnect,delay);
    }
    private final BluetoothGattCallback callback=new BluetoothGattCallback(){
        @Override public void onConnectionStateChange(final BluetoothGatt client,final int status,final int newState){
            handler.post(new Runnable(){@Override public void run(){
                if(client!=gatt||!wanted||paused)return;
                if(status==BluetoothGatt.GATT_SUCCESS&&newState==BluetoothProfile.STATE_CONNECTED){
                    handler.removeCallbacks(timeout);retry.connected(SystemClock.elapsedRealtime());update("connected");sync.connected(client);
                }else if(status!=BluetoothGatt.GATT_SUCCESS||newState==BluetoothProfile.STATE_DISCONNECTED){closeLink();scheduleRetry();}
            }});
        }
        @Override public void onServicesDiscovered(BluetoothGatt client,int status){handler.post(new Runnable(){@Override public void run(){sync.services(client,status);}});}
        @Override public void onCharacteristicRead(BluetoothGatt client,BluetoothGattCharacteristic ch,byte[] value,int status){
            byte[] copy=value==null?null:value.clone();handler.post(new Runnable(){@Override public void run(){sync.readResult(client,ch,copy,status);}});
        }
        @Override public void onCharacteristicRead(BluetoothGatt client,BluetoothGattCharacteristic ch,int status){
            if(Build.VERSION.SDK_INT>=33)return;byte[] value=ch.getValue(),copy=value==null?null:value.clone();
            handler.post(new Runnable(){@Override public void run(){sync.readResult(client,ch,copy,status);}});
        }
        @Override public void onDescriptorWrite(BluetoothGatt client,BluetoothGattDescriptor descriptor,int status){handler.post(new Runnable(){@Override public void run(){sync.descriptorResult(client,descriptor,status);}});}
        @Override public void onCharacteristicWrite(BluetoothGatt client,BluetoothGattCharacteristic ch,int status){handler.post(new Runnable(){@Override public void run(){sync.writeResult(client,ch,status);}});}
        @Override public void onCharacteristicChanged(BluetoothGatt client,BluetoothGattCharacteristic ch,byte[] value){
            byte[] copy=value==null?null:value.clone();handler.post(new Runnable(){@Override public void run(){sync.notification(client,ch,copy);}});
        }
        @Override public void onCharacteristicChanged(BluetoothGatt client,BluetoothGattCharacteristic ch){
            if(Build.VERSION.SDK_INT>=33)return;byte[] value=ch.getValue(),copy=value==null?null:value.clone();
            handler.post(new Runnable(){@Override public void run(){sync.notification(client,ch,copy);}});
        }
    };
    private void closeLink(){sync.stop();
        handler.removeCallbacks(reconnect);handler.removeCallbacks(timeout);
        BluetoothGatt old=gatt;gatt=null;
        if(old!=null){try{old.disconnect();}catch(SecurityException ignored){}try{old.close();}catch(SecurityException ignored){}}
    }
    @Override public void onDestroy(){
        wanted=false;paused=false;closeLink();handler.removeCallbacksAndMessages(null);device=null;
        if(instance==this){instance=null;publish(false,unavailable?"unavailable":"off",unavailable?name:"");}stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
}
