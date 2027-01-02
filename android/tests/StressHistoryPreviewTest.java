package com.aesterisk.lifeexp;
import java.time.LocalDateTime;
import java.util.Arrays;
public final class StressHistoryPreviewTest {
    static void check(boolean ok,String label){if(!ok)throw new AssertionError(label);}
    static byte[] bytes(int... raw){byte[] b=new byte[raw.length];for(int i=0;i<raw.length;i++)b[i]=(byte)raw[i];return b;}
    static byte[] frame(){return bytes(0x44,0xFA,7,235,1,2,0,0,
        1,20,30, 0,0,42, 2,100,255, 255,55,70, 255,255,255, 3,101,101,
        2,1,0, 0,255,100, 1,30,1, 1,80,60, 2,60,80, 0,40,50);}
    static int crc(byte[]... frames){int x=0;for(byte[] f:frames)for(int i=2;i<f.length;i++)x^=f[i]&255;return x;}
    static byte[] end(int c){return bytes(0x44,0xFA,0xFD,c);}
    static LocalDateTime now=LocalDateTime.of(2027,1,2,10,0);
    public static void main(String[] args){
        byte[] a=new byte[20],b=new byte[20];
        check(UteReadProbe.plan("stress",a,b).stressInterval==10,"10 min capability");
        b[14]=4;
        check(UteReadProbe.plan("stress",a,b).stressInterval==5,"5 min list9 capability");
        b[14]=0;b[18]=2;
        check(UteReadProbe.plan("stress",a,b).stressInterval==10,"heart flag not stress cadence");
        check(UteReadProbe.plan("stress",a,null)==null,"no missing capability block");
        byte[] sample=frame();check(sample.length==44&&crc(sample)==0xBA,"independent XOR fixture");
        for(int interval:new int[]{5,10}){
            StressHistoryPreview p=new StressHistoryPreview(interval,now);
            check(!p.accept(sample)&&p.accept(end(0xBA)),"exact end");
            check(p.previewAllowed()&&!p.checksPassed(),"valid subset, invalid values incomplete");
            check(p.metrics[0].values.size()==9&&p.metrics[1].values.size()==8&&p.metrics[2].values.size()==8,"independent triplet counts");
            check(p.metrics[0].missing==2&&p.metrics[0].invalid==1&&p.metrics[1].missing==3&&p.metrics[1].invalid==1&&p.metrics[2].missing==3&&p.metrics[2].invalid==1,"missing and invalid independently");
            check(p.metrics[0].values.firstKey().equals(LocalDateTime.of(2027,1,1,interval==10?22:23,interval==10?10:5)),"midnight first timestamp");
            check(p.metrics[0].values.lastKey().equals(LocalDateTime.of(2027,1,2,0,0)),"midnight last timestamp");
            check(p.metrics[0].values.lastEntry().getValue()==0,"mood zero valid");
            check(p.report().contains("Latest Negative · 2027-01-02 00:00")&&p.report().contains("Latest 40 · 2027-01-02 00:00")&&p.report().contains("Peaceful"),"private evidence");
            check(!p.diagnostics().contains("2027-01-02")&&!p.diagnostics().contains("Latest Negative")&&!p.diagnostics().contains("Latest 40"),"diagnostics redacted by construction");
            check(!p.accept(sample)&&p.metrics[0].values.size()==9,"ignore post-end");
        }
        StressHistoryPreview conflict=new StressHistoryPreview(10,now);
        byte[] changed=sample.clone();changed[9]=21;
        conflict.accept(sample);conflict.accept(sample);conflict.accept(changed);conflict.accept(end(crc(sample,sample,changed)));
        check(conflict.previewAllowed()&&!conflict.checksPassed()&&conflict.metrics[1].conflict==1,"conflicting slot quarantined");
        check(conflict.metrics[1].values.size()==7&&conflict.metrics[0].values.size()==9&&conflict.metrics[1].duplicate>0,"independent duplicate quarantine");
        StressHistoryPreview checksum=new StressHistoryPreview(10,now);checksum.accept(sample);checksum.accept(end(0xBB));
        check(!checksum.previewAllowed()&&!checksum.report().contains("Latest 40")&&checksum.diagnostics().contains("mismatch"),"bad checksum withheld");
        StressHistoryPreview missingEnd=new StressHistoryPreview(10,now);missingEnd.accept(sample);
        check(!missingEnd.previewAllowed()&&!missingEnd.report().contains("Latest 40"),"missing end withheld");
        StressHistoryPreview unknown=new StressHistoryPreview(0,now);unknown.accept(sample);unknown.accept(end(0xBA));
        check(!unknown.previewAllowed()&&unknown.size()==0&&unknown.diagnostics().contains("Sample interval: unknown"),"unknown interval no inference");
        for(int mode=0;mode<4;mode++){
            byte[] bad=sample.clone();
            if(mode==0)bad[6]=24;else if(mode==1)bad[4]=13;else if(mode==2){bad[4]=2;bad[5]=30;}else bad=Arrays.copyOf(bad,43);
            StressHistoryPreview reject=new StressHistoryPreview(10,now);reject.accept(bad);reject.accept(end(crc(bad)));
            check(!reject.previewAllowed()&&reject.diagnostics().contains("Rejected history frames: 1"),"strict frame/header "+mode);
        }
        StressHistoryPreview future=new StressHistoryPreview(10,LocalDateTime.of(2027,1,1,23,55));
        future.accept(sample);future.accept(end(0xBA));
        check(future.previewAllowed()&&future.metrics[0].future==1&&future.metrics[1].future==1&&future.metrics[2].future==1,"individual future readings excluded");
        check(future.metrics[0].values.lastKey().isBefore(LocalDateTime.of(2027,1,2,0,0)),"no future preview");
        UteReadProbe probe=new UteReadProbe(UteReadProbe.plan("stress",new byte[20],new byte[20]),"",now);
        check(!probe.accept(sample,true)&&probe.accept(end(0xBA),false),"unchanged dual-notify command path");
        check(probe.diagnostics().contains("Legacy XOR integrity check: matched")&&probe.summaryReading().contains("provisional")&&!probe.summaryReading().contains("2027-01-02"),"probe summaries");
        System.out.println("PASS: exact 44 FA history framing, independent mood/stress/fatigue triplets, capability cadence, midnight, sentinel/conflict/CRC and private preview");
    }
}
