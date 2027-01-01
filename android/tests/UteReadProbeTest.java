package com.aesterisk.lifeexp;
public final class UteReadProbeTest {
  static void check(boolean ok){if(!ok)throw new AssertionError();}
  static void command(UteReadProbe.Plan p,int... a){check(p!=null&&p.request.length==a.length);for(int i=0;i<a.length;i++)check((p.request[i]&255)==a[i]);}
  public static void main(String[] args){
    byte[] a=new byte[20],b=new byte[20];
    command(UteReadProbe.plan("battery",a,b),0xA2);command(UteReadProbe.plan("firmware",a,b),0xA1);
    command(UteReadProbe.plan("heart",a,b),0xE6,0xFA);command(UteReadProbe.plan("sleep",a,b),0xB3,0xFA);
    command(UteReadProbe.plan("oxygen",a,b),0x34,0xFA);command(UteReadProbe.plan("pressure",a,b),0xC8,0xFA);command(UteReadProbe.plan("stress",a,b),0x44,0xFA);
    command(UteReadProbe.plan("breathing",a,b),0x3B,0xFA);command(UteReadProbe.plan("temperature",a,b),0x24,0xFA);command(UteReadProbe.plan("sports",a,b),0xFD,0xFA);
    check(!UteReadProbe.plan("sports",a,b).sportsEpochDuration);
    a[5]=4;check(UteReadProbe.plan("sports",a,b).sportsEpochDuration);command(UteReadProbe.plan("sports",a,b),0xFD,0xFA);
    a[5]=0;a[15]=0x40;a[8]=0x04;b[15]=0x10;command(UteReadProbe.plan("heart",a,b),0xF7,0xEA);command(UteReadProbe.plan("sleep",a,b),0x31,1);check(UteReadProbe.plan("sleep",a,b).dualNotify());check(!UteReadProbe.plan("heart",a,b).dualNotify());
    UteReadProbe.Plan o=UteReadProbe.plan("oxygen",a,b);check(o.bulk);command(o,0x34,0xEA);check(UteReadProbe.plan("breathing",a,b).bulk);
    b[15]=2;check(UteReadProbe.plan("sports",a,b)==null);b[19]=0x20;command(UteReadProbe.plan("sleep",a,b),0xEC,1);
    check(UteReadProbe.plan("battery",new byte[1],b)==null);check(UteReadProbe.plan("unknown",a,b)==null);
    UteReadProbe p=new UteReadProbe(UteReadProbe.plan("battery",a,b));check(!p.accept(new byte[]{(byte)0xB2,1}));check(p.accept(new byte[]{(byte)0xA2,75}));check(p.reading.equals("75%"));
    UteReadProbe h=new UteReadProbe(UteReadProbe.plan("heart",a,b));h.accept(new byte[]{(byte)0xF7,1,2,3});check(h.matches==1&&h.reading.isEmpty());
    byte[] features=new byte[20];features[8]=4;UteReadProbe sleep=new UteReadProbe(UteReadProbe.plan("sleep",features,new byte[20]));
    java.time.LocalDate today=java.time.LocalDate.now();
    check(!sleep.accept(new byte[]{0x31,1,(byte)(today.getYear()>>8),(byte)today.getYear(),(byte)today.getMonthValue(),(byte)today.getDayOfMonth(),1},false));
    check(!sleep.accept(new byte[]{0x32,0,0,1,0,0,30},true));
    check(sleep.accept(new byte[]{0x31,2},false));
    check(sleep.diagnostics().contains("Control notification packets: 2")&&sleep.diagnostics().contains("Bulk notification packets: 1"));
    UteReadProbe.Plan live=UteReadProbe.plan("live",new byte[20],new byte[20]);check(live.passive()&&live.dualNotify()&&live.request.length==0);
    UteReadProbe listener=new UteReadProbe(live);
    check(!listener.accept(new byte[]{(byte)0xE5,123,45,67},false));
    check(!listener.accept(new byte[]{(byte)0x34,98,99},true));
    check(!listener.accept(new byte[]{(byte)0x90,11,22,33},true));
    String diag=listener.diagnostics();check(diag.contains("E5 / 4 bytes: 1")&&diag.contains("34 / 3 bytes: 1")&&diag.contains("Other packets ignored: 1"));
    check(!diag.contains("123")&&!diag.contains("98")&&listener.reading.isEmpty()&&listener.vital==null&&listener.sleep==null&&listener.sports==null);
    System.out.println("PASS: vendor-verified read query routes and response validation");
  }
}
