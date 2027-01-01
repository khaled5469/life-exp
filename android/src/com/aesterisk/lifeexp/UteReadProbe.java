package com.aesterisk.lifeexp;

import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/** A bounded, read-only-request compatibility probe. Only verified vendor query routes. */
final class UteReadProbe {
    static final class Plan {
        final String id,label;final byte[] request;final boolean bulk;final int[] prefixes;int interval=10;boolean sportsEpochDuration;
        Plan(String id,String label,boolean bulk,byte[] request,int... prefixes){this.id=id;this.label=label;this.bulk=bulk;this.request=request;this.prefixes=prefixes;}
        boolean passive(){return "live".equals(id)&&request.length==0;}
        boolean dualNotify(){return passive()||("sleep".equals(id)&&request.length>=2&&(request[0]&255)==0x31)||"stress".equals(id);}
        boolean accepts(int prefix){for(int p:prefixes)if(p==prefix)return true;return false;}
    }
    private static byte[] bytes(int... v){byte[] a=new byte[v.length];for(int i=0;i<v.length;i++)a[i]=(byte)v[i];return a;}
    private static int list(byte[] value,int offset){return ((value[offset]&255)<<16)|((value[offset+1]&255)<<8)|(value[offset+2]&255);}
    static Plan plan(String id,byte[] first,byte[] second){
        if(first==null||second==null||first.length!=20||second.length!=20)return null;
        int f2=list(first,14),f4=list(first,8),f5=list(first,5),f8=list(second,17),f9=list(second,14);
        boolean bulk=(f9&0x1000)!=0;int interval=(f8&0x200)!=0?5:10;
        switch(id){
            case "live":return new Plan(id,"Live watch notification test",false,new byte[0],0xE5,0xE6,0xF7,0x34,0xC7,0xC8,0x44,0x3B,0x24,0xB1,0xB2,0xFD,0x31,0x32);
            case "battery":return new Plan(id,"Battery",false,bytes(0xA2),0xA2);
            case "firmware":return new Plan(id,"Firmware version",false,bytes(0xA1),0xA1);
            case "heart":{int cmd=(f2&0x4000)!=0?0xF7:0xE6;Plan p=new Plan(id,"Heart rate history",false,bytes(cmd,bulk?0xEA:0xFA),cmd);p.interval=interval;return p;}
            case "oxygen":{Plan p=new Plan(id,"Blood oxygen history",bulk,bytes(0x34,bulk?0xEA:0xFA),0x34);p.interval=interval;return p;}
            case "pressure":return new Plan(id,"Blood pressure history",false,bytes(0xC8,0xFA),0xC8);
            case "sleep":return (f8&0x20)!=0?new Plan(id,"Sleep history",false,bytes(0xEC,1),0xEC):
                (f4&0x40000)!=0?new Plan(id,"Sleep history",false,bytes(0x31,1),0x31,0x32):new Plan(id,"Sleep history",false,bytes(0xB3,0xFA),0xB3);
            case "breathing":return new Plan(id,"Breathing history",bulk,bytes(0x3B,bulk?0xEA:0xFA),0x3B);
            case "stress":return new Plan(id,"Stress history",false,bytes(0x44,0xFA),0x44);
            case "temperature":return new Plan(id,"Temperature history",false,bytes(0x24,0xFA),0x24);
            // A distinct extended sport protocol also exists. Do not send a legacy
            // request when the actual hardware advertises that route.
            case "sports":{
                if((f9&0x200)!=0)return null;
                Plan p=new Plan(id,"Sports history",false,bytes(0xFD,0xFA),0xFD);
                p.sportsEpochDuration=(f5&0x40000)!=0;return p;
            }
            default:return null;
        }
    }
    static boolean known(String id){return plan(id,new byte[20],new byte[20])!=null;}
    static String label(String id){Plan p=plan(id,new byte[20],new byte[20]);return p==null?"Unknown function":p.label;}
    final Plan plan;private String featureSummary="";int matches,ignored,controlPackets,bulkPackets;String reading="";
    private final String liveMetric;private int liveValue=-1,liveValid;
    private java.time.LocalDateTime liveHour;private boolean pressureEnd,stressEnd,stressIntegrity;
    private int liveSecondary=-1,stressFrames,stressXor,stressRejected;
    final Map<String,Integer> shapes=new TreeMap<>();
    final VitalHistoryPreview vital;
    final SleepHistoryPreview sleep;
    final SportsHistoryPreview sports;
    UteReadProbe(Plan plan){this(plan,"");}
    UteReadProbe(Plan plan,String manualAction){
        this.plan=plan;
        liveMetric=plan.passive()&&"Heart rate".equals(manualAction)?"heart":plan.passive()&&"Blood oxygen".equals(manualAction)?"oxygen":plan.passive()&&manualAction.startsWith("Steps (")?"steps":plan.passive()&&"Blood pressure".equals(manualAction)?"pressure":plan.passive()&&"Stress".equals(manualAction)?"stress":"";
        // Only the actual GT6 Pro legacy routes independently verified in the SDK.
        boolean heart="heart".equals(plan.id)&&(plan.request[0]&255)==0xF7&&(plan.request[1]&255)==0xFA;
        boolean oxygen="oxygen".equals(plan.id)&&!plan.bulk&&(plan.request[1]&255)==0xFA;
        vital=heart||oxygen?new VitalHistoryPreview(plan.id,plan.interval,java.time.LocalDateTime.now()):null;
        sleep="sleep".equals(plan.id)&&(plan.request[0]&255)==0x31?new SleepHistoryPreview(java.time.LocalDate.now()):null;
        sports="sports".equals(plan.id)&&(plan.request[0]&255)==0xFD?new SportsHistoryPreview(java.time.LocalDateTime.now(),plan.sportsEpochDuration):null;
    }
    void setFeatureSummary(WatchFeatureSummary features){featureSummary=features==null?"":features.forTest(plan.id);}
    private String liveDiagnostics(){
        StringBuilder s=new StringBuilder("Passive observation only; no measurement command sent.")
           .append("\nControl notifications: ").append(controlPackets).append("\nBulk notifications: ").append(bulkPackets)
           .append("\nKnown UTE packet shapes (command family, length, count only):");
        if(shapes.isEmpty())s.append(" none");
        for(Map.Entry<String,Integer> e:shapes.entrySet())s.append("\n").append(e.getKey()).append(": ").append(e.getValue());
        return s.append("\nVerified-layout readings received: ").append(liveValid)
            .append("\nShared diagnostics contain counts only. No health records saved.").toString();
    }
    /** Exact four-byte control measurements only. Never interpret long F7/34
     * history/summary frames as live values. Do not clamp invalid sensor bytes. */
    private void acceptLive(byte[] data,boolean fromBulk){
        // The vendor has both control and bulk dispatch for 44. Only exact
        // successful measurement frames, never activation/status/stream packets.
        if("stress".equals(liveMetric)&&data.length==6&&(data[0]&255)==0x44&&(data[1]&255)==0&&(data[5]&255)==0){
            int score=data[3]&255;
            if(score>=1&&score<=100){liveValue=score;liveValid++;}
            return;
        }
        if(fromBulk)return;
        if("pressure".equals(liveMetric)&&data.length==5&&(data[0]&255)==0xC7&&(data[1]&255)==0&&(data[2]&255)==0){
            int systolic=data[3]&255,diastolic=data[4]&255;
            if(systolic>=50&&systolic<=250&&diastolic>=30&&diastolic<=150&&systolic>diastolic){liveValue=systolic;liveSecondary=diastolic;liveValid++;}
            return;
        }
        // Legacy B1 contains an hourly snapshot, not a daily total. Never add repeats.
        if("steps".equals(liveMetric)&&data.length==18&&(data[0]&255)==0xB1){
            try{
                int hour=data[5]&255,steps=((data[6]&255)<<8)|(data[7]&255);
                java.time.LocalDateTime stamp=java.time.LocalDateTime.of(((data[1]&255)<<8)|(data[2]&255),data[3]&255,data[4]&255,hour,0);
                java.time.LocalDateTime now=java.time.LocalDateTime.now().withMinute(0).withSecond(0).withNano(0);
                if(steps>0&&steps<65535&&!stamp.isAfter(now)&&!stamp.isBefore(now.minusHours(1))&&(liveHour==null||!stamp.isBefore(liveHour))){
                    liveHour=stamp;liveValue=steps;liveValid++;
                }
            }catch(java.time.DateTimeException ignored){}
            return;
        }
        if(data.length!=4||(data[2]&255)!=0)return;
        int family=data[0]&255,subtype=data[1]&255,value=data[3]&255;
        boolean hr="heart".equals(liveMetric)&&family==0xE5&&subtype==0&&value>=25&&value<=240;
        boolean ox="oxygen".equals(liveMetric)&&family==0x34&&(subtype==0||subtype==0x11)&&value>=70&&value<=100;
        if(hr||ox){liveValue=value;liveValid++;}
    }
    String livePreview(){
        if(liveValue<0)return "No verified-layout reading yet";
        if("pressure".equals(liveMetric))return "Watch-reported BP estimate (provisional): "+liveValue+"/"+liveSecondary+" mmHg";
        if("stress".equals(liveMetric))return "Watch-reported stress score (provisional): "+liveValue;
        if("steps".equals(liveMetric))return "Latest hourly snapshot: "+liveValue+" steps · "+liveHour.toLocalDate()+" "+String.format(Locale.ROOT,"%02d:00",liveHour.getHour())+" (provisional; not daily total)";
        return "Latest received (provisional): "+liveValue+("heart".equals(liveMetric)?" bpm":"%");
    }
    private String livePrivateReport(){
        return livePreview()+("steps".equals(liveMetric)?"\nCompare with the same hour in your activity history, not the watch face daily total.":"\nCompare with the same measurement on your watch.")+" Not for medical use. No measurement command sent or health records saved.";
    }
    String summaryReading(){
        if(plan.passive())return matches+" notifications · "+liveValid+" decoded readings";
        if(pressureEnd)return "History end received · readings not verified";
        if(stressEnd)return "Stress history end · "+(stressIntegrity?"integrity matched":"integrity unverified")+" · no decoded values";
        if(!reading.isEmpty())return reading;
        if(vital!=null&&vital.size()>0)return vital.brief()+" · "+(vital.integrityVerified()?"Protocol checks passed":"Protocol checks incomplete or unverified");
        if(sleep!=null&&sleep.dayCount()>0)return sleep.brief()+" · "+(sleep.ended()?"End received":"End not received");
        if(sports!=null&&sports.size()>0)return sports.brief()+" · "+(sports.complete()?"Count/closure checks passed":"Count/closure checks incomplete");
        return matches>0?matches+" matching packets · unverified values":"No verified response";
    }
    boolean accept(byte[] data){return accept(data,plan.bulk);}
    boolean accept(byte[] data,boolean fromBulk){
        if(data==null||data.length==0||!plan.accepts(data[0]&255)){ignored++;return false;}
        matches++;if(fromBulk)bulkPackets++;else controlPackets++;
        String shape=String.format(Locale.ROOT,"%02X / %d bytes",data[0]&255,data.length);
        if(shapes.size()<40||shapes.containsKey(shape))shapes.put(shape,shapes.getOrDefault(shape,0)+1);
        if(plan.passive()){acceptLive(data,fromBulk);return false;}
        // Vendor C8 FD marks the end of pressure history, not a measurement.
        if("pressure".equals(plan.id)&&!fromBulk&&(data.length==2||data.length==3)&&(data[1]&255)==0xFD){
            pressureEnd=true;return true;
        }
        if("stress".equals(plan.id)&&data.length>=2&&(data[1]&255)==0xFA){
            // The vendor XOR covers each legacy history frame from byte 2,
            // not the 44 FA prefix. End response carries a one-byte checksum.
            if(data.length==4&&(data[2]&255)==0xFD){
                stressEnd=true;stressIntegrity=stressRejected==0&&(data[3]&255)==stressXor;return true;
            }
            if(data.length>=11&&(data.length-8)%3==0){
                stressFrames++;
                for(int i=2;i<data.length;i++)stressXor^=data[i]&255;
            }else stressRejected++;
        }
        // Command/subcommand only, never raw sensor payload.
        if("sports".equals(plan.id)&&data.length>=2){
            String subtype=String.format(Locale.ROOT,"FD subtype %02X / %d bytes",data[1]&255,data.length);
            if(shapes.size()<40||shapes.containsKey(subtype))shapes.put(subtype,shapes.getOrDefault(subtype,0)+1);
        }
        if(vital!=null&&vital.accept(data))return true;
        if(sleep!=null&&sleep.accept(data))return true;
        if(sports!=null&&sports.accept(data))return true;
        if("battery".equals(plan.id)&&data.length>=2&&(data[1]&255)<=100){reading=(data[1]&255)+"%";return true;}
        if("firmware".equals(plan.id)&&data.length>=3&&data[1]!=1){
            StringBuilder value=new StringBuilder();
            for(int i=1;i<data.length&&value.length()<40;i++){int b=data[i]&255;if(b>=32&&b<=126)value.append((char)b);}
            String text=value.toString().trim();if(text.matches("[A-Za-z0-9._ -]{2,40}")){reading=text;return true;}
        }
        return false;
    }
    String completionReason(){
        if(pressureEnd)return "Pressure history end marker received. No verified pressure readings.";
        if(stressEnd)return "Stress history end marker received. "+(stressIntegrity?"Integrity check matched.":"Integrity check unverified.")+" No decoded stress readings.";
        return vital==null&&sleep==null&&sports==null?"Device reading received.":"History end marker received. Review provisional values.";
    }
    private String stressDiagnostics(){
        return "Stress history frames: "+stressFrames+"\nRejected history frames: "+stressRejected+
            "\nHistory end marker: "+(stressEnd?"received":"not received")+
            "\nLegacy XOR integrity check: "+(stressEnd?(stressIntegrity?"matched":"unverified"):"not checked")+
            "\nStress values decoded: 0";
    }
    /** Shareable counters only. Do not derive this by redacting the private report. */
    String diagnostics(){
        StringBuilder s=new StringBuilder("Function: ").append(plan.label)
            .append("\nChannel: ").append(plan.dualNotify()?"UTE control + bulk notifications":plan.bulk?"UTE bulk":"UTE control")
            .append("\nMatching packets: ").append(matches).append("\nOther packets ignored: ").append(ignored)
            .append("\nDevice reading received: ").append(reading.isEmpty()&&liveValid==0?"no":"yes");
        if(!featureSummary.isEmpty())s.append("\n").append(featureSummary);
        if(plan.passive())s.append("\n").append(liveDiagnostics());
        if("stress".equals(plan.id))s.append("\n").append(stressDiagnostics());
        if("pressure".equals(plan.id))s.append("\nHistory end marker: ").append(pressureEnd?"received":"not received").append("\nPressure values decoded: 0");
        if(vital!=null)s.append("\n").append(vital.diagnostics());
        if(sleep!=null)s.append("\nControl notification packets: ").append(controlPackets).append("\nBulk notification packets: ").append(bulkPackets).append("\n").append(sleep.diagnostics());
        if(sports!=null)s.append("\n").append(sports.diagnostics());
        return s.toString();
    }
    String report(){
        StringBuilder s=new StringBuilder("LIFE EXP watch function test\nFunction: ").append(plan.label).append("\nChannel: ").append(plan.dualNotify()?"UTE control + bulk notifications":plan.bulk?"UTE bulk":"UTE control")
            .append("\nMatching response packets: ").append(matches).append("\nOther packets ignored: ").append(ignored);
        if(!featureSummary.isEmpty())s.append("\n").append(featureSummary);
        if(!reading.isEmpty())s.append("\nProvisional reading: ").append(reading);
        if(plan.passive())s.append("\n").append(liveDiagnostics()).append("\n\n").append(livePrivateReport());else for(Map.Entry<String,Integer> e:shapes.entrySet())s.append("\n").append(e.getKey()).append(": ").append(e.getValue());
        if("stress".equals(plan.id))s.append("\n").append(stressDiagnostics());
        if("pressure".equals(plan.id))s.append("\nHistory end marker: ").append(pressureEnd?"received":"not received").append("\nNo pressure readings decoded. This is not evidence of zero readings or unsupported hardware.");
        if(vital!=null)s.append("\n\n").append(vital.report());
        if(sleep!=null)s.append("\nControl notification packets: ").append(controlPackets).append("\nBulk notification packets: ").append(bulkPackets).append("\n\n").append(sleep.report());
        if(sports!=null)s.append("\n\n").append(sports.report());
        return s.append("\nPacket counts do not verify health values or completeness. No health data saved or uploaded.").toString();
    }
}
