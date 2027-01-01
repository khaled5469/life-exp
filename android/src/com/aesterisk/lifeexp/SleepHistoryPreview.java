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
    private boolean end;
    private int rejects,duplicates,dataPackets;
    private static int u(byte b){return b&255;}
    private static final class Day {
        final int headerHint;
        final ByteArrayOutputStream sections=new ByteArrayOutputStream();
        Day(int hint){headerHint=hint;}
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
    String diagnostics(){
        int completeSections=0,incompleteDays=0;
        for(Day d:days.values()){completeSections+=d.sections.size()/6;if(d.sections.size()%6!=0)incompleteDays++;}
        return "Dated header count: "+dayCount()+"\nSection packets: "+dataPackets+"\nComplete section-sized records: "+completeSections+
            "\nDays with incomplete section bytes: "+incompleteDays+"\nDuplicate headers: "+duplicates+"\nRejected packets: "+rejects+
            "\nEnd marker: "+(end?"received":"not received")+"\nSection payload available: "+(dataPackets>0?"yes":"no");
    }
    String report(){
        StringBuilder out=new StringBuilder("Sleep history · provisional\nDated headers: ").append(dayCount()).append("\nSection packets: ").append(dataPackets)
            .append("\nDuplicate headers: ").append(duplicates).append("\nRejected packets: ").append(rejects).append("\nEnd marker: ").append(end?"received":"not received");
        for(Map.Entry<LocalDate,Day> entry:days.entrySet()){
            Day day=entry.getValue();byte[] data=day.sections.toByteArray();
            out.append("\n").append(entry.getKey()).append(": header count ").append(day.headerHint).append("; ");
            if(data.length==0){out.append("no sleep sections returned (not zero sleep)");continue;}
            int[] minutes=new int[5];int valid=0,invalid=0;
            for(int i=0;i+5<data.length;i+=6){
                int hour=u(data[i]),minute=u(data[i+1]),state=u(data[i+2]),duration=(u(data[i+4])<<8)|u(data[i+5]);
                if(hour>23||minute>59||state<1||state>4||duration<1||duration>1440){invalid++;continue;}
                valid++;minutes[state]+=duration;
            }
            if(data.length%6!=0)invalid++;
            out.append(valid).append(" valid sections, ").append(invalid).append(" rejected/incomplete");
            for(int state=1;state<=4;state++)if(minutes[state]>0)out.append("; state ").append(state).append(": ").append(minutes[state]).append(" min");
        }
        return out.append("\nStage codes are provisional; compare with your watch before import. No health records saved.").toString();
    }
}
