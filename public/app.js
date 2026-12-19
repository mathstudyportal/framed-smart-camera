'use strict';

const ASPECT_RATIOS = [
  { label: '3:4', ratio: 3 / 4 },
  { label: '4:5', ratio: 4 / 5 },
  { label: '1:1', ratio: 1 },
  { label: '9:16', ratio: 9 / 16 }
];

const GRIDS = ['Thirds', 'Golden', 'Off'];

const els = {
  stageWrap: document.getElementById('stageWrap'),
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
  telShutter: document.getElementById('telShutter'),
  telIso: document.getElementById('telIso'),
  telEv: document.getElementById('telEv'),
  editorModal: document.getElementById('editorModal'),
  editorCanvas: document.getElementById('editorCanvas'),
  looksRow: document.getElementById('looksRow'),
  framesRow: document.getElementById('framesRow'),
  adjBrightness: document.getElementById('adjBrightness'),
  adjContrast: document.getElementById('adjContrast'),
  adjSaturation: document.getElementById('adjSaturation'),
  adjWarmth: document.getElementById('adjWarmth'),
  fxGrain: document.getElementById('fxGrain'),
  fxVignette: document.getElementById('fxVignette'),
  dateStampToggle: document.getElementById('dateStampToggle'),
  cancelEditorBtn: document.getElementById('cancelEditorBtn'),
  resetEditorBtn: document.getElementById('resetEditorBtn'),
  saveEditorBtn: document.getElementById('saveEditorBtn')
};

const state = {
  aspectIdx: 0,
  gridIdx: 0,
  facingMode: 'environment',
  usingDemoScene: false,
  stream: null,
  zoom: 1,
  baseZoom: 1,
  zoomTarget: { x: 0.5, y: 0.5 },
  aiFindActive: false,
  lockPhase: 'idle', // idle | sizing | aiGuiding | framingUp | locked
  box: { x: 0.30, y: 0.32, w: 0.40, h: 0.36 },
  templatePatch: null,
  smoothSubj: null,
  aiCenteredFrames: 0,
  demoOffset: { x: 0, y: 0 },
  rawCaptureCanvas: null,
  editor: {
    look: 'original',
    brightness: 0,
    contrast: 0,
    saturation: 0,
    warmth: 0,
    grain: 0,
    vignette: 0,
    frame: 'specs',
    dateStamp: false
  }
};

const workCanvas = document.createElement('canvas');
workCanvas.width = 160;
workCanvas.height = 120;
const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });

// MARK: - Responsive Viewfinder Sizing (iOS Safari safe)

function layoutViewfinder() {
  const wrap = els.stageWrap.getBoundingClientRect();
  if (!wrap.width || !wrap.height) return;
  const ar = ASPECT_RATIOS[state.aspectIdx].ratio;
  let w = wrap.width;
  let h = w / ar;
  if (h > wrap.height - 4) {
    h = wrap.height - 4;
    w = h * ar;
  }
  els.viewfinder.style.width = `${Math.floor(w)}px`;
  els.viewfinder.style.height = `${Math.floor(h)}px`;
  if (state.lockPhase === 'sizing' || state.lockPhase === 'aiGuiding') {
    renderSmartBox();
  }
}

window.addEventListener('resize', layoutViewfinder);

// MARK: - Camera & Demo Scene

