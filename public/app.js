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
  smartBoxSvg: document.getElementById('smartBoxSvg'),
  sbHalo: document.getElementById('sbHalo'),
  sbBorder: document.getElementById('sbBorder'),
  sbV1: document.getElementById('sbV1'),
  sbV2: document.getElementById('sbV2'),
  sbH1: document.getElementById('sbH1'),
  sbH2: document.getElementById('sbH2'),
  sbCornerHalo: document.getElementById('sbCornerHalo'),
  sbCorner: document.getElementById('sbCorner'),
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
  isPinching: false,
  framingActive: false,
  manualGuideActive: false,
  guideFrame: { x: 0.22, y: 0.16, w: 0.56, h: 0.56 },
  manualGuideFrame: { x: 0.22, y: 0.16, w: 0.56, h: 0.56 },
  lastSubjectPoint: null,
  balancedFrames: 0,
  isBalanced: false,
  horizonRoll: null,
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
workCanvas.height = 213;
const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });

// Optional native FaceDetector API (non-blocking, gracefully unavailable on iOS Safari)
const faceDetector = typeof window.FaceDetector === 'function'
  ? (() => {
      try {
        return new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
      } catch {
        return null;
      }
    })()
  : null;
let cachedFaces = [];
let cachedFacesAt = 0;
let faceDetectInFlight = false;

// Optional on-device AI object detector (TensorFlow.js COCO-SSD, lazy-loaded, non-blocking)
let aiModel = null;
let aiModelLoading = false;
let aiModelFailed = false;
let cachedAIObjects = [];
let cachedAIAt = 0;
let aiDetectInFlight = false;

function loadExternalScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

function ensureAIModelLoaded() {
  if (aiModel || aiModelLoading || aiModelFailed) return;
  if (typeof document === 'undefined' || !document.head) return;
  aiModelLoading = true;
  Promise.resolve()
    .then(() => (window.tf ? Promise.resolve() : loadExternalScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js')))
    .then(() => (window.cocoSsd ? Promise.resolve() : loadExternalScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js')))
    .then(() => window.cocoSsd.load({ base: 'lite_mobilenet_v2' }))
    .then((model) => {
      aiModel = model;
    })
    .catch(() => {
      aiModelFailed = true;
    })
    .finally(() => {
      aiModelLoading = false;
    });
}

function maybeDetectAIObjectsAsync(W, H) {
  if (!aiModel || aiDetectInFlight) return;
  const now = performance.now();
  if (now - cachedAIAt < 320) return;
  aiDetectInFlight = true;
  aiModel.detect(workCanvas, 5, 0.42)
    .then((preds) => {
      cachedAIObjects = (preds || []).map((p) => {
        const [bx, by, bw, bh] = p.bbox;
        return {
          class: p.class,
          score: p.score,
          x: clamp(bx / W, 0, 1),
          y: clamp(by / H, 0, 1),
          w: clamp(bw / W, 0, 1),
          h: clamp(bh / H, 0, 1)
        };
      });
      cachedAIAt = performance.now();
    })
    .catch(() => {
      cachedAIObjects = [];
      cachedAIAt = performance.now();
    })
    .finally(() => {
      aiDetectInFlight = false;
    });
}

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
  if (state.framingActive || state.manualGuideActive) {
    renderGhostFrame(state.manualGuideActive ? state.manualGuideFrame : state.guideFrame);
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
        width: { ideal: 4096 },
        height: { ideal: 3072 }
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

// MARK: - Centered Manual Zoom & Exact Visible Crop Helper

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Returns the exact rectangle inside (srcW, srcH) visible in the viewfinder
 * accounting for CSS object-fit: cover and centered manual zoom.
 */
function getVisibleCropRect(srcW, srcH, viewAR, zoom) {
  const safeZoom = clamp(zoom || 1, 1, 8);
  const srcAR = srcW / Math.max(1, srcH);
  let coverW;
  let coverH;

  if (srcAR > viewAR) {
    coverH = srcH;
    coverW = srcH * viewAR;
  } else {
    coverW = srcW;
    coverH = srcW / viewAR;
  }

  const w = clamp(coverW / safeZoom, 1, srcW);
  const h = clamp(coverH / safeZoom, 1, srcH);
  const x = (srcW - w) * 0.5;
  const y = (srcH - h) * 0.5;
  return { x, y, w, h };
}

function applyTransform() {
  const mirror = state.facingMode === 'user' && !state.usingDemoScene ? -1 : 1;
  const z = clamp(state.zoom, 1, 8);
  state.zoom = z;

  const transition = state.isPinching ? 'none' : '';
  const tf = `scale(${z * mirror}, ${z})`;
  els.video.style.transition = transition;
  els.demoCanvas.style.transition = transition;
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
    if (Math.abs(state.zoom - Number(closest.dataset.zoom)) >= 0.15) {
      closest.textContent = `${state.zoom.toFixed(1)}×`;
    }
  }
}

// MARK: - Live Screen-Space Composition & Anti-Clipping Engine

const COMPOSITION_LIMITS = {
  // Portrait / face margins in normalized viewfinder coordinates [0, 1]
  faceTopMargin: 0.10,
  faceSideMargin: 0.08,
  faceBottomMargin: 0.08,
  faceMaxArea: 0.28,
  faceMaxWidth: 0.58,
  faceMaxHeight: 0.50,
  faceMinArea: 0.025,
  // Skin-cluster portrait proxy margins
  portraitTopMargin: 0.09,
  portraitSideMargin: 0.07,
  portraitMaxArea: 0.36,
  portraitMaxWidth: 0.66,
  portraitMaxHeight: 0.64,
  portraitMinArea: 0.03,
  // General subject margins
  subjectMargin: 0.06,
  subjectMaxArea: 0.56,
  subjectMaxWidth: 0.80,
  subjectMaxHeight: 0.78,
  subjectMinArea: 0.035,
  // Absolute saliency floor (prevents blank walls/doorways from scoring as subjects)
  minSaliencyPeak: 0.24,
  minSaliencyContrastRatio: 1.38,
  // Hysteresis so balanced glow never flickers
  balancedHoldRequired: 3
};

function sampleVisibleViewfinder() {
  const src = state.usingDemoScene ? els.demoCanvas : els.video;
  const srcW = state.usingDemoScene ? els.demoCanvas.width : els.video.videoWidth;
  const srcH = state.usingDemoScene ? els.demoCanvas.height : els.video.videoHeight;
  if (!srcW || !srcH || (!state.usingDemoScene && els.video.readyState < 2)) {
    return null;
  }

  const viewAR = ASPECT_RATIOS[state.aspectIdx].ratio;
  const W = 160;
  const H = clamp(Math.round(W / viewAR), 120, 288);
  if (workCanvas.width !== W || workCanvas.height !== H) {
    workCanvas.width = W;
    workCanvas.height = H;
  }

  const vis = getVisibleCropRect(srcW, srcH, viewAR, state.zoom);
  const mirror = state.facingMode === 'user' && !state.usingDemoScene;

  workCtx.save();
  if (mirror) {
    workCtx.translate(W, 0);
    workCtx.scale(-1, 1);
  }
  workCtx.drawImage(src, vis.x, vis.y, vis.w, vis.h, 0, 0, W, H);
  workCtx.restore();

  const img = workCtx.getImageData(0, 0, W, H);
  return { data: img.data, W, H, viewAR };
}

function maybeDetectFacesAsync(W, H) {
  if (!faceDetector || faceDetectInFlight) return;
  const now = performance.now();
  if (now - cachedFacesAt < 220) return;
  faceDetectInFlight = true;
  faceDetector.detect(workCanvas)
    .then((faces) => {
      cachedFaces = faces.map((f) => ({
        x: clamp(f.boundingBox.x / W, 0, 1),
        y: clamp(f.boundingBox.y / H, 0, 1),
        w: clamp(f.boundingBox.width / W, 0, 1),
        h: clamp(f.boundingBox.height / H, 0, 1)
      }));
      cachedFacesAt = performance.now();
    })
    .catch(() => {
      cachedFaces = [];
      cachedFacesAt = performance.now();
    })
    .finally(() => {
      faceDetectInFlight = false;
    });
}

function isSkinPixel(r, g, b) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 42 || y > 240) return false;
  // Require real warm chroma separation so beige/gray indoor walls do not trigger
  if (r - b < 22 || r < g + 8) return false;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb >= 80 && cb <= 125 && cr >= 135 && cr <= 170;
}

function findLargestConnectedComponent(active, cols, rows, weights) {
  const visited = new Uint8Array(cols * rows);
  let best = null;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const start = r * cols + c;
      if (!active[start] || visited[start]) continue;

      const queue = [start];
      visited[start] = 1;
      let minC = c;
      let maxC = c;
      let minR = r;
      let maxR = r;
      let cells = 0;
      let totalWeight = 0;
      let sumCX = 0;
      let sumCY = 0;

      while (queue.length > 0) {
        const idx = queue.pop();
        const cr = Math.floor(idx / cols);
        const cc = idx % cols;
        const w = weights[idx] || 1;

        cells += 1;
        totalWeight += w;
        sumCX += (cc + 0.5) * w;
        sumCY += (cr + 0.5) * w;

        if (cc < minC) minC = cc;
        if (cc > maxC) maxC = cc;
        if (cr < minR) minR = cr;
        if (cr > maxR) maxR = cr;

        const neighbors = [
          cr > 0 ? idx - cols : -1,
          cr < rows - 1 ? idx + cols : -1,
          cc > 0 ? idx - 1 : -1,
          cc < cols - 1 ? idx + 1 : -1
        ];
        for (let i = 0; i < neighbors.length; i += 1) {
          const n = neighbors[i];
          if (n >= 0 && active[n] && !visited[n]) {
            visited[n] = 1;
            queue.push(n);
          }
        }
      }

      if (!best || totalWeight > best.totalWeight) {
        best = {
          minC,
          maxC,
          minR,
          maxR,
          cells,
          totalWeight,
          centroidX: (sumCX / Math.max(0.0001, totalWeight)) / cols,
          centroidY: (sumCY / Math.max(0.0001, totalWeight)) / rows,
          rect: {
            x: minC / cols,
            y: minR / rows,
            w: (maxC - minC + 1) / cols,
            h: (maxR - minR + 1) / rows
          }
        };
      }
    }
  }
  return best;
}

