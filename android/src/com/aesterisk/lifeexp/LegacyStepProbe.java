package com.aesterisk.lifeexp;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;

/**
 * Experimental read-only interpretation of UTE B2 hour records. Protocol layout
 * corroborated by Aolon Cyberpunk (MIT, see docs/third-party-aolon-cyberpunk-license.txt).
 * Data stays in this diagnostic session; no health diary mutation.
 */
final class LegacyStepProbe {
    private final Map<String,Integer> hours=new LinkedHashMap<>();
    private int malformed, duplicates, conflicts;
    private String shortReply="";
    private final LocalDate today;
    LegacyStepProbe(LocalDate today){this.today=today;}
    static byte[] request(){return new byte[]{(byte)0xB2,(byte)0xFA};}
    // Only the B2 replay is interpreted. B1 live events and all other commands are ignored.
    boolean accept(byte[] frame){
        if(frame==null||frame.length==0||(frame[0]&255)!=0xB2)return false;
        if(frame.length<8){
            StringBuilder hex=new StringBuilder();
            for(byte b:frame){if(hex.length()>0)hex.append(' ');hex.append(String.format(java.util.Locale.ROOT,"%02X",b&255));}
            shortReply=hex.toString();return true;
        }
        try{
            LocalDate date=LocalDate.of(((frame[1]&255)<<8)|(frame[2]&255),frame[3]&255,frame[4]&255);
            int hour=frame[5]&255,steps=((frame[6]&255)<<8)|(frame[7]&255);
            if(hour>23||date.isAfter(today)||date.isBefore(today.minusDays(90))||hours.size()>=2400){malformed++;return false;}
            String key=date+"T"+String.format(java.util.Locale.ROOT,"%02d",hour);
            Integer old=hours.get(key);
            if(old!=null){duplicates++;if(old!=steps)conflicts++;return false;}
            hours.put(key,steps);
        }catch(java.time.DateTimeException e){malformed++;}
        return false;
    }
    int count(){return hours.size();}
    boolean reviewable(){return !hours.isEmpty()&&conflicts==0&&malformed==0&&(shortReply.equals("B2 FD")||shortReply.startsWith("B2 FD "));}
    Map<String,Integer> records(){return new LinkedHashMap<>(hours);}
    String diagnostics(){
        return "Unique hourly records: "+count()+"\nIgnored duplicate hours: "+duplicates+"\nConflicting duplicates: "+conflicts+
            "\nRejected step records: "+malformed+"\nShort reply received: "+(!shortReply.isEmpty()?"yes":"no")+
            "\nRecognized end marker: "+((shortReply.equals("B2 FD")||shortReply.startsWith("B2 FD "))?"yes":"no")+
            "\nReady for local review: "+(reviewable()?"yes":"no");
    }
    String summary(){
        Map<String,Long> totals=new TreeMap<>();
        Map<String,Integer> dayCounts=new TreeMap<>();
        for(Map.Entry<String,Integer> e:hours.entrySet()){
            String day=e.getKey().substring(0,10);totals.put(day,totals.getOrDefault(day,0L)+e.getValue());
            dayCounts.put(day,dayCounts.getOrDefault(day,0)+1);
        }
        StringBuilder s=new StringBuilder("Legacy step query · experimental\nUnique hourly records: ").append(hours.size())
            .append("\nIgnored duplicate hours: ").append(duplicates).append("\nConflicting duplicates: ").append(conflicts)
            .append("\nRejected B2 records: ").append(malformed)
            .append("\nShort B2 reply: ").append(shortReply.isEmpty()?"none":shortReply);
        for(Map.Entry<String,Long> e:totals.entrySet())s.append("\n").append(e.getKey()).append(": ").append(e.getValue())
            .append(" received steps (").append(dayCounts.get(e.getKey())).append(" hours)");
        return s.append("\nTotals are provisional; compare with the watch. No steps saved or uploaded.").toString();
    }
}
