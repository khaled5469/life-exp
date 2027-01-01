package android.os; public class SystemClock{public static long elapsedRealtime(){return Handler.lastCreated==null?0:Handler.lastCreated.now;}}