async function startCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    enableDemoScene('Camera unavailable — Demo Scene active');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: state.facingMode },
        width: { ideal: 1920 },
        height: { ideal: 1440 }
      }
    });
    state.stream = stream;
    state.usingDemoScene = false;
    els.video.srcObject = stream;
    await els.video.play().catch(() => {});
    els.video.classList.remove('hidden');
    els.demoCanvas.classList.add('hidden');
    els.cameraNotice.classList.add('hidden');
    applyTransform();
  } catch {
    enableDemoScene(
      location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1'
        ? 'Live camera needs HTTPS — Demo Scene active'
        : 'Camera blocked — Demo Scene active'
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
    const t = ts * 0.00045;
    const ox = Math.sin(t) * 14 + state.demoOffset.x;
    const oy = Math.cos(t * 0.8) * 6 + state.demoOffset.y;

    const sky = ctx.createLinearGradient(0, 0, 0, c.height * 0.68);
    sky.addColorStop(0, '#18304f');
    sky.addColorStop(0.55, '#6889ac');
    sky.addColorStop(1, '#f3b05a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, c.width, c.height);

    const sunX = c.width * 0.72 + ox;
    const sunY = c.height * 0.56 + oy;
    const sun = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 170);
    sun.addColorStop(0, 'rgba(255,248,220,0.95)');
    sun.addColorStop(0.28, 'rgba(255,190,90,0.55)');
    sun.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.fillStyle = '#1b221a';
    ctx.beginPath();
    ctx.moveTo(0, c.height);
    ctx.lineTo(0, c.height * 0.68 + oy);
    ctx.quadraticCurveTo(c.width * 0.34 + ox, c.height * 0.55 + oy, c.width * 0.62 + ox, c.height * 0.66 + oy);
    ctx.lineTo(c.width, c.height * 0.72 + oy);
    ctx.lineTo(c.width, c.height);
    ctx.closePath();
    ctx.fill();

    // Distant hilltop flag + hiker
    const fx = c.width * 0.37 + ox;
    const fy = c.height * 0.59 + oy;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 30);
    ctx.stroke();

    ctx.fillStyle = '#d63b38';
    ctx.fillRect(fx, fy - 30, 24, 14);

    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(fx - 26, fy - 14, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(fx - 29, fy - 9, 6, 15);
  }
  requestAnimationFrame(renderDemoScene);
}

// MARK: - Zoom & Clamped Pan Transform

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function applyTransform() {
  const mirror = state.facingMode === 'user' && !state.usingDemoScene ? -1 : 1;
  const z = clamp(state.zoom, 1, 8);
  state.zoom = z;

  const maxPan = 50 * (z - 1);
  const tx = clamp((0.5 - state.zoomTarget.x) * 100 * z, -maxPan, maxPan);
  const ty = clamp((0.5 - state.zoomTarget.y) * 100 * z, -maxPan, maxPan);

  const tf = `translate(${tx}%, ${ty}%) scale(${z * mirror}, ${z})`;
  els.video.style.transform = tf;
  els.demoCanvas.style.transform = tf;

  // Apply native hardware zoom if mobile browser supports it
  if (state.stream) {
    const track = state.stream.getVideoTracks()[0];
    if (track && typeof track.getCapabilities === 'function') {
      const caps = track.getCapabilities();
      if (caps && caps.zoom) {
        const hwZoom = clamp(z, caps.zoom.min || 1, caps.zoom.max || z);
        track.applyConstraints({ advanced: [{ zoom: hwZoom }] }).catch(() => {});
      }
    }
  }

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
    if (Math.abs(state.zoom - Number(closest.dataset.zoom)) >= 0.15) {
      closest.textContent = `${state.zoom.toFixed(1)}×`;
    }
  }
}

// MARK: - AI Saliency & Composition Finder (Yellow Box AI)

