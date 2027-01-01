package com.aesterisk.lifeexp;
import java.time.LocalDateTime;
public final class VitalHistoryPreviewTest {
 static void check(boolean ok){if(!ok)throw new AssertionError();}
 static byte[] heart(int hour){byte[] d=new byte[18];d[0]=(byte)0xF7;d[1]=7;d[2]=(byte)235;d[3]=1;d[4]=1;d[5]=(byte)hour;for(int i=6;i<18;i++)d[i]=(byte)(60+i);return d;}
 static byte[] oxygen(int hour){byte[] d=new byte[20];d[0]=0x34;d[1]=(byte)0xFA;d[2]=7;d[3]=(byte)235;d[4]=1;d[5]=1;d[6]=(byte)hour;for(int i=8;i<20;i++)d[i]=97;return d;}
 static byte crc(byte[] d){int x=0;for(int i=2;i<d.length;i++)x^=d[i]&255;return (byte)x;}
 public static void main(String[] args){
  LocalDateTime now=LocalDateTime.of(2027,1,1,10,0);
  VitalHistoryPreview h=new VitalHistoryPreview("heart",5,now);byte[] f=heart(8);
  check(!h.accept(f));check(h.size()==12);h.accept(f);check(h.size()==12);
  h.accept(new byte[]{(byte)0xF7,7,7,7,7,7,7,7,7});h.accept(new byte[]{(byte)0xF7,5,7,7,7,7,7,7,7});
  check(h.report().contains("Separate hourly summary frames: 1"));check(h.report().contains("Separate resting summary frames: 1"));
  check(h.accept(new byte[]{(byte)0xF7,(byte)0xFD,0}));check(h.integrityVerified());
  check(h.report().contains("12 readings; min 66 bpm, max 77 bpm, mean 72 bpm"));
  check(h.report().contains("08:00"));check(h.report().contains("Duplicate samples: 12"));
  VitalHistoryPreview conflict=new VitalHistoryPreview("heart",10,now);conflict.accept(heart(8));f[6]=99;conflict.accept(f);
  conflict.accept(new byte[]{(byte)0xF7,(byte)0xFD});check(!conflict.integrityVerified());check(conflict.report().contains("Conflicting duplicate samples: 1"));
  VitalHistoryPreview midnight=new VitalHistoryPreview("heart",5,now);midnight.accept(heart(0));
  check(midnight.report().contains("2026-12-31: 11 readings"));check(midnight.report().contains("2027-01-01: 1 readings"));
  VitalHistoryPreview o=new VitalHistoryPreview("oxygen",10,now);byte[] ox=oxygen(8);ox[8]=0;ox[9]=105;ox[10]=(byte)255;
  check(!o.accept(ox));check(o.size()==9);check(o.accept(new byte[]{0x34,(byte)0xFA,(byte)0xFD,crc(ox)}));
  check(o.integrityVerified());check(o.report().contains("9 readings; min 97%, max 97%, mean 97%"));check(o.report().contains("Legacy XOR integrity check: matched"));
  VitalHistoryPreview bad=new VitalHistoryPreview("oxygen",5,now);bad.accept(ox);bad.accept(new byte[]{0x34,(byte)0xFA,(byte)0xFD,(byte)(crc(ox)^1)});
  check(!bad.integrityVerified());check(bad.report().contains("mismatch"));
  // The old full-frame XOR happened to agree for an even number of frames.
  VitalHistoryPreview odd=new VitalHistoryPreview("oxygen",10,now);odd.accept(oxygen(8));odd.accept(new byte[]{0x34,(byte)0xFA,(byte)0xFD,(byte)(crc(oxygen(8))^0x34^0xFA)});check(!odd.integrityVerified());
  VitalHistoryPreview even=new VitalHistoryPreview("oxygen",10,now);byte[] ox2=oxygen(9);even.accept(ox);even.accept(ox2);even.accept(new byte[]{0x34,(byte)0xFA,(byte)0xFD,(byte)(crc(ox)^crc(ox2))});check(even.integrityVerified());
  System.out.println("PASS: synthetic F7/34 FA history timestamps, deduplication, missing/invalid values and XOR");
 }
}
