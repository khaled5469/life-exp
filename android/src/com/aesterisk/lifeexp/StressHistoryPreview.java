package com.aesterisk.lifeexp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/** Independently implemented legacy 44 FA history decoder. Diagnostic
 * preview only: no health-diary writes, no medical interpretation. */
final class StressHistoryPreview {
    static final String[] IDS={"mood","stress","fatigue"};
    static final String[] TITLES={"Watch-estimated mood","Stress score","Fatigue score"};
    private static final int MAX_FRAMES=4096;
    private static final DateTimeFormatter STAMP=DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm",java.util.Locale.ROOT);
    final int interval;
    private final LocalDateTime now;
    private int frames,rejected,crc;
    private boolean end,crcMatched;
    final Metric[] metrics={new Metric(true),new Metric(false),new Metric(false)};
    static final class Metric {
        final boolean mood;
        final TreeMap<LocalDateTime,Integer> values=new TreeMap<>();
        private final Set<LocalDateTime> conflicted=new TreeSet<>();
        int missing,invalid,duplicate,conflict,future,old;
        Metric(boolean mood){this.mood=mood;}
        void add(LocalDateTime stamp,int n,LocalDateTime now){
            if(n==255||(!mood&&n==0)){missing++;return;}
            if(mood?n>2:n>100){invalid++;return;}
            if(stamp.isAfter(now)){future++;return;}
            if(stamp.toLocalDate().isBefore(now.toLocalDate().minusDays(90))){old++;return;}
            if(conflicted.contains(stamp))return;
            Integer prior=values.get(stamp);
            if(prior!=null){if(prior==n)duplicate++;else{conflict++;values.remove(stamp);conflicted.add(stamp);}return;}
            values.put(stamp,n);
        }
    }
    static final class Day {
        int count,min=101,max=0,sum;
        final int[] moodCounts=new int[3];
        void add(int n,boolean mood){count++;if(mood)moodCounts[n]++;else{min=Math.min(min,n);max=Math.max(max,n);sum+=n;}}
        int mean(){return Math.round((float)sum/count);}
    }
    StressHistoryPreview(int interval,LocalDateTime now){
        if(interval!=0&&interval!=5&&interval!=10)throw new IllegalArgumentException("interval");
        this.interval=interval;this.now=now;
    }
    private static int u(byte b){return b&255;}
    boolean accept(byte[] frame){
        if(end||frame==null||frame.length<2||u(frame[0])!=0x44||u(frame[1])!=0xFA)return false;
        if(frame.length==4&&u(frame[2])==0xFD){end=true;crcMatched=crc==u(frame[3]);return true;}
        if(frame.length!=44||frames>=MAX_FRAMES){rejected++;return false;}
        frames++;
        for(int i=2;i<44;i++)crc^=u(frame[i]);
        try{
            LocalDate date=LocalDate.of((u(frame[2])<<8)|u(frame[3]),u(frame[4]),u(frame[5]));
            int hour=u(frame[6]);
            if(hour>23||date.isBefore(now.toLocalDate().minusDays(90))||date.isAfter(now.toLocalDate().plusDays(1))){rejected++;return false;}
            if(interval==0)return false; // no inferred cadence without both capability blocks
            LocalDateTime endHour=date.atStartOfDay().plusHours(hour);
            for(int i=0;i<12;i++){
                LocalDateTime stamp=endHour.minusMinutes((11-i)*interval);
                for(int m=0;m<3;m++)metrics[m].add(stamp,u(frame[8+3*i+m]),now);
            }
        }catch(java.time.DateTimeException e){rejected++;}
        return false;
    }
    boolean ended(){return end;}
    boolean checksumMatched(){return end&&crcMatched;}
    boolean previewAllowed(){return interval!=0&&frames>0&&rejected==0&&checksumMatched();}
    boolean checksPassed(){
        if(!previewAllowed())return false;
        for(Metric m:metrics)if(m.invalid>0||m.conflict>0||m.future>0||m.old>0)return false;
        return true;
    }
    int size(){int n=0;for(Metric m:metrics)n+=m.values.size();return n;}
    static String moodLabel(int n){return n==0?"Negative":n==1?"Peaceful":n==2?"Positive":"Unknown";}
    TreeMap<LocalDate,Day> days(int index){
        TreeMap<LocalDate,Day> days=new TreeMap<>();
        Metric metric=metrics[index];
        for(Map.Entry<LocalDateTime,Integer> entry:metric.values.entrySet()){
            LocalDate date=entry.getKey().toLocalDate();Day day=days.get(date);
            if(day==null){day=new Day();days.put(date,day);}day.add(entry.getValue(),metric.mood);
        }
        return days;
    }
    String diagnostics(){
        StringBuilder text=new StringBuilder("Stress history frames: ").append(frames)
            .append("\nRejected history frames: ").append(rejected)
            .append("\nHistory end marker: ").append(end?"received":"not received")
            .append("\nLegacy XOR integrity check: ").append(end?(crcMatched?"matched":"mismatch"):"not checked")
            .append("\nSample interval: ").append(interval==0?"unknown":interval+" min");
        for(int i=0;i<metrics.length;i++){
            Metric m=metrics[i];
            text.append("\n").append(TITLES[i]).append(" · valid decoded: ").append(m.values.size())
                .append(" · missing: ").append(m.missing).append(" · invalid: ").append(m.invalid)
                .append(" · identical repeats: ").append(m.duplicate).append(" · conflicting slots: ").append(m.conflict)
                .append(" · future-time omitted: ").append(m.future).append(" · older than review window: ").append(m.old);
        }
        return text.append("\nProtocol checks: ").append(checksPassed()?"frame/integrity checks passed; coverage not established":"incomplete/unverified")
            .append("\nNo health records saved.").toString();
    }
    String brief(){
        if(!previewAllowed())return "Stress history · no checksum-verified preview";
        return "Stress history · "+metrics[1].values.size()+" stress, "+metrics[0].values.size()+" mood, "+metrics[2].values.size()+" fatigue samples · provisional";
    }
    String report(){
        StringBuilder out=new StringBuilder(diagnostics());
        if(!previewAllowed())return out.append("\nPrivate values withheld: complete frame layout, capability interval and end/checksum not all verified.").toString();
        out.append("\n\nPrivate watch history preview · provisional");
        for(int i=0;i<metrics.length;i++){
            Metric m=metrics[i];out.append("\n").append(TITLES[i]).append(":");
            if(m.values.isEmpty()){out.append(" No valid samples.");continue;}
            Map.Entry<LocalDateTime,Integer> last=m.values.lastEntry();
            out.append(" Latest ").append(m.mood?moodLabel(last.getValue()):String.valueOf(last.getValue())).append(" · ").append(STAMP.format(last.getKey()));
            for(Map.Entry<LocalDate,Day> entry:days(i).entrySet()){
                Day d=entry.getValue();out.append("\n").append(entry.getKey()).append(": ").append(d.count).append(" valid samples");
                if(m.mood)out.append(" · Negative ").append(d.moodCounts[0]).append(" · Peaceful ").append(d.moodCounts[1]).append(" · Positive ").append(d.moodCounts[2]);
                else out.append(" · min ").append(d.min).append(" · max ").append(d.max).append(" · mean ").append(d.mean());
            }
        }
        return out.append("\nWatch estimates, not actual emotion or medical measurements. Compare the same local date/time with your Aolon watch. Missing values are not zero. No health data saved or uploaded.").toString();
    }
}
