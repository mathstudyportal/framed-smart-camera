'use strict';

const ASPECT_RATIOS = [
  { label: '3:4', css: '3 / 4', ratio: 3 / 4 },
  { label: '4:5', css: '4 / 5', ratio: 4 / 5 },
  { label: '1:1', css: '1 / 1', ratio: 1 },
  { label: '9:16', css: '9 / 16', ratio: 9 / 16 }
];

const GRIDS = ['Thirds', 'Golden', 'Off'];

const els = {
  viewfinder: document.getElementById('viewfinder'),
  video: document.getElementById('videoEl'),
  demoCanvas: document.getElementById('demoCanvas'),
  gridOverlay: document.getElementById('gridOverlay'),
  horizonBar: document.getElementById('horizonBar'),
  scanReticle: document.getElementById('scanReticle'),
  centerCrosshair: document.getElementById('centerCrosshair'),
  smartBox: document.getElementById('smartBox'),
  smartBoxHandle: document.getElementById('smartBoxHandle'),
  drawLayer: document.getElementById('drawLayer'),
  cameraNotice: document.getElementById('cameraNotice'),
  cameraNoticeText: document.getElementById('cameraNoticeText'),
  retryCamBtn: document.getElementById('retryCamBtn'),
  aspectBtn: document.getElementById('aspectBtn'),
  gridBtn: document.getElementById('gridBtn'),
  scanBtn: document.getElementById('scanBtn'),
  flipBtn: document.getElementById('flipBtn'),
  scanCoachPill: document.getElementById('scanCoachPill'),
  scanCoachText: document.getElementById('scanCoachText'),
  frameCoachText: document.getElementById('frameCoachText'),
  zoomStrip: document.getElementById('zoomStrip'),
  thumbBtn: document.getElementById('thumbBtn'),
  thumbImg: document.getElementById('thumbImg'),
  thumbPlaceholder: document.getElementById('thumbPlaceholder'),
  shutterBtn: document.getElementById('shutterBtn'),
  smartFrameBtn: document.getElementById('smartFrameBtn'),
  smartFrameIcon: document.getElementById('smartFrameIcon'),
  flashOverlay: document.getElementById('flashOverlay'),
  previewModal: document.getElementById('previewModal'),
  closePreviewBtn: document.getElementById('closePreviewBtn'),
  specsToggle: document.getElementById('specsToggle'),
  specsCard: document.getElementById('specsCard'),
  previewImg: document.getElementById('previewImg'),
  specsSub: document.getElementById('specsSub'),
  downloadLink: document.getElementById('downloadLink'),
  telShutter: document.getElementById('telShutter'),
  telIso: document.getElementById('telIso'),
  telEv: document.getElementById('telEv')
};

const state = {
  aspectIdx: 0,
  gridIdx: 0,
  facingMode: 'environment',
  usingDemoScene: false,
  stream: null,
  zoom: 1,
  baseZoom: 1,
  isScanning: false,
  lockPhase: 'idle', // idle | sizing | centering | framingUp | locked
  box: { x: 0.30, y: 0.32, w: 0.40, h: 0.36 },
  demoOffset: { x: 0, y: 0 },
  zoomTarget: { x: 0.5, y: 0.5 },
  smoothSubj: null,
  lastDetectedSubj: null,
  lastShotUrl: null
};

const workCanvas = document.createElement('canvas');
workCanvas.width = 160;
workCanvas.height = 120;
const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });

// MARK: - Camera & Demo Scene

async function startCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    enableDemoScene('Camera API unavailable here — running interactive Demo Scene.');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: state.facingMode,
        width: { ideal: 1920 },
        height: { ideal: 1440 }
      }
    });
    state.stream = stream;
    state.usingDemoScene = false;
    els.video.srcObject = stream;
    els.video.classList.remove('hidden');
    els.demoCanvas.classList.add('hidden');
    els.cameraNotice.classList.add('hidden');
    applyTransform();
  } catch (err) {
    enableDemoScene(
      location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1'
        ? 'Live phone camera needs HTTPS — running interactive Demo Scene.'
        : 'Camera permission denied — running interactive Demo Scene.'
    );
  }
}

function enableDemoScene(msg) {
  state.usingDemoScene = true;
  els.video.classList.add('hidden');
  els.demoCanvas.classList.remove('hidden');
  els.cameraNoticeText.textContent = msg;
  els.cameraNotice.classList.remove('hidden');
  applyTransform();
}

