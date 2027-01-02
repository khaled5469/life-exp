package com.aesterisk.lifeexp;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** A short-lived local listing. Internal device addresses are never part of
 * the rendered result. Discovery names are untrusted advertising strings. */
final class WatchDiscoveryCatalog {
    static final int LIMIT=50;
    private final Map<String,String> seen=new LinkedHashMap<>();
    String add(String address,String name,String source){
        if(address==null||address.isEmpty())return null;
        String key=address.toUpperCase(Locale.ROOT);
        if(seen.containsKey(key)||seen.size()>=LIMIT)return null;
        String display=name==null?"":name.replaceAll("[\\p{Cntrl}\\p{Cf}]"," ").trim();
        if(display.isEmpty())display="Unnamed BLE device";
        if(display.length()>100)display=display.substring(0,100)+"…";
        // Suppress address-like device names as well as internal identifiers.
        if(display.matches("(?i)([0-9a-f]{2}[:-]){5}[0-9a-f]{2}"))display="Unnamed BLE device";
        String result=display+"\n"+source+" · "+WatchAutoDetect.supportLabel(name);
        seen.put(key,result);return result;
    }
    int size(){return seen.size();}
    void clear(){seen.clear();}
}
