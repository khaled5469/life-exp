package com.aesterisk.lifeexp;
import java.time.LocalDateTime;
public final class SportsHistoryPreviewTest {
 static byte[] b(int... v){byte[] a=new byte[v.length];for(int i=0;i<a.length;i++)a[i]=(byte)v[i];return a;}
 static void check(boolean ok){if(!ok)throw new AssertionError();}
 static byte[] header(int day,int hour){return b(0xFD,0,0,4,0,12,7,235,1,day,hour,0,0,7,235,1,day,hour,30,0);}
 static byte[] summary(){return b(0xFD,0,1,0,3,232,0,5,0,150,2,25,91,115,70,0,0,221);}
 static byte[] count(int n){return b(0xFD,0xFA,0,0,0,0,0,0,0,n);}
 static byte[] end(){return b(0xFD,0xFD,0);}
 public static void main(String[] args){
   LocalDateTime now=LocalDateTime.of(2027,1,2,10,0);
   SportsHistoryPreview p=new SportsHistoryPreview(now);
   p.accept(count(1));p.accept(header(1,9));p.accept(summary());p.accept(b(0xFD,5,0,0));check(p.accept(end()));
   check(p.complete()&&p.size()==1);check(p.report().contains("clock span 30 min 0 sec · 1000 steps · 150 reported kcal · 2.25 km"));
   check(p.report().contains("HR avg 91 bpm, min 70 bpm, max 115 bpm"));check(p.report().contains("Other sports frames (not decoded): 1"));
   SportsHistoryPreview q=new SportsHistoryPreview(now);q.accept(count(2));q.accept(header(1,9));q.accept(summary());check(!q.accept(end()));check(!q.complete());q.accept(header(2,9));q.accept(summary());check(q.accept(end()));check(q.size()==2);
   SportsHistoryPreview r=new SportsHistoryPreview(now);r.accept(count(1));r.accept(header(1,9));check(!r.accept(end()));check(!r.complete()&&r.report().contains("summary missing"));
   SportsHistoryPreview s=new SportsHistoryPreview(now);s.accept(count(1));s.accept(header(32,9));s.accept(summary());s.accept(end());check(!s.complete()&&s.size()==0);
   SportsHistoryPreview t=new SportsHistoryPreview(now);t.accept(count(2));t.accept(header(1,9));t.accept(summary());t.accept(end());t.accept(header(1,9));t.accept(summary());t.accept(end());check(!t.complete()&&t.size()==1&&t.report().contains("Duplicate sessions: 1"));
   check("Jump rope".equals(SportsHistoryPreview.activityName(3))&&"Badminton".equals(SportsHistoryPreview.activityName(5))&&SportsHistoryPreview.activityName(254).isEmpty());
   byte[] shortHeader=java.util.Arrays.copyOf(header(1,9),18);shortHeader[3]=3;
   SportsHistoryPreview shortWorkout=new SportsHistoryPreview(now,true);shortWorkout.accept(count(1));shortWorkout.accept(shortHeader);shortWorkout.accept(summary());shortWorkout.accept(end());
   check(shortWorkout.complete()&&shortWorkout.report().contains("Jump rope · activity code 3 · duration not decoded")&&shortWorkout.report().contains("5 reported jumps"));
   check(shortWorkout.diagnostics().contains("Short workout headers: 1")&&shortWorkout.diagnostics().contains("Duration unavailable: 1")&&!shortWorkout.diagnostics().contains("Jump rope"));
   long epoch=LocalDateTime.of(2027,1,1,9,30).toEpochSecond(java.time.ZoneOffset.ofHours(8));
   byte[] full=header(1,9);full[3]=5;
   for(int i=0;i<4;i++)full[13+i]=(byte)(epoch>>(24-i*8));
   full[17]=0;full[18]=5;full[19]=(byte)220; // 1500 seconds, 25 minutes with 5 minute paused span.
   SportsHistoryPreview ep=new SportsHistoryPreview(now,true);ep.accept(count(1));ep.accept(full);ep.accept(summary());ep.accept(end());
   check(ep.report().contains("Badminton · activity code 5 · clock span 30 min 0 sec · reported duration 25 min 0 sec"));
   SportsHistoryPreview wrong=new SportsHistoryPreview(now,false);wrong.accept(count(1));wrong.accept(full);wrong.accept(summary());wrong.accept(end());
   check(wrong.report().contains("duration not decoded")&&!wrong.report().contains("reported duration 25"));
   full[18]=8;full[19]=0;SportsHistoryPreview invalid=new SportsHistoryPreview(now,true);invalid.accept(count(1));invalid.accept(full);invalid.accept(summary());invalid.accept(end());check(invalid.report().contains("duration not decoded"));
   check(shortWorkout.reviewable().size()==1);
   SportsHistoryPreview.Review reviewed=shortWorkout.reviewable().get(0);
   check(reviewed.start.equals("2027-01-01T09:00:00")&&reviewed.mode==3&&reviewed.durationSeconds==null&&reviewed.spanSeconds==null&&reviewed.jumps==5);
   check(ep.reviewable().get(0).durationSeconds==1500L&&ep.reviewable().get(0).spanSeconds==1800L);
   check(r.reviewable().isEmpty()&&t.reviewable().isEmpty());
   SportsHistoryPreview sentinel=new SportsHistoryPreview(now);sentinel.accept(count(1));sentinel.accept(shortHeader);
   byte[] missing=summary();for(int i=3;i<=9;i++)missing[i]=(byte)255;missing[10]=(byte)255;missing[12]=100;missing[13]=90;missing[14]=110;
   sentinel.accept(missing);sentinel.accept(end());check(sentinel.reviewable().isEmpty());
   System.out.println("PASS: sport count, headers, summary, marker, missing and duplicate sessions");
 }
}
