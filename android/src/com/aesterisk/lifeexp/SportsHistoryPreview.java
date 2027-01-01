package com.aesterisk.lifeexp;

import java.time.LocalDateTime;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Read-only UTE FD legacy workout summary preview, using independently verified
 * header and summary layouts. Other sport payloads are deliberately not decoded. */
final class SportsHistoryPreview {
    private final LocalDateTime now;
    private final Map<String,Workout> finished=new LinkedHashMap<>();
    private Workout active;
    private int announced=-1,headerFrames,duplicateCountFrames,otherFrames,rejected,duplicates,conflicts,endMarkers;
    private static int u(byte b){return b&255;}
    private static int word(byte[] d,int k){return (u(d[k])<<8)|u(d[k+1]);}
    private static int triple(byte[] d,int k){return (u(d[k])<<16)|word(d,k+1);}
    private static LocalDateTime dateTime(byte[] d,int k){return LocalDateTime.of(word(d,k),u(d[k+2]),u(d[k+3]),u(d[k+4]),u(d[k+5]),u(d[k+6]));}
    private static final class Workout {
        LocalDateTime start;Long spanSeconds;
        int mode,samples,steps,activityCount,kcal,distanceMeters,avgHr,maxHr,minHr;
        boolean summary,ended;
        String key(){return start+"|"+mode;}
        boolean same(Workout w){return summary==w.summary&&steps==w.steps&&activityCount==w.activityCount&&kcal==w.kcal&&distanceMeters==w.distanceMeters&&avgHr==w.avgHr&&maxHr==w.maxHr&&minHr==w.minHr&&samples==w.samples&&java.util.Objects.equals(spanSeconds,w.spanSeconds);}
    }
    SportsHistoryPreview(LocalDateTime now){this.now=now;}
    boolean accept(byte[] d){
        if(d==null||d.length<2||u(d[0])!=0xFD)return false;
        int second=u(d[1]);
        if(second==0xFA&&d.length==10){
            int count=word(d,8);
            if(count>200){rejected++;return false;}
            if(announced<0)announced=count;
            else if(announced==count)duplicateCountFrames++;
            else{conflicts++;}
            return false;
        }
        if(second==0xFD&&(d.length==2||d.length==3)){
            endMarkers++;
            if(active==null){rejected++;return false;}
            active.ended=true;
            Workout old=finished.get(active.key());
            if(old!=null){duplicates++;if(!old.same(active))conflicts++;}
            else if(finished.size()<200)finished.put(active.key(),active);
            else rejected++;
            active=null;
            // Stop early only if all announced workouts were closed without ambiguity.
            return complete();
        }
        if(d.length>=3&&second==0&&u(d[2])==0&&(d.length==20||d.length==18)){
            headerFrames++;
            if(active!=null){rejected++;active=null;}
            try{
                Workout w=new Workout();w.mode=u(d[3]);w.samples=word(d,4);w.start=dateTime(d,6);
                if(w.mode==0||w.mode==255||w.start.isAfter(now.plusMinutes(10))||w.start.isBefore(now.minusDays(90))){rejected++;return false;}
                // The alternate epoch/duration format is not inferred. Only display
                // a calendar clock span if the full, valid calendar endpoint exists.
                if(d.length==20){
                    try{LocalDateTime end=dateTime(d,13);long seconds=Duration.between(w.start,end).getSeconds();
                        if(seconds>=0&&seconds<=86400&&end.isBefore(now.plusMinutes(11)))w.spanSeconds=seconds;
                    }catch(java.time.DateTimeException ignored){}
                }
                active=w;
            }catch(java.time.DateTimeException ex){rejected++;}
            return false;
        }
        if(d.length>=18&&d.length<=20&&second==0&&u(d[2])==1){
            if(active==null){rejected++;return false;}
            int fraction=u(d[11]);if(fraction>99){rejected++;return false;}
            if(active.summary){rejected++;return false;}
            active.steps=triple(d,3);active.activityCount=word(d,6);active.kcal=word(d,8);
            active.distanceMeters=u(d[10])*1000+fraction*10;
            active.avgHr=u(d[12]);active.maxHr=u(d[13]);active.minHr=u(d[14]);active.summary=true;
            return false;
        }
        // Ancillary heart-rate/sport streams remain undocumented in this preview.
        otherFrames++;
        return false;
    }
    int size(){return finished.size();}
    boolean complete(){
        if(announced<0||announced!=finished.size()||active!=null||rejected!=0||conflicts!=0)return false;
        for(Workout w:finished.values())if(!w.summary||!w.ended)return false;
        return true;
    }
    String brief(){return size()+" closed workout summaries · provisional";}
    private static String hr(int value){return value>40&&value<200?value+" bpm":"not available";}
    String diagnostics(){
        return "Announced session count: "+(announced<0?"not received":announced)+"\nWorkout headers: "+headerFrames+
            "\nSession end markers: "+endMarkers+"\nUnique closed sessions: "+size()+"\nRepeated count headers: "+duplicateCountFrames+
            "\nDuplicate sessions: "+duplicates+"\nConflicts: "+conflicts+"\nRejected/unclosed frames: "+(rejected+(active==null?0:1))+
            "\nOther sports frames: "+otherFrames+"\nCount/closure checks: "+(complete()?"passed":"incomplete/unverified");
    }
    String report(){
        StringBuilder s=new StringBuilder("Sports history · provisional\nWatch-announced workouts: ").append(announced<0?"not received":announced)
            .append("\nWorkout headers: ").append(headerFrames).append("\nSession end markers: ").append(endMarkers)
            .append("\nUnique closed sessions: ").append(size()).append("\nRepeated count headers: ").append(duplicateCountFrames)
            .append("\nDuplicate sessions: ").append(duplicates).append("\nConflicts: ").append(conflicts)
            .append("\nRejected/unclosed frames: ").append(rejected+(active==null?0:1)).append("\nOther sports frames (not decoded): ").append(otherFrames);
        for(Workout w:finished.values()){
            s.append("\n").append(w.start.toLocalDate()).append(" ").append(w.start.toLocalTime()).append(" · activity code ").append(w.mode);
            if(w.spanSeconds!=null)s.append(" · clock span ").append(w.spanSeconds/60).append(" min ").append(w.spanSeconds%60).append(" sec");
            else s.append(" · duration not decoded");
            if(w.summary)s.append(String.format(Locale.ROOT," · %d steps · %d reported kcal · %.2f km · HR avg %s, min %s, max %s",w.steps,w.kcal,w.distanceMeters/1000.0,hr(w.avgHr),hr(w.minHr),hr(w.maxHr)));
            else s.append(" · summary missing");
        }
        return s.append("\n").append(complete()?"Announced workout count and closed summaries agree; compare with your watch.":"Incomplete or unverified sports history.")
            .append("\nActivity codes, workout calories and distance are estimates. No data saved or uploaded.").toString();
    }
}
