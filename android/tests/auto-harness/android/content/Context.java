package android.content; import android.bluetooth.*;import android.app.*;import java.io.File;
public class Context{
 public static final String NOTIFICATION_SERVICE="notification",BLUETOOTH_SERVICE="bluetooth";public static final int MODE_PRIVATE=0,RECEIVER_EXPORTED=2;
 public static final BluetoothManager manager=new BluetoothManager();public static final SharedPreferences preferences=new SharedPreferences();
 public static boolean permitted=true;public static Intent started;public static BroadcastReceiver receiver;
 private static final File folder=new File(System.getProperty("java.io.tmpdir"),"life-radio-test-"+System.nanoTime());
 public int checkSelfPermission(String p){return permitted?0:-1;}
 public Object getSystemService(String name){return BLUETOOTH_SERVICE.equals(name)?manager:new NotificationManager();}
 public File getNoBackupFilesDir(){folder.mkdirs();return folder;}
 public SharedPreferences getSharedPreferences(String name,int mode){return preferences;}
 public Object startForegroundService(Intent i){started=i;return null;}public boolean stopService(Intent i){return true;}
 public Intent registerReceiver(BroadcastReceiver b,IntentFilter f){receiver=b;return null;}
 public Intent registerReceiver(BroadcastReceiver b,IntentFilter f,int flags){return registerReceiver(b,f);}
 public void unregisterReceiver(BroadcastReceiver b){if(receiver==b)receiver=null;}
 public static void signalRadio(){if(receiver!=null)receiver.onReceive(new Context(),new Intent(BluetoothAdapter.ACTION_STATE_CHANGED));}
}
