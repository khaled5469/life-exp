package com.aesterisk.lifeexp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.TreeMap;

/** Independent decoder of verified legacy F7 and 34/FA history layouts.
 * Values are a provisional watch-reported preview only, not diagnosis or health-diary writes.
 */
final class VitalHistoryPreview {
    final String metric;
    private final int interval;
    private final LocalDateTime now;
    private final TreeMap<LocalDateTime,Integer> readings=new TreeMap<>();
    private int ignoredFrames,missing,outOfRange,duplicate,conflict,crc,hourSummary,restSummary;
    private boolean end,crcValid;
    VitalHistoryPreview(String metric,int interval,LocalDateTime now){
        if(!"heart".equals(metric)&&!"oxygen".equals(metric))throw new IllegalArgumentException();
        if(interval!=5&&interval!=10)throw new IllegalArgumentException();
        this.metric=metric;this.interval=interval;this.now=now;
    }
    private static int u(byte b){return b&255;}
    // Replayed sample timestamp is the stated hour's end minus offsets;
    // midnight (hour 0) denotes the preceding day's final interval.
    private void decodeSamples(byte[] data,int offset,int start){
        try{
            LocalDate date=LocalDate.of((u(data[offset])<<8)|u(data[offset+1]),u(data[offset+2]),u(data[offset+3]));
            int hour=u(data[offset+4]);
            if(hour>24||date.isBefore(now.toLocalDate().minusDays(90))||date.isAfter(now.toLocalDate().plusDays(1))){ignoredFrames++;return;}
            if(hour==0){date=date.minusDays(1);hour=24;}
            for(int i=start;i<data.length;i++){
                int n=u(data[i]);if(n==0||n==255){missing++;continue;}
                boolean valid="heart".equals(metric)?n>40&&n<200:n>=70&&n<=100;
                if(!valid){outOfRange++;continue;}
                int minute=hour*60-(11-(i-start))*interval;
                if(minute<0||minute>1440){ignoredFrames++;continue;}
                LocalDateTime when=date.atStartOfDay().plusMinutes(minute);
                if(when.isAfter(now.plusMinutes(10))||when.toLocalDate().isBefore(now.toLocalDate().minusDays(90))||readings.size()>=15000){ignoredFrames++;continue;}
                Integer old=readings.get(when);
                if(old!=null){duplicate++;if(old!=n)conflict++;continue;}
                readings.put(when,n);
            }
        }catch(java.time.DateTimeException|IndexOutOfBoundsException e){ignoredFrames++;}
    }
    boolean accept(byte[] data){
        if(data==null||data.length<2||end)return false;
        if("heart".equals(metric)){
            if(u(data[0])!=0xF7)return false;
            if(u(data[1])==0xFD&&data.length<=3){end=true;return true;}
            // Recognized separate vendor summary subtypes: do not interpret as samples.
            if(data.length==9&&u(data[1])==0x07){hourSummary++;return false;}
            if(data.length==9&&u(data[1])==0x05){restSummary++;return false;}
            // Vendor F7 hourly batches: year, month, day, ending hour, samples.
            // Lengths 18 and 11 were observed on this physical watch.
            if(data.length!=18&&data.length!=11){ignoredFrames++;return false;}
            decodeSamples(data,1,6);
        }else{
            if(u(data[0])!=0x34||u(data[1])!=0xFA){ignoredFrames++;return false;}
            // Legacy SpO2 batch end is 34 FA FD followed by XOR of prior data bytes.
            if(data.length==4&&u(data[2])==0xFD){end=true;crcValid=(crc&255)==u(data[3]);return true;}
            if(data.length!=20){ignoredFrames++;return false;}
            // Vendor checksum excludes the two-byte 34 FA command prefix.
            for(int i=2;i<data.length;i++)crc^=u(data[i]);
            decodeSamples(data,2,8);
        }
        return false;
    }
    int size(){return readings.size();}
    Map<LocalDateTime,Integer> records(){return new TreeMap<>(readings);}
    boolean ended(){return end;}
    boolean integrityVerified(){return end&&("heart".equals(metric)||crcValid)&&conflict==0&&ignoredFrames==0;}
    String brief(){
        if(readings.isEmpty())return "No valid decoded samples";
        Map.Entry<LocalDateTime,Integer> last=readings.lastEntry();
        return "Latest received: "+last.getValue()+("heart".equals(metric)?" bpm":"%")+" · "+last.getKey().toLocalDate()+" "+last.getKey().toLocalTime()+" (provisional)";
    }
    private static final class Day {
        int count,min=Integer.MAX_VALUE,max,sum;
        void add(int value){count++;min=Math.min(min,value);max=Math.max(max,value);sum+=value;}
    }
    String diagnostics(){
        StringBuilder s=new StringBuilder("Valid samples: ").append(size()).append("\nMissing/sentinel samples: ").append(missing)
            .append("\nOut-of-range samples omitted: ").append(outOfRange).append("\nRejected frames/timestamps: ").append(ignoredFrames)
            .append("\nDuplicate samples: ").append(duplicate).append("\nConflicting duplicates: ").append(conflict)
            .append("\nEnd marker: ").append(end?"received":"not received");
        if("heart".equals(metric))s.append("\nHourly summary frames: ").append(hourSummary).append("\nResting summary frames: ").append(restSummary);
        if("oxygen".equals(metric))s.append("\nIntegrity check: ").append(end?(crcValid?"matched":"mismatch"):"not available");
        return s.append("\nProtocol checks: ").append(integrityVerified()?"passed":"incomplete/unverified").toString();
    }
    String report(){
        String unit="heart".equals(metric)?" bpm":"%";
        StringBuilder out=new StringBuilder("Decoded watch history · provisional\nSample interval: ").append(interval)
            .append(" min\nUnique valid samples: ").append(size())
            .append("\nMissing/sentinel values: ").append(missing).append("\nOut-of-range values omitted: ").append(outOfRange)
            .append("\nRejected frames/timestamps: ").append(ignoredFrames).append("\nDuplicate samples: ").append(duplicate).append("\nConflicting duplicate samples: ").append(conflict)
            .append("\nEnd marker: ").append(end?"received":"not received");
        if("heart".equals(metric))out.append("\nSeparate hourly summary frames: ").append(hourSummary).append("\nSeparate resting summary frames: ").append(restSummary);
        if("oxygen".equals(metric))out.append("\nLegacy XOR integrity check: ").append(end?(crcValid?"matched":"mismatch"):"not available");
        TreeMap<LocalDate,Day> totals=new TreeMap<>();
        for(Map.Entry<LocalDateTime,Integer> e:readings.entrySet()){LocalDate date=e.getKey().toLocalDate();Day day=totals.get(date);if(day==null){day=new Day();totals.put(date,day);}day.add(e.getValue());}
        for(Map.Entry<LocalDate,Day> e:totals.entrySet()){
            Day d=e.getValue();
            out.append("\n").append(e.getKey()).append(": ").append(d.count).append(" readings; min ").append(d.min).append(unit)
                .append(", max ").append(d.max).append(unit).append(", mean ").append(Math.round((double)d.sum/d.count)).append(unit);
        }
        return out.append("\n").append(brief()).append("\n").append(integrityVerified()?"Protocol end/integrity checks passed; compare readings with your watch.":"Incomplete or unverified data; do not treat as confirmed history.")
            .append("\nNot a medical measurement or recommendation; no health records saved.").toString();
    }
}