function getAnchorPoints(useGolden) {
  const r = useGolden ? 0.382 : 1 / 3;
  const r2 = 1 - r;
  return [
    { x: r, y: r },
    { x: r2, y: r },
    { x: r, y: r2 },
    { x: r2, y: r2 }
  ];
}

function computeSuggestedGhostFrame(subject, useGolden) {
  const r = useGolden ? 0.382 : 1 / 3;
  const marginX = 0.085;
  const marginY = 0.085;

  // Calm default breathing frame when scanning an open scene
  if (!subject) {
    const w = 0.56;
    const h = 0.54;
    return { x: (1 - w) * 0.5, y: (1 - h) * 0.46, w, h };
  }

  let anchor;
  let targetW;
  let targetH;

  if (subject.kind === 'portrait') {
    const cx = subject.centroidX;
    // Balanced upper-third center or left/right golden/thirds line for portraits
    if (Math.abs(cx - 0.5) <= 0.13) {
      anchor = { x: 0.5, y: r * 1.12 };
    } else {
      anchor = { x: cx < 0.5 ? r : 1 - r, y: r * 1.10 };
    }
    targetW = clamp(subject.rect.w * 1.24, 0.32, 0.56);
    targetH = clamp(subject.rect.h * 1.28, 0.30, 0.56);
  } else {
    const anchors = getAnchorPoints(useGolden);
    const sx = subject.centroidX;
    const sy = subject.centroidY;

    if (subject.rect.w > 0.44 && Math.abs(sx - 0.5) < 0.14) {
      anchor = { x: 0.5, y: Math.abs(sy - 0.5) < 0.12 ? 0.5 : (sy < 0.5 ? r : 1 - r) };
    } else {
      let best = anchors[0];
      let bestDist = Infinity;
      for (const a of anchors) {
        const d = Math.hypot(a.x - sx, a.y - sy);
        if (d < bestDist) {
          bestDist = d;
          best = a;
        }
      }
      anchor = best;
    }
    targetW = clamp(subject.rect.w * 1.16, 0.28, 0.64);
    targetH = clamp(subject.rect.h * 1.16, 0.26, 0.62);
  }

  const x = clamp(anchor.x - targetW * 0.5, marginX, 1 - marginX - targetW);
  const y = clamp(anchor.y - targetH * 0.5, marginY, 1 - marginY - targetH);
  return { x, y, w: targetW, h: targetH };
}

