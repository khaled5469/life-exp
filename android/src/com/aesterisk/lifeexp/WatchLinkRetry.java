package com.aesterisk.lifeexp;

/** Small deterministic reconnect budget; short link flaps do not reset it. */
final class WatchLinkRetry {
    static final long STABLE_MS=60000L;
    private static final long[] RETRIES={5000L,15000L,30000L};
    private int attempts;
    private long connectedAt=-1;
    void reset(){attempts=0;connectedAt=-1;}
    boolean retrying(){return attempts>0;}
    void connected(long monotonicMs){if(connectedAt<0)connectedAt=monotonicMs;}
    // Called only for an unplanned link loss; diagnostic pause resets separately.
    long nextDelay(long monotonicMs){
        if(connectedAt>=0&&monotonicMs-connectedAt>=STABLE_MS)attempts=0;
        connectedAt=-1;
        return attempts<RETRIES.length?RETRIES[attempts++]:-1;
    }
}