function renderDemoScene(ts) {
  if (state.usingDemoScene) {
    const c = els.demoCanvas;
    if (c.width !== 720 || c.height !== 960) {
      c.width = 720;
      c.height = 960;
    }
    const ctx = c.getContext('2d');
    const t = ts * 0.0005;
    const ox = Math.sin(t) * 14 + state.demoOffset.x;
    const oy = Math.cos(t * 0.8) * 6 + state.demoOffset.y;

    // Golden-hour sky
    const sky = ctx.createLinearGradient(0, 0, 0, c.height * 0.68);
    sky.addColorStop(0, '#1e3a5f');
    sky.addColorStop(0.55, '#6b8cae');
    sky.addColorStop(1, '#f3b05a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, c.width, c.height);

    // Sun glow
    const sunX = c.width * 0.68 + ox;
    const sunY = c.height * 0.56 + oy;
    const sun = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 160);
    sun.addColorStop(0, 'rgba(255,248,220,0.95)');
    sun.addColorStop(0.25, 'rgba(255,190,90,0.55)');
    sun.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, c.width, c.height);

    // Hilltop silhouette
    ctx.fillStyle = '#1d241c';
    ctx.beginPath();
    ctx.moveTo(0, c.height);
    ctx.lineTo(0, c.height * 0.67 + oy);
    ctx.quadraticCurveTo(c.width * 0.34 + ox, c.height * 0.55 + oy, c.width * 0.60 + ox, c.height * 0.66 + oy);
    ctx.lineTo(c.width, c.height * 0.72 + oy);
    ctx.lineTo(c.width, c.height);
    ctx.closePath();
    ctx.fill();

    // Distant subject on ridge (flag + person)
    const fx = c.width * 0.38 + ox;
    const fy = c.height * 0.59 + oy;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 28);
    ctx.stroke();

    ctx.fillStyle = '#c83e3b';
    ctx.fillRect(fx, fy - 28, 22, 13);

    // Hiker silhouette
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(fx - 26, fy - 14, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(fx - 29, fy - 9, 6, 14);
  }
  requestAnimationFrame(renderDemoScene);
}

function applyTransform() {
  const mirror = state.facingMode === 'user' && !state.usingDemoScene ? -1 : 1;
  const ox = (0.5 - state.zoomTarget.x) * 100;
  const oy = (0.5 - state.zoomTarget.y) * 100;
  const tf = `scale(${state.zoom * mirror}, ${state.zoom}) translate(${ox}%, ${oy}%)`;
  els.video.style.transform = tf;
  els.demoCanvas.style.transform = tf;
  updateZoomStrip();
}

function updateZoomStrip() {
  const pills = [...els.zoomStrip.querySelectorAll('.zoom-pill')];
  let closest = pills[0];
  let minDiff = Infinity;
  for (const p of pills) {
    const z = Number(p.dataset.zoom);
    const diff = Math.abs(z - state.zoom);
    if (diff < minDiff) {
      minDiff = diff;
      closest = p;
    }
    p.classList.remove('active');
    p.textContent = `${z}×`;
  }
  if (closest) {
    closest.classList.add('active');
    if (state.lockPhase === 'locked') {
      closest.textContent = `${state.zoom.toFixed(1)}×`;
    }
  }
}

// MARK: - Smart Scan (Auto Subject + Composition Coach)

