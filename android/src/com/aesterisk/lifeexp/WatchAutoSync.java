package com.aesterisk.lifeexp;

import android.bluetooth.*;
import android.os.Build;
import android.os.Handler;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;
import org.json.JSONObject;

/** One serialized read-only compatibility cycle on the existing foreground GATT.
 * No measurement initiation, configuration changes or speculative commands.
 * Unsupported routes are skipped rather than falling back to an unrelated protocol.
 */
final class WatchAutoSync {
    private static final UUID CONTROL=uuid("55ff"),BULK=uuid("56ff"),WRITE=uuid("33f1"),NOTIFY=uuid("33f2"),
        FEATURES=uuid("34f1"),BULK_NOTIFY=uuid("34f2"),CCCD=uuid("2902");
    static final long INTERVAL_MS=10*60*1000L;
    private static final String[] IDS={"battery","firmware","steps","heart","oxygen","sleep","sports"};
    private final Handler handler;
    private final Runnable broken;
    private BluetoothGatt link;
    private BluetoothGattCharacteristic write,notify,features,bulkNotify;
    private int phase,index;
    private long batteryObservedAt,batteryObservedElapsed;
    private byte[] first,second;
    private boolean writeAck,done;
    private LegacyStepProbe steps;
    private UteReadProbe probe;
    WatchAutoSync(Handler handler,Runnable broken){this.handler=handler;this.broken=broken;}
    private static UUID uuid(String n){return UUID.fromString("0000"+n+"-0000-1000-8000-00805f9b34fb");}
    private boolean valid(BluetoothGatt g){return g!=null&&g==link&&WatchAutoInbox.active();}
    void connected(BluetoothGatt g){stop();link=g;if(WatchAutoInbox.active())handler.postDelayed(start,1000);}
    /** Called on the GATT handler thread; never queue a second overlapping cycle. */
    boolean syncNow(){
        if(!valid(link)||phase!=0||!WatchAutoInbox.waiting())return false;
        handler.removeCallbacks(start);start.run();return true;
    }
    void stop(){handler.removeCallbacks(start);handler.removeCallbacks(deadline);handler.removeCallbacks(next);handler.removeCallbacks(stepQuiet);link=null;phase=0;steps=null;probe=null;first=null;second=null;}
    private final Runnable start=new Runnable(){@Override public void run(){
        if(!valid(link))return;
        index=0;phase=1;batteryObservedAt=0;batteryObservedElapsed=0;WatchAutoInbox.started();
        try{if(!link.discoverServices()){failSetup();return;}arm(18000);}
        catch(RuntimeException e){failSetup();}
    }};
    private void arm(long ms){handler.removeCallbacks(deadline);handler.postDelayed(deadline,ms);}
    private final Runnable deadline=new Runnable(){@Override public void run(){
        if(!valid(link))return;
        if(phase==6&&writeAck){finish(false);}
        else failSetup();
    }};
    private void failSetup(){WatchAutoInbox.state("retry");stop();broken.run();}
    void services(BluetoothGatt g,int status){
        if(!valid(g)||phase!=1)return;
        if(status!=BluetoothGatt.GATT_SUCCESS){failSetup();return;}
        BluetoothGattService c=g.getService(CONTROL),b=g.getService(BULK);
        write=c==null?null:c.getCharacteristic(WRITE);notify=c==null?null:c.getCharacteristic(NOTIFY);
        features=b==null?null:b.getCharacteristic(FEATURES);bulkNotify=b==null?null:b.getCharacteristic(BULK_NOTIFY);
        if(!property(write,BluetoothGattCharacteristic.PROPERTY_READ|BluetoothGattCharacteristic.PROPERTY_WRITE)||
            !property(features,BluetoothGattCharacteristic.PROPERTY_READ)||!canNotify(notify)){
            WatchAutoInbox.state("unsupported");handler.removeCallbacks(deadline);phase=0;return;
        }
        phase=2;read(write);
    }
    private static boolean property(BluetoothGattCharacteristic c,int mask){return c!=null&&(c.getProperties()&mask)==mask;}
    private static boolean canNotify(BluetoothGattCharacteristic c){return property(c,BluetoothGattCharacteristic.PROPERTY_NOTIFY)&&c.getDescriptor(CCCD)!=null;}
    private void read(BluetoothGattCharacteristic c){
        try{if(!link.readCharacteristic(c)){failSetup();return;}arm(10000);}
        catch(RuntimeException e){failSetup();}
    }
    void readResult(BluetoothGatt g,BluetoothGattCharacteristic ch,byte[] data,int status){
        if(!valid(g)||!((phase==2&&WRITE.equals(ch.getUuid()))||(phase==3&&FEATURES.equals(ch.getUuid()))))return;
        if(status!=BluetoothGatt.GATT_SUCCESS||data==null||data.length!=20){failSetup();return;}
        if(phase==2){first=data.clone();phase=3;read(features);return;}
        second=data.clone();phase=4;subscribe(notify);
    }
    private void subscribe(BluetoothGattCharacteristic ch){
        try{
            if(!link.setCharacteristicNotification(ch,true)){failSetup();return;}
            BluetoothGattDescriptor descriptor=ch.getDescriptor(CCCD);boolean started;
            if(Build.VERSION.SDK_INT>=33)started=link.writeDescriptor(descriptor,BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)==BluetoothGatt.GATT_SUCCESS;
            else{descriptor.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);started=link.writeDescriptor(descriptor);}
            if(!started){failSetup();return;}arm(10000);
        }catch(RuntimeException e){failSetup();}
    }
    void descriptorResult(BluetoothGatt g,BluetoothGattDescriptor d,int status){
        if(!valid(g)||!CCCD.equals(d.getUuid())||!((phase==4&&NOTIFY.equals(d.getCharacteristic().getUuid()))||
           (phase==5&&BULK_NOTIFY.equals(d.getCharacteristic().getUuid()))))return;
        if(status!=BluetoothGatt.GATT_SUCCESS){failSetup();return;}
        if(phase==4&&canNotify(bulkNotify)){phase=5;subscribe(bulkNotify);return;}
        handler.removeCallbacks(deadline);phase=7;handler.postDelayed(next,700);
    }
    private final Runnable next=new Runnable(){@Override public void run(){runNext();}};
    private void runNext(){
        if(!valid(link)||phase!=7)return;
        if(index>=IDS.length){
            WatchAutoInbox.completed();phase=0;handler.postDelayed(start,INTERVAL_MS);return;
        }
        String id=IDS[index];byte[] request;
        steps=null;probe=null;
        if("steps".equals(id)){
            if((second[19]&0x20)!=0){skip("Different step protocol; manual test required");return;}
            steps=new LegacyStepProbe(java.time.LocalDate.now());request=LegacyStepProbe.request();
        }else{
            UteReadProbe.Plan plan=UteReadProbe.plan(id,first,second);
            if(plan==null||plan.bulk||plan.passive()){skip("Different protocol; manual test required");return;}
            probe=new UteReadProbe(plan);probe.setFeatureSummary(WatchFeatureSummary.read(first,second));
            if(("heart".equals(id)||"oxygen".equals(id))&&probe.vital==null||
                "sleep".equals(id)&&(probe.sleep==null||!canNotify(bulkNotify))||
                "sports".equals(id)&&probe.sports==null){skip("History format not verified");return;}
            request=plan.request;
        }
        phase=6;writeAck=false;done=false;
        try{
            boolean sent;
            if(Build.VERSION.SDK_INT>=33)sent=link.writeCharacteristic(write,request,BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)==BluetoothGatt.GATT_SUCCESS;
            else{write.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);write.setValue(request);sent=link.writeCharacteristic(write);}
            if(!sent){failSetup();return;}arm(25000);
        }catch(RuntimeException e){failSetup();}
    }
    private void skip(String message){WatchAutoInbox.result(IDS[index],message,"route-unverified");advance();}
    void writeResult(BluetoothGatt g,BluetoothGattCharacteristic ch,int status){
        if(!valid(g)||phase!=6||!WRITE.equals(ch.getUuid()))return;
        if(status!=BluetoothGatt.GATT_SUCCESS){failSetup();return;}
        writeAck=true;if(done)finish(true);
    }
    private final Runnable stepQuiet=new Runnable(){@Override public void run(){if(valid(link)&&phase==6&&steps!=null){done=true;if(writeAck)finish(true);}}};
    void notification(BluetoothGatt g,BluetoothGattCharacteristic ch,byte[] data){
        if(!valid(g)||phase!=6||done||data==null||data.length==0)return;
        boolean bulk=BULK_NOTIFY.equals(ch.getUuid());if(!bulk&&!NOTIFY.equals(ch.getUuid()))return;
        if(steps!=null){
            if(bulk||(data[0]&255)!=0xB2)return;
            handler.removeCallbacks(stepQuiet);boolean marker=steps.accept(data);
            if(marker&&steps.reviewable())handler.postDelayed(stepQuiet,2000);
        }else if(probe!=null&&(!bulk||probe.plan.dualNotify())&&probe.accept(data,bulk)){
            if(probe.exactBattery>=0){batteryObservedAt=System.currentTimeMillis();batteryObservedElapsed=android.os.SystemClock.elapsedRealtime();}
            done=true;if(writeAck)finish(true);
        }
    }
    private void finish(boolean terminal){
        if(!valid(link)||phase!=6)return;
        String id=IDS[index];
        if(!terminal){WatchAutoInbox.result(id,"No complete response; nothing saved","incomplete");advance();return;}
        if("battery".equals(id)||"firmware".equals(id)){
            if("battery".equals(id)&&probe.exactBattery>=0&&batteryObservedAt>0)WatchAutoInbox.recordBattery(probe.exactBattery,batteryObservedAt,batteryObservedElapsed);
            WatchAutoInbox.result(id,probe.reading.isEmpty()?"No verified response":probe.reading,probe.reading.isEmpty()?"no-verified-data":"received");
        }else{
            long at=System.currentTimeMillis();LocalDateTime now=LocalDateTime.now();
            Map<String,JSONObject> rows=steps!=null?WatchAutoRecords.steps(steps,now,at):WatchAutoRecords.history(probe,now,at);
            int max="steps".equals(id)?2400:"sleep".equals(id)?92:"sports".equals(id)?200:15000;
            if(rows.isEmpty())WatchAutoInbox.result(id,"No verified records; nothing saved","no-verified-data");
            else if(WatchAutoInbox.offer(id,rows,max))WatchAutoInbox.result(id,rows.size()+" validated records received","validated");
        }
        advance();
    }
    private void advance(){handler.removeCallbacks(deadline);handler.removeCallbacks(stepQuiet);steps=null;probe=null;phase=7;index++;handler.postDelayed(next,800);}
}
