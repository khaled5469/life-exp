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
   byte[] ox=b(0x34,0xFA,7,235,1,1,11,0,97,97,97,97,97,97,97,97,97,97,97,97);int crc=0;for(int i=2;i<ox.length;i++)crc^=ox[i]&255;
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
   pressureOnly.accept(b(0xC7,0,0,117,76),false);
   pressureOnly.accept(b(0xC7,0,1,140,89),false);
   pressureOnly.accept(b(0xC7,0,0,0,0),false);
   pressureOnly.accept(b(0xC7,0,0,70,110),false);
   check(pressureOnly.livePreview().contains("117/76 mmHg")&&pressureOnly.diagnostics().contains("Verified-layout readings received: 1")&&!pressureOnly.diagnostics().contains("117")&&!pressureOnly.summaryReading().contains("117"));
   UteReadProbe stress=new UteReadProbe(live,"Stress");
   stress.accept(b(0x44,0x11),false); // start status
   stress.accept(b(0x44,0,1,63,42,0),false);
   stress.accept(b(0x44,0,1,0xFF,42,0),false);
   stress.accept(b(0x44,0,1,89,42,1),false); // failed end reason
   stress.accept(b(0x44,0xFA,0xFD,63),true); // history checksum not a reading
   check(stress.livePreview().contains("63")&&stress.diagnostics().contains("Verified-layout readings received: 1")&&!stress.diagnostics().contains("63")&&!stress.summaryReading().contains("63"));
   UteReadProbe.Plan stPlan=UteReadProbe.plan("stress",first,second);
   check(stPlan.dualNotify()&&stPlan.request.length==2);
   UteReadProbe stHistory=new UteReadProbe(stPlan);
   byte[] stFrame=b(0x44,0xFA,7,235,1,1,13,0,1,63,40);int stCrc=0;
   for(int i=2;i<stFrame.length;i++)stCrc^=stFrame[i]&255;
   check(!stHistory.accept(stFrame,true));
   check(stHistory.accept(b(0x44,0xFA,0xFD,stCrc),false));
   check(stHistory.diagnostics().contains("Rejected history frames: 1")&&!stHistory.diagnostics().contains("63")&&stHistory.completionReason().contains("Private values withheld"));
   UteReadProbe corrupt=new UteReadProbe(stPlan);
   corrupt.accept(stFrame,true);corrupt.accept(b(0x44,0xFA,0xFD,stCrc^1),false);
   check(!corrupt.stress.previewAllowed()&&corrupt.diagnostics().contains("Legacy XOR integrity check: mismatch"));
   UteReadProbe liveSteps=new UteReadProbe(live,"Steps (walk normally when safe)");
   LocalDateTime now=LocalDateTime.now();
   byte[] b1=b(0xB1,now.getYear()>>8,now.getYear(),now.getMonthValue(),now.getDayOfMonth(),now.getHour(),4,0xD2,0,0,0,0,0,0,0,0,0,0);
   check(!liveSteps.accept(b1,false));check(!liveSteps.accept(b1,false)); // snapshot repeated, not summed
   check(liveSteps.livePreview().contains("1234 steps")&&!liveSteps.diagnostics().contains("1234")&&!liveSteps.summaryReading().contains("1234"));
   check(liveSteps.livePreview().contains("not daily total"));
   byte[] changed=b1.clone();changed[7]=(byte)0xE0;
   liveSteps.accept(changed,false);check(liveSteps.livePreview().contains("1248 steps"));
   byte[] wrong=b1.clone();wrong[5]=24;liveSteps.accept(wrong,false);liveSteps.accept(changed,true);
   byte[] sentinel=b1.clone();sentinel[6]=(byte)255;sentinel[7]=(byte)255;liveSteps.accept(sentinel,false);
   byte[] old=b1.clone();LocalDate oldDate=now.toLocalDate().minusDays(2);old[1]=(byte)(oldDate.getYear()>>8);old[2]=(byte)oldDate.getYear();old[3]=(byte)oldDate.getMonthValue();old[4]=(byte)oldDate.getDayOfMonth();liveSteps.accept(old,false);
   check(liveSteps.livePreview().contains("1248 steps")&&liveSteps.diagnostics().contains("Verified-layout readings received: 3")&&!liveSteps.diagnostics().contains("1248"));
   UteReadProbe pEnd=new UteReadProbe(UteReadProbe.plan("pressure",first,second));
   check(!pEnd.accept(b(0xC8,0xFA,0),false));check(pEnd.accept(b(0xC8,0xFD,0xAB),false));
   check(pEnd.completionReason().contains("No verified pressure readings")&&pEnd.diagnostics().contains("History end marker: received")&&pEnd.diagnostics().contains("Device reading received: no")&&!pEnd.diagnostics().contains("AB"));
   WatchBatch batch=new WatchBatch();
   check(batch.finishCurrent("battery",battery.report(),battery.diagnostics()));check(batch.finishCurrent("firmware",firmware.report(),firmware.diagnostics()));batch.stop();
   check(batch.report().contains("73%")&&batch.report().contains("FWXY"));check(!batch.diagnostics().contains("73%")&&!batch.diagnostics().contains("FWXY")&&batch.diagnostics().contains("State: Stopped; partial results"));
   System.out.println("PASS: default structured reports exclude private values, dates, firmware text and raw marker bytes");
 }
}