function runAnalysisTick() {
  if (!state.isScanning && state.lockPhase !== 'centering') return;

  const src = state.usingDemoScene ? els.demoCanvas : els.video;
  if (!state.usingDemoScene && (!els.video.videoWidth || els.video.readyState < 2)) return;

  workCtx.drawImage(src, 0, 0, workCanvas.width, workCanvas.height);
  const img = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height);
  const data = img.data;
  const W = workCanvas.width;
  const H = workCanvas.height;

  let totalLuma = 0;
  let highlights = 0;
  let shadows = 0;
  const count = W * H;

  const lumaGrid = new Float32Array(count);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    lumaGrid[p] = l;
    totalLuma += l;
    if (l > 0.96) highlights += 1;
    else if (l < 0.04) shadows += 1;
  }

  const avgLuma = totalLuma / count;
  const hiRatio = highlights / count;
  const shRatio = shadows / count;

  // Update telemetry strip
  const iso = Math.max(25, Math.min(1600, Math.round(50 / Math.max(0.12, avgLuma))));
  const shutter = Math.max(30, Math.min(4000, Math.round(avgLuma * 1200)));
  els.telShutter.textContent = `1/${shutter}`;
  els.telIso.textContent = `ISO ${iso}`;

  if (state.isScanning) {
    // 10x8 block edge-energy saliency to find the tight bounding box of the primary subject
    const cols = 10;
    const rows = 8;
    const bw = Math.floor(W / cols);
    const bh = Math.floor(H / rows);
    const grid = new Float32Array(cols * rows);
    let maxEnergy = 0.0001;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        let energy = 0;
        for (let y = r * bh + 1; y < (r + 1) * bh - 1; y += 2) {
          for (let x = c * bw + 1; x < (c + 1) * bw - 1; x += 2) {
            const idx = y * W + x;
            energy += Math.abs(lumaGrid[idx] - lumaGrid[idx - 1]) + Math.abs(lumaGrid[idx] - lumaGrid[idx - W]);
          }
        }
        const cx = (c + 0.5) / cols;
        const cy = (r + 0.5) / rows;
        const distCenter = Math.hypot(cx - 0.5, cy - 0.5);
        const weighted = energy * (1.15 - distCenter * 0.30);
        grid[r * cols + c] = weighted;
        if (weighted > maxEnergy) maxEnergy = weighted;
      }
    }

    let minC = cols;
    let maxC = 0;
    let minR = rows;
    let maxR = 0;
    const thresh = maxEnergy * 0.55;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (grid[r * cols + c] >= thresh) {
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
        }
      }
    }

    const rawSubj = {
      x: Math.max(0.04, minC / cols - 0.04),
      y: Math.max(0.04, minR / rows - 0.04),
      w: Math.max(0.18, Math.min(0.75, (maxC - minC + 1) / cols + 0.08)),
      h: Math.max(0.18, Math.min(0.75, (maxR - minR + 1) / rows + 0.08))
    };

    if (!state.smoothSubj) {
      state.smoothSubj = { ...rawSubj };
    } else {
      const a = 0.25;
      state.smoothSubj = {
        x: state.smoothSubj.x * (1 - a) + rawSubj.x * a,
        y: state.smoothSubj.y * (1 - a) + rawSubj.y * a,
        w: state.smoothSubj.w * (1 - a) + rawSubj.w * a,
        h: state.smoothSubj.h * (1 - a) + rawSubj.h * a
      };
    }

    const subj = state.smoothSubj;
    state.lastDetectedSubj = subj;

    const rect = els.viewfinder.getBoundingClientRect();
    els.scanReticle.classList.remove('hidden');
    els.scanReticle.style.left = `${subj.x * rect.width}px`;
    els.scanReticle.style.top = `${subj.y * rect.height}px`;
    els.scanReticle.style.width = `${subj.w * rect.width}px`;
    els.scanReticle.style.height = `${subj.h * rect.height}px`;

    // Score composition against nearest Rule-of-Thirds point
    const midX = subj.x + subj.w / 2;
    const midY = subj.y + subj.h / 2;
    const thirds = [
      [1 / 3, 1 / 3],
      [2 / 3, 1 / 3],
      [1 / 3, 2 / 3],
      [2 / 3, 2 / 3]
    ];
    let nearest = thirds[0];
    let minDist = Infinity;
    for (const pt of thirds) {
      const d = Math.hypot(pt[0] - midX, pt[1] - midY);
      if (d < minDist) {
        minDist = d;
        nearest = pt;
      }
    }

    const lowLight = avgLuma < 0.20 || shRatio > 0.45;
    const overExposed = avgLuma > 0.85 || hiRatio > 0.22;
    const balanced = !lowLight && !overExposed;
    const thirdsScore = Math.max(0, 60 * (1 - minDist / 0.45));
    const totalScore = Math.min(100, Math.round(thirdsScore + (balanced ? 40 : 15)));
    const isPerfect = totalScore >= 85 && balanced;

    let msg = 'PERFECT FRAME — SHOOT';
    if (!isPerfect) {
      if (lowLight) msg = 'Low Light — Hold Steady';
      else if (overExposed) msg = 'Overexposed — Lower Exposure';
      else {
        const dx = nearest[0] - midX;
        const dy = nearest[1] - midY;
        if (Math.abs(dx) >= Math.abs(dy)) {
          msg = dx < -0.05 ? '← Move Left' : dx > 0.05 ? 'Move Right →' : 'Hold Steady';
        } else {
          msg = dy < -0.05 ? '↑ Tilt Up' : dy > 0.05 ? 'Tilt Down ↓' : 'Hold Steady';
        }
      }
    }

    els.scanCoachText.textContent = `${msg} · ${totalScore}`;
    els.scanCoachPill.classList.toggle('perfect', isPerfect);
    els.scanReticle.classList.toggle('perfect', isPerfect);
    updateShutterGlow(isPerfect || state.lockPhase === 'locked');
  }
}

