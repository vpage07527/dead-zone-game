// ============================================================
// SECTION 1: CONSTANTS & CONFIG
// ============================================================

const CANVAS_W = 800;
const CANVAS_H = 600;

const C = {
  bg:          '#0d0d0d',
  grid:        '#161616',
  player:      '#4cc9f0',
  playerDk:    '#1a7a9a',
  playerBody:  '#2aa8cc',
  gun:         '#9db5bd',
  gunDk:       '#6a8090',
  chaser:      '#e63946',
  chaserDk:    '#8a1520',
  shooter:     '#9b5de5',
  shooterDk:   '#5a2a9a',
  tank:        '#4a9a4a',
  tankDk:      '#1a5a1a',
  zigzag:      '#fb8500',
  zigzagDk:    '#a05000',
  bomber:      '#ffd166',
  bomberDk:    '#b08020',
  bp:          '#4cc9f0',
  be:          '#ff6b6b',
  hpGood:      '#06d6a0',
  hpWarn:      '#ffd166',
  hpCrit:      '#ef233c',
  text:        '#f8f9fa',
  gold:        '#ffd166',
  cyan:        '#00b4d8',
  white:       '#ffffff',
  spark:       '#ffd166',
  blood:       '#cc1020',
  explo:       '#ff6600',
};

// ============================================================
// SECTION 2: GAME STATE
// ============================================================

const STATE = { MENU: 'MENU', PLAYING: 'PLAYING', LEVEL_COMPLETE: 'LEVEL_COMPLETE', GAME_OVER: 'GAME_OVER' };
let gameState = STATE.MENU;
let stateTimer = 0;
let score = 0;
let level = 1;
let highScore = parseInt(localStorage.getItem('deadzone_hs') || '0');
let gameTime = 0;

// ============================================================
// SECTION 3: INPUT
// ============================================================

const keys = {};
const mouse = { x: CANVAS_W / 2, y: CANVAS_H / 2, down: false };

window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (e.code === 'KeyR' && gameState === STATE.GAME_OVER) { gameState = STATE.MENU; }
  if (e.code === 'Enter' && gameState === STATE.MENU) startGame();
  if (e.code === 'Enter' && gameState === STATE.LEVEL_COMPLETE) advanceLevel();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

// ============================================================
// SECTION 4: ENTITY DATA & FACTORIES
// ============================================================

let player = null;
let enemies = [];
let playerBullets = [];
let enemyBullets = [];
let shockwaves = [];

// Particle pool
const MAX_PARTICLES = 300;
const particles = Array.from({ length: MAX_PARTICLES }, () => ({ alive: false }));

// Wave management
let waveQueue = [];
let currentWave = null;
let waveTimer = 0;
let waveNumber = 0;
let totalWaves = 0;
let enemiesDefeated = 0;
let levelSpeedMult = 1.0;
let levelHealthMult = 1.0;
let waveFlashTimer = 0;
let waveFlashText = '';

// ============================================================
// SECTION 5: LEVEL DEFINITIONS
// ============================================================

const LEVELS = [
  {
    waves: [{ type: 'chaser', count: 5, interval: 2.2 }],
    speedMult: 1.0, healthMult: 1.0
  },
  {
    waves: [
      { type: 'chaser', count: 6, interval: 1.8 },
      { type: 'zigzag', count: 4, interval: 2.0 }
    ],
    speedMult: 1.1, healthMult: 1.0
  },
  {
    waves: [
      { type: 'chaser', count: 5, interval: 1.5 },
      { type: 'shooter', count: 3, interval: 3.0 }
    ],
    speedMult: 1.15, healthMult: 1.1
  },
  {
    waves: [
      { type: 'zigzag', count: 6, interval: 1.2 },
      { type: 'tank', count: 2, interval: 4.0 }
    ],
    speedMult: 1.2, healthMult: 1.2
  },
  {
    waves: [
      { type: 'bomber', count: 4, interval: 2.0 },
      { type: 'chaser', count: 8, interval: 1.0 },
      { type: 'shooter', count: 3, interval: 3.0 }
    ],
    speedMult: 1.3, healthMult: 1.3
  }
];

function getLevelConfig(n) {
  if (n <= LEVELS.length) return LEVELS[n - 1];
  const base = LEVELS[4];
  const f = 1 + (n - 5) * 0.15;
  return {
    waves: base.waves.map(w => ({
      type: w.type,
      count: Math.floor(w.count * f),
      interval: Math.max(0.5, w.interval * 0.9)
    })),
    speedMult: Math.min(2.5, base.speedMult + (n - 5) * 0.1),
    healthMult: Math.min(3.0, base.healthMult + (n - 5) * 0.1)
  };
}

// ============================================================
// SECTION 6: ENTITY FACTORIES
// ============================================================

function createPlayer() {
  return {
    x: CANVAS_W / 2, y: CANVAS_H / 2,
    vx: 0, vy: 0,
    speed: 230,
    width: 18, height: 18,
    health: 100, maxHealth: 100,
    gunAngle: 0,
    shootCooldown: 0,
    shootRate: 0.18,
    shootFlashTimer: 0,
    bobTimer: 0,
    invTimer: 0,
    knockVx: 0, knockVy: 0,
    alive: true,
  };
}

