package com.aesterisk.lifeexp;
import android.bluetooth.*;import android.os.Handler;import java.time.LocalDate;import java.util.*;import org.json.JSONObject;
public final class WatchAutoSyncHarness{
 static void check(boolean ok){if(!ok)throw new AssertionError();}
 static UUID id(String s){return UUID.fromString("0000"+s+"-0000-1000-8000-00805f9b34fb");}
 static byte[] b(int... a){byte[] ret=new byte[a.length];for(int i=0;i<a.length;i++)ret[i]=(byte)a[i];return ret;}
 static BluetoothGattCharacteristic ch(BluetoothGattService s,String code,int props){BluetoothGattCharacteristic c=new BluetoothGattCharacteristic(id(code),props);s.chars.put(id(code),c);return c;}
 public static void main(String[] arg)throws Exception{
  Handler h=new Handler();int[] failure={0};WatchAutoSync sync=new WatchAutoSync(h,new Runnable(){public void run(){failure[0]++;}});
  BluetoothGatt g=new BluetoothGatt(),stale=new BluetoothGatt();BluetoothGattService ctrl=new BluetoothGattService(),bulk=new BluetoothGattService();g.services.put(id("55ff"),ctrl);g.services.put(id("56ff"),bulk);
  BluetoothGattCharacteristic w=ch(ctrl,"33f1",10),n=ch(ctrl,"33f2",16),f=ch(bulk,"34f1",2),bn=ch(bulk,"34f2",16);
  WatchAutoInbox.begin();sync.connected(g);check(sync.syncNow());check(!sync.syncNow());h.advance(1000);check(g.discoveries==1);
  sync.services(stale,0);check(g.operation.equals("discover"));sync.services(g,0);check(g.operation.startsWith("read:"));
  byte[] a=new byte[20],z=new byte[20];a[15]=0x40;a[8]=4;
  sync.readResult(g,w,a,0);sync.readResult(g,f,z,0);sync.descriptorResult(g,n.getDescriptor(id("2902")),0);sync.descriptorResult(g,bn.getDescriptor(id("2902")),0);h.advance(700);
  check(g.requests.size()==1&&(g.requests.get(0)[0]&255)==0xA2);
  sync.notification(g,n,b(0xA2,81));h.advance(900);check(g.requests.size()==1);check(new JSONObject(WatchAutoInbox.batteryHistoryJson()).getJSONArray("samples").length()==0); // wait for write ack
  sync.writeResult(g,w,0);check(new JSONObject(WatchAutoInbox.batteryHistoryJson()).getJSONArray("samples").getJSONObject(0).getInt("percent")==81);h.advance(800);check(g.requests.size()==2&&(g.requests.get(1)[0]&255)==0xA1);
  sync.writeResult(g,w,0);sync.notification(g,n,b(0xA1,65,66,67));h.advance(800);
  check(g.requests.size()==3&&(g.requests.get(2)[0]&255)==0xB2);
  sync.writeResult(g,w,0);LocalDate day=LocalDate.now().minusDays(1);
  sync.notification(g,n,b(0xB2,day.getYear()>>8,day.getYear(),day.getMonthValue(),day.getDayOfMonth(),8,0,100));sync.notification(g,n,b(0xB2,0xFD,0x18));
  h.advance(1999);check(WatchAutoInbox.get("steps").isEmpty());h.advance(1);check(!WatchAutoInbox.get("steps").isEmpty());h.advance(800);
  check(g.requests.size()==4&&(g.requests.get(3)[0]&255)==0xF7);
  sync.writeResult(g,w,0);h.advance(25000);h.advance(800);check(g.requests.size()==5&&(g.requests.get(4)[0]&255)==0x34);check(WatchAutoInbox.get("heart").isEmpty());
  sync.writeResult(g,w,0);sync.notification(g,n,b(0x34,0xFA,0xFD,0));h.advance(800);check(g.requests.size()==6&&(g.requests.get(5)[0]&255)==0x31);
  sync.writeResult(g,w,0);sync.notification(g,n,b(0x31,1,day.getYear()>>8,day.getYear(),day.getMonthValue(),day.getDayOfMonth(),1));sync.notification(g,bn,b(0x32,1,0,2,0,0,30));sync.notification(g,n,b(0x31,2));h.advance(800);check(!WatchAutoInbox.get("sleep").isEmpty());check(g.requests.size()==7&&(g.requests.get(6)[0]&255)==0xFD);
  sync.writeResult(g,w,0);sync.notification(g,n,b(0xFD,0xFA,0,0,0,0,0,0,0,0));h.advance(25000+800);check(g.requests.size()==7&&failure[0]==0);JSONObject status=new JSONObject(WatchAutoInbox.status());check(status.getString("state").equals("waiting"));
  JSONObject outcomes=status.getJSONObject("outcomes");check(outcomes.getString("battery").equals("received"));check(outcomes.getString("steps").equals("validated"));check(outcomes.getString("heart").equals("incomplete"));check(outcomes.getString("oxygen").equals("no-verified-data"));check(outcomes.getString("sleep").equals("validated"));
  check(sync.syncNow());check(g.discoveries==2);check(!sync.syncNow());check(new JSONObject(WatchAutoInbox.status()).getJSONObject("outcomes").length()==0);check(!WatchAutoInbox.get("steps").isEmpty());
  sync.stop();check(!sync.syncNow());h.advance(WatchAutoSync.INTERVAL_MS+1000);check(g.discoveries==2);WatchAutoInbox.disable();
  System.out.println("PASS simulated complete GATT cycle: ordered writes/ack, step quiet marker, heart timeout, dual-notify sleep, no stale callback, cancel recurring cycle");
 }
}
