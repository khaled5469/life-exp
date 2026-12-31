package com.aesterisk.lifeexp;
import java.time.LocalDate;
public final class LegacyStepProbeTest {
  static void check(boolean ok){if(!ok)throw new AssertionError();}
  static byte[] data(int type,int month,int day,int hour,int steps){return new byte[]{(byte)type,7,(byte)235,(byte)month,(byte)day,(byte)hour,(byte)(steps>>8),(byte)steps};}
  public static void main(String[] args){
    LegacyStepProbe p=new LegacyStepProbe(LocalDate.of(2027,1,1));
    byte[] query=LegacyStepProbe.request();check(query.length==2&&(query[0]&255)==0xB2&&(query[1]&255)==0xFA);
    check(!p.accept(data(0xB1,1,1,8,9)));check(p.count()==0);
    check(!p.accept(data(0xB2,1,1,8,1300)));check(!p.accept(data(0xB2,1,1,8,1300)));
    check(!p.accept(data(0xB2,1,1,8,1400)));check(!p.accept(data(0xB2,1,1,9,500)));
    check(!p.accept(data(0xB2,13,1,8,3)));check(!p.accept(data(0xB2,1,2,8,50)));check(!p.accept(data(0xB2,1,1,24,50)));
    check(p.count()==2);check(p.accept(new byte[]{(byte)0xB2,(byte)0xFD}));
    String result=p.summary();check(result.contains("1800 received steps (2 hours)"));check(result.contains("Conflicting duplicates: 1"));check(result.contains("Ignored duplicate hours: 2"));check(result.contains("Rejected B2 records: 3"));check(result.contains("Short B2 reply: B2 FD"));
    check(!p.reviewable());LegacyStepProbe clean=new LegacyStepProbe(LocalDate.of(2027,1,1));clean.accept(data(0xB2,1,1,8,100));check(!clean.reviewable());clean.accept(new byte[]{(byte)0xB2,(byte)0xFD,0x18});check(clean.reviewable());check(clean.records().size()==1);check(result.contains("No steps saved or uploaded."));System.out.println("PASS: Java legacy step probe fixture");
  }
}
