package com.aesterisk.lifeexp;
public final class WatchLinkRetryTest {
 static void check(boolean ok){if(!ok)throw new AssertionError();}
 public static void main(String[] args){
  WatchLinkRetry r=new WatchLinkRetry();
  check(!r.retrying());r.connected(100);check(r.nextDelay(200)==5000);
  r.connected(5200);check(r.nextDelay(5300)==15000);
  r.connected(20300);check(r.nextDelay(20400)==30000);
  r.connected(50400);check(r.nextDelay(50500)==-1);
  r.reset();check(!r.retrying());check(r.nextDelay(1000)==5000);
  r.connected(6000);r.connected(6100);check(r.nextDelay(66000)==5000);
  check(r.nextDelay(67000)==15000);check(r.nextDelay(68000)==30000);check(r.nextDelay(69000)==-1);
  r.reset();check(!r.retrying()&&r.nextDelay(1)==5000);
  System.out.println("PASS: bounded retry budget, short flaps, stable connection and explicit reset");
 }
}
