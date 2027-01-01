package android.bluetooth; import java.util.*;
public class BluetoothGatt{
 public static final int GATT_SUCCESS=0;
 public boolean closed;public BluetoothGattCallback callback;public void close(){closed=true;}public void disconnect(){}
 public final Map<UUID,BluetoothGattService> services=new HashMap<>();public final List<byte[]> requests=new ArrayList<>();public String operation="";public int discoveries;
 public BluetoothGattService getService(UUID u){return services.get(u);}
 public boolean discoverServices(){discoveries++;operation="discover";return true;}
 public boolean readCharacteristic(BluetoothGattCharacteristic c){operation="read:"+c.getUuid();return true;}
 public boolean setCharacteristicNotification(BluetoothGattCharacteristic c,boolean b){return true;}
 public int writeDescriptor(BluetoothGattDescriptor d,byte[] v){operation="descriptor:"+d.getCharacteristic().getUuid();return 0;}
 public boolean writeDescriptor(BluetoothGattDescriptor d){return writeDescriptor(d,new byte[0])==0;}
 public int writeCharacteristic(BluetoothGattCharacteristic c,byte[] v,int type){requests.add(v.clone());operation="write";return 0;}
 public boolean writeCharacteristic(BluetoothGattCharacteristic c){return writeCharacteristic(c,c.value,2)==0;}
}
