package com.aesterisk.lifeexp;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONObject;

/** One app-private, no-backup handoff per supported record type.
 * A random link generation, not a device identifier, scopes every file.
 * Atomic replacement and delete-before-ack allow replay after interruption.
 */
final class WatchAutoSpool {
    static final String[] TYPES={"steps","heart","oxygen","sleep","sports"};
    private static final int MAX_BYTES=5*1024*1024;
    private final File directory;
    private final String owner;
    WatchAutoSpool(File directory,String owner){
        if(!validToken(owner))throw new IllegalArgumentException("Invalid link generation");
        this.directory=directory;this.owner=owner;
    }
    static boolean validToken(String value){return value!=null&&value.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}");}
    static int limit(String type){
        switch(type){case "steps":return 2400;case "heart":case "oxygen":return 15000;case "sleep":return 92;case "sports":return 200;default:return 0;}
    }
    private File file(String type){if(limit(type)==0)throw new IllegalArgumentException("Unknown type");return new File(directory,type+".json");}
    static final class Snapshot {
        final String token;final Map<String,JSONObject> rows;
        Snapshot(String token,Map<String,JSONObject> rows){this.token=token;this.rows=rows;}
    }
    boolean exists(String type){return limit(type)>0&&file(type).exists();}
    Snapshot read(String type){
        if(limit(type)==0)return null;
        File source=file(type);
        if(!source.isFile()||source.length()<=0||source.length()>MAX_BYTES)return null;
        try(FileInputStream stream=new FileInputStream(source)){
            byte[] bytes=new byte[(int)source.length()];int offset=0,n;
            while(offset<bytes.length&&(n=stream.read(bytes,offset,bytes.length-offset))>0)offset+=n;
            if(offset!=bytes.length||stream.read()!=-1)return null;
            JSONObject body=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
            if(body.optInt("version",-1)!=1||!owner.equals(body.optString("owner","")))return null;
            String token=body.optString("token","");if(!validToken(token))return null;
            JSONObject data=body.optJSONObject("rows");if(data==null||data.length()==0||data.length()>limit(type))return null;
            Map<String,JSONObject> rows=new LinkedHashMap<>();
            java.util.Iterator<String> keys=data.keys();
            while(keys.hasNext()){
                String key=keys.next();JSONObject row=data.optJSONObject(key);
                if(row==null||key.length()>40||!"ute-watch".equals(row.optString("source",""))||row.optLong("observedAt",0)<=0)return null;
                // Same natural key emitted by the verified decoder, never a device identifier.
                if(!key.equals(naturalKey(type,row)))return null;
                rows.put(key,row);
            }
            return new Snapshot(token,rows);
        }catch(Exception e){return null;}
    }
    private static String naturalKey(String type,JSONObject row)throws Exception{
        String date=row.optString("date","");
        switch(type){
            case "steps":return date+"T"+String.format(java.util.Locale.ROOT,"%02d",row.getInt("hour"));
            case "heart":case "oxygen":
                if(!type.equals(row.optString("metric","")))return "";
                return date+"T"+row.getString("time");
            case "sleep":return date;
            case "sports":return row.getString("start")+"|"+row.getInt("mode");
            default:return "";
        }
    }
    boolean write(String type,String token,Map<String,JSONObject> rows){
        int max=limit(type);if(max==0||!validToken(token)||rows.isEmpty()||rows.size()>max)return false;
        File target=file(type),temporary=null;
        try{
            for(Map.Entry<String,JSONObject> row:rows.entrySet())if(!row.getKey().equals(naturalKey(type,row.getValue())))return false;
            byte[] bytes=new JSONObject().put("version",1).put("owner",owner).put("token",token).put("rows",new JSONObject(rows)).toString().getBytes(StandardCharsets.UTF_8);
            if(bytes.length>MAX_BYTES)return false;
            if(!directory.isDirectory()&&!directory.mkdirs())return false;
            temporary=File.createTempFile(type+"-",".tmp",directory);
            try(FileOutputStream stream=new FileOutputStream(temporary)){stream.write(bytes);stream.flush();stream.getFD().sync();}
            Files.move(temporary.toPath(),target.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            return true;
        }catch(Exception e){return false;}
        finally{if(temporary!=null)temporary.delete();}
    }
    boolean delete(String type){
        if(limit(type)==0)return false;
        try{Files.deleteIfExists(file(type).toPath());return true;}catch(IOException|SecurityException e){return false;}
    }
    static void purge(File directory){
        File[] files=directory.listFiles();
        if(files==null)return;
        for(File f:files){String name=f.getName();for(String type:TYPES)if(name.equals(type+".json")||(name.startsWith(type+"-")&&name.endsWith(".tmp"))){f.delete();break;}}
    }
}