function analyzeBestSubjectBox() {
  const src = state.usingDemoScene ? els.demoCanvas : els.video;
  if (!state.usingDemoScene && (!els.video.videoWidth || els.video.readyState < 2)) {
    return null;
  }

  workCtx.drawImage(src, 0, 0, workCanvas.width, workCanvas.height);
  const img = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height);
  const data = img.data;
  const W = workCanvas.width;
  const H = workCanvas.height;
  const total = W * H;

  const luma = new Float32Array(total);
  const rArr = new Float32Array(total);
  const gArr = new Float32Array(total);
  const bArr = new Float32Array(total);

  let sumL = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    rArr[p] = r;
    gArr[p] = g;
    bArr[p] = b;
    luma[p] = l;
    sumL += l;
    sumR += r;
    sumG += g;
    sumB += b;
  }

  const avgL = sumL / total;
  const avgR = sumR / total;
  const avgG = sumG / total;
  const avgB = sumB / total;

  // Update telemetry
  els.telShutter.textContent = `1/${clamp(Math.round(avgL * 1200), 30, 4000)}`;
  els.telIso.textContent = `ISO ${clamp(Math.round(50 / Math.max(0.12, avgL)), 25, 1600)}`;

  // 10x8 block center-surround color + luminance contrast + structure score
  const cols = 10;
  const rows = 8;
  const bw = Math.floor(W / cols);
  const bh = Math.floor(H / rows);
  const scores = new Float32Array(cols * rows);
  let maxScore = 0.0001;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let blockL = 0;
      let blockR = 0;
      let blockG = 0;
      let blockB = 0;
      let grad = 0;
      let cnt = 0;

      for (let y = r * bh + 1; y < (r + 1) * bh - 1; y += 2) {
        for (let x = c * bw + 1; x < (c + 1) * bw - 1; x += 2) {
          const idx = y * W + x;
          blockL += luma[idx];
          blockR += rArr[idx];
          blockG += gArr[idx];
          blockB += bArr[idx];
          grad += Math.abs(luma[idx] - luma[idx - 1]) + Math.abs(luma[idx] - luma[idx - W]);
          cnt += 1;
        }
      }

      if (cnt === 0) continue;
      const mL = blockL / cnt;
      const mR = blockR / cnt;
      const mG = blockG / cnt;
      const mB = blockB / cnt;

      // Color/luminance distinctiveness from global scene + local edge structure
      const colorDiff = Math.hypot(mR - avgR, mG - avgG, mB - avgB);
      const lumaDiff = Math.abs(mL - avgL);
      const edgeDensity = grad / cnt;

      // Prefer Rule-of-Thirds & avoid extreme screen edges
      const cx = (c + 0.5) / cols;
      const cy = (r + 0.5) / rows;
      const edgePenalty = (cx < 0.08 || cx > 0.92 || cy < 0.08 || cy > 0.92) ? 0.55 : 1.0;

      const s = (colorDiff * 1.8 + lumaDiff * 1.1 + edgeDensity * 1.4) * edgePenalty;
      scores[r * cols + c] = s;
      if (s > maxScore) maxScore = s;
    }
  }

  let minC = cols;
  let maxC = 0;
  let minR = rows;
  let maxR = 0;
  const thresh = maxScore * 0.62;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (scores[r * cols + c] >= thresh) {
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
    }
  }

  const raw = {
    x: clamp(minC / cols - 0.04, 0.04, 0.78),
    y: clamp(minR / rows - 0.04, 0.04, 0.78),
    w: clamp((maxC - minC + 1) / cols + 0.08, 0.20, 0.65),
    h: clamp((maxR - minR + 1) / rows + 0.08, 0.20, 0.65)
  };

  if (!state.smoothSubj) {
    state.smoothSubj = { ...raw };
  } else {
    const a = 0.28;
    state.smoothSubj = {
      x: state.smoothSubj.x * (1 - a) + raw.x * a,
      y: state.smoothSubj.y * (1 - a) + raw.y * a,
      w: state.smoothSubj.w * (1 - a) + raw.w * a,
      h: state.smoothSubj.h * (1 - a) + raw.h * a
    };
  }

  return { box: state.smoothSubj, avgL };
}

// MARK: - Real-Time Patch Template Tracker (sticks yellow box to real-world object)

function extractPatch(imgData, W, H, box) {
  const gw = 8;
  const gh = 8;
  const patch = new Float32Array(gw * gh * 3);
  const bx = box.x * W;
  const by = box.y * H;
  const bw = Math.max(4, box.w * W);
  const bh = Math.max(4, box.h * H);

  for (let gy = 0; gy < gh; gy += 1) {
    const sy = clamp(Math.floor(by + ((gy + 0.5) / gh) * bh), 0, H - 1);
    for (let gx = 0; gx < gw; gx += 1) {
      const sx = clamp(Math.floor(bx + ((gx + 0.5) / gw) * bw), 0, W - 1);
      const idx = (sy * W + sx) * 4;
      const pIdx = (gy * gw + gx) * 3;
      patch[pIdx] = imgData[idx];
      patch[pIdx + 1] = imgData[idx + 1];
      patch[pIdx + 2] = imgData[idx + 2];
    }
  }
  return patch;
}

