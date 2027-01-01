package com.aesterisk.lifeexp;
public final class WatchBatchTest {
  static void check(boolean ok){if(!ok)throw new AssertionError();}
  public static void main(String[] args){
    WatchBatch b=new WatchBatch();String[] expected={"battery","firmware","heart","oxygen","pressure","sleep","breathing","stress","temperature","sports"};
    check(b.total()==expected.length);check(!b.finishCurrent("sports","unexpected"));
    for(String id:expected){check(id.equals(b.current()));check(b.finishCurrent(id,"Fixture "+id));check(!b.finishCurrent(id,"duplicate"));}
    check(b.current()==null&&b.completed()==10);
    check(b.report().contains("Tests finished: 10 / 10"));check(b.report().contains("State: Completed"));
    WatchBatch stopped=new WatchBatch();check(stopped.finishCurrent("battery","ok"));stopped.stop();
    check(stopped.current()==null);check(!stopped.finishCurrent("firmware","late"));
    check(stopped.report().contains("Tests finished: 1 / 10")&&stopped.report().contains("Stopped; partial results"));
    System.out.println("PASS: ten ordered watch queries, reject duplicates/out-of-order callbacks, stop with partial report");
  }
}
