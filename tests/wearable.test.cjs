const {test}=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const activity=read("android/src/com/aesterisk/lifeexp/WearableDiagnosticsActivity.java"),manifest=read("android/AndroidManifest.xml"),page=read("index.html");
test("wearable lab is opt-in non-exported and Bluetooth LE optional",()=>{
 assert.match(activity,/scanButton\.setOnClickListener/);assert.match(activity,/requestPermissions/);
 assert.match(manifest,/WearableDiagnosticsActivity" android:exported="false"/);
 assert.match(manifest,/android\.hardware\.bluetooth_le" android:required="false"/);
 assert.match(manifest,/BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/);
 assert.match(page,/onclick="openLifeWearableLab\(\)"/);
});
test("diagnostic does service discovery but does not send writes or change pairing",()=>{
 assert.match(activity,/\.discoverServices\(/);
 for(const prohibited of ["writeCharacteristic","writeDescriptor","setCharacteristicNotification","createBond","removeBond","readDescriptor"])assert.ok(!activity.includes("."+prohibited+"("));
 assert.match(activity,/onStop\(\).*cancelCheck/);
 assert.match(activity,/getAddress\(\); \/\/ in-memory deduplication only/);
 assert.ok(!activity.includes("HttpURLConnection"));
});

test("only explicit capability read is allowed on matching UTE characteristic",()=>{
 assert.match(activity,/confirmCapabilityRead/);
 assert.match(activity,/UTE_BULK_FEATURES/);
 assert.match(activity,/gatt\.readCharacteristic\(features\)/);
 assert.match(activity,/value\.length!=20/);
 assert.match(activity,/list8&0x20/);
 assert.equal((activity.match(/\.readCharacteristic\(/g)||[]).length,1);
});
