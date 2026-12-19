(function () {
  var canvas = document.getElementById("pixel-bust-canvas");
  if (!canvas) return;
  if (window.matchMedia("(max-width: 767px)").matches) return;

  var ctx = canvas.getContext("2d", { alpha: true });
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var COLS = 92;
  var pixels = [];
  var rows = 0;
  var cell = 6;
  var gap = 1;
  var dpr = 1;
  var width = 0;
  var height = 0;
  var originX = 0;
  var originY = 0;

  var pointer = { x: -9999, y: -9999, down: false, inside: false };
  var ripples = [];
  var assembled = false;
  var assembleT = 0;
  var time = 0;
  var lastTs = 0;
  var raf = 0;

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function luminance(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function saturation(r, g, b) {
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    if (max === 0) return 0;
    return (max - min) / max;
  }

  function isEmpty(r, g, b, a) {
    if (a < 20) return true;
    if (luminance(r, g, b) < 18) return true;
    // Keep only the saturated stitch cells; drop white fill and gray grid lines.
    if (saturation(r, g, b) < 0.18) return true;
    return false;
  }

  function marbleColor(r, g, b) {
    var y = luminance(r, g, b);
    var v = clamp(Math.round(y * 0.92 + 28), 0, 255);
    return [v, v, v];
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var usableW = width - 8;
    var usableH = height - 8;
    cell = Math.max(3, Math.floor(Math.min(usableW / COLS, usableH / Math.max(rows, 1))));
    var gridW = COLS * cell;
    var gridH = rows * cell;
    originX = Math.round((width - gridW) / 2);
    originY = Math.round((height - gridH) / 2);
    gap = cell >= 6 ? 1 : 0;

    for (var i = 0; i < pixels.length; i++) {
      var p = pixels[i];
      p.hx = originX + p.gx * cell + cell / 2;
      p.hy = originY + p.gy * cell + cell / 2;
      if (reduceMotion || assembled) {
        p.x = p.hx;
        p.y = p.hy;
      }
    }
  }

  function sampleImage(img) {
    var src = document.createElement("canvas");
    src.width = img.width;
    src.height = img.height;
    var sctx = src.getContext("2d");
    sctx.drawImage(img, 0, 0);
    var srcData = sctx.getImageData(0, 0, img.width, img.height).data;

    rows = Math.round(COLS * (img.height / img.width));
    pixels = [];

    for (var gy = 0; gy < rows; gy++) {
      for (var gx = 0; gx < COLS; gx++) {
        var x0 = Math.floor((gx / COLS) * img.width);
        var x1 = Math.floor(((gx + 1) / COLS) * img.width);
        var y0 = Math.floor((gy / rows) * img.height);
        var y1 = Math.floor(((gy + 1) / rows) * img.height);
        var rSum = 0, gSum = 0, bSum = 0, count = 0, total = 0;

        for (var y = y0; y < y1; y += 2) {
          for (var x = x0; x < x1; x += 2) {
            var idx = (y * img.width + x) * 4;
            var sr = srcData[idx];
            var sg = srcData[idx + 1];
            var sb = srcData[idx + 2];
            var sa = srcData[idx + 3];
            total++;
            if (isEmpty(sr, sg, sb, sa)) continue;
            rSum += sr;
            gSum += sg;
            bSum += sb;
            count++;
          }
        }

        if (count < Math.max(3, total * 0.18)) continue;
        var r = Math.round(rSum / count);
        var g = Math.round(gSum / count);
        var b = Math.round(bSum / count);

        pixels.push({
          gx: gx,
          gy: gy,
          rgb: marbleColor(r, g, b),
          hx: 0,
          hy: 0,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          delay: (gx * 0.012 + gy * 0.018 + Math.random() * 0.35),
          seed: Math.random() * Math.PI * 2,
        });
      }
    }

    if (!pixels.length) return;
    var minX = COLS, minY = rows, maxX = 0, maxY = 0;
    for (var i = 0; i < pixels.length; i++) {
      minX = Math.min(minX, pixels[i].gx);
      minY = Math.min(minY, pixels[i].gy);
      maxX = Math.max(maxX, pixels[i].gx);
      maxY = Math.max(maxY, pixels[i].gy);
    }
    for (var j = 0; j < pixels.length; j++) {
      pixels[j].gx -= minX;
      pixels[j].gy -= minY;
    }
    COLS = maxX - minX + 1;
    rows = maxY - minY + 1;
  }

  function scatterIntro() {
    for (var i = 0; i < pixels.length; i++) {
      var p = pixels[i];
      var ang = Math.random() * Math.PI * 2;
      var dist = 80 + Math.random() * 220;
      p.x = p.hx + Math.cos(ang) * dist;
      p.y = p.hy + Math.sin(ang) * dist - 40;
      p.vx = (Math.random() - 0.5) * 4;
      p.vy = (Math.random() - 0.5) * 4;
    }
  }

  function explode() {
    assembled = false;
    assembleT = 0;
    for (var i = 0; i < pixels.length; i++) {
      var p = pixels[i];
      var dx = p.x - width / 2;
      var dy = p.y - height / 2;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      p.vx += (dx / d) * (8 + Math.random() * 10);
      p.vy += (dy / d) * (8 + Math.random() * 10);
      p.delay = Math.random() * 0.25;
    }
  }

  function addRipple(x, y, power) {
    ripples.push({ x: x, y: y, r: 0, power: power || 1, life: 1 });
  }

  function localPoint(e) {
    var rect = canvas.getBoundingClientRect();
    var src = e.touches && e.touches[0] ? e.touches[0] : e;
    return {
      x: src.clientX - rect.left,
      y: src.clientY - rect.top,
    };
  }

  function onPointerMove(e) {
    var pt = localPoint(e);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.inside = true;
    if (pointer.down) {
      addRipple(pt.x, pt.y, 0.35);
    }
  }

  function onPointerLeave() {
    pointer.inside = false;
    pointer.down = false;
    pointer.x = -9999;
    pointer.y = -9999;
  }

  function onPointerDown(e) {
    e.preventDefault();
    var pt = localPoint(e);
    pointer.down = true;
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.inside = true;
    addRipple(pt.x, pt.y, 1.15);
    canvas.setPointerCapture && e.pointerId != null && canvas.setPointerCapture(e.pointerId);
  }

  function onPointerUp() {
    pointer.down = false;
  }

  function onDblClick(e) {
    e.preventDefault();
    explode();
  }

  function step(dt) {
    time += dt;
    if (!assembled) {
      assembleT += dt;
      if (assembleT > 1.8) {
        assembled = true;
      }
    }

    var radius = pointer.down ? 78 : 54;
    var force = pointer.down ? 18 : 9.5;

    for (var i = 0; i < pixels.length; i++) {
      var p = pixels[i];
      var assembleGate = reduceMotion ? 1 : clamp((assembleT - p.delay) / 0.85, 0, 1);
      var spring = assembled ? 0.085 : 0.045 + assembleGate * 0.07;

      var tx = p.hx;
      var ty = p.hy;

      if (!reduceMotion) {
        var wave = Math.sin(time * 1.35 + p.gy * 0.18 + p.seed) * 0.55;
        ty += wave;
        tx += Math.cos(time * 0.9 + p.gx * 0.12) * 0.25;
      }

      if (pointer.inside) {
        var dx = p.x - pointer.x;
        var dy = p.y - pointer.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
        if (dist < radius) {
          var falloff = 1 - dist / radius;
          var push = force * falloff * falloff;
          p.vx += (dx / dist) * push;
          p.vy += (dy / dist) * push;
        }
      }

      for (var r = 0; r < ripples.length; r++) {
        var rp = ripples[r];
        var rdx = p.x - rp.x;
        var rdy = p.y - rp.y;
        var rd = Math.sqrt(rdx * rdx + rdy * rdy) || 0.001;
        var band = Math.abs(rd - rp.r);
        if (band < 18) {
          var hit = (1 - band / 18) * rp.power * rp.life;
          p.vx += (rdx / rd) * hit * 7.5;
          p.vy += (rdy / rd) * hit * 7.5;
        }
      }

      p.vx += (tx - p.x) * spring;
      p.vy += (ty - p.y) * spring;
      p.vx *= 0.78;
      p.vy *= 0.78;
      p.x += p.vx;
      p.y += p.vy;
    }

    for (var j = ripples.length - 1; j >= 0; j--) {
      ripples[j].r += 220 * dt;
      ripples[j].life -= dt * 1.35;
      if (ripples[j].life <= 0) ripples.splice(j, 1);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    // faint plate
    ctx.fillStyle = "rgba(255,255,255,0.015)";
    ctx.fillRect(0, 0, width, height);

    var size = cell - gap;
    for (var i = 0; i < pixels.length; i++) {
      var p = pixels[i];
      var col = p.rgb;
      var dx = p.x - pointer.x;
      var dy = p.y - pointer.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var glow = pointer.inside ? clamp(1 - dist / 90, 0, 1) : 0;
      var lift = glow * 1.4;

      var r = clamp(col[0] + glow * 42, 0, 255);
      var g = clamp(col[1] + glow * 42, 0, 255);
      var b = clamp(col[2] + glow * 42, 0, 255);

      ctx.fillStyle = "rgb(" + (r | 0) + "," + (g | 0) + "," + (b | 0) + ")";
      ctx.fillRect(p.x - size / 2, p.y - size / 2 - lift, size, size);

      if (glow > 0.35) {
        ctx.fillStyle = "rgba(255,255,255," + (glow * 0.18).toFixed(3) + ")";
        ctx.fillRect(p.x - size / 2, p.y - size / 2 - lift, size, 1);
      }
    }

    for (var k = 0; k < ripples.length; k++) {
      var rp = ripples[k];
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(236,236,236," + (rp.life * 0.22).toFixed(3) + ")";
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.033, (ts - lastTs) / 1000);
    lastTs = ts;
    step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function boot(img) {
    sampleImage(img);
    resize();
    if (reduceMotion) {
      assembled = true;
      assembleT = 99;
    } else {
      scatterIntro();
    }
    raf = requestAnimationFrame(frame);
  }

  var img = new Image();
  img.decoding = "async";
  img.onload = function () {
    boot(img);
  };
  img.onerror = function () {};
  img.src = "images/pixel-bust.png";

  window.addEventListener("resize", function () {
    if (pixels.length) resize();
  });

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("dblclick", onDblClick);
})();
