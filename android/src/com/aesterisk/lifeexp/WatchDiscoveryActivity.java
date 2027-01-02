package com.aesterisk.lifeexp;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.List;

/** Explicit, bounded discovery only. Never pairs, connects, reads GATT data,
 * sends commands, changes the remembered device, or stores a device list. */
public final class WatchDiscoveryActivity extends Activity {
    private static final int REQUEST=4101, SCAN_MS=12000;
    private static final int BG=Color.rgb(11,18,32), FG=Color.rgb(232,240,255), MUTED=Color.rgb(156,172,196);
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final WatchDiscoveryCatalog rows=new WatchDiscoveryCatalog();
    private BluetoothLeScanner scanner;
    private ScanCallback callback;
    private boolean visible, scanning, asking;
    private Button scan, stop;
    private TextView status;
    private LinearLayout results;
    private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
    private TextView text(String value,int size,int color){
        TextView v=new TextView(this);v.setText(value);v.setTextSize(size);v.setTextColor(color);
        v.setPadding(dp(4),dp(9),dp(4),dp(9));return v;
    }
    private Button button(String value){
        Button b=new Button(this);b.setText(value);b.setAllCaps(false);b.setMinHeight(dp(48));return b;
    }
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().setStatusBarColor(BG);getWindow().setNavigationBarColor(BG);
        ScrollView outer=new ScrollView(this);outer.setBackgroundColor(BG);outer.setFillViewport(true);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setPadding(dp(16),dp(16),dp(16),dp(24));
        outer.addView(root);
        Button back=button("‹ Back to LIFE EXP");back.setOnClickListener(new android.view.View.OnClickListener(){@Override public void onClick(android.view.View v){finish();}});root.addView(back);
        root.addView(text("Bluetooth device discovery",25,FG));
        root.addView(text("Find nearby BLE devices, including already-connected and known paired devices. Not every listed device is a watch. Aolon GT6 Pro is the only verified history driver. Matching a name does not prove compatibility.",14,MUTED));
        root.addView(text("Discovery only · no pairing, connection, health request or settings change. Your connected watch is not disconnected. Device names are shown locally and never saved.",13,MUTED));
        scan=button("Scan for Bluetooth devices");scan.setOnClickListener(new android.view.View.OnClickListener(){@Override public void onClick(android.view.View v){requestScan();}});root.addView(scan);
        stop=button("Stop scan");stop.setEnabled(false);stop.setOnClickListener(new android.view.View.OnClickListener(){@Override public void onClick(android.view.View v){finishScan("Scan stopped.");}});root.addView(stop);
        status=text("Ready. Bluetooth access is requested only when you scan.",14,MUTED);status.setAccessibilityLiveRegion(android.view.View.ACCESSIBILITY_LIVE_REGION_POLITE);root.addView(status);
        results=new LinearLayout(this);results.setOrientation(LinearLayout.VERTICAL);root.addView(results);
        setContentView(outer);
    }
    @Override protected void onStart(){super.onStart();visible=true;}
    @Override protected void onStop(){visible=false;asking=false;stopScan();rows.clear();results.removeAllViews();status.setText("Ready. Start a new scan.");super.onStop();}
    @Override protected void onDestroy(){handler.removeCallbacksAndMessages(null);stopScan();super.onDestroy();}
    private boolean has(String p){return checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED;}
    private boolean allowed(){return Build.VERSION.SDK_INT>=31?has(Manifest.permission.BLUETOOTH_SCAN)&&has(Manifest.permission.BLUETOOTH_CONNECT):has(Manifest.permission.ACCESS_FINE_LOCATION);}
    private void requestScan(){
        if(!visible||asking||scanning)return;
        if(!getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)){status.setText("Bluetooth LE is unavailable on this Android device.");return;}
        if(!allowed()){
            asking=true;
            try{requestPermissions(Build.VERSION.SDK_INT>=31?new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT}:new String[]{Manifest.permission.ACCESS_FINE_LOCATION},REQUEST);}
            catch(RuntimeException e){asking=false;status.setText("Bluetooth permission could not be requested.");}
            return;
        }
        startScan();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grant){
        super.onRequestPermissionsResult(request,permissions,grant);
        if(request!=REQUEST)return;
        boolean pending=asking;asking=false;
        if(!pending||!visible)return;
        if(allowed())startScan();else status.setText("Bluetooth permission was not granted. No devices inspected.");
    }
    private void add(BluetoothDevice device,String advertised,String detail){
        if(!visible||device==null)return;
        try{
            String address=device.getAddress(); // memory-only deduplication, never displayed
            if(address==null)return;
            String name=advertised;if(name==null||name.trim().isEmpty())name=device.getName();
            String label=rows.add(address,name,detail);
            if(label==null)return;
            TextView row=text(label,15,FG);row.setBackgroundColor(Color.rgb(22,33,52));
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.setMargins(0,dp(5),0,dp(5));results.addView(row,lp);
        }catch(SecurityException ignored){}
    }
    private final Runnable timeout=new Runnable(){@Override public void run(){finishScan("Scan complete.");}};
    private void startScan(){
        if(!visible||!allowed())return;
        stopScan();rows.clear();results.removeAllViews();
        try{
            BluetoothManager manager=(BluetoothManager)getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter=manager==null?null:manager.getAdapter();
            if(adapter==null||!adapter.isEnabled()){status.setText("Turn on Bluetooth in Android settings, then try again.");return;}
            for(BluetoothDevice d:manager.getConnectedDevices(BluetoothProfile.GATT))add(d,null,"Connected LE");
            for(BluetoothDevice d:adapter.getBondedDevices()){
                if(d==null)continue;int type=d.getType();
                if(type==BluetoothDevice.DEVICE_TYPE_LE||type==BluetoothDevice.DEVICE_TYPE_DUAL)add(d,null,"Known paired BLE");
            }
            scanner=adapter.getBluetoothLeScanner();
            if(scanner==null){finishScan("BLE scanner unavailable; known devices are listed.");return;}
            final ScanCallback next=new ScanCallback(){
                @Override public void onScanResult(int type,final ScanResult r){final ScanCallback owner=this;handler.post(new Runnable(){@Override public void run(){
                    if(!visible||!scanning||callback!=owner||r==null)return;
                    add(r.getDevice(),r.getScanRecord()==null?null:r.getScanRecord().getDeviceName(),"Nearby BLE");
                }});}
                @Override public void onBatchScanResults(List<ScanResult> list){if(list!=null)for(ScanResult r:list)onScanResult(0,r);}
                @Override public void onScanFailed(int reason){final ScanCallback owner=this;handler.post(new Runnable(){@Override public void run(){if(callback==owner)finishScan("BLE scan unavailable. Known devices may still be listed.");}});}
            };
            callback=next;scanning=true;scan.setEnabled(false);stop.setEnabled(true);
            status.setText("Scanning for 12 seconds…");
            scanner.startScan(java.util.Collections.emptyList(),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build(),next);
            handler.postDelayed(timeout,SCAN_MS);
        }catch(RuntimeException e){finishScan("Bluetooth unavailable. Check Android permissions and Bluetooth settings.");}
    }
    private void stopScan(){
        handler.removeCallbacks(timeout);ScanCallback old=callback;BluetoothLeScanner oldScanner=scanner;
        callback=null;scanner=null;scanning=false;
        if(old!=null&&oldScanner!=null)try{oldScanner.stopScan(old);}catch(RuntimeException ignored){}
        if(scan!=null)scan.setEnabled(true);if(stop!=null)stop.setEnabled(false);
    }
    private void finishScan(String message){
        stopScan();status.setText(message+" "+rows.size()+" device(s) found"+(rows.size()>=WatchDiscoveryCatalog.LIMIT?" (display limit reached).":"."));
    }
}
