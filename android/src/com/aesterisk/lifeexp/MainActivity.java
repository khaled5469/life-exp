package com.aesterisk.lifeexp;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Offline Android shell. Only the bundled web app can run JavaScript in this WebView. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/assets/index.html";
    private static final int PICK_FILE = 1001, CREATE_FILE = 1002, WATCH_CONNECT_PERMISSION = 1003, LOCATION_CAPTURE_PERMISSION = 1004;
    private static final long MAX_EXPORT = 128L * 1024L * 1024L;
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private boolean usingCamera;
    private ExportBridge bridge;
    private ForegroundLocationCapture locationCapture;
    private volatile boolean foreground;
    private final Object watchDetectionLock=new Object();
    private final java.util.concurrent.atomic.AtomicInteger watchDetectionEpoch=new java.util.concurrent.atomic.AtomicInteger();
    private int watchPermissionEpoch=-1;
    private volatile String watchDetectionStatus="{\"state\":\"unknown\"}";
    private boolean watchConnectAllowed(){
        return android.os.Build.VERSION.SDK_INT<31||checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT)==android.content.pm.PackageManager.PERMISSION_GRANTED;
    }
    private void refreshConnectedDetection(int epoch){
        synchronized(watchDetectionLock){
            if(!foreground||epoch!=watchDetectionEpoch.get())return;
            watchDetectionStatus=WatchLinkService.refreshDetection(this);
        }
    }
    private void enableConnectedDetection(int epoch){
        if(!foreground||epoch!=watchDetectionEpoch.get()||watchPermissionEpoch!=-1)return;
        if(!watchConnectAllowed()){
            watchPermissionEpoch=epoch;
            try{requestPermissions(new String[]{android.Manifest.permission.BLUETOOTH_CONNECT},WATCH_CONNECT_PERMISSION);}
            catch(RuntimeException e){watchPermissionEpoch=-1;}
            return;
        }
        synchronized(watchDetectionLock){
            if(epoch==watchDetectionEpoch.get()&&WatchLinkService.enableDetection(this))refreshConnectedDetection(epoch);
        }
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
        super.onRequestPermissionsResult(request,permissions,results);
        if(request==LOCATION_CAPTURE_PERMISSION){if(locationCapture!=null)locationCapture.permissionResult();return;}
        if(request!=WATCH_CONNECT_PERMISSION)return;
        int epoch=watchPermissionEpoch;watchPermissionEpoch=-1;
        synchronized(watchDetectionLock){
            if(epoch<0||epoch!=watchDetectionEpoch.get())return;
            if(watchConnectAllowed()&&WatchLinkService.enableDetection(this))refreshConnectedDetection(epoch);
            else watchDetectionStatus="{\"state\":\"permission\"}";
        }
    }
    @Override protected void onPause(){foreground=false;if(web!=null&&START_URL.equals(web.getUrl()))web.evaluateJavascript("if(typeof lifeRouteNativePaused==='function')lifeRouteNativePaused()",null);if(locationCapture!=null)locationCapture.pause();super.onPause();}


    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        File[] staleExports=getCacheDir().listFiles();
        if(staleExports!=null)for(File f:staleExports)if(f.isFile()&&f.getName().startsWith("life-exp-export-")&&f.getName().endsWith(".tmp"))f.delete();
        getWindow().setStatusBarColor(Color.rgb(11,18,32));
        getWindow().setNavigationBarColor(Color.rgb(11,18,32));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(11,18,32));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // Local HTTPS-style origin avoids file:// privileges and provides a stable storage origin.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setGeolocationEnabled(false);
        settings.setDefaultTextEncodingName("UTF-8");
        WebView.setWebContentsDebuggingEnabled(false);
        locationCapture=new ForegroundLocationCapture(this,LOCATION_CAPTURE_PERMISSION,(id,result)->{
            if(web!=null&&START_URL.equals(web.getUrl()))web.evaluateJavascript("if(typeof lifeLocationNativeResult==='function')lifeLocationNativeResult("+org.json.JSONObject.quote(id)+","+result.toString()+")",null);
        });
        bridge = new ExportBridge();
        web.addJavascriptInterface(bridge, "LifeExpAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return serveAsset(Uri.parse(url));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocalAppPage(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !isLocalAppPage(Uri.parse(url));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                return chooseFile(callback, params);
            }
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
        });
        setContentView(web);
        web.loadUrl(START_URL);
    }
    @Override protected void onResume(){
        super.onResume();foreground=true;if(locationCapture!=null)locationCapture.resume();
        if(web!=null)web.evaluateJavascript("if(typeof refreshWearableReturn==='function')refreshWearableReturn();else if(typeof renderWatchCard==='function')renderWatchCard()",null);
    }
    private boolean isLocalAppPage(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) &&
            ("/assets/index.html".equals(uri.getPath()) || "/assets/".equals(uri.getPath()));
    }
    private WebResourceResponse serveAsset(Uri uri) {
        if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) return null;
        String path = uri.getPath();
        if (path == null || !path.startsWith("/assets/")) return notFound();
        String name = path.substring("/assets/".length());
        if (name.isEmpty()) name = "index.html";
        // Sync build assets, not any arbitrary requested path.
        if (!name.equals("index.html") && !name.equals("manifest.json") && !name.equals("service-worker.js") &&
            !name.matches("assets/icons/[a-zA-Z0-9_.-]+\\.(png|svg)") && !name.matches("assets/(receipt|exercises|core|health|wearable|watch-transfer|finance-state|calendar-eva|finance|data|profile|eva-learning|eva-development|location-core|location-capture|location-diary|location-route|ui)\\.js") && !name.equals("assets/app.css") &&
            !name.equals("assets/statement-pdf.mjs") && !name.matches("assets/pdf/(pdf\\.min\\.mjs|pdf\\.worker\\.min\\.mjs|LICENSE\\.txt)") &&
            !name.matches("assets/ocr/(tesseract\\.min\\.js|worker\\.min\\.js|tesseract-core-lstm\\.(js|wasm)|eng\\.traineddata\\.gz)")) return notFound();
        String mime = name.endsWith(".html") ? "text/html" : name.endsWith(".json") ? "application/json" :
            (name.endsWith(".js") || name.endsWith(".mjs")) ? "application/javascript" : name.endsWith(".txt") ? "text/plain" : name.endsWith(".css") ? "text/css" : name.endsWith(".wasm") ? "application/wasm" :
            name.endsWith(".gz") ? "application/octet-stream" : name.endsWith(".svg") ? "image/svg+xml" : "image/png";
        try {
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            if (name.endsWith(".mjs")) headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'none'; worker-src 'none'; object-src 'none'");
            if (name.equals("index.html")) headers.put("Content-Security-Policy",
                "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'");
            return new WebResourceResponse(mime, (mime.startsWith("image/") || name.endsWith(".wasm") || name.endsWith(".gz"))?null: "UTF-8", 200, "OK", headers, getAssets().open(name));
        } catch (IOException e) { return notFound(); }
    }
    private WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",new HashMap<>(),
            new ByteArrayInputStream("Not found".getBytes(StandardCharsets.UTF_8)));
    }
    private boolean chooseFile(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (chooser != null) chooser.onReceiveValue(null);
        chooser = callback;
        usingCamera = false;
        String[] types = params.getAcceptTypes();
        boolean image = false;
        for (String type : types) if (type != null && type.startsWith("image/")) image = true;
        if (image && params.isCaptureEnabled()) {
            try {
                File f = CaptureProvider.captureFile(this);
                if (f.exists()) f.delete();
                Intent capture = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                capture.putExtra(MediaStore.EXTRA_OUTPUT, CaptureProvider.URI);
                capture.setClipData(ClipData.newRawUri("profile photo", CaptureProvider.URI));
                capture.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                usingCamera = true;
                startActivityForResult(capture, PICK_FILE);
                return true;
            } catch (ActivityNotFoundException | SecurityException e) { usingCamera = false; }
        }
        try {
            Intent intent = params.createIntent();
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent, PICK_FILE);
        } catch (ActivityNotFoundException e) {
            chooser.onReceiveValue(null);chooser = null;
            Toast.makeText(this, "No file picker available", Toast.LENGTH_SHORT).show();
        }
        return true;
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_FILE && chooser != null) {
            Uri[] selected = null;
            if (result == RESULT_OK) {
                if (usingCamera && CaptureProvider.captureFile(this).length() > 0) selected = new Uri[]{CaptureProvider.URI};
                else {
                    selected = WebChromeClient.FileChooserParams.parseResult(result, data);
                    if(selected != null)for(Uri uri : selected)if(uri == null || !"content".equals(uri.getScheme())){selected=null;break;}
                }
            }
            chooser.onReceiveValue(selected);chooser = null;usingCamera = false;
        } else if (request == CREATE_FILE) {
            final Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            bridge.finishPicker(uri);
        }
    }
    /** The web app can offer only JSON/CSV exports through Android's system document picker. */
    private final class ExportBridge {
        @JavascriptInterface public void requestLocationFix(final String id){
            if(!LocationCaptureGate.validToken(id))return;
            runOnUiThread(()->{if(foreground&&web!=null&&START_URL.equals(web.getUrl())&&locationCapture!=null)locationCapture.begin(id);});
        }
        @JavascriptInterface public void requestRouteLocationFix(final String id){
            if(!LocationCaptureGate.validToken(id))return;
            runOnUiThread(()->{if(foreground&&web!=null&&START_URL.equals(web.getUrl())&&locationCapture!=null)locationCapture.begin(id,true);});
        }
        @JavascriptInterface public void cancelLocationFix(final String id){
            if(!LocationCaptureGate.validToken(id))return;
            runOnUiThread(()->{if(locationCapture!=null)locationCapture.cancel(id);});
        }
        private File file;
        private BufferedWriter writer;
        private String name, mime;
        private long bytes;
        private boolean picking;
        @JavascriptInterface public String getConnectedWatchDetection(){return watchDetectionStatus;}
        @JavascriptInterface public void refreshConnectedWatchDetection(){
            final int epoch=watchDetectionEpoch.get();
            runOnUiThread(new Runnable(){@Override public void run(){refreshConnectedDetection(epoch);}});
        }
        @JavascriptInterface public void enableConnectedWatchDetection(){
            final int epoch=watchDetectionEpoch.get();
            runOnUiThread(new Runnable(){@Override public void run(){enableConnectedDetection(epoch);}});
        }
        @JavascriptInterface public String getPersistentWatchStatus(){return WatchLinkService.statusJson();}
        @JavascriptInterface public String getAutoWatchStatus(){return WatchAutoInbox.status();}
        @JavascriptInterface public long getWatchBatteryHistoryRevision(){return WatchAutoInbox.batteryHistoryRevision();}
        @JavascriptInterface public String getWatchBatteryHistory(){return WatchAutoInbox.batteryHistoryJson();}
        @JavascriptInterface public String getAutoWatchRecords(String type){return WatchAutoInbox.get(type);}
        @JavascriptInterface public boolean acknowledgeAutoWatchRecords(String type,String token){return WatchAutoInbox.ack(type,token);}
        @JavascriptInterface public void requestAutoWatchSync(){runOnUiThread(new Runnable(){@Override public void run(){WatchLinkService.syncNow();}});}
        @JavascriptInterface public void restoreWatchConnection(){runOnUiThread(new Runnable(){@Override public void run(){WatchLinkService.restoreRemembered(MainActivity.this);}});}
        @JavascriptInterface public void openWatchDeviceDiscovery(){
            runOnUiThread(new Runnable(){@Override public void run(){
                if(foreground)startActivity(new Intent(MainActivity.this,WatchDiscoveryActivity.class));
            }});
        }
        @JavascriptInterface public void openWatchLinkPicker(){
            runOnUiThread(new Runnable(){@Override public void run(){Intent intent=new Intent(MainActivity.this,WearableDiagnosticsActivity.class);intent.putExtra("watchLink",true);startActivity(intent);}});
        }
        @JavascriptInterface public void disconnectWatch(){
            // Invalidate the remembered generation before returning to WebView
            // logout/import; stopping the Bluetooth service follows on the UI thread.
            synchronized(watchDetectionLock){
                watchDetectionEpoch.incrementAndGet();watchDetectionStatus="{\"state\":\"unknown\"}";
                WatchLinkService.forgetSelection(MainActivity.this);
            }
            runOnUiThread(new Runnable(){@Override public void run(){WatchLinkService.disconnect(MainActivity.this);}});
        }
        @JavascriptInterface public String getWatchFunctionResults(){return WearableDiagnosticsActivity.functionResultsJson();}
        @JavascriptInterface public String getStressHistoryPreview(){return WearableDiagnosticsActivity.stressPreviewJson();}
        @JavascriptInterface public void openWatchFunction(final String id){
            if(id==null||(!"all".equals(id)&&!UteReadProbe.known(id)))return;
            runOnUiThread(new Runnable(){@Override public void run(){Intent intent=new Intent(MainActivity.this,WearableDiagnosticsActivity.class);intent.putExtra("watchFunction",id);startActivity(intent);}});
        }
        @JavascriptInterface public String getVitalPreview(String metric){return WearableDiagnosticsActivity.vitalPreviewJson(metric);}
        @JavascriptInterface public boolean clearVitalPreview(String metric,String token){return WearableDiagnosticsActivity.clearVitalPreview(metric,token);}
        @JavascriptInterface public String getSleepPreview(){return WearableDiagnosticsActivity.sleepPreviewJson();}
        @JavascriptInterface public boolean clearSleepDay(String token,String date){return WearableDiagnosticsActivity.clearSleepDay(token,date);}
        @JavascriptInterface public String getSportsPreview(){return WearableDiagnosticsActivity.sportsPreviewJson();}
        @JavascriptInterface public boolean clearSportsSession(String token,String key){return WearableDiagnosticsActivity.clearSportsSession(token,key);}
        @JavascriptInterface public String getStepPreview(){return WearableDiagnosticsActivity.stepPreviewJson();}
        @JavascriptInterface public boolean clearStepPreview(String token){return WearableDiagnosticsActivity.clearStepPreview(token);}
        @JavascriptInterface public void discardStepPreview(){WearableDiagnosticsActivity.discardStepPreview();WearableDiagnosticsActivity.discardFunctionResults();WearableDiagnosticsActivity.discardVitalPreviews();disconnectWatch();}
        @JavascriptInterface public String getWearableStatus(){
            return WearableDiagnosticsActivity.statusJson();
        }
        @JavascriptInterface public void openWearableDiagnostics() {
            runOnUiThread(new Runnable(){@Override public void run(){startActivity(new Intent(MainActivity.this,WearableDiagnosticsActivity.class));}});
        }
        @JavascriptInterface public void setSystemBars(final boolean light) {
            runOnUiThread(new Runnable(){@Override public void run(){
                int color=light?Color.rgb(238,243,248):Color.rgb(11,18,32);
                getWindow().setStatusBarColor(color);getWindow().setNavigationBarColor(color);
                View decor=getWindow().getDecorView();
                int flags=decor.getSystemUiVisibility();
                int mask=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                decor.setSystemUiVisibility(light?(flags|mask):(flags&~mask));
            }});
        }
        @JavascriptInterface public synchronized boolean beginExport(String requestedName, String requestedMime) {
            if (file != null || picking || requestedName == null || !requestedName.matches("life-exp-[a-zA-Z0-9_-]{1,100}\\.(json|csv)")) return false;
            if (!(requestedName.endsWith(".json") && "application/json".equals(requestedMime)) &&
                !(requestedName.endsWith(".csv") && "text/csv".equals(requestedMime))) return false;
            try {
                name = requestedName;mime = requestedMime;bytes = 0;
                file = File.createTempFile("life-exp-export-", ".tmp", getCacheDir());
                writer = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(file), StandardCharsets.UTF_8));
                return true;
            } catch (IOException error) { cleanup();return false; }
        }
        @JavascriptInterface public synchronized boolean writeExportChunk(String text) {
            if (writer == null || picking || text == null || text.length() > 65536) return false;
            try {
                bytes += text.getBytes(StandardCharsets.UTF_8).length;
                if (bytes > MAX_EXPORT) { cleanup();return false; }
                writer.write(text);return true;
            } catch (IOException error) { cleanup();return false; }
        }
        @JavascriptInterface public synchronized boolean finishExport() {
            if (writer == null || file == null || picking) return false;
            try { writer.close();writer = null; } catch (IOException error) { cleanup();return false; }
            picking = true;
            final String filename=name,type=mime;
            runOnUiThread(new Runnable(){@Override public void run(){
                try {
                    Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    create.addCategory(Intent.CATEGORY_OPENABLE);create.setType(type);
                    create.putExtra(Intent.EXTRA_TITLE, filename);
                    startActivityForResult(create, CREATE_FILE);
                } catch (ActivityNotFoundException | SecurityException error) {
                    synchronized (ExportBridge.this) { cleanup(); }
                    Toast.makeText(MainActivity.this, "Could not open the save picker", Toast.LENGTH_LONG).show();
                }
            }});
            return true;
        }
        @JavascriptInterface public synchronized void abortExport() { if (!picking) cleanup(); }
        void finishPicker(Uri uri) {
            final File pending;
            synchronized (this) {
                if (!picking || file == null) return;
                if (uri == null) { cleanup();return; }
                pending=file;
            }
            new Thread(new Runnable(){@Override public void run(){
                boolean saved=false;
                try (InputStream in=new FileInputStream(pending); OutputStream out=getContentResolver().openOutputStream(uri,"w")) {
                    if(out==null)throw new IOException("No output stream");
                    byte[] buffer=new byte[65536];int n;
                    while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                    out.flush();
                    saved=true;
                } catch(IOException | SecurityException ignored) { saved=false; }
                final boolean success=saved;
                synchronized (ExportBridge.this) { cleanup(); }
                runOnUiThread(new Runnable(){@Override public void run(){Toast.makeText(MainActivity.this,success?"File saved. Keep it private.":"Could not save the file.",Toast.LENGTH_LONG).show();}});
            }},"life-exp-export").start();
        }
        private synchronized void cleanup() {
            if(writer!=null)try{writer.close();}catch(IOException ignored){}
            writer=null;
            if(file!=null)file.delete();
            file=null;name=null;mime=null;picking=false;bytes=0;
        }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("document.querySelector('.screen.active')?.id || ''", new ValueCallback<String>(){@Override public void onReceiveValue(String screen){
            if("\"dashboardScreen\"".equals(screen)||"\"loginScreen\"".equals(screen)||!web.canGoBack())finish();
            else web.goBack();
        }});
    }
    @Override protected void onDestroy() {
        if(locationCapture!=null){locationCapture.destroy();locationCapture=null;}
        if (chooser != null) chooser.onReceiveValue(null);
        if (bridge != null) bridge.abortExport();
        web.removeJavascriptInterface("LifeExpAndroid");web.destroy();
        super.onDestroy();
    }
}
