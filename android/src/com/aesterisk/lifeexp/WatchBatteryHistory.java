package com.aesterisk.lifeexp;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Device-local battery telemetry, not health history. One remembered link
 * generation only; durable atomic snapshots and bounded retention. */
final class WatchBatteryHistory {
    static final int LIMIT=4320;
    static final long MAX_AGE=30L*24*60*60*1000,MAX_GAP=2L*60*60*1000,CLOCK_TOLERANCE=60*1000L;
    private static final int MAX_BYTES=768*1024;
    private static final String NAME="battery-history.json";
    private final File directory;
    private final String owner;
    private List<Sample> samples=new ArrayList<>();
    private boolean broken,writeError;
    static final class Sample{
        final long at,elapsed;final int percent,segment;
        Sample(long at,long elapsed,int percent,int segment){this.at=at;this.elapsed=elapsed;this.percent=percent;this.segment=segment;}
        JSONObject json(boolean privateFile)throws org.json.JSONException{
            JSONObject row=new JSONObject().put("at",at).put("percent",percent).put("segment",segment);
            if(privateFile)row.put("elapsed",elapsed);return row;
        }
    }
    WatchBatteryHistory(File directory,String owner){
        if(directory!=null&&!WatchAutoSpool.validToken(owner))throw new IllegalArgumentException("generation");
        this.directory=directory;this.owner=owner;
        if(directory!=null&&new File(directory,NAME).exists()){
            List<Sample> read=read();
            if(read==null)broken=true;else samples=read;
        }
    }
    private static boolean valid(long at,long elapsed,int percent,int segment){
        return at>0&&at<=8640000000000000L&&elapsed>=0&&elapsed<=8640000000000000L&&percent>=0&&percent<=100&&segment>0;
    }
    private static boolean continuous(Sample prior,long at,long elapsed){
        long wall=at-prior.at,mono=elapsed-prior.elapsed;
        return wall>0&&mono>0&&wall<=MAX_GAP&&mono<=MAX_GAP&&Math.abs(wall-mono)<=CLOCK_TOLERANCE;
    }
    private static long integer(JSONObject o,String key)throws Exception{
        Object v=o.get(key);if(!(v instanceof Number))throw new IllegalArgumentException("number");
        Number n=(Number)v;long l=n.longValue();if(n.doubleValue()!=l)throw new IllegalArgumentException("integer");return l;
    }
    private List<Sample> read(){
        File f=new File(directory,NAME);if(!f.isFile()||f.length()<=0||f.length()>MAX_BYTES)return null;
        try(FileInputStream input=new FileInputStream(f)){
            byte[] bytes=new byte[(int)f.length()];int offset=0,n;
            while(offset<bytes.length&&(n=input.read(bytes,offset,bytes.length-offset))>0)offset+=n;
            if(offset!=bytes.length||input.read()!=-1)return null;
            JSONObject root=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
            if(integer(root,"version")!=1||!owner.equals(root.getString("owner")))return null;
            JSONArray rows=root.getJSONArray("samples");if(rows.length()>LIMIT)return null;
            List<Sample> out=new ArrayList<>();
            for(int i=0;i<rows.length();i++){
                JSONObject row=rows.getJSONObject(i);
                long at=integer(row,"at"),elapsed=integer(row,"elapsed"),p=integer(row,"percent"),s=integer(row,"segment");
                if(p<0||p>100||s<1||s>Integer.MAX_VALUE||!valid(at,elapsed,(int)p,(int)s))return null;
                if(!out.isEmpty()){
                    Sample last=out.get(out.size()-1);
                    if(s<last.segment||s>last.segment+1L||s==last.segment&&!continuous(last,at,elapsed))return null;
                }
                out.add(new Sample(at,elapsed,(int)p,(int)s));
            }
            return out;
        }catch(Exception e){return null;}
    }
    private boolean write(List<Sample> next){
        if(directory==null)return true;
        File temp=null;
        try{
            if(!directory.isDirectory()&&!directory.mkdirs())return false;
            JSONArray rows=new JSONArray();for(Sample row:next)rows.put(row.json(true));
            byte[] bytes=new JSONObject().put("version",1).put("owner",owner).put("samples",rows).toString().getBytes(StandardCharsets.UTF_8);
            if(bytes.length>MAX_BYTES)return false;
            temp=File.createTempFile("battery-history-",".tmp",directory);
            try(FileOutputStream output=new FileOutputStream(temp)){output.write(bytes);output.flush();output.getFD().sync();}
            Files.move(temp.toPath(),new File(directory,NAME).toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            return true;
        }catch(Exception e){return false;}
        finally{if(temp!=null)temp.delete();}
    }
    boolean record(int percent,long at,long elapsed){
        if(broken||!valid(at,elapsed,percent,1))return false;
        Sample prior=samples.isEmpty()?null:samples.get(samples.size()-1);
        if(prior!=null&&at==prior.at&&elapsed==prior.elapsed)return prior.percent==percent&&!writeError;
        int segment=prior==null?1:prior.segment;
        if(prior!=null&&!continuous(prior,at,elapsed)){
            if(segment==Integer.MAX_VALUE)return false;
            segment++;
        }
        List<Sample> next=new ArrayList<>();
        // Keep prior clock-segment observations on rollback (bounded by count);
        // prune only reliably older wall-time samples. Never learn across segments.
        for(Sample s:samples){
            long wallAge=at-s.at,monoAge=elapsed-s.elapsed;
            boolean reliablyOld=wallAge>MAX_AGE&&monoAge>MAX_AGE;
            if(!reliablyOld)next.add(s);
        }
        next.add(new Sample(at,elapsed,percent,segment));
        if(next.size()>LIMIT)next=new ArrayList<>(next.subList(next.size()-LIMIT,next.size()));
        // Pruning can remove intermediate segments; rebase retained consecutive
        // labels without changing timestamps or combining distinct segments.
        List<Sample> rebased=new ArrayList<>();int old=-1,label=0;
        for(Sample row:next){if(row.segment!=old){label++;old=row.segment;}rebased.add(new Sample(row.at,row.elapsed,row.percent,label));}
        if(!write(rebased)){writeError=true;return false;}
        samples=rebased;writeError=false;return true;
    }
    String statusJson(){
        try{
            JSONArray rows=new JSONArray();for(Sample row:samples)rows.put(row.json(false));
            return new JSONObject().put("status",broken||writeError?"storage-error":"ready").put("samples",rows).toString();
        }catch(org.json.JSONException e){return "{\"status\":\"storage-error\",\"samples\":[]}";}
    }
    static void purge(File directory){
        File[] files=directory.listFiles();if(files==null)return;
        for(File f:files)if(f.getName().equals(NAME)||f.getName().startsWith("battery-history-")&&f.getName().endsWith(".tmp"))f.delete();
    }
}
