package com.aesterisk.lifeexp;
public final class WatchBatchTest {
  static void check(boolean ok){if(!ok)throw new AssertionError();}
  public static void main(String[] args){
    WatchBatch b=new WatchBatch();String[] expected={"battery","firmware","heart","oxygen","pressure","sleep","breathing","stress","temperature","sports"};
    check(b.total()==expected.length);check(!b.finishCurrent("sports","unexpected","safe"));
    for(String id:expected){check(id.equals(b.current()));check(b.finishCurrent(id,"Fixture personal 2027-01-01 "+id,"Function "+id+"; counts only"));check(!b.finishCurrent(id,"duplicate","safe"));}
    check(b.current()==null&&b.completed()==10);
    check(b.report().contains("Tests finished: 10 / 10"));check(b.report().contains("State: Completed"));
    check(b.diagnostics().contains("counts only")&&!b.diagnostics().contains("2027-01-01")&&!b.diagnostics().contains("personal"));
    WatchBatch stopped=new WatchBatch();check(stopped.finishCurrent("battery","personal 73%","count 1"));stopped.stop();
    check(stopped.current()==null);check(!stopped.finishCurrent("firmware","late","safe"));
    check(stopped.report().contains("Tests finished: 1 / 10")&&stopped.report().contains("Stopped; partial results"));
    check(stopped.diagnostics().contains("count 1")&&!stopped.diagnostics().contains("73%"));
    System.out.println("PASS: ten ordered watch queries, reject duplicates/out-of-order callbacks, stop with partial report");
  }
}