setInterval(runAnalysisTick, 80);

// MARK: - Smart Frame (Yellow Resizable Box + Center-Then-Auto-Zoom)

function renderSmartBox() {
  const vf = els.viewfinder.getBoundingClientRect();
  if (!vf.width || !vf.height) return;
  els.smartBox.style.left = `${state.box.x * vf.width}px`;
  els.smartBox.style.top = `${state.box.y * vf.height}px`;
  els.smartBox.style.width = `${state.box.w * vf.width}px`;
  els.smartBox.style.height = `${state.box.h * vf.height}px`;
}

function setLockPhase(phase, coachMsg) {
  state.lockPhase = phase;
  els.frameCoachText.textContent = coachMsg;
  els.frameCoachText.className = 'frame-coach-text';

  if (phase === 'idle') {
    els.smartBox.classList.add('hidden');
    els.drawLayer.classList.add('hidden');
    els.centerCrosshair.classList.add('hidden');
    els.smartFrameIcon.textContent = '✨';
    updateShutterGlow(state.isScanning && els.scanCoachPill.classList.contains('perfect'));
  } else if (phase === 'sizing') {
    els.smartBox.classList.remove('hidden');
    els.drawLayer.classList.remove('hidden');
    els.centerCrosshair.classList.add('hidden');
    els.smartFrameIcon.textContent = '✕';
    renderSmartBox();
  } else if (phase === 'centering') {
    els.drawLayer.classList.add('hidden');
    els.frameCoachText.classList.add('yellow');
    els.smartFrameIcon.textContent = '✕';
  } else if (phase === 'framingUp') {
    els.frameCoachText.classList.add('emerald');
  } else if (phase === 'locked') {
    els.smartBox.classList.add('hidden');
    els.drawLayer.classList.add('hidden');
    els.centerCrosshair.classList.remove('hidden');
    els.frameCoachText.classList.add('emerald');
    els.smartFrameIcon.textContent = '↺';
    updateShutterGlow(true);
    if (navigator.vibrate) navigator.vibrate(25);
  }
}

function lockDrawnBox() {
  const midX = state.box.x + state.box.w / 2;
  const midY = state.box.y + state.box.h / 2;
  const dx = midX - 0.5;
  const dy = midY - 0.5;

  if (Math.abs(dx) <= 0.10 && Math.abs(dy) <= 0.10) {
    triggerAutoZoom();
    return;
  }

  const nudge = Math.abs(dx) >= Math.abs(dy)
    ? (dx < 0 ? 'Move your phone left' : 'Move your phone right')
    : (dy < 0 ? 'Tilt your phone up' : 'Tilt your phone down');
  setLockPhase('centering', nudge);

  // Smoothly auto-center demo or nudge user; after centering, auto-zooms!
  setTimeout(() => {
    if (state.lockPhase !== 'centering') return;
    triggerAutoZoom();
  }, 900);
}

function triggerAutoZoom() {
  setLockPhase('framingUp', 'Centered — framing up...');
  const midX = state.box.x + state.box.w / 2;
  const midY = state.box.y + state.box.h / 2;
  state.zoomTarget = { x: midX, y: midY };

  const mult = Math.min(1 / Math.max(0.10, state.box.w), 1 / Math.max(0.10, state.box.h));
  state.baseZoom = state.zoom;
  state.zoom = Math.max(1, Math.min(8, state.zoom * mult));
  applyTransform();

  setTimeout(() => {
    if (state.lockPhase !== 'framingUp') return;
    setLockPhase('locked', 'Perfect shot framed — Shoot');
  }, 320);
}

function updateShutterGlow(ready) {
  els.shutterBtn.classList.toggle('ready', Boolean(ready));
}

