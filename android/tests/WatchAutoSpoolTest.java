package com.aesterisk.lifeexp;
import java.io.File;
import java.nio.file.Files;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONObject;
public final class WatchAutoSpoolTest {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    static final String OWNER="11111111-1111-1111-1111-111111111111",OTHER="22222222-2222-2222-2222-222222222222";
    static final String KEY="2027-01-01T08";
    static Map<String,JSONObject> steps(int count)throws Exception{
        Map<String,JSONObject> rows=new LinkedHashMap<>();
        rows.put(KEY,new JSONObject().put("source","ute-watch").put("date","2027-01-01").put("hour",8).put("steps",count).put("observedAt",100));
        return rows;
    }
    public static void main(String[] args)throws Exception{
        File dir=Files.createTempDirectory("life-watch-spool-test").toFile();
        try{
            WatchAutoInbox.begin(dir,OWNER);
            check(WatchAutoInbox.offer("steps",steps(310),2400));
            JSONObject p=new JSONObject(WatchAutoInbox.get("steps"));
            String token=p.getString("token");
            check(new File(dir,"steps.json").isFile());
            // A process restart clears memory, not the durable pending file.
            WatchAutoInbox.disable();
            WatchAutoInbox.begin(dir,OWNER);
            check(new JSONObject(WatchAutoInbox.get("steps")).getString("token").equals(token));
            check(WatchAutoInbox.offer("steps",steps(320),2400));
            check(!WatchAutoInbox.ack("steps",token));
            String newer=new JSONObject(WatchAutoInbox.get("steps")).getString("token");
            check(!token.equals(newer));
            WatchAutoInbox.disable();WatchAutoInbox.begin(dir,OTHER);
            check(WatchAutoInbox.get("steps").isEmpty());
            WatchAutoInbox.disable();WatchAutoInbox.begin(dir,OWNER);
            check(new JSONObject(WatchAutoInbox.get("steps")).getJSONArray("records").getJSONObject(0).getInt("steps")==320);
            check(WatchAutoInbox.ack("steps",newer));
            check(!new File(dir,"steps.json").exists());
            WatchAutoInbox.disable();WatchAutoInbox.begin(dir,OWNER);
            check(WatchAutoInbox.get("steps").isEmpty());
            check(WatchAutoInbox.offer("steps",steps(330),2400));
            File file=new File(dir,"steps.json");
            java.nio.file.Files.write(file.toPath(),"{broken".getBytes(java.nio.charset.StandardCharsets.UTF_8));
            WatchAutoInbox.disable();WatchAutoInbox.begin(dir,OWNER);
            check(WatchAutoInbox.get("steps").isEmpty());check(WatchAutoInbox.status().contains("could not be restored"));
            check(WatchAutoInbox.offer("steps",steps(340),2400));
            WatchAutoInbox.disable(dir);check(!file.exists());
            WatchAutoInbox.begin(dir,OWNER);check(WatchAutoInbox.get("steps").isEmpty());
            // File in place of the directory forces durable commit failure.
            File blocked=new File(dir,"blocked");Files.write(blocked.toPath(),new byte[]{1});
            WatchAutoInbox.disable();WatchAutoInbox.begin(blocked,OWNER);
            check(!WatchAutoInbox.offer("steps",steps(10),2400));check(WatchAutoInbox.get("steps").isEmpty());
            check(WatchAutoInbox.status().contains("storage failed"));
            blocked.delete();
            // Known natural-key mismatch cannot be persisted.
            Map<String,JSONObject> wrong=steps(70);wrong.put("invalid",wrong.remove(KEY));
            WatchAutoInbox.disable();WatchAutoInbox.begin(dir,OWNER);
            check(!WatchAutoInbox.offer("steps",wrong,2400));
            System.out.println("PASS: durable pending restart, generation isolation, stale token, ack, corruption, purge and write failure");
        }finally{WatchAutoInbox.disable(dir);dir.delete();}
    }
}
