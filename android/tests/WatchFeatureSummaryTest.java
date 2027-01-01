package com.aesterisk.lifeexp;
public final class WatchFeatureSummaryTest {
    static void check(boolean condition){if(!condition)throw new AssertionError();}
    public static void main(String[] args){
        byte[] primary=new byte[20],secondary=new byte[20];
        check(WatchFeatureSummary.read(null,secondary)==null);
        check(WatchFeatureSummary.read(primary,new byte[19])==null);
        String empty=WatchFeatureSummary.read(primary,secondary).forTest("battery");
        check(empty.contains("Blood oxygen flag: not advertised"));
        check(empty.contains("Blood pressure flag: not advertised"));
        check(empty.contains("Mood/stress/fatigue flag: not advertised"));
        check(empty.contains("Body temperature sensor flag: not advertised"));
        check(empty.contains("REM sleep flag: not advertised"));
        check(empty.contains("Step history route: legacy"));
        primary[17]=0x10;primary[7]=0x48;primary[4]=0x20;primary[1]=8;secondary[19]=0x20;
        WatchFeatureSummary flags=WatchFeatureSummary.read(primary,secondary);
        String all=flags.forTest("battery");
        check(all.contains("Blood oxygen flag: advertised"));
        check(all.contains("Blood pressure flag: advertised"));
        check(all.contains("Mood/stress/fatigue flag: advertised"));
        check(all.contains("Body temperature sensor flag: advertised"));
        check(all.contains("REM sleep flag: advertised"));
        check(all.contains("Step history route: alternate bulk"));
        check(flags.forTest("breathing").isEmpty());
        check(!flags.forTest("oxygen").contains("Blood pressure"));
        primary[7]=0;secondary[19]=0;
        check(flags.forTest("oxygen").contains("advertised")); // derived snapshot, no mutable array
        UteReadProbe probe=new UteReadProbe(UteReadProbe.plan("battery",primary,secondary));
        probe.setFeatureSummary(flags);
        check(probe.diagnostics().contains(all)&&probe.report().contains(all));
        check(probe.plan.request.length==1&&(probe.plan.request[0]&255)==0xA2);
        check(!probe.diagnostics().contains("0x")&&!probe.diagnostics().contains("AB281"));
        System.out.println("PASS: named feature flags, conservative status and diagnostics privacy");
    }
}
