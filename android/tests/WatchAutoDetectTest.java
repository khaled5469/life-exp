package com.aesterisk.lifeexp;
import java.util.Map;
public final class WatchAutoDetectTest{
 public static void main(String[] args){
  if(!WatchAutoDetect.matches(" Aolon   Watch GT6 Pro ")||!WatchAutoDetect.matches("AOLON GT6 PRO")||WatchAutoDetect.matches("GT6 Pro")||WatchAutoDetect.matches("Aolon Watch GT6 Pro Audio")||WatchAutoDetect.matches(null))throw new AssertionError("exact model");
  Map<String,String> m=WatchAutoDetect.candidates();
  WatchAutoDetect.add(m,"AA","Other","Other");if(!"none".equals(WatchAutoDetect.outcome(m.size())))throw new AssertionError();
  WatchAutoDetect.add(m,"AB","Aolon Watch GT6 Pro","one");WatchAutoDetect.add(m,"ab","Aolon GT6 Pro","one");
  if(!"detected".equals(WatchAutoDetect.outcome(m.size())))throw new AssertionError();
  WatchAutoDetect.add(m,"AC","Aolon Watch GT6 Pro","two");if(!"ambiguous".equals(WatchAutoDetect.outcome(m.size())))throw new AssertionError();
  System.out.println("PASS exact Aolon model, deduplicated address, zero/unique/ambiguous candidates");
 }
}
