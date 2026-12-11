package info.truegle.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Bridge to TruegleKeepAliveService: start / stop it, replay GPS fixes the page missed while the
 * screen was off, and send the person to Android's battery-optimisation prompt.
 * See openspec/changes/add-nearby-location-beacons (tasks 2.1, 2.2).
 */
@CapacitorPlugin(
    name = "TruegleKeepAlive",
    permissions = {
        @Permission(alias = "loc", strings = { Manifest.permission.ACCESS_FINE_LOCATION }),
        @Permission(alias = "notif", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
public class TruegleKeepAlivePlugin extends Plugin {
    private boolean needsNotifPerm() { return Build.VERSION.SDK_INT >= 33; }

    private boolean granted(String alias) { return getPermissionState(alias) == PermissionState.GRANTED; }

    private boolean ignoringBattery() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    private JSObject fixJson(TruegleKeepAliveService.Fix f) {
        JSObject o = new JSObject();
        o.put("t", f.t); o.put("lat", f.lat); o.put("lng", f.lng); o.put("acc", f.acc);
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject o = new JSObject();
        o.put("running", TruegleKeepAliveService.isRunning());
        o.put("location", granted("loc"));
        o.put("notifications", !needsNotifPerm() || granted("notif"));
        o.put("ignoringBattery", ignoringBattery());
        call.resolve(o);
    }

    /** Ask for what is missing (location, then notifications), then start the service. */
    @PluginMethod
    public void start(PluginCall call) {
        if (!granted("loc")) { requestPermissionForAlias("loc", call, "afterPerm"); return; }
        if (needsNotifPerm() && !granted("notif")) { call.getData().put("askedNotif", true); requestPermissionForAlias("notif", call, "afterPerm"); return; }
        go(call);
    }

    @PermissionCallback
    private void afterPerm(PluginCall call) {
        if (!granted("loc")) { call.reject("Location permission is needed to share your location."); return; }
        if (needsNotifPerm() && !granted("notif") && call.getData().optBoolean("askedNotif", false) == false) {
            call.getData().put("askedNotif", true);
            requestPermissionForAlias("notif", call, "afterPerm");
            return;
        }
        go(call); // notifications may be refused: the service still runs, only its notice is hidden
    }

    private void go(PluginCall call) {
        TruegleKeepAliveService.setSink(new TruegleKeepAliveService.Sink() {
            @Override public void onFix(TruegleKeepAliveService.Fix f) {
                try { notifyListeners("fix", fixJson(f)); } catch (Exception ignored) { /* page is gone: it replays on return */ }
            }
            @Override public void onStopRequested() {
                try { notifyListeners("stop", new JSObject()); } catch (Exception ignored) { }
            }
        });
        try {
            ContextCompat.startForegroundService(getContext(), new Intent(getContext(), TruegleKeepAliveService.class));
        } catch (Exception e) {
            call.reject("Could not keep Nearby running: " + e.getMessage());
            return;
        }
        JSObject o = new JSObject();
        o.put("running", true);
        o.put("notifications", !needsNotifPerm() || granted("notif"));
        o.put("ignoringBattery", ignoringBattery());
        call.resolve(o);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        TruegleKeepAliveService.setSink(null);
        getContext().stopService(new Intent(getContext(), TruegleKeepAliveService.class));
        call.resolve();
    }

    /** Fixes taken after `since` (epoch ms) while the page could not receive them. */
    @PluginMethod
    public void fixes(PluginCall call) {
        long since = call.getLong("since", 0L);
        JSArray arr = new JSArray();
        for (TruegleKeepAliveService.Fix f : TruegleKeepAliveService.fixesSince(since)) arr.put(fixJson(f));
        JSObject o = new JSObject();
        o.put("fixes", arr);
        call.resolve(o);
    }

    /** Android's "let this app run in the background" prompt; falls back to the settings list. */
    @PluginMethod
    public void requestBattery(PluginCall call) {
        String pkg = getContext().getPackageName();
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + pkg));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception e2) {
                call.reject("Open Settings > Apps > Truegle > Battery and choose Unrestricted.");
                return;
            }
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        TruegleKeepAliveService.setSink(null); // the service keeps running and buffering; we reattach on start()
        super.handleOnDestroy();
    }
}
