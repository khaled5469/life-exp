package android.content; import java.util.HashMap; public class Intent{
 private String action;private final HashMap<String,String> values=new HashMap<>();
 public Intent(){}public Intent(String a){action=a;}public Intent(Context c,Class<?> type){}
 public Intent setAction(String a){action=a;return this;}public String getAction(){return action;}
 public Intent putExtra(String k,String v){values.put(k,v);return this;}public String getStringExtra(String k){return values.get(k);}
}