function trackPatchPosition(imgData, W, H, box, template) {
  const gw = 8;
  const gh = 8;
  const bw = Math.max(4, box.w * W);
  const bh = Math.max(4, box.h * H);
  const curX = box.x * W;
  const curY = box.y * H;

  const searchR = Math.round(Math.max(W, H) * 0.20);
  let bestX = curX;
  let bestY = curY;
  let bestSad = Infinity;

  // Coarse search (step 4px), then fine search (step 1px)
  for (let pass = 0; pass < 2; pass += 1) {
    const step = pass === 0 ? 4 : 1;
    const range = pass === 0 ? searchR : 4;
    const baseX = pass === 0 ? curX : bestX;
    const baseY = pass === 0 ? curY : bestY;

    for (let dy = -range; dy <= range; dy += step) {
      const candY = clamp(baseY + dy, 0, H - bh);
      for (let dx = -range; dx <= range; dx += step) {
        const candX = clamp(baseX + dx, 0, W - bw);
        let sad = 0;
        for (let gy = 0; gy < gh; gy += 1) {
          const sy = Math.floor(candY + ((gy + 0.5) / gh) * bh);
          for (let gx = 0; gx < gw; gx += 1) {
            const sx = Math.floor(candX + ((gx + 0.5) / gw) * bw);
            const idx = (sy * W + sx) * 4;
            const pIdx = (gy * gw + gx) * 3;
            sad += Math.abs(imgData[idx] - template[pIdx])
                 + Math.abs(imgData[idx + 1] - template[pIdx + 1])
                 + Math.abs(imgData[idx + 2] - template[pIdx + 2]);
          }
        }
        if (sad < bestSad) {
          bestSad = sad;
          bestX = candX;
          bestY = candY;
        }
      }
    }
  }

  return {
    x: clamp(bestX / W, 0.02, 0.98 - box.w),
    y: clamp(bestY / H, 0.02, 0.98 - box.h),
    w: box.w,
    h: box.h
  };
}

function captureCurrentTemplate() {
  const src = state.usingDemoScene ? els.demoCanvas : els.video;
  if (!state.usingDemoScene && (!els.video.videoWidth || els.video.readyState < 2)) return null;
  workCtx.drawImage(src, 0, 0, workCanvas.width, workCanvas.height);
  const img = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height);
  return extractPatch(img.data, workCanvas.width, workCanvas.height, state.box);
}

function runAITick() {
  if (state.lockPhase !== 'aiGuiding') return;

  const src = state.usingDemoScene ? els.demoCanvas : els.video;
  if (!state.usingDemoScene && (!els.video.videoWidth || els.video.readyState < 2)) return;

  workCtx.drawImage(src, 0, 0, workCanvas.width, workCanvas.height);
  const img = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height);

  // If we don't have a locked template yet, let AI find the best subject once and lock its template!
  if (!state.templatePatch) {
    const res = analyzeBestSubjectBox();
    if (!res) return;
    state.box = { ...res.box };
    state.templatePatch = extractPatch(img.data, workCanvas.width, workCanvas.height, state.box);
  } else {
    // Track the locked subject as the phone moves so the yellow box stays on the subject!
    state.box = trackPatchPosition(img.data, workCanvas.width, workCanvas.height, state.box, state.templatePatch);
  }

  renderSmartBox();

  const midX = state.box.x + state.box.w / 2;
  const midY = state.box.y + state.box.h / 2;
  const dx = midX - 0.5;
  const dy = midY - 0.5;

  const centered = Math.abs(dx) <= 0.11 && Math.abs(dy) <= 0.11;
  if (centered) {
    state.aiCenteredFrames += 1;
    els.scanCoachText.textContent = 'Centered — locking shot...';
    els.scanCoachPill.classList.add('perfect');
    els.frameCoachText.textContent = 'Centered — framing up...';
    els.frameCoachText.className = 'frame-coach-text emerald';

    if (state.aiCenteredFrames >= 4) {
      state.aiFindActive = false;
      state.templatePatch = null;
      els.scanBtn.classList.remove('active-emerald');
      els.scanCoachPill.classList.add('hidden');
      triggerAutoZoom();
    }
  } else {
    state.aiCenteredFrames = 0;
    const nudge = Math.abs(dx) >= Math.abs(dy)
      ? (dx < 0 ? '← Move phone left to yellow box' : 'Move phone right to yellow box →')
      : (dy < 0 ? '↑ Tilt phone up to yellow box' : 'Tilt phone down to yellow box ↓');

    els.scanCoachText.textContent = nudge;
    els.scanCoachPill.classList.remove('perfect');
    els.frameCoachText.textContent = nudge;
    els.frameCoachText.className = 'frame-coach-text yellow';
  }
}

