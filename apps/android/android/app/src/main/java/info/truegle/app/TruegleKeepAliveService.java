package info.truegle.app;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import java.util.ArrayList;
import java.util.List;

/**
 * Keeps Nearby alive with the screen off — see openspec/changes/add-nearby-location-beacons.
 *
 * Android freezes a backgrounded app unless it runs a foreground service with a visible
 * notification. This service does three things while location sharing is on:
 *   1. holds the process alive (the Bluetooth link in TruegleMeshPlugin lives in it),
 *   2. holds a partial wake lock so the CPU keeps running with the screen off,
 *   3. owns the GPS: the WebView stops delivering geolocation when hidden, so fixes are taken
 *      here, kept in a small ring buffer, and handed to the page (live, or replayed on resume).
 *
 * Nothing leaves the phone from here. The user can stop it from the notification.
 */
public class TruegleKeepAliveService extends Service {
    static final String ACTION_STOP = "info.truegle.app.KEEPALIVE_STOP";
    static final String CHANNEL_ID = "truegle_nearby";
    static final int NOTE_ID = 4711;
    static final int MAX_FIXES = 720; // 1 hour at one fix per 5 s; older ones are dropped

    /** One GPS fix. Times are epoch milliseconds. */
    static final class Fix {
        final long t; final double lat; final double lng; final float acc;
        Fix(long t, double lat, double lng, float acc) { this.t = t; this.lat = lat; this.lng = lng; this.acc = acc; }
    }

    interface Sink { void onFix(Fix f); void onStopRequested(); }

    private static final List<Fix> fixes = new ArrayList<>();
    private static Sink sink;
    private static volatile boolean running = false;

    static boolean isRunning() { return running; }
    static synchronized void setSink(Sink s) { sink = s; }

    static synchronized List<Fix> fixesSince(long sinceMs) {
        List<Fix> out = new ArrayList<>();
        for (Fix f : fixes) if (f.t > sinceMs) out.add(f);
        return out;
    }

    private static synchronized void remember(Fix f) {
        fixes.add(f);
        while (fixes.size() > MAX_FIXES) fixes.remove(0);
        if (sink != null) sink.onFix(f);
    }

    private static synchronized void clearFixes() { fixes.clear(); }

    private PowerManager.WakeLock wake;
    private LocationManager lm;
    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location l) {
            remember(new Fix(l.getTime() > 0 ? l.getTime() : System.currentTimeMillis(), l.getLatitude(), l.getLongitude(), l.hasAccuracy() ? l.getAccuracy() : 0f));
        }
        @Override public void onStatusChanged(String p, int s, Bundle e) { }
        @Override public void onProviderEnabled(String p) { }
        @Override public void onProviderDisabled(String p) { }
    };

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            Sink s; synchronized (TruegleKeepAliveService.class) { s = sink; }
            if (s != null) s.onStopRequested(); // the page stops sharing; it then stops us
            stopSelf();
            return START_NOT_STICKY;
        }
        startForegroundCompat();
        acquire();
        startGps();
        running = true;
        return START_STICKY;
    }

    private void startForegroundCompat() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Truegle Nearby", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shown while Nearby location sharing runs with the screen off.");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int imm = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent openPi = PendingIntent.getActivity(this, 0, open, imm | PendingIntent.FLAG_UPDATE_CURRENT);
        Intent stop = new Intent(this, TruegleKeepAliveService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 1, stop, imm | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? new Notification.Builder(this, CHANNEL_ID) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_nearby)
            .setContentTitle("Truegle Nearby is on")
            .setContentText("Sharing your location with people you paired with.")
            .setContentIntent(openPi)
            .setOngoing(true)
            .addAction(new Notification.Action.Builder(null, "Stop sharing", stopPi).build());
        Notification n = b.build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION | ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        } else {
            startForeground(NOTE_ID, n);
        }
    }

    @SuppressLint("WakelockTimeout")
    private void acquire() {
        if (wake != null && wake.isHeld()) return;
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "truegle:nearby");
        wake.setReferenceCounted(false);
        wake.acquire(12 * 60 * 60 * 1000L); // sharing is capped at 24 h; a 12 h lock is released by stopSelf long before
    }

    @SuppressLint("MissingPermission") // the plugin only starts us once location is granted
    private void startGps() {
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        try {
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000L, 5f, listener, Looper.getMainLooper());
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 15000L, 20f, listener, Looper.getMainLooper());
        } catch (SecurityException ignored) { /* permission revoked while running: the page shows "waiting for a fix" */ }
    }

    @Override
    public void onDestroy() {
        running = false;
        try { if (lm != null) lm.removeUpdates(listener); } catch (Exception ignored) { }
        if (wake != null && wake.isHeld()) wake.release();
        clearFixes(); // nobody's location history lives in this process after sharing ends
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