const ENEMY_BASE = {
  chaser:  { health: 30,  speed: 90,  width: 20, height: 20, scoreValue: 10, color: C.chaser,  colorDk: C.chaserDk  },
  shooter: { health: 20,  speed: 42,  width: 18, height: 18, scoreValue: 25, color: C.shooter, colorDk: C.shooterDk },
  tank:    { health: 120, speed: 45,  width: 28, height: 28, scoreValue: 50, color: C.tank,    colorDk: C.tankDk    },
  zigzag:  { health: 25,  speed: 125, width: 16, height: 16, scoreValue: 15, color: C.zigzag,  colorDk: C.zigzagDk  },
  bomber:  { health: 40,  speed: 72,  width: 22, height: 22, scoreValue: 30, color: C.bomber,  colorDk: C.bomberDk  },
};

function spawnEnemyAtEdge(type) {
  const base = ENEMY_BASE[type];
  const edge = Math.floor(Math.random() * 4);
  const off = 35;
  let x, y;
  if      (edge === 0) { x = Math.random() * CANVAS_W; y = -off; }
  else if (edge === 1) { x = CANVAS_W + off;            y = Math.random() * CANVAS_H; }
  else if (edge === 2) { x = Math.random() * CANVAS_W; y = CANVAS_H + off; }
  else                 { x = -off;                      y = Math.random() * CANVAS_H; }

  return {
    x, y,
    vx: 0, vy: 0,
    type,
    health:    Math.round(base.health * levelHealthMult),
    maxHealth: Math.round(base.health * levelHealthMult),
    speed:     base.speed * levelSpeedMult,
    width: base.width, height: base.height,
    scoreValue: base.scoreValue,
    color: base.color, colorDk: base.colorDk,
    alive: true,
    flashTimer: 0,
    dying: false, deathTimer: 0,
    angle: 0,
    bobTimer: 0,
    // type-specific
    strafeTimer: 0, strafeDir: 1,
    shootTimer: 1.5 + Math.random() * 0.5,
    fuseFlash: false, fuseTimer: 0,
  };
}

function createBullet(x, y, angle, owner) {
  const speed  = owner === 'player' ? 430 : 200;
  const damage = owner === 'player' ? 20 : 10;
  const radius = owner === 'player' ? 4 : 5;
  const color  = owner === 'player' ? C.bp : C.be;
  return {
    x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius, damage, owner, color,
    alive: true,
    trail: [{ x, y }, { x, y }, { x, y }],
  };
}

function spawnParticle(x, y, type, opts = {}) {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const p = particles[i];
    if (p.alive) continue;
    const angle = opts.angle !== undefined ? opts.angle : Math.random() * Math.PI * 2;
    const speed = opts.speed !== undefined ? opts.speed : 60 + Math.random() * 90;
    const life  = opts.life  !== undefined ? opts.life  : 0.3 + Math.random() * 0.4;
    p.alive   = true;
    p.x       = x;
    p.y       = y;
    p.vx      = Math.cos(angle) * speed;
    p.vy      = Math.sin(angle) * speed;
    p.life    = life;
    p.maxLife = life;
    p.type    = type;
    p.size    = opts.size !== undefined ? opts.size : (type === 'explosion' ? 5 + Math.random() * 4 : 3);
    p.color   = opts.color || (type === 'blood' ? C.blood : type === 'explosion' ? C.explo : C.spark);
    p.gravity = opts.gravity !== undefined ? opts.gravity : (type === 'blood' ? 130 : 0);
    return;
  }
}

function spawnDeathParticles(e) {
  const count = e.type === 'tank' ? 14 : e.type === 'bomber' ? 16 : 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const blood = Math.random() < 0.55;
    spawnParticle(e.x, e.y, blood ? 'blood' : 'spark', {
      angle:   a,
      speed:   60 + Math.random() * 130,
      life:    0.35 + Math.random() * 0.45,
      color:   blood ? C.blood : e.color,
      size:    blood ? 3 : 2,
      gravity: blood ? 150 : 0,
    });
  }
}

function spawnMuzzleFlash(x, y, angle) {
  spawnParticle(x, y, 'muzzle', { angle, speed: 0, life: 0.07, color: C.white, size: 5 });
  for (let i = 0; i < 4; i++) {
    spawnParticle(x, y, 'spark', {
      angle: angle + (Math.random() - 0.5) * 1.0,
      speed: 90 + Math.random() * 70,
      life:  0.07 + Math.random() * 0.09,
      color: '#ffee88',
      size:  2,
    });
  }
}

// ============================================================
// SECTION 7: UPDATE LOGIC
// ============================================================

