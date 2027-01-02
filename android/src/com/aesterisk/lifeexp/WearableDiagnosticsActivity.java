package com.aesterisk.lifeexp;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.view.View;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Opt-in, foreground-only discovery, capability read and explicit step history probe.
 * Only the documented legacy query and temporary GATT notification subscription are written.
 * No watch configuration, pairing changes, firmware operations or health record saves.
 * No addresses or diagnostic results are persisted or sent anywhere.
 */
public final class WearableDiagnosticsActivity extends Activity {
    // Process-local summary only. Never store BLE addresses, health data or pairing keys.
    // Android system-wide Bluetooth connections are NOT LIFE EXP connections.
    private static String linkState="disconnected", lastDevice="", lastOutcome="none";
    private static long lastChecked=0;
    private static String pendingStepPreview="",pendingToken="";
    private static final Map<String,String> functionResults=new LinkedHashMap<>();
    private static final Map<String,String> pendingVitals=new LinkedHashMap<>(),vitalTokens=new LinkedHashMap<>();
    static synchronized String vitalPreviewJson(String metric){return pendingVitals.getOrDefault(metric,"");}
    static synchronized boolean clearVitalPreview(String metric,String token){
        if(token==null||!token.equals(vitalTokens.get(metric)))return false;
        pendingVitals.remove(metric);vitalTokens.remove(metric);return true;
    }
    private static synchronized void discardVitalPreview(String metric){pendingVitals.remove(metric);vitalTokens.remove(metric);}
    static synchronized void discardVitalPreviews(){pendingVitals.clear();vitalTokens.clear();discardSleepPreview();discardSportsPreview();discardStressPreview();}
    // Process-only pending review. Never include these records in shared diagnostics.
    private static String sleepToken="";
    private static final Map<String,org.json.JSONObject> pendingSleep=new LinkedHashMap<>();
    static synchronized void discardSleepPreview(){pendingSleep.clear();sleepToken="";}
    static synchronized String sleepPreviewJson(){
        if(pendingSleep.isEmpty())return "";
        try{
            org.json.JSONObject payload=new org.json.JSONObject();
            payload.put("token",sleepToken);payload.put("records",new org.json.JSONArray(pendingSleep.values()));
            return payload.toString();
        }catch(org.json.JSONException e){return "";}
    }
    static synchronized boolean clearSleepDay(String token,String date){
        if(token==null||!token.equals(sleepToken)||!pendingSleep.containsKey(date))return false;
        pendingSleep.remove(date);if(pendingSleep.isEmpty())sleepToken="";return true;
    }
    private static synchronized void publishSleepPreview(SleepHistoryPreview preview){
        discardSleepPreview();
        try{
            long observed=System.currentTimeMillis();
            for(Map.Entry<java.time.LocalDate,int[]> entry:preview.reviewableDays().entrySet()){
                String date=entry.getKey().toString();int[] m=entry.getValue();
                org.json.JSONObject r=new org.json.JSONObject();
                r.put("source","ute-watch");r.put("date",date);r.put("deep",m[1]);r.put("light",m[2]);r.put("awake",m[3]);r.put("rem",m[4]);r.put("observedAt",observed);
                pendingSleep.put(date,r);
            }
            if(!pendingSleep.isEmpty())sleepToken=UUID.randomUUID().toString();
        }catch(org.json.JSONException e){discardSleepPreview();}
    }
    private static String sportsToken="";
    private static final Map<String,org.json.JSONObject> pendingSports=new LinkedHashMap<>();
    static synchronized void discardSportsPreview(){pendingSports.clear();sportsToken="";}
    static synchronized String sportsPreviewJson(){
        if(pendingSports.isEmpty())return "";
        try{
            org.json.JSONObject payload=new org.json.JSONObject();
            payload.put("token",sportsToken);payload.put("records",new org.json.JSONArray(pendingSports.values()));
            return payload.toString();
        }catch(org.json.JSONException e){return "";}
    }
    static synchronized boolean clearSportsSession(String token,String key){
        if(token==null||!token.equals(sportsToken)||!pendingSports.containsKey(key))return false;
        pendingSports.remove(key);if(pendingSports.isEmpty())sportsToken="";return true;
    }
    private static Object nullableNumber(Number n){return n==null?org.json.JSONObject.NULL:n;}
    private static synchronized void publishSportsPreview(SportsHistoryPreview preview){
        discardSportsPreview();
        try{
            long observed=System.currentTimeMillis();
            for(SportsHistoryPreview.Review v:preview.reviewable()){
                org.json.JSONObject r=new org.json.JSONObject();
                r.put("source","ute-watch");r.put("start",v.start);r.put("mode",v.mode);r.put("observedAt",observed);
                r.put("spanSeconds",nullableNumber(v.spanSeconds));r.put("durationSeconds",nullableNumber(v.durationSeconds));
                r.put("steps",nullableNumber(v.steps));r.put("kcal",nullableNumber(v.kcal));r.put("distanceMeters",nullableNumber(v.distanceMeters));
                r.put("jumps",nullableNumber(v.jumps));r.put("avgHr",nullableNumber(v.avgHr));r.put("minHr",nullableNumber(v.minHr));r.put("maxHr",nullableNumber(v.maxHr));
                pendingSports.put(v.key(),r);
            }
            if(!pendingSports.isEmpty())sportsToken=UUID.randomUUID().toString();
        }catch(org.json.JSONException e){discardSportsPreview();}
    }
    private static synchronized void publishVitalPreview(VitalHistoryPreview preview){
        if(preview==null||preview.size()==0||!preview.integrityVerified())return;
        try{
            org.json.JSONArray rows=new org.json.JSONArray();long observed=System.currentTimeMillis();
            for(Map.Entry<java.time.LocalDateTime,Integer> entry:preview.records().entrySet()){
                java.time.LocalDateTime stamp=entry.getKey();
                org.json.JSONObject r=new org.json.JSONObject();
                r.put("source","ute-watch");r.put("metric",preview.metric);r.put("date",stamp.toLocalDate().toString());
                r.put("time",String.format(Locale.ROOT,"%02d:%02d",stamp.getHour(),stamp.getMinute()));
                r.put("value",entry.getValue());r.put("observedAt",observed);rows.put(r);
            }
            String token=UUID.randomUUID().toString();org.json.JSONObject payload=new org.json.JSONObject();
            payload.put("token",token);payload.put("metric",preview.metric);payload.put("records",rows);
            pendingVitals.put(preview.metric,payload.toString());vitalTokens.put(preview.metric,token);
        }catch(org.json.JSONException e){discardVitalPreview(preview.metric);}
    }
    // Private, process-only diagnostic summary; never a save or auto-sync inbox.
    private static String pendingStressPreview="";
    static synchronized String stressPreviewJson(){return pendingStressPreview;}
    private static synchronized void discardStressPreview(){pendingStressPreview="";}
    private static synchronized void publishStressPreview(StressHistoryPreview preview){
        discardStressPreview();
        if(preview==null||!preview.previewAllowed()||preview.size()==0)return;
        try{
            org.json.JSONObject payload=new org.json.JSONObject();
            payload.put("interval",preview.interval);payload.put("quality",preview.checksPassed()?"checked":"partial");
            org.json.JSONArray rows=new org.json.JSONArray();
            for(int i=0;i<StressHistoryPreview.IDS.length;i++){
                StressHistoryPreview.Metric m=preview.metrics[i];org.json.JSONObject item=new org.json.JSONObject();
                item.put("id",StressHistoryPreview.IDS[i]);item.put("count",m.values.size());item.put("missing",m.missing);
                item.put("invalid",m.invalid);item.put("duplicate",m.duplicate);item.put("conflict",m.conflict);
                item.put("future",m.future);item.put("old",m.old);
                if(m.values.isEmpty())item.put("latest",org.json.JSONObject.NULL);
                else{
                    Map.Entry<java.time.LocalDateTime,Integer> last=m.values.lastEntry();
                    org.json.JSONObject reading=new org.json.JSONObject();reading.put("date",last.getKey().toLocalDate().toString());
                    reading.put("time",String.format(Locale.ROOT,"%02d:%02d",last.getKey().getHour(),last.getKey().getMinute()));
                    reading.put("value",last.getValue());item.put("latest",reading);
                }
                org.json.JSONArray days=new org.json.JSONArray();
                for(Map.Entry<java.time.LocalDate,StressHistoryPreview.Day> entry:preview.days(i).entrySet()){
                    StressHistoryPreview.Day d=entry.getValue();org.json.JSONObject day=new org.json.JSONObject();
                    day.put("date",entry.getKey().toString());day.put("count",d.count);
                    if(m.mood){day.put("negative",d.moodCounts[0]);day.put("peaceful",d.moodCounts[1]);day.put("positive",d.moodCounts[2]);}
                    else{day.put("min",d.min);day.put("max",d.max);day.put("mean",d.mean());}
                    days.put(day);
                }
                item.put("days",days);rows.put(item);
            }
            payload.put("metrics",rows);pendingStressPreview=payload.toString();
        }catch(org.json.JSONException e){discardStressPreview();}
    }
    static synchronized String functionResultsJson(){return new org.json.JSONObject(functionResults).toString();}
    private static synchronized void recordFunction(String id,String value){functionResults.put(id,value);}
    static synchronized String stepPreviewJson(){return pendingStepPreview;}
    static synchronized boolean clearStepPreview(String token){
        if(token==null||!token.equals(pendingToken))return false;
        pendingStepPreview="";pendingToken="";return true;
    }
    static synchronized void discardStepPreview(){pendingStepPreview="";pendingToken="";}
    static synchronized void discardFunctionResults(){functionResults.clear();discardStressPreview();}
    private static synchronized boolean publishStepPreview(LegacyStepProbe probe){
        if(probe==null||!probe.reviewable())return false;
        try{
            org.json.JSONArray rows=new org.json.JSONArray();long observed=System.currentTimeMillis();
            for(Map.Entry<String,Integer> item:probe.records().entrySet()){
                String key=item.getKey();org.json.JSONObject row=new org.json.JSONObject();
                row.put("date",key.substring(0,10));row.put("hour",Integer.parseInt(key.substring(11)));
                row.put("steps",item.getValue());row.put("observedAt",observed);row.put("source","ute-watch");rows.put(row);
            }
            String token=UUID.randomUUID().toString();
            org.json.JSONObject payload=new org.json.JSONObject();payload.put("token",token);payload.put("records",rows);
            pendingToken=token;pendingStepPreview=payload.toString();return true;
        }catch(org.json.JSONException|IllegalArgumentException e){return false;}
    }
    static synchronized String statusJson(){
        org.json.JSONObject o=new org.json.JSONObject();
        try{
            o.put("connection",linkState);o.put("device",lastDevice);
            o.put("outcome",lastOutcome);o.put("checkedAt",lastChecked);
        }catch(org.json.JSONException ignored){}
        return o.toString();
    }
    private static synchronized void recordLink(String state){linkState=state;}
    private static synchronized void recordOutcome(String device,String outcome){
        lastDevice=device;lastOutcome=outcome;lastChecked=System.currentTimeMillis();
    }
    private static final int REQUEST_NEARBY = 6031, REQUEST_NOTICE=6032;
    private Candidate pendingLinkCandidate;
    private static final long SCAN_MS = 12000L, CONNECTION_MS = 18000L;
    private static final int BG = Color.rgb(11,18,32), PANEL = Color.rgb(19,31,48);
    private static final int FG = Color.rgb(237,245,255), MUTED = Color.rgb(158,177,201);
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<String, Candidate> candidates = new LinkedHashMap<>();
    private BluetoothManager manager;
    private BluetoothAdapter adapter;
    private BluetoothLeScanner scanner;
    private BluetoothGatt activeGatt;
    private boolean scanning, foreground;
    private CheckBox showOther;
    private TextView status, report;
    private LinearLayout results;
    private Button scanButton, stopButton, copyButton, fullCopyButton, capabilityButton, stepButton, reviewButton;
    private Candidate selectedCandidate;
    private boolean capabilityMode,stepMode,legacyVerified;
    private int stepPhase;
    private String requestedFunction="",manualAction="Heart rate";
    private android.widget.RadioGroup manualChoices;
    private static final String[] MANUAL_ACTIONS={"Heart rate","Blood oxygen","Blood pressure","Stress","Breathing exercise / rate (if available)","Steps (walk normally when safe)","Workout start/stop (optional)"};
    private String selectedManualAction(){
        if(manualChoices==null)return MANUAL_ACTIONS[0];
        int checked=manualChoices.getCheckedRadioButtonId();
        for(int i=0;i<manualChoices.getChildCount();i++)if(manualChoices.getChildAt(i).getId()==checked)return MANUAL_ACTIONS[i];
        return MANUAL_ACTIONS[0];
    }
    private boolean batchMode,batchActive,linkPicker,pausedPersistentLink;
    private Candidate batchCandidate;
    private WatchBatch batch;
    private final Runnable nextBatchTest=new Runnable(){@Override public void run(){runNextBatchTest();}};
    private boolean functionMode;
    private int functionPhase;
    private byte[] firstFeatures;
    private UteReadProbe functionProbe;
    private BluetoothGattCharacteristic functionWrite,functionNotify,functionExtraNotify,functionPendingNotify;
    private static final UUID UTE_BULK_NOTIFY=UUID.fromString("000034f2-0000-1000-8000-00805f9b34fb");
    private LegacyStepProbe stepProbe;
    private String discoveryReport="";
    private static final UUID UTE_WRITE=UUID.fromString("000033f1-0000-1000-8000-00805f9b34fb");
    private static final UUID UTE_NOTIFY=UUID.fromString("000033f2-0000-1000-8000-00805f9b34fb");
    private static final UUID CCCD=UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static final UUID UTE_SERVICE = UUID.fromString("000055ff-0000-1000-8000-00805f9b34fb");
    private static final UUID UTE_BULK_SERVICE = UUID.fromString("000056ff-0000-1000-8000-00805f9b34fb");
    private static final UUID UTE_BULK_FEATURES = UUID.fromString("000034f1-0000-1000-8000-00805f9b34fb");
    private String selectedName = "", reportText = "", diagnosticText = "", discoveryDiagnostics = "", capabilityDiagnostics = "";

