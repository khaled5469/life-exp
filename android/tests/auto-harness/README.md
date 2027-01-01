Host-only simulated GATT callback test for WatchAutoSync. These minimal fake Android API classes are test-only and never packaged into the app.

Compile the pure decoder tests, WatchAutoInbox and WatchAutoRecords with a Java org.json test jar, then compile the files under this directory together with WatchAutoSync.java against those test classes and the same JSON jar. Run com.aesterisk.lifeexp.WatchAutoSyncHarness. The harness uses a deterministic Handler queue, not Bluetooth hardware, so real GT6 Pro testing remains necessary.
