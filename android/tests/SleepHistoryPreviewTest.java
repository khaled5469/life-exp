package com.aesterisk.lifeexp;
import java.time.LocalDate;
public final class SleepHistoryPreviewTest {
 static void check(boolean ok){if(!ok)throw new AssertionError();}
 static byte[] b(int... values){byte[] a=new byte[values.length];for(int i=0;i<a.length;i++)a[i]=(byte)values[i];return a;}
 public static void main(String[] args){
   SleepHistoryPreview p=new SleepHistoryPreview(LocalDate.of(2027,1,1));
   p.accept(b(0x31,1,7,235,1,1,3));
   p.accept(b(0x32,23,0,1,0,0));p.accept(b(0x32,60,0,0,2,0,0,15));
   p.accept(b(0x31,1,7,234,12,31,0));
   check(p.accept(b(0x31,2)));check(p.ended());check(p.dayCount()==2);
   String s=p.report();check(s.contains("2 valid sections, 0 rejected/incomplete; state 1: 60 min; state 2: 15 min"));
   check(s.contains("2026-12-31: header count 0; no sleep sections returned (not zero sleep)"));
   SleepHistoryPreview bad=new SleepHistoryPreview(LocalDate.of(2027,1,1));bad.accept(b(0x32,1));bad.accept(b(0x31,1,7,235,2,30,0));
   bad.accept(b(0x31,1,7,235,1,1,1));bad.accept(b(0x32,23,99,7,0,0,60,1));bad.accept(b(0x31,1,7,235,1,1,1));
   check(bad.report().contains("Rejected packets: 2"));check(bad.report().contains("Duplicate headers: 1"));check(bad.report().contains("0 valid sections, 2 rejected/incomplete"));
   System.out.println("PASS: sleep headers, fragmented section payload, missing and invalid data");
 }
}
