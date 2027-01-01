package android.app;import android.content.*;import android.os.IBinder;
public class Service extends Context {
 public static final int START_NOT_STICKY=2,STOP_FOREGROUND_REMOVE=1;public boolean stopped;
 public void onCreate(){}public int onStartCommand(Intent i,int f,int id){return 0;}public IBinder onBind(Intent i){return null;}public void onDestroy(){}
 public void startForeground(int id,Notification n){}public void stopForeground(int flags){}public void stopSelf(){stopped=true;}
}
