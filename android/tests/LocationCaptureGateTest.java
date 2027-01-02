package com.aesterisk.lifeexp;
public final class LocationCaptureGateTest {
    private static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args){
        String a="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",b="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
        LocationCaptureGate g=new LocationCaptureGate();
        check(!g.begin(a,0,true));g.resume();check(!g.begin("bad",0,true));
        check(g.begin(a,100,false));check(g.phase()==LocationCaptureGate.Phase.PERMISSION);
        check(!g.begin(b,100,true));check(!g.start(101));check(g.pause()==null);
        check(g.permissionResult(true,200));check(!g.start(201));g.resume();check(g.start(202));
        check(g.accepts(a,203));check(!g.accepts(b,203));check(a.equals(g.pause()));check(!g.accepts(a,204));
        g.resume();check(g.begin(b,300,true));check(g.start(301));check(!g.accepts(b,30300));
        check(g.expired(30300));check(b.equals(g.clear()));check(!g.accepts(b,30301));
        check(g.begin(a,400,false));check(!g.permissionResult(false,401));check(a.equals(g.clear()));
        check(g.begin(b,500,false));check(!g.permissionResult(true,30500));check(b.equals(g.clear()));
        check(!g.permissionResult(true,30501));check(!g.begin(a,Long.MAX_VALUE,true));
        System.out.println("PASS foreground request, explicit token, permission/resume, cancellation, expiry and stale callback gate");
    }
}
