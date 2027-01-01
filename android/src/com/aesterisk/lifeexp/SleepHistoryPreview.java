package com.aesterisk.lifeexp;

import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.util.Map;
import java.util.TreeMap;

/** UTE 31/32 dated headers and six-byte sleep sections. No persistence. */
final class SleepHistoryPreview {
    private static final int LIMIT=4096;
    private final LocalDate today;
    private final TreeMap<LocalDate,Day> days=new TreeMap<>();
    private Day active;
    // Legacy UTE stage identifiers corroborated by vendor SleepInfo constants.
    private static final String[] STAGE={"","Deep","Light","Awake","REM"};
    private boolean end;
    private int rejects,duplicates,dataPackets;
    private static int u(byte b){return b&255;}
    private static final class Day {
        final int headerHint;
        final ByteArrayOutputStream sections=new ByteArrayOutputStream();
        Day(int hint){headerHint=hint;}
    }
    private static final class DaySummary {
        final int[] minutes=new int[5];
        int valid,invalid,duplicate,overlap,invalidClock,invalidStage,zeroDuration,invalidDuration,trailing;
    }
    private static DaySummary summarize(Day day){
        DaySummary summary=new DaySummary();
        byte[] data=day.sections.toByteArray();
        // The watch header supplies a date, but section clocks can cross midnight.
        // Compare occupancy modulo a day without inventing absolute timestamps.
        boolean[] occupied=new boolean[1440];
        java.util.HashSet<String> seen=new java.util.HashSet<>();
        for(int i=0;i+5<data.length;i+=6){
            int hour=u(data[i]),minute=u(data[i+1]),state=u(data[i+2]),duration=(u(data[i+4])<<8)|u(data[i+5]);
            if(hour>23||minute>59){summary.invalid++;summary.invalidClock++;continue;}
            if(state<1||state>4){summary.invalid++;summary.invalidStage++;continue;}
            if(duration==0){summary.invalid++;summary.zeroDuration++;continue;}
            if(duration>1440){summary.invalid++;summary.invalidDuration++;continue;}
            int start=hour*60+minute;
            String key=start+":"+state+":"+duration;
            if(!seen.add(key)){summary.duplicate++;continue;}
            boolean overlaps=false;
            for(int m=0;m<duration;m++)if(occupied[(start+m)%1440]){overlaps=true;break;}
            if(overlaps){summary.overlap++;continue;}
            for(int m=0;m<duration;m++)occupied[(start+m)%1440]=true;
            summary.valid++;summary.minutes[state]+=duration;
        }
        if(data.length%6!=0){summary.invalid++;summary.trailing++;}
        return summary;
    }
    SleepHistoryPreview(LocalDate today){this.today=today;}
    boolean accept(byte[] frame){
        if(frame==null||frame.length<2||end)return false;
        int command=u(frame[0]);
        if(command==0x31){
            int subtype=u(frame[1]);
            if(subtype==2&&frame.length==2){end=true;active=null;return true;}
            if(subtype!=1||frame.length!=7){rejects++;return false;}
            active=null;
            try {
                LocalDate date=LocalDate.of((u(frame[2])<<8)|u(frame[3]),u(frame[4]),u(frame[5]));
                if(date.isBefore(today.minusDays(90))||date.isAfter(today.plusDays(1))||days.size()>=92){rejects++;return false;}
                if(days.containsKey(date)){duplicates++;return false;}
                active=new Day(u(frame[6]));days.put(date,active);
            } catch(java.time.DateTimeException ex){rejects++;}
        }else if(command==0x32){
            if(active==null||frame.length>LIMIT||active.sections.size()+frame.length-1>LIMIT){rejects++;return false;}
            dataPackets++;active.sections.write(frame,1,frame.length-1);
        }
        return false;
    }
    boolean ended(){return end;}
    int dayCount(){return days.size();}
    String brief(){return days.size()+" dated sleep headers · "+dataPackets+" section packets";}
    private boolean clean(Day day,DaySummary summary){
        return end&&rejects==0&&duplicates==0&&day.headerHint>0&&day.headerHint==summary.valid&&summary.invalid==0&&summary.duplicate==0&&summary.overlap==0;
    }
    /** Only nonfuture, structurally clean nights with actual sleep, not missing days. */
    Map<LocalDate,int[]> reviewableDays(){
        Map<LocalDate,int[]> result=new TreeMap<>();
        for(Map.Entry<LocalDate,Day> entry:days.entrySet()){
            Day day=entry.getValue();DaySummary summary=summarize(day);
            if(!entry.getKey().isAfter(today)&&clean(day,summary)&&summary.minutes[1]+summary.minutes[2]+summary.minutes[4]>0)
                result.put(entry.getKey(),summary.minutes.clone());
        }
        return result;
    }
    String diagnostics(){
        int completeSections=0,incompleteDays=0,missingPayload=0,valid=0,invalid=0,duplicateSections=0,overlap=0;
        int invalidClock=0,invalidStage=0,zeroDuration=0,invalidDuration=0,trailing=0,cleanDays=0,countMismatch=0;
        for(Day d:days.values()){
            completeSections+=d.sections.size()/6;
            if(d.sections.size()%6!=0)incompleteDays++;
            if(d.headerHint>0&&d.sections.size()==0)missingPayload++;
            DaySummary summary=summarize(d);
            valid+=summary.valid;invalid+=summary.invalid;duplicateSections+=summary.duplicate;overlap+=summary.overlap;
            invalidClock+=summary.invalidClock;invalidStage+=summary.invalidStage;zeroDuration+=summary.zeroDuration;invalidDuration+=summary.invalidDuration;trailing+=summary.trailing;
            if(d.headerHint>0&&d.headerHint!=d.sections.size()/6)countMismatch++;
            if(clean(d,summary))cleanDays++;
        }
        return "Dated header count: "+dayCount()+"\nSection packets: "+dataPackets+"\nComplete section-sized records: "+completeSections+
            "\nDays with incomplete section bytes: "+incompleteDays+"\nNonzero headers without section payload: "+missingPayload+
            "\nValid sections: "+valid+"\nInvalid/incomplete sections: "+invalid+"\nInvalid clock: "+invalidClock+"\nUnknown stage: "+invalidStage+"\nZero-duration sections: "+zeroDuration+
            "\nExcessive duration: "+invalidDuration+"\nTrailing incomplete section: "+trailing+"\nHeader count mismatches: "+countMismatch+"\nStructurally clean days: "+cleanDays+"\nDuplicate sections ignored: "+duplicateSections+"\nOverlapping sections omitted: "+overlap+"\nDuplicate headers: "+duplicates+"\nRejected packets: "+rejects+
            "\nEnd marker: "+(end?"received":"not received")+"\nSection payload available: "+(dataPackets>0?"yes":"no");
    }
    String report(){
        StringBuilder out=new StringBuilder("Sleep history · provisional\nDated headers: ").append(dayCount()).append("\nSection packets: ").append(dataPackets)
            .append("\nDuplicate headers: ").append(duplicates).append("\nRejected packets: ").append(rejects).append("\nEnd marker: ").append(end?"received":"not received");
        for(Map.Entry<LocalDate,Day> entry:days.entrySet()){
            Day day=entry.getValue();byte[] data=day.sections.toByteArray();
            out.append("\n").append(entry.getKey()).append(": header count ").append(day.headerHint).append("; ");
            if(data.length==0){out.append("no sleep sections returned (not zero sleep)");continue;}
            DaySummary summary=summarize(day);
            out.append(summary.valid).append(" valid sections, ").append(summary.invalid).append(" rejected/incomplete");
            if(summary.duplicate>0)out.append("; ").append(summary.duplicate).append(" duplicate sections ignored");
            if(summary.overlap>0)out.append("; ").append(summary.overlap).append(" overlapping sections omitted");
            if(summary.valid>0){
                for(int state=1;state<=4;state++)if(summary.minutes[state]>0)out.append("; ").append(STAGE[state]).append(": ").append(summary.minutes[state]).append(" min");
                out.append("; reported sleep (excluding awake): ").append(summary.minutes[1]+summary.minutes[2]+summary.minutes[4]).append(" min");
            }
            if(!clean(day,summary))out.append(" · incomplete or uncertain");
            else out.append(" · structure checks passed; compare with watch");

        }
        return out.append("\nWatch-reported sleep stages are provisional, not medical measurements. Compare with your watch; completeness is not yet verified. No health records saved.").toString();
    }
}