function findBestCompositionWindow(salScores, cellEdge, cellL, cols, rows, useGolden) {
  const r1 = useGolden ? 0.382 : 1 / 3;
  const r2 = 1 - r1;
  const powerPts = [
    [r1, r1], [r2, r1],
    [r1, r2], [r2, r2]
  ];

  // Candidate window sizes relative to live viewfinder (never zooms, purely guides!)
  const scales = [0.46, 0.60, 0.74];
  let best = null;

  for (let si = 0; si < scales.length; si += 1) {
    const s = scales[si];
    const winW = Math.max(5, Math.round(cols * s));
    const winH = Math.max(5, Math.round(rows * s));
    const stepC = 2;
    const stepR = 2;

    for (let r0 = 0; r0 <= rows - winH; r0 += stepR) {
      for (let c0 = 0; c0 <= cols - winW; c0 += stepC) {
        let salIn = 0;
        let salWeightedX = 0;
        let salWeightedY = 0;
        let borderSal = 0;
        let borderCnt = 0;
        let clippedBright = 0;
        let clippedDark = 0;
        let edgeIn = 0;
        const total = winW * winH;

        for (let r = r0; r < r0 + winH; r += 1) {
          const onRowEdge = (r === r0 || r === r0 + winH - 1);
          for (let c = c0; c < c0 + winW; c += 1) {
            const idx = r * cols + c;
            const sv = salScores[idx];
            const lv = cellL[idx];
            const ev = cellEdge[idx];

            salIn += sv;
            edgeIn += ev;
            if (sv > 0.14) {
              const rx = (c - c0 + 0.5) / winW;
              const ry = (r - r0 + 0.5) / winH;
              salWeightedX += rx * sv;
              salWeightedY += ry * sv;
            }
            if (lv > 0.95) clippedBright += 1;
            else if (lv < 0.05) clippedDark += 1;

            if (onRowEdge || c === c0 || c === c0 + winW - 1) {
              borderSal += sv;
              borderCnt += 1;
            }
          }
        }

        const meanSal = salIn / total;
        const meanBorder = borderSal / Math.max(1, borderCnt);
        const clipPenalty = (clippedBright + clippedDark) / total;

        // Saliency center inside candidate frame -> distance to nearest Thirds / Golden point
        const cx = salIn > 0.01 ? (salWeightedX / salIn) : 0.5;
        const cy = salIn > 0.01 ? (salWeightedY / salIn) : 0.5;
        let minPowerDist = 1;
        for (let pi = 0; pi < powerPts.length; pi += 1) {
          const d = Math.hypot(cx - powerPts[pi][0], cy - powerPts[pi][1]);
          if (d < minPowerDist) minPowerDist = d;
        }
        const thirdsScore = clamp(1 - minPowerDist / 0.42, 0, 1);

        // Reward clean breathing room (avoid slicing right across the main subject's edges)
        const cleanBorder = clamp(1 - (meanBorder / Math.max(0.05, meanSal * 1.45)), 0, 1);
        // Reward gentle negative space (not 100% noisy clutter everywhere)
        const calmSpace = clamp(1 - (edgeIn / total) / 0.18, 0, 1);
        // Slight preference for balanced mid-size framing window
        const sizePref = si === 1 ? 1.0 : (si === 0 ? 0.96 : 0.92);

        const score = (
          meanSal * 1.55 +
          thirdsScore * 0.30 +
          cleanBorder * 0.24 +
          calmSpace * 0.12 -
          clipPenalty * 0.45
        ) * sizePref;

        if (!best || score > best.score) {
          best = {
            score,
            meanSal,
            thirdsScore,
            cleanBorder,
            rect: {
              x: c0 / cols,
              y: r0 / rows,
              w: winW / cols,
              h: winH / rows
            },
            subjectPoint: {
              x: clamp((c0 + cx * winW) / cols, 0.05, 0.95),
              y: clamp((r0 + cy * winH) / rows, 0.05, 0.95)
            }
          };
        }
      }
    }
  }

  return best;
}