function updatePlayer(dt) {
  if (!player || !player.alive) return;

  let dx = 0, dy = 0;
  if (keys['ArrowUp']    || keys['KeyW']) dy -= 1;
  if (keys['ArrowDown']  || keys['KeyS']) dy += 1;
  if (keys['ArrowLeft']  || keys['KeyA']) dx -= 1;
  if (keys['ArrowRight'] || keys['KeyD']) dx += 1;
  if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707; }

  // Friction + movement
  player.vx = player.vx * 0.70 + dx * player.speed;
  player.vy = player.vy * 0.70 + dy * player.speed;

  // Knockback
  player.vx += player.knockVx;
  player.vy += player.knockVy;
  player.knockVx *= 0.68;
  player.knockVy *= 0.68;

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Clamp to canvas
  const hw = player.width / 2, hh = player.height / 2;
  player.x = Math.max(hw + 4, Math.min(CANVAS_W - hw - 4, player.x));
  player.y = Math.max(hh + 4, Math.min(CANVAS_H - hh - 4, player.y));

  player.gunAngle = Math.atan2(mouse.y - player.y, mouse.x - player.x);

  const moving = Math.abs(player.vx) > 15 || Math.abs(player.vy) > 15;
  if (moving) player.bobTimer += dt * 9;

  player.shootCooldown    = Math.max(0, player.shootCooldown - dt);
  player.shootFlashTimer  = Math.max(0, player.shootFlashTimer - dt);
  player.invTimer         = Math.max(0, player.invTimer - dt);

  if (mouse.down && player.shootCooldown <= 0) {
    const gx = player.x + Math.cos(player.gunAngle) * 16;
    const gy = player.y + Math.sin(player.gunAngle) * 16;
    playerBullets.push(createBullet(gx, gy, player.gunAngle, 'player'));
    spawnMuzzleFlash(gx + Math.cos(player.gunAngle) * 6, gy + Math.sin(player.gunAngle) * 6, player.gunAngle);
    player.shootCooldown   = player.shootRate;
    player.shootFlashTimer = 0.07;
  }
}

function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;
    if (e.dying) {
      e.deathTimer -= dt;
      if (e.deathTimer <= 0) e.alive = false;
      continue;
    }
    e.flashTimer = Math.max(0, e.flashTimer - dt);
    e.bobTimer += dt * 5;
    switch (e.type) {
      case 'chaser':  aiChaser(e, dt);  break;
      case 'shooter': aiShooter(e, dt); break;
      case 'tank':    aiTank(e, dt);    break;
      case 'zigzag':  aiZigzag(e, dt);  break;
      case 'bomber':  aiBomber(e, dt);  break;
    }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
  }
}

function aiChaser(e, dt) {
  if (!player) return;
  const a = Math.atan2(player.y - e.y, player.x - e.x);
  e.vx = Math.cos(a) * e.speed;
  e.vy = Math.sin(a) * e.speed;
  e.angle = a;
}

function aiShooter(e, dt) {
  if (!player) return;
  const dx = player.x - e.x, dy = player.y - e.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const a = Math.atan2(dy, dx);
  e.angle = a;

  const preferred = 240;
  if (dist < preferred - 25) {
    e.vx = -Math.cos(a) * e.speed;
    e.vy = -Math.sin(a) * e.speed;
  } else if (dist > preferred + 25) {
    e.vx = Math.cos(a) * e.speed;
    e.vy = Math.sin(a) * e.speed;
  } else {
    e.vx = -Math.sin(a) * e.speed * 0.65;
    e.vy =  Math.cos(a) * e.speed * 0.65;
  }

  e.shootTimer -= dt;
  if (e.shootTimer <= 0) {
    e.shootTimer = 1.8 + Math.random() * 0.4;
    const ba = Math.atan2(player.y - e.y, player.x - e.x);
    enemyBullets.push(createBullet(e.x, e.y, ba, 'enemy'));
  }
}

function aiTank(e, dt) {
  if (!player) return;
  const a = Math.atan2(player.y - e.y, player.x - e.x);
  e.vx = Math.cos(a) * e.speed;
  e.vy = Math.sin(a) * e.speed;
  e.angle = a;
}

function aiZigzag(e, dt) {
  if (!player) return;
  e.strafeTimer -= dt;
  if (e.strafeTimer <= 0) {
    e.strafeTimer = 0.3 + Math.random() * 0.2;
    e.strafeDir = -e.strafeDir;
  }
  const a = Math.atan2(player.y - e.y, player.x - e.x);
  const sa = a + e.strafeDir * (Math.PI / 4);
  e.vx = Math.cos(sa) * e.speed;
  e.vy = Math.sin(sa) * e.speed;
  e.angle = a;
}

function aiBomber(e, dt) {
  if (!player) return;
  const dx = player.x - e.x, dy = player.y - e.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const a = Math.atan2(dy, dx);
  e.vx = Math.cos(a) * e.speed;
  e.vy = Math.sin(a) * e.speed;
  e.angle = a;

  e.fuseTimer -= dt;
  if (dist < 140) {
    if (e.fuseTimer <= 0) {
      e.fuseTimer = 0.11;
      e.fuseFlash = !e.fuseFlash;
    }
  } else {
    e.fuseFlash = false;
    e.fuseTimer = 0;
  }
}

