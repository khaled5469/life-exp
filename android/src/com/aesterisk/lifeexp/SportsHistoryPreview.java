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
    private final boolean epochDuration;
    private final Map<String,Workout> finished=new LinkedHashMap<>();
    private Workout active;
    private int announced=-1,headerFrames,duplicateCountFrames,otherFrames,rejected,duplicates,conflicts,endMarkers,shortHeaders,durationUnavailable;
    private static int u(byte b){return b&255;}
    private static int word(byte[] d,int k){return (u(d[k])<<8)|u(d[k+1]);}
    private static int triple(byte[] d,int k){return (u(d[k])<<16)|word(d,k+1);}
    private static LocalDateTime dateTime(byte[] d,int k){return LocalDateTime.of(word(d,k),u(d[k+2]),u(d[k+3]),u(d[k+4]),u(d[k+5]),u(d[k+6]));}
    private static final class Workout {
        LocalDateTime start;Long spanSeconds,reportedDuration;
        int mode,samples,steps,activityCount,kcal,distanceMeters,avgHr,maxHr,minHr;
        boolean summary,ended;
        String key(){return start+"|"+mode;}
        boolean same(Workout w){return summary==w.summary&&steps==w.steps&&activityCount==w.activityCount&&kcal==w.kcal&&distanceMeters==w.distanceMeters&&avgHr==w.avgHr&&maxHr==w.maxHr&&minHr==w.minHr&&samples==w.samples&&java.util.Objects.equals(spanSeconds,w.spanSeconds)&&java.util.Objects.equals(reportedDuration,w.reportedDuration);}
    }
    SportsHistoryPreview(LocalDateTime now){this(now,false);}
    SportsHistoryPreview(LocalDateTime now,boolean epochDuration){this.now=now;this.epochDuration=epochDuration;}
    // Common activity identifiers independently corroborated by the UTE SDK
    // mode constants and its matching companion-app display constants.
    static String activityName(int mode){
        switch(mode){
            case 1:return "Running";case 2:return "Cycling";case 3:return "Jump rope";
            case 4:return "Swimming";case 5:return "Badminton";case 6:return "Table tennis";
            case 7:return "Tennis";case 8:return "Climbing";case 9:return "Walking";
            case 10:return "Basketball";case 11:return "Football";case 12:return "Baseball";
            case 13:return "Volleyball";case 14:return "Cricket";case 15:return "Rugby";
            case 16:return "Hockey";case 17:return "Dance";case 18:return "Spinning";
            case 19:return "Yoga";case 20:return "Sit-ups";default:return "";
        }
    }
    private void decodeDuration(Workout w,byte[] d){
        // Both documented options require all 20 bytes. No extrapolation
        // from heart-rate sample count or truncated endpoint.
        if(d.length!=20){shortHeaders++;durationUnavailable++;return;}
        try{
            LocalDateTime end;
            if(epochDuration){
                long epoch=((long)u(d[13])<<24)|((long)u(d[14])<<16)|((long)u(d[15])<<8)|u(d[16]);
                if(epoch>Integer.MAX_VALUE){durationUnavailable++;return;}
                end=LocalDateTime.ofEpochSecond(epoch,0,java.time.ZoneOffset.ofHours(8));
            }else end=dateTime(d,13);
            long span=Duration.between(w.start,end).getSeconds();
            if(span<=0||span>86400||!end.isBefore(now.plusMinutes(11))){durationUnavailable++;return;}
            if(epochDuration){
                long reported=triple(d,17);
                if(reported<=0||reported>span){durationUnavailable++;return;}
                w.reportedDuration=reported;
            }
            w.spanSeconds=span;
        }catch(java.time.DateTimeException ex){durationUnavailable++;}
    }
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
                decodeDuration(w,d);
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
    static final class Review {
        final String start;final int mode;
        final Long spanSeconds,durationSeconds;
        final Integer steps,kcal,distanceMeters,jumps,avgHr,minHr,maxHr;
        Review(Workout w){
            start=w.start.format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss",Locale.ROOT));mode=w.mode;
            spanSeconds=w.spanSeconds;durationSeconds=w.reportedDuration;
            steps=w.steps==0xFFFFFF?null:w.steps;kcal=w.kcal==0xFFFF?null:w.kcal;
            distanceMeters=w.distanceMeters>=255000?null:w.distanceMeters;
            jumps=w.mode==3&&w.activityCount!=65535?w.activityCount:null;
            boolean valid=w.minHr>40&&w.maxHr<200&&w.minHr<=w.avgHr&&w.avgHr<=w.maxHr;
            avgHr=valid?w.avgHr:null;minHr=valid?w.minHr:null;maxHr=valid?w.maxHr:null;
        }
        String key(){return start+"|"+mode;}
    }
    java.util.List<Review> reviewable(){
        java.util.List<Review> result=new java.util.ArrayList<>();
        if(!complete()||duplicates!=0)return result;
        for(Workout w:finished.values())if(!w.start.isAfter(now)){
            Review r=new Review(w);
            if(r.steps!=null||r.kcal!=null||r.distanceMeters!=null||r.jumps!=null||r.avgHr!=null||r.spanSeconds!=null)result.add(r);
        }
        return result;
    }
    String brief(){return size()+" closed workout summaries · provisional";}
    private static String hr(int value){return value>40&&value<200?value+" bpm":"not available";}
    String diagnostics(){
        return "Announced session count: "+(announced<0?"not received":announced)+"\nWorkout headers: "+headerFrames+
            "\nSession end markers: "+endMarkers+"\nUnique closed sessions: "+size()+"\nRepeated count headers: "+duplicateCountFrames+
            "\nDuplicate sessions: "+duplicates+"\nConflicts: "+conflicts+"\nRejected/unclosed frames: "+(rejected+(active==null?0:1))+
            "\nOther sports frames: "+otherFrames+"\n20-byte header format: "+(epochDuration?"epoch + recorded duration":"calendar endpoints")+"\nShort workout headers: "+shortHeaders+"\nDuration unavailable: "+durationUnavailable+"\nCount/closure checks: "+(complete()?"passed":"incomplete/unverified");
    }
    String report(){
        StringBuilder s=new StringBuilder("Sports history · provisional\nWatch-announced workouts: ").append(announced<0?"not received":announced)
            .append("\nWorkout headers: ").append(headerFrames).append("\nSession end markers: ").append(endMarkers)
            .append("\nUnique closed sessions: ").append(size()).append("\nRepeated count headers: ").append(duplicateCountFrames)
            .append("\nDuplicate sessions: ").append(duplicates).append("\nConflicts: ").append(conflicts)
            .append("\nRejected/unclosed frames: ").append(rejected+(active==null?0:1)).append("\nOther sports frames (not decoded): ").append(otherFrames);
        for(Workout w:finished.values()){
            s.append("\n").append(w.start.toLocalDate()).append(" ").append(w.start.toLocalTime()).append(" · ");
            String name=activityName(w.mode);if(!name.isEmpty())s.append(name).append(" · ");s.append("activity code ").append(w.mode);
            if(w.spanSeconds!=null)s.append(" · clock span ").append(w.spanSeconds/60).append(" min ").append(w.spanSeconds%60).append(" sec");
            else s.append(" · duration not decoded");
            if(w.reportedDuration!=null)s.append(" · reported duration ").append(w.reportedDuration/60).append(" min ").append(w.reportedDuration%60).append(" sec");
            if(w.summary)s.append(String.format(Locale.ROOT," · %d steps · %d reported kcal · %.2f km · HR avg %s, min %s, max %s",w.steps,w.kcal,w.distanceMeters/1000.0,hr(w.avgHr),hr(w.minHr),hr(w.maxHr)));
            else s.append(" · summary missing");
            if(w.summary&&w.mode==3&&w.activityCount!=65535)s.append(" · ").append(w.activityCount).append(" reported jumps");
        }
        return s.append("\n").append(complete()?"Announced workout count and closed summaries agree; compare with your watch.":"Incomplete or unverified sports history.")
            .append("\nActivity labels follow the UTE protocol; workout values are watch estimates. No data saved or uploaded.").toString();
    }
}
