
  const canvas = document.getElementById("tuguCanvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;  // 840 (Panoramic 21:9 Landscape)
  const H = canvas.height; // 360
  const CX = 420;          // Center X of Tugu Roundabout
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Start at Golden Sunset (17.75) to showcase rich Jogja twilight colors immediately,
  // or user can click "Reset to Local Time" / drag the dial
  const sceneState = {
    hour: 17.75,
    weather: "clear",
    isManual: true
  };

  function syncSystemClock() {
    if (sceneState.isManual) return;
    const now = new Date();
    sceneState.hour = now.getHours() + now.getMinutes() / 60;
    updateDialUI();
  }

  // Pixel-art drawing helpers
  function px(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  // Deterministic pseudo-random for weathered brick/plaster texture
  function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  // ==========================================
  // REALISTIC JOGJA HOURLY CROWD & TRAFFIC DATA
  // ==========================================
  function getHourlyActivity(hour, weather = sceneState.weather) {
    const h = ((hour % 24) + 24) % 24;
    let base;
    if (h >= 0 && h < 4.5) {
      base = { trafficCount: 2, pedestrianCount: 1, crowdTag: "QUIET NIGHT" };
    } else if (h >= 4.5 && h < 6.5) {
      base = { trafficCount: 5, pedestrianCount: 4, crowdTag: "DAWN JOGGERS" };
    } else if (h >= 6.5 && h < 9.5) {
      base = { trafficCount: 12, pedestrianCount: 8, crowdTag: "MORNING RUSH" };
    } else if (h >= 9.5 && h < 15.5) {
      base = { trafficCount: 8, pedestrianCount: 7, crowdTag: "DAYTIME FLOW" };
    } else if (h >= 15.5 && h < 18.5) {
      base = { trafficCount: 13, pedestrianCount: 12, crowdTag: "SUNSET CROWD" };
    } else if (h >= 18.5 && h < 22.5) {
      base = { trafficCount: 11, pedestrianCount: 15, crowdTag: "PEAK NONGKRONG" };
    } else {
      base = { trafficCount: 5, pedestrianCount: 5, crowdTag: "LATE EVENING" };
    }

    // Adjust pedestrian crowd & traffic realism based on live weather
    if (weather === "rain") {
      return {
        trafficCount: Math.max(2, Math.round(base.trafficCount * 0.7)),
        pedestrianCount: Math.max(1, Math.round(base.pedestrianCount * 0.22)),
        crowdTag: "RAIN SHELTER"
      };
    } else if (weather === "cloudy") {
      return {
        trafficCount: base.trafficCount,
        pedestrianCount: Math.max(1, Math.round(base.pedestrianCount * 0.85)),
        crowdTag: `${base.crowdTag} • OVERCAST`
      };
    }

    return base;
  }

  // ==========================================
  // 24-HOUR LIGHTING & WEATHER COLOR ENGINE
  // ==========================================
  function getPalette(hour, weather) {
    const h = ((hour % 24) + 24) % 24;
    let p;

    if (h >= 5 && h < 7.2) {
      p = {
        skyTop: "#1e3a8a", skyMid: "#f97316", skyBot: "#fde68a",
        cloudDark: "#7c2d12", cloudMid: "#fdba74", cloudLight: "#fef3c7",
        tint: "rgba(251, 146, 60, 0.14)", night: false, warmLight: 0.45, stars: 0.1
      };
    } else if (h >= 7.2 && h < 16.2) {
      p = {
        skyTop: "#2563eb", skyMid: "#60a5fa", skyBot: "#dbeafe",
        cloudDark: "#94a3b8", cloudMid: "#e2e8f0", cloudLight: "#ffffff",
        tint: "rgba(255, 255, 255, 0)", night: false, warmLight: 0, stars: 0
      };
    } else if (h >= 16.2 && h < 18.8) {
      p = {
        skyTop: "#2e1065", skyMid: "#ea580c", skyBot: "#fde047",
        cloudDark: "#4c1d95", cloudMid: "#fb7185", cloudLight: "#fed7aa",
        tint: "rgba(234, 88, 12, 0.22)", night: false, warmLight: 0.85, stars: 0.2
      };
    } else {
      p = {
        skyTop: "#050811", skyMid: "#0f172a", skyBot: "#1e293b",
        cloudDark: "#090d16", cloudMid: "#1e293b", cloudLight: "#334155",
        tint: "rgba(9, 13, 22, 0.44)", night: true, warmLight: 1.0, stars: 0.9
      };
    }

    if (weather === "cloudy") {
      p.skyTop = p.night ? "#0f172a" : "#64748b";
      p.skyMid = p.night ? "#1e293b" : "#94a3b8";
      p.skyBot = p.night ? "#334155" : "#cbd5e1";
      p.cloudDark = p.night ? "#1e293b" : "#475569";
      p.cloudMid = p.night ? "#334155" : "#94a3b8";
      p.cloudLight = p.night ? "#475569" : "#e2e8f0";
      p.stars = 0;
    } else if (weather === "rain") {
      p.skyTop = p.night ? "#090d16" : "#334155";
      p.skyMid = p.night ? "#1e293b" : "#475569";
      p.skyBot = p.night ? "#334155" : "#64748b";
      p.cloudDark = "#1e293b";
      p.cloudMid = "#334155";
      p.cloudLight = "#64748b";
      p.tint = "rgba(15, 23, 42, 0.36)";
      p.warmLight = Math.max(p.warmLight, 0.75);
      p.stars = 0;
    }

    return p;
  }

  // ==========================================
  // SKY, MERAPI SILHOUETTE & PHIN-STYLE SOFT LAYERED CLOUDS
  // ==========================================
  const clouds = [
    { x: 20,  y: 28, w: 140, h: 24, speed: 0.022 },
    { x: 220, y: 18, w: 185, h: 28, speed: 0.016 },
    { x: 450, y: 34, w: 155, h: 22, speed: 0.020 },
    { x: 640, y: 20, w: 175, h: 26, speed: 0.014 },
    { x: 780, y: 46, w: 120, h: 18, speed: 0.025 }
  ];

  const stars = Array.from({ length: 85 }, (_, i) => ({
    x: Math.floor(hash(i, 1) * W),
    y: Math.floor(hash(i, 2) * 145),
    size: hash(i, 3) > 0.82 ? 2 : 1,
    phase: hash(i, 4) * Math.PI * 2
  }));

  function drawSky(pal) {
    const grad = ctx.createLinearGradient(0, 0, 0, 235);
    grad.addColorStop(0, pal.skyTop);
    grad.addColorStop(0.56, pal.skyMid);
    grad.addColorStop(1, pal.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 240);

    // Twinkling stars at night/twilight
    if (pal.stars > 0) {
      stars.forEach(s => {
        const twinkle = 0.45 + 0.55 * Math.sin(frameTick * 0.035 + s.phase);
        ctx.fillStyle = `rgba(255, 255, 255, ${pal.stars * twinkle})`;
        ctx.fillRect(s.x, s.y, s.size, s.size);
      });
    }

    // Distant Mount Merapi & Merbabu ridge on the northern horizon behind Tugu
    if (sceneState.weather !== "rain") {
      const mPeakX = CX + 54;
      const mPeakY = 124;
      const mBaseY = 212;
      ctx.fillStyle = pal.night ? "#0f172a" : "rgba(100, 116, 139, 0.28)";
      ctx.beginPath();
      ctx.moveTo(mPeakX - 180, mBaseY);
      ctx.lineTo(mPeakX - 16, mPeakY);
      ctx.lineTo(mPeakX + 8, mPeakY + 3);
      ctx.lineTo(mPeakX + 190, mBaseY);
      ctx.closePath();
      ctx.fill();
    }

    // Soft Phin-style volumetric pixel clouds
    clouds.forEach(c => {
      c.x += c.speed;
      if (c.x > W + 50) c.x = -c.w - 50;
      const cx = Math.floor(c.x);
      const cy = Math.floor(c.y);

      ctx.save();
      ctx.globalAlpha = 0.35;
      px(cx - 4, cy + 4, c.w + 8, c.h - 4, pal.cloudMid);
      ctx.globalAlpha = 0.72;
      px(cx + 8, cy + c.h - 5, c.w - 16, 5, pal.cloudDark);
      px(cx + 4, cy + 5, c.w - 8, c.h - 9, pal.cloudMid);
      px(cx + 16, cy + 1, c.w - 32, 7, pal.cloudLight);
      px(cx + 28, cy + 2, Math.floor(c.w * 0.48), 3, "#ffffff");
      ctx.restore();
    });

    // Distant dense Yogyakarta city rooftop sprawl along horizon (adds Phin-style depth!)
    const hazeCol = pal.night ? "#131b2e" : (sceneState.weather === "cloudy" ? "#94a3b8" : "#cbd5e1");
    const hazeSub = pal.night ? "#0d1322" : "#94a3b8";
    for (let hx = 0; hx < W; hx += 10) {
      const hh = 10 + Math.floor(hash(hx, 11) * 14);
      px(hx, 226 - hh, 11, hh, hx % 20 === 0 ? hazeCol : hazeSub);
      if (hash(hx, 15) > 0.5) {
        px(hx + 2, 226 - hh - 2, 7, 2, pal.night ? "#3b1d14" : "#b45309");
      }
    }
  }

  // ==========================================
  // PANORAMIC SIMPANG TUGU YOGYAKARTA ARCHITECTURE
  // ==========================================
  function drawArchitecture(pal) {
    const winLit = pal.warmLight > 0.35;
    const winGlow = "#fde047";
    const winDark = pal.night ? "#1e293b" : "#334155";

    // 1. Far Background Urban Hotels (The 1O1 / Harper South & Hotel Santika / Phoenix East)
    const farBlocks = [
      { x: 18,  y: 132, w: 68, h: 100, c: pal.night ? "#1e293b" : "#64748b" },
      { x: 112, y: 146, w: 56, h: 86,  c: pal.night ? "#172033" : "#78716c" },
      { x: 565, y: 142, w: 62, h: 90,  c: pal.night ? "#1e293b" : "#64748b" },
      { x: 642, y: 122, w: 86, h: 110, c: pal.night ? "#172033" : "#475569" },
      { x: 744, y: 138, w: 78, h: 94,  c: pal.night ? "#1e293b" : "#64748b" }
    ];

    farBlocks.forEach(b => {
      px(b.x, b.y, b.w, b.h, b.c);
      px(b.x + 8, b.y - 6, b.w - 16, 6, pal.night ? "#0f172a" : "#334155");
      for (let wy = b.y + 8; wy < b.y + b.h - 14; wy += 9) {
        for (let wx = b.x + 6; wx < b.x + b.w - 8; wx += 8) {
          const lit = winLit && hash(wx, wy) > 0.42;
          px(wx, wy, 4, 5, lit ? winGlow : winDark);
        }
      }
    });

    // Grounded Rooftop Cellular Lattice Towers (on Hotel Santika roof x=686, 706)
    [686, 706].forEach((tx, idx) => {
      const topY = idx === 0 ? 84 : 92;
      const baseY = 116;
      const tCol = pal.night ? "#475569" : "#64748b";
      px(tx, topY, 2, baseY - topY, tCol);
      px(tx - 5, topY + 8, 12, 2, tCol);
      px(tx - 7, topY + 18, 16, 2, tCol);
      px(tx - 4, baseY - 2, 10, 2, "#1e293b");
      if (Math.sin(frameTick * 0.06 + idx) > 0) {
        px(tx, topY - 2, 2, 2, "#ef4444");
      }
    });

    // 2. West Side (Jl. Diponegoro / Pasar Kranggan / Hotel Poncowinatan)
    const wallCream = pal.night ? "#475569" : "#f1f5f9";
    const wallShade = pal.night ? "#334155" : "#cbd5e1";
    const roofTile  = pal.night ? "#451a03" : "#9a3412";

    px(0, 174, 248, 58, wallCream);
    for (let r = 0; r < 18; r++) {
      px(0, 156 + r, 232 + r, 1, r % 3 === 0 ? "#7c2d12" : roofTile);
    }
    px(234, 168, 70, 64, wallShade);
    for (let g = 0; g < 18; g++) {
      px(234 + g * 2, 150 + g, 70 - g * 4, 1, roofTile);
    }
    for (let wy = 172; wy < 218; wy += 3) {
      for (let wx = 238; wx < 298; wx += 4) {
        if (hash(wx, wy) > 0.62) {
          px(wx, wy, 3, 2, pal.night ? "#1e293b" : "#94a3b8");
        }
      }
    }
    px(264, 142, 10, 8, wallCream);
    px(262, 140, 14, 2, roofTile);

    for (let wx = 14; wx < 224; wx += 18) {
      px(wx, 182, 10, 14, winLit && hash(wx, 1) > 0.35 ? winGlow : winDark);
      px(wx - 1, 206, 12, 22, "#1e293b");
    }
    px(176, 200, 34, 8, "#78350f");
    px(178, 202, 30, 4, "#fbbf24");
    px(244, 198, 22, 12, "#1d4ed8");
    px(248, 201, 14, 6, "#ffffff");

    // 3. Center-North Backdrop (Jl. Margo Utomo avenue opening + Optik Tugu & P Sign)
    px(304, 192, 86, 40, pal.night ? "#334155" : "#e2e8f0");
    px(450, 192, 86, 40, pal.night ? "#334155" : "#e2e8f0");
    // Open corridor along Jl. Margo Utomo (x: 390..450)
    px(390, 204, 60, 28, pal.night ? "#1e293b" : "#cbd5e1");

    px(316, 188, 16, 24, "#2563eb");
    px(320, 192, 8, 8, "#ffffff");
    px(336, 192, 38, 16, "#dc2626");
    px(339, 195, 32, 10, winLit ? "#fef08a" : "#fca5a5");
    px(464, 194, 42, 14, "#b91c1c");
    px(467, 197, 36, 8, "#fde047");

    // 4. East Side (Jl. Jenderal Sudirman / Toko Merah / The Phoenix Hotel / Bank Mandiri)
    px(536, 174, 118, 58, wallCream);
    for (let r = 0; r < 14; r++) {
      px(534 + r, 160 + r, 122 - r * 2, 1, roofTile);
    }
    px(546, 198, 72, 34, pal.night ? "#450a0a" : "#991b1b");
    for (let sx = 552; sx < 612; sx += 14) {
      px(sx, 203, 8, 22, pal.night ? "#7c2d12" : "#ea580c");
    }
    px(654, 168, 186, 64, pal.night ? "#334155" : "#f8fafc");
    px(652, 162, 188, 6, pal.night ? "#1e3a8a" : "#1d4ed8");
    for (let wx = 666; wx < 828; wx += 16) {
      px(wx, 178, 9, 14, winLit && hash(wx, 7) > 0.3 ? winGlow : "#0f172a");
      px(wx, 200, 9, 16, winLit && hash(wx, 9) > 0.4 ? winGlow : "#1e293b");
    }

    // Lush Dithered Angsana & Banyan Street Trees (Phin-style leafy volume)
    [96, 224, 526, 648, 768].forEach((tx, idx) => {
      const trunkH = 17 + (idx % 2) * 4;
      px(tx, 232 - trunkH, 3, trunkH, "#3f2e21");
      const leafShadow = pal.night ? "#022c22" : "#14532d";
      const leafMid    = pal.night ? "#064e3b" : "#15803d";
      const leafLight  = pal.night ? "#047857" : "#22c55e";
      px(tx - 11, 232 - trunkH - 11, 25, 12, leafShadow);
      px(tx - 10, 232 - trunkH - 14, 23, 12, leafMid);
      px(tx - 7,  232 - trunkH - 18, 17, 7, leafLight);
    });

    // Ornate Green & Gold Heritage Jogja Streetlamps (matching Phin's double-globe aesthetic!)
    const lampPositions = [156, 286, 554, 684];
    lampPositions.forEach(lx => {
      const postCol = pal.night ? "#064e3b" : "#115e59";
      px(lx - 2, 226, 5, 6, "#334155"); // Stone plinth
      px(lx, 186, 2, 40, postCol);
      px(lx - 6, 192, 14, 2, postCol); // Crossbar arms
      // Twin warm glowing globes
      px(lx - 7, 188, 4, 4, pal.warmLight > 0.2 ? "#fef08a" : "#f8fafc");
      px(lx + 5, 188, 4, 4, pal.warmLight > 0.2 ? "#fef08a" : "#f8fafc");

      if (pal.warmLight > 0.25) {
        const lampGlow = ctx.createRadialGradient(lx + 1, 190, 2, lx + 1, 195, 28);
        lampGlow.addColorStop(0, `rgba(254, 240, 138, ${0.72 * pal.warmLight})`);
        lampGlow.addColorStop(1, "rgba(254, 240, 138, 0)");
        ctx.fillStyle = lampGlow;
        ctx.fillRect(lx - 28, 166, 58, 56);
      }
    });

    // Clean Grounded Utility Poles & Subtle Wires
    const polePositions = [64, 212, 622, 808];
    polePositions.forEach(pxPos => {
      px(pxPos, 178, 2, 54, "#1e293b");
      px(pxPos - 4, 184, 10, 1, "#334155");
    });
    ctx.strokeStyle = pal.night ? "rgba(15, 23, 42, 0.65)" : "rgba(30, 41, 59, 0.35)";
    ctx.lineWidth = 1;
    [ [64, 212], [622, 808] ].forEach(([x1, x2]) => {
      ctx.beginPath();
      ctx.moveTo(x1 + 1, 185);
      ctx.quadraticCurveTo((x1 + x2) / 2, 192, x2 + 1, 185);
      ctx.stroke();
    });
  }

  // ==========================================
  // 4-WAY ROUNDABOUT ROAD, CORNER PEDESTRIAN PLAZAS & INDONESIAN PACED TRAFFIC
  // (Left, Right, Away from camera [North Margo Utomo], Coming to camera [South Mangkubumi])
  // ==========================================
  // Realistic Indonesian urban roundabout speed (~25-30 km/h -> gentle 0.22 - 0.42 px/frame)
  const trafficPool = [
    // 1. Roundabout Orbital Flow (counter-clockwise around Tugu)
    { mode: "orbit", type: "vespa",      angle: 0.35, speed: 0.0036, color: "#16a34a", hasBox: true  },
    { mode: "orbit", type: "car",        angle: 1.45, speed: 0.0028, color: "#dc2626" },
    { mode: "orbit", type: "vespa",      angle: 2.65, speed: 0.0034, color: "#facc15", hasBox: false },
    { mode: "orbit", type: "tandem",     angle: 3.85, speed: 0.0035, color: "#16a34a" },
    { mode: "orbit", type: "suv",        angle: 5.05, speed: 0.0026, color: "#f8fafc" },

    // 2. Left & Right Avenue Flow (Jl. Diponegoro <-> Jl. Jenderal Sudirman)
    { mode: "lr", type: "transjogja", x: 95,  y: 244, speed: 0.24,  dir: 1  },  // Moving RIGHT
    { mode: "lr", type: "transjogja", x: 740, y: 274, speed: -0.24, dir: -1 },  // Moving LEFT
    { mode: "lr", type: "sportbike",  x: 660, y: 277, speed: -0.38, dir: -1, color: "#2563eb" }, // Moving LEFT
    { mode: "lr", type: "vespa",      x: 165, y: 246, speed: 0.35,  dir: 1,  color: "#f97316", hasBox: true }, // Moving RIGHT

    // 3. Coming Toward Camera & Going Away From Camera (Jl. Margo Utomo <-> Jl. P. Mangkubumi)
    { mode: "vertical", type: "vespa",      lane: "toward", progress: 0.22, speed: 0.0024, color: "#16a34a" }, // Coming TO camera (left lane)
    { mode: "vertical", type: "car",        lane: "away",   progress: 0.35, speed: 0.0020, color: "#e2e8f0" }, // Going AWAY from camera (right lane)
    { mode: "vertical", type: "sportbike",  lane: "toward", progress: 0.68, speed: 0.0026, color: "#dc2626" }, // Coming TO camera
    { mode: "vertical", type: "vespa",      lane: "away",   progress: 0.78, speed: 0.0023, color: "#38bdf8" }  // Going AWAY from camera
  ];

  // Pedestrians are strictly placed on the 4 corner sidewalks & pedestrian plazas BESIDE the 4 traffic lanes!
  // Never walking in the middle of the Jl. Mangkubumi road lanes (x: 345..495)
  const pedestrianPool = [
    // North-West & North-East sidewalks along Jl. Diponegoro & Jl. Sudirman (y: 229)
    { zone: "nw_walk", x: 110, y: 229, minX: 10,  maxX: 295, speed: 0.11,  dir: 1,  shirt: "#38bdf8", pants: "#1e293b", phase: 0.2 },
    { zone: "ne_walk", x: 650, y: 229, minX: 545, maxX: 830, speed: -0.10, dir: -1, shirt: "#f43f5e", pants: "#0f172a", phase: 1.4 },
    { zone: "nw_walk", x: 240, y: 229, minX: 10,  maxX: 295, speed: 0.09,  dir: 1,  shirt: "#facc15", pants: "#334155", phase: 2.1 },
    { zone: "ne_walk", x: 575, y: 229, minX: 545, maxX: 830, speed: -0.11, dir: -1, shirt: "#a855f7", pants: "#1e293b", phase: 0.8 },

    // South-West Corner Pedestrian Plaza (x: 20..315, y: 296..345) — beside the South road arm!
    { zone: "sw_plaza", x: 278, y: 298, minX: 20,  maxX: 315, speed: 0.0,   dir: 1,  shirt: "#f97316", pants: "#1e293b", phase: 0.0, action: "photo" },
    { zone: "sw_plaza", x: 292, y: 300, minX: 20,  maxX: 315, speed: 0.0,   dir: -1, shirt: "#ec4899", pants: "#f8fafc", phase: 1.0, action: "pose"  },
    { zone: "sw_plaza", x: 165, y: 314, minX: 20,  maxX: 310, speed: 0.12,  dir: 1,  shirt: "#e2e8f0", pants: "#0f172a", phase: 2.5 },
    { zone: "sw_plaza", x: 95,  y: 328, minX: 20,  maxX: 310, speed: -0.11, dir: -1, shirt: "#fb7185", pants: "#1e293b", phase: 2.9 },
    { zone: "sw_plaza", x: 230, y: 334, minX: 20,  maxX: 310, speed: 0.10,  dir: 1,  shirt: "#4ade80", pants: "#1e293b", phase: 0.7 },

    // South-East Corner Pedestrian Plaza (x: 525..820, y: 296..345) — beside the South road arm!
    { zone: "se_plaza", x: 546, y: 298, minX: 525, maxX: 820, speed: 0.0,   dir: -1, shirt: "#eab308", pants: "#1e293b", phase: 0.4, action: "photo" },
    { zone: "se_plaza", x: 615, y: 306, minX: 525, maxX: 820, speed: -0.12, dir: -1, shirt: "#22c55e", pants: "#1e293b", phase: 1.7 },
    { zone: "se_plaza", x: 685, y: 320, minX: 525, maxX: 820, speed: -0.11, dir: -1, shirt: "#3b82f6", pants: "#334155", phase: 0.5 },
    { zone: "se_plaza", x: 750, y: 310, minX: 525, maxX: 820, speed: 0.10,  dir: 1,  shirt: "#60a5fa", pants: "#0f172a", phase: 1.1 },
    { zone: "nw_walk",  x: 65,  y: 229, minX: 10,  maxX: 295, speed: 0.10,  dir: 1,  shirt: "#14b8a6", pants: "#1e293b", phase: 1.9 },
    { zone: "ne_walk",  x: 760, y: 229, minX: 545, maxX: 830, speed: -0.10, dir: -1, shirt: "#f8fafc", pants: "#334155", phase: 2.3 }
  ];

  // Realistic tapered headlight cone (for Left/Right side-view vehicles)
  function drawVehicleLights(x, y, dir, isLit) {
    if (!isLit) return;
    ctx.save();
    const beamLen = 28;
    const tipX = x;
    const endX = dir === 1 ? x + beamLen : x - beamLen;
    const grad = ctx.createLinearGradient(tipX, y, endX, y);
    grad.addColorStop(0, "rgba(254, 249, 195, 0.55)");
    grad.addColorStop(0.55, "rgba(254, 240, 138, 0.18)");
    grad.addColorStop(1, "rgba(254, 240, 138, 0)");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(tipX, y - 1);
    ctx.lineTo(endX, y - 5);
    ctx.lineTo(endX, y + 6);
    ctx.lineTo(tipX, y + 2);
    ctx.closePath();
    ctx.fill();

    px(dir === 1 ? tipX - 1 : tipX, y, 2, 2, "#ffffff");
    ctx.restore();
  }

  // Front / Rear Perspective Sprites for Vehicles Coming Toward Camera & Going Away From Camera
  function drawFrontRearVehicle(v, lightsOn) {
    const x = Math.floor(v.x);
    const y = Math.floor(v.y);
    const sc = v.scale || 1;
    const isToward = v.lane === "toward";

    if (v.type === "vespa" || v.type === "sportbike") {
      const w = Math.max(4, Math.round(6 * sc));
      const h = Math.max(8, Math.round(12 * sc));
      px(x - Math.floor(w / 2), y + h - 2, w, 2, "rgba(0,0,0,0.35)");
      // Wheel
      px(x - 1, y + Math.round(h * 0.5), 2, Math.round(h * 0.5), "#090d16");
      // Front legshield / rear cowling
      px(x - Math.floor(w / 2), y + Math.round(h * 0.35), w, Math.round(h * 0.45), v.color);
      // Handlebar & rider torso
      px(x - Math.floor(w * 0.7), y + Math.round(h * 0.25), Math.round(w * 1.4), 2, "#334155");
      px(x - Math.floor(w / 2), y, w, Math.round(h * 0.4), isToward ? "#16a34a" : "#1e293b");
      // Helmet
      px(x - Math.floor(w * 0.4), y - Math.round(3 * sc), Math.max(3, Math.round(4 * sc)), Math.max(3, Math.round(3 * sc)), isToward ? "#15803d" : "#f8fafc");

      if (lightsOn) {
        if (isToward) {
          // Warm headlight cone flaring toward camera
          const grad = ctx.createRadialGradient(x, y + Math.round(h * 0.45), 1, x, y + Math.round(h * 0.9), Math.round(14 * sc));
          grad.addColorStop(0, "rgba(254, 249, 195, 0.75)");
          grad.addColorStop(1, "rgba(254, 240, 138, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(x - 12, y, 24, 22);
          px(x - 1, y + Math.round(h * 0.4), 2, 2, "#ffffff");
        } else {
          // Red taillight going away
          px(x - 1, y + Math.round(h * 0.45), 3, 2, "#ef4444");
        }
      }
    } else {
      // Front / Rear Car
      const w = Math.max(12, Math.round(20 * sc));
      const h = Math.max(9, Math.round(14 * sc));
      px(x - Math.floor(w / 2), y + h - 1, w, 2, "rgba(0,0,0,0.38)");
      // Tires
      px(x - Math.floor(w / 2) + 1, y + h - 3, 3, 3, "#090d16");
      px(x + Math.floor(w / 2) - 4, y + h - 3, 3, 3, "#090d16");
      // Lower body & cabin
      px(x - Math.floor(w / 2), y + Math.round(h * 0.38), w, Math.round(h * 0.48), v.color);
      px(x - Math.floor(w * 0.38), y, Math.round(w * 0.76), Math.round(h * 0.42), v.color);
      // Windshield / Rear glass
      px(x - Math.floor(w * 0.3), y + 2, Math.round(w * 0.6), Math.round(h * 0.26), "#1e293b");

      if (lightsOn) {
        if (isToward) {
          [-Math.floor(w * 0.36), Math.floor(w * 0.26)].forEach(ox => {
            const grad = ctx.createRadialGradient(x + ox, y + Math.round(h * 0.55), 1, x + ox, y + Math.round(h * 1.1), Math.round(14 * sc));
            grad.addColorStop(0, "rgba(254, 249, 195, 0.72)");
            grad.addColorStop(1, "rgba(254, 240, 138, 0)");
            ctx.fillStyle = grad;
            ctx.fillRect(x + ox - 10, y + 4, 20, 22);
            px(x + ox, y + Math.round(h * 0.5), 2, 2, "#ffffff");
          });
        } else {
          px(x - Math.floor(w * 0.4), y + Math.round(h * 0.48), 3, 2, "#ef4444");
          px(x + Math.floor(w * 0.4) - 3, y + Math.round(h * 0.48), 3, 2, "#ef4444");
        }
      }
    }
  }

  // Detailed Vespa / Delivery Scooter Sprite (Side View)
  function drawVespaSprite(x, y, dir, color, hasBox, lightsOn) {
    px(x + 1, y + 10, 14, 2, "rgba(0,0,0,0.38)");
    const fx = (offset, w = 1) => (dir === 1 ? x + offset : x + 16 - offset - w);

    px(fx(1, 4), y + 6, 4, 4, "#090d16");
    px(fx(2, 2), y + 7, 2, 2, "#94a3b8");
    px(fx(11, 4), y + 6, 4, 4, "#090d16");
    px(fx(12, 2), y + 7, 2, 2, "#94a3b8");
    px(fx(1, 5), y + 7, 5, 2, "#cbd5e1");

    px(fx(1, 6), y + 3, 6, 4, color);
    px(fx(2, 4), y + 2, 4, 1, color);
    px(fx(6, 5), y + 6, 5, 2, color);
    px(fx(10, 2), y + 1, 2, 6, color);
    px(fx(11, 4), y + 5, 4, 2, color);

    px(fx(3, 5), y + 1, 5, 2, "#1e293b");

    if (hasBox) {
      px(fx(0, 5), y - 4, 5, 5, "#15803d");
      px(fx(1, 3), y - 3, 3, 3, "#22c55e");
      px(fx(2, 1), y - 4, 1, 5, "#052e16");
    }

    px(fx(9, 4), y - 2, 4, 3, color);
    px(fx(10, 1), y - 4, 1, 2, "#475569");
    px(fx(13, 1), y - 1, 1, 2, "#fef08a");

    px(fx(5, 4), y - 5, 4, 6, hasBox ? "#16a34a" : "#334155");
    px(fx(7, 3), y - 3, 3, 2, "#fed7aa");
    px(fx(6, 4), y - 9, 4, 4, hasBox ? "#15803d" : "#f8fafc");
    px(fx(9, 1), y - 8, 1, 2, "#38bdf8");

    drawVehicleLights(dir === 1 ? x + 15 : x + 1, y + 1, dir, lightsOn);
    if (lightsOn) px(fx(0, 1), y + 3, 1, 2, "#ef4444");
  }

  function drawMotorbikeSprite(x, y, dir, color, isTandem, lightsOn) {
    px(x + 1, y + 10, 15, 2, "rgba(0,0,0,0.38)");
    const fx = (offset, w = 1) => (dir === 1 ? x + offset : x + 16 - offset - w);

    px(fx(1, 4), y + 6, 4, 4, "#090d16");
    px(fx(2, 2), y + 7, 2, 2, "#cbd5e1");
    px(fx(11, 4), y + 6, 4, 4, "#090d16");
    px(fx(12, 2), y + 7, 2, 2, "#cbd5e1");
    px(fx(11, 1), y + 1, 1, 6, "#94a3b8");

    px(fx(4, 6), y + 4, 6, 3, "#1e293b");
    px(fx(7, 4), y + 2, 4, 2, color);
    px(fx(1, 4), y + 2, 4, 2, color);

    if (isTandem) {
      px(fx(2, 4), y - 5, 4, 6, "#3b82f6");
      px(fx(2, 4), y - 9, 4, 4, "#1e293b");
    }

    px(fx(6, 4), y - 5, 4, 6, isTandem ? "#16a34a" : color);
    px(fx(7, 4), y - 9, 4, 4, isTandem ? "#15803d" : "#0f172a");
    px(fx(10, 1), y - 8, 1, 2, "#e2e8f0");

    drawVehicleLights(dir === 1 ? x + 15 : x + 1, y + 2, dir, lightsOn);
    if (lightsOn) px(fx(0, 1), y + 2, 1, 2, "#ef4444");
  }

  function drawVehicleItem(v, lightsOn) {
    if (v.mode === "vertical") {
      drawFrontRearVehicle(v, lightsOn);
      return;
    }

    const x = Math.floor(v.x);
    const y = Math.floor(v.y);
    const dir = v.dir;

    if (v.type === "vespa") {
      drawVespaSprite(x, y, dir, v.color, v.hasBox, lightsOn);
    } else if (v.type === "sportbike" || v.type === "tandem") {
      drawMotorbikeSprite(x, y, dir, v.color, v.type === "tandem", lightsOn);
    } else if (v.type === "transjogja") {
      px(x + 1, y + 10, 42, 2, "rgba(0,0,0,0.36)");
      px(x, y - 5, 44, 15, "#15803d");
      px(x, y + 4, 44, 6, "#eab308");
      px(x + 1, y - 6, 42, 1, "#22c55e");
      const frontWinX = dir === 1 ? x + 37 : x + 1;
      px(frontWinX, y - 3, 6, 6, lightsOn ? "#fef08a" : "#38bdf8");
      for (let bw = x + 8; bw <= x + 30; bw += 7) {
        px(bw, y - 3, 5, 5, lightsOn ? "#fde047" : "#bae6fd");
      }
      px(x + 6, y + 8, 6, 4, "#090d16");
      px(x + 8, y + 9, 2, 2, "#94a3b8");
      px(x + 31, y + 8, 6, 4, "#090d16");
      px(x + 33, y + 9, 2, 2, "#94a3b8");
      drawVehicleLights(dir === 1 ? x + 44 : x, y + 6, dir, lightsOn);
      if (lightsOn) px(dir === 1 ? x : x + 43, y + 5, 1, 3, "#ef4444");
    } else {
      px(x + 1, y + 10, 26, 2, "rgba(0,0,0,0.36)");
      const isSuv = v.type === "suv";
      px(x, y + 1, 28, 9, v.color);
      px(isSuv ? x + 2 : x + 5, y - 4, isSuv ? 22 : 17, 5, v.color);
      px(isSuv ? x + 4 : x + 7, y - 3, 6, 3, "#1e293b");
      px(isSuv ? x + 12 : x + 15, y - 3, 6, 3, "#1e293b");
      px(x + 4, y + 8, 5, 4, "#090d16");
      px(x + 5, y + 9, 3, 2, "#cbd5e1");
      px(x + 19, y + 8, 5, 4, "#090d16");
      px(x + 20, y + 9, 3, 2, "#cbd5e1");
      drawVehicleLights(dir === 1 ? x + 28 : x, y + 5, dir, lightsOn);
      if (lightsOn) px(dir === 1 ? x : x + 27, y + 4, 1, 3, "#ef4444");
    }
  }

  function drawPersonSprite(p, pal, tick) {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const isRaining = sceneState.weather === "rain";
    // Walk slightly brisker in the rain, and skip stationary tourist photo poses
    const effectiveSpeed = isRaining && p.speed === 0 ? 0.14 * (p.dir || 1) : p.speed;
    const walkSwing = effectiveSpeed !== 0 ? Math.round(Math.sin(tick * (isRaining ? 0.14 : 0.09) + p.phase) * 1.5) : 0;

    px(x - 1, y + 10, 6, 2, "rgba(0, 0, 0, 0.32)");
    px(x + 1 + walkSwing, y + 6, 2, 4, p.pants);
    px(x + 2 - walkSwing, y + 6, 2, 4, p.pants);
    px(x + 1, y + 1, 3, 5, p.shirt);
    px(x + 1, y - 3, 3, 3, "#fed7aa");
    px(x + 1, y - 4, 3, 1, "#1c1917");

    if (isRaining) {
      // Colorful pixel umbrella for pedestrians braving the rain
      const umbColors = ["#ef4444", "#3b82f6", "#eab308", "#10b981", "#ec4899"];
      const umbCol = umbColors[Math.floor(p.phase * 10) % umbColors.length];
      px(x + 2, y - 9, 1, 10, "#1e293b");
      px(x - 4, y - 10, 13, 2, umbCol);
      px(x - 2, y - 12, 9, 2, umbCol);
      px(x + 1, y - 13, 3, 1, "#ffffff");
    } else if (p.action === "photo") {
      const armX = p.dir === 1 ? x + 4 : x - 2;
      px(armX, y + 1, 2, 2, "#1e293b");
      if (pal.warmLight > 0.3 && Math.sin(tick * 0.05 + p.phase) > 0.96) {
        const flash = ctx.createRadialGradient(armX, y + 1, 1, armX, y + 1, 14);
        flash.addColorStop(0, "rgba(255, 255, 255, 0.9)");
        flash.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = flash;
        ctx.fillRect(armX - 14, y - 13, 28, 28);
      }
    }
  }

  let frameTick = 0;

  // Draws the 4-Way Roundabout Intersection + Corner Pedestrian Sidewalk Plazas
  function drawRoundaboutRoad(pal) {
    const walkColor = pal.night ? "#334155" : "#cbd5e1";
    const curbEdge  = pal.night ? "#1e293b" : "#94a3b8";
    const roadAsphalt = pal.night ? "#151a24" : "#4b5563";
    const plazaStone  = pal.night ? "#263042" : "#94a3b8";

    // 1. North-West & North-East Pedestrian Sidewalks along Jl. Diponegoro & Jl. Sudirman
    px(0, 232, 392, 5, walkColor);
    px(0, 237, 392, 2, curbEdge);
    px(448, 232, W - 448, 5, walkColor);
    px(448, 237, W - 448, 2, curbEdge);
    for (let tx = 4; tx < W; tx += 6) {
      if (tx < 388 || tx > 452) {
        px(tx, 234, 4, 1, pal.night ? "#a16207" : "#eab308");
      }
    }

    // 2. Full 4-Way Asphalt Roundabout + South Jl. P. Mangkubumi Road Corridor (x: 336..504)
    px(0, 239, W, 54, roadAsphalt);
    // North Jl. Margo Utomo road corridor (x: 392..448)
    px(392, 232, 56, 8, roadAsphalt);
    // South Jl. P. Mangkubumi road corridor (widening in perspective from x: 344..496 to 318..522)
    ctx.fillStyle = roadAsphalt;
    ctx.beginPath();
    ctx.moveTo(344, 290);
    ctx.lineTo(496, 290);
    ctx.lineTo(522, 360);
    ctx.lineTo(318, 360);
    ctx.closePath();
    ctx.fill();

    // 3. South-West & South-East Corner Pedestrian Plazas BESIDE the 4 traffic lanes!
    ctx.fillStyle = plazaStone;
    // South-West Pedestrian Plaza (x: 0..344 -> 0..318)
    ctx.beginPath();
    ctx.moveTo(0, 290);
    ctx.lineTo(344, 290);
    ctx.lineTo(318, 360);
    ctx.lineTo(0, 360);
    ctx.closePath();
    ctx.fill();

    // South-East Pedestrian Plaza (x: 496..W -> 522..W)
    ctx.beginPath();
    ctx.moveTo(496, 290);
    ctx.lineTo(W, 290);
    ctx.lineTo(W, 360);
    ctx.lineTo(522, 360);
    ctx.closePath();
    ctx.fill();

    // Raised granite curbs + yellow tactile strips bordering the South-West & South-East pedestrian plazas
    ctx.strokeStyle = curbEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 290);
    ctx.lineTo(344, 290);
    ctx.lineTo(318, 360);
    ctx.moveTo(W, 290);
    ctx.lineTo(496, 290);
    ctx.lineTo(522, 360);
    ctx.stroke();

    // Concentric granite paving rings across the foreground plazas & roundabout
    ctx.strokeStyle = pal.night ? "rgba(255,255,255,0.06)" : "rgba(15, 23, 42, 0.16)";
    ctx.lineWidth = 1;
    for (let r = 185; r <= 440; r += 14) {
      ctx.beginPath();
      ctx.ellipse(CX, 256, r * 1.48, r * 0.28, 0, 0.12, Math.PI - 0.12);
      ctx.stroke();
    }

    // Outer Roundabout Dashed Circle
    const zebraColor = pal.night ? "rgba(226, 232, 240, 0.42)" : "rgba(255, 255, 255, 0.72)";
    ctx.strokeStyle = zebraColor;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.ellipse(CX, 256, 178, 32, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4-Way Zebra Crosswalks (West Diponegoro, East Sudirman, South Mangkubumi)
    for (let zy = 242; zy <= 284; zy += 5) {
      px(218, zy, 18, 2, zebraColor);
      px(604, zy, 18, 2, zebraColor);
    }
    for (let zx = 348; zx <= 492; zx += 8) {
      px(zx, 292, 4, 8, zebraColor);
    }

    // Center Lane Dividers on West, East & South Avenues
    for (let lx = 10; lx < 208; lx += 22) {
      px(lx, 263, 10, 1, zebraColor);
    }
    for (let lx = 632; lx < W - 10; lx += 22) {
      px(lx, 263, 10, 1, zebraColor);
    }
    for (let ly = 306; ly < 358; ly += 14) {
      px(CX - 1, ly, 2, 7, zebraColor);
    }

    // Warm sunset/night glow wash on road & plazas
    if (pal.warmLight > 0.3) {
      const sheen = ctx.createRadialGradient(CX, 266, 20, CX, 266, 320);
      sheen.addColorStop(0, pal.night ? "rgba(254, 240, 138, 0.10)" : "rgba(251, 146, 60, 0.15)");
      sheen.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 239, W, 121);
    }
  }

  // ==========================================
  // HERO LANDMARK: TUGU YOGYAKARTA ON SOLID ELLIPTICAL ISLAND
  // ==========================================
  function drawTuguIsland(pal) {
    const cx = CX;
    const islandY = 255;
    const white = pal.night ? "#cbd5e1" : "#ffffff";
    const midWhite = pal.night ? "#94a3b8" : "#e2e8f0";
    const shadeWhite = pal.night ? "#64748b" : "#cbd5e1";
    const gold = "#eab308";
    const goldDark = "#a16207";
    const goldBright = "#fef08a";

    const rxOuter = 134;
    const ryOuter = 22;
    ctx.fillStyle = pal.night ? "#334155" : "#9ca3af";
    ctx.beginPath();
    ctx.ellipse(cx, islandY + 2, rxOuter, ryOuter, 0, 0, Math.PI * 2);
    ctx.fill();

    const numCurbBlocks = 56;
    for (let i = 0; i < numCurbBlocks; i++) {
      const a1 = (i / numCurbBlocks) * Math.PI * 2;
      const a2 = ((i + 1) / numCurbBlocks) * Math.PI * 2;
      const isWhite = i % 2 === 0;
      ctx.fillStyle = isWhite ? (pal.night ? "#94a3b8" : "#f8fafc") : "#18181b";
      ctx.beginPath();
      ctx.moveTo(cx, islandY + 2);
      ctx.ellipse(cx, islandY + 2, rxOuter, ryOuter, 0, a1, a2);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = pal.night ? "#475569" : "#cbd5e1";
    ctx.beginPath();
    ctx.ellipse(cx, islandY, 126, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.night ? "#064e3b" : "#15803d";
    ctx.beginPath();
    ctx.ellipse(cx, islandY - 1, 110, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let gx = cx - 104; gx <= cx + 104; gx += 4) {
      const normX = (gx - cx) / 106;
      const maxOffsetY = Math.sqrt(Math.max(0, 1 - normX * normX)) * 12;
      px(gx, islandY - 3 - maxOffsetY * 0.4, 3, maxOffsetY + 4, pal.night ? "#047857" : "#22c55e");
    }

    const fGreen = pal.night ? "#064e3b" : "#115e59";
    for (let i = 36; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const fx = Math.round(cx + Math.cos(a) * 122);
      const fy = Math.round(islandY + Math.sin(a) * 17);
      const isPost = i % 6 === 0;
      px(fx, fy - 14, isPost ? 2 : 1, 14, fGreen);
      px(fx, fy - 16, isPost ? 2 : 1, 2, gold);
    }

    if (pal.warmLight > 0.25) {
      [-65, -28, 28, 65].forEach(ox => {
        const upGlow = ctx.createRadialGradient(cx + ox, islandY - 2, 1, cx + ox, islandY - 10, 22);
        upGlow.addColorStop(0, `rgba(254, 240, 138, ${0.65 * pal.warmLight})`);
        upGlow.addColorStop(1, "rgba(254, 240, 138, 0)");
        ctx.fillStyle = upGlow;
        ctx.fillRect(cx + ox - 24, islandY - 30, 48, 36);
      });
    }

    px(cx - 42, 247, 84, 7, white);
    px(cx - 42, 253, 84, 1, shadeWhite);
    px(cx - 36, 239, 72, 8, midWhite);
    px(cx - 36, 246, 72, 1, shadeWhite);
    px(cx - 30, 231, 60, 8, white);
    px(cx - 30, 238, 60, 1, shadeWhite);
    px(cx - 25, 224, 50, 7, midWhite);

    px(cx - 21, 184, 42, 40, white);
    px(cx + 7, 184, 14, 40, shadeWhite);

    px(cx - 15, 191, 14, 22, gold);
    px(cx - 14, 190, 12, 1, goldBright);
    px(cx - 13, 193, 10, 18, "#78350f");
    px(cx - 12, 194, 8, 16, "#d6d3d1");
    px(cx + 9, 191, 9, 22, goldDark);
    px(cx + 11, 193, 5, 18, "#94a3b8");

    px(cx - 26, 178, 52, 6, white);
    px(cx - 26, 183, 52, 1, shadeWhite);
    px(cx - 23, 175, 46, 3, gold);
    px(cx - 21, 171, 42, 4, white);
    px(cx - 24, 170, 3, 5, white);
    px(cx + 21, 170, 3, 5, shadeWhite);

    for (let row = 0; row < 68; row++) {
      const y = 103 + row;
      const halfW = Math.floor(9 + (row / 68) * 9);
      px(cx - halfW, y, halfW * 2, 1, white);
      px(cx + 3, y, halfW - 3, 1, shadeWhite);
    }

    px(cx - 1, 112, 2, 52, gold);
    px(cx - 4, 156, 8, 2, gold);
    px(cx - 2, 154, 4, 6, goldBright);
    px(cx - 5, 132, 10, 2, gold);
    px(cx - 2, 129, 4, 8, goldBright);

    px(cx - 14, 98, 28, 5, white);
    px(cx - 15, 94, 30, 4, gold);
    for (let gx = cx - 14; gx <= cx + 12; gx += 4) {
      px(gx, 94, 2, 3, goldBright);
    }
    px(cx - 11, 90, 22, 4, white);
    px(cx - 9, 86, 18, 4, gold);

    for (let s = 0; s < 34; s++) {
      const sy = 52 + s;
      const sw = Math.max(1, Math.floor((s / 34) * 7));
      const stripe = (s % 4 === 0) ? goldBright : (s % 2 === 0 ? gold : goldDark);
      px(cx - Math.floor(sw / 2), sy, sw, 1, stripe);
    }
    px(cx, 45, 1, 7, goldBright);

    if (pal.warmLight > 0.35) {
      const wash = ctx.createRadialGradient(cx, 175, 12, cx, 175, 125);
      wash.addColorStop(0, `rgba(254, 240, 138, ${0.24 * pal.warmLight})`);
      wash.addColorStop(1, "rgba(254, 240, 138, 0)");
      ctx.fillStyle = wash;
      ctx.fillRect(cx - 130, 45, 260, 220);
    }

    const fenceBars = 76;
    for (let i = 0; i <= fenceBars / 2; i++) {
      const a = (i / (fenceBars / 2)) * Math.PI;
      const fx = Math.round(cx + Math.cos(a) * 124);
      const fy = Math.round(islandY + Math.sin(a) * 19);
      const isMajorPost = i % 6 === 0;

      if (isMajorPost) {
        px(fx - 1, fy - 20, 3, 21, fGreen);
        px(fx - 1, fy - 22, 3, 3, goldBright);
      } else {
        px(fx, fy - 16, 1, 17, fGreen);
        px(fx, fy - 18, 1, 2, gold);
        if (i % 2 === 0) {
          px(fx, fy - 15, 2, 3, goldBright);
        }
      }
    }
    ctx.strokeStyle = fGreen;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, islandY - 13, 124, 19, 0, 0, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, islandY, 124, 19, 0, 0, Math.PI);
    ctx.stroke();
  }

  // ==========================================
  // DEPTH-SORTED SCENE RENDERER (4-Way Traffic + Corner Plazas)
  // ==========================================
  function drawTrafficAndPeople(pal) {
    frameTick++;
    const activity = getHourlyActivity(sceneState.hour, sceneState.weather);
    const lightsOn = pal.warmLight > 0.3;
    const isRaining = sceneState.weather === "rain";
    const speedFactor = isRaining ? 0.78 : 1.0;

    const activeVehicles = trafficPool.slice(0, activity.trafficCount);
    activeVehicles.forEach(v => {
      if (v.mode === "orbit") {
        // Gentle counter-clockwise roundabout cruise
        v.angle -= v.speed * speedFactor;
        if (v.angle < 0) v.angle += Math.PI * 2;
        const rx = 162;
        const ry = 27;
        v.x = CX + Math.cos(v.angle) * rx - 8;
        v.y = 254 + Math.sin(v.angle) * ry;
        v.dir = Math.sin(v.angle) >= 0 ? 1 : -1;
      } else if (v.mode === "lr") {
        // Left & Right avenue cruise
        v.x += v.speed * speedFactor;
        if (v.dir === 1 && v.x > W + 60) v.x = -60;
        if (v.dir === -1 && v.x < -60) v.x = W + 60;
      } else if (v.mode === "vertical") {
        // Coming Toward Camera (South Mangkubumi) & Going Away From Camera (North Margo Utomo)
        v.progress += v.speed * speedFactor;
        if (v.progress > 1) v.progress -= 1;

        if (v.lane === "toward") {
          // Exiting roundabout southwards toward camera (left-hand Indonesian traffic: x ~ 372 -> 352)
          const t = v.progress;
          v.x = (CX - 34) - t * 26;
          v.y = 282 + t * 76;
          v.scale = 0.85 + t * 0.45;
        } else {
          // Approaching from foreground southwards into roundabout (right-hand Indonesian lane: x ~ 478 -> 446)
          const t = v.progress;
          v.x = (CX + 62) - t * 30;
          v.y = 358 - t * 74;
          v.scale = 1.25 - t * 0.42;
        }
      }
    });

    // Update pedestrians within their assigned sidewalk/corner plaza bounds
    const activePeds = pedestrianPool.slice(0, activity.pedestrianCount);
    activePeds.forEach(p => {
      const moveSpeed = isRaining && p.speed === 0 ? 0.14 * (p.dir || 1) : p.speed * (isRaining ? 1.35 : 1.0);
      if (moveSpeed !== 0) {
        p.x += moveSpeed;
        if (p.dir === 1 && p.x > p.maxX) p.x = p.minX;
        if (p.dir === -1 && p.x < p.minX) p.x = p.maxX;
      }
    });

    // PASS 1: Entities BEHIND Tugu Roundabout Island (y < 252)
    activePeds.filter(p => p.y < 252).forEach(p => drawPersonSprite(p, pal, frameTick));
    activeVehicles
      .filter(v => v.y < 252)
      .sort((a, b) => a.y - b.y)
      .forEach(v => drawVehicleItem(v, lightsOn));

    // PASS 2: Tugu Roundabout Island
    drawTuguIsland(pal);

    // PASS 3: Entities IN FRONT OF Tugu Roundabout Island (y >= 252)
    activeVehicles
      .filter(v => v.y >= 252)
      .sort((a, b) => a.y - b.y)
      .forEach(v => drawVehicleItem(v, lightsOn));
    activePeds
      .filter(p => p.y >= 252)
      .sort((a, b) => a.y - b.y)
      .forEach(p => drawPersonSprite(p, pal, frameTick));
  }

  // ==========================================
  // WEATHER & ATMOSPHERIC POST-PROCESSING
  // ==========================================
  const raindrops = Array.from({ length: 160 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    len: 6 + Math.random() * 6,
    speed: 3.8 + Math.random() * 2.2
  }));

  function drawAtmosphere(pal) {
    // Atmospheric tint
    ctx.fillStyle = pal.tint;
    ctx.fillRect(0, 0, W, H);

    // Rain & wet puddle reflections
    if (sceneState.weather === "rain") {
      raindrops.forEach(r => {
        r.x -= 1.3;
        r.y += r.speed;
        if (r.y > H) {
          r.y = -10;
          r.x = Math.random() * (W + 50);
        }
        px(r.x, r.y, 1, r.len, "rgba(224, 242, 254, 0.68)");
      });
    }
  }

  function renderScene() {
    ctx.clearRect(0, 0, W, H);
    const pal = getPalette(sceneState.hour, sceneState.weather);

    drawSky(pal);
    drawArchitecture(pal);
    drawRoundaboutRoad(pal);
    drawTrafficAndPeople(pal);
    drawAtmosphere(pal);
  }

  function renderLoop() {
    renderScene();
    if (!prefersReducedMotion) requestAnimationFrame(renderLoop);
  }

  // ==========================================
  // INTERACTIVE CIRCULAR 24H DIAL
  // ==========================================
  const dialWheel = document.getElementById("dialWheel");
  const dialKnob = document.getElementById("dialKnob");
  const dialTimeText = document.getElementById("dialTimeText");
  const dialPeriodText = document.getElementById("dialPeriodText");
  const bottomStatus = document.getElementById("bottomStatus");

  function updateDialUI() {
    const h = sceneState.hour;
    const hrs = Math.floor(h) % 24;
    const mins = Math.floor((h - Math.floor(h)) * 60);
    const timeStr = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
    const activity = getHourlyActivity(h, sceneState.weather);

    let period = "Midday";
    if (h >= 5 && h < 8) period = "Sunrise";
    else if (h >= 8 && h < 11.5) period = "Morning";
    else if (h >= 11.5 && h < 16.4) period = "Midday";
    else if (h >= 16.4 && h < 18.8) period = "Sunset";
    else period = "Night";

    dialTimeText.textContent = timeStr;
    dialPeriodText.textContent = period;
    bottomStatus.textContent = `TUGU JOGJA • ${timeStr} WIB • ${activity.crowdTag}`;

    const angle = (h / 24) * Math.PI * 2;
    const cx = 80 + 66 * Math.cos(angle);
    const cy = 80 + 66 * Math.sin(angle);
    dialKnob.setAttribute("cx", cx);
    dialKnob.setAttribute("cy", cy);
    if (prefersReducedMotion) renderScene();
  }

  function handleDialDrag(clientX, clientY) {
    const rect = dialWheel.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let angle = Math.atan2(clientY - centerY, clientX - centerX) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;

    sceneState.isManual = true;
    sceneState.hour = (angle / (Math.PI * 2)) * 24;
    updateDialUI();
  }

  let isDragging = false;
  dialWheel.addEventListener("pointerdown", (e) => {
    isDragging = true;
    dialWheel.setPointerCapture(e.pointerId);
    handleDialDrag(e.clientX, e.clientY);
  });
  dialWheel.addEventListener("pointermove", (e) => {
    if (isDragging) handleDialDrag(e.clientX, e.clientY);
  });
  dialWheel.addEventListener("pointerup", () => {
    isDragging = false;
  });

  const weatherBtns = {
    clear: document.getElementById("btnClear"),
    cloudy: document.getElementById("btnOvercast"),
    rain: document.getElementById("btnRain")
  };

  Object.entries(weatherBtns).forEach(([mode, btn]) => {
    btn.addEventListener("click", () => {
      sceneState.weather = mode;
      Object.values(weatherBtns).forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      updateDialUI();
    });
  });

  document.getElementById("btnLive").addEventListener("click", () => {
    sceneState.isManual = false;
    syncSystemClock();
  });

  document.getElementById("toggleDialBtn").addEventListener("click", () => {
    document.getElementById("dialCard").classList.toggle("hidden");
  });

  updateDialUI();
  if (!prefersReducedMotion) setInterval(syncSystemClock, 30000);
  renderLoop();
