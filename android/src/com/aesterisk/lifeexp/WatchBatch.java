package com.aesterisk.lifeexp;

/** One explicit user-approved run, with exactly one query active at a time. */
final class WatchBatch {
    private static final String[] IDS={"battery","firmware","heart","oxygen","pressure","sleep","breathing","stress","temperature","sports"};
    private final StringBuilder reports=new StringBuilder(),diagnostics=new StringBuilder();
    private int completed;
    private boolean stopped;
    String current(){return stopped||completed>=IDS.length?null:IDS[completed];}
    int total(){return IDS.length;}
    int completed(){return completed;}
    boolean finishCurrent(String id,String report,String safe){
        String expected=current();if(expected==null||!expected.equals(id))return false;
        reports.append("\n\n--- Test ").append(completed+1).append(" of ").append(total()).append(" ---\n").append(report);
        diagnostics.append("\n\n--- Test ").append(completed+1).append(" of ").append(total()).append(" ---\n").append(safe);
        completed++;return true;
    }
    void stop(){stopped=true;}
    String diagnostics(){
        return "LIFE EXP combined watch diagnostics\nTests finished: "+completed+" / "+total()+
            "\nState: "+(stopped?"Stopped; partial results":completed==total()?"Completed":"In progress")+diagnostics;
    }
    String report(){
        return "LIFE EXP combined watch compatibility report\nTests finished: "+completed+" / "+total()+
            "\nState: "+(stopped?"Stopped; partial results":completed==total()?"Completed":"In progress")+
            "\nOne test at a time; no health records saved or uploaded. No device address included."+reports;
    }
}