// Pointer gestures for moving, resizing, and drawing the yellow box
(function setupBoxGestures() {
  let mode = null; // 'move' | 'resize' | 'draw'
  let startX = 0;
  let startY = 0;
  let startBox = null;

  function toNorm(clientX, clientY) {
    const rect = els.viewfinder.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
      w: rect.width,
      h: rect.height
    };
  }

  els.smartBoxHandle.addEventListener('pointerdown', (e) => {
    if (state.lockPhase !== 'sizing') return;
    e.stopPropagation();
    mode = 'resize';
    startX = e.clientX;
    startY = e.clientY;
    startBox = { ...state.box };
    e.target.setPointerCapture(e.pointerId);
  });

  els.smartBox.addEventListener('pointerdown', (e) => {
    if (state.lockPhase !== 'sizing' || e.target === els.smartBoxHandle) return;
    e.stopPropagation();
    mode = 'move';
    startX = e.clientX;
    startY = e.clientY;
    startBox = { ...state.box };
    els.smartBox.setPointerCapture(e.pointerId);
  });

  els.drawLayer.addEventListener('pointerdown', (e) => {
    if (state.lockPhase !== 'sizing') return;
    mode = 'draw';
    const pt = toNorm(e.clientX, e.clientY);
    startX = pt.x;
    startY = pt.y;
    state.box = { x: pt.x, y: pt.y, w: 0.08, h: 0.08 };
    renderSmartBox();
    els.drawLayer.setPointerCapture(e.pointerId);
  });

  window.addEventListener('pointermove', (e) => {
    if (!mode || state.lockPhase !== 'sizing') return;
    const vf = els.viewfinder.getBoundingClientRect();
    if (mode === 'move') {
      const dx = (e.clientX - startX) / vf.width;
      const dy = (e.clientY - startY) / vf.height;
      state.box.x = Math.max(0.02, Math.min(0.98 - startBox.w, startBox.x + dx));
      state.box.y = Math.max(0.02, Math.min(0.98 - startBox.h, startBox.y + dy));
      renderSmartBox();
    } else if (mode === 'resize') {
      const dx = (e.clientX - startX) / vf.width;
      const dy = (e.clientY - startY) / vf.height;
      state.box.w = Math.max(0.08, Math.min(0.96 - startBox.x, startBox.w + dx));
      state.box.h = Math.max(0.08, Math.min(0.96 - startBox.y, startBox.h + dy));
      renderSmartBox();
    } else if (mode === 'draw') {
      const pt = toNorm(e.clientX, e.clientY);
      state.box = {
        x: Math.min(startX, pt.x),
        y: Math.min(startY, pt.y),
        w: Math.max(0.08, Math.abs(pt.x - startX)),
        h: Math.max(0.08, Math.abs(pt.y - startY))
      };
      renderSmartBox();
    }
  });

  window.addEventListener('pointerup', () => {
    if (!mode) return;
    mode = null;
    if (state.lockPhase === 'sizing') {
      lockDrawnBox();
    }
  });
})();

// MARK: - Controls & Capture

els.aspectBtn.addEventListener('click', () => {
  state.aspectIdx = (state.aspectIdx + 1) % ASPECT_RATIOS.length;
  const ar = ASPECT_RATIOS[state.aspectIdx];
  els.aspectBtn.textContent = ar.label;
  els.viewfinder.style.aspectRatio = ar.css;
  if (state.lockPhase === 'sizing') renderSmartBox();
});

els.gridBtn.addEventListener('click', () => {
  state.gridIdx = (state.gridIdx + 1) % GRIDS.length;
  const g = GRIDS[state.gridIdx];
  els.gridBtn.textContent = g;
  els.gridOverlay.classList.toggle('hidden', g === 'Off');
  els.gridOverlay.classList.toggle('golden', g === 'Golden');
});

els.scanBtn.addEventListener('click', () => {
  state.isScanning = !state.isScanning;
  els.scanBtn.classList.toggle('active-emerald', state.isScanning);
  els.scanCoachPill.classList.toggle('hidden', !state.isScanning);
  clearTimeout(state.autoSelectTimer);
  if (state.isScanning) {
    els.frameCoachText.textContent = 'Scanning for the best shot...';
    state.autoSelectTimer = setTimeout(() => {
      if (!state.isScanning || !state.lastDetectedSubj) return;
      state.box = { ...state.lastDetectedSubj };
      state.isScanning = false;
      els.scanBtn.classList.remove('active-emerald');
      els.scanCoachPill.classList.add('hidden');
      els.scanReticle.classList.add('hidden');
      triggerAutoZoom();
    }, 1400);
  } else {
    state.smoothSubj = null;
    state.lastDetectedSubj = null;
    els.scanReticle.classList.add('hidden');
    updateShutterGlow(state.lockPhase === 'locked');
  }
});

