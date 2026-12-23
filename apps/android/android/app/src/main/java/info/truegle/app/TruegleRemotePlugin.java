package info.truegle.app;

import android.content.pm.PackageManager;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * An on-screen pointer for TV remotes. On a TV it is on from the start: arrows move it, OK clicks
 * whatever is under its tip, and pushing past an edge scrolls. The Menu button switches between the
 * pointer and the older select-a-box navigation. A page can also ask for it (a framed streaming
 * site cannot be focused any other way); Back then tells that page to close the frame.
 */
@CapacitorPlugin(name = "TruegleRemote")
public class TruegleRemotePlugin extends Plugin {
    private static final int STEP_DP = 14;
    private static final int SIZE_DP = 28;

    private View dot;
    private float x;
    private float y;
    private long downTime;
    private boolean tv;
    private boolean pageAsked; // a framed site asked for the pointer: Back closes it

    @Override
    public void load() {
        PackageManager pm = getContext().getPackageManager();
        tv = pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || pm.hasSystemFeature("amazon.hardware.fire_tv");
        if (tv) getBridge().getWebView().post(() -> show(true));
    }

    @PluginMethod
    public void pointer(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            pageAsked = on;
            if (on || !tv) show(on); // on a TV the pointer outlives the page that asked for it
            call.resolve();
        });
    }

    private float dp(int v) {
        return v * getContext().getResources().getDisplayMetrics().density;
    }

    private void show(boolean on) {
        if (!on) {
            if (dot != null) ((ViewGroup) dot.getParent()).removeView(dot);
            dot = null;
            return;
        }
        if (dot != null) return;
        dot = new View(getContext());
        dot.setBackgroundResource(R.drawable.tv_cursor);
        dot.setElevation(dp(24));
        getActivity().addContentView(dot, new FrameLayout.LayoutParams((int) dp(SIZE_DP), (int) dp(SIZE_DP)));
        View web = getBridge().getWebView();
        web.post(() -> { // after layout, so the WebView has a size to centre in
            if (dot == null) return;
            x = web.getWidth() / 2f;
            y = web.getHeight() / 2f;
            place();
        });
    }

    /** The dot lives in the content view; x and y are WebView coordinates. */
    private void place() {
        View web = getBridge().getWebView();
        int[] w = new int[2];
        int[] p = new int[2];
        web.getLocationOnScreen(w);
        ((View) dot.getParent()).getLocationOnScreen(p);
        dot.setTranslationX(w[0] - p[0] + x); // the arrow tip is the top-left corner
        dot.setTranslationY(w[1] - p[1] + y);
    }

    /** Called by MainActivity before anything else sees a key. True = handled here. */
    boolean onKey(KeyEvent e) {
        int code = e.getKeyCode();
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        if (code == KeyEvent.KEYCODE_MENU) {
            if (!down) show(dot == null);
            return true;
        }
        if (dot == null) return false;
        float step = dp(STEP_DP) * Math.min(1 + e.getRepeatCount() / 3f, 4); // held = faster
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_LEFT:
                if (down) moveSideways(-step, "left");
                return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                if (down) moveSideways(step, "right");
                return true;
            case KeyEvent.KEYCODE_DPAD_UP:
                if (down) move(0, -step);
                return true;
            case KeyEvent.KEYCODE_DPAD_DOWN:
                if (down) move(0, step);
                return true;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
                if (e.getRepeatCount() == 0) touch(down ? MotionEvent.ACTION_DOWN : MotionEvent.ACTION_UP);
                return true;
            case KeyEvent.KEYCODE_BACK:
                if (!pageAsked) return false; // ordinary Back
                if (!down) {
                    pageAsked = false;
                    if (!tv) show(false); // off first: the viewer is never stuck, whatever the page does
                    notifyListeners("back", new JSObject());
                }
                return true;
            default:
                return false;
        }
    }

    /** A sideways row under the pointer scrolls first (window.truegleTvPush, utils/tvMode.js). */
    private void moveSideways(float dx, String dir) {
        WebView web = getBridge().getWebView();
        float density = getContext().getResources().getDisplayMetrics().density;
        String js = "!!(window.truegleTvPush&&window.truegleTvPush(" + (x / density) + "," + (y / density) + ",'" + dir + "'))";
        web.evaluateJavascript(js, scrolled -> {
            if (dot != null && !"true".equals(scrolled)) move(dx, 0);
        });
    }

    private void move(float dx, float dy) {
        View web = getBridge().getWebView();
        float wantX = x + dx;
        float wantY = y + dy;
        x = Math.max(0, Math.min(web.getWidth() - dp(12), wantX)); // keep the arrow on screen
        y = Math.max(0, Math.min(web.getHeight() - dp(12), wantY));
        place();
        if (wantY != y) scroll(MotionEvent.AXIS_VSCROLL, wantY < y ? 1 : -1);
        if (wantX != x) scroll(MotionEvent.AXIS_HSCROLL, wantX < x ? -1 : 1);
    }

    private void touch(int action) {
        long now = SystemClock.uptimeMillis();
        if (action == MotionEvent.ACTION_DOWN) downTime = now;
        MotionEvent ev = MotionEvent.obtain(downTime, now, action, x, y, 0);
        ev.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        getBridge().getWebView().dispatchTouchEvent(ev);
        ev.recycle();
    }

    /** A mouse-wheel notch under the pointer, so the framed page itself scrolls. */
    private void scroll(int axis, float notches) {
        MotionEvent.PointerProperties who = new MotionEvent.PointerProperties();
        who.toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords at = new MotionEvent.PointerCoords();
        at.x = x;
        at.y = y;
        at.setAxisValue(axis, notches);
        long now = SystemClock.uptimeMillis();
        MotionEvent ev = MotionEvent.obtain(now, now, MotionEvent.ACTION_SCROLL, 1,
            new MotionEvent.PointerProperties[] { who }, new MotionEvent.PointerCoords[] { at },
            0, 0, 1, 1, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        getBridge().getWebView().dispatchGenericMotionEvent(ev);
        ev.recycle();
    }
}
