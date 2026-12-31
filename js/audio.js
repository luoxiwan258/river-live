/**
 * AudioEngine - Pure Web Audio API procedural sound synthesis
 * for 【时间断裂】2027 跨年慢直播倒计时 & 狂点破局微游戏
 * Zero dependencies, classic script attaching window.AudioEngine.
 */
(function (global) {
  'use strict';

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.noiseBuffer = null;
      this.distortionCurve = null;

      // Active sustained hum state
      this.humNodes = null;
      this.humActive = false;

      // Track long-running nodes so stopAll() can clean them up
      this.activeNodes = new Set();
    }

    init() {
      try {
        if (!this.ctx) {
          var AudioCtx = global.AudioContext || global.webkitAudioContext;
          if (!AudioCtx) return null;
          this.ctx = new AudioCtx();

          // Master chain: masterGain -> compressor -> destination
          this.compressor = this.ctx.createDynamicsCompressor();
          this.compressor.threshold.setValueAtTime(-10, this.ctx.currentTime);
          this.compressor.knee.setValueAtTime(16, this.ctx.currentTime);
          this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
          this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
          this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.setValueAtTime(0.9, this.ctx.currentTime);

          this.masterGain.connect(this.compressor);
          this.compressor.connect(this.ctx.destination);

          this._buildNoiseBuffer();
          this._buildDistortionCurve();
        }
        return this.ctx;
      } catch (e) {
        return null;
      }
    }

    resume() {
      try {
        var ctx = this.init();
        if (ctx && ctx.state === 'suspended') {
          var p = ctx.resume();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {});
          }
        }
      } catch (e) {
        // Ignore autoplay or audio context errors
      }
    }

    _buildNoiseBuffer() {
      if (!this.ctx || this.noiseBuffer) return;
      var sampleRate = this.ctx.sampleRate || 44100;
      var length = Math.floor(sampleRate * 2); // 2 seconds reusable white noise
      var buffer = this.ctx.createBuffer(1, length, sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    _buildDistortionCurve() {
      if (this.distortionCurve) return;
      var n = 256;
      var curve = new Float32Array(n);
      var amount = 38;
      for (var i = 0; i < n; i++) {
        var x = (i * 2) / n - 1;
        // Stepped/harsh grit curve for glitch bit-crush feel
        var crushed = Math.round(x * 7) / 7;
        curve[i] = ((3 + amount) * crushed * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(crushed));
      }
      this.distortionCurve = curve;
    }

    _ensureReady() {
      var ctx = this.init();
      if (!ctx) return null;
      if (ctx.state === 'suspended') {
        try {
          var p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) {}
      }
      return ctx;
    }

    _trackNode(node) {
      var self = this;
      this.activeNodes.add(node);
      if ('onended' in node) {
        node.onended = function () {
          self.activeNodes.delete(node);
          try {
            node.disconnect();
          } catch (e) {}
        };
      }
    }

    /**
     * Crisp, restrained broadcast studio clock tick (~25ms, 1800-2400Hz)
     */
    playTick() {
      try {
        var ctx = this._ensureReady();
        if (!ctx || !this.noiseBuffer) return;
        var now = ctx.currentTime;

        // 1. High-passed crisp noise click
        var noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2150, now);
        bp.Q.setValueAtTime(3.2, now);

        var nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.11, now + 0.002);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);

        var offset = Math.random() * 1.5;
        noise.start(now, offset, 0.03);
        this._trackNode(noise);

        // 2. Subtle metallic/wood body ping
        var osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(2050, now);
        osc.frequency.exponentialRampToValueAtTime(1650, now + 0.022);

        var oGain = ctx.createGain();
        oGain.gain.setValueAtTime(0.0001, now);
        oGain.gain.linearRampToValueAtTime(0.06, now + 0.0015);
        oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);

        osc.connect(oGain);
        oGain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.028);
        this._trackNode(osc);
      } catch (e) {}
    }

    /**
     * Deep, resonant preparatory bell pulse for the final 5 seconds.
     * Slightly stronger as secondsLeft approaches 1.
     */
    playCountdownBell(secondsLeft) {
      try {
        var ctx = this._ensureReady();
        if (!ctx) return;
        var now = ctx.currentTime;

        var s = clamp(typeof secondsLeft === 'number' ? secondsLeft : 3, 1, 5);
        var urgency = (6 - s) / 5; // 0.2 at 5s -> 1.0 at 1s
        var baseGain = 0.14 + urgency * 0.14; // 0.168 -> 0.28
        var decay = 0.72 + urgency * 0.28;

        var partials = [
          { freq: 220, type: 'sine', amp: 1.0, dur: decay },
          { freq: 440, type: 'sine', amp: 0.48, dur: decay * 0.85 },
          { freq: 660, type: 'triangle', amp: 0.22 + urgency * 0.08, dur: decay * 0.65 },
          { freq: 1100, type: 'sine', amp: 0.08 + urgency * 0.05, dur: decay * 0.4 }
        ];

        for (var i = 0; i < partials.length; i++) {
          var p = partials[i];
          var osc = ctx.createOscillator();
          osc.type = p.type;
          osc.frequency.setValueAtTime(p.freq, now);

          var g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(baseGain * p.amp, now + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);

          osc.connect(g);
          g.connect(this.masterGain);

          osc.start(now);
          osc.stop(now + p.dur + 0.03);
          this._trackNode(osc);
        }
      } catch (e) {}
    }

    /**
     * Dramatic pitch-dropping warped tape-stop bell chime (~1.4s)
     */
    playBlackoutGlitch() {
      try {
        var ctx = this._ensureReady();
        if (!ctx || !this.noiseBuffer) return;
        var now = ctx.currentTime;
        var dur = 1.42;

        // 1. Warped detuned bell oscillators bending down like power-loss tape stop
        var freqs = [
          { start: 520, end: 58, type: 'sawtooth', amp: 0.16 },
          { start: 780, end: 82, type: 'triangle', amp: 0.18 },
          { start: 531, end: 49, type: 'sine', amp: 0.15 },
          { start: 1046, end: 115, type: 'sine', amp: 0.08 }
        ];

        var lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(3200, now);
        lp.frequency.exponentialRampToValueAtTime(280, now + dur);
        lp.Q.setValueAtTime(4.0, now);

        var shaper = ctx.createWaveShaper();
        shaper.curve = this.distortionCurve;
        shaper.oversample = '2x';

        var bellBus = ctx.createGain();
        bellBus.gain.setValueAtTime(0.0001, now);
        bellBus.gain.linearRampToValueAtTime(0.85, now + 0.018);
        bellBus.gain.setValueAtTime(0.75, now + 0.35);
        bellBus.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        bellBus.connect(shaper);
        shaper.connect(lp);
        lp.connect(this.masterGain);

        for (var i = 0; i < freqs.length; i++) {
          var f = freqs[i];
          var osc = ctx.createOscillator();
          osc.type = f.type;
          osc.frequency.setValueAtTime(f.start, now);
          // Brief stuttered bend then steep drop
          osc.frequency.linearRampToValueAtTime(f.start * 0.94, now + 0.12);
          osc.frequency.exponentialRampToValueAtTime(f.end, now + dur * 0.92);

          var og = ctx.createGain();
          og.gain.setValueAtTime(f.amp, now);

          osc.connect(og);
          og.connect(bellBus);
          osc.start(now);
          osc.stop(now + dur + 0.04);
          this._trackNode(osc);
        }

        // 2. Short harsh bit-crush / electrical arc noise burst at impact + glitch stutter
        var burstTimes = [0, 0.16, 0.24];
        var burstDurs = [0.14, 0.06, 0.11];
        for (var b = 0; b < burstTimes.length; b++) {
          var bt = now + burstTimes[b];
          var bd = burstDurs[b];
          var n = ctx.createBufferSource();
          n.buffer = this.noiseBuffer;

          var bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1400 + b * 650, bt);
          bp.Q.setValueAtTime(1.8, bt);

          var ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0001, bt);
          ng.gain.linearRampToValueAtTime(b === 0 ? 0.32 : 0.18, bt + 0.005);
          ng.gain.exponentialRampToValueAtTime(0.0001, bt + bd);

          n.connect(bp);
          bp.connect(ng);
          ng.connect(this.masterGain);

          n.start(bt, Math.random() * 1.2, bd + 0.02);
          this._trackNode(n);
        }

        // 3. Sub-bass power-off thump
        var sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(115, now);
        sub.frequency.exponentialRampToValueAtTime(28, now + 0.65);

        var sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, now);
        sg.gain.linearRampToValueAtTime(0.32, now + 0.015);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

        sub.connect(sg);
        sg.connect(this.masterGain);
        sub.start(now);
        sub.stop(now + 0.75);
        this._trackNode(sub);
      } catch (e) {}
    }

    /**
     * Continuous low-frequency electrical hum (50Hz + 100Hz + subtle filtered static crackle)
     */
    startHum() {
      try {
        if (this.humActive && this.humNodes) return;
        var ctx = this._ensureReady();
        if (!ctx || !this.noiseBuffer) return;

        var now = ctx.currentTime;
        var humMaster = ctx.createGain();
        humMaster.gain.setValueAtTime(0.0001, now);
        humMaster.gain.linearRampToValueAtTime(1.0, now + 0.45);
        humMaster.connect(this.masterGain);

        // 50Hz mains fundamental
        var osc50 = ctx.createOscillator();
        osc50.type = 'sine';
        osc50.frequency.setValueAtTime(50, now);
        var g50 = ctx.createGain();
        g50.gain.setValueAtTime(0.11, now);
        osc50.connect(g50);
        g50.connect(humMaster);

        // 100Hz harmonic buzz
        var osc100 = ctx.createOscillator();
        osc100.type = 'triangle';
        osc100.frequency.setValueAtTime(100, now);
        var lp100 = ctx.createBiquadFilter();
        lp100.type = 'lowpass';
        lp100.frequency.setValueAtTime(240, now);
        var g100 = ctx.createGain();
        g100.gain.setValueAtTime(0.045, now);
        osc100.connect(lp100);
        lp100.connect(g100);
        g100.connect(humMaster);

        // Subtle filtered static crackle
        var staticSrc = ctx.createBufferSource();
        staticSrc.buffer = this.noiseBuffer;
        staticSrc.loop = true;

        var staticFilter = ctx.createBiquadFilter();
        staticFilter.type = 'bandpass';
        staticFilter.frequency.setValueAtTime(3400, now);
        staticFilter.Q.setValueAtTime(2.0, now);

        var gStatic = ctx.createGain();
        gStatic.gain.setValueAtTime(0.014, now);

        // Gentle slow LFO modulation on static for eerie live-signal feel
        var lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.85, now);
        var lfoGain = ctx.createGain();
        lfoGain.gain.setValueAtTime(0.007, now);
        lfo.connect(lfoGain);
        lfoGain.connect(gStatic.gain);

        staticSrc.connect(staticFilter);
        staticFilter.connect(gStatic);
        gStatic.connect(humMaster);

        osc50.start(now);
        osc100.start(now);
        staticSrc.start(now);
        lfo.start(now);

        this.humNodes = {
          master: humMaster,
          sources: [osc50, osc100, staticSrc, lfo]
        };
        this.humActive = true;
      } catch (e) {}
    }

    stopHum(immediate) {
      try {
        if (!this.humNodes || !this.ctx) {
          this.humActive = false;
          this.humNodes = null;
          return;
        }
        var nodes = this.humNodes;
        this.humNodes = null;
        this.humActive = false;

        var now = this.ctx.currentTime;
        var fadeTime = immediate ? 0.04 : 0.25;

        nodes.master.gain.cancelScheduledValues(now);
        nodes.master.gain.setValueAtTime(Math.max(nodes.master.gain.value, 0.0001), now);
        nodes.master.gain.exponentialRampToValueAtTime(0.0001, now + fadeTime);

        var stopAt = now + fadeTime + 0.03;
        for (var i = 0; i < nodes.sources.length; i++) {
          try {
            nodes.sources[i].stop(stopAt);
          } catch (e) {}
        }
      } catch (e) {
        this.humActive = false;
        this.humNodes = null;
      }
    }

    /**
     * Crisp glass fracture + impact thud. Pitch rises progressively with progress0to1.
     */
    playGlassCrack(progress0to1) {
      try {
        var ctx = this._ensureReady();
        if (!ctx || !this.noiseBuffer) return;
        var now = ctx.currentTime;
        var p = clamp(typeof progress0to1 === 'number' ? progress0to1 : 0, 0, 1);

        // 1. Tight punchy sub-thud
        var sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(145 + p * 35, now);
        sub.frequency.exponentialRampToValueAtTime(42, now + 0.085);

        var subGain = ctx.createGain();
        subGain.gain.setValueAtTime(0.0001, now);
        subGain.gain.linearRampToValueAtTime(0.26 + p * 0.08, now + 0.004);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

        sub.connect(subGain);
        subGain.connect(this.masterGain);
        sub.start(now);
        sub.stop(now + 0.11);
        this._trackNode(sub);

        // 2. Bandpass crisp fracture noise
        var noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1700 + p * 2800 + (Math.random() - 0.5) * 280, now);
        bp.Q.setValueAtTime(2.6, now);

        var nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.22 + p * 0.1, now + 0.003);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
        noise.start(now, Math.random() * 1.5, 0.095);
        this._trackNode(noise);

        // 3. Sharp crystalline chimes scaling ~900Hz -> ~2800Hz
        var baseFreq = 900 + p * 1900;
        var ratios = [1.0, 1.37, 1.89];
        for (var i = 0; i < ratios.length; i++) {
          var jitter = 0.96 + Math.random() * 0.08;
          var osc = ctx.createOscillator();
          osc.type = i === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(baseFreq * ratios[i] * jitter, now + i * 0.006);

          var og = ctx.createGain();
          var peak = (i === 0 ? 0.12 : 0.075) * (0.85 + p * 0.35);
          var dur = 0.09 + i * 0.035 + p * 0.04;
          og.gain.setValueAtTime(0.0001, now + i * 0.006);
          og.gain.linearRampToValueAtTime(peak, now + i * 0.006 + 0.003);
          og.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.006 + dur);

          osc.connect(og);
          og.connect(this.masterGain);
          osc.start(now + i * 0.006);
          osc.stop(now + i * 0.006 + dur + 0.02);
          this._trackNode(osc);
        }
      } catch (e) {}
    }

    /**
     * Thunderous glass explosion + cascading crystalline tinkles +
     * uplifting warm golden major-9th shimmer chord resolving into 2027!
     */
    playGlassShatter() {
      try {
        var ctx = this._ensureReady();
        if (!ctx || !this.noiseBuffer) return;
        var now = ctx.currentTime;

        // Stop electrical hum immediately on breakthrough
        this.stopHum(true);

        // 1. Deep impact boom
        var boom = ctx.createOscillator();
        boom.type = 'sine';
        boom.frequency.setValueAtTime(120, now);
        boom.frequency.exponentialRampToValueAtTime(28, now + 0.55);

        var boomGain = ctx.createGain();
        boomGain.gain.setValueAtTime(0.0001, now);
        boomGain.gain.linearRampToValueAtTime(0.48, now + 0.01);
        boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);

        boom.connect(boomGain);
        boomGain.connect(this.masterGain);
        boom.start(now);
        boom.stop(now + 0.68);
        this._trackNode(boom);

        // 2. Layered broadband glass crash crackle
        var crashConfigs = [
          { delay: 0.0, freq: 2400, q: 0.8, amp: 0.42, dur: 0.32, type: 'highpass' },
          { delay: 0.03, freq: 4200, q: 1.5, amp: 0.34, dur: 0.48, type: 'bandpass' },
          { delay: 0.09, freq: 5800, q: 2.2, amp: 0.24, dur: 0.52, type: 'highpass' }
        ];
        for (var c = 0; c < crashConfigs.length; c++) {
          var cfg = crashConfigs[c];
          var ct = now + cfg.delay;
          var n = ctx.createBufferSource();
          n.buffer = this.noiseBuffer;

          var f = ctx.createBiquadFilter();
          f.type = cfg.type;
          f.frequency.setValueAtTime(cfg.freq, ct);
          f.Q.setValueAtTime(cfg.q, ct);

          var ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0001, ct);
          ng.gain.linearRampToValueAtTime(cfg.amp, ct + 0.008);
          ng.gain.exponentialRampToValueAtTime(0.0001, ct + cfg.dur);

          n.connect(f);
          f.connect(ng);
          ng.connect(this.masterGain);
          n.start(ct, Math.random() * 1.2, cfg.dur + 0.03);
          this._trackNode(n);
        }

        // 3. Cascading high-frequency crystalline tinkles
        for (var t = 0; t < 11; t++) {
          var delay = 0.02 + t * 0.048 + Math.random() * 0.035;
          var tt = now + delay;
          var shardFreq = 1800 + Math.random() * 3800;

          var sOsc = ctx.createOscillator();
          sOsc.type = t % 2 === 0 ? 'sine' : 'triangle';
          sOsc.frequency.setValueAtTime(shardFreq, tt);
          sOsc.frequency.exponentialRampToValueAtTime(shardFreq * 0.95, tt + 0.18);

          var sGain = ctx.createGain();
          var sAmp = 0.09 * (1 - t / 14);
          sGain.gain.setValueAtTime(0.0001, tt);
          sGain.gain.linearRampToValueAtTime(sAmp, tt + 0.004);
          sGain.gain.exponentialRampToValueAtTime(0.0001, tt + 0.22);

          sOsc.connect(sGain);
          sGain.connect(this.masterGain);
          sOsc.start(tt);
          sOsc.stop(tt + 0.25);
          this._trackNode(sOsc);
        }

        // 4. Uplifting warm golden Dmaj9 shimmer chord resolving into 2027
        // D4 (293.66), F#4 (369.99), A4 (440.00), C#5 (554.37), E5 (659.25), A5 (880.00)
        var chordNotes = [
          { freq: 146.83, amp: 0.14, type: 'sine', attack: 0.16, dur: 2.6 },     // D3 warm bass
          { freq: 293.66, amp: 0.11, type: 'triangle', attack: 0.12, dur: 2.5 }, // D4
          { freq: 369.99, amp: 0.095, type: 'sine', attack: 0.18, dur: 2.4 },    // F#4
          { freq: 440.0, amp: 0.095, type: 'sine', attack: 0.2, dur: 2.5 },      // A4
          { freq: 554.37, amp: 0.075, type: 'sine', attack: 0.25, dur: 2.4 },    // C#5 (maj7)
          { freq: 659.25, amp: 0.07, type: 'sine', attack: 0.3, dur: 2.6 },      // E5 (maj9)
          { freq: 880.0, amp: 0.045, type: 'sine', attack: 0.38, dur: 2.3 }      // A5 shimmer
        ];

        var chordFilter = ctx.createBiquadFilter();
        chordFilter.type = 'lowpass';
        chordFilter.frequency.setValueAtTime(900, now + 0.06);
        chordFilter.frequency.exponentialRampToValueAtTime(3600, now + 0.75);
        chordFilter.frequency.exponentialRampToValueAtTime(1400, now + 2.8);
        chordFilter.connect(this.masterGain);

        for (var k = 0; k < chordNotes.length; k++) {
          var cn = chordNotes[k];
          var startT = now + 0.06 + k * 0.028;
          var cOsc = ctx.createOscillator();
          cOsc.type = cn.type;
          cOsc.frequency.setValueAtTime(cn.freq, startT);

          var cGain = ctx.createGain();
          cGain.gain.setValueAtTime(0.0001, startT);
          cGain.gain.linearRampToValueAtTime(cn.amp, startT + cn.attack);
          cGain.gain.exponentialRampToValueAtTime(0.0001, startT + cn.dur);

          cOsc.connect(cGain);
          cGain.connect(chordFilter);
          cOsc.start(startT);
          cOsc.stop(startT + cn.dur + 0.05);
          this._trackNode(cOsc);
        }
      } catch (e) {}
    }

    /**
     * Soft ascending whoosh (filtered noise sweep)
     */
    playFireworkLaunch() {
      try {
        var ctx = this._ensureReady();
        if (!ctx || !this.noiseBuffer) return;
        var now = ctx.currentTime;
        var dur = 0.42;

        var n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;

        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(380, now);
        bp.frequency.exponentialRampToValueAtTime(2200, now + dur);
        bp.Q.setValueAtTime(3.0, now);

        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.065, now + 0.09);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        n.connect(bp);
        bp.connect(g);
        g.connect(this.masterGain);

        n.start(now, Math.random() * 1.4, dur + 0.03);
        this._trackNode(n);
      } catch (e) {}
    }

    /**
     * Warm realistic firework pop + soft sparkling crackle
     */
    playFireworkBurst(intensity) {
      try {
        var ctx = this._ensureReady();
        if (!ctx || !this.noiseBuffer) return;
        var now = ctx.currentTime;
        var amp = clamp(typeof intensity === 'number' ? intensity : 1, 0.3, 1.5);

        // 1. Warm chesty pop / thump
        var pop = ctx.createOscillator();
        pop.type = 'sine';
        pop.frequency.setValueAtTime(125 + Math.random() * 25, now);
        pop.frequency.exponentialRampToValueAtTime(34, now + 0.18);

        var popGain = ctx.createGain();
        popGain.gain.setValueAtTime(0.0001, now);
        popGain.gain.linearRampToValueAtTime(0.24 * amp, now + 0.006);
        popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

        pop.connect(popGain);
        popGain.connect(this.masterGain);
        pop.start(now);
        pop.stop(now + 0.25);
        this._trackNode(pop);

        // 2. Warm low-mid air burst noise
        var burst = ctx.createBufferSource();
        burst.buffer = this.noiseBuffer;

        var lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1400, now);
        lp.frequency.exponentialRampToValueAtTime(260, now + 0.32);

        var bGain = ctx.createGain();
        bGain.gain.setValueAtTime(0.0001, now);
        bGain.gain.linearRampToValueAtTime(0.2 * amp, now + 0.008);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

        burst.connect(lp);
        lp.connect(bGain);
        bGain.connect(this.masterGain);
        burst.start(now, Math.random() * 1.4, 0.36);
        this._trackNode(burst);

        // 3. Soft sparkling crackle tail (4 tiny staggered high-passed pops)
        for (var i = 0; i < 4; i++) {
          var ct = now + 0.08 + i * 0.075 + Math.random() * 0.05;
          var crackle = ctx.createBufferSource();
          crackle.buffer = this.noiseBuffer;

          var hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(3600 + Math.random() * 2200, ct);

          var cg = ctx.createGain();
          cg.gain.setValueAtTime(0.0001, ct);
          cg.gain.linearRampToValueAtTime(0.055 * amp, ct + 0.003);
          cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.045);

          crackle.connect(hp);
          hp.connect(cg);
          cg.connect(this.masterGain);
          crackle.start(ct, Math.random() * 1.5, 0.055);
          this._trackNode(crackle);
        }
      } catch (e) {}
    }

    stopAll() {
      this.stopHum(true);
      try {
        this.activeNodes.forEach(function (node) {
          try {
            if (typeof node.stop === 'function') node.stop();
          } catch (e) {}
          try {
            node.disconnect();
          } catch (e) {}
        });
        this.activeNodes.clear();
      } catch (e) {}
    }
  }

  global.AudioEngine = AudioEngine;
})(window);