els.scanCoachPill.addEventListener('click', () => {
  if (!state.isScanning || !state.lastDetectedSubj) return;
  state.box = { ...state.lastDetectedSubj };
  state.isScanning = false;
  els.scanBtn.classList.remove('active-emerald');
  els.scanCoachPill.classList.add('hidden');
  els.scanReticle.classList.add('hidden');
  lockDrawnBox();
});

els.flipBtn.addEventListener('click', () => {
  state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
  startCamera();
});

els.retryCamBtn.addEventListener('click', startCamera);

els.zoomStrip.addEventListener('click', (e) => {
  const pill = e.target.closest('.zoom-pill');
  if (!pill) return;
  state.zoom = Number(pill.dataset.zoom);
  applyTransform();
});

els.smartFrameBtn.addEventListener('click', () => {
  if (state.lockPhase === 'idle') {
    state.box = { x: 0.30, y: 0.32, w: 0.40, h: 0.36 };
    setLockPhase('sizing', 'Size the frame. It locks when you let go.');
  } else if (state.lockPhase === 'locked') {
    state.zoom = state.baseZoom;
    state.zoomTarget = { x: 0.5, y: 0.5 };
    applyTransform();
    setLockPhase('idle', 'Tap ✨ to frame a subject, or Scan to auto-select');
  } else {
    state.zoomTarget = { x: 0.5, y: 0.5 };
    applyTransform();
    setLockPhase('idle', 'Tap ✨ to frame a subject, or Scan to auto-select');
  }
});

els.shutterBtn.addEventListener('click', () => {
  els.flashOverlay.classList.remove('hidden');
  setTimeout(() => els.flashOverlay.classList.add('hidden'), 110);
  if (navigator.vibrate) navigator.vibrate(18);

  const src = state.usingDemoScene ? els.demoCanvas : els.video;
  const srcW = state.usingDemoScene ? els.demoCanvas.width : (els.video.videoWidth || 1080);
  const srcH = state.usingDemoScene ? els.demoCanvas.height : (els.video.videoHeight || 1440);

  const ar = ASPECT_RATIOS[state.aspectIdx].ratio;
  const outW = 1200;
  const outH = Math.round(outW / ar);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');

  // Center crop + zoomTarget pan + zoom crop
  const cropW = srcW / state.zoom;
  const cropH = Math.min(srcH / state.zoom, cropW / ar);
  const finalCropW = cropH * ar;
  const targetCenterX = state.zoomTarget.x * srcW;
  const targetCenterY = state.zoomTarget.y * srcH;
  const sx = Math.max(0, Math.min(srcW - finalCropW, targetCenterX - finalCropW / 2));
  const sy = Math.max(0, Math.min(srcH - cropH, targetCenterY - cropH / 2));

  ctx.save();
  if (state.facingMode === 'user' && !state.usingDemoScene) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, sx, sy, finalCropW, cropH, 0, 0, outW, outH);
  ctx.restore();

  const dataUrl = outCanvas.toDataURL('image/jpeg', 0.92);
  state.lastShotUrl = dataUrl;
  els.thumbImg.src = dataUrl;
  els.thumbImg.classList.remove('hidden');
  els.thumbPlaceholder.classList.add('hidden');
  els.previewImg.src = dataUrl;
  els.downloadLink.href = dataUrl;
  els.specsSub.textContent = `${els.telShutter.textContent} · ${els.telIso.textContent} · ${els.telEv.textContent}`;
});

els.thumbBtn.addEventListener('click', () => {
  if (!state.lastShotUrl) return;
  els.previewModal.classList.remove('hidden');
});

els.closePreviewBtn.addEventListener('click', () => {
  els.previewModal.classList.add('hidden');
});

els.specsToggle.addEventListener('change', () => {
  els.specsCard.classList.toggle('no-border', !els.specsToggle.checked);
  document.getElementById('specsMeta').classList.toggle('hidden', !els.specsToggle.checked);
});

// Horizon level via DeviceOrientation on mobile
window.addEventListener('deviceorientation', (e) => {
  if (typeof e.gamma !== 'number') return;
  const roll = Math.max(-25, Math.min(25, e.gamma));
  els.horizonBar.style.transform = `rotate(${-roll}deg)`;
  els.horizonBar.classList.toggle('tilted', Math.abs(roll) > 1.5);
});

requestAnimationFrame(renderDemoScene);
startCamera();
