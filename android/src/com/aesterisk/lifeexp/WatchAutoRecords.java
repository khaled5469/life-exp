package com.aesterisk.lifeexp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONObject;

/** Only already supported history decoders may produce automatic diary rows. */
final class WatchAutoRecords {
    private WatchAutoRecords(){}
    static Map<String,JSONObject> steps(LegacyStepProbe probe,LocalDateTime now,long at){
        Map<String,JSONObject> rows=new LinkedHashMap<>();
        if(probe==null||!probe.reviewable())return rows;
        try{
            for(Map.Entry<String,Integer> e:probe.records().entrySet()){
                String key=e.getKey();LocalDate day=LocalDate.parse(key.substring(0,10));int hour=Integer.parseInt(key.substring(11));
                // A future hour or sentinel makes this snapshot unsuitable for unattended save.
                if(day.atTime(hour,0).isAfter(now)||e.getValue()==65535){rows.clear();return rows;}
                rows.put(key,base(at).put("date",day.toString()).put("hour",hour).put("steps",e.getValue()));
            }
        }catch(Exception e){rows.clear();}
        return rows;
    }
    static Map<String,JSONObject> history(UteReadProbe probe,LocalDateTime now,long at){
        Map<String,JSONObject> rows=new LinkedHashMap<>();
        if(probe==null)return rows;
        try{
            if(probe.vital!=null&&probe.vital.integrityVerified()){
                for(Map.Entry<LocalDateTime,Integer> e:probe.vital.records().entrySet()){
                    LocalDateTime t=e.getKey();
                    if(t.isAfter(now))continue;
                    rows.put(t.toString(),base(at).put("metric",probe.vital.metric).put("date",t.toLocalDate().toString())
                        .put("time",t.format(DateTimeFormatter.ofPattern("HH:mm",java.util.Locale.ROOT))).put("value",e.getValue()));
                }
            }else if(probe.sleep!=null){
                for(Map.Entry<LocalDate,int[]> e:probe.sleep.reviewableDays().entrySet()){
                    int[] m=e.getValue();String d=e.getKey().toString();
                    rows.put(d,base(at).put("date",d).put("deep",m[1]).put("light",m[2]).put("awake",m[3]).put("rem",m[4]));
                }
            }else if(probe.sports!=null){
                for(SportsHistoryPreview.Review r:probe.sports.reviewable()){
                    rows.put(r.key(),base(at).put("start",r.start).put("mode",r.mode)
                        .put("spanSeconds",nullable(r.spanSeconds)).put("durationSeconds",nullable(r.durationSeconds))
                        .put("steps",nullable(r.steps)).put("kcal",nullable(r.kcal)).put("distanceMeters",nullable(r.distanceMeters))
                        .put("jumps",nullable(r.jumps)).put("avgHr",nullable(r.avgHr)).put("minHr",nullable(r.minHr)).put("maxHr",nullable(r.maxHr)));
                }
            }
        }catch(org.json.JSONException e){rows.clear();}
        return rows;
    }
    private static JSONObject base(long at)throws org.json.JSONException{return new JSONObject().put("source","ute-watch").put("observedAt",at);}
    private static Object nullable(Number n){return n==null?JSONObject.NULL:n;}
}