function analyzeComposition() {
  const sample = sampleVisibleViewfinder();
  if (!sample) return null;
  const { data, W, H, viewAR } = sample;
  const totalPixels = W * H;

  maybeDetectFacesAsync(W, H);
  maybeDetectAIObjectsAsync(W, H);

  const luma = new Float32Array(totalPixels);
  const skinMask = new Uint8Array(totalPixels);
  let sumL = 0;
  let highlights = 0;
  let shadows = 0;
  let skinPixelsTotal = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const l = (0.2126 * r + 0.5872 * g + 0.0722 * b) / 255;
    luma[p] = l;
    sumL += l;
    if (l > 0.96) highlights += 1;
    else if (l < 0.04) shadows += 1;
    if (isSkinPixel(r, g, b)) {
      skinMask[p] = 1;
      skinPixelsTotal += 1;
    }
  }

  const avgL = sumL / totalPixels;
  const hiRatio = highlights / totalPixels;
  const shRatio = shadows / totalPixels;
  const isUnderExposed = avgL < 0.16 || shRatio > 0.52;
  const isOverExposed = avgL > 0.86 || hiRatio > 0.26;

  // Keep existing live telemetry readout accurate
  els.telShutter.textContent = `1/${clamp(Math.round(avgL * 1200), 30, 4000)}`;
  els.telIso.textContent = `ISO ${clamp(Math.round(50 / Math.max(0.12, avgL)), 25, 1600)}`;

  // Edge-strip skin + detail check to catch extreme close-ups clipped across eyes/nose/cheeks
  const topBand = Math.max(3, Math.round(H * 0.07));
  const botStart = H - topBand;
  const sideBand = Math.max(3, Math.round(W * 0.06));
  const rightStart = W - sideBand;

  let topSkin = 0; let topCnt = 0; let topSkinEdge = 0;
  let botSkin = 0; let botCnt = 0; let botSkinEdge = 0;
  let leftSkin = 0; let leftCnt = 0; let leftSkinEdge = 0;
  let rightSkin = 0; let rightCnt = 0; let rightSkinEdge = 0;
  let skinEdgeSum = 0;
  let skinLumaSum = 0;

  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const idx = y * W + x;
      const isSkin = skinMask[idx];
      let g = 0;
      if (isSkin) {
        skinLumaSum += luma[idx];
        if (x > 0 && y > 0) {
          g = Math.abs(luma[idx] - luma[idx - 1]) + Math.abs(luma[idx] - luma[idx - W]);
          skinEdgeSum += g;
        }
      }
      if (y < topBand) { topCnt += 1; topSkin += isSkin; topSkinEdge += g; }
      if (y >= botStart) { botCnt += 1; botSkin += isSkin; botSkinEdge += g; }
      if (x < sideBand) { leftCnt += 1; leftSkin += isSkin; leftSkinEdge += g; }
      if (x >= rightStart) { rightCnt += 1; rightSkin += isSkin; rightSkinEdge += g; }
    }
  }

  // Count dark eye/brow/mouth feature pixels inside the skin region (at any zoom scale, handles wide eyes/lips!)
  const frameSkinRatio = skinPixelsTotal / totalPixels;
  const meanSkinLuma = skinPixelsTotal > 0 ? skinLumaSum / skinPixelsTotal : 0.5;
  let faceFeaturePixels = 0;
  if (frameSkinRatio > 0.25) {
    const rOuter = 12;
    for (let y = 0; y < H; y += 2) {
      const rowOff = y * W;
      for (let x = 0; x < W; x += 2) {
        const idx = rowOff + x;
        if (skinMask[idx]) continue;
        if (luma[idx] >= meanSkinLuma - 0.18) continue;
        let skinHits = 0;
        if (x >= rOuter && skinMask[idx - rOuter]) skinHits += 1;
        if (x + rOuter < W && skinMask[idx + rOuter]) skinHits += 1;
        if (y >= rOuter && skinMask[idx - rOuter * W]) skinHits += 1;
        if (y + rOuter < H && skinMask[idx + rOuter * W]) skinHits += 1;
        if (skinHits >= 2) faceFeaturePixels += 1;
      }
    }
  }
  const faceFeatureRatio = faceFeaturePixels / Math.max(1, totalPixels / 4);
  const skinEdgeMean = skinPixelsTotal > 0 ? skinEdgeSum / skinPixelsTotal : 0;
  const topSkinRatio = topSkin / Math.max(1, topCnt);
  const botSkinRatio = botSkin / Math.max(1, botCnt);
  const leftSkinRatio = leftSkin / Math.max(1, leftCnt);
  const rightSkinRatio = rightSkin / Math.max(1, rightCnt);

  const topBleed = topSkinRatio > 0.36 && (topSkinEdge / Math.max(1, topSkin)) > 0.045;
  const botBleed = botSkinRatio > 0.44 && (botSkinEdge / Math.max(1, botSkin)) > 0.048;
  const leftBleed = leftSkinRatio > 0.36 && (leftSkinEdge / Math.max(1, leftSkin)) > 0.045;
  const rightBleed = rightSkinRatio > 0.36 && (rightSkinEdge / Math.max(1, rightSkin)) > 0.045;

  // Only flag close-up face clipping when real dark eye/brow/mouth features sit inside edge-touching skin
  const severeFaceEdgeBleed =
    faceFeatureRatio >= 0.012 && (
      (frameSkinRatio > 0.42 && skinEdgeMean > 0.036) ||
      (frameSkinRatio > 0.24 && (topBleed || botBleed || leftBleed || rightBleed))
    );

  // Build square-ish analysis grid (outer ring forms background model)
  const cols = 18;
  const rows = clamp(Math.round(cols / viewAR), 14, 32);
  const bw = W / cols;
  const bh = H / rows;
  const cellCount = cols * rows;

  const cellR = new Float32Array(cellCount);
  const cellG = new Float32Array(cellCount);
  const cellB = new Float32Array(cellCount);
  const cellL = new Float32Array(cellCount);
  const cellEdge = new Float32Array(cellCount);
  const cellSkin = new Float32Array(cellCount);
  const cellLVar = new Float32Array(cellCount);

  let bgR = 0; let bgG = 0; let bgB = 0; let bgL = 0; let bgCnt = 0;

  for (let r = 0; r < rows; r += 1) {
    const y0 = Math.floor(r * bh);
    const y1 = Math.min(H, Math.floor((r + 1) * bh));
    for (let c = 0; c < cols; c += 1) {
      const x0 = Math.floor(c * bw);
      const x1 = Math.min(W, Math.floor((c + 1) * bw));

      let sR = 0; let sG = 0; let sB = 0; let sL = 0; let sL2 = 0;
      let sE = 0; let sSkin = 0; let cnt = 0;

      for (let y = y0; y < y1; y += 1) {
        const rowOff = y * W;
        for (let x = x0; x < x1; x += 1) {
          const p = rowOff + x;
          const off = p * 4;
          const l = luma[p];
          sR += data[off] / 255;
          sG += data[off + 1] / 255;
          sB += data[off + 2] / 255;
          sL += l;
          sL2 += l * l;
          sSkin += skinMask[p];
          if (x > 0 && y > 0) {
            sE += Math.abs(l - luma[p - 1]) + Math.abs(l - luma[p - W]);
          }
          cnt += 1;
        }
      }

      if (cnt === 0) continue;
      const idx = r * cols + c;
      const mL = sL / cnt;
      cellR[idx] = sR / cnt;
      cellG[idx] = sG / cnt;
      cellB[idx] = sB / cnt;
      cellL[idx] = mL;
      cellLVar[idx] = Math.max(0, sL2 / cnt - mL * mL);
      cellEdge[idx] = sE / cnt;
      cellSkin[idx] = sSkin / cnt;

      if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
        bgR += cellR[idx];
        bgG += cellG[idx];
        bgB += cellB[idx];
        bgL += mL;
        bgCnt += 1;
      }
    }
  }

  bgR /= Math.max(1, bgCnt);
  bgG /= Math.max(1, bgCnt);
  bgB /= Math.max(1, bgCnt);
  bgL /= Math.max(1, bgCnt);

  // Check native FaceDetector results first, then on-device COCO-SSD AI objects, then portrait skin cluster
  const freshNativeFaces = (performance.now() - cachedFacesAt < 600) ? cachedFaces : [];
  const freshAIObjects = (performance.now() - cachedAIAt < 900) ? cachedAIObjects : [];
  const aiPeople = freshAIObjects.filter((o) => o.class === 'person' && o.score >= 0.48);
  const aiPrimaryObj = freshAIObjects
    .filter((o) => o.score >= 0.50 && o.w * o.h >= 0.035 && o.w * o.h <= 0.72)
    .sort((a, b) => {
      const aBoost = a.class === 'person' ? 1.45 : 1.0;
      const bBoost = b.class === 'person' ? 1.45 : 1.0;
      return (b.score * bBoost * Math.sqrt(b.w * b.h)) - (a.score * aBoost * Math.sqrt(a.w * a.h));
    })[0] || null;

  let subject = null;
  let aiLabelHint = null;
  let isClipped = severeFaceEdgeBleed;
  let isOverCropped = severeFaceEdgeBleed;
  let isTooSmall = false;

  if (freshNativeFaces.length > 0) {
    // Primary face = largest detected face
    const primary = freshNativeFaces.reduce((a, b) => (a.w * a.h >= b.w * b.h ? a : b));
    const area = primary.w * primary.h;
    const headTop = primary.y - primary.h * 0.28;

    subject = {
      kind: 'portrait',
      rect: primary,
      centroidX: primary.x + primary.w * 0.5,
      centroidY: primary.y + primary.h * 0.48,
      confidence: 0.95
    };
    aiLabelHint = 'Portrait';

    if (
      primary.x < COMPOSITION_LIMITS.faceSideMargin ||
      primary.x + primary.w > 1 - COMPOSITION_LIMITS.faceSideMargin ||
      primary.y < COMPOSITION_LIMITS.faceTopMargin ||
      primary.y + primary.h > 1 - COMPOSITION_LIMITS.faceBottomMargin ||
      headTop < 0.025
    ) {
      isClipped = true;
    }

    for (const f of freshNativeFaces) {
      if (f.x < 0.03 || f.x + f.w > 0.97 || f.y < 0.03 || f.y + f.h > 0.97) {
        isClipped = true;
      }
    }

    if (
      area > COMPOSITION_LIMITS.faceMaxArea ||
      primary.w > COMPOSITION_LIMITS.faceMaxWidth ||
      primary.h > COMPOSITION_LIMITS.faceMaxHeight
    ) {
      isOverCropped = true;
    }
    if (area < COMPOSITION_LIMITS.faceMinArea) {
      isTooSmall = true;
    }
  } else if (aiPrimaryObj) {
    const area = aiPrimaryObj.w * aiPrimaryObj.h;
    const isPerson = aiPrimaryObj.class === 'person';
    subject = {
      kind: isPerson ? 'portrait' : 'subject',
      rect: { x: aiPrimaryObj.x, y: aiPrimaryObj.y, w: aiPrimaryObj.w, h: aiPrimaryObj.h },
      centroidX: aiPrimaryObj.x + aiPrimaryObj.w * 0.5,
      centroidY: aiPrimaryObj.y + aiPrimaryObj.h * (isPerson ? 0.38 : 0.5),
      confidence: aiPrimaryObj.score
    };
    aiLabelHint = aiPrimaryObj.class.charAt(0).toUpperCase() + aiPrimaryObj.class.slice(1);

    // Only flag clipping when a high-confidence AI person/object is truly cut off at the border
    const checkClip = aiPrimaryObj.score >= 0.58;
    if (checkClip) {
      if (isPerson) {
        if (aiPrimaryObj.y < 0.025 || aiPrimaryObj.x < 0.02 || aiPrimaryObj.x + aiPrimaryObj.w > 0.98) {
          isClipped = true;
        }
      } else if (
        aiPrimaryObj.x < 0.015 ||
        aiPrimaryObj.x + aiPrimaryObj.w > 0.985 ||
        aiPrimaryObj.y < 0.015 ||
        aiPrimaryObj.y + aiPrimaryObj.h > 0.985
      ) {
        isClipped = true;
      }
    }

    if (aiPeople.some((p) => p.score >= 0.60 && (p.y < 0.02 || p.x < 0.015 || p.x + p.w > 0.985))) {
      isClipped = true;
    }

    if (area > (isPerson ? 0.62 : 0.68)) {
      isOverCropped = true;
    }
    if (area < 0.04) {
      isTooSmall = true;
    }
  } else {
    // Signal 2: Compact high-contrast YCbCr skin-cluster portrait detection (rejects beige walls, wood & ISO noise)
    const skinActive = new Uint8Array(cellCount);
    const skinWeights = new Float32Array(cellCount);
    for (let i = 0; i < cellCount; i += 1) {
      const bgDist = Math.hypot(cellR[i] - bgR, cellG[i] - bgG, cellB[i] - bgB);
      const isDistinctFromWall = severeFaceEdgeBleed || bgDist >= 0.12;
      if (cellSkin[i] >= 0.48 && cellEdge[i] >= 0.032 && cellLVar[i] >= 0.004 && isDistinctFromWall) {
        skinActive[i] = 1;
        skinWeights[i] = cellSkin[i] * (0.5 + cellEdge[i] * 8);
      }
    }
    const skinComp = findLargestConnectedComponent(skinActive, cols, rows, skinWeights);
    if (skinComp && skinComp.cells >= 6) {
      const r = skinComp.rect;
      const area = r.w * r.h;
      const aspect = r.w / Math.max(0.01, r.h);
      if (aspect >= 0.45 && aspect <= 1.85 && area >= 0.03 && (area <= 0.48 || severeFaceEdgeBleed)) {
        // Confirm real facial feature variance inside cluster (not just textured wood/drywall)
        let darkCells = 0;
        let clusterCells = 0;
        for (let cr = skinComp.minR; cr <= skinComp.maxR; cr += 1) {
          for (let cc = skinComp.minC; cc <= skinComp.maxC; cc += 1) {
            const idx = cr * cols + cc;
            clusterCells += 1;
            if (cellLVar[idx] >= 0.012) darkCells += 1;
          }
        }
        const hasFacialContrast = severeFaceEdgeBleed || darkCells >= Math.max(1, Math.floor(clusterCells * 0.10));

        if (hasFacialContrast) {
          subject = {
            kind: 'portrait',
            rect: r,
            centroidX: skinComp.centroidX,
            centroidY: skinComp.centroidY,
            confidence: clamp(skinComp.totalWeight / 8, 0.48, 0.90)
          };

          const touchesTop = r.y < 0.045;
          const touchesLeft = r.x < 0.04;
          const touchesRight = r.x + r.w > 0.96;
          const compactBottomClip = (r.y + r.h > 0.955) && r.h <= 0.56 && botSkinRatio > 0.36;

          if (touchesTop || touchesLeft || touchesRight || compactBottomClip) {
            isClipped = true;
          }
          if (
            area > COMPOSITION_LIMITS.portraitMaxArea ||
            r.w > COMPOSITION_LIMITS.portraitMaxWidth ||
            r.h > COMPOSITION_LIMITS.portraitMaxHeight
          ) {
            isOverCropped = true;
          }
          if (area < COMPOSITION_LIMITS.portraitMinArea) {
            isTooSmall = true;
          }
        }
      }
    }
  }

  // Signal 3: General saliency map + sliding-window aesthetic best-shot finder
  const salScores = new Float32Array(cellCount);
  let salPeak = 0;
  let salSum = 0;
  for (let i = 0; i < cellCount; i += 1) {
    const colorDiff = Math.hypot(cellR[i] - bgR, cellG[i] - bgG, cellB[i] - bgB);
    const lumaDiff = Math.abs(cellL[i] - bgL);
    const edgeScore = clamp(cellEdge[i] / 0.18, 0, 1);
    const s = colorDiff * 0.46 + lumaDiff * 0.26 + edgeScore * 0.28;
    salScores[i] = s;
    salSum += s;
    if (s > salPeak) salPeak = s;
  }
  const salMean = salSum / cellCount;
  const useGolden = GRIDS[state.gridIdx] === 'Golden';
  const hasRealContrast =
    salPeak >= COMPOSITION_LIMITS.minSaliencyPeak &&
    salPeak >= salMean * COMPOSITION_LIMITS.minSaliencyContrastRatio;

  let bestWindow = null;
  if (!subject && hasRealContrast) {
    bestWindow = findBestCompositionWindow(salScores, cellEdge, cellL, cols, rows, useGolden);

    const salActive = new Uint8Array(cellCount);
    const thresh = Math.max(COMPOSITION_LIMITS.minSaliencyPeak * 0.72, salPeak * 0.60);
    for (let i = 0; i < cellCount; i += 1) {
      if (salScores[i] >= thresh) salActive[i] = 1;
    }
    const comp = findLargestConnectedComponent(salActive, cols, rows, salScores);
    if (comp && comp.cells >= 3) {
      const r = comp.rect;
      const area = r.w * r.h;
      subject = {
        kind: 'subject',
        rect: r,
        centroidX: comp.centroidX,
        centroidY: comp.centroidY,
        confidence: clamp((salPeak - salMean) / 0.30, 0.38, 0.92)
      };

      // Do NOT trigger false "Edges tight" on wide outdoor scenery (houses, trees, sky, window frames).
      // Edge clipping on non-AI saliency regions is reserved strictly for faces/portraits (Signal 1 & 2)
      // or high-confidence AI objects detected by COCO-SSD above.
      if (area < COMPOSITION_LIMITS.subjectMinArea) {
        isTooSmall = true;
      }
    } else if (bestWindow) {
      subject = {
        kind: 'scene',
        rect: bestWindow.rect,
        centroidX: bestWindow.subjectPoint.x,
        centroidY: bestWindow.subjectPoint.y,
        confidence: clamp(bestWindow.meanSal / 0.25, 0.35, 0.85)
      };
    }
  }

  // Negative-space calmness around the subject
  let bgEdgeSum = 0;
  let bgEdgeCnt = 0;
  if (subject) {
    const sr = subject.rect;
    for (let r = 0; r < rows; r += 1) {
      const cy = (r + 0.5) / rows;
      for (let c = 0; c < cols; c += 1) {
        const cx = (c + 0.5) / cols;
        const inside = cx >= sr.x && cx <= sr.x + sr.w && cy >= sr.y && cy <= sr.y + sr.h;
        if (!inside) {
          bgEdgeSum += cellEdge[r * cols + c];
          bgEdgeCnt += 1;
        }
      }
    }
  }
  const negativeSpaceCalmness = bgEdgeCnt > 0 ? clamp(1 - (bgEdgeSum / bgEdgeCnt) / 0.16, 0, 1) : 0.5;

  let targetRect;
  if (state.manualGuideActive) {
    targetRect = state.manualGuideFrame;
  } else if (subject && subject.kind === 'portrait') {
    targetRect = computeSuggestedGhostFrame(subject, useGolden);
  } else if (bestWindow) {
    targetRect = bestWindow.rect;
  } else {
    targetRect = computeSuggestedGhostFrame(subject, useGolden);
  }

  // Evaluate alignment & balance score in live viewfinder space
  let alignmentDist = 1;
  let fitScore = 0;
  let compositionScore = 0;

  if (subject) {
    const targetCX = targetRect.x + targetRect.w * 0.5;
    const targetCY = targetRect.y + targetRect.h * 0.5;
    alignmentDist = Math.hypot(subject.centroidX - targetCX, subject.centroidY - targetCY);

    const alignQuality = bestWindow && subject.kind !== 'portrait'
      ? Math.max(bestWindow.thirdsScore, clamp(1 - alignmentDist / 0.30, 0, 1))
      : clamp(1 - alignmentDist / 0.28, 0, 1);

    const ix0 = Math.max(subject.rect.x, targetRect.x);
    const iy0 = Math.max(subject.rect.y, targetRect.y);
    const ix1 = Math.min(subject.rect.x + subject.rect.w, targetRect.x + targetRect.w);
    const iy1 = Math.min(subject.rect.y + subject.rect.h, targetRect.y + targetRect.h);
    const interArea = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
    const subjArea = Math.max(0.0001, subject.rect.w * subject.rect.h);
    fitScore = clamp(interArea / subjArea, 0, 1);

    const exposureQuality = (isUnderExposed || isOverExposed) ? 0.25 : 1.0;
    const horizonQuality = (state.horizonRoll === null || Math.abs(state.horizonRoll) <= 4.5) ? 1.0 : 0.65;

    compositionScore =
      alignQuality * 0.42 +
      fitScore * 0.23 +
      negativeSpaceCalmness * 0.15 +
      exposureQuality * 0.12 +
      horizonQuality * 0.08;
  }

  const alignedOk = bestWindow && subject && subject.kind !== 'portrait'
    ? (bestWindow.thirdsScore >= 0.55 || alignmentDist <= 0.18)
    : (alignmentDist <= 0.115);

  const meetsBalance = Boolean(
    subject &&
    subject.confidence >= 0.38 &&
    !isClipped &&
    !isOverCropped &&
    !isTooSmall &&
    !isUnderExposed &&
    !isOverExposed &&
    alignedOk &&
    fitScore >= 0.68 &&
    compositionScore >= 0.74
  );

  // Subtle status label (zero numeric scores, zero bossy directional commands)
  let label;
  let tone = 'neutral'; // neutral | warn | balanced
  if (!subject) {
    if (severeFaceEdgeBleed) {
      label = 'Edges tight';
      tone = 'warn';
    } else if (isUnderExposed) {
      label = 'Light too low';
      tone = 'warn';
    } else if (isOverExposed) {
      label = 'Highlights bright';
      tone = 'warn';
    } else {
      label = 'Scanning scene';
      tone = 'neutral';
    }
  } else if (isClipped) {
    label = 'Edges tight';
    tone = 'warn';
  } else if (isOverCropped) {
    label = 'Frame feels tight';
    tone = 'warn';
  } else if (isTooSmall) {
    label = 'Subject distant';
    tone = 'warn';
  } else if (isUnderExposed) {
    label = 'Light too low';
    tone = 'warn';
  } else if (isOverExposed) {
    label = 'Highlights bright';
    tone = 'warn';
  } else if (meetsBalance) {
    label = aiLabelHint ? `${aiLabelHint} · Balanced` : 'Balanced';
    tone = 'balanced';
  } else if (aiLabelHint) {
    label = `${aiLabelHint} · ${useGolden ? 'Golden' : 'Thirds'}`;
    tone = 'neutral';
  } else {
    label = useGolden ? 'Golden guide' : 'Rule of thirds';
    tone = 'neutral';
  }

  return {
    subject,
    targetRect,
    isClipped,
    isOverCropped,
    isTooSmall,
    meetsBalance,
    label,
    tone
  };
}

