package android.content; import java.util.HashMap; public class SharedPreferences{
 private final HashMap<String,Object> values=new HashMap<>();
 public String getString(String k,String fallback){Object v=values.get(k);return v instanceof String?(String)v:fallback;}
 public boolean getBoolean(String k,boolean fallback){Object v=values.get(k);return v instanceof Boolean?(Boolean)v:fallback;}
 public Editor edit(){return new Editor();}
 public class Editor{private final HashMap<String,Object> pending=new HashMap<>();private boolean cleared;
 public Editor clear(){cleared=true;return this;}public Editor putString(String k,String v){pending.put(k,v);return this;}public Editor putBoolean(String k,boolean v){pending.put(k,v);return this;}
 public boolean commit(){if(cleared)values.clear();values.putAll(pending);return true;}}
}
