package android.os;
import java.util.*;
public class Handler{
 private final Map<Runnable,Long> jobs=new LinkedHashMap<>();long now;
 public boolean postDelayed(Runnable r,long ms){jobs.put(r,now+ms);return true;}
 public void removeCallbacks(Runnable r){jobs.remove(r);}
 public void advance(long ms){long end=now+ms;int guard=100;
 while(guard-->0){Runnable selected=null;long time=end+1;for(Map.Entry<Runnable,Long> e:jobs.entrySet())if(e.getValue()<time){selected=e.getKey();time=e.getValue();}
 if(selected==null||time>end)break;now=time;jobs.remove(selected);selected.run();}now=end;}
}
