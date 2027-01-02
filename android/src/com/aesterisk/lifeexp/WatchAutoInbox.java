package com.aesterisk.lifeexp;

import java.io.File;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/** Private durable handoff in app-private storage: each accepted snapshot is merged by its natural key.
 * The signed-in WebView transfers it to the normal offline diary, then acknowledges
 * exactly the token it saved. No pending health values are written to preferences or backup.
 */
final class WatchAutoInbox {
    private static boolean enabled;
    private static WatchAutoSpool spool;
    private static WatchBatteryHistory battery;private static long batteryRevision;
    private static String owner="";
    private static final Map<String,Pending> batches=new LinkedHashMap<>();
    private static final Map<String,String> results=new LinkedHashMap<>(),outcomes=new LinkedHashMap<>();
    private static String state="off";
    private static long lastCompleted;
    private static final class Pending {
        String token;
        final Map<String,JSONObject> rows=new LinkedHashMap<>();
    }
    // Memory-only mode is used by the host protocol harness, not the Android service.
    static synchronized void begin(){reset();battery=new WatchBatteryHistory(null,"");enabled=true;state="waiting";}
    static synchronized void begin(File directory,String linkOwner){
        if(!WatchAutoSpool.validToken(linkOwner))return;
        if(enabled&&linkOwner.equals(owner))return;
        reset();owner=linkOwner;spool=new WatchAutoSpool(directory,linkOwner);battery=new WatchBatteryHistory(directory,linkOwner);
        for(String type:WatchAutoSpool.TYPES){
            WatchAutoSpool.Snapshot saved=spool.read(type);
            if(saved!=null){Pending p=new Pending();p.token=saved.token;p.rows.putAll(saved.rows);batches.put(type,p);}
            else if(spool.exists(type)){results.put(type,"Pending history could not be restored; next verified sync will retry");outcomes.put(type,"storage-error");}
        }
        enabled=true;state="waiting";
    }
    private static void reset(){enabled=false;state="off";batches.clear();results.clear();outcomes.clear();lastCompleted=0;spool=null;owner="";battery=null;batteryRevision++;}
    static synchronized void disable(){reset();}
    static synchronized void disable(File directory){reset();WatchAutoSpool.purge(directory);WatchBatteryHistory.purge(directory);}
    static synchronized boolean active(){return enabled;}
    static synchronized boolean waiting(){return enabled&&"waiting".equals(state);}
    static synchronized void state(String s){if(enabled)state=s;}
    static synchronized void started(){if(enabled){state="syncing";results.clear();outcomes.clear();}}
    static synchronized void result(String type,String value,String outcome){if(enabled){results.put(type,value);outcomes.put(type,outcome);}}
    static synchronized void completed(){if(enabled){state="waiting";lastCompleted=System.currentTimeMillis();}}
    static synchronized boolean offer(String type,Map<String,JSONObject> rows,int max){
        if(!enabled||rows.isEmpty())return false;
        Pending old=batches.get(type),p=new Pending();
        if(old!=null)p.rows.putAll(old.rows);
        int size=p.rows.size();for(String key:rows.keySet())if(!p.rows.containsKey(key))size++;
        if(size>max){result(type,"Pending storage limit; open LIFE EXP to save","storage-limit");return false;}
        p.rows.putAll(rows);p.token=UUID.randomUUID().toString();
        if(spool!=null&&!spool.write(type,p.token,p.rows)){result(type,"Private pending storage failed; prior readings retained","storage-error");return false;}
        batches.put(type,p);return true;
    }
    static synchronized String get(String type){
        Pending p=enabled?batches.get(type):null;if(p==null)return "";
        try{return new JSONObject().put("token",p.token).put("records",new JSONArray(p.rows.values())).toString();}
        catch(org.json.JSONException e){return "";}
    }
    static synchronized boolean ack(String type,String token){
        Pending p=enabled?batches.get(type):null;
        if(p==null||token==null||!token.equals(p.token))return false;
        if(spool!=null&&!spool.delete(type))return false;
        batches.remove(type);return true;
    }
    // Actual success from the existing serialized A2 query only.
    static synchronized void recordBattery(int percent,long at,long elapsed){
        if(!enabled||battery==null||percent<0||percent>100)return;
        battery.record(percent,at,elapsed);batteryRevision++;
    }
    static synchronized long batteryHistoryRevision(){return batteryRevision;}
    static synchronized String batteryHistoryJson(){return battery==null?"{\"status\":\"unavailable\",\"samples\":[]}":battery.statusJson();}
    static synchronized String status(){
        JSONObject j=new JSONObject();
        try{
            j.put("enabled",enabled).put("state",state).put("lastCompleted",lastCompleted).put("results",new JSONObject(results)).put("outcomes",new JSONObject(outcomes));
            JSONObject pending=new JSONObject();for(Map.Entry<String,Pending> e:batches.entrySet())pending.put(e.getKey(),e.getValue().rows.size());
            j.put("pending",pending);
        }catch(org.json.JSONException ignored){}
        return j.toString();
    }
}
