package android.bluetooth; import java.util.*;
public class BluetoothGattService{public final Map<UUID,BluetoothGattCharacteristic> chars=new HashMap<>();public BluetoothGattCharacteristic getCharacteristic(UUID u){return chars.get(u);}}