function renderGhostFrame(rect, visualState = 'neutral') {
  const vf = els.viewfinder.getBoundingClientRect();
  if (!vf.width || !vf.height) return;
  const pxW = Math.max(40, Math.round(rect.w * vf.width));
  const pxH = Math.max(40, Math.round(rect.h * vf.height));
  els.smartBox.style.left = `${Math.round(rect.x * vf.width)}px`;
  els.smartBox.style.top = `${Math.round(rect.y * vf.height)}px`;
  els.smartBox.style.width = `${pxW}px`;
  els.smartBox.style.height = `${pxH}px`;
  els.smartBox.classList.toggle('manual', state.manualGuideActive);
  els.smartBox.classList.toggle('balanced', visualState === 'balanced');
  els.smartBox.classList.toggle('muted', visualState === 'warn');

  // Update inline SVG geometry in exact CSS pixels so corners & stroke never distort on iOS Safari
  if (els.smartBoxSvg && els.sbCorner) {
    const pad = 1.5;
    const rad = Math.min(12, pxW * 0.14, pxH * 0.14);
    const arm = Math.min(24, Math.max(12, Math.min(pxW, pxH) * 0.20));
    const x0 = pad;
    const y0 = pad;
    const x1 = pxW - pad;
    const y1 = pxH - pad;
    const d = [
      `M ${x0} ${y0 + arm} L ${x0} ${y0 + rad} Q ${x0} ${y0} ${x0 + rad} ${y0} L ${x0 + arm} ${y0}`,
      `M ${x1 - arm} ${y0} L ${x1 - rad} ${y0} Q ${x1} ${y0} ${x1} ${y0 + rad} L ${x1} ${y0 + arm}`,
      `M ${x1} ${y1 - arm} L ${x1} ${y1 - rad} Q ${x1} ${y1} ${x1 - rad} ${y1} L ${x1 - arm} ${y1}`,
      `M ${x0 + arm} ${y1} L ${x0 + rad} ${y1} Q ${x0} ${y1} ${x0} ${y1 - rad} L ${x0} ${y1 - arm}`
    ].join(' ');

    els.smartBoxSvg.setAttribute('viewBox', `0 0 ${pxW} ${pxH}`);
    els.smartBoxSvg.setAttribute('width', String(pxW));
    els.smartBoxSvg.setAttribute('height', String(pxH));
    for (const rEl of [els.sbHalo, els.sbBorder]) {
      if (!rEl) continue;
      rEl.setAttribute('x', String(x0));
      rEl.setAttribute('y', String(y0));
      rEl.setAttribute('width', String(Math.max(1, pxW - pad * 2)));
      rEl.setAttribute('height', String(Math.max(1, pxH - pad * 2)));
      rEl.setAttribute('rx', String(rad));
      rEl.setAttribute('ry', String(rad));
    }
    const split = GRIDS[state.gridIdx] === 'Golden' ? 0.382 : 1 / 3;
    if (els.sbV1) {
      const vx1 = (pxW * split).toFixed(1);
      const vx2 = (pxW * (1 - split)).toFixed(1);
      const hy1 = (pxH * split).toFixed(1);
      const hy2 = (pxH * (1 - split)).toFixed(1);
      els.sbV1.setAttribute('x1', vx1); els.sbV1.setAttribute('x2', vx1);
      els.sbV1.setAttribute('y1', String(pad)); els.sbV1.setAttribute('y2', String(y1));
      els.sbV2.setAttribute('x1', vx2); els.sbV2.setAttribute('x2', vx2);
      els.sbV2.setAttribute('y1', String(pad)); els.sbV2.setAttribute('y2', String(y1));
      els.sbH1.setAttribute('y1', hy1); els.sbH1.setAttribute('y2', hy1);
      els.sbH1.setAttribute('x1', String(pad)); els.sbH1.setAttribute('x2', String(x1));
      els.sbH2.setAttribute('y1', hy2); els.sbH2.setAttribute('y2', hy2);
      els.sbH2.setAttribute('x1', String(pad)); els.sbH2.setAttribute('x2', String(x1));
    }
    els.sbCornerHalo.setAttribute('d', d);
    els.sbCorner.setAttribute('d', d);
  }
}

