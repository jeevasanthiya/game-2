(() => {
  "use strict";

  const COLS = 30;
  const ROWS = 16;
  const TILE = { OPEN: 0, OWNED: 1, TRAIL: 2 };
  const TARGET_CAPTURE = 60;
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const ui = {
    menuScreen: document.getElementById("menu-screen"),
    gameScreen: document.getElementById("game-screen"),
    menuModal: document.getElementById("menu-modal"),
    menuPanel: document.getElementById("menu-panel-content"),
    capture: document.getElementById("capture-value"),
    progress: document.getElementById("capture-progress"),
    lives: document.getElementById("lives-value"),
    lifeDots: document.getElementById("life-dots"),
    shards: document.getElementById("shards-value"),
    playerOutput: document.getElementById("player-output"),
    playerOutputValue: document.getElementById("player-output-value"),
    overlay: document.getElementById("game-overlay"),
    overlayKicker: document.getElementById("overlay-kicker"),
    overlayTitle: document.getElementById("overlay-title"),
    overlayCopy: document.getElementById("overlay-copy"),
    startButton: document.getElementById("start-button"),
    pausedBadge: document.getElementById("paused-badge"),
    objective: document.getElementById("objective-check"),
  };

  const state = {
    mode: "ready",
    grid: [],
    player: { x: 5, y: 12, direction: { x: 0, y: 0 }, queued: { x: 0, y: 0 }, moving: false, accumulator: 0 },
    hazards: [],
    chutes: [],
    claimed: 0,
    lives: 3,
    shards: 0,
    lastTime: 0,
    elapsed: 0,
    arena: { x: 0, y: 0, width: 0, height: 0, cell: 0 },
    stars: [],
    particles: [],
    soundOn: true,
    audioContext: null,
    menuReturnFocus: null,
  };

  function createLevel() {
    state.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(TILE.OPEN));
    for (let y = ROWS - 5; y < ROWS; y += 1) {
      for (let x = 1; x < 7; x += 1) state.grid[y][x] = TILE.OWNED;
    }
    state.player = { x: 4, y: ROWS - 3, direction: { x: 0, y: 0 }, queued: { x: 0, y: 0 }, moving: false, accumulator: 0 };
    state.hazards = [
      { x: 12.5, y: 5.2, vx: 3.1, vy: 2.3, phase: 0.3 },
      { x: 21.3, y: 9.2, vx: -2.6, vy: 2.8, phase: 2.1 },
      { x: 16.4, y: 3.3, vx: 2.5, vy: -2.7, phase: 4.2 },
    ];
    state.chutes = [
      { x: 2.1, color: "mint", phase: 0.2 },
      { x: COLS - 2.1, color: "violet", phase: 2.4 },
    ];
    state.claimed = countOwnedTiles();
    state.lives = 3;
    state.shards = 0;
    state.elapsed = 0;
    state.particles = [];
    state.mode = "ready";
    updateHud();
  }

  function initializeAudio() {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (state.soundOn && !state.audioContext && AudioContextType) state.audioContext = new AudioContextType();
  }

  function playTone(frequency, duration, type) {
    if (!state.soundOn || !state.audioContext) return;
    const oscillator = state.audioContext.createOscillator();
    const volume = state.audioContext.createGain();
    const now = state.audioContext.currentTime;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    volume.gain.setValueAtTime(.035, now);
    volume.gain.exponentialRampToValueAtTime(.001, now + duration);
    oscillator.connect(volume);
    volume.connect(state.audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(bounds.width * ratio);
    canvas.height = Math.round(bounds.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const cell = Math.min(bounds.width / COLS, bounds.height / ROWS);
    state.arena = {
      x: (bounds.width - cell * COLS) / 2,
      y: (bounds.height - cell * ROWS) / 2,
      width: cell * COLS,
      height: cell * ROWS,
      cell,
    };
    state.stars = Array.from({ length: 68 }, (_, index) => ({
      x: ((index * 67.7 + 19) % 997) / 997 * bounds.width,
      y: ((index * 43.3 + 11) % 991) / 991 * bounds.height,
      r: .4 + (index % 4) * .22,
      phase: index * 1.7,
    }));
    render();
  }

  function countOwnedTiles() {
    let total = 0;
    for (const row of state.grid) for (const tile of row) if (tile === TILE.OWNED) total += 1;
    return total;
  }

  function getCapturePercent() {
    return Math.floor((state.claimed / (COLS * ROWS)) * 100);
  }

  function updateHud() {
    const capture = getCapturePercent();
    ui.capture.textContent = String(capture);
    ui.progress.style.width = `${capture}%`;
    ui.lives.innerHTML = `${state.lives} <small>/ 3</small>`;
    Array.from(ui.lifeDots.children).forEach((dot, index) => dot.classList.toggle("lost", index >= state.lives));
    ui.shards.textContent = String(state.shards);
    ui.playerOutput.style.width = `${capture}%`;
    ui.playerOutputValue.textContent = `${String(capture).padStart(2, "0")}%`;
    ui.objective.classList.toggle("complete", capture >= TARGET_CAPTURE);
  }

  function startGame() {
    if (state.mode === "won" || state.mode === "lost") createLevel();
    initializeAudio();
    state.mode = "playing";
    ui.overlay.classList.add("hidden");
    ui.pausedBadge.hidden = true;
    state.lastTime = performance.now();
    requestAnimationFrame(gameLoop);
  }

  function resetGame() {
    createLevel();
    showOverlay("THE HOLLOW IS WAITING", "Make your mark.", "Carve a path through the unclaimed crystal field. Return to your territory to seal the seam.", "BEGIN THE TRIAL");
    render();
  }

  function showOverlay(kicker, title, copy, button) {
    ui.overlayKicker.textContent = kicker;
    ui.overlayTitle.textContent = title;
    ui.overlayCopy.textContent = copy;
    ui.startButton.firstElementChild.textContent = button;
    ui.overlay.classList.remove("hidden");
  }

  function launchGame() {
    closeMenuPanel();
    ui.menuScreen.hidden = true;
    ui.gameScreen.hidden = false;
    resizeCanvas();
    startGame();
  }

  function returnToMenu() {
    if (state.mode === "playing") state.mode = "paused";
    ui.pausedBadge.hidden = true;
    ui.gameScreen.hidden = true;
    ui.menuScreen.hidden = false;
    closeMenuPanel();
  }

  function openMenuPanel(panelName) {
    const panels = {
      levels: `
        <p class="panel-eyebrow">CHOOSE YOUR DESTINATION</p>
        <h2 class="panel-title" id="menu-panel-title">Level selection</h2>
        <p class="panel-description">Every hollow holds a different secret. Your first geode is ready to be awakened.</p>
        <div class="level-list">
          <button class="level-choice" type="button" data-menu-action="enter-level"><span class="level-gem">✧</span><span class="level-info"><strong>The First Geode</strong><small>THE LUMEN CAVERNS · TRIAL 01</small></span><span class="level-status">AVAILABLE</span></button>
          <button class="level-choice" type="button" disabled><span class="level-gem">◇</span><span class="level-info"><strong>The Violet Deep</strong><small>THE SHIMMERING ABYSS · TRIAL 02</small></span><span class="level-status">SEALED</span></button>
          <button class="level-choice" type="button" disabled><span class="level-gem">◇</span><span class="level-info"><strong>Prismheart Sanctum</strong><small>THE ANCIENT VEINS · TRIAL 03</small></span><span class="level-status">SEALED</span></button>
        </div>`,
      howto: `
        <p class="panel-eyebrow">A FIELD GUIDE FOR WANDERERS</p>
        <h2 class="panel-title" id="menu-panel-title">How to play</h2>
        <p class="panel-description">Trace glowing seams through the cavern and claim its light before the shards find you.</p>
        <div class="lesson-list">
          <div class="lesson-item"><span class="lesson-number">01</span><div><strong>Move through the hollow</strong><p>Use W A S D, the arrow keys or the on-screen arrows to guide your explorer.</p></div></div>
          <div class="lesson-item"><span class="lesson-number">02</span><div><strong>Draw a crystal seam</strong><p>Leave your safe geode and trace a path across the open cavern. Return to your territory to close the loop.</p></div></div>
          <div class="lesson-item"><span class="lesson-number">03</span><div><strong>Awaken the geode</strong><p>Claim 60% of the cavern while keeping your exposed path away from the resonant shards.</p></div></div>
        </div>`,
      settings: `
        <p class="panel-eyebrow">TUNE YOUR SURROUNDINGS</p>
        <h2 class="panel-title" id="menu-panel-title">Settings</h2>
        <p class="panel-description">A quiet moment before you descend. Adjust the cavern to your liking.</p>
        <label class="setting-row"><span class="setting-copy"><strong>Sound effects</strong><small>Resonance, discovery and trial sounds</small></span><input class="setting-toggle" id="settings-sound" type="checkbox" role="switch" aria-label="Sound effects" ${state.soundOn ? "checked" : ""}></label>
        <label class="setting-row"><span class="setting-copy"><strong>Reduce motion</strong><small>Soften ambient animation and movement</small></span><input class="setting-toggle" id="settings-motion" type="checkbox" role="switch" aria-label="Reduce motion" ${document.body.classList.contains("reduced-motion") ? "checked" : ""}></label>`,
      credits: `
        <div class="credits-panel">
          <div class="credits-mark" aria-hidden="true">✧</div>
          <p class="panel-eyebrow">A LITTLE LIGHT, MADE WITH CARE</p>
          <h2 class="panel-title" id="menu-panel-title">Credits</h2>
          <p class="panel-description">For every curious soul who follows a glimmer into the dark. Thank you for exploring Crystal Hollow.</p>
          <div class="credits-names"><span><b>WORLD & STORY</b>The Hollow Keepers</span><span><b>CRYSTAL DESIGN</b>Lumen Atelier</span><span><b>SOUND & RESONANCE</b>Echo Chamber</span><span><b>EXPLORER</b>You, of course</span></div>
        </div>`,
    };
    if (!Object.prototype.hasOwnProperty.call(panels, panelName)) return;
    ui.menuPanel.innerHTML = panels[panelName];
    ui.menuModal.hidden = false;
    ui.menuModal.querySelector(".modal-close").focus();
  }

  function closeMenuPanel() {
    if (ui.menuModal.hidden) return;
    ui.menuModal.hidden = true;
    if (ui.menuReturnFocus && ui.menuReturnFocus.isConnected) ui.menuReturnFocus.focus();
    ui.menuReturnFocus = null;
  }

  function setSoundEnabled(enabled) {
    state.soundOn = enabled;
    const gameButton = document.getElementById("sound-toggle");
    const menuButton = document.getElementById("menu-sound-toggle");
    gameButton.classList.toggle("muted", !enabled);
    gameButton.setAttribute("aria-pressed", String(enabled));
    gameButton.setAttribute("aria-label", enabled ? "Mute sound" : "Unmute sound");
    menuButton.classList.toggle("muted", !enabled);
    menuButton.setAttribute("aria-pressed", String(enabled));
    menuButton.setAttribute("aria-label", enabled ? "Mute sound" : "Unmute sound");
    menuButton.querySelector("span").textContent = enabled ? "SOUND ON" : "SOUND OFF";
    const soundSetting = document.getElementById("settings-sound");
    if (soundSetting) soundSetting.checked = enabled;
  }

  function createCaveParticles() {
    const container = document.getElementById("cave-particles");
    const colors = [
      ["#c4f9e9", "rgba(132, 243, 215, .53)"],
      ["#d9c6ff", "rgba(180, 138, 255, .52)"],
      ["#b9dfff", "rgba(124, 180, 255, .49)"],
    ];
    for (let index = 0; index < 42; index += 1) {
      const particle = document.createElement("i");
      const [color, glow] = colors[index % colors.length];
      particle.className = "cave-particle";
      particle.style.left = `${(index * 47 + 13) % 100}%`;
      particle.style.top = `${(index * 67 + 29) % 100}%`;
      particle.style.setProperty("--size", `${1 + index % 3}px`);
      particle.style.setProperty("--delay", `${-((index * 1.73) % 14)}s`);
      particle.style.setProperty("--duration", `${8 + (index % 8)}s`);
      particle.style.setProperty("--drift", `${(index % 2 ? 1 : -1) * (8 + index % 20)}px`);
      particle.style.setProperty("--particle-color", color);
      particle.style.setProperty("--particle-glow", glow);
      container.appendChild(particle);
    }
  }

  function setDirection(dx, dy) {
    if (state.mode !== "playing") return;
    state.player.queued = { x: dx, y: dy };
  }

  function handleInput(event) {
    if (ui.gameScreen.hidden) return;
    const key = event.key.toLowerCase();
    const directions = {
      arrowup: [0, -1], w: [0, -1],
      arrowdown: [0, 1], s: [0, 1],
      arrowleft: [-1, 0], a: [-1, 0],
      arrowright: [1, 0], d: [1, 0],
    };
    if (directions[key]) {
      event.preventDefault();
      setDirection(directions[key][0], directions[key][1]);
      return;
    }
    if (key === " " || key === "escape") {
      event.preventDefault();
      togglePause();
    }
  }

  function togglePause() {
    if (state.mode === "playing") {
      state.mode = "paused";
      ui.pausedBadge.hidden = false;
    } else if (state.mode === "paused") {
      state.mode = "playing";
      ui.pausedBadge.hidden = true;
      state.lastTime = performance.now();
      requestAnimationFrame(gameLoop);
    }
  }

  function updatePlayer(dt) {
    const player = state.player;
    player.accumulator += dt;
    const stepDuration = .105;
    while (player.accumulator >= stepDuration) {
      player.accumulator -= stepDuration;
      if (player.queued.x || player.queued.y) {
        player.direction = { ...player.queued };
        player.queued = { x: 0, y: 0 };
      }
      if (!player.direction.x && !player.direction.y) continue;
      const nextX = player.x + player.direction.x;
      const nextY = player.y + player.direction.y;
      if (nextX < 0 || nextY < 0 || nextX >= COLS || nextY >= ROWS) {
        player.direction = { x: 0, y: 0 };
        continue;
      }
      const nextTile = state.grid[nextY][nextX];
      if (nextTile === TILE.OWNED) {
        if (player.moving) closeTrail();
        player.x = nextX;
        player.y = nextY;
        player.moving = false;
        continue;
      }
      if (nextTile === TILE.TRAIL) {
        loseLife();
        return;
      }
      player.x = nextX;
      player.y = nextY;
      state.grid[nextY][nextX] = TILE.TRAIL;
      player.moving = true;
    }
  }

  function closeTrail() {
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (state.grid[y][x] === TILE.TRAIL) state.grid[y][x] = TILE.OWNED;
      }
    }
    const reachable = new Set();
    const queue = [];
    for (const hazard of state.hazards) {
      const x = Math.floor(hazard.x);
      const y = Math.floor(hazard.y);
      if (isOpen(x, y)) addReachable(x, y, reachable, queue);
    }
    while (queue.length) {
      const { x, y } = queue.pop();
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (isOpen(nx, ny)) addReachable(nx, ny, reachable, queue);
      }
    }
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (state.grid[y][x] === TILE.OPEN && !reachable.has(`${x},${y}`)) state.grid[y][x] = TILE.OWNED;
      }
    }
    state.claimed = countOwnedTiles();
    updateHud();
    playTone(660, .18, "triangle");
    if (getCapturePercent() >= TARGET_CAPTURE) {
      state.mode = "won";
      showOverlay("GEODE AWAKENED", "The hollow is yours.", "You claimed enough crystal to awaken the first geode. The next cavern is calling.", "PLAY AGAIN");
    }
  }

  function isOpen(x, y) {
    return x >= 0 && y >= 0 && x < COLS && y < ROWS && state.grid[y][x] === TILE.OPEN;
  }

  function isHazardSpace(x, y) {
    return x >= 0 && y >= 0 && x < COLS && y < ROWS && state.grid[y][x] !== TILE.OWNED;
  }

  function addReachable(x, y, reachable, queue) {
    const key = `${x},${y}`;
    if (reachable.has(key)) return;
    reachable.add(key);
    queue.push({ x, y });
  }

  function updateHazards(dt) {
    for (const hazard of state.hazards) {
      let nextX = hazard.x + hazard.vx * dt;
      let nextY = hazard.y + hazard.vy * dt;
      if (nextX < .3 || nextX > COLS - .3 || !isHazardSpace(Math.floor(nextX), Math.floor(hazard.y))) {
        hazard.vx *= -1;
        nextX = hazard.x + hazard.vx * dt;
      }
      if (nextY < .3 || nextY > ROWS - .3 || !isHazardSpace(Math.floor(hazard.x), Math.floor(nextY))) {
        hazard.vy *= -1;
        nextY = hazard.y + hazard.vy * dt;
      }
      hazard.x = Math.max(.3, Math.min(COLS - .3, nextX));
      hazard.y = Math.max(.3, Math.min(ROWS - .3, nextY));
    }
  }

  function checkCollisions() {
    for (const hazard of state.hazards) {
      const minX = Math.max(0, Math.floor(hazard.x - 1));
      const maxX = Math.min(COLS - 1, Math.ceil(hazard.x + 1));
      const minY = Math.max(0, Math.floor(hazard.y - 1));
      const maxY = Math.min(ROWS - 1, Math.ceil(hazard.y + 1));
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (state.grid[y][x] === TILE.TRAIL && Math.hypot(hazard.x - (x + .5), hazard.y - (y + .5)) < .58) {
            loseLife();
            return;
          }
        }
      }
      const hx = Math.floor(hazard.x);
      const hy = Math.floor(hazard.y);
      if (isOpen(hx, hy) && Math.random() < .0008) {
        state.shards += 1;
        addSpark(hazard.x, hazard.y, "#c89cff", 5);
        updateHud();
      }
    }
  }

  function loseLife() {
    state.lives -= 1;
    playTone(170, .28, "sawtooth");
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (state.grid[y][x] === TILE.TRAIL) state.grid[y][x] = TILE.OPEN;
      }
    }
    state.player.x = 4;
    state.player.y = ROWS - 3;
    state.player.direction = { x: 0, y: 0 };
    state.player.queued = { x: 0, y: 0 };
    state.player.moving = false;
    state.player.accumulator = 0;
    updateHud();
    if (state.lives <= 0) {
      state.mode = "lost";
      showOverlay("THE SHARDS HAVE WON", "The seam broke.", "Your boundary was struck by a resonant shard. Gather your light and try the trial again.", "RETRY THE TRIAL");
    }
  }

  function addSpark(gridX, gridY, color, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 15 + Math.random() * 35;
      state.particles.push({ x: gridX, y: gridY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .35 + Math.random() * .4, maxLife: .75, color });
    }
  }

  function updateParticles(dt) {
    state.particles = state.particles.filter((particle) => {
      particle.life -= dt;
      particle.x += particle.vx * dt / 32;
      particle.y += particle.vy * dt / 32;
      return particle.life > 0;
    });
  }

  function update(dt) {
    state.elapsed += dt;
    updatePlayer(dt);
    if (state.mode !== "playing") return;
    updateHazards(dt);
    checkCollisions();
    updateParticles(dt);
  }

  function gameLoop(now) {
    if (state.mode !== "playing") {
      render();
      return;
    }
    const dt = Math.min((now - state.lastTime) / 1000, .05);
    state.lastTime = now;
    update(dt);
    render();
    if (state.mode === "playing") requestAnimationFrame(gameLoop);
  }

  function render() {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    ctx.clearRect(0, 0, bounds.width, bounds.height);
    drawCaveBackground(bounds.width, bounds.height);
    drawArena();
    drawChutes();
    drawGrid();
    drawHazards();
    drawPlayer();
    drawParticles();
    drawVignette(bounds.width, bounds.height);
  }

  function drawCaveBackground(width, height) {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "#111d30");
    gradient.addColorStop(.52, "#0b1725");
    gradient.addColorStop(1, "#101c29");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    const { x, y, width: arenaWidth, height: arenaHeight } = state.arena;
    const glow = ctx.createRadialGradient(width * .53, height * .48, 5, width * .53, height * .48, width * .53);
    glow.addColorStop(0, "rgba(54, 127, 132, .12)");
    glow.addColorStop(.55, "rgba(37, 74, 105, .055)");
    glow.addColorStop(1, "rgba(5, 10, 20, .02)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    for (const star of state.stars) {
      const twinkle = .35 + (Math.sin(state.elapsed * 1.2 + star.phase) + 1) * .28;
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = star.phase % 3 < 1 ? "#b3e4e6" : "#b9a7df";
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawCaveCrystal(x * .48, y + arenaHeight * .35, 18, "#3ccfc7", -.2);
    drawCaveCrystal(x + arenaWidth + (width - x - arenaWidth) * .48, y + arenaHeight * .66, 23, "#a978e8", .1);
    drawCaveCrystal(x + arenaWidth * .28, y * .49, 12, "#5489b6", .25);
    drawCaveCrystal(x + arenaWidth * .72, height - (height - y - arenaHeight) * .35, 15, "#4eb8ae", -.25);
    ctx.fillStyle = "rgba(130, 180, 193, .13)";
    ctx.font = "8px 'DM Mono', monospace";
    ctx.fillText("GEODE VEIN  /  04", x + 7, y - 7);
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(177, 145, 220, .17)";
    ctx.fillText("RESONANCE FIELD", x + arenaWidth - 7, y + arenaHeight + 13);
    ctx.textAlign = "left";
  }

  function drawCaveCrystal(x, y, size, color, lean) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);
    ctx.globalAlpha = .45;
    ctx.shadowColor = color;
    ctx.shadowBlur = size * .65;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * .37, -size * .18);
    ctx.lineTo(size * .2, size);
    ctx.lineTo(-size * .22, size * .72);
    ctx.lineTo(-size * .42, -size * .1);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = .55;
    ctx.strokeStyle = "rgba(210,255,250,.5)";
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(0, size * .45);
    ctx.lineTo(size * .2, size);
    ctx.moveTo(0, size * .45);
    ctx.lineTo(-size * .22, size * .72);
    ctx.stroke();
    ctx.restore();
  }

  function drawArena() {
    const { x, y, width, height } = state.arena;
    ctx.fillStyle = "rgba(4, 10, 19, .62)";
    ctx.fillRect(x, y, width, height);
    ctx.save();
    ctx.shadowColor = "rgba(96, 226, 213, .19)";
    ctx.shadowBlur = 13;
    ctx.strokeStyle = "rgba(113, 207, 203, .42)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + .5, y + .5, width - 1, height - 1);
    ctx.restore();
    const corners = [[x, y, 1, 1], [x + width, y, -1, 1], [x, y + height, 1, -1], [x + width, y + height, -1, -1]];
    ctx.strokeStyle = "rgba(136, 239, 218, .68)";
    ctx.lineWidth = 1.5;
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * 11, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * 11);
      ctx.stroke();
    }
  }

  function drawChutes() {
    const { x, y, cell } = state.arena;
    for (const chute of state.chutes) {
      const px = x + chute.x * cell;
      const py = y - 3;
      const mint = chute.color === "mint";
      const color = mint ? "#6eeadd" : "#b98bf4";
      const progress = mint ? getCapturePercent() / 100 : .08 + Math.sin(state.elapsed * .8) * .018;
      const w = cell * 1.2;
      const h = Math.max(13, cell * .67);
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 9;
      roundedRect(px - w / 2, py - h, w, h, 3);
      ctx.fillStyle = "rgba(20, 31, 47, .95)";
      ctx.fill();
      ctx.strokeStyle = mint ? "rgba(110,234,221,.55)" : "rgba(185,139,244,.5)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = mint ? "rgba(110,234,221,.18)" : "rgba(185,139,244,.17)";
      ctx.fillRect(px - w / 2 + 2, py - 4, Math.max(2, (w - 4) * Math.max(.12, progress)), 2);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py - h / 2, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawGrid() {
    const { x, y, cell } = state.arena;
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const px = x + col * cell;
        const py = y + row * cell;
        const tile = state.grid[row][col];
        if (tile === TILE.OWNED) {
          ctx.fillStyle = ((row + col) % 2 === 0) ? "rgba(56, 170, 161, .25)" : "rgba(54, 155, 151, .2)";
          ctx.fillRect(px, py, cell, cell);
          ctx.fillStyle = "rgba(152, 255, 228, .065)";
          ctx.fillRect(px + cell * .18, py + cell * .2, cell * .64, cell * .57);
          if ((row * 17 + col * 31) % 23 === 0) drawTileCrystal(px, py, cell, row + col);
        } else if (tile === TILE.TRAIL) {
          ctx.fillStyle = "rgba(119, 255, 221, .43)";
          ctx.fillRect(px, py, cell, cell);
          ctx.fillStyle = "rgba(219, 255, 242, .24)";
          ctx.fillRect(px + cell * .32, py + cell * .32, cell * .36, cell * .36);
          ctx.shadowColor = "#81ffe1";
          ctx.shadowBlur = 10;
          ctx.strokeStyle = "rgba(178, 255, 231, .88)";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + .5, py + .5, cell - 1, cell - 1);
          ctx.shadowBlur = 0;
        } else if ((row + col) % 7 === 0) {
          ctx.fillStyle = "rgba(105, 149, 169, .035)";
          ctx.fillRect(px, py, cell, cell);
        }
      }
    }
    ctx.beginPath();
    for (let col = 0; col <= COLS; col += 1) {
      const gx = x + col * cell;
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + ROWS * cell);
    }
    for (let row = 0; row <= ROWS; row += 1) {
      const gy = y + row * cell;
      ctx.moveTo(x, gy);
      ctx.lineTo(x + COLS * cell, gy);
    }
    ctx.strokeStyle = "rgba(147, 177, 201, .09)";
    ctx.lineWidth = .6;
    ctx.stroke();
    const baseX = x + 1 * cell;
    const baseY = y + (ROWS - 5) * cell;
    ctx.strokeStyle = "rgba(113, 239, 219, .52)";
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(baseX + .5, baseY + .5, 6 * cell - 1, 5 * cell - 1);
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(144, 237, 220, .65)";
    ctx.font = "7px 'DM Mono', monospace";
    ctx.fillText("YOUR GEODE", baseX + 5, baseY + 10);
  }

  function drawTileCrystal(x, y, cell, seed) {
    const cx = x + cell * (.25 + (seed % 4) * .14);
    const cy = y + cell * (.25 + (seed % 3) * .17);
    ctx.fillStyle = "rgba(136, 248, 221, .29)";
    ctx.beginPath();
    ctx.moveTo(cx, cy - cell * .2);
    ctx.lineTo(cx + cell * .09, cy + cell * .02);
    ctx.lineTo(cx + cell * .03, cy + cell * .2);
    ctx.lineTo(cx - cell * .08, cy + cell * .08);
    ctx.closePath();
    ctx.fill();
  }

  function drawHazards() {
    const { x, y, cell } = state.arena;
    for (const hazard of state.hazards) {
      const px = x + hazard.x * cell;
      const py = y + hazard.y * cell;
      const pulse = 1 + Math.sin(state.elapsed * 5 + hazard.phase) * .1;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(state.elapsed * .8 + hazard.phase);
      ctx.shadowColor = "#ff797d";
      ctx.shadowBlur = 13;
      ctx.fillStyle = "rgba(255, 111, 121, .18)";
      ctx.strokeStyle = "rgba(255, 153, 151, .95)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -cell * .34 * pulse);
      ctx.lineTo(cell * .18, -cell * .06);
      ctx.lineTo(cell * .36, 0);
      ctx.lineTo(cell * .12, cell * .14);
      ctx.lineTo(0, cell * .34 * pulse);
      ctx.lineTo(-cell * .18, cell * .08);
      ctx.lineTo(-cell * .35, 0);
      ctx.lineTo(-cell * .13, -cell * .18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255, 235, 217, .88)";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.2, cell * .055), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPlayer() {
    const { x, y, cell } = state.arena;
    const px = x + (state.player.x + .5) * cell;
    const py = y + (state.player.y + .5) * cell;
    const radius = cell * (.29 + Math.sin(state.elapsed * 5) * .025);
    ctx.save();
    ctx.shadowColor = "#a0ffe8";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "rgba(134, 255, 226, .18)";
    ctx.beginPath();
    ctx.arc(px, py, radius * 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#b9ffe9";
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#f4fff8";
    ctx.beginPath();
    ctx.arc(px - radius * .2, py - radius * .23, radius * .33, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(196, 255, 237, .46)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px, py, radius * 2.15 + Math.sin(state.elapsed * 4) * 1.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    const { x, y, cell } = state.arena;
    for (const particle of state.particles) {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(x + particle.x * cell, y + particle.y * cell, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawVignette(width, height) {
    const gradient = ctx.createRadialGradient(width / 2, height / 2, height * .12, width / 2, height / 2, width * .73);
    gradient.addColorStop(.55, "rgba(3, 8, 16, 0)");
    gradient.addColorStop(1, "rgba(3, 8, 16, .43)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  function roundedRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  }

  function bindEvents() {
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", handleInput);
    document.getElementById("menu-screen").addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const action = target.closest("[data-menu-action]");
      if (action) {
        switch (action.dataset.menuAction) {
          case "play":
          case "enter-level":
            launchGame();
            break;
          case "levels":
          case "howto":
          case "settings":
          case "credits":
            state.menuReturnFocus = action;
            openMenuPanel(action.dataset.menuAction);
            break;
        }
      }
      if (target.closest("[data-modal-close]")) closeMenuPanel();
    });
    document.getElementById("menu-modal").addEventListener("change", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.id === "settings-sound") setSoundEnabled(target.checked);
      if (target.id === "settings-motion") document.body.classList.toggle("reduced-motion", target.checked);
    });
    document.getElementById("menu-sound-toggle").addEventListener("click", () => {
      setSoundEnabled(!state.soundOn);
    });
    document.getElementById("home-button").addEventListener("click", returnToMenu);
    ui.startButton.addEventListener("click", startGame);
    document.getElementById("reset-button").addEventListener("click", resetGame);
    document.getElementById("sound-toggle").addEventListener("click", () => {
      setSoundEnabled(!state.soundOn);
    });
    document.querySelectorAll(".touch-controls button").forEach((button) => {
      const directions = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      const move = (event) => {
        event.preventDefault();
        const [dx, dy] = directions[button.dataset.direction];
        setDirection(dx, dy);
      };
      button.addEventListener("pointerdown", move);
      button.addEventListener("click", move);
    });
    canvas.addEventListener("pointerdown", (event) => {
      if (state.mode !== "playing") return;
      const bounds = canvas.getBoundingClientRect();
      const localX = event.clientX - bounds.left;
      const localY = event.clientY - bounds.top;
      const playerX = state.arena.x + (state.player.x + .5) * state.arena.cell;
      const playerY = state.arena.y + (state.player.y + .5) * state.arena.cell;
      const dx = localX - playerX;
      const dy = localY - playerY;
      setDirection(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0, Math.abs(dy) >= Math.abs(dx) ? Math.sign(dy) : 0);
    });
    ui.menuModal.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenuPanel();
    });
  }

  createLevel();
  createCaveParticles();
  bindEvents();
  resizeCanvas();
})();