setInterval(runAITick, 66);

// MARK: - Smart Box Rendering & Lock Flow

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
    els.smartBoxHandle.classList.remove('hidden');
    els.smartFrameIcon.textContent = '✨';
    els.shutterBtn.classList.remove('ready');
  } else if (phase === 'sizing') {
    els.smartBox.classList.remove('hidden');
    els.drawLayer.classList.remove('hidden');
    els.centerCrosshair.classList.add('hidden');
    els.smartBoxHandle.classList.remove('hidden');
    els.smartFrameIcon.textContent = '✕';
    renderSmartBox();
  } else if (phase === 'aiGuiding') {
    els.smartBox.classList.remove('hidden');
    els.drawLayer.classList.add('hidden');
    els.centerCrosshair.classList.add('hidden');
    els.smartBoxHandle.classList.add('hidden');
    els.frameCoachText.classList.add('yellow');
    els.smartFrameIcon.textContent = '✕';
    renderSmartBox();
  } else if (phase === 'framingUp') {
    els.frameCoachText.classList.add('emerald');
  } else if (phase === 'locked') {
    els.smartBox.classList.add('hidden');
    els.drawLayer.classList.add('hidden');
    els.centerCrosshair.classList.remove('hidden');
    els.frameCoachText.classList.add('emerald');
    els.smartFrameIcon.textContent = '↺';
    els.shutterBtn.classList.add('ready');
    if (navigator.vibrate) navigator.vibrate(25);
  }
}

function lockDrawnBox() {
  const midX = state.box.x + state.box.w / 2;
  const midY = state.box.y + state.box.h / 2;
  const dx = midX - 0.5;
  const dy = midY - 0.5;

  if (Math.abs(dx) <= 0.11 && Math.abs(dy) <= 0.11) {
    state.templatePatch = null;
    triggerAutoZoom();
    return;
  }

  state.templatePatch = captureCurrentTemplate();
  state.aiCenteredFrames = 0;
  const nudge = Math.abs(dx) >= Math.abs(dy)
    ? (dx < 0 ? '← Move phone left' : 'Move phone right →')
    : (dy < 0 ? '↑ Tilt phone up' : 'Tilt phone down ↓');
  setLockPhase('aiGuiding', nudge);
}

function triggerAutoZoom() {
  setLockPhase('framingUp', 'Centered — framing up...');
  const midX = state.box.x + state.box.w / 2;
  const midY = state.box.y + state.box.h / 2;
  state.zoomTarget = { x: midX, y: midY };

  const mult = Math.min(1 / Math.max(0.12, state.box.w), 1 / Math.max(0.12, state.box.h));
  state.baseZoom = state.zoom;
  state.zoom = clamp(state.zoom * mult, 1, 8);
  applyTransform();

  setTimeout(() => {
    if (state.lockPhase !== 'framingUp') return;
    setLockPhase('locked', 'Perfect Shot — Press Shutter');
  }, 300);
}

