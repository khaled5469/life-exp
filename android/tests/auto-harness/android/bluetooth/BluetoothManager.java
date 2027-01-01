package android.bluetooth;import java.util.*;public class BluetoothManager{
 public final BluetoothAdapter adapter=new BluetoothAdapter();public final List<BluetoothDevice> connected=new ArrayList<>();
 public BluetoothAdapter getAdapter(){return adapter;}public List<BluetoothDevice> getConnectedDevices(int profile){if(profile!=BluetoothProfile.GATT)throw new AssertionError();return new ArrayList<>(connected);}
 public int getConnectionState(BluetoothDevice d,int profile){return connected.contains(d)?BluetoothProfile.STATE_CONNECTED:BluetoothProfile.STATE_DISCONNECTED;}
}
