package android.bluetooth; import java.util.UUID;
public class BluetoothGattCharacteristic {
 public static final int PROPERTY_READ=2,PROPERTY_WRITE=8,PROPERTY_NOTIFY=16,WRITE_TYPE_DEFAULT=2;
 private final UUID id;private final int props;public byte[] value;public BluetoothGattCharacteristic(UUID id,int props){this.id=id;this.props=props;}
 public UUID getUuid(){return id;} public int getProperties(){return props;} public BluetoothGattDescriptor getDescriptor(UUID u){return (props&PROPERTY_NOTIFY)!=0?new BluetoothGattDescriptor(u,this):null;}
 public byte[] getValue(){return value;}
 public void setWriteType(int t){}public void setValue(byte[] v){value=v;}
}
