package com.aesterisk.lifeexp;
import java.io.File;
import java.nio.file.Files;
import org.json.JSONObject;
import org.json.JSONArray;
public final class WatchBatteryHistoryTest{
 static final String OWNER="11111111-1111-1111-1111-111111111111",OTHER="22222222-2222-2222-2222-222222222222";
 static final long T=1798884000000L,STEP=600000L;
 static void check(boolean b,String name){if(!b)throw new AssertionError(name);}
 static JSONArray rows(WatchBatteryHistory history)throws Exception{return new JSONObject(history.statusJson()).getJSONArray("samples");}
 static int lastSegment(WatchBatteryHistory h)throws Exception{JSONArray a=rows(h);return a.getJSONObject(a.length()-1).getInt("segment");}
 public static void main(String[] args)throws Exception{
  File root=Files.createTempDirectory("life-battery-test").toFile(),dir=new File(root,"history"),moved=new File(root,"moved");
  try{
   WatchBatteryHistory h=new WatchBatteryHistory(dir,OWNER);
   check(!h.record(-1,T,0)&&!h.record(101,T,0)&&!h.record(50,0,0),"reject invalid");
   check(h.record(100,T,1000)&&h.record(99,T+STEP,1000+STEP),"valid store");
   check(h.record(99,T+STEP,1000+STEP)&&rows(h).length()==2,"same observation no duplicate");
   check(!h.record(88,T+STEP,1000+STEP)&&rows(h).length()==2,"conflicting same instant not rewritten");
   check(new File(dir,"battery-history.json").isFile()&&!h.statusJson().contains(OWNER)&&!h.statusJson().contains("elapsed"),"generation and elapsed private");
   h=new WatchBatteryHistory(dir,OWNER);check(rows(h).length()==2&&lastSegment(h)==1,"restart retains readings");
   WatchBatteryHistory other=new WatchBatteryHistory(dir,OTHER);check(rows(other).length()==0&&!other.record(90,T+2*STEP,1000+2*STEP),"generation isolation");
   check(h.record(0,T+2*STEP,1000+2*STEP)&&rows(h).getJSONObject(2).getInt("percent")==0,"real zero");
   check(h.record(50,T+3*STEP,1000+3*STEP)&&lastSegment(h)==1,"increase not clock discontinuity");
   check(h.record(49,T+3*STEP-10000,1000+4*STEP)&&lastSegment(h)==2&&rows(h).length()==5,"rollback segment preserves previous observations");
   check(h.record(48,T+5*STEP,1000+5*STEP)&&lastSegment(h)==3,"wall vs monotonic discontinuity");
   long at=T+5*STEP+3*60*60*1000,elapsed=1000+5*STEP+3*60*60*1000;
   check(h.record(47,at,elapsed)&&lastSegment(h)==4,"long gap new segment");
   h=new WatchBatteryHistory(dir,OWNER);check(rows(h).length()==7&&lastSegment(h)==4,"restore segmented history");
   // Atomic failure: make directory path unwritable without altering its saved bytes.
   check(dir.renameTo(moved),"move durable copy");Files.write(dir.toPath(),new byte[]{1});
   check(!h.record(46,at+STEP,elapsed+STEP)&&rows(h).length()==7&&h.statusJson().contains("storage-error"),"failed write preserves prior");
   check(dir.delete()&&moved.renameTo(dir),"restore durable directory");
   check(new WatchBatteryHistory(dir,OWNER).statusJson().contains("ready"),"old durable file intact");
   check(h.record(46,at+STEP,elapsed+STEP)&&rows(h).length()==8,"retry recovers durable history");
   // Clock-aligned age pruning, then count bound in memory.
   check(h.record(45,at+STEP+WatchBatteryHistory.MAX_AGE+STEP,elapsed+STEP+WatchBatteryHistory.MAX_AGE+STEP),"aged observation");
   check(rows(h).length()==1,"30-day trustworthy age bound");
   WatchBatteryHistory memory=new WatchBatteryHistory(null,"");
   for(int i=0;i<WatchBatteryHistory.LIMIT+2;i++)check(memory.record(50,T+i*STEP,1000+i*STEP),"bounded sample");
   check(rows(memory).length()==WatchBatteryHistory.LIMIT,"count bound");
   WatchBatteryHistory.purge(dir);check(!new File(dir,"battery-history.json").exists(),"explicit purge");
   WatchAutoInbox.begin(dir,OWNER);WatchAutoInbox.recordBattery(80,T,1000);long revision=WatchAutoInbox.batteryHistoryRevision();
   WatchAutoInbox.started();check(new JSONObject(WatchAutoInbox.batteryHistoryJson()).getJSONArray("samples").length()==1,"cycle clears results not battery");
   WatchAutoInbox.disable();WatchAutoInbox.begin(dir,OWNER);check(new JSONObject(WatchAutoInbox.batteryHistoryJson()).getJSONArray("samples").length()==1&&WatchAutoInbox.batteryHistoryRevision()!=revision,"service restart");
   WatchAutoInbox.disable(dir);check(!new File(dir,"battery-history.json").exists()&&WatchAutoInbox.batteryHistoryJson().contains("unavailable"),"forget purges battery");
   UteReadProbe p=new UteReadProbe(UteReadProbe.plan("battery",new byte[20],new byte[20]));
   p.accept(new byte[]{(byte)0xA2,101});check(p.exactBattery<0,"invalid A2");
   p.accept(new byte[]{(byte)0xA2,80,1});check(p.exactBattery<0,"unverified longer shape not logged");
   p.accept(new byte[]{(byte)0xA2,0});check(p.exactBattery==0,"exact battery zero");
   System.out.println("PASS: exact battery acquisition, private bounded atomic log, restart/generation isolation, gaps/clock changes, write failure and purge");
  }finally{WatchAutoInbox.disable(dir);WatchBatteryHistory.purge(moved);moved.delete();dir.delete();root.delete();}
 }
}