function triggerBomberExplosion(e) {
  if (e.dying) return;
  if (player && player.alive) {
    const dx = player.x - e.x, dy = player.y - e.y;
    if (Math.sqrt(dx * dx + dy * dy) < 90) hitPlayer(40, e.x, e.y);
  }
  shockwaves.push({ x: e.x, y: e.y, r: 8, maxR: 95, life: 1.0 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    spawnParticle(e.x, e.y, 'explosion', {
      angle: a, speed: 80 + Math.random() * 110,
      life: 0.5 + Math.random() * 0.3,
      color: i % 2 === 0 ? C.explo : C.bomber, size: 5 + Math.random() * 5,
    });
  }
  for (let i = 0; i < 8; i++) {
    spawnParticle(e.x, e.y, 'spark', {
      angle: Math.random() * Math.PI * 2, speed: 130 + Math.random() * 80,
      life: 0.25 + Math.random() * 0.2, color: C.white, size: 2,
    });
  }
  startDeath(e);
}

function startDeath(e) {
  if (e.dying) return;
  e.dying = true;
  e.deathTimer = 0.32;
  spawnDeathParticles(e);
  score += e.scoreValue;
  enemiesDefeated++;
}

function updateBullets(dt) {
  for (const b of playerBullets) {
    if (!b.alive) continue;
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 5) b.trail.shift();
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < -20 || b.x > CANVAS_W + 20 || b.y < -20 || b.y > CANVAS_H + 20) b.alive = false;
  }
  for (const b of enemyBullets) {
    if (!b.alive) continue;
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 5) b.trail.shift();
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < -20 || b.x > CANVAS_W + 20 || b.y < -20 || b.y > CANVAS_H + 20) b.alive = false;
  }
}

function updateParticles(dt) {
  for (const p of particles) {
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; continue; }
    p.vy += p.gravity * dt;
    p.x  += p.vx * dt;
    p.y  += p.vy * dt;
  }
}

function updateShockwaves(dt) {
  for (const s of shockwaves) {
    s.r    += 220 * dt;
    s.life -= dt * 3.0;
  }
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
  }
}

// ============================================================
// SECTION 8: COLLISION DETECTION
// ============================================================

function circleRect(cx, cy, cr, rx, ry, rw, rh) {
  const nx = Math.max(rx - rw / 2, Math.min(cx, rx + rw / 2));
  const ny = Math.max(ry - rh / 2, Math.min(cy, ry + rh / 2));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < cr * cr;
}

function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return Math.abs(ax - bx) < (aw + bw) / 2 &&
         Math.abs(ay - by) < (ah + bh) / 2;
}

function hitEnemy(e, damage) {
  if (e.dying) return;
  e.health -= damage;
  e.flashTimer = 0.1;
  if (e.health <= 0) {
    if (e.type === 'bomber') triggerBomberExplosion(e);
    else startDeath(e);
  }
}

function hitPlayer(damage, fromX, fromY) {
  if (!player || player.invTimer > 0) return;
  player.health = Math.max(0, player.health - damage);
  player.invTimer = 0.5;
  if (fromX !== undefined) {
    const a = Math.atan2(player.y - fromY, player.x - fromX);
    player.knockVx = Math.cos(a) * 280;
    player.knockVy = Math.sin(a) * 280;
  }
  // Hit sparks on player
  for (let i = 0; i < 4; i++) {
    spawnParticle(player.x, player.y, 'spark', {
      angle: Math.random() * Math.PI * 2, speed: 60 + Math.random() * 80,
      life: 0.15, color: C.be, size: 2,
    });
  }
  if (player.health <= 0) player.alive = false;
}

function checkCollisions() {
  if (!player) return;

  // Player bullets vs enemies
  for (const b of playerBullets) {
    if (!b.alive) continue;
    for (const e of enemies) {
      if (!e.alive || e.dying) continue;
      if (circleRect(b.x, b.y, b.radius, e.x, e.y, e.width, e.height)) {
        hitEnemy(e, b.damage);
        for (let i = 0; i < 4; i++) {
          spawnParticle(b.x, b.y, 'spark', {
            angle: Math.atan2(-b.vy, -b.vx) + (Math.random() - 0.5) * 2,
            speed: 50 + Math.random() * 90, life: 0.12 + Math.random() * 0.12,
            color: e.color, size: 2,
          });
        }
        b.alive = false;
        break;
      }
    }
  }

  // Enemy bullets vs player
  if (player.alive) {
    for (const b of enemyBullets) {
      if (!b.alive) continue;
      if (circleRect(b.x, b.y, b.radius, player.x, player.y, player.width, player.height)) {
        hitPlayer(b.damage, b.x, b.y);
        b.alive = false;
      }
    }
  }

  // Enemy contact damage
  if (player.alive && player.invTimer <= 0) {
    for (const e of enemies) {
      if (!e.alive || e.dying) continue;
      if (rectOverlap(player.x, player.y, player.width, player.height, e.x, e.y, e.width, e.height)) {
        const dmg = e.type === 'tank' ? 30 : e.type === 'bomber' ? 25 : 15;
        hitPlayer(dmg, e.x, e.y);
        if (e.type === 'bomber') triggerBomberExplosion(e);
        break;
      }
    }
  }
}

// ============================================================
// SECTION 9: WAVE & LEVEL MANAGEMENT
// ============================================================

function loadLevel(n) {
  const cfg = getLevelConfig(n);
  levelSpeedMult  = cfg.speedMult;
  levelHealthMult = cfg.healthMult;
  waveQueue = cfg.waves.map(w => ({ ...w, spawnedCount: 0 }));
  totalWaves = waveQueue.length;
  waveNumber = 0;
  currentWave = null;
  waveTimer = 0;
  enemiesDefeated = 0;
  enemies = [];
  playerBullets = [];
  enemyBullets = [];
  shockwaves = [];
  particles.forEach(p => { p.alive = false; });
  advanceWave();
}