function renderSubjectMarker(subject, visualState) {
  if (!subject) {
    els.scanReticle.classList.add('hidden');
    return;
  }
  const vf = els.viewfinder.getBoundingClientRect();
  if (!vf.width || !vf.height) return;
  els.scanReticle.classList.remove('hidden');
  els.scanReticle.style.left = `${subject.centroidX * vf.width}px`;
  els.scanReticle.style.top = `${subject.centroidY * vf.height}px`;
  els.scanReticle.classList.toggle('perfect', visualState === 'balanced');
  els.scanReticle.classList.toggle('clipped', visualState === 'warn');
}

function resetFramingUI() {
  state.balancedFrames = 0;
  state.isBalanced = false;
  state.lastSubjectPoint = null;
  els.smartBox.classList.add('hidden');
  els.smartBox.classList.remove('balanced', 'muted', 'manual');
  els.scanReticle.classList.add('hidden');
  els.centerCrosshair.classList.add('hidden');
  els.drawLayer.classList.add('hidden');
  els.scanCoachPill.classList.add('hidden');
  els.scanCoachPill.classList.remove('perfect', 'warn');
  els.shutterBtn.classList.remove('ready');
  els.smartFrameIcon.textContent = '✨';
  els.frameCoachText.textContent = 'Tap Find Shot for composition guide';
  els.frameCoachText.className = 'frame-coach-text';
}

