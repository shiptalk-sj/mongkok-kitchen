/* ==========================================================
   Apple-Style Kitchen Web Dashboard - Vanilla JS (iOS 12 Safe)
   No ES2020+ syntax (no ?., ??, Array.at, replaceAll, etc.)
   ========================================================== */
(function () {
  'use strict';

  /* ----------------------------------------------------------
     Helpers
     ---------------------------------------------------------- */
  function pad2(num) {
    var n = Math.floor(Math.abs(num));
    return n < 10 ? '0' + n : '' + n;
  }

  function clamp(val, min, max) {
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  function $(id) {
    return document.getElementById(id);
  }

  /* ----------------------------------------------------------
     1. Web Audio Engine (iOS Safari Unlock + Alarm Melody)
     ---------------------------------------------------------- */
  var SOUND_STORAGE_KEY = 'kitchen_dashboard_sound_v1';
  var audioCtx = null;
  var soundUnlocked = false;
  var alarmSoundInterval = null;
  var soundPrefs = {
    timer: 'beep',
    alarm: 'radar'
  };

  var refreshBtn = $('refreshBtn');
  var soundToggleBtn = $('soundToggleBtn');
  var soundBtnIcon = $('soundBtnIcon');
  var soundBtnLabel = $('soundBtnLabel');
  var soundModalSheet = $('soundModalSheet');
  var soundModalCloseBtn = $('soundModalCloseBtn');
  var timerSoundOptions = $('timerSoundOptions');
  var alarmSoundOptions = $('alarmSoundOptions');

  function loadSoundPrefs() {
    try {
      var raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.timer) soundPrefs.timer = parsed.timer;
        if (parsed && parsed.alarm) soundPrefs.alarm = parsed.alarm;
      }
    } catch (e) {
      // Ignore storage errors
    }
  }

  function saveSoundPrefs() {
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(soundPrefs));
    } catch (e) {
      // Ignore storage errors
    }
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', function () {
      refreshBtn.className = 'refresh-btn is-reloading';
      window.setTimeout(function () {
        var baseUrl = window.location.origin + window.location.pathname;
        window.location.replace(baseUrl + '?r=' + Date.now());
      }, 120);
    });
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      try {
        audioCtx.resume();
      } catch (e) {
        // Ignore resume error on restricted devices
      }
    }
    return audioCtx;
  }

  function playTone(freq, startOffset, duration, volume, type) {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    var now = ctx.currentTime + startOffset;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();

    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.2, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function playRadarPulse(startOffset, duration, baseFreq, peakGain) {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    var now = ctx.currentTime + startOffset;
    var freq = baseFreq || 2093.0; // Crisp C7 iOS Radar fundamental
    var vol = peakGain || 0.48;

    // Master envelope for crisp, punchy electronic radar attack & cut
    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vol, now + 0.008);
    env.gain.setValueAtTime(vol * 0.9, now + Math.max(0.02, duration - 0.025));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    // Band-shaped filter to replicate iOS Radar's bright, penetrating metallic ring
    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 1.15, now);
    filter.Q.setValueAtTime(1.4, now);

    // Layer 1: Sawtooth for unmistakable penetrating iPhone alarm bite
    var oscMain = ctx.createOscillator();
    oscMain.type = 'sawtooth';
    oscMain.frequency.setValueAtTime(freq, now);

    // Layer 2: Octave-below square for body on small iPad speakers
    var oscSub = ctx.createOscillator();
    oscSub.type = 'square';
    oscSub.frequency.setValueAtTime(freq * 0.5, now);
    var subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.45, now);

    // Layer 3: High harmonic shimmer for Radar chime brightness
    var oscHigh = ctx.createOscillator();
    oscHigh.type = 'sine';
    oscHigh.frequency.setValueAtTime(freq * 1.5, now);
    var highGain = ctx.createGain();
    highGain.gain.setValueAtTime(0.32, now);

    oscMain.connect(filter);
    oscSub.connect(subGain);
    subGain.connect(filter);
    oscHigh.connect(highGain);
    highGain.connect(env);

    filter.connect(env);
    env.connect(ctx.destination);

    oscMain.start(now);
    oscSub.start(now);
    oscHigh.start(now);
    oscMain.stop(now + duration + 0.02);
    oscSub.stop(now + duration + 0.02);
    oscHigh.stop(now + duration + 0.02);
  }

  function playUnlockChime() {
    // Crisp iPhone-style double confirmation ping
    playRadarPulse(0.0, 0.09, 1760.0, 0.3);
    playRadarPulse(0.11, 0.14, 2093.0, 0.34);
  }

  function playTimerBeepPulse(startOffset, duration, freq, peakGain) {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    var now = ctx.currentTime + startOffset;
    var f = freq || 2637.0; // Bright E7 digital kitchen timer beep
    var vol = peakGain || 0.48;

    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vol, now + 0.006);
    env.gain.setValueAtTime(vol * 0.92, now + Math.max(0.015, duration - 0.015));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    var osc1 = ctx.createOscillator();
    osc1.type = 'square';
    osc1.frequency.setValueAtTime(f, now);

    var osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(f * 0.5, now);
    var subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.55, now);

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4200, now);

    osc1.connect(lp);
    osc2.connect(subGain);
    subGain.connect(lp);
    lp.connect(env);
    env.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.02);
    osc2.stop(now + duration + 0.02);
  }

  function playTimerPattern() {
    // Crisp 4-beep kitchen digital timer ("삐-삐-삐-삐!")
    playTimerBeepPulse(0.00, 0.085, 2637.0, 0.46);
    playTimerBeepPulse(0.115, 0.085, 2637.0, 0.46);
    playTimerBeepPulse(0.23, 0.085, 2637.0, 0.46);
    playTimerBeepPulse(0.345, 0.125, 2637.0, 0.52);
  }

  function playAlarmPattern() {
    // Classic iPhone/iPad "Radar" (레이더) urgent repeating alarm cadence
    playRadarPulse(0.00, 0.095, 2093.0, 0.56);
    playRadarPulse(0.125, 0.095, 2093.0, 0.56);
    playRadarPulse(0.25, 0.095, 2093.0, 0.56);
    playRadarPulse(0.375, 0.14, 2093.0, 0.62);
    playRadarPulse(0.58, 0.095, 2349.3, 0.56);
    playRadarPulse(0.705, 0.15, 2093.0, 0.62);
  }

  function playChimePattern() {
    // Bright, clear ascending Apple-like marimba chime
    playTone(880.0, 0.00, 0.18, 0.34, 'triangle');
    playTone(1174.66, 0.14, 0.18, 0.36, 'triangle');
    playTone(1396.91, 0.28, 0.20, 0.38, 'triangle');
    playTone(1760.0, 0.44, 0.42, 0.40, 'sine');
  }

  function playDingDongPattern() {
    // Classic warm double doorbell / cafe chime (E6 -> C6)
    playTone(1318.51, 0.00, 0.38, 0.42, 'sine');
    playTone(2637.02, 0.00, 0.22, 0.16, 'sine');
    playTone(1046.50, 0.34, 0.56, 0.44, 'sine');
    playTone(2093.00, 0.34, 0.28, 0.14, 'sine');
  }

  function playSoundByKey(soundKey) {
    if (soundKey === 'beep') {
      playTimerPattern();
      return 920;
    }
    if (soundKey === 'chime') {
      playChimePattern();
      return 1250;
    }
    if (soundKey === 'dingdong') {
      playDingDongPattern();
      return 1350;
    }
    playAlarmPattern();
    return 1080;
  }

  function startAlarmSoundLoop(soundKind) {
    stopAlarmSoundLoop();
    var key = soundKind === 'timer' ? soundPrefs.timer : soundPrefs.alarm;
    var intervalMs = playSoundByKey(key);
    alarmSoundInterval = window.setInterval(function () {
      playSoundByKey(key);
    }, intervalMs);
  }

  function stopAlarmSoundLoop() {
    if (alarmSoundInterval) {
      window.clearInterval(alarmSoundInterval);
      alarmSoundInterval = null;
    }
  }

  function setSoundButtonEnabled() {
    soundUnlocked = true;
  }

  function unlockAudioOnFirstGesture() {
    if (soundUnlocked) return;
    var ctx = ensureAudioContext();
    if (ctx) {
      setSoundButtonEnabled();
    }
    document.removeEventListener('touchstart', unlockAudioOnFirstGesture, false);
    document.removeEventListener('click', unlockAudioOnFirstGesture, false);
  }
  document.addEventListener('touchstart', unlockAudioOnFirstGesture, false);
  document.addEventListener('click', unlockAudioOnFirstGesture, false);

  function renderSoundOptionsUI() {
    var applyGroup = function (container, activeVal) {
      if (!container) return;
      var btns = container.getElementsByTagName('button');
      var i;
      for (i = 0; i < btns.length; i++) {
        var val = btns[i].getAttribute('data-sound');
        btns[i].className = val === activeVal ? 'sound-opt-btn active' : 'sound-opt-btn';
      }
    };
    applyGroup(timerSoundOptions, soundPrefs.timer);
    applyGroup(alarmSoundOptions, soundPrefs.alarm);
  }

  function openSoundModal() {
    ensureAudioContext();
    setSoundButtonEnabled();
    renderSoundOptionsUI();
    if (soundModalSheet) {
      soundModalSheet.className = 'schedule-modal-sheet visible';
      soundModalSheet.setAttribute('aria-hidden', 'false');
    }
  }

  function closeSoundModal() {
    if (soundModalSheet) {
      soundModalSheet.className = 'schedule-modal-sheet';
      soundModalSheet.setAttribute('aria-hidden', 'true');
    }
  }

  soundToggleBtn.addEventListener('click', function () {
    openSoundModal();
  });

  if (soundModalCloseBtn) {
    soundModalCloseBtn.addEventListener('click', closeSoundModal);
  }
  if (soundModalSheet) {
    soundModalSheet.addEventListener('click', function (e) {
      if (e.target === soundModalSheet) closeSoundModal();
    });
  }
  if (timerSoundOptions) {
    timerSoundOptions.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || target.tagName !== 'BUTTON') return;
      var key = target.getAttribute('data-sound');
      if (!key) return;
      soundPrefs.timer = key;
      saveSoundPrefs();
      renderSoundOptionsUI();
      ensureAudioContext();
      setSoundButtonEnabled();
      playSoundByKey(key);
    });
  }
  if (alarmSoundOptions) {
    alarmSoundOptions.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || target.tagName !== 'BUTTON') return;
      var key = target.getAttribute('data-sound');
      if (!key) return;
      soundPrefs.alarm = key;
      saveSoundPrefs();
      renderSoundOptionsUI();
      ensureAudioContext();
      setSoundButtonEnabled();
      playSoundByKey(key);
    });
  }

  /* ----------------------------------------------------------
     2. Clock & Date Card (updates every 250ms for accuracy)
     ---------------------------------------------------------- */
  var WEEKDAYS_FULL = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  var WEEKDAYS_SHORT = ['일', '월', '화', '수', '목', '금', '토'];

  var clockCard = $('clockCard');
  var clockFsOverlay = $('clockFsOverlay');
  var clockFsCloseBtn = $('clockFsCloseBtn');
  var clockFsDateEl = $('clockFsDate');
  var clockFsWeekdayEl = $('clockFsWeekday');
  var clockFsAmPmEl = $('clockFsAmPm');
  var clockFsHMEl = $('clockFsHM');
  var clockFsSecEl = $('clockFsSec');
  var clockFsNyAmPmEl = $('clockFsNyAmPm');
  var clockFsNyHMEl = $('clockFsNyHM');
  var clockFsNyDateEl = $('clockFsNyDate');
  var isClockFsOpen = false;

  var dateYearEl = $('dateYear');
  var dateMonthDayEl = $('dateMonthDay');
  var weekdayBadgeEl = $('weekdayBadge');
  var timeAmPmEl = $('timeAmPm');
  var timeHMEl = $('timeHM');
  var timeSecEl = $('timeSec');
  var nyAmPmEl = $('nyAmPm');
  var nyHMEl = $('nyHM');
  var nyDateEl = $('nyDate');

  var EN_WEEKDAY_KO = {
    Sun: '일',
    Mon: '월',
    Tue: '화',
    Wed: '수',
    Thu: '목',
    Fri: '금',
    Sat: '토'
  };

  var nyFormatter = null;
  try {
    if (window.Intl && Intl.DateTimeFormat) {
      nyFormatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    }
  } catch (e) {
    nyFormatter = null;
  }

  function updateNewYorkClock(now) {
    if (!nyHMEl) return;
    var nyMonth = 0;
    var nyDay = 0;
    var nyWeekdayKo = '';
    var nyHour24 = 0;
    var nyMin = 0;
    var parsedOk = false;

    if (nyFormatter && nyFormatter.formatToParts) {
      try {
        var parts = nyFormatter.formatToParts(now);
        var i;
        for (i = 0; i < parts.length; i++) {
          var p = parts[i];
          if (p.type === 'month') nyMonth = parseInt(p.value, 10);
          else if (p.type === 'day') nyDay = parseInt(p.value, 10);
          else if (p.type === 'weekday') nyWeekdayKo = EN_WEEKDAY_KO[p.value] || p.value;
          else if (p.type === 'hour') nyHour24 = parseInt(p.value, 10);
          else if (p.type === 'minute') nyMin = parseInt(p.value, 10);
        }
        if (nyHour24 === 24) nyHour24 = 0;
        parsedOk = !isNaN(nyHour24) && !isNaN(nyMin) && nyMonth > 0;
      } catch (e) {
        parsedOk = false;
      }
    }

    if (!parsedOk) {
      // Fallback: UTC-5 (EST)
      var utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
      var nyFallback = new Date(utcMs - 5 * 3600000);
      nyMonth = nyFallback.getMonth() + 1;
      nyDay = nyFallback.getDate();
      nyWeekdayKo = WEEKDAYS_SHORT[nyFallback.getDay()];
      nyHour24 = nyFallback.getHours();
      nyMin = nyFallback.getMinutes();
    }

    var nyIsPM = nyHour24 >= 12;
    var nyHour12 = nyHour24 % 12;
    if (nyHour12 === 0) nyHour12 = 12;

    if (nyAmPmEl) nyAmPmEl.textContent = nyIsPM ? '오후' : '오전';
    nyHMEl.textContent = pad2(nyHour12) + ':' + pad2(nyMin);
    if (nyDateEl) nyDateEl.textContent = nyMonth + '월 ' + nyDay + '일 (' + nyWeekdayKo + ')';

    if (clockFsNyHMEl) {
      clockFsNyAmPmEl.textContent = nyIsPM ? '오후' : '오전';
      clockFsNyHMEl.textContent = pad2(nyHour12) + ':' + pad2(nyMin);
      clockFsNyDateEl.textContent = nyMonth + '월 ' + nyDay + '일 (' + nyWeekdayKo + ')';
    }
    if (sleepNyPillEl) {
      sleepNyPillEl.textContent =
        '뉴욕 ' + (nyIsPM ? '오후 ' : '오전 ') + pad2(nyHour12) + ':' + pad2(nyMin) +
        ' · ' + nyMonth + '월 ' + nyDay + '일 (' + nyWeekdayKo + ')';
    }
  }

  function updateClock() {
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth() + 1;
    var day = now.getDate();
    var dayIdx = now.getDay();
    var hours24 = now.getHours();
    var minutes = now.getMinutes();
    var seconds = now.getSeconds();

    var isPM = hours24 >= 12;
    var hours12 = hours24 % 12;
    if (hours12 === 0) {
      hours12 = 12;
    }

    dateYearEl.textContent = year + '년';
    dateMonthDayEl.textContent = month + '월 ' + day + '일';
    weekdayBadgeEl.textContent = WEEKDAYS_FULL[dayIdx];

    if (dayIdx === 0) {
      weekdayBadgeEl.className = 'weekday-badge is-sunday';
    } else if (dayIdx === 6) {
      weekdayBadgeEl.className = 'weekday-badge is-saturday';
    } else {
      weekdayBadgeEl.className = 'weekday-badge is-weekday';
    }

    timeAmPmEl.textContent = isPM ? '오후' : '오전';
    timeHMEl.textContent = pad2(hours12) + ':' + pad2(minutes);
    timeSecEl.textContent = pad2(seconds);

    if (clockFsHMEl) {
      clockFsDateEl.textContent = year + '년 ' + month + '월 ' + day + '일';
      clockFsWeekdayEl.textContent = WEEKDAYS_FULL[dayIdx];
      clockFsWeekdayEl.className = weekdayBadgeEl.className + ' clock-fs-weekday';
      clockFsAmPmEl.textContent = isPM ? '오후' : '오전';
      clockFsHMEl.textContent = pad2(hours12) + ':' + pad2(minutes);
      clockFsSecEl.textContent = pad2(seconds);
    }

    updateNewYorkClock(now);

    if (sleepDateEl) {
      sleepDateEl.textContent = year + '년 ' + month + '월 ' + day + '일';
      if (sleepWeekdayEl) sleepWeekdayEl.textContent = WEEKDAYS_FULL[dayIdx];
      sleepAmPmEl.textContent = isPM ? '오후' : '오전';
      sleepHMEl.textContent = pad2(hours12) + ':' + pad2(minutes);
    }

    checkNightAutoSleep(now);
  }

  /* ----------------------------------------------------------
     3. Weather + Air Quality + 7-Day Forecast (Open-Meteo)
     Location: Seoul Seocho-gu (37.4836, 127.0327)
     ---------------------------------------------------------- */
  var LAT = 37.4836;
  var LON = 127.0327;
  var WEATHER_REFRESH_MS = 30 * 60 * 1000;

  var weatherCard = $('weatherCard');
  var weatherCardAnchor = $('weatherCardAnchor');
  var weatherCloseBtn = $('weatherCloseBtn');
  var isWeatherFsOpen = false;
  var fxPreviewBtn = $('fxPreviewBtn');
  var weatherSyncStatus = $('weatherSyncStatus');
  var weatherConditionText = $('weatherConditionText');
  var weatherMainIcon = $('weatherMainIcon');
  var weatherCurrentTemp = $('weatherCurrentTemp');
  var weatherFeelsLike = $('weatherFeelsLike');
  var weatherHumidity = $('weatherHumidity');
  var weatherWind = $('weatherWind');
  var weatherTodayRange = $('weatherTodayRange');
  var daypartRow = $('daypartRow');

  var pm10Badge = $('pm10Badge');
  var pm10Value = $('pm10Value');
  var pm10Bar = $('pm10Bar');
  var pm25Badge = $('pm25Badge');
  var pm25Value = $('pm25Value');
  var pm25Bar = $('pm25Bar');
  var forecastList = $('forecastList');

  var FX_MODES = [
    { key: 'sunny', night: false, label: '맑음(낮)' },
    { key: 'sunny', night: true, label: '맑은 밤' },
    { key: 'cloudy', night: false, label: '흐림' },
    { key: 'rainy', night: true, label: '비' },
    { key: 'snowy', night: true, label: '눈' }
  ];
  var liveWeatherTheme = 'sunny';
  var liveIsNight = (new Date().getHours() >= 18 || new Date().getHours() < 6);
  var previewIndex = -1; // -1 = live weather

  function applyWeatherTheme(themeKey, isNightFlag) {
    var nightCls = isNightFlag ? ' is-night' : '';
    var expandedCls = isWeatherFsOpen ? ' is-expanded' : '';
    var sleepSuffix = isSleepMode ? ' is-sleeping' : '';
    weatherCard.className = 'card weather-card weather-theme-' + themeKey + nightCls + expandedCls + sleepSuffix;
    var rootEl = document.documentElement;
    var metaTheme = $('metaThemeColor');
    if (metaTheme) {
      metaTheme.setAttribute('content', isNightFlag ? '#0D1320' : '#F5F5F7');
    }
    if (document.body) {
      if (isNightFlag) {
        if (document.body.className.indexOf('is-night-mode') === -1) {
          document.body.className = (document.body.className ? document.body.className + ' ' : '') + 'is-night-mode';
        }
        if (rootEl && rootEl.className.indexOf('is-night-mode') === -1) {
          rootEl.className = (rootEl.className ? rootEl.className + ' ' : '') + 'is-night-mode';
        }
      } else {
        document.body.className = document.body.className.replace(/\s*is-night-mode/g, '').trim();
        if (rootEl) {
          rootEl.className = rootEl.className.replace(/\s*is-night-mode/g, '').trim();
        }
      }
    }
  }

  fxPreviewBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    previewIndex += 1;
    if (previewIndex >= FX_MODES.length) {
      previewIndex = -1;
      applyWeatherTheme(liveWeatherTheme, liveIsNight);
      fxPreviewBtn.className = 'fx-preview-btn';
      fxPreviewBtn.textContent = '효과 미리보기';
    } else {
      var mode = FX_MODES[previewIndex];
      applyWeatherTheme(mode.key, mode.night);
      fxPreviewBtn.className = 'fx-preview-btn is-previewing';
      fxPreviewBtn.textContent = '미리보기 · ' + mode.label;
    }
  });

  function mapWmoCode(code) {
    if (code === 0) return { label: '맑음', theme: 'sunny', icon: 'sunny' };
    if (code === 1) return { label: '대체로 맑음', theme: 'sunny', icon: 'partly' };
    if (code === 2) return { label: '구름 조금', theme: 'cloudy', icon: 'partly' };
    if (code === 3) return { label: '흐림', theme: 'cloudy', icon: 'cloudy' };
    if (code === 45 || code === 48) return { label: '안개', theme: 'cloudy', icon: 'cloudy' };
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
      return { label: code >= 63 || code >= 81 ? '비' : '약한 비', theme: 'rainy', icon: 'rainy' };
    }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      return { label: '눈', theme: 'snowy', icon: 'snowy' };
    }
    if (code >= 95) {
      return { label: '뇌우', theme: 'rainy', icon: 'storm' };
    }
    return { label: '흐림', theme: 'cloudy', icon: 'cloudy' };
  }

  function getWeatherIconSvg(iconType, size, isNight) {
    var s = size || 24;
    if (iconType === 'sunny') {
      if (isNight) {
        return (
          '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
          '<path d="M21.8 19.6A8.6 8.6 0 0 1 12.4 10.2a8.8 8.8 0 0 1 .9-3.9A9.2 9.2 0 1 0 25.7 18.7a8.8 8.8 0 0 1-3.9.9z" fill="#FDE047"/>' +
          '<circle cx="22.5" cy="9.5" r="1.4" fill="#FEF08A"/>' +
          '<circle cx="25.5" cy="13" r="1" fill="#FEF08A"/>' +
          '</svg>'
        );
      }
      return (
        '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
        '<circle cx="16" cy="16" r="6.5" fill="#FF9500"/>' +
        '<g stroke="#FF9500" stroke-width="2.2" stroke-linecap="round">' +
        '<line x1="16" y1="3" x2="16" y2="6.2"/>' +
        '<line x1="16" y1="25.8" x2="16" y2="29"/>' +
        '<line x1="3" y1="16" x2="6.2" y2="16"/>' +
        '<line x1="25.8" y1="16" x2="29" y2="16"/>' +
        '<line x1="6.8" y1="6.8" x2="9.1" y2="9.1"/>' +
        '<line x1="22.9" y1="22.9" x2="25.2" y2="25.2"/>' +
        '<line x1="25.2" y1="6.8" x2="22.9" y2="9.1"/>' +
        '<line x1="9.1" y1="22.9" x2="6.8" y2="25.2"/>' +
        '</g></svg>'
      );
    }
    if (iconType === 'partly') {
      if (isNight) {
        return (
          '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
          '<path d="M15.6 13.8A5.2 5.2 0 0 1 10.2 8.4a5.4 5.4 0 0 1 .5-2.3A5.6 5.6 0 1 0 17.9 13.3a5.4 5.4 0 0 1-2.3.5z" fill="#FDE047"/>' +
          '<path d="M11 24.5h12.5a4.5 4.5 0 0 0 .8-8.93A6.2 6.2 0 0 0 12.2 14a4.8 4.8 0 0 0-1.2 10.5z" fill="#A6B7CE"/>' +
          '</svg>'
        );
      }
      return (
        '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
        '<circle cx="12.5" cy="12" r="5" fill="#FF9500"/>' +
        '<path d="M11 24.5h12.5a4.5 4.5 0 0 0 .8-8.93A6.2 6.2 0 0 0 12.2 14a4.8 4.8 0 0 0-1.2 10.5z" fill="#8E9BAE"/>' +
        '</svg>'
      );
    }
    if (iconType === 'rainy') {
      return (
        '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
        '<path d="M9.5 19.5h13a4.5 4.5 0 0 0 .7-8.95A6.3 6.3 0 0 0 11 9.4a4.9 4.9 0 0 0-1.5 10.1z" fill="#7D93B2"/>' +
        '<g stroke="#007AFF" stroke-width="2.1" stroke-linecap="round">' +
        '<line x1="11.5" y1="23" x2="10" y2="27.5"/>' +
        '<line x1="16.5" y1="23" x2="15" y2="27.5"/>' +
        '<line x1="21.5" y1="23" x2="20" y2="27.5"/>' +
        '</g></svg>'
      );
    }
    if (iconType === 'snowy') {
      return (
        '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
        '<path d="M9.5 19h13a4.5 4.5 0 0 0 .7-8.95A6.3 6.3 0 0 0 11 8.9a4.9 4.9 0 0 0-1.5 10.1z" fill="#8EA7C5"/>' +
        '<circle cx="11" cy="24.5" r="1.8" fill="#5AC8FA"/>' +
        '<circle cx="16" cy="26" r="1.8" fill="#007AFF"/>' +
        '<circle cx="21" cy="24.5" r="1.8" fill="#5AC8FA"/>' +
        '</svg>'
      );
    }
    if (iconType === 'storm') {
      return (
        '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
        '<path d="M9.5 19h13a4.5 4.5 0 0 0 .7-8.95A6.3 6.3 0 0 0 11 8.9a4.9 4.9 0 0 0-1.5 10.1z" fill="#63748C"/>' +
        '<polygon points="16.5,20 12.5,25.5 16,25.5 14.5,30 20,23.5 16.5,23.5" fill="#FF9500"/>' +
        '</svg>'
      );
    }
    return (
      '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" fill="none">' +
      '<path d="M9 22.5h14a5 5 0 0 0 .8-9.93A6.8 6.8 0 0 0 10.8 11.2a5.3 5.3 0 0 0-1.8 11.3z" fill="#8E9BAE"/>' +
      '</svg>'
    );
  }

  function getKoreaAirGrade(val, type) {
    var v = typeof val === 'number' && !isNaN(val) ? val : 0;
    if (type === 'pm10') {
      if (v <= 30) return { label: '좋음', cls: 'aq-good', pct: clamp((v / 150) * 100, 8, 100) };
      if (v <= 80) return { label: '보통', cls: 'aq-moderate', pct: clamp((v / 150) * 100, 22, 100) };
      if (v <= 150) return { label: '나쁨', cls: 'aq-bad', pct: clamp((v / 150) * 100, 55, 100) };
      return { label: '매우나쁨', cls: 'aq-very-bad', pct: 100 };
    }
    // pm2.5
    if (v <= 15) return { label: '좋음', cls: 'aq-good', pct: clamp((v / 75) * 100, 8, 100) };
    if (v <= 35) return { label: '보통', cls: 'aq-moderate', pct: clamp((v / 75) * 100, 22, 100) };
    if (v <= 75) return { label: '나쁨', cls: 'aq-bad', pct: clamp((v / 75) * 100, 55, 100) };
    return { label: '매우나쁨', cls: 'aq-very-bad', pct: 100 };
  }

  function getShortConditionLabel(code) {
    if (code === 0 || code === 1) return '맑음';
    if (code === 2) return '구름';
    if (code === 3) return '흐림';
    if (code === 45 || code === 48) return '안개';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return '비';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '눈';
    if (code >= 95) return '뇌우';
    return '흐림';
  }

  function getWeatherSeverityRank(code) {
    if (code >= 95) return 5;
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 4;
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 3;
    if (code === 45 || code === 48 || code === 3) return 2;
    if (code === 2) return 1;
    return 0;
  }

  function renderDayparts(hourly) {
    if (!daypartRow || !hourly || !hourly.time || !hourly.time.length) return;
    var now = new Date();
    var nowHour = now.getHours();
    var todayStr = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());

    // Map today's hours 0..23 (plus next day 0..2 as hours 24..26 for late night)
    var tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var tomorrowStr = tomorrow.getFullYear() + '-' + pad2(tomorrow.getMonth() + 1) + '-' + pad2(tomorrow.getDate());

    var byHour = {};
    var i;
    for (i = 0; i < hourly.time.length; i++) {
      var ts = hourly.time[i]; // "YYYY-MM-DDTHH:MM"
      var parts = ts.split('T');
      if (parts.length !== 2) continue;
      var dStr = parts[0];
      var hNum = parseInt(parts[1].substring(0, 2), 10);
      if (dStr === todayStr) {
        byHour[hNum] = {
          temp: hourly.temperature_2m[i],
          code: hourly.weather_code[i],
          pop: hourly.precipitation_probability ? hourly.precipitation_probability[i] : 0
        };
      } else if (dStr === tomorrowStr && hNum <= 2) {
        byHour[24 + hNum] = {
          temp: hourly.temperature_2m[i],
          code: hourly.weather_code[i],
          pop: hourly.precipitation_probability ? hourly.precipitation_probability[i] : 0
        };
      }
    }

    var slots = [
      { key: 'morning', label: '오전', hours: [6, 7, 8, 9, 10, 11], repHour: 9, rangeText: '06-11시', isNightSlot: false, isNow: nowHour >= 6 && nowHour <= 11 },
      { key: 'afternoon', label: '오후', hours: [12, 13, 14, 15, 16, 17], repHour: 15, rangeText: '12-17시', isNightSlot: false, isNow: nowHour >= 12 && nowHour <= 17 },
      { key: 'evening', label: '저녁', hours: [18, 19, 20, 21], repHour: 19, rangeText: '18-21시', isNightSlot: true, isNow: nowHour >= 18 && nowHour <= 21 },
      { key: 'night', label: '밤', hours: [22, 23, 24, 25], repHour: 23, rangeText: '22-02시', isNightSlot: true, isNow: nowHour >= 22 || nowHour <= 5 }
    ];

    var html = '';
    var sleepDpHtml = '';
    var sIdx, hIdx;
    for (sIdx = 0; sIdx < slots.length; sIdx++) {
      var slot = slots[sIdx];
      var sumTemp = 0;
      var countTemp = 0;
      var maxPop = 0;
      var pickedCode = byHour[slot.repHour] ? byHour[slot.repHour].code : null;
      var pickedRank = pickedCode !== null ? getWeatherSeverityRank(pickedCode) : -1;

      for (hIdx = 0; hIdx < slot.hours.length; hIdx++) {
        var rec = byHour[slot.hours[hIdx]];
        if (!rec) continue;
        if (typeof rec.temp === 'number' && !isNaN(rec.temp)) {
          sumTemp += rec.temp;
          countTemp += 1;
        }
        if (typeof rec.pop === 'number' && rec.pop > maxPop) {
          maxPop = rec.pop;
        }
        var r = getWeatherSeverityRank(rec.code);
        // Prioritize rain/snow/storm if present during that time window
        if (pickedCode === null || (r >= 3 && r > pickedRank)) {
          pickedCode = rec.code;
          pickedRank = r;
        }
      }

      var dispTemp = byHour[slot.repHour]
        ? Math.round(byHour[slot.repHour].temp)
        : (countTemp > 0 ? Math.round(sumTemp / countTemp) : '--');
      var wInfo = mapWmoCode(pickedCode !== null ? pickedCode : 2);
      var shortCond = getShortConditionLabel(pickedCode !== null ? pickedCode : 2);
      var showRainProb = maxPop >= 20;
      var subText = showRainProb ? ('강수 ' + Math.round(maxPop) + '%') : slot.rangeText;
      var subCls = showRainProb ? 'daypart-sub is-rain' : 'daypart-sub';
      var cardCls = slot.isNow ? 'daypart-card is-now' : 'daypart-card';
      var labelHtml = slot.isNow ? (slot.label + ' · 지금') : slot.label;

      html +=
        '<div class="' + cardCls + '">' +
        '<div class="daypart-top">' +
        '<span class="daypart-label">' + labelHtml + '</span>' +
        '<span class="' + subCls + '">' + subText + '</span>' +
        '</div>' +
        '<div class="daypart-bottom">' +
        '<div class="daypart-icon-temp">' +
        '<span class="daypart-icon">' + getWeatherIconSvg(wInfo.icon, 20, slot.isNightSlot) + '</span>' +
        '<span class="daypart-temp">' + dispTemp + '°</span>' +
        '</div>' +
        '<span class="daypart-cond">' + shortCond + '</span>' +
        '</div>' +
        '</div>';

      sleepDpHtml +=
        '<div class="sleep-dp-item' + (slot.isNow ? ' is-now' : '') + '">' +
        '<div class="sleep-dp-label">' + slot.label + '</div>' +
        '<div class="sleep-dp-icon">' + getWeatherIconSvg(wInfo.icon, 24, slot.isNightSlot) + '</div>' +
        '<div class="sleep-dp-temp">' + dispTemp + '°</div>' +
        '</div>';
    }

    daypartRow.innerHTML = html;
    if (sleepDaypartsEl) {
      sleepDaypartsEl.innerHTML = sleepDpHtml;
    }
  }

  function renderForecast(daily) {
    if (!daily || !daily.time || !daily.time.length) return;
    var count = Math.min(7, daily.time.length);
    var weekMin = Infinity;
    var weekMax = -Infinity;
    var i;

    for (i = 0; i < count; i++) {
      if (daily.temperature_2m_min[i] < weekMin) weekMin = daily.temperature_2m_min[i];
      if (daily.temperature_2m_max[i] > weekMax) weekMax = daily.temperature_2m_max[i];
    }
    var span = weekMax - weekMin;
    if (span < 1) span = 1;

    var html = '';
    for (i = 0; i < count; i++) {
      var dateParts = daily.time[i].split('-');
      var dt = new Date(parseInt(dateParts[0], 10), parseInt(dateParts[1], 10) - 1, parseInt(dateParts[2], 10));
      var dayLabel = i === 0 ? '오늘' : WEEKDAYS_SHORT[dt.getDay()] + '요일';
      var dayCls = i === 0 ? 'fc-day is-today' : 'fc-day';
      var wInfo = mapWmoCode(daily.weather_code[i]);
      var tMin = Math.round(daily.temperature_2m_min[i]);
      var tMax = Math.round(daily.temperature_2m_max[i]);

      var leftPct = ((daily.temperature_2m_min[i] - weekMin) / span) * 100;
      var widthPct = ((daily.temperature_2m_max[i] - daily.temperature_2m_min[i]) / span) * 100;
      if (widthPct < 10) widthPct = 10;
      if (leftPct + widthPct > 100) leftPct = 100 - widthPct;

      html +=
        '<div class="forecast-row">' +
        '<span class="' + dayCls + '">' + dayLabel + '</span>' +
        '<span class="fc-icon">' + getWeatherIconSvg(wInfo.icon, 22) + '</span>' +
        '<span class="fc-min">' + tMin + '°</span>' +
        '<div class="fc-bar-wrap">' +
        '<div class="fc-bar-range" style="left:' + leftPct.toFixed(1) + '%; width:' + widthPct.toFixed(1) + '%;"></div>' +
        '</div>' +
        '<span class="fc-max">' + tMax + '°</span>' +
        '</div>';
    }
    forecastList.innerHTML = html;
  }

  function fetchWeatherAndAirQuality() {
    var forecastUrl =
      'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + LAT +
      '&longitude=' + LON +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day' +
      '&hourly=temperature_2m,weather_code,precipitation_probability' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
      '&timezone=Asia%2FSeoul' +
      '&forecast_days=7';

    var airUrl =
      'https://air-quality-api.open-meteo.com/v1/air-quality' +
      '?latitude=' + LAT +
      '&longitude=' + LON +
      '&current=pm10,pm2_5' +
      '&timezone=Asia%2FSeoul';

    var forecastReq = fetch(forecastUrl).then(function (res) {
      if (!res.ok) throw new Error('Forecast HTTP ' + res.status);
      return res.json();
    });

    var airReq = fetch(airUrl).then(function (res) {
      if (!res.ok) throw new Error('Air HTTP ' + res.status);
      return res.json();
    });

    Promise.all([forecastReq, airReq])
      .then(function (results) {
        var fData = results[0];
        var aData = results[1];

        if (fData && fData.current) {
          var cur = fData.current;
          var wInfo = mapWmoCode(cur.weather_code);
          liveWeatherTheme = wInfo.theme;
          if (typeof cur.is_day === 'number') {
            liveIsNight = (cur.is_day === 0);
          } else {
            var curH = new Date().getHours();
            liveIsNight = (curH >= 18 || curH < 6);
          }
          if (previewIndex === -1) {
            applyWeatherTheme(liveWeatherTheme, liveIsNight);
          }

          weatherConditionText.textContent = (liveIsNight ? '밤 · ' : '낮 · ') + wInfo.label;
          weatherMainIcon.innerHTML = getWeatherIconSvg(wInfo.icon, 46, liveIsNight);
          var roundedTemp = Math.round(cur.temperature_2m);
          weatherCurrentTemp.textContent = roundedTemp + '°';
          if (sleepWeatherIconEl) {
            sleepWeatherIconEl.innerHTML = getWeatherIconSvg(wInfo.icon, 50, liveIsNight);
          }
          if (sleepWeatherTempEl) {
            sleepWeatherTempEl.textContent = roundedTemp + '°';
          }
          if (sleepWeatherEl) {
            sleepWeatherEl.textContent = '서울 서초구 · ' + (liveIsNight ? '밤 ' : '') + wInfo.label;
          }
          weatherFeelsLike.textContent = Math.round(cur.apparent_temperature) + '°';
          weatherHumidity.textContent = Math.round(cur.relative_humidity_2m) + '%';
          // Open-Meteo default wind_speed_10m is km/h -> convert to m/s
          var windMs = (cur.wind_speed_10m / 3.6).toFixed(1);
          weatherWind.textContent = windMs + ' m/s';
        }

        if (fData && fData.hourly) {
          renderDayparts(fData.hourly);
        }

        if (fData && fData.daily && fData.daily.temperature_2m_min && fData.daily.temperature_2m_max) {
          var todayMin = Math.round(fData.daily.temperature_2m_min[0]);
          var todayMax = Math.round(fData.daily.temperature_2m_max[0]);
          weatherTodayRange.textContent = todayMin + '° / ' + todayMax + '°';
          if (sleepRangeEl) {
            sleepRangeEl.textContent = todayMin + '° / ' + todayMax + '°';
          }
          renderForecast(fData.daily);
        }

        if (aData && aData.current) {
          var pm10 = Math.round(aData.current.pm10);
          var pm25 = Math.round(aData.current.pm2_5);
          var g10 = getKoreaAirGrade(pm10, 'pm10');
          var g25 = getKoreaAirGrade(pm25, 'pm25');

          pm10Value.textContent = pm10;
          pm10Badge.textContent = g10.label;
          pm10Badge.className = 'aq-badge ' + g10.cls;
          pm10Bar.className = 'aq-bar-fill ' + g10.cls;
          pm10Bar.style.width = g10.pct + '%';

          pm25Value.textContent = pm25;
          pm25Badge.textContent = g25.label;
          pm25Badge.className = 'aq-badge ' + g25.cls;
          pm25Bar.className = 'aq-bar-fill ' + g25.cls;
          pm25Bar.style.width = g25.pct + '%';

          if (sleepPm10El) sleepPm10El.textContent = pm10 + ' (' + g10.label + ')';
          if (sleepPm25El) sleepPm25El.textContent = pm25 + ' (' + g25.label + ')';
        }

        var updatedAt = new Date();
        weatherSyncStatus.textContent =
          '업데이트 ' + pad2(updatedAt.getHours()) + ':' + pad2(updatedAt.getMinutes());
      })
      .catch(function (err) {
        if (window.console && console.warn) {
          console.warn('Weather API fetch failed:', err);
        }
        weatherSyncStatus.textContent = '날씨 재시도 대기 중';
      });
  }

  /* ----------------------------------------------------------
     4. Fullscreen Ringing Overlay Controller
     ---------------------------------------------------------- */
  var ringOverlay = $('ringOverlay');
  var ringTitle = $('ringTitle');
  var ringSubtitle = $('ringSubtitle');
  var ringStopBtn = $('ringStopBtn');
  var isRinging = false;

  var timerAlarmCard = $('timerAlarmCard');
  var timerAlarmAnchor = $('timerAlarmAnchor');
  var timerFsCloseBtn = $('timerFsCloseBtn');
  var isTimerFsOpen = false;
  var isScheduleFsOpen = false;

  function isInteractiveTarget(node) {
    var cur = node;
    while (cur && cur !== document.body) {
      var tag = cur.tagName;
      if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'LABEL' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'A') {
        return true;
      }
      cur = cur.parentNode;
    }
    return false;
  }

  function openTimerFullscreen() {
    if (!timerAlarmCard || isTimerFsOpen) return;
    isTimerFsOpen = true;
    document.body.appendChild(timerAlarmCard);
    if (timerAlarmCard.className.indexOf('is-expanded') === -1) {
      timerAlarmCard.className += ' is-expanded';
    }
  }

  function closeTimerFullscreen() {
    if (!timerAlarmCard || !isTimerFsOpen) return;
    isTimerFsOpen = false;
    timerAlarmCard.className = timerAlarmCard.className.replace(/\s*is-expanded/g, '');
    if (timerAlarmAnchor && timerAlarmAnchor.parentNode) {
      timerAlarmAnchor.parentNode.insertBefore(timerAlarmCard, timerAlarmAnchor.nextSibling);
    }
  }

  if (timerAlarmCard) {
    timerAlarmCard.addEventListener('click', function (e) {
      if (isTimerFsOpen) return;
      if (isInteractiveTarget(e.target)) return;
      openTimerFullscreen();
    });
  }

  if (timerFsCloseBtn) {
    timerFsCloseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeTimerFullscreen();
    });
  }

  function openClockFullscreen() {
    if (!clockFsOverlay) return;
    isClockFsOpen = true;
    clockFsOverlay.className = 'clock-fs-overlay visible';
    clockFsOverlay.setAttribute('aria-hidden', 'false');
  }

  function closeClockFullscreen() {
    if (!isClockFsOpen || !clockFsOverlay) return;
    isClockFsOpen = false;
    clockFsOverlay.className = 'clock-fs-overlay';
    clockFsOverlay.setAttribute('aria-hidden', 'true');
  }

  function openWeatherFullscreen() {
    if (!weatherCard || isWeatherFsOpen) return;
    isWeatherFsOpen = true;
    // Move out of transformed .pages-track so position:fixed covers full 1024x768 viewport
    document.body.appendChild(weatherCard);
    if (weatherCard.className.indexOf('is-expanded') === -1) {
      weatherCard.className += ' is-expanded';
    }
  }

  function closeWeatherFullscreen() {
    if (!weatherCard || !isWeatherFsOpen) return;
    isWeatherFsOpen = false;
    weatherCard.className = weatherCard.className.replace(/\s*is-expanded/g, '');
    if (weatherCardAnchor && weatherCardAnchor.parentNode) {
      weatherCardAnchor.parentNode.insertBefore(weatherCard, weatherCardAnchor.nextSibling);
    }
  }

  if (clockCard) {
    clockCard.addEventListener('click', function () {
      openClockFullscreen();
    });
  }

  if (clockFsCloseBtn) {
    clockFsCloseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeClockFullscreen();
    });
  }

  if (clockFsOverlay) {
    clockFsOverlay.addEventListener('click', function (e) {
      if (e.target === clockFsOverlay) {
        closeClockFullscreen();
      }
    });
  }

  if (weatherCard) {
    weatherCard.addEventListener('click', function () {
      if (!isWeatherFsOpen) {
        openWeatherFullscreen();
      }
    });
  }

  if (weatherCloseBtn) {
    weatherCloseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeWeatherFullscreen();
    });
  }

  function triggerAlarmOverlay(title, subtitle, soundKind) {
    exitSleepMode();
    closeClockFullscreen();
    closeWeatherFullscreen();
    closeTimerFullscreen();
    closeScheduleFullscreen();
    isRinging = true;
    ringTitle.textContent = title;
    ringSubtitle.textContent = subtitle;
    ringOverlay.className = 'ring-overlay visible';
    ringOverlay.setAttribute('aria-hidden', 'false');
    startAlarmSoundLoop(soundKind || 'alarm');
  }

  var pendingTimerAlerts = [];

  function dismissAlarmOverlay() {
    isRinging = false;
    ringOverlay.className = 'ring-overlay';
    ringOverlay.setAttribute('aria-hidden', 'true');
    stopAlarmSoundLoop();
    if (pendingTimerAlerts.length > 0) {
      var nextAlert = pendingTimerAlerts.shift();
      window.setTimeout(function () {
        triggerAlarmOverlay(nextAlert.title, nextAlert.subtitle, 'timer');
      }, 220);
    }
  }

  ringStopBtn.addEventListener('click', function () {
    dismissAlarmOverlay();
  });

  /* ----------------------------------------------------------
     5. Multi-Timer Card (up to 3 simultaneous timers)
     ---------------------------------------------------------- */
  var MAX_TIMERS = 3;
  var timerSlotsBar = $('timerSlotsBar');
  var timerReadout = $('timerReadout');
  var timerProgressFill = $('timerProgressFill');
  var timerPresetsContainer = $('timerPresets');
  var timerMinus10Btn = $('timerMinus10Btn');
  var timerMinusBtn = $('timerMinusBtn');
  var timerPlusBtn = $('timerPlusBtn');
  var timerPlus10Btn = $('timerPlus10Btn');
  var timerStartPauseBtn = $('timerStartPauseBtn');
  var timerResetBtn = $('timerResetBtn');
  var topStatusPills = $('topStatusPills');

  var timers = [
    {
      num: 1,
      selectedPreset: 240, // Default: 진라면 4분 (04:00)
      selectedLabel: '진라면 4분',
      totalSeconds: 240,
      remainingSeconds: 240,
      running: false,
      endTimestamp: 0
    }
  ];
  var activeTimerIndex = 0;
  var timerRunning = false; // true whenever ANY timer is running (checked by Sleep Mode)
  var timerTickInterval = null;

  function getActiveTimer() {
    if (activeTimerIndex < 0 || activeTimerIndex >= timers.length) {
      activeTimerIndex = 0;
    }
    return timers[activeTimerIndex];
  }

  function hasAnyRunningTimer() {
    var i;
    for (i = 0; i < timers.length; i++) {
      if (timers[i].running) return true;
    }
    return false;
  }

  function getSoonestRunningTimerIndex() {
    var bestIdx = -1;
    var bestSec = 999999;
    var i;
    for (i = 0; i < timers.length; i++) {
      if (timers[i].running && timers[i].remainingSeconds < bestSec) {
        bestSec = timers[i].remainingSeconds;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function getRunningCount() {
    var cnt = 0;
    var i;
    for (i = 0; i < timers.length; i++) {
      if (timers[i].running) cnt += 1;
    }
    return cnt;
  }

  function getNextTimerNumber() {
    var used = {};
    var i;
    for (i = 0; i < timers.length; i++) {
      used[timers[i].num] = true;
    }
    for (i = 1; i <= MAX_TIMERS; i++) {
      if (!used[i]) return i;
    }
    return timers.length + 1;
  }

  function formatMMSS(totalSec) {
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    return pad2(m) + ':' + pad2(s);
  }

  var lastSlotsSig = '';
  var lastTopPillsSig = '';

  function getSlotLabelText(t) {
    return (timers.length === 1 && !t.running)
      ? ('타이머 ' + t.num)
      : (t.num + ' · ' + formatMMSS(t.remainingSeconds));
  }

  function renderTimerSlots() {
    if (!timerSlotsBar) return;
    var sigParts = [String(activeTimerIndex), String(timers.length)];
    var i, t;
    for (i = 0; i < timers.length; i++) {
      sigParts.push(timers[i].num + ':' + (timers[i].running ? '1' : '0'));
    }
    var sig = sigParts.join('|');

    // Only rebuild slot buttons when structure/state changes — never destroy DOM under user's finger on 1s ticks!
    if (sig !== lastSlotsSig) {
      lastSlotsSig = sig;
      var html = '';
      var cls;
      for (i = 0; i < timers.length; i++) {
        t = timers[i];
        cls = 'timer-slot-chip';
        if (i === activeTimerIndex) cls += ' is-active';
        if (t.running) cls += ' is-running';
        if (timers.length > 1) cls += ' has-del';

        html +=
          '<div class="' + cls + '">' +
          '<button type="button" class="timer-slot-select" data-timer-idx="' + i + '">' +
          (t.running ? '<span class="timer-slot-dot" aria-hidden="true"></span>' : '') +
          '<span data-slot-label-idx="' + i + '">' + getSlotLabelText(t) + '</span>' +
          '</button>' +
          (timers.length > 1
            ? '<button type="button" class="timer-slot-del" data-del-idx="' + i + '" aria-label="타이머 ' + t.num + ' 삭제">✕</button>'
            : '') +
          '</div>';
      }
      if (timers.length < MAX_TIMERS) {
        html += '<button type="button" class="timer-slot-add" id="addTimerSlotBtn">+ 추가</button>';
      }
      timerSlotsBar.innerHTML = html;
    } else {
      var labelSpans = timerSlotsBar.querySelectorAll('[data-slot-label-idx]');
      for (i = 0; i < labelSpans.length; i++) {
        var idx = parseInt(labelSpans[i].getAttribute('data-slot-label-idx'), 10);
        if (!isNaN(idx) && timers[idx]) {
          labelSpans[i].textContent = getSlotLabelText(timers[idx]);
        }
      }
    }
  }

  function renderTopTimerPills() {
    var runningIndices = [];
    var sleepParts = [];
    var ri, rt, pillLabel;
    for (ri = 0; ri < timers.length; ri++) {
      rt = timers[ri];
      if (!rt.running) continue;
      runningIndices.push(ri);
      pillLabel = (timers.length === 1)
        ? ('타이머 ' + formatMMSS(rt.remainingSeconds))
        : (rt.num + ' · ' + formatMMSS(rt.remainingSeconds));
      sleepParts.push(pillLabel);
    }

    if (topStatusPills) {
      var topSig = timers.length + '|' + runningIndices.map(function (idx) {
        return idx + ':' + timers[idx].num;
      }).join(',');

      if (topSig !== lastTopPillsSig) {
        lastTopPillsSig = topSig;
        var runningHtml = '';
        for (ri = 0; ri < runningIndices.length; ri++) {
          var tIdx = runningIndices[ri];
          rt = timers[tIdx];
          pillLabel = (timers.length === 1)
            ? ('타이머 ' + formatMMSS(rt.remainingSeconds))
            : (rt.num + ' · ' + formatMMSS(rt.remainingSeconds));
          runningHtml +=
            '<button type="button" class="status-pill status-pill-timer visible" data-top-timer-idx="' + tIdx + '" title="타이머 ' + rt.num + ' 보기">' +
            '<span class="status-pill-dot"></span>' +
            '<span data-top-pill-label-idx="' + tIdx + '">' + pillLabel + '</span>' +
            '</button>';
        }
        topStatusPills.innerHTML = runningHtml;
      } else {
        var topSpans = topStatusPills.querySelectorAll('[data-top-pill-label-idx]');
        for (ri = 0; ri < topSpans.length; ri++) {
          var pIdx = parseInt(topSpans[ri].getAttribute('data-top-pill-label-idx'), 10);
          if (!isNaN(pIdx) && timers[pIdx]) {
            rt = timers[pIdx];
            topSpans[ri].textContent = (timers.length === 1)
              ? ('타이머 ' + formatMMSS(rt.remainingSeconds))
              : (rt.num + ' · ' + formatMMSS(rt.remainingSeconds));
          }
        }
      }
    }

    if (sleepParts.length > 0) {
      if (sleepTimerPill) {
        sleepTimerPill.textContent = sleepParts.length === 1
          ? (timers.length === 1 ? sleepParts[0] : '타이머 ' + sleepParts[0])
          : ('타이머 ' + sleepParts.join('  ·  '));
        sleepTimerPill.className = 'sleep-timer-pill visible';
      }
    } else {
      if (sleepTimerPill) {
        sleepTimerPill.className = 'sleep-timer-pill';
      }
    }
  }

  function renderTimer() {
    var t = getActiveTimer();
    timerRunning = hasAnyRunningTimer();

    timerReadout.textContent = formatMMSS(t.remainingSeconds);
    timerReadout.className = t.running ? 'timer-readout is-running' : 'timer-readout';

    var pct = t.totalSeconds > 0 ? (t.remainingSeconds / t.totalSeconds) * 100 : 0;
    timerProgressFill.style.width = clamp(pct, 0, 100) + '%';

    if (t.running) {
      timerStartPauseBtn.textContent = '일시정지';
      timerStartPauseBtn.className = 'ctrl-btn ctrl-primary is-paused-mode';
    } else {
      timerStartPauseBtn.textContent = '시작';
      timerStartPauseBtn.className = 'ctrl-btn ctrl-primary';
    }

    highlightActivePreset(t.remainingSeconds);
    renderTimerSlots();
    renderTopTimerPills();
  }

  function highlightActivePreset(seconds) {
    var buttons = timerPresetsContainer.getElementsByTagName('button');
    var i;
    for (i = 0; i < buttons.length; i++) {
      var btnSec = parseInt(buttons[i].getAttribute('data-seconds'), 10);
      if (btnSec === seconds) {
        buttons[i].className = 'preset-btn active';
      } else {
        buttons[i].className = 'preset-btn';
      }
    }
  }

  function ensureMasterTimerTick() {
    if (timerTickInterval) return;
    timerTickInterval = window.setInterval(function () {
      var now = Date.now();
      var anyRunning = false;
      var needsRender = false;
      var finishedList = [];
      var i, t, leftMs, leftSec;

      for (i = 0; i < timers.length; i++) {
        t = timers[i];
        if (!t.running) continue;
        leftMs = t.endTimestamp - now;
        leftSec = Math.ceil(leftMs / 1000);
        if (leftSec <= 0) {
          t.remainingSeconds = 0;
          t.running = false;
          t.endTimestamp = 0;
          needsRender = true;
          finishedList.push({
            title: (timers.length > 1 ? '타이머 ' + t.num + ' 종료!' : '타이머 종료!'),
            subtitle: '타이머 ' + t.num + ' (' + t.selectedLabel + ') 완료되었습니다.'
          });
        } else {
          anyRunning = true;
          if (leftSec !== t.remainingSeconds) {
            t.remainingSeconds = leftSec;
            needsRender = true;
          }
        }
      }

      if (!anyRunning && timerTickInterval) {
        window.clearInterval(timerTickInterval);
        timerTickInterval = null;
      }

      if (needsRender) {
        renderTimer();
      }

      for (i = 0; i < finishedList.length; i++) {
        if (!isRinging) {
          triggerAlarmOverlay(finishedList[i].title, finishedList[i].subtitle, 'timer');
        } else {
          pendingTimerAlerts.push(finishedList[i]);
        }
      }
    }, 200);
  }

  function stopMasterTickIfIdle() {
    if (!hasAnyRunningTimer() && timerTickInterval) {
      window.clearInterval(timerTickInterval);
      timerTickInterval = null;
    }
    timerRunning = hasAnyRunningTimer();
  }

  function startTimer() {
    var t = getActiveTimer();
    if (t.remainingSeconds <= 0) {
      t.remainingSeconds = t.selectedPreset;
      t.totalSeconds = t.selectedPreset;
    }
    ensureAudioContext();
    setSoundButtonEnabled();
    t.running = true;
    t.endTimestamp = Date.now() + t.remainingSeconds * 1000;
    ensureMasterTimerTick();
    renderTimer();
  }

  function pauseTimer() {
    var t = getActiveTimer();
    if (!t.running) return;
    var leftMs = t.endTimestamp - Date.now();
    t.remainingSeconds = Math.max(0, Math.ceil(leftMs / 1000));
    t.running = false;
    t.endTimestamp = 0;
    stopMasterTickIfIdle();
    renderTimer();
  }

  function selectTimerPreset(seconds, label) {
    var t = getActiveTimer();
    t.running = false;
    t.endTimestamp = 0;
    t.selectedPreset = seconds;
    t.selectedLabel = label;
    t.totalSeconds = seconds;
    t.remainingSeconds = seconds;
    stopMasterTickIfIdle();
    renderTimer();
  }

  function addNewTimerSlot() {
    if (timers.length >= MAX_TIMERS) return;
    var nextNum = getNextTimerNumber();
    timers.push({
      num: nextNum,
      selectedPreset: 600, // New timer starts at 10:00 (handy for 국/찜!)
      selectedLabel: '10분',
      totalSeconds: 600,
      remainingSeconds: 600,
      running: false,
      endTimestamp: 0
    });
    activeTimerIndex = timers.length - 1;
    renderTimer();
  }

  function removeTimerSlot(idx) {
    if (timers.length <= 1) return;
    if (idx < 0 || idx >= timers.length) return;
    timers.splice(idx, 1);
    if (activeTimerIndex >= timers.length) {
      activeTimerIndex = timers.length - 1;
    } else if (activeTimerIndex > idx) {
      activeTimerIndex -= 1;
    }
    stopMasterTickIfIdle();
    renderTimer();
  }

  if (timerSlotsBar) {
    timerSlotsBar.addEventListener('click', function (e) {
      var target = e.target;
      while (target && target !== timerSlotsBar) {
        if (target.id === 'addTimerSlotBtn') {
          e.stopPropagation();
          addNewTimerSlot();
          return;
        }
        var delAttr = target.getAttribute && target.getAttribute('data-del-idx');
        if (delAttr !== null && delAttr !== '') {
          e.stopPropagation();
          removeTimerSlot(parseInt(delAttr, 10));
          return;
        }
        var idxAttr = target.getAttribute && target.getAttribute('data-timer-idx');
        if (idxAttr !== null && idxAttr !== '') {
          e.stopPropagation();
          activeTimerIndex = parseInt(idxAttr, 10);
          renderTimer();
          return;
        }
        target = target.parentNode;
      }
    });
  }

  timerPresetsContainer.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || target.tagName !== 'BUTTON') return;
    var sec = parseInt(target.getAttribute('data-seconds'), 10);
    if (!isNaN(sec)) {
      selectTimerPreset(sec, target.textContent);
    }
  });

  function adjustActiveTimer(deltaSeconds) {
    var t = getActiveTimer();
    if (t.running) {
      var maxLeftMs = 5940 * 1000;
      var nextLeftMs = (t.endTimestamp - Date.now()) + deltaSeconds * 1000;
      if (nextLeftMs < 10000) nextLeftMs = 10000;
      if (nextLeftMs > maxLeftMs) nextLeftMs = maxLeftMs;
      t.endTimestamp = Date.now() + nextLeftMs;
      t.remainingSeconds = Math.ceil(nextLeftMs / 1000);
      if (t.remainingSeconds > t.totalSeconds) {
        t.totalSeconds = t.remainingSeconds;
      }
    } else {
      t.remainingSeconds = clamp(t.remainingSeconds + deltaSeconds, 60, 5940);
      t.totalSeconds = t.remainingSeconds;
      t.selectedPreset = t.remainingSeconds;
      t.selectedLabel = Math.floor(t.remainingSeconds / 60) + '분';
    }
    renderTimer();
  }

  if (timerMinus10Btn) {
    timerMinus10Btn.addEventListener('click', function () {
      adjustActiveTimer(-600);
    });
  }

  timerMinusBtn.addEventListener('click', function () {
    adjustActiveTimer(-60);
  });

  timerPlusBtn.addEventListener('click', function () {
    adjustActiveTimer(60);
  });

  if (timerPlus10Btn) {
    timerPlus10Btn.addEventListener('click', function () {
      adjustActiveTimer(600);
    });
  }

  timerStartPauseBtn.addEventListener('click', function () {
    var t = getActiveTimer();
    if (t.running) {
      pauseTimer();
    } else {
      startTimer();
    }
  });

  timerResetBtn.addEventListener('click', function () {
    var t = getActiveTimer();
    t.running = false;
    t.endTimestamp = 0;
    t.totalSeconds = t.selectedPreset;
    t.remainingSeconds = t.selectedPreset;
    stopMasterTickIfIdle();
    renderTimer();
  });

  /* ----------------------------------------------------------
     6. Digital Photo Frame (IndexedDB Permanent Storage + Auto Compress + photos/ Fallback)
     ---------------------------------------------------------- */
  var SLIDE_INTERVAL_MS = 10000;
  var PHOTO_DB_NAME = 'kitchen_dashboard_photos_v1';
  var PHOTO_STORE_NAME = 'photos';
  var PHOTO_MAX_EDGE = 1200; // Retina-crisp & memory-friendly for iPad Air 2

  var photoStage = $('photoStage');
  var photoLayerA = $('photoLayerA');
  var photoLayerB = $('photoLayerB');
  var photoPlaceholder = $('photoPlaceholder');
  var photoCaption = $('photoCaption');
  var photoCounterBadge = $('photoCounterBadge');
  var photoTopActions = $('photoTopActions');
  var photoManageBtn = $('photoManageBtn');
  var photoAddBtn = $('photoAddBtn');
  var photoFileInput = $('photoFileInput');
  var photoMgrFileInput = $('photoMgrFileInput');

  var photoMgrSheet = $('photoMgrSheet');
  var photoMgrSub = $('photoMgrSub');
  var photoMgrGrid = $('photoMgrGrid');
  var photoMgrCloseBtn = $('photoMgrCloseBtn');
  var photoMgrAddBtn = $('photoMgrAddBtn');
  var photoMgrClearBtn = $('photoMgrClearBtn');
  var photoMgrSaveBtn = $('photoMgrSaveBtn');

  var photoLightbox = $('photoLightbox');
  var lightboxImg = $('lightboxImg');
  var lightboxCounter = $('lightboxCounter');
  var lightboxCloseBtn = $('lightboxCloseBtn');
  var lightboxPrevBtn = $('lightboxPrevBtn');
  var lightboxNextBtn = $('lightboxNextBtn');
  var isLightboxOpen = false;

  var defaultPhotoItems = [];
  var savedPhotoItems = []; // Stored permanently in IndexedDB
  var photoItems = [];      // Active slideshow items (savedPhotoItems if any, else defaultPhotoItems)
  var currentPhotoIndex = 0;
  var activeLayerIsA = true;
  var slideTimer = null;

  function cleanCaptionFromPath(path) {
    var parts = path.split('/');
    var filename = parts[parts.length - 1] || '';
    try {
      filename = decodeURIComponent(filename);
    } catch (e) {
      // Keep original filename
    }
    var dotIdx = filename.lastIndexOf('.');
    var base = dotIdx > 0 ? filename.substring(0, dotIdx) : filename;
    return base.replace(/[_-]+/g, ' ');
  }

  /* --- IndexedDB Helper --- */
  function openPhotoDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB unsupported'));
        return;
      }
      try {
        var req = window.indexedDB.open(PHOTO_DB_NAME, 1);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(PHOTO_STORE_NAME)) {
            db.createObjectStore(PHOTO_STORE_NAME, { keyPath: 'id' });
          }
        };
        req.onsuccess = function (e) {
          resolve(e.target.result);
        };
        req.onerror = function (e) {
          reject(e.target.error || new Error('IndexedDB open failed'));
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  function idbGetAllPhotos() {
    return openPhotoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE_NAME, 'readonly');
        var store = tx.objectStore(PHOTO_STORE_NAME);
        var items = [];
        var cursorReq = store.openCursor();
        cursorReq.onsuccess = function (e) {
          var cursor = e.target.result;
          if (cursor) {
            items.push(cursor.value);
            cursor.continue();
          } else {
            items.sort(function (a, b) {
              return (a.createdAt || 0) - (b.createdAt || 0);
            });
            resolve(items);
          }
        };
        cursorReq.onerror = function (e) {
          reject(e.target.error);
        };
      });
    });
  }

  function idbSavePhoto(record) {
    return openPhotoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
        var store = tx.objectStore(PHOTO_STORE_NAME);
        var req = store.put(record);
        req.onsuccess = function () {
          resolve(record);
        };
        req.onerror = function (e) {
          reject(e.target.error);
        };
      });
    });
  }

  function idbDeletePhoto(id) {
    return openPhotoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
        var store = tx.objectStore(PHOTO_STORE_NAME);
        var req = store.delete(id);
        req.onsuccess = function () {
          resolve();
        };
        req.onerror = function (e) {
          reject(e.target.error);
        };
      });
    });
  }

  function idbClearAllPhotos() {
    return openPhotoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
        var store = tx.objectStore(PHOTO_STORE_NAME);
        var req = store.clear();
        req.onsuccess = function () {
          resolve();
        };
        req.onerror = function (e) {
          reject(e.target.error);
        };
      });
    });
  }

  /* --- Automatic Light Image Compression (Canvas -> JPEG DataURL) --- */
  function compressImageFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('File read error'));
      };
      reader.onload = function (ev) {
        var rawDataUrl = ev.target.result;
        // Keep SVGs directly without rasterizing
        if (file.type === 'image/svg+xml') {
          resolve({ dataUrl: rawDataUrl, thumbUrl: rawDataUrl });
          return;
        }
        var img = new Image();
        img.onerror = function () {
          // Fallback to original dataUrl if decode fails
          resolve({ dataUrl: rawDataUrl, thumbUrl: rawDataUrl });
        };
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width || 0;
            var h = img.naturalHeight || img.height || 0;
            if (!w || !h) {
              resolve({ dataUrl: rawDataUrl, thumbUrl: rawDataUrl });
              return;
            }
            var scale = 1;
            if (w > PHOTO_MAX_EDGE || h > PHOTO_MAX_EDGE) {
              scale = PHOTO_MAX_EDGE / Math.max(w, h);
            }
            var targetW = Math.max(1, Math.round(w * scale));
            var targetH = Math.max(1, Math.round(h * scale));

            var canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);

            var compressed = canvas.toDataURL('image/jpeg', 0.82);

            // Generate lightweight 280px thumbnail for instant Photo Manager scrolling on iPad Air 2
            var THUMB_MAX = 280;
            var tScale = (w > THUMB_MAX || h > THUMB_MAX) ? (THUMB_MAX / Math.max(w, h)) : 1;
            var tw = Math.max(1, Math.round(w * tScale));
            var th = Math.max(1, Math.round(h * tScale));
            var tCanvas = document.createElement('canvas');
            tCanvas.width = tw;
            tCanvas.height = th;
            var tCtx = tCanvas.getContext('2d');
            tCtx.fillStyle = '#FFFFFF';
            tCtx.fillRect(0, 0, tw, th);
            tCtx.drawImage(canvas, 0, 0, tw, th);
            var thumbCompressed = tCanvas.toDataURL('image/jpeg', 0.72);

            resolve({ dataUrl: compressed, thumbUrl: thumbCompressed });
          } catch (err) {
            resolve({ dataUrl: rawDataUrl, thumbUrl: rawDataUrl });
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function shuffleArrayCopy(arr, avoidFirstIdOrUrl) {
    var copy = arr.slice();
    var i, j, tmp;
    for (i = copy.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    // Avoid showing the same photo twice in a row when reshuffling
    if (copy.length > 1 && avoidFirstIdOrUrl) {
      var firstKey = copy[0].id || copy[0].url;
      if (firstKey === avoidFirstIdOrUrl) {
        tmp = copy[0];
        copy[0] = copy[copy.length - 1];
        copy[copy.length - 1] = tmp;
      }
    }
    return copy;
  }

  function syncActivePhotoList(jumpToIndex, immediate) {
    var baseList = savedPhotoItems.length > 0 ? savedPhotoItems : defaultPhotoItems;
    if (typeof jumpToIndex === 'number' && jumpToIndex > 0 && jumpToIndex < baseList.length) {
      // Put newly added photo first, shuffle the rest
      var pinned = baseList[jumpToIndex];
      var rest = [];
      var k;
      for (k = 0; k < baseList.length; k++) {
        if (k !== jumpToIndex) rest.push(baseList[k]);
      }
      photoItems = [pinned].concat(shuffleArrayCopy(rest));
    } else {
      photoItems = shuffleArrayCopy(baseList);
    }
    showPhotoAt(0, !!immediate);
    resetSlideshowTimer();
    photoMgrDirty = true;
    if (photoMgrSheet && photoMgrSheet.className.indexOf('visible') !== -1) {
      renderPhotoManager(true);
    }
  }

  function showPhotoAt(index, immediate) {
    if (!photoItems.length) {
      photoPlaceholder.className = 'photo-placeholder visible';
      photoLayerA.className = 'photo-layer';
      photoLayerB.className = 'photo-layer';
      photoCounterBadge.textContent = '0 / 0';
      if (photoCaption) photoCaption.textContent = '';
      return;
    }

    photoPlaceholder.className = 'photo-placeholder';
    currentPhotoIndex = ((index % photoItems.length) + photoItems.length) % photoItems.length;
    var item = photoItems[currentPhotoIndex];

    var nextLayer = activeLayerIsA ? photoLayerB : photoLayerA;
    var prevLayer = activeLayerIsA ? photoLayerA : photoLayerB;

    if (immediate) {
      photoLayerA.src = item.url;
      photoLayerA.className = 'photo-layer active';
      photoLayerB.className = 'photo-layer';
      activeLayerIsA = true;
    } else {
      nextLayer.onload = function () {
        nextLayer.className = 'photo-layer active';
        prevLayer.className = 'photo-layer';
        activeLayerIsA = !activeLayerIsA;
      };
      nextLayer.src = item.url;
      if (nextLayer.complete) {
        nextLayer.className = 'photo-layer active';
        prevLayer.className = 'photo-layer';
        activeLayerIsA = !activeLayerIsA;
      }
    }

    photoCounterBadge.textContent = (currentPhotoIndex + 1) + ' / ' + photoItems.length;
    if (photoCaption) photoCaption.textContent = '';

    if (isLightboxOpen && lightboxImg) {
      lightboxImg.src = item.url;
      lightboxCounter.textContent = (currentPhotoIndex + 1) + ' / ' + photoItems.length;
    }
  }

  function openPhotoLightbox() {
    if (!photoItems.length || !photoLightbox) return;
    isLightboxOpen = true;
    var item = photoItems[currentPhotoIndex];
    lightboxImg.src = item.url;
    lightboxCounter.textContent = (currentPhotoIndex + 1) + ' / ' + photoItems.length;
    var showNav = photoItems.length > 1 ? 'block' : 'none';
    if (lightboxPrevBtn) lightboxPrevBtn.style.display = showNav;
    if (lightboxNextBtn) lightboxNextBtn.style.display = showNav;
    photoLightbox.className = 'photo-lightbox visible';
    photoLightbox.setAttribute('aria-hidden', 'false');
  }

  function closePhotoLightbox() {
    if (!isLightboxOpen || !photoLightbox) return;
    isLightboxOpen = false;
    photoLightbox.className = 'photo-lightbox';
    photoLightbox.setAttribute('aria-hidden', 'true');
  }

  function advancePhotoRandomDeck() {
    if (photoItems.length <= 1) return;
    if (currentPhotoIndex + 1 >= photoItems.length) {
      // Completed a full shuffled cycle -> reshuffle for next cycle without repeating last photo
      var lastItem = photoItems[currentPhotoIndex];
      var lastKey = lastItem ? (lastItem.id || lastItem.url) : '';
      var baseList = savedPhotoItems.length > 0 ? savedPhotoItems : defaultPhotoItems;
      photoItems = shuffleArrayCopy(baseList, lastKey);
      showPhotoAt(0, false);
    } else {
      showPhotoAt(currentPhotoIndex + 1, false);
    }
  }

  function resetSlideshowTimer() {
    if (slideTimer) {
      window.clearInterval(slideTimer);
      slideTimer = null;
    }
    if (photoItems.length > 1 && !isSleepMode) {
      slideTimer = window.setInterval(function () {
        advancePhotoRandomDeck();
      }, SLIDE_INTERVAL_MS);
    }
  }

  /* --- Photo Manager Sheet UI (Checkbox Selection + Save, Chunked 4x5 Pagination) --- */
  var PHOTO_MGR_PAGE_SIZE = 20;
  var photoMgrDirty = true;
  var photoMgrOpenedAt = 0;
  var photoMgrRenderToken = 0;
  var photoMgrShownLimit = PHOTO_MGR_PAGE_SIZE;
  var photoMgrUncheckedIds = {};

  function getUncheckedCount() {
    var cnt = 0;
    var i;
    for (i = 0; i < savedPhotoItems.length; i++) {
      if (photoMgrUncheckedIds[savedPhotoItems[i].id]) {
        cnt += 1;
      }
    }
    return cnt;
  }

  function updatePhotoMgrSelectionSummary() {
    var total = savedPhotoItems.length;
    if (total === 0) {
      photoMgrSub.textContent = '현재 기본 샘플 사진 사용 중 · 사진을 추가하면 기기에 영구 저장됩니다';
      if (photoMgrClearBtn) {
        photoMgrClearBtn.textContent = '전체 해제';
        photoMgrClearBtn.disabled = true;
      }
      if (photoMgrSaveBtn) {
        photoMgrSaveBtn.textContent = '저장';
        photoMgrSaveBtn.className = 'photo-mgr-save-btn';
      }
      return;
    }

    var unchecked = getUncheckedCount();
    var selected = total - unchecked;
    if (unchecked > 0) {
      photoMgrSub.textContent = '총 ' + total + '장 중 ' + selected + '장 선택됨 · ' + unchecked + '장 제외 예정 (저장 시 반영)';
    } else {
      photoMgrSub.textContent = '총 ' + total + '장 모두 선택됨 · 제외할 사진을 눌러 체크를 해제하세요';
    }

    if (photoMgrClearBtn) {
      photoMgrClearBtn.disabled = false;
      photoMgrClearBtn.textContent = selected === 0 ? '전체 선택' : '전체 해제';
    }
    if (photoMgrSaveBtn) {
      if (unchecked > 0) {
        photoMgrSaveBtn.textContent = '저장 (' + unchecked + '장 제외)';
        photoMgrSaveBtn.className = 'photo-mgr-save-btn has-removals';
      } else {
        photoMgrSaveBtn.textContent = '저장';
        photoMgrSaveBtn.className = 'photo-mgr-save-btn';
      }
    }
  }

  function buildThumbNode(item) {
    var isUnchecked = !!photoMgrUncheckedIds[item.id];
    var wrap = document.createElement('div');
    wrap.className = isUnchecked ? 'photo-thumb-item is-unchecked' : 'photo-thumb-item';
    wrap.setAttribute('data-photo-id', item.id);
    wrap.setAttribute('role', 'checkbox');
    wrap.setAttribute('aria-checked', isUnchecked ? 'false' : 'true');
    var img = document.createElement('img');
    img.className = 'photo-thumb-img';
    img.alt = '저장된 사진';
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    img.src = item.thumbUrl || item.url;
    var checkBadge = document.createElement('span');
    checkBadge.className = 'photo-thumb-check';
    checkBadge.setAttribute('aria-hidden', 'true');
    checkBadge.textContent = '✓';
    wrap.appendChild(img);
    wrap.appendChild(checkBadge);
    return wrap;
  }

  function syncVisibleThumbCheckStates() {
    if (!photoMgrGrid) return;
    var nodes = photoMgrGrid.querySelectorAll('.photo-thumb-item');
    var i, id, isUnchecked;
    for (i = 0; i < nodes.length; i++) {
      id = nodes[i].getAttribute('data-photo-id');
      isUnchecked = !!photoMgrUncheckedIds[id];
      nodes[i].className = isUnchecked ? 'photo-thumb-item is-unchecked' : 'photo-thumb-item';
      nodes[i].setAttribute('aria-checked', isUnchecked ? 'false' : 'true');
    }
    updatePhotoMgrSelectionSummary();
  }

  function renderPhotoManagerRange(startIdx, endIdx, token) {
    if (token !== photoMgrRenderToken || !photoMgrGrid) return;
    var CHUNK = 6;
    var sliceEnd = Math.min(endIdx, startIdx + CHUNK);
    var total = savedPhotoItems.length;
    var frag = document.createDocumentFragment();
    var i, item;
    for (i = startIdx; i < sliceEnd; i++) {
      // Show newest-added photos first at the top of the manager grid
      item = savedPhotoItems[total - 1 - i];
      if (item) {
        frag.appendChild(buildThumbNode(item));
      }
    }
    photoMgrGrid.appendChild(frag);

    if (sliceEnd < endIdx) {
      window.setTimeout(function () {
        renderPhotoManagerRange(sliceEnd, endIdx, token);
      }, 16);
    }
  }

  function renderPhotoManager(forceRender) {
    if (!photoMgrGrid) return;
    if (!forceRender && !photoMgrDirty) return;
    photoMgrDirty = false;
    photoMgrRenderToken += 1;
    var token = photoMgrRenderToken;

    updatePhotoMgrSelectionSummary();

    if (savedPhotoItems.length === 0) {
      photoMgrGrid.innerHTML =
        '<div class="photo-mgr-empty">' +
        '아직 저장된 내 사진이 없습니다.<br>' +
        '아래 <strong>+ 사진 추가</strong> 버튼으로 아이패드 사진첩에서 사진을 고르면<br>' +
        '자동으로 가볍게 압축되어 새로고침 후에도 계속 유지됩니다.' +
        '</div>';
      return;
    }

    photoMgrGrid.innerHTML = '';
    photoMgrGrid.scrollTop = 0;
    renderPhotoManagerRange(0, savedPhotoItems.length, token);
  }

  function openPhotoManager() {
    photoMgrOpenedAt = Date.now();
    photoMgrUncheckedIds = {};
    photoMgrSheet.className = 'photo-mgr-sheet visible';
    photoMgrSheet.setAttribute('aria-hidden', 'false');
    // Force immediate WebKit composite commit on iPadOS 15 before populating thumbnails
    void photoMgrSheet.offsetHeight;
    if (photoMgrDirty) {
      window.setTimeout(function () {
        renderPhotoManager(true);
      }, 30);
    } else {
      syncVisibleThumbCheckStates();
    }
  }

  function closePhotoManager() {
    photoMgrSheet.className = 'photo-mgr-sheet';
    photoMgrSheet.setAttribute('aria-hidden', 'true');
  }

  function loadDefaultFolderPhotos() {
    var host = window.location.hostname || '';
    var isLocalServer =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /^192\.168\./.test(host) ||
      /^10\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);

    var fetchManifest = function () {
      return fetch('photos/manifest.json').then(function (res) {
        if (!res.ok) throw new Error('No manifest');
        return res.json();
      });
    };

    var sourceReq = isLocalServer
      ? fetch('/api/photos')
          .then(function (res) {
            if (!res.ok) throw new Error('No /api/photos');
            return res.json();
          })
          .catch(fetchManifest)
      : fetchManifest();

    return sourceReq
      .then(function (data) {
        var list = data && data.photos ? data.photos : [];
        var normalized = [];
        var i;
        for (i = 0; i < list.length; i++) {
          var entry = list[i];
          if (typeof entry === 'string') {
            normalized.push({ url: entry, caption: cleanCaptionFromPath(entry) });
          } else if (entry && entry.url) {
            normalized.push({
              url: entry.url,
              caption: entry.caption || cleanCaptionFromPath(entry.url)
            });
          }
        }
        return normalized;
      })
      .catch(function () {
        return [];
      });
  }

  function loadPhotosList() {
    var defaultReq = loadDefaultFolderPhotos();
    var savedReq = idbGetAllPhotos().catch(function () {
      return [];
    });

    Promise.all([defaultReq, savedReq]).then(function (results) {
      defaultPhotoItems = results[0] || [];
      var rawSaved = results[1] || [];
      savedPhotoItems = [];
      var i;
      for (i = 0; i < rawSaved.length; i++) {
        savedPhotoItems.push({
          id: rawSaved[i].id,
          url: rawSaved[i].dataUrl,
          thumbUrl: rawSaved[i].thumbUrl || '',
          caption: rawSaved[i].caption || ''
        });
      }
      syncActivePhotoList(0, true);
    });
  }

  photoStage.addEventListener('click', function () {
    if (photoItems.length > 0) {
      openPhotoLightbox();
    }
  });

  if (lightboxCloseBtn) {
    lightboxCloseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closePhotoLightbox();
    });
  }

  if (lightboxPrevBtn) {
    lightboxPrevBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (photoItems.length > 1) {
        showPhotoAt(currentPhotoIndex - 1, false);
        resetSlideshowTimer();
      }
    });
  }

  if (lightboxNextBtn) {
    lightboxNextBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (photoItems.length > 1) {
        advancePhotoRandomDeck();
        resetSlideshowTimer();
      }
    });
  }

  if (photoLightbox) {
    photoLightbox.addEventListener('click', function (e) {
      if (e.target === photoLightbox || e.target === $('lightboxBody')) {
        closePhotoLightbox();
      }
    });
  }

  if (photoTopActions) {
    photoTopActions.addEventListener('click', function (e) {
      e.stopPropagation();
    });
  }

  /*
   * Coordinate-based 'Manage' tap detection at the document capture phase.
   * Does NOT depend on which element iPadOS WebKit hit-tests, so the 1st tap always opens the manager.
   */
  var manageClickSuppressUntil = 0;

  function isSheetVisible(el) {
    return !!(el && el.className && el.className.indexOf('visible') !== -1);
  }

  function tryOpenManagerAtPoint(x, y) {
    if (!photoManageBtn) return false;
    if (isSleepMode || isRinging || isLightboxOpen || isClockFsOpen || isWeatherFsOpen || isTimerFsOpen || isScheduleFsOpen) return false;
    if (isSheetVisible(photoMgrSheet) || isSheetVisible(soundModalSheet) || isSheetVisible(scheduleModalSheet)) return false;
    if (activePageIndex !== 0) return false;
    var r = photoManageBtn.getBoundingClientRect();
    if (!r || !r.width || !r.height) return false;
    var pad = 10;
    if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) {
      manageClickSuppressUntil = Date.now() + 700;
      openPhotoManager();
      return true;
    }
    return false;
  }

  document.addEventListener('touchstart', function (e) {
    if (!e.touches || e.touches.length !== 1) return;
    if (tryOpenManagerAtPoint(e.touches[0].clientX, e.touches[0].clientY)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true, passive: false });

  document.addEventListener('click', function (e) {
    // Swallow the delayed ghost click that follows the opening touch
    if (Date.now() < manageClickSuppressUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (tryOpenManagerAtPoint(e.clientX, e.clientY)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  if (photoMgrCloseBtn) {
    photoMgrCloseBtn.addEventListener('click', closePhotoManager);
  }

  if (photoMgrSheet) {
    photoMgrSheet.addEventListener('click', function (e) {
      if (Date.now() - photoMgrOpenedAt < 700) return;
      if (e.target === photoMgrSheet) {
        closePhotoManager();
      }
    });
  }

  if (photoMgrClearBtn) {
    photoMgrClearBtn.addEventListener('click', function () {
      if (!savedPhotoItems.length) return;
      var unchecked = getUncheckedCount();
      var selectAll = (unchecked === savedPhotoItems.length);
      var i;
      photoMgrUncheckedIds = {};
      if (!selectAll) {
        for (i = 0; i < savedPhotoItems.length; i++) {
          photoMgrUncheckedIds[savedPhotoItems[i].id] = true;
        }
      }
      syncVisibleThumbCheckStates();
    });
  }

  if (photoMgrSaveBtn) {
    photoMgrSaveBtn.addEventListener('click', function () {
      var toRemove = [];
      var kept = [];
      var i;
      for (i = 0; i < savedPhotoItems.length; i++) {
        if (photoMgrUncheckedIds[savedPhotoItems[i].id]) {
          toRemove.push(savedPhotoItems[i].id);
        } else {
          kept.push(savedPhotoItems[i]);
        }
      }

      if (toRemove.length === 0) {
        closePhotoManager();
        return;
      }

      var delChain = Promise.resolve();
      for (i = 0; i < toRemove.length; i++) {
        (function (pid) {
          delChain = delChain.then(function () {
            return idbDeletePhoto(pid).catch(function () {});
          });
        })(toRemove[i]);
      }

      delChain.then(function () {
        savedPhotoItems = kept;
        photoMgrUncheckedIds = {};
        syncActivePhotoList(0, true);
        closePhotoManager();
        if (kept.length === 0) {
          showVoiceToast('선택 해제된 ' + toRemove.length + '장을 제외하고 기본 사진으로 복원했습니다.', false);
        } else {
          showVoiceToast(toRemove.length + '장 제외 · ' + kept.length + '장으로 저장되었습니다.', false);
        }
      });
    });
  }

  if (photoMgrGrid) {
    photoMgrGrid.addEventListener('click', function (e) {
      var target = e.target;
      while (target && target !== photoMgrGrid) {
        if (target.id === 'photoMgrMoreBtn') {
          var prevEnd = photoMgrShownLimit;
          photoMgrShownLimit = Math.min(savedPhotoItems.length, photoMgrShownLimit + PHOTO_MGR_PAGE_SIZE);
          renderPhotoManagerRange(prevEnd, photoMgrShownLimit, photoMgrRenderToken);
          return;
        }
        var photoId = target.getAttribute && target.getAttribute('data-photo-id');
        if (photoId) {
          if (photoMgrUncheckedIds[photoId]) {
            delete photoMgrUncheckedIds[photoId];
            target.className = 'photo-thumb-item';
            target.setAttribute('aria-checked', 'true');
          } else {
            photoMgrUncheckedIds[photoId] = true;
            target.className = 'photo-thumb-item is-unchecked';
            target.setAttribute('aria-checked', 'false');
          }
          updatePhotoMgrSelectionSummary();
          return;
        }
        target = target.parentNode;
      }
    });
  }

  function handleSelectedPhotoFiles(files) {
    if (!files || !files.length) return;

    var imageFiles = [];
    var i;
    for (i = 0; i < files.length; i++) {
      if (files[i].type && files[i].type.indexOf('image/') === 0) {
        imageFiles.push(files[i]);
      }
    }
    if (!imageFiles.length) return;

    var startIndex = savedPhotoItems.length;
    showVoiceToast('사진 ' + imageFiles.length + '장 압축 및 저장 중...', false);

    // Process sequentially to avoid memory spikes on iPad Air 2
    var chain = Promise.resolve();
    var addedCount = 0;

    for (i = 0; i < imageFiles.length; i++) {
      (function (file, seq) {
        chain = chain.then(function () {
          return compressImageFile(file).then(function (imgResult) {
            var nowTs = Date.now() + seq;
            var record = {
              id: 'p_' + nowTs + '_' + Math.floor(Math.random() * 10000),
              caption: cleanCaptionFromPath(file.name),
              dataUrl: imgResult.dataUrl,
              thumbUrl: imgResult.thumbUrl,
              createdAt: nowTs
            };
            return idbSavePhoto(record)
              .catch(function () {
                return record;
              })
              .then(function () {
                savedPhotoItems.push({
                  id: record.id,
                  url: record.dataUrl,
                  thumbUrl: record.thumbUrl,
                  caption: record.caption
                });
                addedCount += 1;
              });
          });
        });
      })(imageFiles[i], i);
    }

    chain.then(function () {
      if (addedCount > 0) {
        syncActivePhotoList(startIndex, startIndex === 0);
        showVoiceToast('사진 ' + addedCount + '장이 기기에 영구 저장되었습니다.', false);
      }
    });
  }

  if (photoFileInput) {
    photoFileInput.addEventListener('change', function (e) {
      handleSelectedPhotoFiles(e.target.files);
      photoFileInput.value = '';
    });
  }

  if (photoMgrFileInput) {
    photoMgrFileInput.addEventListener('change', function (e) {
      handleSelectedPhotoFiles(e.target.files);
      photoMgrFileInput.value = '';
    });
  }

  // Drag & Drop support on Photo Frame (handy on MacBook)
  photoStage.addEventListener('dragover', function (e) {
    e.preventDefault();
    if (photoStage.className.indexOf('is-dragover') === -1) {
      photoStage.className += ' is-dragover';
    }
  });

  photoStage.addEventListener('dragleave', function () {
    photoStage.className = photoStage.className.replace(/\s*is-dragover/g, '');
  });

  photoStage.addEventListener('drop', function (e) {
    e.preventDefault();
    photoStage.className = photoStage.className.replace(/\s*is-dragover/g, '');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      handleSelectedPhotoFiles(e.dataTransfer.files);
    }
  });

  /* ----------------------------------------------------------
     7. Dark Sleep / Night Standby & 15-Minute Auto Idle Sleep
     ---------------------------------------------------------- */
  var IDLE_SLEEP_MS = 15 * 60 * 1000; // 15 minutes
  var NIGHT_START_HOUR = 22; // 22:00
  var NIGHT_END_HOUR = 7;    // 07:00

  var sleepModeBtn = $('sleepModeBtn');
  var sleepOverlay = $('sleepOverlay');
  var sleepDateEl = $('sleepDate');
  var sleepWeekdayEl = $('sleepWeekday');
  var sleepAmPmEl = $('sleepAmPm');
  var sleepHMEl = $('sleepHM');
  var sleepNyPillEl = $('sleepNyPill');
  var sleepWeatherIconEl = $('sleepWeatherIcon');
  var sleepWeatherTempEl = $('sleepWeatherTemp');
  var sleepWeatherEl = $('sleepWeather');
  var sleepDaypartsEl = $('sleepDayparts');
  var sleepPm10El = $('sleepPm10');
  var sleepPm25El = $('sleepPm25');
  var sleepRangeEl = $('sleepRange');
  var sleepTimerPill = $('sleepTimerPill');
  var sleepHintEl = $('sleepHint');

  var isSleepMode = false;
  var sleepEnteredByNight = false;
  var lastInteractionTs = Date.now();
  var idleCheckTimer = null;

  function isNightTime(now) {
    var h = now.getHours();
    return h >= NIGHT_START_HOUR || h < NIGHT_END_HOUR;
  }

  function enterSleepMode(reasonText, fromNight) {
    if (isRinging) return;
    isSleepMode = true;
    sleepEnteredByNight = !!fromNight;
    sleepOverlay.className = 'sleep-overlay visible';
    sleepOverlay.setAttribute('aria-hidden', 'false');
    if (sleepHintEl) {
      sleepHintEl.textContent = reasonText || '화면을 터치하면 대시보드로 돌아갑니다 · 15분 무입력 자동 절전';
    }
    // Pause background animations & photo slideshow while sleeping to reduce heat/CPU
    if (weatherCard.className.indexOf('is-sleeping') === -1) {
      weatherCard.className += ' is-sleeping';
    }
    if (slideTimer) {
      window.clearInterval(slideTimer);
      slideTimer = null;
    }
  }

  function exitSleepMode() {
    if (!isSleepMode) return;
    isSleepMode = false;
    sleepEnteredByNight = false;
    lastInteractionTs = Date.now();
    sleepOverlay.className = 'sleep-overlay';
    sleepOverlay.setAttribute('aria-hidden', 'true');
    weatherCard.className = weatherCard.className.replace(/\s*is-sleeping/g, '');
    resetSlideshowTimer();
  }

  function checkNightAutoSleep(now) {
    if (isRinging) return;
    if (isNightTime(now)) {
      // During night hours (22:00~07:00), enter dark standby if idle for 15 min (and no active timer)
      if (!isSleepMode && !timerRunning && (Date.now() - lastInteractionTs >= IDLE_SLEEP_MS)) {
        enterSleepMode('야간 절전 모드 (22:00~07:00) · 화면을 터치하면 깨어납니다', true);
      }
    } else if (isSleepMode && sleepEnteredByNight) {
      // Automatically wake up at 07:00 AM if entered by night auto-sleep
      exitSleepMode();
    }
  }

  function startIdleSleepWatcher() {
    if (idleCheckTimer) {
      window.clearInterval(idleCheckTimer);
    }
    idleCheckTimer = window.setInterval(function () {
      if (isSleepMode || isRinging || timerRunning) return;
      if (Date.now() - lastInteractionTs >= IDLE_SLEEP_MS) {
        var now = new Date();
        if (isNightTime(now)) {
          enterSleepMode('야간 절전 모드 (22:00~07:00) · 화면을 터치하면 깨어납니다', true);
        } else {
          enterSleepMode('15분 무입력 절전 모드 · 화면을 터치하면 대시보드로 돌아갑니다', false);
        }
      }
    }, 10000);
  }

  function recordUserActivity() {
    if (!isSleepMode) {
      lastInteractionTs = Date.now();
    }
  }

  if (sleepModeBtn) {
    sleepModeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      enterSleepMode('절전 모드 · 화면을 터치하면 대시보드로 돌아갑니다', false);
    });
  }

  if (sleepOverlay) {
    sleepOverlay.addEventListener('click', function (e) {
      e.stopPropagation();
      exitSleepMode();
    });
  }

  document.addEventListener('touchstart', recordUserActivity, false);
  document.addEventListener('mousedown', recordUserActivity, false);

  /* ----------------------------------------------------------
     8. Toast Notification Helper
     ---------------------------------------------------------- */
  var voiceToast = $('voiceToast');
  var toastTimer = null;

  function showVoiceToast(message, isError) {
    if (!voiceToast) return;
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    voiceToast.textContent = message;
    voiceToast.className = isError ? 'voice-toast visible is-error' : 'voice-toast visible';
    toastTimer = window.setTimeout(function () {
      voiceToast.className = 'voice-toast';
    }, 3200);
  }

  /* ----------------------------------------------------------
     9. 2-Page Horizontal Swipe & Daughter's Schedule Viewer
        Supports OneDrive Excel Embed (<iframe ...> or URL) & Google Sheets
     ---------------------------------------------------------- */
  var SCHEDULE_STORAGE_KEY = 'kitchen_dashboard_schedule_v1';
  var topBar = $('topBar');
  var pagesViewport = $('pagesViewport');
  var pagesTrack = $('pagesTrack');
  var navDashboardBtn = $('navDashboardBtn');
  var navScheduleBtn = $('navScheduleBtn');
  var navRecipeBtn = $('navRecipeBtn');
  var navRouletteBtn = $('navRouletteBtn');

  var scheduleCard = $('scheduleCard');
  var scheduleCardAnchor = $('scheduleCardAnchor');
  var scheduleTitleDisplay = $('scheduleTitleDisplay');
  var scheduleSourceBadge = $('scheduleSourceBadge');
  var scheduleZoomGroup = $('scheduleZoomGroup');
  var scheduleZoomOutBtn = $('scheduleZoomOutBtn');
  var scheduleZoomResetBtn = $('scheduleZoomResetBtn');
  var scheduleZoomInBtn = $('scheduleZoomInBtn');
  var scheduleFsBtn = $('scheduleFsBtn');
  var scheduleFsToolbar = $('scheduleFsToolbar');
  var scheduleFsZoomGroup = $('scheduleFsZoomGroup');
  var scheduleFsZoomOutBtn = $('scheduleFsZoomOutBtn');
  var scheduleFsZoomResetBtn = $('scheduleFsZoomResetBtn');
  var scheduleFsZoomInBtn = $('scheduleFsZoomInBtn');
  var scheduleFsCloseBtn = $('scheduleFsCloseBtn');
  var scheduleReloadBtn = $('scheduleReloadBtn');
  var scheduleConfigBtn = $('scheduleConfigBtn');
  var scheduleConnectBtn = $('scheduleConnectBtn');
  var scheduleEmptyState = $('scheduleEmptyState');
  var scheduleImgWrap = $('scheduleImgWrap');
  var scheduleImg = $('scheduleImg');
  var scheduleIframe = $('scheduleIframe');
  var scheduleCsvWrap = $('scheduleCsvWrap');
  var scheduleZoom = 1.0;
  var scheduleBaseW = 0;

  var scheduleModalSheet = $('scheduleModalSheet');
  var scheduleModalCloseBtn = $('scheduleModalCloseBtn');
  var scheduleConfigForm = $('scheduleConfigForm');
  var scheduleTitleInput = $('scheduleTitleInput');
  var scheduleUrlInput = $('scheduleUrlInput');
  var scheduleUrlLen = $('scheduleUrlLen');
  var scheduleUnlinkBtn = $('scheduleUnlinkBtn');

  var activePageIndex = 0; // 0 = Dashboard, 1 = Schedule, 2 = Recipe
  var PAGE_COUNT = 4;
  var scheduleConfig = {
    title: '우리 아이 스케줄',
    url: ''
  };

  function setNavBtnState(btn, isActive) {
    if (!btn) return;
    btn.className = isActive ? 'page-switch-btn active' : 'page-switch-btn';
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  }

  function goToPage(pageIdx) {
    var idx = parseInt(pageIdx, 10);
    if (isNaN(idx) || idx < 0) idx = 0;
    if (idx > PAGE_COUNT - 1) idx = PAGE_COUNT - 1;
    activePageIndex = idx;
    if (pagesTrack) {
      pagesTrack.className = idx === 1
        ? 'pages-track show-schedule'
        : (idx === 2 ? 'pages-track show-recipe' : (idx === 3 ? 'pages-track show-roulette' : 'pages-track'));
    }
    setNavBtnState(navDashboardBtn, idx === 0);
    setNavBtnState(navScheduleBtn, idx === 1);
    setNavBtnState(navRecipeBtn, idx === 2);
    setNavBtnState(navRouletteBtn, idx === 3);
  }

  if (navDashboardBtn) {
    navDashboardBtn.addEventListener('click', function () {
      goToPage(0);
    });
  }
  if (navScheduleBtn) {
    navScheduleBtn.addEventListener('click', function () {
      goToPage(1);
    });
  }
  if (navRecipeBtn) {
    navRecipeBtn.addEventListener('click', function () {
      goToPage(2);
    });
  }
  if (navRouletteBtn) {
    navRouletteBtn.addEventListener('click', function () {
      goToPage(3);
    });
  }
  if (topStatusPills) {
    topStatusPills.addEventListener('click', function (e) {
      var target = e.target;
      while (target && target !== topStatusPills) {
        var idxAttr = target.getAttribute && target.getAttribute('data-top-timer-idx');
        if (idxAttr !== null && idxAttr !== '') {
          var idx = parseInt(idxAttr, 10);
          if (!isNaN(idx) && idx >= 0 && idx < timers.length) {
            activeTimerIndex = idx;
            renderTimer();
          }
          goToPage(0);
          return;
        }
        target = target.parentNode;
      }
    });
  }

  // Horizontal touch swipe between Page 0 and Page 1 (works on viewport & topBar)
  var swipeStartX = 0;
  var swipeStartY = 0;
  var swipeTracking = false;

  function onSwipeStart(e) {
    if (isSleepMode || isRinging || isLightboxOpen || isClockFsOpen || isWeatherFsOpen || isTimerFsOpen || isScheduleFsOpen) return;
    // Do not hijack pan/scroll when schedule PDF image is zoomed in
    if (activePageIndex === 1 && scheduleZoom > 1.02 && e.currentTarget === pagesViewport) return;
    if (!e.touches || e.touches.length !== 1) return;
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
    swipeTracking = true;
  }

  function onSwipeEnd(e) {
    if (!swipeTracking) return;
    swipeTracking = false;
    if (!e.changedTouches || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - swipeStartX;
    var dy = e.changedTouches[0].clientY - swipeStartY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0 && activePageIndex < PAGE_COUNT - 1) {
        goToPage(activePageIndex + 1);
      } else if (dx > 0 && activePageIndex > 0) {
        goToPage(activePageIndex - 1);
      }
    }
  }

  if (pagesViewport) {
    pagesViewport.addEventListener('touchstart', onSwipeStart, false);
    pagesViewport.addEventListener('touchend', onSwipeEnd, false);
  }
  if (topBar) {
    topBar.addEventListener('touchstart', onSwipeStart, false);
    topBar.addEventListener('touchend', onSwipeEnd, false);
  }

  function extractScheduleUrl(rawInput) {
    var trimmed = (rawInput || '').trim();
    if (!trimmed) return '';
    // Match double-quoted src="..." FIRST so single quotes inside (e.g. Item='202612'!Print_Area) are never truncated!
    var dqMatch = trimmed.match(/src\s*=\s*"([^"]+)"/i);
    if (dqMatch && dqMatch[1]) {
      trimmed = dqMatch[1];
    } else {
      var sqMatch = trimmed.match(/src\s*=\s*'([^']+)'/i);
      if (sqMatch && sqMatch[1]) {
        trimmed = sqMatch[1];
      }
    }
    trimmed = trimmed.replace(/&amp;/g, '&').replace(/\s+/g, '').trim();
    // Auto-convert Google Drive share links into lightweight /preview embed URLs (works great on iPadOS 15!)
    var gdriveFileM = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
    if (!gdriveFileM) {
      gdriveFileM = trimmed.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
    }
    if (gdriveFileM && gdriveFileM[1]) {
      var rkMatch = trimmed.match(/[?&]resourcekey=([^&#]+)/i);
      var rkQuery = rkMatch && rkMatch[1] ? '?resourcekey=' + rkMatch[1] : '';
      return 'https://drive.google.com/file/d/' + gdriveFileM[1] + '/preview' + rkQuery;
    }
    // Encode raw single quotes so iframe src stays valid
    trimmed = trimmed.replace(/'/g, '%27');
    return trimmed;
  }

  function getGoogleDriveFileId(url) {
    if (!url) return '';
    var m = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
    if (!m) m = url.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
    if (!m) m = url.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/i);
    return m && m[1] ? m[1] : '';
  }

  function detectScheduleType(url) {
    if (!url) return 'none';
    if (/output=csv/i.test(url) || /\.csv(\?|$)/i.test(url)) return 'csv';
    if (getGoogleDriveFileId(url)) return 'gdrive';
    if (/onedrive\.live\.com|1drv\.ms|sharepoint\.com|office\.com/i.test(url)) return 'onedrive';
    if (/docs\.google\.com\/spreadsheets/i.test(url)) return 'gsheets';
    return 'iframe';
  }

  function parseCsvRows(csvText) {
    var rows = [];
    var row = [];
    var cell = '';
    var inQuotes = false;
    var i, ch, nextCh;
    for (i = 0; i < csvText.length; i++) {
      ch = csvText.charAt(i);
      nextCh = csvText.charAt(i + 1);
      if (inQuotes) {
        if (ch === '"' && nextCh === '"') {
          cell += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\r' && nextCh === '\n') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
          i += 1;
        } else if (ch === '\n' || ch === '\r') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function appendCacheBuster(url) {
    var sep = url.indexOf('?') === -1 ? '?' : '&';
    return url + sep + '_cb=' + Date.now();
  }

  function loadScheduleConfig() {
    try {
      var raw = window.localStorage.getItem(SCHEDULE_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed.title === 'string' && parsed.title.trim()) {
          scheduleConfig.title = parsed.title.trim();
        }
        if (parsed && typeof parsed.url === 'string') {
          scheduleConfig.url = parsed.url.trim();
        }
      }
    } catch (e) {
      // Ignore storage errors
    }
  }

  function saveScheduleConfig() {
    try {
      window.localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(scheduleConfig));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function renderScheduleView(forceBust) {
    if (!scheduleTitleDisplay) return;
    scheduleTitleDisplay.textContent = scheduleConfig.title || '우리 아이 스케줄';

    var url = scheduleConfig.url;
    var kind = detectScheduleType(url);

    if (!url) {
      if (isScheduleFsOpen) closeScheduleFullscreen();
      scheduleSourceBadge.textContent = '미연결';
      scheduleSourceBadge.className = 'schedule-source-badge';
      scheduleEmptyState.className = 'schedule-empty-state';
      if (scheduleZoomGroup) scheduleZoomGroup.className = 'schedule-zoom-group';
      if (scheduleFsZoomGroup) scheduleFsZoomGroup.className = 'schedule-fs-zoom-group';
      if (scheduleFsBtn) scheduleFsBtn.className = 'schedule-action-btn schedule-fs-trigger';
      if (scheduleImgWrap) scheduleImgWrap.className = 'schedule-img-wrap';
      if (scheduleImg) scheduleImg.src = '';
      scheduleIframe.className = 'schedule-iframe';
      scheduleIframe.src = 'about:blank';
      scheduleCsvWrap.className = 'schedule-csv-wrap';
      scheduleCsvWrap.innerHTML = '';
      return;
    }

    scheduleEmptyState.className = 'schedule-empty-state hidden';
    scheduleSourceBadge.className = 'schedule-source-badge is-connected';
    if (scheduleFsBtn) scheduleFsBtn.className = 'schedule-action-btn schedule-fs-trigger visible';

    if (kind === 'gdrive' && scheduleImgWrap && scheduleImg) {
      var gFileId = getGoogleDriveFileId(url);
      var rkM = url.match(/[?&]resourcekey=([^&#]+)/i);
      var rkPart = rkM && rkM[1] ? '&resourcekey=' + rkM[1] : '';
      var cbPart = forceBust ? '&_cb=' + Date.now() : '';
      var thumbPrimary = 'https://drive.google.com/thumbnail?id=' + gFileId + '&sz=w2400' + rkPart + cbPart;
      var thumbFallback = 'https://lh3.googleusercontent.com/d/' + gFileId + '=w2400';

      scheduleSourceBadge.textContent = 'Google Drive PDF 연동됨';
      if (scheduleZoomGroup) scheduleZoomGroup.className = 'schedule-zoom-group visible';
      if (scheduleFsZoomGroup) scheduleFsZoomGroup.className = 'schedule-fs-zoom-group visible';
      scheduleIframe.className = 'schedule-iframe';
      scheduleIframe.src = 'about:blank';
      scheduleCsvWrap.className = 'schedule-csv-wrap';
      scheduleCsvWrap.innerHTML = '';
      scheduleImgWrap.className = 'schedule-img-wrap visible';
      setScheduleZoom(1.0);

      var triedFallback = false;
      scheduleImg.onload = function () {
        scheduleBaseW = scheduleImgWrap.clientWidth || scheduleImg.clientWidth || 992;
        centerScheduleAtFit();
      };
      scheduleImg.onerror = function () {
        if (!triedFallback) {
          triedFallback = true;
          scheduleImg.src = thumbFallback;
        }
      };
      scheduleImg.src = thumbPrimary;
    } else if (kind === 'csv') {
      scheduleSourceBadge.textContent = 'Google 시트 (자동 동기화)';
      if (scheduleZoomGroup) scheduleZoomGroup.className = 'schedule-zoom-group';
      if (scheduleFsZoomGroup) scheduleFsZoomGroup.className = 'schedule-fs-zoom-group';
      if (scheduleImgWrap) scheduleImgWrap.className = 'schedule-img-wrap';
      scheduleIframe.className = 'schedule-iframe';
      scheduleIframe.src = 'about:blank';
      scheduleCsvWrap.className = 'schedule-csv-wrap visible';
      scheduleCsvWrap.innerHTML = '<div class="schedule-empty-desc">스케줄 불러오는 중...</div>';

      fetch(forceBust ? appendCacheBuster(url) : url)
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.text();
        })
        .then(function (csvText) {
          var rows = parseCsvRows(csvText);
          if (!rows.length) {
            scheduleCsvWrap.innerHTML = '<div class="schedule-empty-desc">표시할 데이터가 없습니다.</div>';
            return;
          }
          var html = '<table class="schedule-table"><thead><tr>';
          var c, r;
          for (c = 0; c < rows[0].length; c++) {
            html += '<th>' + escapeHtml(rows[0][c]) + '</th>';
          }
          html += '</tr></thead><tbody>';
          for (r = 1; r < rows.length; r++) {
            if (!rows[r].join('').trim()) continue;
            html += '<tr>';
            for (c = 0; c < rows[0].length; c++) {
              html += '<td>' + escapeHtml(rows[r][c] || '').replace(/\n/g, '<br>') + '</td>';
            }
            html += '</tr>';
          }
          html += '</tbody></table>';
          scheduleCsvWrap.innerHTML = html;
        })
        .catch(function () {
          scheduleCsvWrap.innerHTML =
            '<div class="schedule-empty-desc">CSV를 불러오지 못했습니다. 링크가 "웹에 게시(CSV)" 주소인지 확인해 주세요.</div>';
        });
    } else {
      scheduleSourceBadge.textContent =
        kind === 'onedrive'
          ? 'OneDrive 엑셀 연동됨'
          : (kind === 'gsheets' ? 'Google 시트 연동됨' : '웹 문서 연동됨');
      if (scheduleZoomGroup) scheduleZoomGroup.className = 'schedule-zoom-group';
      if (scheduleFsZoomGroup) scheduleFsZoomGroup.className = 'schedule-fs-zoom-group';
      if (scheduleImgWrap) scheduleImgWrap.className = 'schedule-img-wrap';
      scheduleCsvWrap.className = 'schedule-csv-wrap';
      scheduleCsvWrap.innerHTML = '';
      scheduleIframe.className = 'schedule-iframe visible';
      if (forceBust) {
        scheduleIframe.src = 'about:blank';
        window.setTimeout(function () {
          scheduleIframe.src = url;
        }, 40);
      } else {
        scheduleIframe.src = url;
      }
    }
  }

  function updateScheduleUrlLength() {
    if (scheduleUrlLen && scheduleUrlInput) {
      scheduleUrlLen.textContent = (scheduleUrlInput.value || '').trim().length + '자';
    }
  }

  if (scheduleUrlInput) {
    scheduleUrlInput.addEventListener('input', updateScheduleUrlLength);
  }

  function openScheduleModal() {
    if (!scheduleModalSheet) return;
    scheduleTitleInput.value = scheduleConfig.title || '우리 아이 스케줄';
    scheduleUrlInput.value = scheduleConfig.url || '';
    updateScheduleUrlLength();
    scheduleModalSheet.className = 'schedule-modal-sheet visible';
    scheduleModalSheet.setAttribute('aria-hidden', 'false');
  }

  function closeScheduleModal() {
    if (!scheduleModalSheet) return;
    scheduleModalSheet.className = 'schedule-modal-sheet';
    scheduleModalSheet.setAttribute('aria-hidden', 'true');
  }

  /* --- Fullscreen Schedule Card & PDF-Style Zoom --- */
  function centerScheduleAtFit() {
    if (!scheduleImgWrap || !scheduleImg) return;
    if (scheduleZoom > 1.01) return;
    var natW = scheduleImg.naturalWidth || 0;
    var natH = scheduleImg.naturalHeight || 0;
    var imgH = scheduleImg.clientHeight || 0;
    var wrapH = scheduleImgWrap.clientHeight || 0;
    // For landscape PDFs slightly taller than container at 100% width, center vertically to hide top/bottom paper margins
    if (natW >= natH && imgH > wrapH) {
      scheduleImgWrap.scrollTop = Math.round((imgH - wrapH) / 2);
    } else {
      scheduleImgWrap.scrollTop = 0;
    }
    scheduleImgWrap.scrollLeft = 0;
  }

  function openScheduleFullscreen() {
    if (!scheduleCard || isScheduleFsOpen) return;
    isScheduleFsOpen = true;
    document.body.appendChild(scheduleCard);
    if (scheduleCard.className.indexOf('is-expanded') === -1) {
      scheduleCard.className += ' is-expanded';
    }
    if (scheduleFsToolbar) {
      scheduleFsToolbar.setAttribute('aria-hidden', 'false');
    }
    window.setTimeout(function () {
      if (scheduleImgWrap) {
        scheduleBaseW = scheduleImgWrap.clientWidth || 1024;
        setScheduleZoom(scheduleZoom);
      }
    }, 30);
  }

  function closeScheduleFullscreen() {
    if (!scheduleCard || !isScheduleFsOpen) return;
    isScheduleFsOpen = false;
    scheduleCard.className = scheduleCard.className.replace(/\s*is-expanded/g, '');
    if (scheduleFsToolbar) {
      scheduleFsToolbar.setAttribute('aria-hidden', 'true');
    }
    if (scheduleCardAnchor && scheduleCardAnchor.parentNode) {
      scheduleCardAnchor.parentNode.insertBefore(scheduleCard, scheduleCardAnchor.nextSibling);
    }
    window.setTimeout(function () {
      if (scheduleImgWrap) {
        scheduleBaseW = scheduleImgWrap.clientWidth || 992;
        setScheduleZoom(scheduleZoom);
      }
    }, 30);
  }

  function setScheduleZoom(nextScale) {
    if (!scheduleImgWrap || !scheduleImg) return;
    var s = clamp(nextScale, 1.0, 3.0);
    s = Math.round(s * 100) / 100;
    scheduleZoom = s;

    var pctText = Math.round(s * 100) + '%';
    if (scheduleZoomResetBtn) scheduleZoomResetBtn.textContent = pctText;
    if (scheduleFsZoomResetBtn) scheduleFsZoomResetBtn.textContent = pctText;

    if (s <= 1.01) {
      scheduleImgWrap.className = 'schedule-img-wrap visible';
      scheduleImg.style.width = '';
      scheduleImg.style.height = '';
      scheduleBaseW = scheduleImgWrap.clientWidth || (isScheduleFsOpen ? 1024 : 992);
      centerScheduleAtFit();
    } else {
      var prevW = scheduleImg.clientWidth || scheduleBaseW || 992;
      var prevH = scheduleImg.clientHeight || 660;
      var cxRatio = (scheduleImgWrap.scrollLeft + scheduleImgWrap.clientWidth / 2) / prevW;
      var cyRatio = (scheduleImgWrap.scrollTop + scheduleImgWrap.clientHeight / 2) / prevH;

      var baseW = scheduleImgWrap.clientWidth || scheduleBaseW || (isScheduleFsOpen ? 1024 : 992);
      scheduleBaseW = baseW;
      scheduleImgWrap.className = 'schedule-img-wrap visible is-zoomed';
      scheduleImg.style.width = Math.round(baseW * s) + 'px';
      scheduleImg.style.height = 'auto';

      var newW = scheduleImg.clientWidth || (baseW * s);
      var newH = scheduleImg.clientHeight || (prevH * s);
      scheduleImgWrap.scrollLeft = Math.max(0, Math.round(cxRatio * newW - scheduleImgWrap.clientWidth / 2));
      scheduleImgWrap.scrollTop = Math.max(0, Math.round(cyRatio * newH - scheduleImgWrap.clientHeight / 2));
    }
  }

  if (scheduleFsBtn) {
    scheduleFsBtn.addEventListener('click', function () {
      openScheduleFullscreen();
    });
  }
  if (scheduleFsCloseBtn) {
    scheduleFsCloseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeScheduleFullscreen();
    });
  }

  if (scheduleZoomInBtn) {
    scheduleZoomInBtn.addEventListener('click', function () {
      setScheduleZoom(scheduleZoom + 0.2);
    });
  }
  if (scheduleZoomOutBtn) {
    scheduleZoomOutBtn.addEventListener('click', function () {
      setScheduleZoom(scheduleZoom - 0.2);
    });
  }
  if (scheduleZoomResetBtn) {
    scheduleZoomResetBtn.addEventListener('click', function () {
      setScheduleZoom(1.0);
    });
  }
  if (scheduleFsZoomInBtn) {
    scheduleFsZoomInBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setScheduleZoom(scheduleZoom + 0.2);
    });
  }
  if (scheduleFsZoomOutBtn) {
    scheduleFsZoomOutBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setScheduleZoom(scheduleZoom - 0.2);
    });
  }
  if (scheduleFsZoomResetBtn) {
    scheduleFsZoomResetBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setScheduleZoom(1.0);
    });
  }

  // Two-finger pinch-to-zoom & double-tap zoom on iPad
  var pinchStartDist = 0;
  var pinchStartZoom = 1.0;
  var isPinching = false;
  var lastScheduleTapTs = 0;

  function getTouchDistance(t1, t2) {
    var dx = t1.clientX - t2.clientX;
    var dy = t1.clientY - t2.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  if (scheduleImgWrap) {
    scheduleImgWrap.addEventListener('touchstart', function (e) {
      if (e.touches && e.touches.length === 2) {
        isPinching = true;
        pinchStartDist = getTouchDistance(e.touches[0], e.touches[1]);
        pinchStartZoom = scheduleZoom;
        if (scheduleBaseW === 0 && scheduleImg) {
          scheduleBaseW = scheduleImg.clientWidth || (scheduleImgWrap.clientWidth - 12) || 960;
        }
      } else if (e.touches && e.touches.length === 1) {
        var nowTs = Date.now();
        if (nowTs - lastScheduleTapTs < 300) {
          e.preventDefault();
          lastScheduleTapTs = 0;
          setScheduleZoom(scheduleZoom > 1.2 ? 1.0 : 1.8);
        } else {
          lastScheduleTapTs = nowTs;
        }
      }
    }, { passive: false });

    scheduleImgWrap.addEventListener('touchmove', function (e) {
      if (isPinching && e.touches && e.touches.length === 2 && pinchStartDist > 10) {
        e.preventDefault();
        var dist = getTouchDistance(e.touches[0], e.touches[1]);
        var ratio = dist / pinchStartDist;
        setScheduleZoom(pinchStartZoom * ratio);
      }
    }, { passive: false });

    scheduleImgWrap.addEventListener('touchend', function (e) {
      if (!e.touches || e.touches.length < 2) {
        isPinching = false;
      }
    }, false);
  }

  if (scheduleConfigBtn) {
    scheduleConfigBtn.addEventListener('click', openScheduleModal);
  }
  if (scheduleConnectBtn) {
    scheduleConnectBtn.addEventListener('click', openScheduleModal);
  }
  if (scheduleModalCloseBtn) {
    scheduleModalCloseBtn.addEventListener('click', closeScheduleModal);
  }
  if (scheduleModalSheet) {
    scheduleModalSheet.addEventListener('click', function (e) {
      if (e.target === scheduleModalSheet) {
        closeScheduleModal();
      }
    });
  }

  if (scheduleReloadBtn) {
    scheduleReloadBtn.addEventListener('click', function () {
      if (!scheduleConfig.url) {
        openScheduleModal();
        return;
      }
      renderScheduleView(true);
      showVoiceToast('스케줄을 최신 내용으로 새로고침했습니다.', false);
    });
  }

  if (scheduleConfigForm) {
    scheduleConfigForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var cleanTitle = (scheduleTitleInput.value || '').trim() || '우리 아이 스케줄';
      var cleanUrl = extractScheduleUrl(scheduleUrlInput.value);
      if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
        showVoiceToast('올바른 https:// 주소나 <iframe> 코드를 붙여넣어 주세요.', true);
        return;
      }
      scheduleConfig.title = cleanTitle;
      scheduleConfig.url = cleanUrl;
      saveScheduleConfig();
      renderScheduleView(true);
      closeScheduleModal();
      showVoiceToast('스케줄 링크가 저장되었습니다!', false);
    });
  }

  if (scheduleUnlinkBtn) {
    scheduleUnlinkBtn.addEventListener('click', function () {
      scheduleConfig.url = '';
      saveScheduleConfig();
      renderScheduleView(false);
      closeScheduleModal();
      showVoiceToast('스케줄 연결을 해제했습니다.', false);
    });
  }

  /* ----------------------------------------------------------
     Two-stage Menu Roulette (종류 → 세부 메뉴)
     ---------------------------------------------------------- */
  // Each menu has its own emoji so the wheel slice and the final result show the matching picture
  var ROULETTE_CATEGORIES = [
    { name: '양식', emoji: '🍝', colors: ['#FF9F43', '#FFB56B'],
      menus: [['파스타', '🍝'], ['피자', '🍕'], ['스테이크', '🥩'], ['햄버거', '🍔'],
              ['리조또', '🥘'], ['샌드위치', '🥪'], ['그라탕', '🧀'], ['감바스', '🦐']] },
    { name: '중식', emoji: '🥟', colors: ['#EE5253', '#F47272'],
      menus: [['짜장면', '🥢'], ['짬뽕', '🍜'], ['탕수육', '🍖'], ['볶음밥', '🍳'],
              ['마파두부', '🌶️'], ['깐풍기', '🍗'], ['양장피', '🥗'], ['마라탕', '🍲']] },
    { name: '일식', emoji: '🍣', colors: ['#2E86DE', '#54A0FF'],
      menus: [['초밥', '🍣'], ['라멘', '🍜'], ['돈가스', '🍱'], ['우동', '🍥'],
              ['규동', '🍚'], ['소바', '🥢'], ['텐동', '🍤'], ['오코노미야키', '🥞']] },
    { name: '한식', emoji: '🍚', colors: ['#10AC84', '#1DD1A1'],
      menus: [['김치찌개', '🍲'], ['된장찌개', '🥘'], ['불고기', '🍖'], ['비빔밥', '🍚'],
              ['삼겹살', '🥓'], ['제육볶음', '🐷'], ['떡볶이', '🍢'], ['칼국수', '🍜']] },
    { name: '기타', emoji: '🌮', colors: ['#8854D0', '#A55EEA'],
      menus: [['쌀국수', '🍜'], ['팟타이', '🥡'], ['커리', '🍛'], ['타코', '🌮'],
              ['분짜', '🥢'], ['케밥', '🥙'], ['나시고렝', '🍳'], ['월남쌈', '🥬']] }
  ];
  var ROULETTE_SPIN_MS = 4200;

  var rouletteWheel = $('rouletteWheel');
  var rouletteHubBtn = $('rouletteHubBtn');
  var rouletteSpinBtn = $('rouletteSpinBtn');
  var rouletteResetBtn = $('rouletteResetBtn');
  var rouletteTitle = $('rouletteTitle');
  var rouletteSub = $('rouletteSub');
  var rouletteResult = $('rouletteResult');
  var rouletteResultEmoji = $('rouletteResultEmoji');
  var rouletteResultText = $('rouletteResultText');
  var rouletteResultPath = $('rouletteResultPath');
  var rouletteStep1 = $('rouletteStep1');
  var rouletteStep2 = $('rouletteStep2');

  var rouletteStage = 1;          // 1 = category, 2 = menu
  var rouletteCategory = null;    // chosen category object
  var rouletteItems = [];
  var rouletteColors = [];
  var rouletteRotation = 0;
  var rouletteSpinning = false;
  var rouletteTimer = null;

  function drawRouletteWheel() {
    if (!rouletteWheel || !rouletteWheel.getContext) return;
    var cssSize = 560;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (rouletteWheel.width !== cssSize * dpr) {
      rouletteWheel.width = cssSize * dpr;
      rouletteWheel.height = cssSize * dpr;
    }
    var ctx = rouletteWheel.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);

    var cx = cssSize / 2;
    var cy = cssSize / 2;
    var r = cssSize / 2 - 4;
    var n = rouletteItems.length;
    var seg = (Math.PI * 2) / n;
    var i, start, end, item;

    for (i = 0; i < n; i++) {
      // Slice i spans clockwise from the top (-90deg)
      start = -Math.PI / 2 + i * seg;
      end = start + seg;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end, false);
      ctx.closePath();
      ctx.fillStyle = rouletteColors[i % rouletteColors.length];
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();

      item = rouletteItems[i];
      ctx.save();
      ctx.translate(cx, cy);
      // Tangential text with letters pointing outward: the winning slice (always stopped at the top) reads upright
      ctx.rotate(start + seg / 2 + Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 4;
      if (rouletteStage === 1) {
        ctx.font = '800 36px -apple-system, "Apple SD Gothic Neo", sans-serif';
        ctx.fillText(item.label, 0, -(r - 62));
        ctx.font = '44px -apple-system, sans-serif';
        ctx.fillText(item.emoji, 0, -(r - 128));
      } else {
        var len = item.label.length;
        var fs = len >= 6 ? 22 : (len >= 5 ? 25 : 28);
        ctx.font = '800 ' + fs + 'px -apple-system, "Apple SD Gothic Neo", sans-serif';
        ctx.fillText(item.label, 0, -(r - 50));
        ctx.font = '36px -apple-system, sans-serif';
        ctx.fillText(item.emoji, 0, -(r - 104));
      }
      ctx.restore();
    }

    // Outer ring
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  }

  function setWheelRotation(deg, animate) {
    if (!rouletteWheel) return;
    if (!animate) {
      rouletteWheel.style.webkitTransition = 'none';
      rouletteWheel.style.transition = 'none';
    }
    rouletteWheel.style.webkitTransform = 'rotate(' + deg + 'deg)';
    rouletteWheel.style.transform = 'rotate(' + deg + 'deg)';
    if (!animate) {
      void rouletteWheel.offsetHeight;
      rouletteWheel.style.webkitTransition = '';
      rouletteWheel.style.transition = '';
    }
  }

  function setRouletteButtonsDisabled(disabled) {
    if (rouletteSpinBtn) rouletteSpinBtn.disabled = disabled;
    if (rouletteHubBtn) rouletteHubBtn.disabled = disabled;
    if (rouletteResetBtn) rouletteResetBtn.disabled = disabled;
  }

  function renderRouletteStageUI() {
    if (rouletteStage === 1) {
      rouletteStep1.className = 'roulette-step active';
      rouletteStep2.className = 'roulette-step';
      rouletteTitle.textContent = '오늘 뭐 먹지?';
      rouletteSub.textContent = '먼저 음식 종류를 골라볼게요';
      rouletteSpinBtn.textContent = '종류 돌리기';
    } else {
      rouletteStep1.className = 'roulette-step done';
      rouletteStep2.className = 'roulette-step active';
      rouletteTitle.textContent = rouletteCategory.emoji + ' ' + rouletteCategory.name + ' 중에서 뭐 먹을까?';
      rouletteSub.textContent = '이제 세부 메뉴를 돌려보세요';
      rouletteSpinBtn.textContent = '메뉴 돌리기';
    }
  }

  function loadRouletteStage(stage, category) {
    var i;
    rouletteStage = stage;
    rouletteCategory = category || null;
    rouletteItems = [];
    if (stage === 1) {
      rouletteColors = [];
      for (i = 0; i < ROULETTE_CATEGORIES.length; i++) {
        rouletteItems.push({ label: ROULETTE_CATEGORIES[i].name, emoji: ROULETTE_CATEGORIES[i].emoji, ref: ROULETTE_CATEGORIES[i] });
        rouletteColors.push(ROULETTE_CATEGORIES[i].colors[0]);
      }
    } else {
      rouletteColors = category.colors;
      for (i = 0; i < category.menus.length; i++) {
        rouletteItems.push({ label: category.menus[i][0], emoji: category.menus[i][1] });
      }
    }
    rouletteRotation = 0;
    setWheelRotation(0, false);
    drawRouletteWheel();
    renderRouletteStageUI();
  }

  function showRouletteResult(emoji, text, path, isFinal) {
    rouletteResultEmoji.textContent = emoji;
    rouletteResultText.textContent = text;
    rouletteResultPath.innerHTML = path || '&nbsp;';
    rouletteResult.className = 'roulette-result';
    if (isFinal) {
      void rouletteResult.offsetWidth;
      rouletteResult.className = 'roulette-result is-final';
    }
  }

  function playRouletteDing(isFinal) {
    try {
      ensureAudioContext();
      if (isFinal) {
        playTone(1046.5, 0, 0.18, 0.32, 'triangle');
        playTone(1318.5, 0.14, 0.18, 0.32, 'triangle');
        playTone(1568.0, 0.28, 0.32, 0.34, 'triangle');
      } else {
        playTone(880.0, 0, 0.16, 0.28, 'triangle');
        playTone(1174.7, 0.13, 0.24, 0.3, 'triangle');
      }
    } catch (e) {
      // Sound is optional
    }
  }

  function spinRoulette() {
    if (rouletteSpinning || !rouletteItems.length) return;
    ensureAudioContext();
    rouletteSpinning = true;
    setRouletteButtonsDisabled(true);
    showRouletteResult('🎲', '돌리는 중...', rouletteStage === 2 ? rouletteCategory.name : '', false);

    var n = rouletteItems.length;
    var segDeg = 360 / n;
    var pick = Math.floor(Math.random() * n);
    var jitter = (Math.random() - 0.5) * segDeg * 0.6;
    var landAngle = pick * segDeg + segDeg / 2 + jitter;   // wheel angle that must end up under the top pointer
    var targetMod = ((360 - landAngle) % 360 + 360) % 360;
    var currentMod = ((rouletteRotation % 360) + 360) % 360;
    var delta = ((targetMod - currentMod) % 360 + 360) % 360;
    rouletteRotation = rouletteRotation + 360 * 6 + delta;
    setWheelRotation(rouletteRotation, true);

    if (rouletteTimer) window.clearTimeout(rouletteTimer);
    rouletteTimer = window.setTimeout(function () {
      rouletteSpinning = false;
      var chosen = rouletteItems[pick];
      if (rouletteStage === 1) {
        var cat = chosen.ref;
        showRouletteResult(cat.emoji, cat.name + '!', '세부 메뉴 룰렛으로 넘어가요', false);
        playRouletteDing(false);
        rouletteTimer = window.setTimeout(function () {
          rouletteWheel.className = 'roulette-wheel is-swapping';
          rouletteTimer = window.setTimeout(function () {
            loadRouletteStage(2, cat);
            showRouletteResult(cat.emoji, '?', cat.name + ' 메뉴 중에서 골라요', false);
            rouletteWheel.className = 'roulette-wheel';
            setRouletteButtonsDisabled(false);
          }, 260);
        }, 1400);
      } else {
        showRouletteResult(chosen.emoji, chosen.label, rouletteCategory.emoji + ' ' + rouletteCategory.name + ' → <b>' + chosen.label + '</b>', true);
        rouletteTitle.textContent = '오늘은 ' + chosen.label + ' 어때요?';
        rouletteSub.textContent = '마음에 안 들면 한 번 더 돌려도 돼요';
        rouletteSpinBtn.textContent = '다시 돌리기';
        playRouletteDing(true);
        setRouletteButtonsDisabled(false);
      }
    }, ROULETTE_SPIN_MS + 80);
  }

  function resetRoulette() {
    if (rouletteSpinning) return;
    if (rouletteTimer) window.clearTimeout(rouletteTimer);
    rouletteWheel.className = 'roulette-wheel';
    loadRouletteStage(1, null);
    showRouletteResult('🎲', '?', '', false);
    setRouletteButtonsDisabled(false);
  }

  if (rouletteWheel) {
    if (rouletteSpinBtn) rouletteSpinBtn.addEventListener('click', spinRoulette);
    if (rouletteHubBtn) rouletteHubBtn.addEventListener('click', spinRoulette);
    if (rouletteResetBtn) rouletteResetBtn.addEventListener('click', resetRoulette);
    loadRouletteStage(1, null);
  }

  /* ----------------------------------------------------------
     Initialize Dashboard
     ---------------------------------------------------------- */
  applyWeatherTheme(liveWeatherTheme, liveIsNight);
  loadSoundPrefs();
  renderSoundOptionsUI();
  loadScheduleConfig();
  renderScheduleView(false);
  window.setInterval(function () {
    if (scheduleConfig.url && !isSleepMode) {
      renderScheduleView(true);
    }
  }, WEATHER_REFRESH_MS);
  renderTimer();
  updateClock();
  window.setInterval(updateClock, 250);
  startIdleSleepWatcher();

  fetchWeatherAndAirQuality();
  window.setInterval(fetchWeatherAndAirQuality, WEATHER_REFRESH_MS);

  loadPhotosList();
})();
