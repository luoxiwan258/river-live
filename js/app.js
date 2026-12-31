(function () {
  'use strict';

  // =========================================================================
  // 1. Constants & URL Params
  // =========================================================================
  var TARGET_2027_UTC = Date.UTC(2026, 11, 31, 16, 0, 0); // 2027-01-01 00:00:00+08:00 (1798732800000)
  var params = new URLSearchParams(window.location.search);
  var isTest = params.get('test') === '1';
  var isFamily = params.get('family') === '1';

  var PROMPT_INITIAL = '检测到时间锚点滞留！疯狂点击屏幕，砸碎 2026 牢笼，抢回 2027！';
  var PROMPT_30 = '裂痕扩散中！继续疯狂点击！';
  var PROMPT_60 = '城市正在苏醒！灯光回来了！';
  var PROMPT_85 = '再加把劲，就要冲破 2026 了！';

  // =========================================================================
  // 2. DOM References
  // =========================================================================
  function $(id) {
    return document.getElementById(id);
  }

  var els = {
    app: $('app'),
    stage: $('stage'),
    fallbackSkyline: $('fallback-skyline'),
    bgBlackout: $('bg-blackout'),
    bgNormal: $('bg-normal'),
    bgPulse: $('bg-pulse'),
    blackoutVideo: $('blackout-video'),
    glitchOverlay: $('glitch-overlay'),
    fireworksCanvas: $('fireworks-canvas'),
    crackCanvas: $('crack-canvas'),

    splashScreen: $('splash-screen'),
    btnEnter: $('btn-enter'),
    splashModeBadge: $('splash-mode-badge'),

    liveHud: $('live-hud'),
    liveBadge: $('live-badge'),
    liveText: $('live-text') || (document.querySelector ? document.querySelector('#live-badge .live-text') : null),
    camLabel: $('cam-label'),
    syncLabel: $('sync-label'),
    telemetryLine: $('telemetry-line'),
    countdownBlock: $('countdown-block'),
    countdownTime: $('countdown-time'),
    countdownSub: $('countdown-sub'),

    horrorAlert: $('horror-alert'),
    alertTimeReadout: $('alert-time-readout'),

    gameHud: $('game-hud'),
    gamePrompt: $('game-prompt'),
    progressBarFill: $('progress-bar-fill'),
    progressPercent: $('progress-percent'),

    victoryOverlay: $('victory-overlay'),
    victoryTitle: $('victory-title'),
    victorySubtitle: $('victory-subtitle'),
    reportCard: $('report-card'),
    reportSerial: $('report-serial'),
    reportRank: $('report-rank'),
    reportDuration: $('report-duration'),
    reportTaps: $('report-taps'),
    btnSavePoster: $('btn-save-poster'),
    btnDismissReport: $('btn-dismiss-report'),
    btnReplay: $('btn-replay'),
    freeplayBar: $('freeplay-bar'),
    btnShowReport: $('btn-show-report'),
    btnReplayMini: $('btn-replay-mini'),

    posterModal: $('poster-modal'),
    posterPreviewImg: $('poster-preview-img'),
    btnDownloadPoster: $('btn-download-poster'),
    btnClosePoster: $('btn-close-poster')
  };

  // Preserve initial copy from HTML so replays restore exact defaults
  var defaultLiveText = (els.liveText && els.liveText.textContent.trim()) || 'LIVE';
  var defaultSyncLabel = (els.syncLabel && els.syncLabel.textContent.trim()) || '国家标准授时同步中';
  var defaultCountdownSub = (els.countdownSub && els.countdownSub.textContent.trim()) || '距 2027 零点 · 北京时间';
  var defaultVictoryTitle = (els.victoryTitle && els.victoryTitle.textContent.trim()) || '2027 新年快乐！';
  var defaultVictorySubtitle = (els.victorySubtitle && els.victorySubtitle.textContent.trim()) || '你成功击碎了 2026 的时间牢笼，亲手抢回了 2027！';

  // =========================================================================
  // 3. Engine Instances (defensive wrappers for globals)
  // =========================================================================
  var audio = (function initAudioRef() {
    var raw = window.AudioEngine;
    if (typeof raw === 'function') {
      try {
        return new raw();
      } catch (_) {
        return raw;
      }
    }
    return raw || {};
  })();

  function callAudio(method) {
    if (!audio || typeof audio[method] !== 'function') return;
    var args = Array.prototype.slice.call(arguments, 1);
    try {
      audio[method].apply(audio, args);
    } catch (_) {
      // Audio failure should never interrupt state machine
    }
  }

  var glassCrack = (typeof window.GlassCrackEngine === 'function' && els.crackCanvas)
    ? new window.GlassCrackEngine(els.crackCanvas)
    : null;

  var fireworks = (typeof window.FireworksEngine === 'function' && els.fireworksCanvas)
    ? new window.FireworksEngine(els.fireworksCanvas, audio)
    : null;

  var fallbackSkyline = (typeof window.FallbackSkyline === 'function' && els.fallbackSkyline)
    ? new window.FallbackSkyline(els.fallbackSkyline)
    : null;

  // =========================================================================
  // 4. State Variables
  // =========================================================================
  var STATE_CLASSES = [
    'state-splash',
    'state-live',
    'state-video',
    'state-blackout',
    'state-glitch',
    'state-horror',
    'state-game',
    'state-breakthrough',
    'state-victory'
  ];
  var currentState = 'splash';
  var hasEntered = false;

  var targetMs = TARGET_2027_UTC;
  var lastCountdownSec = -1;

  var videoStarted = false;
  var videoStageStartTime = 0;
  var blackoutTriggered = false;
  var breakthroughTriggered = false;
  var freeFireworksMode = false;

  var progress = 0;
  var tapCount = 0;
  var gameStartTime = 0;
  var lastTapTime = 0;
  var prevDecayTime = 0;
  var negativeSeconds = 0;

  var useFallbackSkyline = false;
  var currentNormalOpacity = 1;

  // Ticket-stub & poster metadata
  var lastTicketSerial = 'NO. 2027-0001';
  var lastTicketRank = 'S+ 光速破壁者';
  var lastDurationStr = '0.0';
  var lastTapCount = 0;
  var lastPosterDataUrl = '';
  var currentBitrate = 18.4;

  // Timers & rAF handles
  var countdownRaf = 0;
  var videoPollRaf = 0;
  var decayRaf = 0;
  var blackoutFallbackTimer = 0;
  var negativeTimer = 0;
  var gameStartTimer = 0;
  var victoryOverlayTimer = 0;
  var shakeTimer = 0;
  var pulseTimer = 0;
  var telemetryTimer = 0;

  // Hidden 5-tap backdoor timestamps
  var backdoorTaps = [];

  // =========================================================================
  // 5. Utility Helpers
  // =========================================================================
  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatCountdown(totalSeconds) {
    var sec = Math.max(0, Math.floor(totalSeconds));
    if (sec >= 86400) {
      var d = Math.floor(sec / 86400);
      var h = Math.floor((sec % 86400) / 3600);
      var m = Math.floor((sec % 3600) / 60);
      var s = sec % 60;
      return d + 'd ' + pad2(h) + ':' + pad2(m) + ':' + pad2(s);
    }
    var hours = Math.floor(sec / 3600);
    var mins = Math.floor((sec % 3600) / 60);
    var secs = sec % 60;
    return pad2(hours) + ':' + pad2(mins) + ':' + pad2(secs);
  }

  function setCountdownDisplay(text) {
    if (!els.countdownTime) return;
    els.countdownTime.textContent = text;
    els.countdownTime.dataset.text = text;
  }

  function showEl(el) {
    if (!el) return;
    el.classList.remove('hidden');
    el.removeAttribute('hidden');
    if (el.style.display === 'none') {
      el.style.display = '';
    }
  }

  function hideEl(el) {
    if (!el) return;
    el.classList.add('hidden');
  }

  function setAppState(stateName) {
    currentState = stateName;
    if (!els.app) return;
    for (var i = 0; i < STATE_CLASSES.length; i++) {
      els.app.classList.remove(STATE_CLASSES[i]);
    }
    els.app.classList.add('state-' + stateName);
    // Keep compatibility with styles.css state class aliases
    if (stateName === 'video') {
      els.app.classList.add('state-blackout');
    } else if (stateName === 'glitch') {
      els.app.classList.add('state-horror');
    }
  }

  function setNormalOpacity(opacity0to1) {
    var clamped = Math.max(0, Math.min(1, opacity0to1));
    currentNormalOpacity = clamped;
    if (els.bgNormal && !useFallbackSkyline) {
      els.bgNormal.style.opacity = String(clamped);
    }
    if (useFallbackSkyline && fallbackSkyline && typeof fallbackSkyline.render === 'function') {
      fallbackSkyline.render(clamped);
    }
  }

  function triggerShake(className, durationMs) {
    if (!els.app) return;
    els.app.classList.remove('shake-hit', 'shake-big');
    void els.app.offsetWidth;
    els.app.classList.add(className);
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(function () {
      if (els.app) {
        els.app.classList.remove(className);
      }
    }, durationMs);
  }

  function triggerHitPulse() {
    if (!els.bgPulse) return;
    els.bgPulse.classList.remove('pulse');
    void els.bgPulse.offsetWidth;
    els.bgPulse.classList.add('pulse');
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(function () {
      if (els.bgPulse) {
        els.bgPulse.classList.remove('pulse');
      }
    }, 120);
  }

  function safeVibrate(pattern) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch (_) {
        // Ignore unsupported / blocked vibration
      }
    }
  }

  function formatTelemetryLine(bitrate) {
    return "29\u00b033'N 106\u00b034'E \u00b7 " + bitrate.toFixed(1) + ' Mbps \u00b7 4K 60fps';
  }

  function restoreLiveHudMeta() {
    if (els.liveText) {
      els.liveText.textContent = defaultLiveText || 'LIVE';
    }
    if (els.syncLabel) {
      els.syncLabel.textContent = defaultSyncLabel || '国家标准授时同步中';
    }
    if (els.telemetryLine) {
      els.telemetryLine.textContent = formatTelemetryLine(currentBitrate);
    }
  }

  function corruptLiveHudMeta() {
    if (els.liveText) {
      els.liveText.textContent = 'SIGNAL LOST';
    }
    if (els.syncLabel) {
      els.syncLabel.textContent = 'ERR_CHRONO_DRIFT // 2026.12.31';
    }
    if (els.telemetryLine) {
      els.telemetryLine.textContent = "ERR\u00b0--'N ---\u00b0--'E \u00b7 0.0 Mbps \u00b7 SYNC FAIL";
    }
  }

  function stopTelemetryLoop() {
    if (telemetryTimer) {
      clearInterval(telemetryTimer);
      telemetryTimer = 0;
    }
  }

  function startTelemetryLoop() {
    stopTelemetryLoop();
    currentBitrate = 18.4;
    if (els.telemetryLine) {
      els.telemetryLine.textContent = formatTelemetryLine(currentBitrate);
    }
    telemetryTimer = setInterval(function () {
      if (currentState !== 'live' && currentState !== 'video') {
        stopTelemetryLoop();
        return;
      }
      var delta = (Math.random() - 0.5) * 0.4;
      currentBitrate = Math.max(18.1, Math.min(18.9, Math.round((currentBitrate + delta) * 10) / 10));
      if (els.telemetryLine) {
        els.telemetryLine.textContent = formatTelemetryLine(currentBitrate);
      }
    }, 1800);
  }

  function updateProgressUI(val) {
    var clamped = Math.max(0, Math.min(100, val));
    var rounded = Math.round(clamped);
    if (els.progressBarFill) {
      els.progressBarFill.style.width = clamped.toFixed(1) + '%';
      if (els.progressBarFill.parentElement) {
        els.progressBarFill.parentElement.setAttribute('aria-valuenow', String(rounded));
      }
    }
    if (els.progressPercent) {
      els.progressPercent.textContent = rounded + '%';
    }
    if (els.gameHud) {
      if (clamped >= 80 && currentState === 'game') {
        els.gameHud.classList.add('high-energy');
      } else {
        els.gameHud.classList.remove('high-energy');
      }
    }
  }

  function updateGamePrompt(val) {
    if (!els.gamePrompt) return;
    if (val >= 85) {
      els.gamePrompt.textContent = PROMPT_85;
    } else if (val >= 60) {
      els.gamePrompt.textContent = PROMPT_60;
    } else if (val >= 30) {
      els.gamePrompt.textContent = PROMPT_30;
    } else {
      els.gamePrompt.textContent = PROMPT_INITIAL;
    }
  }

  // =========================================================================
  // 6. Graceful Missing-Asset Fallback
  // =========================================================================
  function activateFallbackSkyline() {
    if (useFallbackSkyline) return;
    useFallbackSkyline = true;
    if (els.bgNormal) {
      els.bgNormal.style.display = 'none';
      els.bgNormal.classList.add('hidden');
    }
    if (els.bgBlackout) {
      els.bgBlackout.style.display = 'none';
      els.bgBlackout.classList.add('hidden');
    }
    if (els.fallbackSkyline) {
      showEl(els.fallbackSkyline);
      els.fallbackSkyline.style.display = 'block';
      els.fallbackSkyline.style.opacity = '1';
    }
    if (fallbackSkyline) {
      if (typeof fallbackSkyline.resize === 'function') {
        fallbackSkyline.resize();
      }
      if (typeof fallbackSkyline.render === 'function') {
        fallbackSkyline.render(currentNormalOpacity);
      }
    }
  }

  function watchBackgroundImage(imgEl) {
    if (!imgEl) {
      activateFallbackSkyline();
      return;
    }
    imgEl.addEventListener('error', activateFallbackSkyline);
    imgEl.addEventListener('load', function () {
      if (imgEl.naturalWidth === 0) {
        activateFallbackSkyline();
      }
    });
    if (imgEl.complete && imgEl.naturalWidth === 0) {
      activateFallbackSkyline();
    }
  }

  function preloadBackgroundAssets() {
    var images = [els.bgNormal, els.bgBlackout];
    for (var i = 0; i < images.length; i++) {
      var img = images[i];
      if (!img) {
        activateFallbackSkyline();
        return;
      }
      if (img.complete) {
        if (img.naturalWidth === 0) {
          activateFallbackSkyline();
          return;
        }
      } else if (img.src) {
        var preloader = new Image();
        preloader.onerror = activateFallbackSkyline;
        preloader.src = img.src;
      }
    }
  }

  // =========================================================================
  // 7. Resize Handling
  // =========================================================================
  function handleResize() {
    if (glassCrack && typeof glassCrack.resize === 'function') {
      glassCrack.resize();
    }
    if (fireworks && typeof fireworks.resize === 'function') {
      fireworks.resize();
    }
    if (useFallbackSkyline && fallbackSkyline) {
      if (typeof fallbackSkyline.resize === 'function') {
        fallbackSkyline.resize();
      }
      if (typeof fallbackSkyline.render === 'function') {
        fallbackSkyline.render(currentNormalOpacity);
      }
    }
  }

  // =========================================================================
  // 8. Stage 1: Splash & Permission Unlock
  // =========================================================================
  function initSplashBadge() {
    if (!els.splashModeBadge) return;
    if (isFamily && isTest) {
      els.splashModeBadge.textContent = '长辈吉利版 · 快速测试模式 (10s)';
      showEl(els.splashModeBadge);
    } else if (isTest) {
      els.splashModeBadge.textContent = '快速测试模式 (10s)';
      showEl(els.splashModeBadge);
    } else if (isFamily) {
      els.splashModeBadge.textContent = '长辈吉利版';
      showEl(els.splashModeBadge);
    } else {
      hideEl(els.splashModeBadge);
    }
  }

  function primeBlackoutVideo() {
    if (isFamily || !els.blackoutVideo) return;
    var v = els.blackoutVideo;
    v.muted = true;
    v.playsInline = true;
    try {
      var p = v.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          v.pause();
          try {
            v.currentTime = 0;
          } catch (_) {}
        }).catch(function () {
          // Missing video or autoplay restriction; handled cleanly in Stage 3
        });
      }
    } catch (_) {
      // Ignore sync play errors
    }
  }

  function onEnterClick() {
    if (hasEntered) return;
    hasEntered = true;

    callAudio('init');
    callAudio('resume');
    preloadBackgroundAssets();
    primeBlackoutVideo();

    handleResize();

    var useVirtual10s = isTest || Date.now() >= TARGET_2027_UTC;
    startLiveCountdown(useVirtual10s);
  }

  // =========================================================================
  // 9. Stage 2: Realistic Slow-Livestream Countdown
  // =========================================================================
  function startLiveCountdown(useVirtual10s) {
    setAppState('live');
    restoreLiveHudMeta();
    startTelemetryLoop();
    showEl(els.countdownBlock);
    if (els.countdownSub) {
      els.countdownSub.textContent = defaultCountdownSub;
    }

    setNormalOpacity(1);
    if (els.bgBlackout && !useFallbackSkyline) {
      els.bgBlackout.style.opacity = '1';
    }

    targetMs = useVirtual10s ? (Date.now() + 10000) : TARGET_2027_UTC;
    lastCountdownSec = -1;
    videoStarted = false;
    blackoutTriggered = false;
    breakthroughTriggered = false;
    freeFireworksMode = false;

    cancelAnimationFrame(countdownRaf);
    countdownLoop();
  }

  function countdownLoop() {
    if (currentState !== 'live' && currentState !== 'video') return;

    var now = Date.now();
    var remainingMs = Math.max(0, targetMs - now);
    var remainingSec = Math.ceil(remainingMs / 1000);

    // Update countdown text
    setCountdownDisplay(formatCountdown(remainingSec));

    // Breathing animation on #bg-normal: stop at <= 4.2s so CSS eases scale back to 1 before 3.0s
    if (els.bgNormal && !useFallbackSkyline) {
      if (remainingMs > 4200 && currentState === 'live') {
        els.bgNormal.classList.add('breathing');
      } else {
        els.bgNormal.classList.remove('breathing');
      }
    }

    // Audio cues on integer second transitions
    if (remainingSec !== lastCountdownSec) {
      lastCountdownSec = remainingSec;
      if (remainingSec > 5) {
        callAudio('playTick');
      } else if (remainingSec >= 1 && remainingSec <= 5) {
        callAudio('playTick');
        callAudio('playCountdownBell', remainingSec);
      }
    }

    // Family mode: skip blackout completely and celebrate at 00:00:00
    if (isFamily) {
      if (remainingMs <= 0) {
        enterFamilyVictory();
        return;
      }
      countdownRaf = requestAnimationFrame(countdownLoop);
      return;
    }

    // Standard mode: cut in blackout video at <= 3.0s
    if (remainingMs <= 3000 && !videoStarted) {
      startVideoCutIn();
    }

    countdownRaf = requestAnimationFrame(countdownLoop);
  }

  // =========================================================================
  // 10. Family Mode Victory (?family=1)
  // =========================================================================
  function enterFamilyVictory() {
    cancelAnimationFrame(countdownRaf);
    stopTelemetryLoop();
    restoreLiveHudMeta();
    setCountdownDisplay('00:00:00');
    hideEl(els.countdownBlock);

    setAppState('victory');
    setNormalOpacity(1);

    if (els.victoryTitle) {
      els.victoryTitle.textContent = '2027 新年快乐！';
    }
    if (els.victorySubtitle) {
      els.victorySubtitle.innerHTML = '岁岁常欢愉，年年皆胜意<br>祝您 2027 新年快乐，阖家安康！';
    }

    hideEl(els.reportCard);
    if (els.btnShowReport) {
      hideEl(els.btnShowReport);
      els.btnShowReport.style.display = 'none';
    }
    showEl(els.freeplayBar);

    freeFireworksMode = true;

    if (fireworks && typeof fireworks.startCelebration === 'function') {
      fireworks.startCelebration();
    }
  }

  // =========================================================================
  // 11. Stage 3: Seamless Video Cut-In & 3.3s Exact Blackout Trigger
  // =========================================================================
  function shortenBlackoutFallback() {
    if (blackoutTriggered) return;
    clearTimeout(blackoutFallbackTimer);
    var elapsed = performance.now() - videoStageStartTime;
    var remaining = Math.max(0, 3300 - elapsed);
    blackoutFallbackTimer = setTimeout(triggerBlackout, remaining);
  }

  function startVideoCutIn() {
    videoStarted = true;
    videoStageStartTime = performance.now();
    setAppState('video');

    if (els.bgNormal) {
      els.bgNormal.classList.remove('breathing');
    }
    if (els.bgBlackout && !useFallbackSkyline) {
      els.bgBlackout.style.opacity = '1';
    }

    // 4.5s safety fallback timer in case video stalls or file is missing
    clearTimeout(blackoutFallbackTimer);
    blackoutFallbackTimer = setTimeout(triggerBlackout, 4500);

    var video = els.blackoutVideo;
    if (!video) {
      shortenBlackoutFallback();
      return;
    }

    video.loop = false;
    video.muted = false;
    video.volume = 1.0;
    video.style.pointerEvents = 'none';
    video.style.opacity = '1';

    // Handle natural video end once per run without resetting currentTime while visible
    video.onended = function () {
      video.onended = null;
      setNormalOpacity(0);
      if (els.bgBlackout && !useFallbackSkyline) {
        els.bgBlackout.style.opacity = '1';
      }
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
    };

    video.onerror = function () {
      video.style.opacity = '0';
      shortenBlackoutFallback();
    };

    try {
      var playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(function () {
          // If unmuted play fails, try muted fallback; if that also fails, hide video & shorten timer to 3.3s
          video.muted = true;
          try {
            var retry = video.play();
            if (retry && typeof retry.catch === 'function') {
              retry.catch(function () {
                video.style.opacity = '0';
                shortenBlackoutFallback();
              });
            }
          } catch (_) {
            video.style.opacity = '0';
            shortenBlackoutFallback();
          }
        });
      }
    } catch (_) {
      video.style.opacity = '0';
      shortenBlackoutFallback();
    }

    cancelAnimationFrame(videoPollRaf);
    pollVideoBlackout();
  }

  function pollVideoBlackout() {
    if (blackoutTriggered || currentState !== 'video') return;
    var video = els.blackoutVideo;
    if (video && !video.error && video.currentTime >= 3.3) {
      triggerBlackout();
      return;
    }
    videoPollRaf = requestAnimationFrame(pollVideoBlackout);
  }

  // =========================================================================
  // 12. Stage 4: Midnight Fracture & "Trapped in 2026" Alert
  // =========================================================================
  function updateNegativeReadout() {
    var negText = '-' + formatCountdown(negativeSeconds);
    setCountdownDisplay(negText);
    if (els.alertTimeReadout) {
      els.alertTimeReadout.textContent = '当前时间：2026/12/31 ' + negText;
    }
  }

  function triggerBlackout() {
    if (blackoutTriggered) return;
    blackoutTriggered = true;

    cancelAnimationFrame(countdownRaf);
    cancelAnimationFrame(videoPollRaf);
    clearTimeout(blackoutFallbackTimer);
    stopTelemetryLoop();
    corruptLiveHudMeta();

    setAppState('glitch');
    if (els.app) {
      els.app.classList.add('glitch-active');
    }
    triggerShake('shake-big', 650);

    setNormalOpacity(0);
    if (els.bgBlackout && !useFallbackSkyline) {
      els.bgBlackout.style.opacity = '1';
    }

    if (els.countdownSub) {
      els.countdownSub.textContent = '时间锚点异常 · 同步中断';
    }

    // Negative countdown starting immediately at -00:00:01
    negativeSeconds = 1;
    updateNegativeReadout();
    clearInterval(negativeTimer);
    negativeTimer = setInterval(function () {
      negativeSeconds += 1;
      updateNegativeReadout();
    }, 1000);

    callAudio('playBlackoutGlitch');
    callAudio('startHum');

    clearTimeout(gameStartTimer);
    gameStartTimer = setTimeout(startTapGame, 1500);
  }

  // =========================================================================
  // 13. Stage 5: Core Micro-Game — Rapid-Tap to Shatter 2026 Cage
  // =========================================================================
  function startTapGame() {
    if (currentState !== 'glitch' || breakthroughTriggered) return;

    setAppState('game');
    if (els.app) {
      els.app.classList.add('glitch-active');
    }

    progress = 0;
    tapCount = 0;
    gameStartTime = 0;
    lastTapTime = performance.now();
    prevDecayTime = lastTapTime;

    updateProgressUI(0);
    updateGamePrompt(0);

    if (glassCrack) {
      if (typeof glassCrack.resize === 'function') {
        glassCrack.resize();
      }
      if (typeof glassCrack.activate === 'function') {
        glassCrack.activate();
      }
    }

    cancelAnimationFrame(decayRaf);
    decayLoop(performance.now());
  }

  function decayLoop(now) {
    if (currentState !== 'game' || breakthroughTriggered) return;

    var dt = Math.min(0.1, Math.max(0, (now - prevDecayTime) / 1000));
    prevDecayTime = now;

    if (now - lastTapTime > 260 && progress > 0) {
      progress = Math.max(0, progress - 4.2 * dt);
      var norm = progress / 100;
      updateProgressUI(progress);
      updateGamePrompt(progress);
      setNormalOpacity(norm);
      if (glassCrack && typeof glassCrack.setProgress === 'function') {
        glassCrack.setProgress(norm);
      }
    }

    decayRaf = requestAnimationFrame(decayLoop);
  }

  function handleGameTap(clientX, clientY) {
    if (currentState !== 'game' || breakthroughTriggered) return;

    var now = performance.now();
    if (gameStartTime === 0) {
      gameStartTime = now;
    }

    tapCount += 1;
    progress = Math.min(100, progress + 3.7);
    lastTapTime = now;

    var norm = progress / 100;

    if (glassCrack && typeof glassCrack.addCrack === 'function') {
      glassCrack.addCrack(clientX, clientY, norm);
    }

    setNormalOpacity(norm);
    triggerHitPulse();
    triggerShake('shake-hit', 140);
    safeVibrate(20);
    callAudio('playGlassCrack', norm);

    updateProgressUI(progress);
    updateGamePrompt(progress);

    if (progress >= 100) {
      triggerBreakthrough();
    }
  }

  // =========================================================================
  // 14. Stage 6: Breakthrough Rebirth & 2027 Fireworks
  // =========================================================================
  function triggerBreakthrough() {
    if (breakthroughTriggered) return;
    breakthroughTriggered = true;

    cancelAnimationFrame(decayRaf);
    clearInterval(negativeTimer);
    clearTimeout(gameStartTimer);
    stopTelemetryLoop();
    restoreLiveHudMeta();

    var elapsedSec = gameStartTime > 0 ? (performance.now() - gameStartTime) / 1000 : 0.1;
    var durationStr = Math.max(0.1, elapsedSec).toFixed(1);
    var serialNum = 'NO. 2027-' + String(Math.floor(1000 + Math.random() * 9000));
    var rankTitle = elapsedSec < 5.0
      ? 'S+ 光速破壁者'
      : (elapsedSec < 8.0 ? 'S 破壁先锋' : 'A+ 时空突围者');

    lastTicketSerial = serialNum;
    lastTicketRank = rankTitle;
    lastDurationStr = durationStr;
    lastTapCount = tapCount;
    lastPosterDataUrl = '';

    callAudio('stopHum');
    callAudio('playGlassShatter');
    safeVibrate([40, 30, 80]);

    if (els.app) {
      els.app.classList.remove('glitch-active');
    }
    if (els.gameHud) {
      els.gameHud.classList.remove('high-energy');
    }
    setAppState('breakthrough');
    triggerShake('shake-big', 650);

    // Ensure blackout video is out of the way and full city lights return
    if (els.blackoutVideo) {
      els.blackoutVideo.onended = null;
      els.blackoutVideo.style.opacity = '0';
      els.blackoutVideo.style.pointerEvents = 'none';
      try {
        els.blackoutVideo.pause();
      } catch (_) {}
    }
    setNormalOpacity(1);

    if (glassCrack && typeof glassCrack.shatter === 'function') {
      glassCrack.shatter();
    }

    hideEl(els.countdownBlock);

    if (fireworks && typeof fireworks.startCelebration === 'function') {
      fireworks.startCelebration();
    }

    // Prepare victory overlay & report card
    if (els.victoryTitle) {
      els.victoryTitle.textContent = defaultVictoryTitle;
    }
    if (els.victorySubtitle) {
      els.victorySubtitle.textContent = defaultVictorySubtitle;
    }
    if (els.reportSerial) {
      els.reportSerial.textContent = serialNum;
    }
    if (els.reportRank) {
      els.reportRank.textContent = rankTitle;
    }
    if (els.reportDuration) {
      els.reportDuration.textContent = durationStr;
    }
    if (els.reportTaps) {
      els.reportTaps.textContent = String(tapCount);
    }
    if (els.btnShowReport) {
      showEl(els.btnShowReport);
      els.btnShowReport.style.display = '';
    }

    clearTimeout(victoryOverlayTimer);
    victoryOverlayTimer = setTimeout(function () {
      if (currentState !== 'breakthrough') return;
      hideEl(els.freeplayBar);
      showEl(els.reportCard);
      setAppState('victory');
    }, 450);
  }

  // =========================================================================
  // 14.5. HD 9:16 Commemorative Poster Generator
  // =========================================================================
  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function renderPosterCanvas(useBgPhoto) {
    var W = 1080;
    var H = 1920;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    // 1. Background: cover-cropped #bg-normal or rich cinema night sky gradient
    var drewPhoto = false;
    if (useBgPhoto && els.bgNormal && els.bgNormal.complete && els.bgNormal.naturalWidth > 0 && els.bgNormal.naturalHeight > 0) {
      try {
        var iw = els.bgNormal.naturalWidth;
        var ih = els.bgNormal.naturalHeight;
        var scale = Math.max(W / iw, H / ih);
        var dw = iw * scale;
        var dh = ih * scale;
        var dx = (W - dw) * 0.5;
        var dy = (H - dh) * 0.5;
        ctx.drawImage(els.bgNormal, dx, dy, dw, dh);
        drewPhoto = true;
      } catch (_) {
        drewPhoto = false;
      }
    }

    if (!drewPhoto) {
      var sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#040814');
      sky.addColorStop(0.45, '#0b1832');
      sky.addColorStop(0.78, '#162544');
      sky.addColorStop(1, '#090e1c');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // Warm distant skyline ambient glow
      var horizonGlow = ctx.createRadialGradient(W * 0.5, H * 0.72, 40, W * 0.5, H * 0.72, W * 0.75);
      horizonGlow.addColorStop(0, 'rgba(255, 196, 98, 0.24)');
      horizonGlow.addColorStop(0.55, 'rgba(232, 152, 68, 0.08)');
      horizonGlow.addColorStop(1, 'rgba(10, 18, 36, 0)');
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Subtle top & bottom cinema vignette
    var topVig = ctx.createLinearGradient(0, 0, 0, H * 0.42);
    topVig.addColorStop(0, 'rgba(3, 6, 14, 0.76)');
    topVig.addColorStop(0.6, 'rgba(3, 6, 14, 0.26)');
    topVig.addColorStop(1, 'rgba(3, 6, 14, 0)');
    ctx.fillStyle = topVig;
    ctx.fillRect(0, 0, W, H * 0.42);

    var botVig = ctx.createLinearGradient(0, H * 0.48, 0, H);
    botVig.addColorStop(0, 'rgba(3, 6, 14, 0)');
    botVig.addColorStop(0.55, 'rgba(4, 7, 16, 0.56)');
    botVig.addColorStop(1, 'rgba(3, 5, 12, 0.88)');
    ctx.fillStyle = botVig;
    ctx.fillRect(0, H * 0.48, W, H * 0.52);

    // Fine starlight dots in upper sky
    ctx.save();
    for (var s = 0; s < 58; s++) {
      var sx = ((s * 197 + 83) % (W - 80)) + 40;
      var sy = ((s * 131 + 59) % Math.round(H * 0.44)) + 48;
      var sr = (s % 4 === 0) ? 2.1 : 1.2;
      var sa = 0.22 + ((s * 29) % 50) / 100;
      ctx.fillStyle = (s % 3 === 0)
        ? 'rgba(255, 232, 175, ' + sa.toFixed(2) + ')'
        : 'rgba(255, 255, 255, ' + (sa * 0.75).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Festive golden/champagne stylized firework bursts in upper sky
    var bursts = [
      { cx: 230, cy: 360, r: 155, rays: 28, color: '#ffd984' },
      { cx: 835, cy: 295, r: 185, rays: 34, color: '#ffe8b2' },
      { cx: 560, cy: 215, r: 115, rays: 22, color: '#ffbe5c' }
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var b = 0; b < bursts.length; b++) {
      var fw = bursts[b];
      var core = ctx.createRadialGradient(fw.cx, fw.cy, 2, fw.cx, fw.cy, fw.r * 0.75);
      core.addColorStop(0, 'rgba(255, 248, 224, 0.55)');
      core.addColorStop(0.35, 'rgba(255, 206, 108, 0.22)');
      core.addColorStop(1, 'rgba(255, 180, 64, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(fw.cx, fw.cy, fw.r * 0.75, 0, Math.PI * 2);
      ctx.fill();

      for (var r = 0; r < fw.rays; r++) {
        var ang = (r / fw.rays) * Math.PI * 2 + b * 0.27;
        var len = fw.r * (0.62 + ((r * 37) % 38) / 100);
        var x1 = fw.cx + Math.cos(ang) * (len * 0.16);
        var y1 = fw.cy + Math.sin(ang) * (len * 0.16);
        var x2 = fw.cx + Math.cos(ang) * len;
        var y2 = fw.cy + Math.sin(ang) * len + 12;

        var rayGrad = ctx.createLinearGradient(x1, y1, x2, y2);
        rayGrad.addColorStop(0, 'rgba(255, 244, 208, 0.05)');
        rayGrad.addColorStop(0.7, 'rgba(255, 214, 122, 0.45)');
        rayGrad.addColorStop(1, fw.color);
        ctx.strokeStyle = rayGrad;
        ctx.lineWidth = (r % 3 === 0) ? 2.4 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.fillStyle = '#fff5d6';
        ctx.beginPath();
        ctx.arc(x2, y2, (r % 3 === 0) ? 2.8 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 3. Delicate 1px champagne-gold viewfinder corner brackets
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 214, 152, 0.62)';
    ctx.lineWidth = 1.5;
    var inset = 54;
    var arm = 48;
    // Top-left
    ctx.beginPath();
    ctx.moveTo(inset, inset + arm);
    ctx.lineTo(inset, inset);
    ctx.lineTo(inset + arm, inset);
    // Top-right
    ctx.moveTo(W - inset - arm, inset);
    ctx.lineTo(W - inset, inset);
    ctx.lineTo(W - inset, inset + arm);
    // Bottom-left
    ctx.moveTo(inset, H - inset - arm);
    ctx.lineTo(inset, H - inset);
    ctx.lineTo(inset + arm, H - inset);
    // Bottom-right
    ctx.moveTo(W - inset - arm, H - inset);
    ctx.lineTo(W - inset, H - inset);
    ctx.lineTo(W - inset, H - inset - arm);
    ctx.stroke();

    // Subtle top telemetry caption inside frame
    ctx.fillStyle = 'rgba(244, 224, 178, 0.62)';
    ctx.font = '500 22px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CAM-04 \u00b7 2027.01.01 00:00:00 CST', W * 0.5, inset + 26);
    ctx.restore();

    // 4. Champagne-gold serif title & subtitle
    ctx.save();
    ctx.textAlign = 'center';
    var titleGrad = ctx.createLinearGradient(0, 515, 0, 635);
    titleGrad.addColorStop(0, '#fff7dc');
    titleGrad.addColorStop(0.5, '#f4cf82');
    titleGrad.addColorStop(1, '#d59d43');
    ctx.fillStyle = titleGrad;
    ctx.shadowColor = 'rgba(255, 198, 92, 0.35)';
    ctx.shadowBlur = 24;
    ctx.font = '700 96px "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif CN", Georgia, serif';
    ctx.fillText('2027 新年快乐', W * 0.5, 610);

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(248, 236, 206, 0.88)';
    ctx.font = '400 32px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('已成功击碎时间循环 \u00b7 欢迎登陆 2027', W * 0.5, 682);
    ctx.restore();

    // 5. Sleek frosted dark-glass collector's ticket stub at lower-middle
    var cardX = 96;
    var cardY = 1130;
    var cardW = W - cardX * 2;
    var cardH = 570;
    var dividerY = cardY + 398;

    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
    var cardBg = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
    cardBg.addColorStop(0, 'rgba(12, 18, 34, 0.82)');
    cardBg.addColorStop(1, 'rgba(8, 12, 24, 0.92)');
    ctx.fillStyle = cardBg;
    ctx.fill();

    // Inner subtle highlight & champagne-gold border
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(244, 210, 140, 0.45)';
    ctx.stroke();

    // Top-left & top-right header row: "2027 登陆凭证" + serial
    ctx.fillStyle = '#f4cf82';
    ctx.font = '600 30px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('2027 登陆凭证', cardX + 52, cardY + 76);

    ctx.fillStyle = 'rgba(244, 224, 178, 0.72)';
    ctx.font = '500 26px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(lastTicketSerial, cardX + cardW - 52, cardY + 76);

    // Subtle hairline under header
    ctx.strokeStyle = 'rgba(244, 214, 152, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cardX + 52, cardY + 108);
    ctx.lineTo(cardX + cardW - 52, cardY + 108);
    ctx.stroke();

    // Rank badge pill
    var badgeW = 420;
    var badgeH = 74;
    var badgeX = W * 0.5 - badgeW * 0.5;
    var badgeY = cardY + 150;
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 37);
    var badgeGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX + badgeW, badgeY);
    badgeGrad.addColorStop(0, 'rgba(244, 206, 128, 0.18)');
    badgeGrad.addColorStop(0.5, 'rgba(255, 226, 158, 0.28)');
    badgeGrad.addColorStop(1, 'rgba(244, 206, 128, 0.18)');
    ctx.fillStyle = badgeGrad;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(246, 214, 145, 0.65)';
    ctx.stroke();

    ctx.fillStyle = '#ffebb8';
    ctx.font = '700 36px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(lastTicketRank, W * 0.5, badgeY + 49);

    // Stats line: 突围耗时 X.Xs  |  狂点 XX 次
    ctx.fillStyle = 'rgba(255, 250, 238, 0.94)';
    ctx.font = '600 40px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('突围耗时 ' + lastDurationStr + 's  |  狂点 ' + String(lastTapCount) + ' 次', W * 0.5, cardY + 318);

    // Dashed perforated divider line + ticket side notches
    ctx.save();
    ctx.setLineDash([12, 10]);
    ctx.strokeStyle = 'rgba(244, 210, 140, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 36, dividerY);
    ctx.lineTo(cardX + cardW - 36, dividerY);
    ctx.stroke();
    ctx.restore();

    // Ticket notches
    ctx.fillStyle = '#070b16';
    ctx.beginPath();
    ctx.arc(cardX, dividerY, 18, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cardX + cardW, dividerY, 18, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();

    // Footer blessing
    ctx.fillStyle = '#f4cf82';
    ctx.font = '500 34px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('水逆锁死 2026 \u00b7 2027 万事胜意', W * 0.5, dividerY + 96);

    ctx.restore();

    // Bottom subtle watermark
    ctx.save();
    ctx.fillStyle = 'rgba(244, 224, 178, 0.45)';
    ctx.font = '400 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('2027 跨年慢直播 \u00b7 滨江高空机位', W * 0.5, H - 84);
    ctx.restore();

    return canvas;
  }

  function generatePosterDataUrl() {
    var canvas = renderPosterCanvas(true);
    try {
      return canvas.toDataURL('image/png');
    } catch (_) {
      // Fallback if local file:// image taints canvas
      var safeCanvas = renderPosterCanvas(false);
      try {
        return safeCanvas.toDataURL('image/png');
      } catch (__) {
        return safeCanvas.toDataURL('image/jpeg', 0.92);
      }
    }
  }

  function openPosterModal() {
    lastPosterDataUrl = generatePosterDataUrl();
    if (els.posterPreviewImg && lastPosterDataUrl) {
      els.posterPreviewImg.src = lastPosterDataUrl;
    }
    if (els.posterModal) {
      showEl(els.posterModal);
    }
  }

  function closePosterModal() {
    if (els.posterModal) {
      hideEl(els.posterModal);
    }
  }

  function downloadPosterImage() {
    var dataUrl = lastPosterDataUrl || generatePosterDataUrl();
    if (!dataUrl) return;
    var link = document.createElement('a');
    link.href = dataUrl;
    link.download = '2027-登陆凭证.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // =========================================================================
  // 15. Reset & Hidden 5-Tap Backdoor
  // =========================================================================
  function resetAndJumpToLast10s() {
    cancelAnimationFrame(countdownRaf);
    cancelAnimationFrame(videoPollRaf);
    cancelAnimationFrame(decayRaf);
    clearTimeout(blackoutFallbackTimer);
    clearInterval(negativeTimer);
    clearTimeout(gameStartTimer);
    clearTimeout(victoryOverlayTimer);
    clearTimeout(shakeTimer);
    clearTimeout(pulseTimer);
    stopTelemetryLoop();
    restoreLiveHudMeta();

    callAudio('stopAll');
    callAudio('init');
    callAudio('resume');

    if (fireworks && typeof fireworks.stop === 'function') {
      fireworks.stop();
    }
    if (glassCrack && typeof glassCrack.reset === 'function') {
      glassCrack.reset();
    }

    if (els.blackoutVideo) {
      els.blackoutVideo.onended = null;
      els.blackoutVideo.onerror = null;
      els.blackoutVideo.style.opacity = '0';
      els.blackoutVideo.style.pointerEvents = 'none';
      try {
        els.blackoutVideo.pause();
        els.blackoutVideo.currentTime = 0;
      } catch (_) {}
    }

    if (els.app) {
      els.app.classList.remove('glitch-active', 'shake-big', 'shake-hit');
    }
    if (els.gameHud) {
      els.gameHud.classList.remove('high-energy');
    }
    if (els.bgNormal) {
      els.bgNormal.classList.remove('breathing');
    }
    if (els.bgPulse) {
      els.bgPulse.classList.remove('pulse');
    }

    hideEl(els.reportCard);
    hideEl(els.freeplayBar);
    hideEl(els.posterModal);

    hasEntered = true;
    progress = 0;
    tapCount = 0;
    gameStartTime = 0;
    negativeSeconds = 0;
    freeFireworksMode = false;
    videoStarted = false;
    blackoutTriggered = false;
    breakthroughTriggered = false;

    handleResize();
    startLiveCountdown(true);
  }

  function handleLiveBadgeTap(e) {
    e.stopPropagation();
    var now = performance.now();
    backdoorTaps.push(now);
    backdoorTaps = backdoorTaps.filter(function (t) {
      return now - t <= 2500;
    });
    if (backdoorTaps.length >= 5) {
      backdoorTaps = [];
      resetAndJumpToLast10s();
    }
  }

  // =========================================================================
  // 16. Event Wiring
  // =========================================================================
  function bindEvents() {
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    if (els.btnEnter) {
      els.btnEnter.addEventListener('click', onEnterClick);
    }

    if (els.liveBadge) {
      els.liveBadge.addEventListener('pointerdown', handleLiveBadgeTap);
    }

    if (els.stage) {
      els.stage.addEventListener('pointerdown', function (e) {
        if (e.target && e.target.closest && e.target.closest('#live-badge')) {
          return;
        }
        if (currentState === 'game' && !breakthroughTriggered) {
          handleGameTap(e.clientX, e.clientY);
          return;
        }
        if (freeFireworksMode && currentState === 'victory') {
          if (els.posterModal && !els.posterModal.classList.contains('hidden')) {
            return;
          }
          if (e.target && e.target.closest && e.target.closest('button, #report-card, #freeplay-bar, #poster-modal')) {
            return;
          }
          if (fireworks && typeof fireworks.launchAt === 'function') {
            fireworks.launchAt(e.clientX, e.clientY);
          }
          callAudio('playFireworkLaunch');
        }
      });
    }

    if (els.btnSavePoster) {
      els.btnSavePoster.addEventListener('click', function (e) {
        e.stopPropagation();
        openPosterModal();
      });
    }

    if (els.btnDownloadPoster) {
      els.btnDownloadPoster.addEventListener('click', function (e) {
        e.stopPropagation();
        downloadPosterImage();
      });
    }

    if (els.btnClosePoster) {
      els.btnClosePoster.addEventListener('click', function (e) {
        e.stopPropagation();
        closePosterModal();
      });
    }

    if (els.posterModal) {
      els.posterModal.addEventListener('pointerdown', function (e) {
        e.stopPropagation();
      });
      els.posterModal.addEventListener('click', function (e) {
        e.stopPropagation();
        if (e.target === els.posterModal) {
          closePosterModal();
        }
      });
    }

    if (els.btnDismissReport) {
      els.btnDismissReport.addEventListener('click', function (e) {
        e.stopPropagation();
        hideEl(els.reportCard);
        showEl(els.freeplayBar);
        freeFireworksMode = true;
      });
    }

    if (els.btnShowReport) {
      els.btnShowReport.addEventListener('click', function (e) {
        e.stopPropagation();
        hideEl(els.freeplayBar);
        showEl(els.reportCard);
        freeFireworksMode = false;
      });
    }

    if (els.btnReplay) {
      els.btnReplay.addEventListener('click', function (e) {
        e.stopPropagation();
        resetAndJumpToLast10s();
      });
    }

    if (els.btnReplayMini) {
      els.btnReplayMini.addEventListener('click', function (e) {
        e.stopPropagation();
        resetAndJumpToLast10s();
      });
    }
  }

  // =========================================================================
  // 17. Bootstrap
  // =========================================================================
  function init() {
    setAppState('splash');
    initSplashBadge();
    watchBackgroundImage(els.bgNormal);
    watchBackgroundImage(els.bgBlackout);
    bindEvents();
    handleResize();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
