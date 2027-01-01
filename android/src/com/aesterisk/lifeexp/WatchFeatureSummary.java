package com.aesterisk.lifeexp;

/** Named UTE feature bits, not evidence that any health history exists.
 * The two 20-byte blocks are already read for the selected diagnostic route.
 * Keep only derived labels; never return the raw capability blocks.
 */
final class WatchFeatureSummary {
    private final int f1,f5,f6,f7,f8;
    private WatchFeatureSummary(byte[] primary,byte[] secondary){
        f1=read24(primary,17);f5=read24(primary,5);f6=read24(primary,2);
        f7=((primary[0]&255)<<8)|(primary[1]&255);
        f8=read24(secondary,17);
    }
    static WatchFeatureSummary read(byte[] primary,byte[] secondary){
        return primary==null||secondary==null||primary.length!=20||secondary.length!=20
            ?null:new WatchFeatureSummary(primary,secondary);
    }
    private static int read24(byte[] value,int offset){
        return ((value[offset]&255)<<16)|((value[offset+1]&255)<<8)|(value[offset+2]&255);
    }
    private static String flag(String name,int list,int mask){
        return name+" flag: "+((list&mask)!=0?"advertised":"not advertised");
    }
    String forTest(String id){
        String oxygen=flag("Blood oxygen",f5,0x40);
        String pressure=flag("Blood pressure",f1,0x100000);
        String stress=flag("Mood/stress/fatigue",f6,0x20);
        String temperature=flag("Body temperature sensor",f5,0x08);
        String rem=flag("REM sleep",f7,0x08);
        String steps="Step history route: "+((f8&0x20)!=0?"alternate bulk":"legacy");
        String precaution="Feature flags do not verify sensor accuracy, availability of history or successful sync.";
        switch(id){
            case "battery":return "Read-only UTE feature flags\n"+oxygen+"\n"+pressure+"\n"+stress+"\n"+temperature+"\n"+rem+"\n"+steps+"\n"+precaution;
            case "oxygen":return oxygen+"\n"+precaution;
            case "pressure":return pressure+"\n"+precaution;
            case "stress":return stress+"\n"+precaution;
            case "temperature":return temperature+"\n"+precaution;
            case "sleep":return rem+"\n"+precaution;
            default:return "";
        }
    }
}