function runCompositionTick() {
  if (!state.framingActive && !state.manualGuideActive) return;

  const result = analyzeComposition();
  if (!result) return;

  // Hysteresis so balanced glow never flickers on borderline frames
  if (result.meetsBalance) {
    state.balancedFrames = Math.min(10, state.balancedFrames + 1);
  } else {
    state.balancedFrames = 0;
  }
  const nowBalanced = state.balancedFrames >= COMPOSITION_LIMITS.balancedHoldRequired;
  const visualState = nowBalanced ? 'balanced' : result.tone;

  if (nowBalanced && !state.isBalanced && navigator.vibrate) {
    navigator.vibrate(10);
  }
  state.isBalanced = nowBalanced;

  // Smoothly interpolate ghost frame directly in live screen space (never drifts off-screen!)
  if (!state.manualGuideActive) {
    const snapAlpha = nowBalanced ? 0.28 : 0.16;
    state.guideFrame = {
      x: lerp(state.guideFrame.x, result.targetRect.x, snapAlpha),
      y: lerp(state.guideFrame.y, result.targetRect.y, snapAlpha),
      w: lerp(state.guideFrame.w, result.targetRect.w, snapAlpha),
      h: lerp(state.guideFrame.h, result.targetRect.h, snapAlpha)
    };
  }

  els.smartBox.classList.remove('hidden');
  renderGhostFrame(
    state.manualGuideActive ? state.manualGuideFrame : state.guideFrame,
    visualState
  );

  // Smooth subtle subject balance dot (fades out immediately when no subject is visible)
  if (result.subject) {
    if (!state.lastSubjectPoint) {
      state.lastSubjectPoint = {
        centroidX: result.subject.centroidX,
        centroidY: result.subject.centroidY
      };
    } else {
      state.lastSubjectPoint = {
        centroidX: lerp(state.lastSubjectPoint.centroidX, result.subject.centroidX, 0.28),
        centroidY: lerp(state.lastSubjectPoint.centroidY, result.subject.centroidY, 0.28)
      };
    }
    renderSubjectMarker(state.lastSubjectPoint, visualState);
  } else {
    state.lastSubjectPoint = null;
    els.scanReticle.classList.add('hidden');
  }

  // Single subtle status indicator at the top (no duplicate label above zoom buttons)
  const pillText = nowBalanced ? 'Balanced' : (result.tone === 'balanced' ? 'Composing' : result.label);
  els.scanCoachPill.classList.remove('hidden');
  els.scanCoachText.textContent = pillText;
  els.scanCoachPill.classList.toggle('perfect', nowBalanced);
  els.scanCoachPill.classList.toggle('warn', visualState === 'warn');

  els.frameCoachText.textContent = '';
  els.frameCoachText.className = 'frame-coach-text';

  els.shutterBtn.classList.toggle('ready', nowBalanced);
}

