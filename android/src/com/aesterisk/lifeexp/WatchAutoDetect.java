package com.aesterisk.lifeexp;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Pure exact-model matching for Android's already-connected GATT devices.
 * No discovering, pairing, audio endpoints, or guesses from bonded devices. */
final class WatchAutoDetect {
    static final String AOLON_DRIVER="aolon-ute-gt6-pro";
    /** The registry is intentionally exact and deny-by-default. A device
     * name is a candidate hint, not proof of its service/protocol support. */
    static String driverFor(String name){
        if(name==null)return "";
        String normalized=name.trim().replaceAll("\\s+"," ").toLowerCase(Locale.ROOT);
        return normalized.equals("aolon watch gt6 pro")||normalized.equals("aolon gt6 pro")?AOLON_DRIVER:"";
    }
    static boolean matches(String name){return AOLON_DRIVER.equals(driverFor(name));}
    static String supportLabel(String name){return matches(name)?"Aolon driver candidate · verify connection":"No verified driver · discovery only";}
    static <T> void add(Map<String,T> devices,String address,String name,T value){
        if(address!=null&&!address.isEmpty()&&matches(name)&&value!=null)
            devices.put(address.toUpperCase(Locale.ROOT),value);
    }
    static <T> Map<String,T> candidates(){return new LinkedHashMap<>();}
    static String outcome(int count){return count==0?"none":count==1?"detected":"ambiguous";}
    private WatchAutoDetect(){}
}
