package com.aesterisk.lifeexp;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/** Private process-only handoff: each accepted snapshot is merged by its natural key.
 * The signed-in WebView transfers it to the normal offline diary, then acknowledges
 * exactly the token it saved. No pending health values are written to preferences.
 */
final class WatchAutoInbox {
    private static boolean enabled;
    private static final Map<String,Pending> batches=new LinkedHashMap<>();
    private static final Map<String,String> results=new LinkedHashMap<>();
    private static String state="off";
    private static long lastCompleted;
    private static final class Pending {
        String token;
        final Map<String,JSONObject> rows=new LinkedHashMap<>();
    }
    static synchronized void begin(){enabled=true;state="waiting";batches.clear();results.clear();lastCompleted=0;}
    static synchronized void disable(){enabled=false;state="off";batches.clear();results.clear();lastCompleted=0;}
    static synchronized boolean active(){return enabled;}
    static synchronized void state(String s){if(enabled)state=s;}
    static synchronized void result(String type,String value){if(enabled)results.put(type,value);}
    static synchronized void completed(){if(enabled){state="waiting";lastCompleted=System.currentTimeMillis();}}
    static synchronized boolean offer(String type,Map<String,JSONObject> rows,int max){
        if(!enabled||rows.isEmpty())return false;
        Pending p=batches.get(type);
        if(p==null)p=new Pending();
        int size=p.rows.size();for(String key:rows.keySet())if(!p.rows.containsKey(key))size++;
        if(size>max){result(type,"Pending storage limit; open LIFE EXP to save");return false;}
        p.rows.putAll(rows);p.token=UUID.randomUUID().toString();batches.put(type,p);return true;
    }
    static synchronized String get(String type){
        Pending p=enabled?batches.get(type):null;if(p==null)return "";
        try{return new JSONObject().put("token",p.token).put("records",new JSONArray(p.rows.values())).toString();}
        catch(org.json.JSONException e){return "";}
    }
    static synchronized boolean ack(String type,String token){
        Pending p=enabled?batches.get(type):null;
        if(p==null||token==null||!token.equals(p.token))return false;
        batches.remove(type);return true;
    }
    static synchronized String status(){
        JSONObject j=new JSONObject();
        try{
            j.put("enabled",enabled).put("state",state).put("lastCompleted",lastCompleted).put("results",new JSONObject(results));
            JSONObject pending=new JSONObject();for(Map.Entry<String,Pending> e:batches.entrySet())pending.put(e.getKey(),e.getValue().rows.size());
            j.put("pending",pending);
        }catch(org.json.JSONException ignored){}
        return j.toString();
    }
}
