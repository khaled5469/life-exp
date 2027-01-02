package com.aesterisk.lifeexp;

/** A short-lived, user-started request. No Android dependency or persistence. */
final class LocationCaptureGate {
    static final long MAX_MS = 30000;
    enum Phase { IDLE, PERMISSION, READY, COLLECTING }
    private String token;
    private long expires;
    private Phase phase=Phase.IDLE;
    private boolean foreground;
    static boolean validToken(String value){return value!=null&&value.matches("[a-f0-9]{32}");}
    void resume(){foreground=true;}
    String pause(){
        foreground=false;
        return phase==Phase.COLLECTING?clear():null;
    }
    boolean begin(String value,long now,boolean allowed){
        if(!foreground||phase!=Phase.IDLE||!validToken(value)||now<0||now>Long.MAX_VALUE-MAX_MS)return false;
        token=value;expires=now+MAX_MS;phase=allowed?Phase.READY:Phase.PERMISSION;return true;
    }
    boolean matches(String value){return token!=null&&token.equals(value);}
    String token(){return token;}
    Phase phase(){return phase;}
    boolean expired(long now){return phase!=Phase.IDLE&&now>=expires;}
    boolean permissionResult(boolean allowed,long now){
        if(phase!=Phase.PERMISSION||expired(now)||!allowed)return false;
        phase=Phase.READY;return true;
    }
    boolean start(long now){
        if(!foreground||phase!=Phase.READY||expired(now))return false;
        phase=Phase.COLLECTING;return true;
    }
    boolean accepts(String value,long now){return foreground&&phase==Phase.COLLECTING&&matches(value)&&!expired(now);}
    String clear(){String old=token;token=null;expires=0;phase=Phase.IDLE;return old;}
}
