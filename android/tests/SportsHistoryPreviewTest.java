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
   System.out.println("PASS: sport count, headers, summary, marker, missing and duplicate sessions");
 }
}