// MARK: - Pinch-to-Zoom & Box Drag/Resize Gestures

(function setupPinchAndWheelZoom() {
  let pinchStartDist = 0;
  let pinchStartZoom = 1;

  function dist(t1, t2) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }

  els.viewfinder.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinchStartDist = dist(e.touches[0], e.touches[1]);
      pinchStartZoom = state.zoom;
    }
  }, { passive: true });

  els.viewfinder.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      const ratio = dist(e.touches[0], e.touches[1]) / pinchStartDist;
      state.zoom = clamp(pinchStartZoom * ratio, 1, 8);
      applyTransform();
    }
  }, { passive: true });

  els.viewfinder.addEventListener('wheel', (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    state.zoom = clamp(state.zoom + delta, 1, 8);
    if (state.zoom === 1) state.zoomTarget = { x: 0.5, y: 0.5 };
    applyTransform();
  }, { passive: false });
})();

(function setupBoxGestures() {
  let mode = null;
  let startX = 0;
  let startY = 0;
  let startBox = null;

  function toNorm(clientX, clientY) {
    const rect = els.viewfinder.getBoundingClientRect();
    return {
      x: clamp((clientX - rect.left) / rect.width, 0, 1),
      y: clamp((clientY - rect.top) / rect.height, 0, 1)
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
      state.box.x = clamp(startBox.x + dx, 0.02, 0.98 - startBox.w);
      state.box.y = clamp(startBox.y + dy, 0.02, 0.98 - startBox.h);
      renderSmartBox();
    } else if (mode === 'resize') {
      const dx = (e.clientX - startX) / vf.width;
      const dy = (e.clientY - startY) / vf.height;
      state.box.w = clamp(startBox.w + dx, 0.08, 0.96 - startBox.x);
      state.box.h = clamp(startBox.h + dy, 0.08, 0.96 - startBox.y);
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

// MARK: - Top & Bottom Controls

els.aspectBtn.addEventListener('click', () => {
  state.aspectIdx = (state.aspectIdx + 1) % ASPECT_RATIOS.length;
  els.aspectBtn.textContent = ASPECT_RATIOS[state.aspectIdx].label;
  layoutViewfinder();
});

els.gridBtn.addEventListener('click', () => {
  state.gridIdx = (state.gridIdx + 1) % GRIDS.length;
  const g = GRIDS[state.gridIdx];
  els.gridBtn.textContent = g;
  els.gridOverlay.classList.toggle('hidden', g === 'Off');
  els.gridOverlay.classList.toggle('golden', g === 'Golden');
});

els.scanBtn.addEventListener('click', () => {
  state.aiFindActive = !state.aiFindActive;
  els.scanBtn.classList.toggle('active-emerald', state.aiFindActive);
  els.scanCoachPill.classList.toggle('hidden', !state.aiFindActive);

  if (state.aiFindActive) {
    state.smoothSubj = null;
    state.templatePatch = null;
    state.aiCenteredFrames = 0;
    setLockPhase('aiGuiding', 'AI finding best shot...');
  } else {
    state.templatePatch = null;
    setLockPhase('idle', 'Tap ✨ to box a subject, or Find Shot to auto-frame');
  }
});

// Tapping the coach pill immediately zooms into the AI yellow box
els.scanCoachPill.addEventListener('click', () => {
  if (!state.aiFindActive) return;
  state.aiFindActive = false;
  els.scanBtn.classList.remove('active-emerald');
  els.scanCoachPill.classList.add('hidden');
  triggerAutoZoom();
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
  if (state.zoom === 1) state.zoomTarget = { x: 0.5, y: 0.5 };
  applyTransform();
});

els.smartFrameBtn.addEventListener('click', () => {
  state.aiFindActive = false;
  els.scanBtn.classList.remove('active-emerald');
  els.scanCoachPill.classList.add('hidden');

  if (state.lockPhase === 'idle') {
    state.box = { x: 0.30, y: 0.32, w: 0.40, h: 0.36 };
    setLockPhase('sizing', 'Size the frame. It locks when you let go.');
  } else if (state.lockPhase === 'locked') {
    state.zoom = state.baseZoom;
    state.zoomTarget = { x: 0.5, y: 0.5 };
    applyTransform();
    setLockPhase('idle', 'Tap ✨ to box a subject, or Find Shot to auto-frame');
  } else {
    state.zoomTarget = { x: 0.5, y: 0.5 };
    applyTransform();
    setLockPhase('idle', 'Tap ✨ to box a subject, or Find Shot to auto-frame');
  }
});

// MARK: - Capture & Framed Post-Capture Editor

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
  const cap = document.createElement('canvas');
  cap.width = outW;
  cap.height = outH;
  const ctx = cap.getContext('2d');

  const cropW = srcW / state.zoom;
  const cropH = Math.min(srcH / state.zoom, cropW / ar);
  const finalCropW = cropH * ar;
  const cx = state.zoomTarget.x * srcW;
  const cy = state.zoomTarget.y * srcH;
  const sx = clamp(cx - finalCropW / 2, 0, srcW - finalCropW);
  const sy = clamp(cy - cropH / 2, 0, srcH - cropH);

  ctx.save();
  if (state.facingMode === 'user' && !state.usingDemoScene) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, sx, sy, finalCropW, cropH, 0, 0, outW, outH);
  ctx.restore();

  state.rawCaptureCanvas = cap;
  const thumbUrl = cap.toDataURL('image/jpeg', 0.8);
  els.thumbImg.src = thumbUrl;
  els.thumbImg.classList.remove('hidden');
  els.thumbPlaceholder.classList.add('hidden');

  openEditor();
});

els.thumbBtn.addEventListener('click', () => {
  if (state.rawCaptureCanvas) openEditor();
});

function openEditor() {
  els.editorModal.classList.remove('hidden');
  renderEditor();
}

function renderEditor() {
  const src = state.rawCaptureCanvas;
  if (!src) return;

  const ed = state.editor;
  const frameType = ed.frame;
  const padSide = frameType === 'none' ? 0 : 48;
  const padTop = frameType === 'none' ? 0 : 48;
  const padBottom = frameType === 'specs' ? 140 : frameType === 'none' ? 0 : 72;

  const canvas = els.editorCanvas;
  canvas.width = src.width + padSide * 2;
  canvas.height = src.height + padTop + padBottom;
  const ctx = canvas.getContext('2d');

  // Frame background
  if (frameType === 'white' || frameType === 'specs') ctx.fillStyle = '#ffffff';
  else if (frameType === 'paper') ctx.fillStyle = '#f4efe6';
  else if (frameType === 'black' || frameType === 'negative') ctx.fillStyle = '#0d0d10';
  else ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Apply Look + Adjust filters
  let bri = 100 + ed.brightness;
  let con = 100 + ed.contrast;
  let sat = 100 + ed.saturation;
  let sep = 0;
  let hue = 0;

  if (ed.look === 'cine') { con += 14; sat -= 15; }
  else if (ed.look === 'honey') { bri += 5; sat += 18; sep += 22; }
  else if (ed.look === 'sienna') { con += 10; sep += 35; sat -= 10; }
  else if (ed.look === 'vivid') { con += 12; sat += 35; }
  else if (ed.look === 'mono') { sat = 0; con += 16; }

  if (ed.warmth > 0) sep += ed.warmth * 0.9;
  else if (ed.warmth < 0) hue = ed.warmth * 0.6;

  ctx.save();
  ctx.filter = `brightness(${bri}%) contrast(${con}%) saturate(${sat}%) sepia(${sep}%) hue-rotate(${hue}deg)`;
  ctx.drawImage(src, padSide, padTop);
  ctx.restore();

  // Vignette
  if (ed.vignette > 0) {
    const grad = ctx.createRadialGradient(
      padSide + src.width / 2,
      padTop + src.height / 2,
      src.width * 0.28,
      padSide + src.width / 2,
      padTop + src.height / 2,
      src.width * 0.78
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${ed.vignette / 100})`);
    ctx.fillStyle = grad;
    ctx.fillRect(padSide, padTop, src.width, src.height);
  }

  // Specs text
  if (frameType === 'specs') {
    ctx.fillStyle = '#222222';
    ctx.textAlign = 'center';
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Shot on Framed Web', canvas.width / 2, padTop + src.height + 58);

    ctx.fillStyle = '#666666';
    ctx.font = '500 22px ui-monospace, Menlo, monospace';
    ctx.fillText(
      `${els.telShutter.textContent}  ·  ${els.telIso.textContent}  ·  ${els.telEv.textContent}`,
      canvas.width / 2,
      padTop + src.height + 98
    );
  }

  if (ed.dateStamp) {
    const d = new Date();
    const stamp = `'${String(d.getFullYear()).slice(-2)} ${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getDate()).padStart(2, '0')}`;
    ctx.fillStyle = '#ff9f0a';
    ctx.textAlign = 'right';
    ctx.font = 'bold 28px ui-monospace, Menlo, monospace';
    ctx.fillText(stamp, padSide + src.width - 24, padTop + src.height - 24);
  }
}

// Editor Tab & Control Listeners
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

els.looksRow.addEventListener('click', (e) => {
  const chip = e.target.closest('.preset-chip');
  if (!chip) return;
  els.looksRow.querySelectorAll('.preset-chip').forEach((c) => c.classList.remove('active'));
  chip.classList.add('active');
  state.editor.look = chip.dataset.look;
  renderEditor();
});

els.framesRow.addEventListener('click', (e) => {
  const chip = e.target.closest('.preset-chip');
  if (!chip) return;
  els.framesRow.querySelectorAll('.preset-chip').forEach((c) => c.classList.remove('active'));
  chip.classList.add('active');
  state.editor.frame = chip.dataset.frame;
  renderEditor();
});

[els.adjBrightness, els.adjContrast, els.adjSaturation, els.adjWarmth, els.fxGrain, els.fxVignette].forEach((input) => {
  input.addEventListener('input', () => {
    state.editor.brightness = Number(els.adjBrightness.value);
    state.editor.contrast = Number(els.adjContrast.value);
    state.editor.saturation = Number(els.adjSaturation.value);
    state.editor.warmth = Number(els.adjWarmth.value);
    state.editor.grain = Number(els.fxGrain.value);
    state.editor.vignette = Number(els.fxVignette.value);
    renderEditor();
  });
});

els.dateStampToggle.addEventListener('change', () => {
  state.editor.dateStamp = els.dateStampToggle.checked;
  renderEditor();
});

els.cancelEditorBtn.addEventListener('click', () => {
  els.editorModal.classList.add('hidden');
});

els.resetEditorBtn.addEventListener('click', () => {
  state.editor = {
    look: 'original',
    brightness: 0,
    contrast: 0,
    saturation: 0,
    warmth: 0,
    grain: 0,
    vignette: 0,
    frame: 'specs',
    dateStamp: false
  };
  els.adjBrightness.value = 0;
  els.adjContrast.value = 0;
  els.adjSaturation.value = 0;
  els.adjWarmth.value = 0;
  els.fxGrain.value = 0;
  els.fxVignette.value = 0;
  els.dateStampToggle.checked = false;
  renderEditor();
});

els.saveEditorBtn.addEventListener('click', () => {
  const url = els.editorCanvas.toDataURL('image/jpeg', 0.94);
  const a = document.createElement('a');
  a.href = url;
  a.download = `framed-${Date.now()}.jpg`;
  a.click();
});

// Horizon level via DeviceOrientation
window.addEventListener('deviceorientation', (e) => {
  if (typeof e.gamma !== 'number') return;
  const roll = clamp(e.gamma, -25, 25);
  els.horizonBar.style.transform = `rotate(${-roll}deg)`;
  els.horizonBar.classList.toggle('tilted', Math.abs(roll) > 1.5);
});

layoutViewfinder();
requestAnimationFrame(renderDemoScene);
startCamera();