setInterval(runCompositionTick, 90);

// MARK: - Manual Pinch-to-Zoom & Optional Static Ghost Guide Drag

(function setupPinchAndWheelZoom() {
  let pinchStartDist = 0;
  let pinchStartZoom = 1;

  function dist(t1, t2) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }

  els.viewfinder.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      state.isPinching = true;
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

  els.viewfinder.addEventListener('touchend', (e) => {
    if (e.touches.length < 2 && state.isPinching) {
      state.isPinching = false;
      applyTransform();
    }
  }, { passive: true });

  els.viewfinder.addEventListener('wheel', (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    state.zoom = clamp(state.zoom + delta, 1, 8);
    applyTransform();
  }, { passive: false });
})();

(function setupManualGhostGuideDrag() {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startFrame = null;

  els.smartBox.addEventListener('pointerdown', (e) => {
    if (!state.manualGuideActive) return;
    e.stopPropagation();
    dragging = true;
    els.smartBox.classList.add('dragging');
    startX = e.clientX;
    startY = e.clientY;
    startFrame = { ...state.manualGuideFrame };
    els.smartBox.setPointerCapture(e.pointerId);
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging || !state.manualGuideActive) return;
    const vf = els.viewfinder.getBoundingClientRect();
    if (!vf.width || !vf.height) return;
    const dx = (e.clientX - startX) / vf.width;
    const dy = (e.clientY - startY) / vf.height;
    state.manualGuideFrame = {
      x: clamp(startFrame.x + dx, 0.06, 0.94 - startFrame.w),
      y: clamp(startFrame.y + dy, 0.06, 0.94 - startFrame.h),
      w: startFrame.w,
      h: startFrame.h
    };
    renderGhostFrame(state.manualGuideFrame, state.isBalanced ? 'balanced' : 'neutral');
  });

  window.addEventListener('pointerup', () => {
    if (dragging) {
      dragging = false;
      els.smartBox.classList.remove('dragging');
    }
  });
})();

// MARK: - Top & Bottom Controls

els.aspectBtn.addEventListener('click', () => {
  state.aspectIdx = (state.aspectIdx + 1) % ASPECT_RATIOS.length;
  els.aspectBtn.textContent = ASPECT_RATIOS[state.aspectIdx].label;
  cachedFaces = [];
  cachedAIObjects = [];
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
  state.framingActive = !state.framingActive;
  state.manualGuideActive = false;
  els.scanBtn.classList.toggle('active-emerald', state.framingActive);
  els.smartFrameIcon.textContent = '✨';

  if (state.framingActive) {
    state.balancedFrames = 0;
    state.isBalanced = false;
    els.frameCoachText.textContent = '';
    els.smartBox.classList.remove('hidden');
    renderGhostFrame(state.guideFrame, 'neutral');
    els.scanCoachPill.classList.remove('hidden');
    els.scanCoachText.textContent = 'Scanning scene';
    els.scanCoachPill.classList.remove('perfect', 'warn');
    ensureAIModelLoaded();
    runCompositionTick();
  } else {
    resetFramingUI();
  }
});

els.flipBtn.addEventListener('click', () => {
  state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
  cachedFaces = [];
  cachedAIObjects = [];
  state.lastSubjectPoint = null;
  state.balancedFrames = 0;
  state.isBalanced = false;
  startCamera();
});

els.retryCamBtn.addEventListener('click', startCamera);

els.zoomStrip.addEventListener('click', (e) => {
  const pill = e.target.closest('.zoom-pill');
  if (!pill) return;
  state.zoom = Number(pill.dataset.zoom);
  cachedFaces = [];
  cachedAIObjects = [];
  applyTransform();
});

els.smartFrameBtn.addEventListener('click', () => {
  state.manualGuideActive = !state.manualGuideActive;
  if (state.manualGuideActive) {
    state.framingActive = false;
    els.scanBtn.classList.remove('active-emerald');
    state.manualGuideFrame = { ...state.guideFrame };
    state.balancedFrames = 0;
    state.isBalanced = false;
    els.smartFrameIcon.textContent = '✕';
    els.frameCoachText.textContent = '';
    els.smartBox.classList.remove('hidden');
    renderGhostFrame(state.manualGuideFrame, 'neutral');
    ensureAIModelLoaded();
    runCompositionTick();
  } else {
    resetFramingUI();
  }
});

// MARK: - Instant High-Quality Capture & Framed Post-Capture Editor

els.shutterBtn.addEventListener('click', () => {
  els.flashOverlay.classList.remove('hidden');
  setTimeout(() => els.flashOverlay.classList.add('hidden'), 110);
  if (navigator.vibrate) navigator.vibrate(18);

  const src = state.usingDemoScene ? els.demoCanvas : els.video;
  const srcW = state.usingDemoScene ? els.demoCanvas.width : (els.video.videoWidth || 1080);
  const srcH = state.usingDemoScene ? els.demoCanvas.height : (els.video.videoHeight || 1440);

  const ar = ASPECT_RATIOS[state.aspectIdx].ratio;
  const vis = getVisibleCropRect(srcW, srcH, ar, state.zoom);

  // Full native sensor crop resolution (never downscaled below captured pixels)
  const outW = Math.max(1, Math.round(vis.w));
  const outH = Math.max(1, Math.round(vis.h));
  const cap = document.createElement('canvas');
  cap.width = outW;
  cap.height = outH;
  const ctx = cap.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  if (state.facingMode === 'user' && !state.usingDemoScene) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, vis.x, vis.y, vis.w, vis.h, 0, 0, outW, outH);
  ctx.restore();

  state.rawCaptureCanvas = cap;
  const thumbUrl = cap.toDataURL('image/jpeg', 0.90);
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
  const fileName = `framed-${Date.now()}.jpg`;
  els.editorCanvas.toBlob(async (blob) => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Framed Photo' });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, 'image/jpeg', 0.98);
});

// Horizon level via DeviceOrientation
window.addEventListener('deviceorientation', (e) => {
  if (typeof e.gamma !== 'number') return;
  const roll = clamp(e.gamma, -25, 25);
  state.horizonRoll = roll;
  els.horizonBar.style.transform = `rotate(${-roll}deg)`;
  els.horizonBar.classList.toggle('tilted', Math.abs(roll) > 1.5);
});

layoutViewfinder();
requestAnimationFrame(renderDemoScene);
startCamera();
