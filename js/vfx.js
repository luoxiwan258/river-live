/**
 * VFX Engines - High-FPS 2D Canvas effects for 【时间断裂】2027 跨年慢直播
 * Exports on window:
 *   - window.GlassCrackEngine(canvas)
 *   - window.FireworksEngine(canvas, audioEngine)
 *   - window.FallbackSkyline(canvas)
 * Zero dependencies, classic script (file:// compatible).
 */
(function (global) {
  'use strict';

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function setupCanvasSize(canvas) {
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width || canvas.clientWidth || global.innerWidth || 390));
    var h = Math.max(1, Math.round(rect.height || canvas.clientHeight || global.innerHeight || 844));
    var pw = Math.round(w * dpr);
    var ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    return { width: w, height: h, dpr: dpr };
  }

  /* =========================================================================
   * 1. GlassCrackEngine
   * ========================================================================= */
  class GlassCrackEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext('2d') : null;
      this.width = 390;
      this.height = 844;
      this.dpr = 1;

      this.active = false;
      this.shattering = false;
      this.progress = 0;
      this.rafId = null;
      this.lastTime = 0;

      // Visual state
      this.cracks = [];       // Array of { cx, cy, segments: [{x1,y1,x2,y2,width,depth}], rings: [{r,a1,a2}] }
      this.sparks = [];       // Flying golden/cyan sparks
      this.impactRings = [];  // Brief expanding shock rings
      this.shockwaves = [];   // Expanding optical shockwave rings + golden core flares
      this.shards = [];       // Shatter polygons
      this.glitchLines = [];  // Subtle horizontal glitch micro-lines
      this.recentHits = [];   // Recent hit points for shatter origin

      this.shatterElapsed = 0;
      this.shatterDuration = 1.1;
      this.onShatterComplete = null;

      this._loop = this._loop.bind(this);
      this.resize();
    }

    resize() {
      if (!this.canvas) return;
      var dim = setupCanvasSize(this.canvas);
      this.width = dim.width;
      this.height = dim.height;
      this.dpr = dim.dpr;
    }

    activate() {
      if (!this.canvas || !this.ctx) return;
      this.resize();
      this.active = true;
      this.shattering = false;
      this.shards.length = 0;
      this.glitchLines.length = 0;

      // Seed a few subtle frozen glitch micro-lines
      for (var i = 0; i < 8; i++) {
        this.glitchLines.push(this._makeGlitchLine());
      }

      if (!this.rafId) {
        this.lastTime = performance.now();
        this.rafId = global.requestAnimationFrame(this._loop);
      }
    }

    _makeGlitchLine() {
      return {
        y: Math.random() * this.height,
        x: Math.random() * this.width * 0.7,
        len: 28 + Math.random() * (this.width * 0.35),
        alpha: 0.04 + Math.random() * 0.08,
        life: 0.15 + Math.random() * 0.65,
        isCyan: Math.random() > 0.35
      };
    }

    setProgress(progress0to1) {
      this.progress = clamp(typeof progress0to1 === 'number' ? progress0to1 : 0, 0, 1);
    }

    addCrack(clientX, clientY, progress0to1) {
      if (!this.canvas || !this.ctx || this.shattering) return;
      if (!this.active) this.activate();

      if (typeof progress0to1 === 'number') {
        this.setProgress(progress0to1);
      }

      var rect = this.canvas.getBoundingClientRect();
      var x = clamp(clientX - rect.left, 8, this.width - 8);
      var y = clamp(clientY - rect.top, 8, this.height - 8);

      this.recentHits.push({ x: x, y: y });
      if (this.recentHits.length > 6) this.recentHits.shift();

      // Cap total crack networks for steady 60fps on mobile
      if (this.cracks.length >= 24) {
        this.cracks.shift();
      }

      var crack = this._generateSpiderwebCrack(x, y, this.progress);
      this.cracks.push(crack);

      // Brief impact shock ring
      this.impactRings.push({
        x: x,
        y: y,
        r: 6,
        maxR: 48 + this.progress * 44,
        alpha: 0.85
      });

      // Optical shockwave ring (radius 6 -> 95px over ~280ms) + golden core flare
      if (this.shockwaves.length >= 16) {
        this.shockwaves.shift();
      }
      this.shockwaves.push({
        x: x,
        y: y,
        elapsed: 0,
        duration: 0.28,
        startR: 6,
        endR: 95,
        progress: this.progress
      });

      // Spawn 12-20 flying golden/cyan spark particles
      var sparkCount = 12 + Math.floor(Math.random() * 9);
      this._spawnSparks(x, y, sparkCount, 1.0 + this.progress * 0.45);
    }

    _generateSpiderwebCrack(cx, cy, progress) {
      var segments = [];
      var rayCount = 5 + Math.floor(Math.random() * 4); // 5..8 main rays
      var baseLen = (62 + progress * 95) * (Math.min(this.width, this.height) / 390);
      var rayTips = [];

      var startOffset = Math.random() * Math.PI * 2;
      for (var i = 0; i < rayCount; i++) {
        var angle = startOffset + (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.42;
        var len = baseLen * (0.65 + Math.random() * 0.75);
        var pts = this._traceBranch(cx, cy, angle, len, 0, segments);
        if (pts.length > 1) {
          rayTips.push(pts);
        }
      }

      // Spiderweb cross-arcs connecting adjacent rays near the impact center
      var webRingCount = 1 + (progress > 0.35 ? 1 : 0);
      for (var ring = 1; ring <= webRingCount; ring++) {
        for (var j = 0; j < rayTips.length; j++) {
          var a = rayTips[j];
          var b = rayTips[(j + 1) % rayTips.length];
          var idxA = Math.min(ring, a.length - 1);
          var idxB = Math.min(ring, b.length - 1);
          if (Math.random() < 0.72) {
            segments.push({
              x1: a[idxA].x,
              y1: a[idxA].y,
              x2: b[idxB].x,
              y2: b[idxB].y,
              width: 1.0,
              depth: 2
            });
          }
        }
      }

      return {
        cx: cx,
        cy: cy,
        segments: segments,
        birthProgress: progress
      };
    }

    _traceBranch(x0, y0, angle, totalLen, depth, outSegments) {
      var steps = depth === 0 ? 4 + Math.floor(Math.random() * 3) : 2 + Math.floor(Math.random() * 2);
      var stepLen = totalLen / steps;
      var x = x0;
      var y = y0;
      var curAngle = angle;
      var pts = [{ x: x, y: y }];

      for (var s = 0; s < steps; s++) {
        curAngle += (Math.random() - 0.5) * (depth === 0 ? 0.34 : 0.48);
        var nx = x + Math.cos(curAngle) * stepLen * (0.8 + Math.random() * 0.4);
        var ny = y + Math.sin(curAngle) * stepLen * (0.8 + Math.random() * 0.4);

        outSegments.push({
          x1: x,
          y1: y,
          x2: nx,
          y2: ny,
          width: depth === 0 ? Math.max(1.1, 2.3 - s * 0.25) : 1.0,
          depth: depth
        });

        pts.push({ x: nx, y: ny });

        // Fork sub-branch
        if (depth < 2 && s > 0 && Math.random() < (depth === 0 ? 0.48 : 0.28)) {
          var forkSign = Math.random() < 0.5 ? -1 : 1;
          var forkAngle = curAngle + forkSign * (0.38 + Math.random() * 0.48);
          this._traceBranch(nx, ny, forkAngle, totalLen * 0.46, depth + 1, outSegments);
        }

        x = nx;
        y = ny;
      }

      return pts;
    }

    _spawnSparks(x, y, count, speedScale) {
      var maxSparks = 220;
      for (var i = 0; i < count; i++) {
        if (this.sparks.length >= maxSparks) {
          this.sparks.shift();
        }
        var angle = Math.random() * Math.PI * 2;
        var speed = (90 + Math.random() * 260) * speedScale;
        var isGold = Math.random() < 0.55 + this.progress * 0.35;
        this.sparks.push({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          size: 1.5 + Math.random() * 2.6,
          alpha: 1,
          decay: 1.3 + Math.random() * 1.1,
          color: isGold
            ? (Math.random() < 0.5 ? '#ffe38f' : '#ffb833')
            : (Math.random() < 0.5 ? '#d8fbff' : '#7ae8ff')
        });
      }
    }

    shatter(onComplete) {
      if (!this.canvas || !this.ctx) {
        if (typeof onComplete === 'function') onComplete();
        return;
      }
      this.resize();
      this.active = true;
      this.shattering = true;
      this.shatterElapsed = 0;
      this.onShatterComplete = typeof onComplete === 'function' ? onComplete : null;

      // Determine explosion origin from recent hits or screen center
      var ox = this.width * 0.5;
      var oy = this.height * 0.5;
      if (this.recentHits.length > 0) {
        var sx = 0;
        var sy = 0;
        for (var h = 0; h < this.recentHits.length; h++) {
          sx += this.recentHits[h].x;
          sy += this.recentHits[h].y;
        }
        ox = sx / this.recentHits.length;
        oy = sy / this.recentHits.length;
      }

      // Build jittered grid -> ~45 polygonal shards (mix of quads & triangles)
      var cols = 5;
      var rows = 7; // 35 cells; splitting ~12 into triangles => ~47 shards
      var cellW = this.width / cols;
      var cellH = this.height / rows;
      var grid = [];

      for (var r = 0; r <= rows; r++) {
        var rowPts = [];
        for (var c = 0; c <= cols; c++) {
          var jx = (c === 0 || c === cols) ? 0 : (Math.random() - 0.5) * cellW * 0.65;
          var jy = (r === 0 || r === rows) ? 0 : (Math.random() - 0.5) * cellH * 0.65;
          rowPts.push({
            x: c * cellW + jx,
            y: r * cellH + jy
          });
        }
        grid.push(rowPts);
      }

      this.shards.length = 0;
      var self = this;
      function pushShard(poly) {
        var cx = 0;
        var cy = 0;
        for (var i = 0; i < poly.length; i++) {
          cx += poly[i].x;
          cy += poly[i].y;
        }
        cx /= poly.length;
        cy /= poly.length;

        var localVerts = [];
        for (var j = 0; j < poly.length; j++) {
          localVerts.push({ x: poly[j].x - cx, y: poly[j].y - cy });
        }

        var dx = cx - ox;
        var dy = cy - oy;
        var dist = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = dx / dist;
        var ny = dy / dist;
        var speed = 220 + Math.random() * 440 + Math.max(0, 260 - dist * 0.4);

        self.shards.push({
          x: cx,
          y: cy,
          vx: nx * speed + (Math.random() - 0.5) * 140,
          vy: ny * speed - 90 + (Math.random() - 0.5) * 120,
          rot: 0,
          vRot: (Math.random() - 0.5) * 9.5,
          verts: localVerts,
          alpha: 1,
          goldBias: 0.4 + Math.random() * 0.6
        });
      }

      for (var rr = 0; rr < rows; rr++) {
        for (var cc = 0; cc < cols; cc++) {
          var p00 = grid[rr][cc];
          var p10 = grid[rr][cc + 1];
          var p11 = grid[rr + 1][cc + 1];
          var p01 = grid[rr + 1][cc];

          if (Math.random() < 0.38) {
            // Split into 2 triangles
            pushShard([p00, p10, p11]);
            pushShard([p00, p11, p01]);
          } else {
            // Keep as irregular quad
            pushShard([p00, p10, p11, p01]);
          }
        }
      }

      // Burst of golden celebration sparks
      this._spawnSparks(ox, oy, 55, 1.8);

      // Clear intact cracks & shockwaves so shards take over immediately
      this.cracks.length = 0;
      this.shockwaves.length = 0;

      if (!this.rafId) {
        this.lastTime = performance.now();
        this.rafId = global.requestAnimationFrame(this._loop);
      }
    }

    reset() {
      if (this.rafId) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.active = false;
      this.shattering = false;
      this.progress = 0;
      this.cracks.length = 0;
      this.sparks.length = 0;
      this.impactRings.length = 0;
      this.shockwaves.length = 0;
      this.shards.length = 0;
      this.glitchLines.length = 0;
      this.recentHits.length = 0;
      this.onShatterComplete = null;

      if (this.ctx && this.canvas) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
    }

    _loop(now) {
      var dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;

      this._update(dt);
      this._render();

      if (this.active) {
        this.rafId = global.requestAnimationFrame(this._loop);
      } else {
        this.rafId = null;
      }
    }

    _update(dt) {
      // Update sparks
      for (var i = this.sparks.length - 1; i >= 0; i--) {
        var s = this.sparks[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 520 * dt; // gravity
        s.vx *= 0.97;
        s.alpha -= s.decay * dt;
        if (s.alpha <= 0) {
          this.sparks.splice(i, 1);
        }
      }

      // Update impact rings
      for (var r = this.impactRings.length - 1; r >= 0; r--) {
        var ring = this.impactRings[r];
        ring.r += (ring.maxR - ring.r) * Math.min(1, dt * 14);
        ring.alpha -= dt * 4.2;
        if (ring.alpha <= 0) {
          this.impactRings.splice(r, 1);
        }
      }

      // Update optical shockwaves
      for (var sw = this.shockwaves.length - 1; sw >= 0; sw--) {
        var wave = this.shockwaves[sw];
        wave.elapsed += dt;
        if (wave.elapsed >= wave.duration) {
          this.shockwaves.splice(sw, 1);
        }
      }

      if (!this.shattering) {
        // Update subtle glitch micro-lines
        for (var g = 0; g < this.glitchLines.length; g++) {
          var gl = this.glitchLines[g];
          gl.life -= dt;
          if (gl.life <= 0) {
            this.glitchLines[g] = this._makeGlitchLine();
          }
        }
      } else {
        this.shatterElapsed += dt;
        var t = clamp(this.shatterElapsed / this.shatterDuration, 0, 1);
        var fade = t < 0.25 ? 1 : 1 - (t - 0.25) / 0.75;

        for (var k = 0; k < this.shards.length; k++) {
          var sh = this.shards[k];
          sh.x += sh.vx * dt;
          sh.y += sh.vy * dt;
          sh.vy += 880 * dt; // gravity
          sh.vx *= 0.992;
          sh.rot += sh.vRot * dt;
          sh.alpha = Math.max(0, fade);
        }

        if (this.shatterElapsed >= this.shatterDuration) {
          var cb = this.onShatterComplete;
          this.reset();
          if (cb) cb();
        }
      }
    }

    _render() {
      var ctx = this.ctx;
      if (!ctx) return;

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      if (!this.shattering) {
        this._renderFrozenGlass(ctx);
        this._renderCracks(ctx);
      } else {
        this._renderShards(ctx);
      }

      this._renderImpactRings(ctx);
      this._renderShockwaves(ctx);
      this._renderSparks(ctx);
    }

    _renderFrozenGlass(ctx) {
      var w = this.width;
      var h = this.height;
      var p = this.progress;

      // 1. Subtle edge vignette transitioning from cold icy cyan-slate (0) to warm glowing amber-gold (1)
      var cx = w * 0.5;
      var cy = h * 0.5;
      var maxR = Math.sqrt(cx * cx + cy * cy);

      var midR = Math.round(lerp(72, 232, p));
      var midG = Math.round(lerp(132, 166, p));
      var midB = Math.round(lerp(168, 62, p));

      var edgeR = Math.round(lerp(95, 255, p));
      var edgeG = Math.round(lerp(168, 198, p));
      var edgeB = Math.round(lerp(206, 78, p));

      var vig = ctx.createRadialGradient(cx, cy, maxR * 0.28, cx, cy, maxR);
      vig.addColorStop(0, 'rgba(' + midR + ', ' + midG + ', ' + midB + ', 0.015)');
      vig.addColorStop(0.68, 'rgba(' + midR + ', ' + midG + ', ' + midB + ', ' + (0.09 + p * 0.07).toFixed(3) + ')');
      vig.addColorStop(1, 'rgba(' + edgeR + ', ' + edgeG + ', ' + edgeB + ', ' + (0.22 + p * 0.14).toFixed(3) + ')');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // 2. Subtle chromatic edge refraction + rising warm amber-gold energy tension
      ctx.save();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(' + Math.round(lerp(110, 255, p)) + ', ' + Math.round(lerp(235, 206, p)) + ', ' + Math.round(lerp(255, 96, p)) + ', ' + (0.16 + p * 0.2).toFixed(3) + ')';
      ctx.strokeRect(2, 2, w - 4, h - 4);

      ctx.strokeStyle = 'rgba(255, ' + Math.round(lerp(95, 178, p)) + ', ' + Math.round(lerp(165, 72, p)) + ', ' + (0.08 + p * 0.1).toFixed(3) + ')';
      ctx.strokeRect(4, 4, w - 8, h - 8);

      if (p > 0.05) {
        var highBoost = Math.max(0, (p - 0.5) * 2);
        var edgeGlow = ctx.createRadialGradient(cx, cy, maxR * 0.42, cx, cy, maxR);
        edgeGlow.addColorStop(0, 'rgba(255, 200, 80, 0)');
        edgeGlow.addColorStop(1, 'rgba(255, 194, 68, ' + (p * 0.22 + highBoost * 0.16).toFixed(3) + ')');
        ctx.fillStyle = edgeGlow;
        ctx.fillRect(0, 0, w, h);
      }

      // 3. Tiny glitch micro-lines
      for (var i = 0; i < this.glitchLines.length; i++) {
        var gl = this.glitchLines[i];
        ctx.fillStyle = gl.isCyan
          ? 'rgba(165, 242, 255, ' + (gl.alpha * (1 - p * 0.45)).toFixed(3) + ')'
          : 'rgba(255, 222, 140, ' + (gl.alpha * (0.55 + p * 1.1)).toFixed(3) + ')';
        ctx.fillRect(gl.x, gl.y, gl.len, 1);
      }
      ctx.restore();
    }

    _renderCracks(ctx) {
      if (this.cracks.length === 0) return;
      var p = this.progress;
      var highBoost = Math.max(0, (p - 0.5) * 2);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Pass 1: Warm golden light leakage glow along cracks (scales up strongly above 0.5)
      if (p > 0.04) {
        ctx.save();
        ctx.shadowColor = 'rgba(255, 186, 56, ' + (0.28 + p * 0.42 + highBoost * 0.28).toFixed(3) + ')';
        ctx.shadowBlur = 6 + p * 10 + highBoost * 16;
        ctx.strokeStyle = 'rgba(255, 184, 52, ' + (0.14 + p * 0.34 + highBoost * 0.28).toFixed(3) + ')';
        ctx.lineWidth = 3.8 + p * 3.2 + highBoost * 2.8;
        ctx.beginPath();
        for (var i = 0; i < this.cracks.length; i++) {
          var segs = this.cracks[i].segments;
          for (var j = 0; j < segs.length; j++) {
            var s = segs[j];
            if (s.depth === 0 || (highBoost > 0 && s.depth === 1)) {
              ctx.moveTo(s.x1, s.y1);
              ctx.lineTo(s.x2, s.y2);
            }
          }
        }
        ctx.stroke();

        // Layered inner amber leakage stroke for hot golden breakthrough feel
        if (p > 0.3) {
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255, 214, 112, ' + (0.18 + highBoost * 0.42).toFixed(3) + ')';
          ctx.lineWidth = 2.4 + highBoost * 2.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Pass 2: Icy cyan/white outer glass fracture lines
      ctx.strokeStyle = 'rgba(' + Math.round(lerp(195, 255, highBoost * 0.65)) + ', ' + Math.round(lerp(245, 232, highBoost * 0.65)) + ', ' + Math.round(lerp(255, 185, highBoost * 0.65)) + ', 0.74)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (var a = 0; a < this.cracks.length; a++) {
        var sList = this.cracks[a].segments;
        for (var b = 0; b < sList.length; b++) {
          var sg = sList[b];
          ctx.moveTo(sg.x1, sg.y1);
          ctx.lineTo(sg.x2, sg.y2);
        }
      }
      ctx.stroke();

      // Pass 3: Crisp luminous gold/white inner core
      if (highBoost > 0) {
        ctx.shadowColor = 'rgba(255, 218, 120, ' + (0.35 + highBoost * 0.45).toFixed(3) + ')';
        ctx.shadowBlur = 4 + highBoost * 8;
      }
      ctx.strokeStyle = p > 0.42
        ? 'rgba(255, 240, 178, ' + (0.68 + p * 0.32).toFixed(3) + ')'
        : 'rgba(255, 255, 255, 0.86)';
      ctx.lineWidth = 1.0 + p * 0.55;
      ctx.beginPath();
      for (var c = 0; c < this.cracks.length; c++) {
        var sList2 = this.cracks[c].segments;
        for (var d = 0; d < sList2.length; d++) {
          var sg2 = sList2[d];
          if (sg2.depth <= 1) {
            ctx.moveTo(sg2.x1, sg2.y1);
            ctx.lineTo(sg2.x2, sg2.y2);
          }
        }
      }
      ctx.stroke();

      ctx.restore();
    }

    _renderShards(ctx) {
      ctx.save();
      for (var i = 0; i < this.shards.length; i++) {
        var sh = this.shards[i];
        if (sh.alpha <= 0.01) continue;

        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.globalAlpha = sh.alpha;

        ctx.beginPath();
        var verts = sh.verts;
        ctx.moveTo(verts[0].x, verts[0].y);
        for (var v = 1; v < verts.length; v++) {
          ctx.lineTo(verts[v].x, verts[v].y);
        }
        ctx.closePath();

        // Translucent frosted shard body
        ctx.fillStyle = 'rgba(205, 238, 255, 0.22)';
        ctx.fill();

        // Icy white/cyan facet edge
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = 'rgba(235, 250, 255, 0.8)';
        ctx.stroke();

        // Golden rim highlight on first edge
        ctx.beginPath();
        ctx.moveTo(verts[0].x, verts[0].y);
        ctx.lineTo(verts[1].x, verts[1].y);
        ctx.lineWidth = 2.0;
        ctx.strokeStyle = 'rgba(255, 212, 102, ' + (0.65 * sh.goldBias).toFixed(3) + ')';
        ctx.stroke();

        ctx.restore();
      }
      ctx.restore();
    }

    _renderImpactRings(ctx) {
      if (this.impactRings.length === 0) return;
      ctx.save();
      for (var i = 0; i < this.impactRings.length; i++) {
        var r = this.impactRings[i];
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(255, 224, 130, ' + Math.max(0, r.alpha).toFixed(3) + ')';
        ctx.stroke();
      }
      ctx.restore();
    }

    _renderShockwaves(ctx) {
      if (this.shockwaves.length === 0) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (var i = 0; i < this.shockwaves.length; i++) {
        var sw = this.shockwaves[i];
        var t = clamp(sw.elapsed / sw.duration, 0, 1);
        var eased = 1 - Math.pow(1 - t, 3);
        var radius = lerp(sw.startR, sw.endR, eased);
        var alpha = Math.max(0, (1 - t) * (1 - t * 0.35));

        // Brief golden core flare right at the tap point (punching golden light through frozen glass)
        if (t < 0.55) {
          var flareFade = clamp(1 - t / 0.55, 0, 1);
          var flareR = lerp(14, 38, 1 - flareFade) * (0.9 + sw.progress * 0.25);
          var grad = ctx.createRadialGradient(sw.x, sw.y, 0, sw.x, sw.y, flareR);
          grad.addColorStop(0, 'rgba(255, 252, 232, ' + (flareFade * 0.88).toFixed(3) + ')');
          grad.addColorStop(0.35, 'rgba(255, 210, 102, ' + (flareFade * 0.52).toFixed(3) + ')');
          grad.addColorStop(1, 'rgba(255, 178, 48, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, flareR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Soft warm amber halo around the expanding optical ring
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, radius, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(1.2, 3.4 * (1 - t * 0.6));
        ctx.strokeStyle = 'rgba(255, 206, 98, ' + (alpha * 0.42).toFixed(3) + ')';
        ctx.stroke();

        // Crisp thin white-gold optical shockwave ring
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, radius, 0, Math.PI * 2);
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = 'rgba(255, 250, 228, ' + (alpha * 0.95).toFixed(3) + ')';
        ctx.stroke();
      }

      ctx.restore();
    }

    _renderSparks(ctx) {
      if (this.sparks.length === 0) return;
      ctx.save();
      for (var i = 0; i < this.sparks.length; i++) {
        var s = this.sparks[i];
        ctx.globalAlpha = clamp(s.alpha, 0, 1);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* =========================================================================
   * 2. FireworksEngine
   * ========================================================================= */
  var FIREWORK_PALETTES = [
    ['#ffd86b', '#ffae33', '#fff4cc'], // Golden
    ['#ff4d6d', '#ff2a55', '#ffd1dc'], // Crimson
    ['#ff9f43', '#ff6b35', '#ffe29a'], // Amber
    ['#64f0ff', '#2cd4ff', '#e0fcff'], // Cyan
    ['#fff3d1', '#f7d6a0', '#ffffff']  // Champagne
  ];

  class FireworksEngine {
    constructor(canvas, audioEngine) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext('2d') : null;
      this.audio = audioEngine || null;

      this.width = 390;
      this.height = 844;
      this.dpr = 1;

      this.running = false;
      this.celebrating = false;
      this.rafId = null;
      this.lastTime = 0;

      this.glows = new Map();
      this.flashes = [];
      this.rockets = [];
      this.particles = [];
      this.pendingSalvo = []; // { delay, xNorm, yNorm, paletteIdx }
      this.nextAutoTimer = 0;

      this._loop = this._loop.bind(this);
      this.resize();
    }

    resize() {
      if (!this.canvas) return;
      var dim = setupCanvasSize(this.canvas);
      this.width = dim.width;
      this.height = dim.height;
      this.dpr = dim.dpr;
    }

    startCelebration() {
      if (!this.canvas || !this.ctx) return;
      this.resize();
      this.celebrating = true;
      this.running = true;
      this.pendingSalvo.length = 0;

      // Initial grand salvo of 6 rockets across upper 60% of the sky
      var salvoCount = 6;
      for (var i = 0; i < salvoCount; i++) {
        this.pendingSalvo.push({
          delay: i * 0.22 + Math.random() * 0.1,
          xNorm: 0.14 + (i / (salvoCount - 1)) * 0.72 + (Math.random() - 0.5) * 0.08,
          yNorm: 0.15 + Math.random() * 0.19,
          paletteIdx: i % FIREWORK_PALETTES.length
        });
      }

      this.nextAutoTimer = 1.65;
      this._ensureLoop();
    }

    launchAt(clientX, clientY) {
      if (!this.canvas || !this.ctx) return;
      if (!this.running) {
        this.resize();
        this.running = true;
        this._ensureLoop();
      }
      var rect = this.canvas.getBoundingClientRect();
      var tx = clamp(clientX - rect.left, 24, this.width - 24);
      var ty = clamp(clientY - rect.top, 24, this.height * 0.78);
      var palette = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
      this._spawnRocket(tx, ty, palette, 1.05);
    }

    _spawnRocket(targetX, targetY, palette, intensity) {
      var startX = clamp(targetX + (Math.random() - 0.5) * 70, 20, this.width - 20);
      var startY = this.height + 8;
      var dx = targetX - startX;
      var dy = targetY - startY;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var flightTime = clamp(dist / 780, 0.28, 0.72);

      this.rockets.push({
        x: startX,
        y: startY,
        prevX: startX,
        prevY: startY,
        startX: startX,
        startY: startY,
        targetX: targetX,
        targetY: targetY,
        elapsed: 0,
        duration: flightTime,
        palette: palette,
        intensity: intensity || 1.0
      });

      if (this.audio && typeof this.audio.playFireworkLaunch === 'function') {
        this.audio.playFireworkLaunch();
      }
    }

    _explode(x, y, palette, intensity) {
      if (this.audio && typeof this.audio.playFireworkBurst === 'function') {
        this.audio.playFireworkBurst(intensity);
      }

      this.flashes.push({x,y,color:palette[0],age:0});
      if (this.flashes.length > 12) this.flashes.shift();
      var maxParticles = 850;
      var style = Math.floor(Math.random() * 4); // 0: chrysanthemum, 1: willow, 2: ring, 3: double-burst
      var count = style === 2 ? 54 : 68;
      var scale = Math.min(this.width, this.height) / 390;

      // Ensure headroom in particle pool
      if (this.particles.length + count > maxParticles) {
        this.particles.splice(0, this.particles.length + count - maxParticles);
      }

      for (var i = 0; i < count; i++) {
        var angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        var speed;
        var drag = 0.962;
        var gravity = 155;
        var decay = 0.72 + Math.random() * 0.45;
        var size = 0.85 + Math.random() * 1.05;

        if (style === 1) {
          // Drooping golden willow
          speed = (75 + Math.random() * 135) * scale;
          drag = 0.955;
          gravity = 210;
          decay = 0.55 + Math.random() * 0.3;
        } else if (style === 2) {
          // Crisp ring
          speed = (150 + (Math.random() - 0.5) * 18) * scale;
          drag = 0.96;
          gravity = 110;
        } else if (style === 3) {
          // Double layer (inner + outer)
          var isInner = i % 3 === 0;
          speed = (isInner ? 75 + Math.random() * 30 : 145 + Math.random() * 65) * scale;
        } else {
          // Full radial chrysanthemum
          speed = (55 + Math.random() * 175) * scale;
        }

        var color = style === 1 ? ['#ffb247','#ffda83','#fff2c4'][i%3] : palette[i % palette.length];
        speed *= 1.38;
        this.particles.push({
          x: x,
          y: y,
          prevX: x,
          prevY: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: drag,
          gravity: gravity * scale, age: 0, willow: style === 1,
          alpha: 1,
          decay: decay,
          size: size,
          color: color,
          twinkle: Math.random() > 0.45,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    stop() {
      this.running = false;
      this.celebrating = false;
      if (this.rafId) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.flashes.length = 0;
      this.rockets.length = 0;
      this.particles.length = 0;
      this.pendingSalvo.length = 0;
      if (this.ctx && this.canvas) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
    }

    _ensureLoop() {
      if (!this.rafId) {
        this.lastTime = performance.now();
        this.rafId = global.requestAnimationFrame(this._loop);
      }
    }

    _loop(now) {
      var dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;

      this._update(dt);
      this._render(now * 0.001);

      if (this.running && (this.celebrating || this.rockets.length > 0 || this.particles.length > 0)) {
        this.rafId = global.requestAnimationFrame(this._loop);
      } else {
        this.rafId = null;
        if (!this.celebrating) this.running = false;
      }
    }

    _update(dt) {
      // Process initial salvo queue
      if (this.pendingSalvo.length > 0) {
        for (var s = this.pendingSalvo.length - 1; s >= 0; s--) {
          var item = this.pendingSalvo[s];
          item.delay -= dt;
          if (item.delay <= 0) {
            this._spawnRocket(
              clamp(item.xNorm, 0.1, 0.9) * this.width,
              clamp(item.yNorm, 0.1, 0.58) * this.height,
              FIREWORK_PALETTES[item.paletteIdx],
              1.1
            );
            this.pendingSalvo.splice(s, 1);
          }
        }
      } else if (this.celebrating) {
        // Steady celebratory cadence every 0.7 - 1.4s
        this.nextAutoTimer -= dt;
        if (this.nextAutoTimer <= 0) {
          this.nextAutoTimer = 0.7 + Math.random() * 0.7;
          var tx = (0.12 + Math.random() * 0.76) * this.width;
          var ty = (0.12 + Math.random() * 0.25) * this.height;
          var pal = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
          this._spawnRocket(tx, ty, pal, 0.85 + Math.random() * 0.3);
        }
      }

      for (const flash of this.flashes) flash.age += dt;
      while (this.flashes.length && this.flashes[0].age > .65) this.flashes.shift();
      // Update rockets
      for (var r = this.rockets.length - 1; r >= 0; r--) {
        var rk = this.rockets[r];
        rk.prevX = rk.x;
        rk.prevY = rk.y;
        rk.elapsed += dt;
        var t = clamp(rk.elapsed / rk.duration, 0, 1);
        // Ease-out quad ascent
        var ease = 1 - (1 - t) * (1 - t);
        rk.x = lerp(rk.startX, rk.targetX, t);
        rk.y = lerp(rk.startY, rk.targetY, ease);

        if (t >= 1) {
          this._explode(rk.targetX, rk.targetY, rk.palette, rk.intensity);
          this.rockets.splice(r, 1);
        }
      }

      // Update particles
      var frameFactor = dt * 60;
      for (var p = this.particles.length - 1; p >= 0; p--) {
        var pt = this.particles[p];
        pt.age += dt;
        pt.prevX = pt.x;
        pt.prevY = pt.y;
        var dragPow = Math.pow(pt.drag, frameFactor);
        pt.vx *= dragPow;
        pt.vy *= dragPow;
        pt.vy += pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.alpha -= pt.decay * dt;

        if (pt.alpha <= 0) {
          this.particles.splice(p, 1);
        }
      }
    }

    // Cache soft light sprites per palette color, independent of device resolution.
    _light(x,y,r,color,opacity) {
      let sprite = this.glows.get(color);
      if (!sprite) {
        sprite = document.createElement('canvas');
        sprite.width = sprite.height = 96;
        const c = sprite.getContext('2d');
        const g = c.createRadialGradient(48,48,0,48,48,48);
        g.addColorStop(0,color);
        g.addColorStop(.28,color+'66');
        g.addColorStop(1,color+'00');
        c.fillStyle = g;
        c.fillRect(0,0,96,96);
        this.glows.set(color,sprite);
      }
      this.ctx.globalAlpha = opacity;
      this.ctx.drawImage(sprite,x-r,y-r,r*2,r*2);
    }

    _render(timeSec) {
      var ctx = this.ctx;
      if (!ctx) return;

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      // Clear transparently so the glowing city skyline beneath stays crystal clear
      ctx.clearRect(0, 0, this.width, this.height);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      for (const f of this.flashes) {
        this._light(f.x,f.y,90+f.age*125,f.color,.38*Math.exp(-4*f.age));
        this._light(f.x,f.y,32,'#fff3d1',Math.exp(-12*f.age));
      }
      // Draw rockets
      for (var r = 0; r < this.rockets.length; r++) {
        var rk = this.rockets[r];
        this._light(rk.x,rk.y,13,'#ffca78',.85);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = rk.palette[2] || '#fff4cc';
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        const u = Math.max(0,(rk.elapsed-.055)/rk.duration);
        ctx.moveTo(lerp(rk.startX,rk.targetX,u),lerp(rk.startY,rk.targetY,u*(2-u)));
        ctx.lineTo(rk.x, rk.y);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(rk.x, rk.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw particles with velocity-stretched ember trails
      for (var p = 0; p < this.particles.length; p++) {
        var pt = this.particles[p];
        var alpha = clamp(pt.alpha, 0, 1);
        if (pt.twinkle) {
          alpha *= 0.65 + 0.35 * Math.sin(timeSec * 22 + pt.phase);
        }
        this._light(pt.x,pt.y,pt.size*5,pt.color,alpha*.62);
        // Trace backwards through drag and gravity for tapered, curved trails.
        const step = Math.min(pt.age,pt.willow ? .32 : .18)/3;
        const k = -60*Math.log(pt.drag), terminal = pt.gravity/k;
        let x=pt.x, y=pt.y;
        ctx.strokeStyle=pt.color;
        for(let j=1;j<=3;j++){
          const t=j*step, d=Math.expm1(k*t)/k;
          ctx.globalAlpha=alpha*(j===1 ? .93 : j===2 ? .46 : .17);
          ctx.lineWidth=pt.size*(1.25-.29*j);
          ctx.beginPath();
          ctx.moveTo(x,y);
          x=pt.x-pt.vx*d;
          y=pt.y-(pt.vy-terminal)*d-terminal*t;
          ctx.lineTo(x,y);
          ctx.stroke();
        }
        ctx.globalAlpha=alpha;
        ctx.fillStyle='#fff6da';
        ctx.fillRect(pt.x-.7,pt.y-.7,1.4,1.4);
      }

      ctx.restore();
    }
  }

  /* =========================================================================
   * 3. FallbackSkyline
   * ========================================================================= */
  class FallbackSkyline {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext('2d') : null;
      this.width = 390;
      this.height = 844;
      this.dpr = 1;

      // Deterministic skyline geometry (normalized 0..1) so repeated renders never flicker
      this.buildings = this._buildCityLayout();
      this.stars = this._buildStars();
      this.resize();
    }

    resize() {
      if (!this.canvas) return;
      var dim = setupCanvasSize(this.canvas);
      this.width = dim.width;
      this.height = dim.height;
      this.dpr = dim.dpr;
    }

    _seededRand(seed) {
      var s = seed % 2147483647;
      if (s <= 0) s += 2147483646;
      return function () {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
    }

    _buildStars() {
      var rand = this._seededRand(202701);
      var stars = [];
      for (var i = 0; i < 48; i++) {
        stars.push({
          x: rand(),
          y: rand() * 0.48,
          r: 0.6 + rand() * 1.1,
          a: 0.25 + rand() * 0.55
        });
      }
      return stars;
    }

    _buildCityLayout() {
      var rand = this._seededRand(20261231);
      var list = [
        // x, w, h (normalized to canvas width/height), spire, style
        { x: 0.00, w: 0.10, h: 0.13, spire: false },
        { x: 0.09, w: 0.09, h: 0.18, spire: false },
        { x: 0.17, w: 0.11, h: 0.25, spire: true },
        { x: 0.27, w: 0.08, h: 0.16, spire: false },
        { x: 0.34, w: 0.12, h: 0.30, spire: true },  // Left hero tower
        { x: 0.45, w: 0.09, h: 0.21, spire: false },
        { x: 0.53, w: 0.13, h: 0.35, spire: true },  // Center iconic spire tower
        { x: 0.65, w: 0.10, h: 0.23, spire: false },
        { x: 0.74, w: 0.11, h: 0.27, spire: false },
        { x: 0.84, w: 0.09, h: 0.17, spire: false },
        { x: 0.92, w: 0.09, h: 0.14, spire: false }
      ];

      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        var cols = Math.max(2, Math.floor(b.w * 48));
        var rows = Math.max(4, Math.floor(b.h * 58));
        var windows = [];
        for (var r = 0; r < rows; r++) {
          for (var c = 0; c < cols; c++) {
            if (rand() < 0.56) {
              windows.push({
                rx: (c + 0.25) / cols,
                ry: (r + 0.25) / rows,
                rw: 0.5 / cols,
                rh: 0.45 / rows,
                warmth: rand() // <0.75 gold/amber, >=0.75 soft cyan/white
              });
            }
          }
        }
        b.windows = windows;
      }
      return list;
    }

    render(normalOpacity0to1) {
      if (!this.canvas || !this.ctx) return;
      this.resize();

      var ctx = this.ctx;
      var w = this.width;
      var h = this.height;
      var t = clamp(typeof normalOpacity0to1 === 'number' ? normalOpacity0to1 : 1, 0, 1);
      var horizonY = Math.round(h * 0.66);

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // 1. Sky gradient (dark dead night at 0 -> warm festive twilight at 1)
      var skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, this._mixHex('#03050a', '#070b1a', t));
      skyGrad.addColorStop(0.58, this._mixHex('#070b14', '#131830', t));
      skyGrad.addColorStop(1, this._mixHex('#0c111c', '#2e222b', t));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY);

      // Warm golden horizon haze when lit
      if (t > 0.02) {
        var glow = ctx.createRadialGradient(w * 0.52, horizonY, 10, w * 0.52, horizonY, w * 0.85);
        glow.addColorStop(0, 'rgba(255, 186, 86, ' + (0.34 * t).toFixed(3) + ')');
        glow.addColorStop(0.5, 'rgba(255, 130, 68, ' + (0.14 * t).toFixed(3) + ')');
        glow.addColorStop(1, 'rgba(255, 130, 68, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, horizonY);
      }

      // 2. Subtle stars
      ctx.fillStyle = '#d8e8ff';
      for (var s = 0; s < this.stars.length; s++) {
        var st = this.stars[s];
        ctx.globalAlpha = st.a * (0.45 + 0.55 * t);
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 3. River surface
      var riverGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      riverGrad.addColorStop(0, this._mixHex('#080c15', '#1b1824', t));
      riverGrad.addColorStop(0.45, this._mixHex('#050810', '#111322', t));
      riverGrad.addColorStop(1, this._mixHex('#020408', '#080a14', t));
      ctx.fillStyle = riverGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // 4. City skyline silhouettes + glowing windows + river reflections
      var bldgColor = this._mixHex('#060910', '#0b0e1b', t);

      for (var i = 0; i < this.buildings.length; i++) {
        var b = this.buildings[i];
        var bx = Math.round(b.x * w);
        var bw = Math.round(b.w * w);
        var bh = Math.round(b.h * h);
        var by = horizonY - bh;

        // Silhouette
        ctx.fillStyle = bldgColor;
        ctx.fillRect(bx, by, bw, bh);

        // Spire antenna
        if (b.spire) {
          var sx = bx + Math.round(bw * 0.5);
          var spireH = Math.round(bh * 0.22);
          ctx.fillRect(sx - 1, by - spireH, 2, spireH);

          // Tiny red/amber aviation beacon
          ctx.fillStyle = 'rgba(255, 85, 85, ' + (0.25 + 0.7 * t).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(sx, by - spireH, 2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Lit windows
        if (t > 0.03) {
          for (var wi = 0; wi < b.windows.length; wi++) {
            var win = b.windows[wi];
            ctx.fillStyle = win.warmth < 0.78
              ? 'rgba(255, 206, 112, ' + (0.78 * t).toFixed(3) + ')'
              : 'rgba(180, 232, 255, ' + (0.55 * t).toFixed(3) + ')';
            ctx.fillRect(
              bx + win.rx * bw,
              by + win.ry * bh,
              Math.max(1.5, win.rw * bw),
              Math.max(1.5, win.rh * bh)
            );
          }

          // Vertical golden reflection shimmer in the river beneath lit towers
          var reflH = Math.min(h - horizonY - 8, bh * 0.78);
          var reflGrad = ctx.createLinearGradient(0, horizonY, 0, horizonY + reflH);
          reflGrad.addColorStop(0, 'rgba(255, 192, 92, ' + (0.22 * t).toFixed(3) + ')');
          reflGrad.addColorStop(0.6, 'rgba(255, 160, 72, ' + (0.08 * t).toFixed(3) + ')');
          reflGrad.addColorStop(1, 'rgba(255, 160, 72, 0)');
          ctx.fillStyle = reflGrad;
          ctx.fillRect(bx + 2, horizonY + 2, Math.max(2, bw - 4), reflH);
        }
      }

      // 5. Waterfront promenade light strip
      ctx.fillStyle = 'rgba(255, 212, 130, ' + (0.06 + 0.65 * t).toFixed(3) + ')';
      ctx.fillRect(0, horizonY - 1, w, 2);

      // 6. Horizontal river ripple highlights
      if (t > 0.04) {
        ctx.fillStyle = 'rgba(255, 218, 145, ' + (0.14 * t).toFixed(3) + ')';
        for (var ry = 8; ry < h - horizonY; ry += 10) {
          var stripW = w * (0.16 + ((ry * 37) % 45) / 100);
          var stripX = ((ry * 73) % Math.max(1, Math.round(w - stripW)));
          ctx.fillRect(stripX, horizonY + ry, stripW, 1.2);
        }
      }
    }

    _mixHex(hexA, hexB, t) {
      var a = parseInt(hexA.slice(1), 16);
      var b = parseInt(hexB.slice(1), 16);
      var r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
      var g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
      var bl = Math.round(lerp(a & 255, b & 255, t));
      return 'rgb(' + r + ',' + g + ',' + bl + ')';
    }
  }

  global.GlassCrackEngine = GlassCrackEngine;
  global.FireworksEngine = FireworksEngine;
  global.FallbackSkyline = FallbackSkyline;
})(window);
