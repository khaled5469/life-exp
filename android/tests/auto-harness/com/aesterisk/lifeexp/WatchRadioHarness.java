package com.aesterisk.lifeexp;
import android.bluetooth.*;import android.content.*;import android.os.Handler;import org.json.JSONObject;
public final class WatchRadioHarness{
 static void check(boolean ok,String label){if(!ok)throw new AssertionError(label);}
 static String state()throws Exception{return new JSONObject(WatchLinkService.statusJson()).getString("state");}
 public static void main(String[] args)throws Exception{
  Context c=new Context();BluetoothDevice d=new BluetoothDevice("Aolon Watch GT6 Pro","AA:BB:CC:DD:EE:FF");
  Context.manager.adapter.devices.put(d.getAddress(),d);Context.manager.connected.add(d);
  check(new JSONObject(WatchLinkService.refreshDetection(c)).getString("state").equals("detected"),"detect but no opt in");
  check(Context.started==null,"no automatic link before opt in");
  BluetoothDevice other=new BluetoothDevice("Aolon GT6 Pro","AA:BB:CC:DD:EE:01");Context.manager.connected.add(other);
  check(WatchLinkService.enableDetection(c),"enable");
  check(new JSONObject(WatchLinkService.refreshDetection(c)).getString("state").equals("ambiguous")&&Context.started==null,"ambiguity blocks");
  Context.manager.connected.remove(other);
  check(new JSONObject(WatchLinkService.refreshDetection(c)).getBoolean("remembered")&&Context.started!=null,"unique starts remembered link");
  Context.manager.adapter.enabled=false;
  WatchLinkService service=new WatchLinkService();service.onCreate();Handler h=Handler.lastCreated;service.onStartCommand(Context.started,0,1);
  check(state().equals("bluetooth-off")&&d.attempts==0,"start radio off");
  java.util.Map<String,JSONObject> pending=new java.util.LinkedHashMap<>();
  pending.put("2027-01-01T07",new JSONObject().put("source","ute-watch").put("date","2027-01-01").put("hour",7).put("steps",123).put("observedAt",1000));
  check(WatchAutoInbox.offer("steps",pending,2400),"pending persisted");
  String saved=WatchAutoInbox.get("steps");
  Intent selected=Context.started;
  BluetoothDevice unsupported=new BluetoothDevice("Other smart watch","AA:BB:CC:DD:EE:02");
  try{WatchLinkService.connect(c,unsupported,unsupported.getName());throw new AssertionError("unknown driver was accepted");}catch(IllegalArgumentException expected){}
  check(Context.started==selected&&saved.equals(WatchAutoInbox.get("steps")),"unknown selection preserves current watch and pending history");
  h.advance(180000);check(d.attempts==0&&!service.stopped,"off no retry budget");
  Context.signalRadio();Context.signalRadio();check(d.attempts==0,"repeated signals");
  Context.manager.adapter.enabled=true;Context.signalRadio();check(d.attempts==1&&state().equals("connecting"),"immediate recovery");
  BluetoothGatt old=d.last;old.callback.onConnectionStateChange(old,0,BluetoothProfile.STATE_CONNECTED);h.advance(0);check(state().equals("connected"),"connection callback");
  Context.manager.adapter.enabled=false;Context.signalRadio();check(old.closed&&state().equals("bluetooth-off"),"close stale GATT");check(saved.equals(WatchAutoInbox.get("steps")),"pending survives outage");
  old.callback.onConnectionStateChange(old,0,BluetoothProfile.STATE_CONNECTED);h.advance(0);check(state().equals("bluetooth-off"),"ignore stale callback");
  Context.manager.adapter.enabled=true;h.advance(30000);check(d.attempts==2,"missed broadcast fallback");
  check(WatchLinkService.pauseForDiagnostics(),"pause diagnostics");Context.manager.adapter.enabled=false;Context.signalRadio();check(state().equals("paused"),"pause respected");
  WatchLinkService.resumeAfterDiagnostics();h.advance(700);check(state().equals("bluetooth-off"),"resume off wait");
  Context.manager.adapter.enabled=true;Context.signalRadio();check(d.attempts==3,"resume radio");
  WatchLinkService.disconnect(c);check(state().equals("off")&&WatchAutoInbox.get("steps").isEmpty(),"forget");h.advance(300000);check(d.attempts==3,"no reconnect after forget");
  service.onDestroy();check(Context.receiver==null,"unregistered receiver");
  System.out.println("PASS detection and radio lifecycle: opt-in, ambiguous GATT, wait, signal, fallback, stale callback, pause, forget");
 }
}
