package com.aesterisk.lifeexp;
public final class WatchDiscoveryCatalogTest{
 static void check(boolean ok,String label){if(!ok)throw new AssertionError(label);}
 public static void main(String[] args){
  WatchDiscoveryCatalog rows=new WatchDiscoveryCatalog();
  String key="AA:BB:CC:DD:EE:00";
  String known=rows.add(key,"Aolon Watch GT6 Pro","Connected LE");
  check(known.contains("Aolon driver candidate")&&!known.contains(key),"recognized candidate, no address");
  check(rows.add(key.toLowerCase(),"Aolon GT6 Pro","Nearby BLE")==null,"case-normalized dedup");
  String unsupported=rows.add("AA:BB:CC:DD:EE:01","Galaxy Watch","Nearby BLE");
  check(unsupported.contains("discovery only")&&!unsupported.contains("AA:BB"),"unknown driver");
  check(rows.add("AA:BB:CC:DD:EE:02","AA:BB:CC:DD:EE:02","Nearby BLE").startsWith("Unnamed BLE device"),"address name redacted");
  check(rows.add("AA:BB:CC:DD:EE:03","\n\u202e","Nearby BLE").startsWith("Unnamed BLE device"),"control names");
  for(int i=4;i<WatchDiscoveryCatalog.LIMIT;i++)check(rows.add("device-"+i,"Unknown "+i,"Nearby BLE")!=null,"capacity");
  check(rows.size()==50&&rows.add("extra","Other","Nearby BLE")==null,"bounded");
  rows.clear();check(rows.size()==0&&rows.add(key,null,"Nearby BLE").startsWith("Unnamed BLE device"),"clear");
  System.out.println("PASS discovery catalog: exact driver hints, redacted addresses, dedup, bounded listing and clear");
 }
}
