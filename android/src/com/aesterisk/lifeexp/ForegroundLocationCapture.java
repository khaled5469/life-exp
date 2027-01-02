package com.aesterisk.lifeexp;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;

/** One explicit foreground fix. Neither a persistent location history nor a service. */
final class ForegroundLocationCapture {
    interface Result { void post(String token, JSONObject result); }
    private final Activity activity;
    private final int permissionCode;
    private final Result callback;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final LocationCaptureGate gate=new LocationCaptureGate();
    private boolean permissionInFlight,routeFix;
    private LocationManager manager;
    private LocationListener listener;
    private Runnable timeout;
    ForegroundLocationCapture(Activity activity,int permissionCode,Result callback){
        this.activity=activity;this.permissionCode=permissionCode;this.callback=callback;
    }
    private long now(){return SystemClock.elapsedRealtime();}
    private boolean fine(){return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;}
    private boolean allowed(){return fine()||activity.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;}
    private void send(String id,String status,Location point){
        if(id==null)return;
        try {
            JSONObject data=new JSONObject();data.put("status",status);
            if(point!=null){
                JSONObject coords=new JSONObject();coords.put("latitude",point.getLatitude());coords.put("longitude",point.getLongitude());coords.put("accuracy",point.getAccuracy());
                data.put("coords",coords);data.put("timestamp",point.getTime());
            }
            callback.post(id,data);
        }catch(Exception ignored){/* No coordinates or error details logged. */}
    }
    void begin(String id){begin(id,false);}
    void begin(String id,boolean forRoute){
        if(!LocationCaptureGate.validToken(id))return;
        if(permissionInFlight||!gate.begin(id,now(),allowed())){send(id,"unavailable",null);return;}
        routeFix=forRoute;
        timeout=()->{if(gate.matches(id))finish("timeout",null);};
        handler.postDelayed(timeout,LocationCaptureGate.MAX_MS);
        if(gate.phase()==LocationCaptureGate.Phase.PERMISSION){
            permissionInFlight=true;
            try{activity.requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},permissionCode);}
            catch(RuntimeException e){permissionInFlight=false;finish("denied",null);}
        }else start();
    }
    void permissionResult(){
        if(!permissionInFlight)return;
        permissionInFlight=false;
        if(gate.phase()!=LocationCaptureGate.Phase.PERMISSION)return;
        if(gate.expired(now())){finish("timeout",null);return;}
        if(!gate.permissionResult(allowed(),now())){finish("denied",null);return;}
        start(); // If Activity hasn't resumed, gate waits for onResume.
    }
    void resume(){gate.resume();if(gate.expired(now()))finish("timeout",null);else if(gate.phase()==LocationCaptureGate.Phase.READY)start();}
    void pause(){
        String id=gate.pause();
        if(id==null&&routeFix&&gate.phase()!=LocationCaptureGate.Phase.IDLE)id=gate.clear();
        if(id!=null){removeListener();send(id,"cancelled",null);}
    }
    void cancel(String id){if(gate.matches(id))finish("cancelled",null);}
    void destroy(){gate.clear();removeListener();permissionInFlight=false;}
    private void start(){
        if(gate.phase()!=LocationCaptureGate.Phase.READY)return;
        if(gate.expired(now())){finish("timeout",null);return;}
        if(!allowed()||routeFix&&!fine()){finish("denied",null);return;}
        if(!gate.start(now()))return;
        final String token=gate.token();
        try{
            manager=(LocationManager)activity.getSystemService(Context.LOCATION_SERVICE);
            if(manager==null){finish("unavailable",null);return;}
            listener=new LocationListener(){
                @Override public void onLocationChanged(Location p){
                    if(!gate.accepts(token,now())||!valid(p)||routeFix&&p.getAccuracy()>50f)return;
                    finish("ok",p);
                }
                @Override public void onProviderEnabled(String provider){}
                @Override public void onProviderDisabled(String provider){}
                @Override public void onStatusChanged(String provider,int status,Bundle extras){}
            };
            boolean started=false;
            // Approximate permission permits a network fix, if the OS offers it.
            // A precise user still gets explicit accuracy, never a fabricated GPS fix.
            if(fine())started=subscribe(LocationManager.GPS_PROVIDER)||started;
            if(!routeFix)started=subscribe(LocationManager.NETWORK_PROVIDER)||started;
            if(!started)finish("unavailable",null);
        }catch(RuntimeException e){finish("unavailable",null);}
    }
    private boolean subscribe(String provider){
        try{
            if(!manager.isProviderEnabled(provider))return false;
            manager.requestLocationUpdates(provider,1000L,0f,listener,Looper.getMainLooper());
            return true;
        }catch(RuntimeException e){return false;}
    }
    private static boolean valid(Location p){
        if(p==null||!p.hasAccuracy())return false;
        double lat=p.getLatitude(),lon=p.getLongitude(),a=p.getAccuracy();
        long timestamp=p.getTime(),now=System.currentTimeMillis();
        return Double.isFinite(lat)&&lat>=-90&&lat<=90&&Double.isFinite(lon)&&lon>=-180&&lon<=180&&Double.isFinite(a)&&a>0&&a<=10000&&timestamp>0&&timestamp>=now-30000&&timestamp<=now+5000;
    }
    private void finish(String status,Location point){
        String id=gate.clear();removeListener();send(id,status,point);
    }
    private void removeListener(){
        if(timeout!=null){handler.removeCallbacks(timeout);timeout=null;}
        if(manager!=null&&listener!=null)try{manager.removeUpdates(listener);}catch(RuntimeException ignored){}
        listener=null;manager=null;
    }
}
