package com.aesterisk.lifeexp;
import java.time.LocalDate;
import java.time.LocalDateTime;
public final class SafeWatchDiagnosticsTest {
 static void check(boolean ok){if(!ok)throw new AssertionError();}
 static byte[] b(int... values){byte[] d=new byte[values.length];for(int i=0;i<d.length;i++)d[i]=(byte)values[i];return d;}
 public static void main(String[] args){
   byte[] first=new byte[20],second=new byte[20];first[15]=0x40;first[8]=4;
   UteReadProbe battery=new UteReadProbe(UteReadProbe.plan("battery",first,second));
   battery.accept(b(0xA2,73));check(battery.report().contains("73%"));check(!battery.diagnostics().contains("73")&&battery.diagnostics().contains("Matching packets: 1"));
   UteReadProbe firmware=new UteReadProbe(UteReadProbe.plan("firmware",first,second));
   firmware.accept(b(0xA1,70,87,88,89));check(firmware.report().contains("FWXY"));check(!firmware.diagnostics().contains("FWXY"));
   VitalHistoryPreview heart=new VitalHistoryPreview("heart",10,LocalDateTime.of(2027,1,1,12,0));
   heart.accept(b(0xF7,7,235,1,1,11,101,101,101,101,101,101,101,101,101,101,101,101));
   heart.accept(b(0xF7,0xFD,0));check(heart.report().contains("101 bpm")&&heart.report().contains("2027-01-01"));
   check(!heart.diagnostics().contains("101")&&!heart.diagnostics().contains("2027")&&heart.diagnostics().contains("Valid samples: 12"));
   VitalHistoryPreview oxygen=new VitalHistoryPreview("oxygen",10,LocalDateTime.of(2027,1,1,12,0));
   byte[] ox=b(0x34,0xFA,7,235,1,1,11,0,97,97,97,97,97,97,97,97,97,97,97,97);int crc=0;for(byte x:ox)crc^=x&255;
   oxygen.accept(ox);oxygen.accept(b(0x34,0xFA,0xFD,crc));
   check(oxygen.report().contains("97%")&&!oxygen.diagnostics().contains("97%")&&oxygen.diagnostics().contains("Integrity check: matched"));
   LegacyStepProbe steps=new LegacyStepProbe(LocalDate.of(2027,1,1));steps.accept(b(0xB2,7,235,1,1,10,0x04,0xD2));steps.accept(b(0xB2,0xFD,0xAB));
   check(steps.summary().contains("1234 received steps"));check(!steps.diagnostics().contains("1234")&&!steps.diagnostics().contains("2027")&&!steps.diagnostics().contains("AB")&&steps.diagnostics().contains("Recognized end marker: yes"));
   SleepHistoryPreview sleep=new SleepHistoryPreview(LocalDate.of(2027,1,1));sleep.accept(b(0x31,1,7,235,1,1,1));sleep.accept(b(0x32,8,0,1,0,0,45));sleep.accept(b(0x31,2));
   check(sleep.report().contains("45 min"));check(!sleep.diagnostics().contains("45")&&!sleep.diagnostics().contains("2027")&&sleep.diagnostics().contains("Section packets: 1"));
   SportsHistoryPreview sports=new SportsHistoryPreview(LocalDateTime.of(2027,1,1,12,0));
   sports.accept(b(0xFD,0xFA,0,0,0,0,0,0,0,1));sports.accept(b(0xFD,0,0,4,0,10,7,235,1,1,9,0,0,7,235,1,1,9,30,0));
   sports.accept(b(0xFD,0,1,0,3,232,0,5,0,150,2,25,91,115,70,0,0,221));sports.accept(b(0xFD,0xFD,0));
   check(sports.report().contains("150 reported kcal")&&sports.report().contains("2.25 km"));check(!sports.diagnostics().contains("150")&&!sports.diagnostics().contains("2.25")&&!sports.diagnostics().contains("2027")&&!sports.diagnostics().contains("91 bpm")&&sports.diagnostics().contains("Count/closure checks: passed"));
   UteReadProbe.Plan live=UteReadProbe.plan("live",first,second);
   UteReadProbe liveHeart=new UteReadProbe(live,"Heart rate");
   check(!liveHeart.accept(b(0xE5,0,0,83),false));
   liveHeart.accept(b(0xE5,0,1,120),false); // invalid status
   liveHeart.accept(b(0xE5,0,0,140),true); // wrong channel
   liveHeart.accept(b(0x34,0,0,97),false); // unrelated metric
   liveHeart.accept(b(0xE5,0,0,255),false); // sentinel
   liveHeart.accept(b(0xF7,3,7,235,1,1,12,0,70,90,110),false); // summary
   check(liveHeart.livePreview().contains("83 bpm")&&liveHeart.report().contains("83 bpm"));
   check(liveHeart.diagnostics().contains("Verified-layout readings received: 1")&&!liveHeart.diagnostics().contains("83")&&!liveHeart.summaryReading().contains("83"));
   UteReadProbe liveOxygen=new UteReadProbe(live,"Blood oxygen");
   check(!liveOxygen.accept(b(0x34,0x11),false)); // status
   check(!liveOxygen.accept(b(0x34,0,0,97),false));
   liveOxygen.accept(b(0x34,0x11,0,98),false);
   liveOxygen.accept(b(0x34,0,0,101),false); // do not clamp
   liveOxygen.accept(b(0x34,0,1,96),false);
   liveOxygen.accept(b(0x34,0xFA,0,90),false); // end/history not live
   check(liveOxygen.livePreview().contains("98%")&&liveOxygen.diagnostics().contains("Verified-layout readings received: 2")&&!liveOxygen.diagnostics().contains("98"));
   UteReadProbe pressureOnly=new UteReadProbe(live,"Blood pressure");
   pressureOnly.accept(b(0xE5,0,0,83),false);
   check(pressureOnly.livePreview().contains("No verified-layout reading")&&pressureOnly.diagnostics().contains("Verified-layout readings received: 0"));
   WatchBatch batch=new WatchBatch();
   check(batch.finishCurrent("battery",battery.report(),battery.diagnostics()));check(batch.finishCurrent("firmware",firmware.report(),firmware.diagnostics()));batch.stop();
   check(batch.report().contains("73%")&&batch.report().contains("FWXY"));check(!batch.diagnostics().contains("73%")&&!batch.diagnostics().contains("FWXY")&&batch.diagnostics().contains("State: Stopped; partial results"));
   System.out.println("PASS: default structured reports exclude private values, dates, firmware text and raw marker bytes");
 }
}
