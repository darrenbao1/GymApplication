import Toybox.Application;
import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Sensor;
import Toybox.Time;
import Toybox.WatchUi;

class GymTrackerApp extends Application.AppBase {
    function initialize() { AppBase.initialize(); }
    function getInitialView() { return [new PulseView()]; }
}

class Delivery extends Communications.ConnectionListener {
    var busy = false;
    var status = "Waiting";
    function initialize() { ConnectionListener.initialize(); }
    function onComplete() { busy = false; status = "Sent"; }
    function onError() { busy = false; status = "Check phone"; }
}

class PulseView extends WatchUi.View {
    var delivery;
    var lastSent = 0;
    var reading = "--";
    var visible = false;

    function initialize() {
        View.initialize();
        delivery = new Delivery();
    }

    function onShow() {
        visible = true;
        Sensor.setEnabledSensors([Sensor.SENSOR_HEARTRATE]);
        Sensor.enableSensorEvents(method(:onSample));
    }

    function onHide() {
        visible = false;
        Sensor.enableSensorEvents(null);
        reading = "--";
    }

    function onSample(info as Sensor.Info) as Void {
        if (!visible) { return; }
        var bpm = info.heartRate;
        var now = Time.now().value();
        reading = (bpm != null && bpm > 0) ? bpm.toString() : "--";
        // One outstanding message, no history or retries of old readings.
        if (!delivery.busy && now - lastSent >= 3) {
            lastSent = now;
            delivery.busy = true;
            try {
                Communications.transmit({"v"=>1, "at"=>now, "bpm"=>(bpm == null ? 0 : bpm)}, null, delivery);
            } catch (e) {
                delivery.onError();
            }
        }
        WatchUi.requestUpdate();
    }

    function onUpdate(dc) {
        var x = dc.getWidth() / 2;
        var h = dc.getHeight();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        dc.setColor(0x8899ff, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, h*0.17, Graphics.FONT_SMALL, "GymTracker", Graphics.TEXT_JUSTIFY_CENTER);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, h*0.33, Graphics.FONT_NUMBER_HOT, reading, Graphics.TEXT_JUSTIFY_CENTER);
        dc.setColor(0xff7755, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, h*0.58, Graphics.FONT_SMALL, "BPM", Graphics.TEXT_JUSTIFY_CENTER);
        dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, h*0.74, Graphics.FONT_XTINY, delivery.status, Graphics.TEXT_JUSTIFY_CENTER);
    }
}
