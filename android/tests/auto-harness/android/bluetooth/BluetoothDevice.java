package android.bluetooth;import android.content.Context;public class BluetoothDevice{
 public static final int TRANSPORT_LE=2;private final String name,address;public int attempts;public BluetoothGatt last;
 public BluetoothDevice(String name,String address){this.name=name;this.address=address;}
 public String getName(){return name;}public String getAddress(){return address;}
 public BluetoothGatt connectGatt(Context c,boolean auto,BluetoothGattCallback callback,int transport){if(!Context.manager.adapter.enabled)throw new AssertionError("GATT while radio off");attempts++;last=new BluetoothGatt();last.callback=callback;return last;}
}
