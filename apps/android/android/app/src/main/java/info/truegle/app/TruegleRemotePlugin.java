package info.truegle.app;

import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * An on-screen pointer for TV remotes. A streaming service framed inside Truegle is another site: the
 * page cannot move focus or click inside it, so the D-pad could not press its Play or cookie buttons.
 * While the pointer is on, arrows move a dot, OK taps under it, pushing past the top or bottom edge
 * scrolls, and Back turns it off and tells the page.
 */
@CapacitorPlugin(name = "TruegleRemote")
public class TruegleRemotePlugin extends Plugin {
    private static final int STEP_DP = 14;
    private static final int SIZE_DP = 22;

    private View dot;
    private float x;
    private float y;
    private long downTime;

    @PluginMethod
    public void pointer(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            show(on);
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
        View web = getBridge().getWebView();
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(Color.argb(170, 34, 211, 238));
        circle.setStroke((int) dp(3), Color.WHITE);
        dot = new View(getContext());
        dot.setBackground(circle);
        dot.setElevation(dp(24));
        getActivity().addContentView(dot, new FrameLayout.LayoutParams((int) dp(SIZE_DP), (int) dp(SIZE_DP)));
        x = web.getWidth() / 2f;
        y = web.getHeight() / 2f;
        place();
    }

    /** The dot lives in the content view; x and y are WebView coordinates. */
    private void place() {
        View web = getBridge().getWebView();
        int[] w = new int[2];
        int[] p = new int[2];
        web.getLocationOnScreen(w);
        ((View) dot.getParent()).getLocationOnScreen(p);
        dot.setTranslationX(w[0] - p[0] + x - dp(SIZE_DP) / 2);
        dot.setTranslationY(w[1] - p[1] + y - dp(SIZE_DP) / 2);
    }

    /** Called by MainActivity before anything else sees a key. True = handled here. */
    boolean onKey(KeyEvent e) {
        if (dot == null) return false;
        int code = e.getKeyCode();
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        float step = dp(STEP_DP) * Math.min(1 + e.getRepeatCount() / 3f, 4); // held = faster
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_LEFT:
                if (down) move(-step, 0);
                return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                if (down) move(step, 0);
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
                if (!down) {
                    show(false); // off first: the viewer is never stuck, whatever the page does
                    notifyListeners("back", new JSObject());
                }
                return true;
            default:
                return false;
        }
    }

    private void move(float dx, float dy) {
        View web = getBridge().getWebView();
        float wantY = y + dy;
        x = Math.max(0, Math.min(web.getWidth() - 1, x + dx));
        y = Math.max(0, Math.min(web.getHeight() - 1, wantY));
        place();
        if (wantY != y) scroll(wantY < y ? 1 : -1);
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
    private void scroll(float notches) {
        MotionEvent.PointerProperties who = new MotionEvent.PointerProperties();
        who.toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords at = new MotionEvent.PointerCoords();
        at.x = x;
        at.y = y;
        at.setAxisValue(MotionEvent.AXIS_VSCROLL, notches);
        long now = SystemClock.uptimeMillis();
        MotionEvent ev = MotionEvent.obtain(now, now, MotionEvent.ACTION_SCROLL, 1,
            new MotionEvent.PointerProperties[] { who }, new MotionEvent.PointerCoords[] { at },
            0, 0, 1, 1, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        getBridge().getWebView().dispatchGenericMotionEvent(ev);
        ev.recycle();
    }
}
