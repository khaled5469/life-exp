package android.bluetooth; import java.util.UUID;
public class BluetoothGattDescriptor{
 public static final byte[] ENABLE_NOTIFICATION_VALUE={1,0};private final UUID id;private final BluetoothGattCharacteristic c;
 public BluetoothGattDescriptor(UUID i,BluetoothGattCharacteristic ch){id=i;c=ch;} public UUID getUuid(){return id;}public BluetoothGattCharacteristic getCharacteristic(){return c;}public void setValue(byte[] v){}
}
