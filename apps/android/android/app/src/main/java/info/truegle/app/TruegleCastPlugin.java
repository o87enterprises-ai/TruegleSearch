package info.truegle.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.Settings;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Opens the phone's own screen-casting page, which puts the whole screen on a TV. No permission needed. */
@CapacitorPlugin(name = "TruegleCast")
public class TruegleCastPlugin extends Plugin {
    @PluginMethod
    public void openSettings(PluginCall call) {
        // Makers name this page differently; the last one exists on every phone.
        String[] pages = { Settings.ACTION_CAST_SETTINGS, "android.settings.WIFI_DISPLAY_SETTINGS", Settings.ACTION_SETTINGS };
        for (String page : pages) {
            try {
                getActivity().startActivity(new Intent(page));
                call.resolve();
                return;
            } catch (ActivityNotFoundException | SecurityException e) {
                // not on this phone: try the next
            }
        }
        call.reject("No screen casting settings on this device");
    }
}
