package android.app;import android.content.Context;
public class Notification{
 public static class Builder{public Builder(Context c,String ch){}public Builder setSmallIcon(int id){return this;}public Builder setContentTitle(String s){return this;}public Builder setContentText(String s){return this;}public Builder setOngoing(boolean b){return this;}public Builder addAction(Action a){return this;}public Notification build(){return new Notification();}}
 public static class Action{public static class Builder{public Builder(Object icon,String name,PendingIntent i){}public Action build(){return new Action();}}}
}
