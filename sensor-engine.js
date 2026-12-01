/* ALTITUDE Universal Sensor Engine
 * Capability-first sensor adapter for iOS, Android, phones and tablets.
 * It never treats relative device orientation as a true compass heading.
 */
(function (global) {
  'use strict';
  const state = { started: false, source: 'none', lastHeading: null, listeners: new Set(), support: null };
  const normalize = n => ((n % 360) + 360) % 360;
  function getSupport() {
    const ua = navigator.userAgent || '';
    const platform = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      ? 'Apple mobile/tablet' : /Android/i.test(ua) ? 'Android' : 'Other';
    return {
      platform,
      geolocation: !!navigator.geolocation,
      deviceOrientation: 'DeviceOrientationEvent' in global,
      permissionRequest: !!(global.DeviceOrientationEvent && typeof global.DeviceOrientationEvent.requestPermission === 'function'),
      genericMagnetometer: 'Magnetometer' in global,
      secureContext: !!global.isSecureContext,
      note: '瀏覽器只會公開系統允許的感測器能力；未列出的硬體不代表手機沒有該感測器。'
    };
  }
  function emit(payload) {
    state.lastHeading = payload.heading;
    state.source = payload.source;
    state.listeners.forEach(fn => { try { fn(payload); } catch (_) {} });
  }
  function onOrientation(e) {
    let heading = null, source = '', quality = 'absolute';
    // iOS Safari exposes a calibrated compass heading on supported devices.
    if (Number.isFinite(e.webkitCompassHeading)) {
      heading = normalize(e.webkitCompassHeading);
      source = 'iOS calibrated compass';
    } else if ((e.absolute === true || e.type === 'deviceorientationabsolute') && Number.isFinite(e.alpha)) {
      // Android/Chromium: alpha is accepted only when the event is explicitly absolute.
      heading = normalize(360 - e.alpha);
      source = e.type === 'deviceorientationabsolute' ? 'absolute orientation' : 'absolute device orientation';
    }
    // Relative alpha is deliberately rejected: it is not a geographic north bearing.
    if (heading === null) return;
    emit({ heading, source, quality, timestamp: Date.now(), absolute: true });
  }
  async function start(onUpdate) {
    if (typeof onUpdate === 'function') state.listeners.add(onUpdate);
    state.support = getSupport();
    if (!state.support.deviceOrientation) return { ok: false, reason: '此瀏覽器沒有提供方向感測 API。', support: state.support };
    if (state.started) return { ok: true, support: state.support };
    try {
      if (state.support.permissionRequest) {
        const permission = await global.DeviceOrientationEvent.requestPermission();
        if (permission !== 'granted') return { ok: false, reason: '方向感測器權限未獲允許。', support: state.support };
      }
      global.addEventListener('deviceorientationabsolute', onOrientation, true);
      global.addEventListener('deviceorientation', onOrientation, true);
      state.started = true;
      return { ok: true, support: state.support };
    } catch (error) {
      return { ok: false, reason: error && error.message ? error.message : '無法啟用方向感測器。', support: state.support };
    }
  }
  function stop(onUpdate) {
    if (onUpdate) state.listeners.delete(onUpdate);
    if (state.listeners.size) return;
    global.removeEventListener('deviceorientationabsolute', onOrientation, true);
    global.removeEventListener('deviceorientation', onOrientation, true);
    state.started = false;
  }
  function getState() { return { ...state, listeners: undefined }; }
  function altitudeQuality(altitude, accuracy) {
    if (!Number.isFinite(altitude)) return { usable: false, label: '裝置未提供 GPS 高度' };
    if (!Number.isFinite(accuracy)) return { usable: true, label: 'GPS 高度（垂直精度未提供）', level: 'unknown' };
    if (accuracy <= 10) return { usable: true, label: `GPS 高度（垂直精度約 ±${Math.round(accuracy)} m）`, level: 'good' };
    if (accuracy <= 30) return { usable: true, label: `GPS 高度（垂直精度約 ±${Math.round(accuracy)} m）`, level: 'moderate' };
    return { usable: true, label: `GPS 高度精度較低（約 ±${Math.round(accuracy)} m）`, level: 'low' };
  }
  global.ALTITUDE_SENSOR_ENGINE = { getSupport, start, stop, getState, altitudeQuality };
})(window);
