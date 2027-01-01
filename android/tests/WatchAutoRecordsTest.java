package com.aesterisk.lifeexp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;
import org.json.JSONObject;
public final class WatchAutoRecordsTest {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    static byte[] b(int... v){byte[] a=new byte[v.length];for(int i=0;i<a.length;i++)a[i]=(byte)v[i];return a;}
    static byte[] step(LocalDate day,int hour,int count){return b(0xB2,day.getYear()>>8,day.getYear(),day.getMonthValue(),day.getDayOfMonth(),hour,count>>8,count);}
    static LegacyStepProbe steps(LocalDate day,int hour,int count){LegacyStepProbe p=new LegacyStepProbe(day);p.accept(step(day,hour,count));p.accept(b(0xB2,0xFD,0x18));return p;}
    public static void main(String[] args)throws Exception{
        LocalDate day=LocalDate.now().minusDays(1);LocalDateTime now=day.atTime(12,0);long at=1000;
        LegacyStepProbe one=steps(day,8,300);
        Map<String,JSONObject> rows=WatchAutoRecords.steps(one,now,at);
        check(rows.size()==1&&rows.values().iterator().next().getInt("steps")==300);
        check(WatchAutoRecords.steps(steps(day,13,500),now,at).isEmpty());
        check(WatchAutoRecords.steps(steps(day,8,65535),now,at).isEmpty());
        LegacyStepProbe incomplete=new LegacyStepProbe(day);incomplete.accept(step(day,8,100));
        check(WatchAutoRecords.steps(incomplete,now,at).isEmpty());
        byte[] a=new byte[20],z=new byte[20];a[15]=0x40;a[8]=4;
        UteReadProbe heart=new UteReadProbe(UteReadProbe.plan("heart",a,z));
        byte[] hf=new byte[18];hf[0]=(byte)0xF7;hf[1]=(byte)(day.getYear()>>8);hf[2]=(byte)day.getYear();hf[3]=(byte)day.getMonthValue();hf[4]=(byte)day.getDayOfMonth();hf[5]=8;
        for(int i=6;i<18;i++)hf[i]=70;
        heart.accept(hf);check(WatchAutoRecords.history(heart,now,at).isEmpty());heart.accept(b(0xF7,0xFD,0));check(WatchAutoRecords.history(heart,now,at).size()==12);
        UteReadProbe oxygen=new UteReadProbe(UteReadProbe.plan("oxygen",a,z));
        byte[] ox=new byte[20];ox[0]=0x34;ox[1]=(byte)0xFA;ox[2]=hf[1];ox[3]=hf[2];ox[4]=hf[3];ox[5]=hf[4];ox[6]=8;for(int i=8;i<20;i++)ox[i]=98;
        byte crc=VitalHistoryPreviewTest.crc(ox);
        oxygen.accept(ox);oxygen.accept(b(0x34,0xFA,0xFD,crc^1));check(WatchAutoRecords.history(oxygen,now,at).isEmpty());
        oxygen=new UteReadProbe(UteReadProbe.plan("oxygen",a,z));oxygen.accept(ox);oxygen.accept(b(0x34,0xFA,0xFD,crc));check(WatchAutoRecords.history(oxygen,now,at).size()==12);
        UteReadProbe sleep=new UteReadProbe(UteReadProbe.plan("sleep",a,z));sleep.accept(b(0x31,1,hf[1],hf[2],hf[3],hf[4],1));sleep.accept(b(0x32,1,0,2,0,0,30),true);
        check(WatchAutoRecords.history(sleep,now,at).isEmpty());sleep.accept(b(0x31,2));check(WatchAutoRecords.history(sleep,now,at).size()==1);
        UteReadProbe sports=new UteReadProbe(UteReadProbe.plan("sports",a,z));
        byte[] header=b(0xFD,0,0,4,0,12,hf[1],hf[2],hf[3],hf[4],8,0,0,hf[1],hf[2],hf[3],hf[4],8,30,0);
        sports.accept(SportsHistoryPreviewTest.count(1));sports.accept(header);sports.accept(SportsHistoryPreviewTest.summary());
        check(WatchAutoRecords.history(sports,now,at).isEmpty());sports.accept(SportsHistoryPreviewTest.end());check(WatchAutoRecords.history(sports,now,at).size()==1);
        WatchAutoInbox.disable();check(!WatchAutoInbox.offer("steps",rows,3));
        WatchAutoInbox.begin();check(WatchAutoInbox.offer("steps",rows,3));
        JSONObject first=new JSONObject(WatchAutoInbox.get("steps"));String token=first.getString("token");
        check(WatchAutoInbox.offer("steps",WatchAutoRecords.steps(steps(day,8,320),now,at+1),3));
        check(!WatchAutoInbox.ack("steps",token));JSONObject second=new JSONObject(WatchAutoInbox.get("steps"));
        check(second.getJSONArray("records").length()==1&&second.getJSONArray("records").getJSONObject(0).getInt("steps")==320);
        check(WatchAutoInbox.offer("steps",WatchAutoRecords.steps(steps(day,9,90),now,at+2),3));
        JSONObject third=new JSONObject(WatchAutoInbox.get("steps"));check(third.getJSONArray("records").length()==2);
        check(!WatchAutoInbox.offer("steps",WatchAutoRecords.steps(steps(day,10,100),now,at+3),2));
        check(WatchAutoInbox.ack("steps",third.getString("token")));check(WatchAutoInbox.get("steps").isEmpty());
        WatchAutoInbox.offer("steps",rows,3);WatchAutoInbox.disable();check(WatchAutoInbox.get("steps").isEmpty()&&!WatchAutoInbox.active());
        // Persist each real decoder's natural key through a fresh inbox session.
        java.io.File directory=java.nio.file.Files.createTempDirectory("watch-auto-all-types").toFile();
        String owner="33333333-3333-3333-3333-333333333333";
        try{
            WatchAutoInbox.begin(directory,owner);
            check(WatchAutoInbox.offer("steps",rows,2400));
            check(WatchAutoInbox.offer("heart",WatchAutoRecords.history(heart,now,at),15000));
            check(WatchAutoInbox.offer("oxygen",WatchAutoRecords.history(oxygen,now,at),15000));
            check(WatchAutoInbox.offer("sleep",WatchAutoRecords.history(sleep,now,at),92));
            check(WatchAutoInbox.offer("sports",WatchAutoRecords.history(sports,now,at),200));
            WatchAutoInbox.disable();WatchAutoInbox.begin(directory,owner);
            for(String type:WatchAutoSpool.TYPES)check(!WatchAutoInbox.get(type).isEmpty());
        }finally{WatchAutoInbox.disable(directory);directory.delete();}

        System.out.println("PASS: all supported history conversion, incomplete rejection, deduplicated pending data, token-safe acknowledgement and logout");
    }
}