    private static final class Candidate {
        final BluetoothDevice device; final String name; final String detail;
        Candidate(BluetoothDevice device, String name, String detail) {this.device=device;this.name=name;this.detail=detail;}
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        linkPicker=getIntent().getBooleanExtra("watchLink",false);
        String requested=getIntent().getStringExtra("watchFunction");
        if("all".equals(requested))batchMode=true;else if(UteReadProbe.known(requested==null?"":requested))requestedFunction=requested;
        manager = (BluetoothManager)getSystemService(Context.BLUETOOTH_SERVICE);
        adapter = manager == null ? null : manager.getAdapter();
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);scroll.setBackgroundColor(BG);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16),dp(16),dp(16),dp(24));
        scroll.addView(root);
        Button back = button("‹ Back to LIFE EXP");back.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){finish();}});root.addView(back);
        TextView title = label(linkPicker?"Keep watch connected":batchMode?"Run all watch tests":requestedFunction.isEmpty()?"Wearable lab":UteReadProbe.label(requestedFunction)+" test",26,FG);root.addView(title);
        root.addView(label("MISSION CONTROL / EXPERIMENTAL · USER-INITIATED",12,Color.rgb(101,242,198)));
        root.addView(label("Identify Bluetooth services exposed by your own watch. An optional UTE capability check reads only hardware feature flags. A separate opt-in step query previews received step history; you can then review and save it locally. No watch settings, firmware or pairing changes. Keep your watch nearby and leave the existing pairing intact.",14,MUTED));
        if(linkPicker)root.addView(label("Choose your watch once for automatic reconnection and supported history sync. The selection stays private on this device. Android may stop the background connection.",14,MUTED));
        else if(batchMode)root.addView(label("Choose your watch once. The 9 read-only compatibility checks will run in order, with a fresh connection per test. Keep the watch nearby and this screen open. You can stop at any time and copy a partial report. It may take several minutes.",14,MUTED));
        else if("live".equals(requestedFunction)){
            root.addView(label("Choose one manual action. After LIFE EXP says Listening, perform it on your watch (if that option exists). Let the reading finish or press Stop check to copy a partial report. Repeat for another action when convenient. No sensor readings or settings will be requested by the app.",14,MUTED));
            manualChoices=new android.widget.RadioGroup(this);manualChoices.setOrientation(android.widget.RadioGroup.VERTICAL);
            for(String action:MANUAL_ACTIONS){android.widget.RadioButton rb=new android.widget.RadioButton(this);rb.setId(View.generateViewId());rb.setText(action);rb.setTextColor(FG);manualChoices.addView(rb);}
            manualChoices.check(manualChoices.getChildAt(0).getId());root.addView(manualChoices);
        }
        else if(!requestedFunction.isEmpty())root.addView(label("Find and select your own watch, then confirm the read request. Test results are experimental; not for medical use.",14,MUTED));
        showOther = new CheckBox(this);showOther.setText("Show other named nearby devices");showOther.setTextColor(FG);showOther.setChecked(false);root.addView(showOther);
        scanButton = button("Find Aolon / GT6 watch"); scanButton.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){requestAndScan();}});root.addView(scanButton);
        stopButton = button("Stop check");stopButton.setEnabled(false);stopButton.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){cancelCheck("Check stopped.");}});root.addView(stopButton);
        status = label("Ready. Bluetooth permission is requested only when you start a check.",14,MUTED);root.addView(status);
        results = new LinearLayout(this);results.setOrientation(LinearLayout.VERTICAL);root.addView(results);
        report = label("",13,FG);report.setTextIsSelectable(true);report.setTypeface(android.graphics.Typeface.MONOSPACE);root.addView(report);
        capabilityButton=button("Read UTE capabilities");capabilityButton.setEnabled(false);capabilityButton.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){confirmCapabilityRead();}});root.addView(capabilityButton);
        stepButton=button("Test legacy step reading");stepButton.setEnabled(false);stepButton.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){confirmStepProbe();}});root.addView(stepButton);
        reviewButton=button("Review and save steps in Health");reviewButton.setEnabled(false);reviewButton.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){finish();}});root.addView(reviewButton);
        copyButton = button("Copy diagnostics only");copyButton.setEnabled(false);copyButton.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){copyReport(false);}});root.addView(copyButton);
        root.addView(label("Diagnostics include test counts and status only. Personal readings stay in the preview.",13,MUTED));
        fullCopyButton=button("Copy full preview (contains personal data)");fullCopyButton.setEnabled(false);fullCopyButton.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){confirmFullCopy();}});root.addView(fullCopyButton);
        setContentView(scroll);
    }
    private int dp(int value){return (int)(value*getResources().getDisplayMetrics().density+.5f);}
    private TextView label(String value,int size,int color){
        TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(color);t.setPadding(dp(4),dp(8),dp(4),dp(8));return t;
    }
    private Button button(String text){Button b=new Button(this);b.setText(text);b.setAllCaps(false);b.setTextColor(new android.content.res.ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{}},new int[]{MUTED,FG}));b.setBackgroundTintList(new android.content.res.ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{}},new int[]{BG,PANEL}));b.setMinHeight(dp(48));return b;}
    @Override protected void onStart(){super.onStart();foreground=true;}
    @Override protected void onStop(){foreground=false;cancelCheck("Check stopped when leaving the screen.");candidates.clear();results.removeAllViews();selectedCandidate=null;legacyVerified=false;capabilityButton.setEnabled(false);stepButton.setEnabled(false);reviewButton.setEnabled(false);super.onStop();}
    @Override protected void onDestroy(){handler.removeCallbacksAndMessages(null);stopScan();closeGatt();resumePersistentLink();super.onDestroy();}
    private boolean has(String permission){return checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;}
    private boolean hasNearby(){
        return Build.VERSION.SDK_INT>=31 ? has(Manifest.permission.BLUETOOTH_SCAN)&&has(Manifest.permission.BLUETOOTH_CONNECT) : has(Manifest.permission.ACCESS_FINE_LOCATION);
    }
    private void requestAndScan(){
        if(!foreground||batchActive)return;
        if(adapter==null||!getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)){status.setText("This Android device does not support Bluetooth LE.");return;}
        if(!hasNearby()){
            if(Build.VERSION.SDK_INT>=31)requestPermissions(new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT},REQUEST_NEARBY);
            else requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION},REQUEST_NEARBY);
            return;
        }
        startScan();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grant){
        super.onRequestPermissionsResult(request,permissions,grant);
        if(request==REQUEST_NOTICE){
            Candidate selected=pendingLinkCandidate;pendingLinkCandidate=null;
            if(selected!=null&&foreground)startPersistentLink(selected);return;
        }
        if(request==REQUEST_NEARBY){
            if(hasNearby()&&foreground)startScan();
            else status.setText("Bluetooth permission was not granted. Nothing was changed.");
        }
    }
    private boolean matching(String name){
        String n=name.toLowerCase(Locale.ROOT);return n.contains("aolon")||n.contains("gt6")||n.contains("gt 6");
    }
    private void addCandidate(BluetoothDevice device,String advertisedName,String detail){
        if(!foreground||device==null)return;
        try{
            String name=advertisedName;
            if(name==null||name.trim().isEmpty())name=device.getName();
            if(name==null||name.trim().isEmpty()||(!matching(name)&&!showOther.isChecked()))return;
            name=name.trim();
            String key=device.getAddress(); // in-memory deduplication only, never shown or copied
            if(candidates.size()>=30&&!candidates.containsKey(key))return;
            if(!candidates.containsKey(key)){
                final Candidate candidate=new Candidate(device,name,detail);candidates.put(key,candidate);
                Button row=button(candidate.name+" · "+candidate.detail);
                row.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){confirmDiscovery(candidate);}});results.addView(row);
            }
        }catch(SecurityException ignored){}
    }
    private final Runnable scanTimeout=new Runnable(){@Override public void run(){
        stopScan();
        status.setText(candidates.isEmpty()?"No matching watch found. Keep it nearby and try again; a connected watch may stop advertising.":"Scan finished. Select only your own watch to inspect its services.");
        scanButton.setEnabled(true);stopButton.setEnabled(false);
    }};
    private final ScanCallback scanCallback=new ScanCallback(){
        @Override public void onScanResult(int type,final ScanResult result){handler.post(new Runnable(){@Override public void run(){
            if(!scanning||!foreground)return;
            String name=result.getScanRecord()==null?null:result.getScanRecord().getDeviceName();
            addCandidate(result.getDevice(),name,"Nearby BLE");
        }});}
        @Override public void onBatchScanResults(List<ScanResult> batch){for(ScanResult r:batch)onScanResult(0,r);}
        @Override public void onScanFailed(final int error){handler.post(new Runnable(){@Override public void run(){if(!scanning)return;stopScan();status.setText("Bluetooth scan could not start ("+error+"). Known devices may still appear.");scanButton.setEnabled(true);stopButton.setEnabled(false);}});}
    };
    private void startScan(){
        if(!foreground||!hasNearby())return;
        cancelCheck("Preparing scan…");candidates.clear();results.removeAllViews();report.setText("");reportText="";diagnosticText="";discoveryDiagnostics="";capabilityDiagnostics="";setCopyEnabled(false);capabilityButton.setEnabled(false);stepButton.setEnabled(false);legacyVerified=false;selectedCandidate=null;discoveryReport="";
        try{
            if(!adapter.isEnabled()){status.setText("Turn Bluetooth on in Android settings, then retry.");return;}
            // Already-connected BLE devices and paired watch names can be listed
            // without changing pairing, even if the watch is no longer advertising.
            for(BluetoothDevice d:manager.getConnectedDevices(BluetoothProfile.GATT))addCandidate(d,null,"Connected LE");
            for(BluetoothDevice d:adapter.getBondedDevices())addCandidate(d,null,"Known paired device");
            scanner=adapter.getBluetoothLeScanner();
            if(scanner==null){status.setText("BLE scanner unavailable. If the watch appears above, you can inspect it.");return;}
            scanning=true;scanButton.setEnabled(false);stopButton.setEnabled(true);
            status.setText("Scanning for 12 seconds. Select your own watch only.");
            scanner.startScan(new ArrayList<>(),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build(),scanCallback);
            handler.postDelayed(scanTimeout,SCAN_MS);
        }catch(SecurityException|IllegalStateException e){stopScan();status.setText("Bluetooth scan unavailable. Check Android permissions or Bluetooth settings.");scanButton.setEnabled(true);stopButton.setEnabled(false);}
    }
    private void stopScan(){
        handler.removeCallbacks(scanTimeout);
        boolean wasScanning=scanning;scanning=false;
        if(wasScanning&&scanner!=null)try{scanner.stopScan(scanCallback);}catch(SecurityException|IllegalStateException ignored){}
        scanner=null;
    }
    private void confirmDiscovery(final Candidate c){
        if(batchActive)return;
        stopScan();scanButton.setEnabled(true);stopButton.setEnabled(false);
        if((linkPicker||batchMode||!requestedFunction.isEmpty())&&!WatchAutoDetect.matches(c.name)){status.setText("No verified driver for this model. Use Bluetooth device discovery instead. No connection or query was started.");return;}
        if(linkPicker){
            new AlertDialog.Builder(this).setTitle("Keep "+c.name+" connected?")
                .setMessage("Remember this watch privately on this device and reconnect automatically when LIFE EXP opens. Read supported histories about every 10 minutes while connected; validated records save when the signed-in app is open. No new measurements or changes to watch settings. Disconnect forgets the selection and stops sync.")
                .setNegativeButton("Cancel",null).setPositiveButton("Connect",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface d,int w){
                    if(Build.VERSION.SDK_INT>=33&&!has(Manifest.permission.POST_NOTIFICATIONS)){
                        pendingLinkCandidate=c;requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},REQUEST_NOTICE);
                    }else startPersistentLink(c);
                }}).show();return;
        }
        if(batchMode){
            new AlertDialog.Builder(this).setTitle("Run all nine tests on "+c.name+"?")
                .setMessage("LIFE EXP will connect and run battery, firmware and seven health/activity history compatibility checks sequentially. No health records are saved, no watch settings are changed, and nothing is uploaded. Keep this screen open and watch nearby. Stop any time.")
                .setNegativeButton("Cancel",null).setPositiveButton("Run all tests",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface d,int w){startBatch(c);}}).show();return;
        }
        if("live".equals(requestedFunction)){
            final String action=selectedManualAction();
            new AlertDialog.Builder(this).setTitle("Listen while you test "+action+"?")
                .setMessage("LIFE EXP will subscribe to both watch notification channels for 75 seconds. Start the action manually on the watch after Listening appears. Protocol counts and supported provisional supported live readings and hourly step values are displayed privately; shareable diagnostics omit readings. No measurement command is sent or health records saved.")
                .setNegativeButton("Cancel",null).setPositiveButton("Start listening",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface d,int w){manualAction=action;connect(c,false,false,true);}}).show();return;
        }
        if(!requestedFunction.isEmpty()){
            new AlertDialog.Builder(this).setTitle("Test "+UteReadProbe.label(requestedFunction)+"?")
                .setMessage("Read the feature flags on "+c.name+", then send only the verified query for this function. Responses are previewed, not stored as health records. No watch settings, pairing or firmware changes.")
                .setNegativeButton("Cancel",null).setPositiveButton("Run test",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface d,int w){connect(c,false,false,true);}}).show();return;
        }
        new AlertDialog.Builder(this).setTitle("Inspect "+c.name+"?")
            .setMessage("This opens a short Bluetooth service discovery connection and lists service/characteristic UUIDs and capabilities. No characteristic data is read or changed. Cancel any unexpected pairing prompt. This does not replace the Aolon app yet.")
            .setNegativeButton("Cancel",null).setPositiveButton("Inspect services",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface d,int w){connect(c,false);}}).show();
    }
    private void startPersistentLink(Candidate c){
        if(!foreground||!hasNearby())return;
        if(!WatchAutoDetect.matches(c.name)){status.setText("No verified driver for this model.");return;}
        try{WatchLinkService.connect(this,c.device,c.name);finish();}
        catch(RuntimeException e){status.setText("Could not start watch connection. Check Android nearby permissions.");}
    }
    private final Runnable connectionTimeout=new Runnable(){@Override public void run(){if(activeGatt!=null){if(functionMode){if(functionProbe!=null&&functionProbe.plan.passive()&&functionPhase==4){finishFunction("Passive listening window finished.");return;}finishFunction(functionProbe!=null&&functionProbe.matches>0?"Observation window ended; completeness is unverified.":"Timed out without a matching response.");return;}if(stepMode&&stepProbe!=null)finishStepProbe("Timed out; results may be incomplete.");else failed("Watch did not respond in time. No watch settings changed.");}}};
    private void confirmCapabilityRead(){
        final Candidate candidate=selectedCandidate;
        if(candidate==null||!capabilityButton.isEnabled())return;
        new AlertDialog.Builder(this).setTitle("Read UTE hardware capabilities?")
            .setMessage("The supplied Aolon app uses UTE. This optional check reads the 20-byte hardware feature bitmap from the matching read-capable Bluetooth characteristic. It does not request health history, send writes or change settings. It helps determine which future step-sync method the watch supports.")
            .setNegativeButton("Cancel",null)
            .setPositiveButton("Read capabilities",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface d,int w){connect(candidate,true);}}).show();
    }
    private void confirmStepProbe(){
        final Candidate candidate=selectedCandidate;
        if(candidate==null||!legacyVerified||!stepButton.isEnabled())return;
        new AlertDialog.Builder(this).setTitle("Test reading steps from "+candidate.name+"?")
            .setMessage("This experiment rechecks the hardware flag, enables a temporary Bluetooth response subscription and sends one documented request for stored hourly steps. It will display a provisional report only; no health records are saved or uploaded. Keep your Aolon app installed. Cancel any unexpected pairing prompt.")
            .setNegativeButton("Cancel",null).setPositiveButton("Read steps",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface d,int w){connect(candidate,true,true);}}).show();
    }
    private void connect(Candidate c,boolean readCapabilities){connect(c,readCapabilities,false);}
    private void connect(Candidate c,boolean readCapabilities,boolean readSteps){connect(c,readCapabilities,readSteps,false);}
    private void connect(Candidate c,boolean readCapabilities,boolean readSteps,boolean runFunction){
        if(!foreground||!hasNearby()||(readSteps&&(!legacyVerified||c!=selectedCandidate)))return;
        if((readCapabilities||readSteps||runFunction)&&!WatchAutoDetect.matches(c.name)){status.setText("No verified driver for this model. Service discovery only.");return;}
        if(!pausedPersistentLink)pausedPersistentLink=WatchLinkService.pauseForDiagnostics();
        closeGatt();if(runFunction){discardVitalPreview(requestedFunction);if("sleep".equals(requestedFunction))discardSleepPreview();if("sports".equals(requestedFunction))discardSportsPreview();if("stress".equals(requestedFunction))discardStressPreview();}functionMode=runFunction;functionPhase=0;firstFeatures=null;functionProbe=null;if(readSteps){discardStepPreview();reviewButton.setEnabled(false);}stepMode=readSteps;stepPhase=0;stepProbe=null;selectedName=c.name;recordOutcome(selectedName,"checking");recordLink("connecting");capabilityMode=readCapabilities;capabilityButton.setEnabled(false);stepButton.setEnabled(false);
        if(!readCapabilities){legacyVerified=false;discoveryReport="";if(!batchActive){reportText="";diagnosticText="";discoveryDiagnostics="";capabilityDiagnostics="";report.setText("");setCopyEnabled(false);}selectedCandidate=c;}
        status.setText((batchActive?"Test "+(batch.completed()+1)+"/"+batch.total()+" · ":"")+(runFunction?"Connecting for "+UteReadProbe.label(requestedFunction)+" on ":readSteps?"Rechecking legacy step capability on ":readCapabilities?"Checking UTE hardware capabilities on ":"Discovering services on ")+c.name+"…");scanButton.setEnabled(false);stopButton.setEnabled(true);
        try{
            activeGatt=c.device.connectGatt(this,false,gattCallback,BluetoothDevice.TRANSPORT_LE);
            if(activeGatt==null)throw new IllegalStateException("No connection");
            handler.postDelayed(connectionTimeout,CONNECTION_MS);
        }catch(SecurityException|IllegalStateException e){failed("Unable to open a service discovery connection.");}
    }
    private final BluetoothGattCallback gattCallback=new BluetoothGattCallback(){
        @Override public void onConnectionStateChange(final BluetoothGatt gatt,final int result,final int newState){
            handler.post(new Runnable(){@Override public void run(){
                if(!foreground||gatt!=activeGatt)return;
                if(result==BluetoothGatt.GATT_SUCCESS&&newState==BluetoothProfile.STATE_CONNECTED){
                    recordLink("connected");status.setText((batchActive?"Test "+(batch.completed()+1)+"/"+batch.total()+" · ":"")+"Connected to "+selectedName+". Discovering services…");
                    try{if(!gatt.discoverServices())failed("Could not start service discovery.");}
                    catch(SecurityException e){failed("Bluetooth permission was lost.");}
                }else if(result!=BluetoothGatt.GATT_SUCCESS||newState==BluetoothProfile.STATE_DISCONNECTED){
                    failed("Watch connection ended (code "+result+"). Existing pairing was not changed.");
                }
            }});
        }
        @Override public void onServicesDiscovered(final BluetoothGatt gatt,final int result){
            handler.post(new Runnable(){@Override public void run(){
                if(!foreground||gatt!=activeGatt)return;
                if(result!=BluetoothGatt.GATT_SUCCESS){failed("Service discovery failed ("+result+").");return;}
                try{
                    List<BluetoothGattService> services=gatt.getServices();
                    BluetoothGattService ute=gatt.getService(UTE_SERVICE);
                    BluetoothGattService bulk=gatt.getService(UTE_BULK_SERVICE);
                    BluetoothGattCharacteristic features=bulk==null?null:bulk.getCharacteristic(UTE_BULK_FEATURES);
                    boolean canRead=ute!=null&&features!=null&&(features.getProperties()&BluetoothGattCharacteristic.PROPERTY_READ)!=0;
                    if(functionMode){
                        BluetoothGattCharacteristic primary=ute==null?null:ute.getCharacteristic(UTE_WRITE);
                        if(!canRead||primary==null||(primary.getProperties()&BluetoothGattCharacteristic.PROPERTY_READ)==0){finishFunction("Required feature characteristics not readable. No query sent.");return;}
                        functionPhase=1;
                        if(!gatt.readCharacteristic(primary))finishFunction("Could not read primary feature flags.");
                        return;
                    }
                    if(capabilityMode){
                        if(!canRead){failed("The expected UTE capability characteristic is not readable. No data was changed.");return;}
                        if(!gatt.readCharacteristic(features)){failed("Capability read could not start.");}
                        return;
                    }
                    StringBuilder out=new StringBuilder("LIFE EXP wearable lab\nDevice: ").append(selectedName).append("\nServices: ").append(services.size()).append("\n");
                    for(BluetoothGattService service:services){
                        String uuid=service.getUuid().toString();
                        out.append("\nService ").append(uuid).append(standardLabel(uuid)).append("\n");
                        for(BluetoothGattCharacteristic ch:service.getCharacteristics()){
                            out.append("  ").append(ch.getUuid()).append(" [").append(capabilities(ch.getProperties())).append("]\n");
                        }
                    }
                    out.append("\nUTE service: ").append(ute==null?"not detected":"detected");
                    out.append("\nRead-capable UTE bulk feature characteristic: ").append(canRead?"yes":"no");
                    out.append("\nDiscovery only. No data values were requested, no settings changed. No device address included.");
                    discoveryReport=out.toString();reportText=discoveryReport;
                    discoveryDiagnostics="Function: Service discovery\nService count: "+services.size()+"\nUTE service detected: "+(ute!=null?"yes":"no")+"\nReadable UTE capability characteristic: "+(canRead?"yes":"no");
                    capabilityDiagnostics=discoveryDiagnostics;diagnosticText=discoveryDiagnostics;report.setText(reportText);setCopyEnabled(true);
                    recordOutcome(selectedName,canRead?"ute-ready":"inspected");closeGatt();resumePersistentLink();capabilityButton.setEnabled(canRead&&WatchAutoDetect.matches(selectedName));status.setText(WatchAutoDetect.matches(selectedName)?"Disconnected · Service discovery complete. Copy the report or read the optional UTE capability bitmap if available.":"Disconnected · Service discovery complete. No verified driver; no data query is available.");
                    scanButton.setEnabled(true);stopButton.setEnabled(false);
                }catch(SecurityException e){failed("Bluetooth permission was lost.");}
            }});
        }
        @Override public void onCharacteristicRead(final BluetoothGatt gatt,final BluetoothGattCharacteristic characteristic,final byte[] value,final int statusCode){
            final byte[] copy=value==null?null:value.clone();
            handler.post(new Runnable(){@Override public void run(){handleCapability(gatt,characteristic,copy,statusCode);}});
        }
        @Override public void onCharacteristicRead(final BluetoothGatt gatt,final BluetoothGattCharacteristic characteristic,final int statusCode){
            if(Build.VERSION.SDK_INT>=33)return;
            final byte[] value=characteristic.getValue();
            final byte[] copy=value==null?null:value.clone();
            handler.post(new Runnable(){@Override public void run(){handleCapability(gatt,characteristic,copy,statusCode);}});
        }
        @Override public void onDescriptorWrite(final BluetoothGatt gatt,final BluetoothGattDescriptor descriptor,final int result){
            handler.post(new Runnable(){@Override public void run(){
                if(functionMode&&foreground&&gatt==activeGatt&&functionPhase==3&&CCCD.equals(descriptor.getUuid())&&functionPendingNotify!=null&&functionPendingNotify.getUuid().equals(descriptor.getCharacteristic().getUuid())){
                    if(result!=BluetoothGatt.GATT_SUCCESS)finishFunction("Notification subscription failed ("+result+"). No query sent.");
                    else if(functionExtraNotify!=null&&functionPendingNotify==functionNotify)subscribeFunctionNotify(gatt,functionExtraNotify);
                    else sendFunctionRequest(gatt);
                    return;
                }
                if(!foreground||gatt!=activeGatt||!stepMode||stepPhase!=1||!CCCD.equals(descriptor.getUuid())||!UTE_NOTIFY.equals(descriptor.getCharacteristic().getUuid()))return;
                if(result!=BluetoothGatt.GATT_SUCCESS){failed("Step response subscription failed ("+result+").");return;}
                sendStepRequest(gatt);
            }});
        }
        @Override public void onCharacteristicWrite(final BluetoothGatt gatt,final BluetoothGattCharacteristic characteristic,final int result){
            handler.post(new Runnable(){@Override public void run(){
                if(functionMode&&foreground&&gatt==activeGatt&&functionPhase==4&&functionWrite!=null&&functionWrite.getUuid().equals(characteristic.getUuid())){
                    if(result!=BluetoothGatt.GATT_SUCCESS)finishFunction("Query write failed ("+result+").");return;
                }
                if(!foreground||gatt!=activeGatt||!stepMode||stepPhase!=2||!UTE_WRITE.equals(characteristic.getUuid()))return;
                if(result!=BluetoothGatt.GATT_SUCCESS)finishStepProbe("Step request write failed ("+result+").");
            }});
        }
        @Override public void onCharacteristicChanged(final BluetoothGatt gatt,final BluetoothGattCharacteristic characteristic,final byte[] value){
            final byte[] copy=value==null?null:value.clone();
            handler.post(new Runnable(){@Override public void run(){handleStepFrame(gatt,characteristic,copy);}});
        }
        @Override public void onCharacteristicChanged(final BluetoothGatt gatt,final BluetoothGattCharacteristic characteristic){
            if(Build.VERSION.SDK_INT>=33)return;
            final byte[] value=characteristic.getValue(),copy=value==null?null:value.clone();
            handler.post(new Runnable(){@Override public void run(){handleStepFrame(gatt,characteristic,copy);}});
        }
    };
    private void handleCapability(BluetoothGatt gatt,BluetoothGattCharacteristic characteristic,byte[] value,int result){
        if(functionMode&&foreground&&gatt==activeGatt){handleFunctionFeature(gatt,characteristic,value,result);return;}
        if(!foreground||gatt!=activeGatt||!capabilityMode||!UTE_BULK_FEATURES.equals(characteristic.getUuid()))return;
        if(result!=BluetoothGatt.GATT_SUCCESS||value==null||value.length!=20){
            failed("Could not verify the expected 20-byte capability block. Keep the official companion app.");return;
        }
        // Independent static inspection of Aolon 1.0.9.5 confirms the final three
        // bytes contain function list 8; bit 0x20 chooses the alternate bulk step sync.
        int list8=((value[17]&255)<<16)|((value[18]&255)<<8)|(value[19]&255);
        boolean bulkStep=(list8&0x20)!=0;
        if(stepMode){
            if(bulkStep){legacyVerified=false;failed("This watch reports a different step method. No step request sent.");return;}
            capabilityMode=false;subscribeForStepReply(gatt);return;
        }
        legacyVerified=!bulkStep;
        reportText=discoveryReport+"\n\nUTE capability read (20 bytes): verified\nFunction-list 8 flag 0x20: "+(bulkStep?"set (bulk step method)":"clear (legacy step method)")+
            "\nCapability check only: no health history requested and no write operation performed.";
        capabilityDiagnostics=discoveryDiagnostics+"\n\nFunction: UTE capability check\n20-byte capability read: verified\nLegacy step method: "+(bulkStep?"no":"yes");diagnosticText=capabilityDiagnostics;
        report.setText(reportText);setCopyEnabled(true);
        recordOutcome(selectedName,"capabilities");closeGatt();resumePersistentLink();capabilityMode=false;status.setText("Disconnected · Capability check complete. Copy this report for the next step.");
        scanButton.setEnabled(true);stopButton.setEnabled(false);capabilityButton.setEnabled(selectedCandidate!=null);stepButton.setEnabled(selectedCandidate!=null&&legacyVerified);
    }
    private void subscribeForStepReply(BluetoothGatt gatt){
        if(!stepMode||!legacyVerified||gatt!=activeGatt||stepPhase!=0)return;
        try{
            BluetoothGattService svc=gatt.getService(UTE_SERVICE);
            BluetoothGattCharacteristic write=svc==null?null:svc.getCharacteristic(UTE_WRITE),notify=svc==null?null:svc.getCharacteristic(UTE_NOTIFY);
            BluetoothGattDescriptor cccd=notify==null?null:notify.getDescriptor(CCCD);
            if(write==null||(write.getProperties()&BluetoothGattCharacteristic.PROPERTY_WRITE)==0||notify==null||(notify.getProperties()&BluetoothGattCharacteristic.PROPERTY_NOTIFY)==0||cccd==null){failed("Expected legacy response characteristics or descriptor unavailable. No step request sent.");return;}
            stepPhase=1;
            if(!gatt.setCharacteristicNotification(notify,true)){failed("Could not enable step response subscription.");return;}
            boolean started;
            if(Build.VERSION.SDK_INT>=33)started=gatt.writeDescriptor(cccd,BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)==BluetoothGatt.GATT_SUCCESS;
            else {cccd.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);started=gatt.writeDescriptor(cccd);}
            if(!started)failed("Could not start step response subscription.");
        }catch(SecurityException|IllegalStateException e){failed("Bluetooth permission or connection lost.");}
    }
    private void sendStepRequest(BluetoothGatt gatt){
        if(!stepMode||!legacyVerified||stepPhase!=1||gatt!=activeGatt)return;
        try{
            BluetoothGattService svc=gatt.getService(UTE_SERVICE);
            BluetoothGattCharacteristic write=svc==null?null:svc.getCharacteristic(UTE_WRITE);
            if(write==null){failed("Legacy step request characteristic missing.");return;}
            byte[] request=LegacyStepProbe.request();stepProbe=new LegacyStepProbe(java.time.LocalDate.now());stepPhase=2;
            boolean started;
            if(Build.VERSION.SDK_INT>=33)started=gatt.writeCharacteristic(write,request,BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)==BluetoothGatt.GATT_SUCCESS;
            else{write.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);write.setValue(request);started=gatt.writeCharacteristic(write);}
            if(!started){finishStepProbe("Step request could not start.");return;}
            status.setText("Waiting for hourly step records…");
            handler.removeCallbacks(connectionTimeout);handler.postDelayed(connectionTimeout,25000L);
        }catch(SecurityException|IllegalStateException e){failed("Bluetooth permission or connection lost.");}
    }
    private final Runnable stepQuietTimeout=new Runnable(){@Override public void run(){if(stepMode&&stepProbe!=null)finishStepProbe("Received short B2 response; completeness not verified.");}};
    private long lastLiveUiUpdate;
    private void handleStepFrame(BluetoothGatt gatt,BluetoothGattCharacteristic characteristic,byte[] value){
        if(functionMode&&foreground&&gatt==activeGatt&&functionPhase==4&&functionProbe!=null&&functionNotify!=null&&
           (functionNotify.getUuid().equals(characteristic.getUuid())||(functionExtraNotify!=null&&functionExtraNotify.getUuid().equals(characteristic.getUuid())))){
            boolean done=functionProbe.accept(value,UTE_BULK_NOTIFY.equals(characteristic.getUuid()));
            if(functionProbe.plan.passive()){
                long now=android.os.SystemClock.elapsedRealtime();
                if(now-lastLiveUiUpdate>=700L){
                    lastLiveUiUpdate=now;
                    status.setText("Listening · "+manualAction+" · "+functionProbe.matches+" notifications. Stop when finished.\n"+functionProbe.livePreview());
                }
            }else status.setText((batchActive?"Test "+(batch.completed()+1)+"/"+batch.total()+" · "+UteReadProbe.label(requestedFunction)+" · ":"")+"Received "+functionProbe.matches+" matching packets. Waiting…");
            if(done)finishFunction(functionProbe.completionReason());return;
        }
        if(!foreground||gatt!=activeGatt||!stepMode||stepPhase!=2||stepProbe==null||!UTE_NOTIFY.equals(characteristic.getUuid()))return;
        boolean shortReply=stepProbe.accept(value);
        if(shortReply){handler.removeCallbacks(stepQuietTimeout);handler.postDelayed(stepQuietTimeout,2000L);return;}
        if(value!=null&&value.length>=8&&(value[0]&255)==0xB2)handler.removeCallbacks(stepQuietTimeout);
        status.setText("Received "+stepProbe.count()+" unique hourly step records. Waiting for more…");
    }
    private void finishStepProbe(String reason){
        LegacyStepProbe result=stepProbe;
        boolean reviewReady=reason.startsWith("Received short B2 response")&&publishStepPreview(result);
        reviewButton.setEnabled(reviewReady);
        reportText=reportText.split("\\n\\nLegacy step query",2)[0]+"\n\n"+(result==null?"Legacy step query · no results":result.summary())+"\nResult: "+reason;
        diagnosticText=capabilityDiagnostics+"\n\nFunction: Legacy steps\n"+(result==null?"No results":result.diagnostics())+"\nPreview available: "+(reviewReady?"yes":"no");
        report.setText(reportText);setCopyEnabled(true);
        recordOutcome(selectedName,result!=null&&result.count()>0?"steps-preview":"steps-empty");
        closeGatt();resumePersistentLink();capabilityMode=false;status.setText(reviewReady?"Disconnected · Steps ready to review and save in Health.":"Disconnected · "+reason);scanButton.setEnabled(true);stopButton.setEnabled(false);
        capabilityButton.setEnabled(selectedCandidate!=null);stepButton.setEnabled(selectedCandidate!=null&&legacyVerified);
    }
    private void handleFunctionFeature(BluetoothGatt gatt,BluetoothGattCharacteristic ch,byte[] value,int result){
        if(!functionMode||gatt!=activeGatt||(functionPhase!=1&&functionPhase!=2))return;
        if(result!=BluetoothGatt.GATT_SUCCESS||value==null||value.length!=20){finishFunction("Feature bitmap could not be verified. No query sent.");return;}
        try{
            if(functionPhase==1&&UTE_WRITE.equals(ch.getUuid())){
                firstFeatures=value.clone();BluetoothGattService bulk=gatt.getService(UTE_BULK_SERVICE);
                BluetoothGattCharacteristic features=bulk==null?null:bulk.getCharacteristic(UTE_BULK_FEATURES);
                if(features==null){finishFunction("Bulk feature bitmap unavailable.");return;}
                functionPhase=2;if(!gatt.readCharacteristic(features))finishFunction("Could not read bulk feature flags.");return;
            }
            if(functionPhase!=2||!UTE_BULK_FEATURES.equals(ch.getUuid()))return;
            UteReadProbe.Plan plan=UteReadProbe.plan(requestedFunction,firstFeatures,value);
            if(plan==null){finishFunction("This firmware needs a different unimplemented query route. No query sent.");return;}
            functionProbe=new UteReadProbe(plan,manualAction);
            functionProbe.setFeatureSummary(WatchFeatureSummary.read(firstFeatures,value));lastLiveUiUpdate=0;
            BluetoothGattService svc=gatt.getService(plan.bulk?UTE_BULK_SERVICE:UTE_SERVICE);
            functionWrite=svc==null?null:svc.getCharacteristic(plan.bulk?UTE_BULK_FEATURES:UTE_WRITE);
            functionNotify=svc==null?null:svc.getCharacteristic(plan.bulk?UTE_BULK_NOTIFY:UTE_NOTIFY);
            // Legacy 31 sleep headers arrive on control; the SDK dispatches 32 sections
            // on the bulk notification characteristic. Subscribe to both before requesting.
            if(plan.dualNotify()){
                BluetoothGattService bulk=gatt.getService(UTE_BULK_SERVICE);
                functionExtraNotify=bulk==null?null:bulk.getCharacteristic(UTE_BULK_NOTIFY);
                if(!canSubscribeFunction(functionExtraNotify)){finishFunction("Required bulk notification route unavailable. No query sent.");return;}
            }
            int required=plan.bulk?BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE:BluetoothGattCharacteristic.PROPERTY_WRITE;
            if((!plan.passive()&&(functionWrite==null||(functionWrite.getProperties()&required)==0))||!canSubscribeFunction(functionNotify)){finishFunction("Required notification route unavailable. No query sent.");return;}
            functionPhase=3;subscribeFunctionNotify(gatt,functionNotify);
        }catch(SecurityException|IllegalStateException e){finishFunction("Bluetooth permission or connection lost.");}
    }
    private boolean canSubscribeFunction(BluetoothGattCharacteristic ch){
        return ch!=null&&ch.getDescriptor(CCCD)!=null&&(ch.getProperties()&BluetoothGattCharacteristic.PROPERTY_NOTIFY)!=0;
    }
    private void subscribeFunctionNotify(BluetoothGatt gatt,BluetoothGattCharacteristic ch){
        if(!functionMode||gatt!=activeGatt||functionPhase!=3||!canSubscribeFunction(ch)){finishFunction("Notification route lost. No query sent.");return;}
        try{
            functionPendingNotify=ch;BluetoothGattDescriptor cccd=ch.getDescriptor(CCCD);
            if(!gatt.setCharacteristicNotification(ch,true)){finishFunction("Notification subscription unavailable. No query sent.");return;}
            boolean started;
            if(Build.VERSION.SDK_INT>=33)started=gatt.writeDescriptor(cccd,BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)==BluetoothGatt.GATT_SUCCESS;
            else{cccd.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);started=gatt.writeDescriptor(cccd);}
            if(!started)finishFunction("Could not start notification subscription. No query sent.");
        }catch(SecurityException|IllegalStateException e){finishFunction("Bluetooth permission or connection lost. No query sent.");}
    }
    private void sendFunctionRequest(BluetoothGatt gatt){
        if(!functionMode||gatt!=activeGatt||functionPhase!=3||functionProbe==null)return;
        try{
            UteReadProbe.Plan plan=functionProbe.plan;
            if(plan.passive()){
                functionPhase=4;getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                handler.removeCallbacks(connectionTimeout);handler.postDelayed(connectionTimeout,75000L);
                status.setText("Listening for 75 seconds · Start "+manualAction+" manually on your watch now.");return;
            }
            if(functionWrite==null){finishFunction("Query route unavailable.");return;}
            int writeType=plan.bulk?BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE:BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;
            functionPhase=4;
            boolean started;
            if(Build.VERSION.SDK_INT>=33)started=gatt.writeCharacteristic(functionWrite,plan.request,writeType)==BluetoothGatt.GATT_SUCCESS;
            else{functionWrite.setWriteType(writeType);functionWrite.setValue(plan.request);started=gatt.writeCharacteristic(functionWrite);}
            if(!started){finishFunction("Query could not be sent.");return;}
            status.setText((batchActive?"Test "+(batch.completed()+1)+"/"+batch.total()+" · ":"")+"Waiting for "+plan.label+" response…");handler.removeCallbacks(connectionTimeout);handler.postDelayed(connectionTimeout,25000L);
        }catch(SecurityException|IllegalStateException e){finishFunction("Bluetooth permission or connection lost.");}
    }
    private void finishFunction(String reason){
        UteReadProbe result=functionProbe;
        if(result!=null&&result.vital!=null)publishVitalPreview(result.vital);
        if(result!=null&&result.sleep!=null)publishSleepPreview(result.sleep);
        if(result!=null&&result.sports!=null)publishSportsPreview(result.sports);
        if(result!=null&&result.stress!=null)publishStressPreview(result.stress);
        String summary=result==null?"LIFE EXP watch function test\nFunction: "+UteReadProbe.label(requestedFunction):result.report();
        String single=summary+"\nResult: "+reason;
        String safe=result==null?"Function: "+UteReadProbe.label(requestedFunction)+"\nNo verified query response":result.diagnostics();
        if("live".equals(requestedFunction)){single+="\nManual action: "+manualAction;safe+="\nManual action: "+manualAction;}
        if(!batchActive){reportText=single;diagnosticText=safe;report.setText(reportText);setCopyEnabled(true);}
        recordFunction(requestedFunction,result==null?"No verified response":result.summaryReading());
        recordOutcome(selectedName,result!=null&&result.matches>0?"function-preview":"failed");
        closeGatt();
        if(batchActive){
            if(!batch.finishCurrent(requestedFunction,single,safe)){stopBatch("Batch state mismatch; stopped safely.");return;}
            reportText=batch.report();diagnosticText=batch.diagnostics();report.setText(reportText);setCopyEnabled(true);
            if(batch.current()==null){completeBatch();return;}
            status.setText("Finished "+batch.completed()+"/"+batch.total()+" tests. Preparing next connection…");
            scanButton.setEnabled(false);stopButton.setEnabled(true);handler.postDelayed(nextBatchTest,700L);return;
        }
        resumePersistentLink();status.setText("Disconnected · "+reason);scanButton.setEnabled(true);stopButton.setEnabled(false);
    }
    private void startBatch(Candidate c){
        if(batchActive||!foreground||!hasNearby())return;
        discardVitalPreviews();batch=new WatchBatch();batchCandidate=c;batchActive=true;
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        reportText=batch.report();diagnosticText=batch.diagnostics();report.setText(reportText);setCopyEnabled(false);
        scanButton.setEnabled(false);stopButton.setEnabled(true);runNextBatchTest();
    }
    private void runNextBatchTest(){
        if(!batchActive||batch==null||batchCandidate==null)return;
        if(!foreground||!hasNearby()){stopBatch("Permission lost or screen left.");return;}
        String id=batch.current();if(id==null){completeBatch();return;}
        requestedFunction=id;connect(batchCandidate,false,false,true);
    }
    private void completeBatch(){
        handler.removeCallbacks(nextBatchTest);batchActive=false;batchCandidate=null;
        getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        reportText=batch.report();diagnosticText=batch.diagnostics();report.setText(reportText);setCopyEnabled(true);
        status.setText("All "+batch.total()+" tests complete. Copy diagnostics only for troubleshooting.");resumePersistentLink();
        scanButton.setEnabled(true);stopButton.setEnabled(false);
    }
    private void stopBatch(String reason){
        handler.removeCallbacks(nextBatchTest);batchActive=false;batchCandidate=null;
        if(batch!=null){batch.stop();reportText=batch.report()+"\n\nStopped: "+reason;diagnosticText=batch.diagnostics();report.setText(reportText);setCopyEnabled(true);}
        getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        closeGatt();resumePersistentLink();status.setText(reason+" Copy partial report if needed.");scanButton.setEnabled(true);stopButton.setEnabled(false);
    }
    private static String standardLabel(String uuid){
        if(uuid.startsWith("0000180f-"))return " (Battery)";
        if(uuid.startsWith("0000180d-"))return " (Heart Rate)";
        if(uuid.startsWith("0000180a-"))return " (Device Information)";
        if(uuid.startsWith("00001816-"))return " (Cycling Speed/Cadence)";
        if(uuid.startsWith("00001814-"))return " (Running Speed/Cadence)";
        if(uuid.startsWith("00001826-"))return " (Fitness Machine)";
        return "";
    }
    private static String capabilities(int flags){
        List<String> names=new ArrayList<>();
        if((flags&BluetoothGattCharacteristic.PROPERTY_READ)!=0)names.add("read");
        if((flags&BluetoothGattCharacteristic.PROPERTY_NOTIFY)!=0)names.add("notify");
        if((flags&BluetoothGattCharacteristic.PROPERTY_INDICATE)!=0)names.add("indicate");
        if((flags&BluetoothGattCharacteristic.PROPERTY_WRITE)!=0)names.add("write-capable");
        if((flags&BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)!=0)names.add("write-no-response-capable");
        return android.text.TextUtils.join(", ",names);
    }
    private void failed(String text){if(functionMode){finishFunction(text);return;}if(stepMode&&stepProbe!=null){finishStepProbe(text);return;}recordOutcome(selectedName,"failed");closeGatt();resumePersistentLink();capabilityMode=false;status.setText(text);scanButton.setEnabled(true);stopButton.setEnabled(false);if(capabilityButton!=null)capabilityButton.setEnabled(selectedCandidate!=null&&legacyVerified);if(stepButton!=null)stepButton.setEnabled(selectedCandidate!=null&&legacyVerified);}
    private void resumePersistentLink(){
        if(pausedPersistentLink){pausedPersistentLink=false;WatchLinkService.resumeAfterDiagnostics();}
    }
    private void closeGatt(){
        handler.removeCallbacks(connectionTimeout);handler.removeCallbacks(stepQuietTimeout);
        if(functionProbe!=null&&functionProbe.plan.passive())getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        BluetoothGatt old=activeGatt;activeGatt=null;recordLink("disconnected");stepMode=false;stepPhase=0;stepProbe=null;functionMode=false;functionPhase=0;functionProbe=null;firstFeatures=null;functionWrite=null;functionNotify=null;functionExtraNotify=null;functionPendingNotify=null;
        if(old!=null){try{old.disconnect();}catch(SecurityException ignored){}try{old.close();}catch(SecurityException ignored){}}
    }
    private void cancelCheck(String text){stopScan();if(batchActive){stopBatch(text);resumePersistentLink();return;}if(functionMode&&functionProbe!=null&&functionProbe.plan.passive()){finishFunction("Passive listening stopped; partial diagnostics.");resumePersistentLink();return;}if(activeGatt!=null)recordOutcome(selectedName,"cancelled");closeGatt();if(status!=null)status.setText(text);if(scanButton!=null)scanButton.setEnabled(true);if(stopButton!=null)stopButton.setEnabled(false);if(stepButton!=null)stepButton.setEnabled(selectedCandidate!=null&&legacyVerified);resumePersistentLink();}
    private void setCopyEnabled(boolean enabled){
        copyButton.setEnabled(enabled&&!diagnosticText.isEmpty());
        fullCopyButton.setEnabled(enabled&&!reportText.isEmpty());
    }
    private void confirmFullCopy(){
        if(reportText.isEmpty())return;
        new AlertDialog.Builder(this).setTitle("Copy personal watch preview?")
            .setMessage("This includes dated health or workout readings and may include your watch name. Anything you paste into another app will be shared with that app. For troubleshooting, use Copy diagnostics only instead.")
            .setNegativeButton("Cancel",null).setPositiveButton("Copy full preview",new DialogInterface.OnClickListener(){@Override public void onClick(DialogInterface dialog,int which){copyReport(true);}}).show();
    }
    private int buildCode(){
        try{return getPackageManager().getPackageInfo(getPackageName(),0).versionCode;}catch(PackageManager.NameNotFoundException ignored){return 0;}
    }
    private void copyReport(boolean full){
        String content=full?reportText:diagnosticText;if(content.isEmpty())return;
        ClipboardManager clipboard=(ClipboardManager)getSystemService(Context.CLIPBOARD_SERVICE);
        if(clipboard!=null){
            String title=full?"Personal watch preview":"Watch diagnostics only";
            if(!full)content="LIFE EXP watch diagnostics only\nBuild: "+buildCode()+"\nNo personal readings or device identifiers included.\n\n"+content;
            ClipData clip=ClipData.newPlainText(title,content);
            if(full){
                android.os.PersistableBundle extras=new android.os.PersistableBundle();
                extras.putBoolean("android.content.extra.IS_SENSITIVE",true);clip.getDescription().setExtras(extras);
            }
            clipboard.setPrimaryClip(clip);
            Toast.makeText(this,full?"Personal preview copied. Share carefully.":"Diagnostics copied. No personal readings included.",Toast.LENGTH_SHORT).show();
        }
    }
}
