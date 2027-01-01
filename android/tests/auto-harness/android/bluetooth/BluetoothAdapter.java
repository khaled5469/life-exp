package android.bluetooth;import java.util.*;public class BluetoothAdapter{
 public static final String ACTION_STATE_CHANGED="android.bluetooth.adapter.action.STATE_CHANGED";public boolean enabled=true;
 public static boolean checkBluetoothAddress(String s){return s!=null&&s.matches("(?i)([0-9a-f]{2}:){5}[0-9a-f]{2}");}
 public final Map<String,BluetoothDevice> devices=new HashMap<>();
 public boolean isEnabled(){return enabled;}public BluetoothDevice getRemoteDevice(String address){return devices.get(address);}
}
