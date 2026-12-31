package com.aesterisk.lifeexp;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Grants a camera app access to one temporary JPEG, not the rest of the app's files. */
public final class CaptureProvider extends ContentProvider {
    public static final String AUTHORITY = "com.aesterisk.lifeexp.camera";
    public static final Uri URI = Uri.parse("content://" + AUTHORITY + "/capture.jpg");
    static File captureFile(android.content.Context context) {
        return new File(context.getCacheDir(), "profile-capture.jpg");
    }
    private File file(Uri uri) {
        if (!URI.equals(uri)) throw new IllegalArgumentException("Unknown capture URI");
        return captureFile(getContext());
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { file(uri); return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        File f = file(uri);
        String[] columns = projection == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        MatrixCursor cursor = new MatrixCursor(columns);
        Object[] row = new Object[columns.length];
        for (int i = 0; i < columns.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) row[i] = "profile-capture.jpg";
            else if (OpenableColumns.SIZE.equals(columns[i])) row[i] = f.length();
        }
        cursor.addRow(row);
        return cursor;
    }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
