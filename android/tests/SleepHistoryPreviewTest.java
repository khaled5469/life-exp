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
   String s=p.report();check(s.contains("2 valid sections, 0 rejected/incomplete; Deep: 60 min; Light: 15 min; reported sleep (excluding awake): 75 min"));
   check(p.diagnostics().contains("Header count mismatches: 1")&&p.diagnostics().contains("Structurally clean days: 0"));
   check(s.contains("2026-12-31: header count 0; no sleep sections returned (not zero sleep)"));
   SleepHistoryPreview bad=new SleepHistoryPreview(LocalDate.of(2027,1,1));bad.accept(b(0x32,1));bad.accept(b(0x31,1,7,235,2,30,0));
   bad.accept(b(0x31,1,7,235,1,1,1));bad.accept(b(0x32,23,99,7,0,0,60,1));bad.accept(b(0x31,1,7,235,1,1,1));
   check(bad.report().contains("Rejected packets: 2"));check(bad.report().contains("Duplicate headers: 1"));check(bad.report().contains("0 valid sections, 2 rejected/incomplete"));
   SleepHistoryPreview repeated=new SleepHistoryPreview(LocalDate.of(2027,1,1));
   repeated.accept(b(0x31,1,7,235,1,1,4));
   repeated.accept(b(0x32,23,30,1,0,0,60,23,30,1,0,0,60)); // crosses midnight and exact repeat
   repeated.accept(b(0x32,0,10,2,0,0,20,0,30,3,0,0,10,0,40,4,0,0,50)); // overlap then awake and REM
   repeated.accept(b(0x31,1,7,234,12,31,8)); // nonzero header with missing payload
   repeated.accept(b(0x31,2));
   String r=repeated.report(),d=repeated.diagnostics();
   check(r.contains("Deep: 60 min")&&r.contains("Awake: 10 min")&&r.contains("REM: 50 min")&&r.contains("excluding awake): 110 min"));
   check(r.contains("incomplete or uncertain")&&d.contains("Duplicate sections ignored: 1")&&d.contains("Overlapping sections omitted: 1")&&d.contains("Nonzero headers without section payload: 1")&&!d.contains("2027")&&!d.contains("60 min"));
   SleepHistoryPreview reason=new SleepHistoryPreview(LocalDate.of(2027,1,1));
   reason.accept(b(0x31,1,7,235,1,1,2));reason.accept(b(0x32,22,0,1,0,0,30,22,30,2,0,0,0));reason.accept(b(0x31,2));
   check(reason.diagnostics().contains("Zero-duration sections: 1")&&reason.diagnostics().contains("Structurally clean days: 0"));
   SleepHistoryPreview clean=new SleepHistoryPreview(LocalDate.of(2027,1,1));clean.accept(b(0x31,1,7,235,1,1,1));clean.accept(b(0x32,22,0,1,0,0,30));clean.accept(b(0x31,2));
   check(clean.diagnostics().contains("Structurally clean days: 1")&&!clean.diagnostics().contains("30 min"));
   // Structurally valid nights only: incomplete, future, missing and awake-only omitted.
   SleepHistoryPreview nights=new SleepHistoryPreview(LocalDate.of(2027,1,1));
   nights.accept(b(0x31,1,7,234,12,28,2));nights.accept(b(0x32,22,0,1,0,0,30,22,30,2,0,0,0));
   nights.accept(b(0x31,1,7,234,12,29,0));
   nights.accept(b(0x31,1,7,234,12,30,4));nights.accept(b(0x32,22,0,1,0,0,30,22,30,2,0,0,60,23,30,3,0,0,10,23,40,4,0,0,50));
   nights.accept(b(0x31,1,7,234,12,31,1));nights.accept(b(0x32,22,0,3,0,0,30));
   nights.accept(b(0x31,1,7,235,1,1,1));nights.accept(b(0x32,22,0,2,0,0,30));
   nights.accept(b(0x31,1,7,235,1,2,1));nights.accept(b(0x32,22,0,2,0,0,30));
   check(nights.reviewableDays().isEmpty());nights.accept(b(0x31,2));
   check(nights.reviewableDays().size()==2);
   int[] totals=nights.reviewableDays().get(LocalDate.of(2026,12,30));
   check(totals[1]==30&&totals[2]==60&&totals[3]==10&&totals[4]==50);
   totals[1]=999;check(nights.reviewableDays().get(LocalDate.of(2026,12,30))[1]==30);
   check(bad.reviewableDays().isEmpty()&&repeated.reviewableDays().isEmpty());
   System.out.println("PASS: sleep headers, fragmented section payload, missing and invalid data");
 }
}