function advanceWave() {
  if (waveQueue.length === 0) { currentWave = null; return; }
  currentWave = waveQueue.shift();
  currentWave.spawnedCount = 0;
  waveTimer = 0.5; // small delay before first spawn
  waveNumber++;
  if (totalWaves > 1) {
    waveFlashText  = 'WAVE ' + waveNumber + ' / ' + totalWaves;
    waveFlashTimer = 1.5;
  }
}

function updateWaveSpawner(dt) {
  if (!currentWave) return;
  waveTimer -= dt;
  if (waveTimer <= 0 && currentWave.spawnedCount < currentWave.count) {
    enemies.push(spawnEnemyAtEdge(currentWave.type));
    currentWave.spawnedCount++;
    waveTimer = currentWave.interval;
  }
  if (currentWave.spawnedCount >= currentWave.count) {
    if (waveQueue.length > 0) advanceWave();
    else currentWave = null;
  }
}

function allEnemiesClear() {
  if (currentWave !== null) return false;
  if (waveQueue.length > 0) return false;
  return enemies.every(e => !e.alive || e.dying);
}

// ============================================================
// SECTION 10: SPRITE DRAWING
// ============================================================

function r(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function colSet(ctx, flash, color) {
  ctx.fillStyle = flash ? C.white : color;
}

function drawPlayer(ctx) {
  if (!player) return;
  if (player.invTimer > 0 && Math.floor(player.invTimer * 18) % 2 === 0) return;

  const { x, y, gunAngle, bobTimer, shootFlashTimer } = player;
  const bob = Math.sin(bobTimer) * 1.8;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y + bob));

  // Legs
  r(ctx, -7,  8,  5,  8, '#124a62');
  r(ctx,  3,  8,  5,  8, '#124a62');
  r(ctx, -6, 14,  4,  2, C.playerDk);
  r(ctx,  3, 14,  4,  2, C.playerDk);

  // Body
  r(ctx, -9,  -3, 18, 12, C.playerDk);
  r(ctx, -8,  -4, 16, 12, C.playerBody);
  r(ctx, -7,   0, 14,  5, C.playerDk);  // shading
  r(ctx, -4,  -2,  8,  5, '#1e90b0');   // chest plate

  // Head
  r(ctx, -6, -14, 12, 11, C.playerDk);
  r(ctx, -5, -15, 10, 11, C.player);
  r(ctx, -4, -13,  8,  5, '#88ddff');   // visor
  r(ctx, -3, -12,  6,  2, '#ddf8ff');   // visor highlight

  // Gun arm — rotates with mouse
  ctx.rotate(gunAngle);
  r(ctx,  3,  -3, 10,  5, C.gun);
  r(ctx, 11,  -2, 10,  3, '#6a8090');
  r(ctx, 19,  -2,  5,  2, '#444');

  // Muzzle flash
  if (shootFlashTimer > 0) {
    const a = Math.min(1, shootFlashTimer / 0.07);
    ctx.globalAlpha = a;
    r(ctx, 23, -5,  7, 10, C.white);
    r(ctx, 21, -7, 11,  4, C.white);
    r(ctx, 21,  3, 11,  4, C.white);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawEnemy(ctx, e) {
  if (!e.alive) return;
  const scale = e.dying ? Math.max(0, e.deathTimer / 0.32) : 1.0;
  const flash = e.flashTimer > 0;

  ctx.save();
  ctx.globalAlpha = scale;
  ctx.translate(Math.round(e.x), Math.round(e.y));
  ctx.scale(scale, scale);
  ctx.rotate(e.angle + Math.PI / 2);

  switch (e.type) {
    case 'chaser':  drawChaser(ctx, e, flash);  break;
    case 'shooter': drawShooter(ctx, e, flash); break;
    case 'tank':    drawTank(ctx, e, flash);    break;
    case 'zigzag':  drawZigzag(ctx, e, flash);  break;
    case 'bomber':  drawBomber(ctx, e, flash);  break;
  }

  ctx.restore();

  // Health bar (only for high-HP enemies)
  if (!e.dying && e.maxHealth >= 60) {
    const bw = e.width + 10;
    const bx = e.x - bw / 2;
    const by = e.y - e.height / 2 - 9;
    ctx.fillStyle = '#222';
    ctx.fillRect(bx, by, bw, 4);
    const pct = e.health / e.maxHealth;
    ctx.fillStyle = pct > 0.5 ? C.hpGood : pct > 0.25 ? C.hpWarn : C.hpCrit;
    ctx.fillRect(bx, by, bw * pct, 4);
  }
}

function drawChaser(ctx, e, flash) {
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect(-9,  3, 18,  9);  // legs
  colSet(ctx, flash, e.color);
  ctx.fillRect(-8, -8, 16, 12);  // body
  ctx.fillRect(-6,-14, 12,  8);  // head
  colSet(ctx, flash, '#ff8888');
  ctx.fillRect(-4,-12,  8,  4);  // face
  colSet(ctx, flash, '#cc0000');
  ctx.fillRect(-3,-11,  2,  3);  // eye L
  ctx.fillRect( 1,-11,  2,  3);  // eye R
}

function drawShooter(ctx, e, flash) {
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect(-7,-14, 14, 22);  // robe outer
  colSet(ctx, flash, e.color);
  ctx.fillRect(-6,-13, 12, 18);  // robe
  ctx.fillRect(-5,-18, 10,  6);  // head
  colSet(ctx, flash, '#cc99ff');
  ctx.fillRect(-3,-17,  6,  4);  // visor
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect( 5,  -7, 13,  3); // gun barrel
  ctx.fillRect( 5,  -9,  7,  7); // gun body
  colSet(ctx, flash, '#888');
  ctx.fillRect( 4,  -8,  4,  5); // grip
}

function drawTank(ctx, e, flash) {
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect(-14,-14, 28, 28);  // outer armour
  colSet(ctx, flash, e.color);
  ctx.fillRect(-12,-12, 24, 24);
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect( -9, -5, 18, 10);  // body indent
  // studs
  ctx.fillRect(-13,-13,  5,  5);
  ctx.fillRect(  8,-13,  5,  5);
  ctx.fillRect(-13,  8,  5,  5);
  ctx.fillRect(  8,  8,  5,  5);
  colSet(ctx, flash, '#88cc88');
  ctx.fillRect(-10,  -9, 20,  7);  // visor panel
  ctx.fillRect( -7,  -8, 14,  4);  // visor inner
}

function drawZigzag(ctx, e, flash) {
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect(-8,-13, 16, 26);  // body core
  colSet(ctx, flash, e.color);
  ctx.fillRect(-6,-15, 12, 12);  // nose
  ctx.fillRect(-5, -3, 10, 14);  // tail
  colSet(ctx, flash, '#ffcc44');
  ctx.fillRect(-3,-13,  6,  7);  // glow core
  colSet(ctx, flash, e.color);
  ctx.fillRect(-15, -3,  9,  6); // wing L
  ctx.fillRect(  6, -3,  9,  6); // wing R
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect(-14,  1,  8,  2); // wing trim L
  ctx.fillRect(  6,  1,  8,  2); // wing trim R
}

function drawBomber(ctx, e, flash) {
  const fuseColor = e.fuseFlash ? '#ffff00' : '#ff9900';
  colSet(ctx, flash, e.colorDk);
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
  colSet(ctx, flash, e.color);
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
  // skull-ish face
  colSet(ctx, flash, e.colorDk);
  ctx.fillRect(-5, -5, 10,  8);
  colSet(ctx, flash, e.color);
  ctx.fillRect(-3, -3,  2,  3); // eye L
  ctx.fillRect( 1, -3,  2,  3); // eye R
  ctx.fillRect(-2,  1,  4,  2); // mouth
  // fuse
  ctx.fillStyle = flash ? C.white : '#888';
  ctx.fillRect(-1,-14,  2,  5);
  ctx.fillStyle = fuseColor;
  ctx.fillRect(-2,-17,  4,  4);
}

function drawBullet(ctx, b) {
  if (!b.alive) return;
  // Trail
  for (let i = 0; i < b.trail.length; i++) {
    const t = b.trail[i];
    const a = (i / b.trail.length) * 0.45;
    const s = b.radius * ((i + 1) / b.trail.length);
    ctx.globalAlpha = a;
    ctx.fillStyle = b.color;
    ctx.fillRect(t.x - s / 2, t.y - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
  // Core
  ctx.fillStyle = C.white;
  const r = b.radius;
  ctx.fillRect(b.x - r / 2, b.y - r / 2, r, r);
  ctx.fillStyle = b.color;
  ctx.fillRect(b.x - r / 2 + 1, b.y - r / 2 + 1, r - 2, r - 2);
}

function drawParticle(ctx, p) {
  if (!p.alive) return;
  const a = Math.max(0, p.life / p.maxLife);
  ctx.globalAlpha = a;
  ctx.fillStyle = p.color;
  if (p.type === 'muzzle') {
    const s = p.size;
    ctx.fillRect(p.x - s,   p.y - 1,   s * 2, 2);
    ctx.fillRect(p.x - 1,   p.y - s,   2, s * 2);
    ctx.fillRect(p.x - s * 0.7, p.y - s * 0.7, s * 0.7 * 2, s * 0.7 * 2);
  } else {
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawShockwave(ctx, s) {
  ctx.globalAlpha = Math.max(0, s.life) * 0.65;
  ctx.strokeStyle = '#ffaa44';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawGrid(ctx) {
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x <= CANVAS_W; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, CANVAS_H); ctx.stroke();
  }
  for (let y = 0; y <= CANVAS_H; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); ctx.stroke();
  }
}

// ============================================================
// SECTION 11: HUD & OVERLAYS
// ============================================================

function drawHUD(ctx) {
  // Score
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = C.gold;
  ctx.fillText('SCORE: ' + String(score).padStart(6, '0'), CANVAS_W / 2, 28);

  // Level
  ctx.textAlign = 'left';
  ctx.fillStyle = C.text;
  ctx.fillText('LVL ' + level, 16, 28);

  // Enemy count
  let remaining = enemies.filter(e => e.alive && !e.dying).length;
  remaining += currentWave ? (currentWave.count - currentWave.spawnedCount) : 0;
  remaining += waveQueue.reduce((s, w) => s + w.count, 0);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.cyan;
  ctx.fillText('ENEMIES: ' + remaining, CANVAS_W - 16, 28);

  // Health bar
  if (player) {
    const bw = 180, bh = 14, bx = 16, by = CANVAS_H - 30;
    ctx.fillStyle = '#111';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    const pct = player.health / player.maxHealth;
    const hcol = pct > 0.6 ? C.hpGood : pct > 0.3 ? C.hpWarn : C.hpCrit;
    let ha = 1;
    if (pct < 0.25) ha = 0.55 + 0.45 * Math.sin(gameTime * 10);
    ctx.globalAlpha = ha;
    ctx.fillStyle = hcol;
    ctx.fillRect(bx, by, bw * pct, bh);
    ctx.globalAlpha = 1;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.text;
    ctx.fillText('HP', bx + 5, by + 11);
  }

  // Wave flash
  if (waveFlashTimer > 0 && waveFlashText) {
    const a = Math.min(1, waveFlashTimer) * Math.min(1, waveFlashTimer * 4);
    ctx.globalAlpha = a;
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = C.gold;
    ctx.fillText(waveFlashText, CANVAS_W / 2, CANVAS_H / 2 - 30);
    ctx.globalAlpha = 1;
  }

  drawCrosshair(ctx);
}

function drawCrosshair(ctx) {
  const { x, y } = mouse;
  ctx.strokeStyle = C.white;
  ctx.lineWidth = 1.5;
  const len = 8, gap = 4;
  ctx.beginPath();
  ctx.moveTo(x - gap - len, y); ctx.lineTo(x - gap, y);
  ctx.moveTo(x + gap,       y); ctx.lineTo(x + gap + len, y);
  ctx.moveTo(x, y - gap - len); ctx.lineTo(x, y - gap);
  ctx.moveTo(x, y + gap);       ctx.lineTo(x, y + gap + len);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.stroke();
}

function drawMenuScreen(ctx) {
  ctx.fillStyle = 'rgba(0,0,0,0.88)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < CANVAS_H; y += 4) ctx.fillRect(0, y, CANVAS_W, 2);

  // Title shadow + text
  const pulse = 0.82 + 0.18 * Math.sin(gameTime * 2.5);
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.font = 'bold 68px monospace';
  ctx.fillStyle = '#880000';
  ctx.fillText('DEAD', CANVAS_W / 2 + 3, 193);
  ctx.fillStyle = C.chaser;
  ctx.fillText('DEAD', CANVAS_W / 2, 190);
  ctx.fillStyle = '#005577';
  ctx.fillText('ZONE', CANVAS_W / 2 + 3, 263);
  ctx.fillStyle = C.player;
  ctx.fillText('ZONE', CANVAS_W / 2, 260);
  ctx.globalAlpha = 1;

  ctx.font = '15px monospace';
  ctx.fillStyle = '#555';
  ctx.fillText('A RETRO TOP-DOWN SHOOTER', CANVAS_W / 2, 296);

  // Enemy type legend
  const types = [
    { label: 'CHASER',  color: C.chaser  },
    { label: 'SHOOTER', color: C.shooter },
    { label: 'TANK',    color: C.tank    },
    { label: 'ZIGZAG',  color: C.zigzag  },
    { label: 'BOMBER',  color: C.bomber  },
  ];
  ctx.font = '12px monospace';
  const totalW = types.length * 110;
  const startX = (CANVAS_W - totalW) / 2 + 55;
  types.forEach((t, i) => {
    ctx.fillStyle = t.color;
    ctx.fillRect(startX + i * 110 - 30, 330, 12, 12);
    ctx.fillStyle = '#555';
    ctx.textAlign = 'left';
    ctx.fillText(t.label, startX + i * 110 - 14, 341);
  });

  ctx.font = '13px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#444';
  ctx.fillText('ARROW KEYS / WASD  ·  MOUSE AIM  ·  CLICK FIRE', CANVAS_W / 2, 380);

  if (highScore > 0) {
    ctx.font = 'bold 17px monospace';
    ctx.fillStyle = C.gold;
    ctx.fillText('BEST: ' + String(highScore).padStart(6, '0'), CANVAS_W / 2, 425);
  }

  // Blinking prompt
  if (Math.floor(gameTime * 2) % 2 === 0) {
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = C.text;
    ctx.fillText('CLICK OR PRESS ENTER TO PLAY', CANVAS_W / 2, 476);
  }

  ctx.font = '11px monospace';
  ctx.fillStyle = '#2a2a2a';
  ctx.fillText('5 ENEMY TYPES  ·  INFINITE LEVELS  ·  HIGH SCORE TRACKING', CANVAS_W / 2, CANVAS_H - 14);
}

function drawLevelCompleteScreen(ctx) {
  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.font = 'bold 50px monospace';
  ctx.fillStyle = C.hpGood;
  ctx.fillText('LEVEL COMPLETE!', CANVAS_W / 2, CANVAS_H / 2 - 60);
  ctx.font = 'bold 26px monospace';
  ctx.fillStyle = C.gold;
  ctx.fillText('SCORE: ' + String(score).padStart(6, '0'), CANVAS_W / 2, CANVAS_H / 2 - 5);
  ctx.font = '20px monospace';
  ctx.fillStyle = '#06d6a0';
  ctx.fillText('+25 HP RESTORED', CANVAS_W / 2, CANVAS_H / 2 + 35);
  ctx.font = '18px monospace';
  ctx.fillStyle = C.text;
  ctx.fillText('ENTERING LEVEL ' + (level + 1) + '...', CANVAS_W / 2, CANVAS_H / 2 + 72);
  ctx.font = '13px monospace';
  ctx.fillStyle = '#444';
  ctx.fillText('PRESS ENTER TO SKIP', CANVAS_W / 2, CANVAS_H / 2 + 104);
}

function drawGameOverScreen(ctx) {
  ctx.fillStyle = 'rgba(0,0,0,0.90)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.font = 'bold 60px monospace';
  ctx.fillStyle = C.hpCrit;
  ctx.fillText('GAME OVER', CANVAS_W / 2, CANVAS_H / 2 - 70);
  ctx.font = 'bold 24px monospace';
  ctx.fillStyle = C.gold;
  ctx.fillText('SCORE: ' + String(score).padStart(6, '0'), CANVAS_W / 2, CANVAS_H / 2 - 10);
  ctx.font = '18px monospace';
  ctx.fillStyle = C.text;
  ctx.fillText('REACHED LEVEL ' + level, CANVAS_W / 2, CANVAS_H / 2 + 30);
  if (score > 0 && score >= highScore) {
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = C.gold;
    ctx.fillText('NEW HIGH SCORE!', CANVAS_W / 2, CANVAS_H / 2 + 68);
  } else if (highScore > 0) {
    ctx.font = '15px monospace';
    ctx.fillStyle = '#555';
    ctx.fillText('BEST: ' + String(highScore).padStart(6, '0'), CANVAS_W / 2, CANVAS_H / 2 + 68);
  }
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = C.text;
  ctx.fillText('PRESS R TO RETURN TO MENU', CANVAS_W / 2, CANVAS_H / 2 + 112);
}

// ============================================================
// SECTION 12: GAME LOOP & INIT
// ============================================================

function startGame() {
  gameState = STATE.PLAYING;
  score = 0;
  level = 1;
  player = createPlayer();
  loadLevel(1);
}

function advanceLevel() {
  level++;
  if (player) player.health = Math.min(player.maxHealth, player.health + 25);
  gameState = STATE.PLAYING;
  loadLevel(level);
}

function update(dt) {
  gameTime += dt;
  waveFlashTimer = Math.max(0, waveFlashTimer - dt);

  if (gameState === STATE.MENU) return;

  if (gameState === STATE.LEVEL_COMPLETE) {
    stateTimer -= dt;
    if (stateTimer <= 0) advanceLevel();
    return;
  }

  if (gameState === STATE.GAME_OVER) return;

  // PLAYING
  updatePlayer(dt);
  updateEnemies(dt);
  updateBullets(dt);
  updateParticles(dt);
  updateShockwaves(dt);
  checkCollisions();
  updateWaveSpawner(dt);

  // Prune dead entities
  enemies       = enemies.filter(e => e.alive);
  playerBullets = playerBullets.filter(b => b.alive);
  enemyBullets  = enemyBullets.filter(b => b.alive);

  if (allEnemiesClear()) {
    gameState  = STATE.LEVEL_COMPLETE;
    stateTimer = 2.5;
  }

  if (player && !player.alive) {
    gameState = STATE.GAME_OVER;
    if (score > highScore) {
      highScore = score;
      localStorage.setItem('deadzone_hs', highScore);
    }
  }
}

function render(ctx) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  drawGrid(ctx);

  if (gameState === STATE.MENU) {
    drawMenuScreen(ctx);
    return;
  }

  // Ground particles (blood)
  for (const p of particles) {
    if (p.alive && p.type === 'blood') drawParticle(ctx, p);
  }

  // Shockwaves
  for (const s of shockwaves) drawShockwave(ctx, s);

  // Enemies
  for (const e of enemies) drawEnemy(ctx, e);

  // Bullets
  for (const b of playerBullets) drawBullet(ctx, b);
  for (const b of enemyBullets)  drawBullet(ctx, b);

  // Player
  if (player) drawPlayer(ctx);

  // Air particles
  for (const p of particles) {
    if (p.alive && p.type !== 'blood') drawParticle(ctx, p);
  }

  // HUD
  drawHUD(ctx);

  // Overlays
  if (gameState === STATE.LEVEL_COMPLETE) drawLevelCompleteScreen(ctx);
  if (gameState === STATE.GAME_OVER)      drawGameOverScreen(ctx);
}

// ---- Canvas setup ----

const canvas = document.getElementById('canvas');
const ctx    = canvas.getContext('2d');
canvas.style.cursor = 'none';

canvas.addEventListener('mousemove', e => {
  const rect   = canvas.getBoundingClientRect();
  const scaleX = CANVAS_W / rect.width;
  const scaleY = CANVAS_H / rect.height;
  mouse.x = (e.clientX - rect.left) * scaleX;
  mouse.y = (e.clientY - rect.top)  * scaleY;
});
canvas.addEventListener('mousedown', () => {
  mouse.down = true;
  if (gameState === STATE.MENU) startGame();
});
canvas.addEventListener('mouseup',   () => { mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ---- Main loop ----

let lastTime = 0;
function gameLoop(ts) {
  const dt = Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;
  update(dt);
  render(ctx);
  requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);
