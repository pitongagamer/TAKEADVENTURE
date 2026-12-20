const express = require('express');
const http = require('http');
const cors = require('cors');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
app.use(cors());

// Disponibiliza o jogo na raiz do repositorio, sem expor a pasta do servidor.
const gameRoot = path.resolve(__dirname, '..');
app.use((req, res, next) => {
  let pathname;
  try { pathname = decodeURIComponent(req.path).replace(/\\/g, '/'); }
  catch { return res.sendStatus(400); }
  const parts = pathname.split('/');
  if (parts.some(part => /^(server|node_modules)$/i.test(part) || part.startsWith('.'))) {
    return res.sendStatus(404);
  }
  next();
});
app.use('/assets/mobile',express.static(path.join(gameRoot,'assets/mobile'),{maxAge:'7d'}));
app.use(express.static(gameRoot, { dotfiles: 'ignore', index: 'index.html' }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const MAX_PLAYERS = 5;
const HERO_COUNT = 6;
const BG_COUNT = 12;
const CHUNK_WIDTH = 1280;
const WORLD_WIDTH = BG_COUNT * CHUNK_WIDTH;
const DOOR_X = WORLD_WIDTH - 190;
const LANE_TOP = 355;
const LANE_BOTTOM = 515;
const PLAYER_BASE_HEIGHT = 96;
const SERVER_TICK_MS = 50;

const PLAYER_COLORS = {
  1: '#ffcc00',
  2: '#38bdf8',
  3: '#4dff88',
  4: '#ef4444',
  5: '#a855f7'
};

const ENEMY_TEMPLATES = [
  { name: 'CLIENTE ATRITADO', hp: 72, speed: 1.85, power: 11, score: 150, w: 44, h: Math.round(PLAYER_BASE_HEIGHT * 0.96), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.96), scaleFactor: 0.96, capangaRow: 0, dashChance: 0.18, strafeChance: 0.30, knockback: 20 },
  { name: 'CLIENTE ATRITADA', hp: 70, speed: 2.35, power: 13, score: 150, w: 42, h: Math.round(PLAYER_BASE_HEIGHT * 0.93), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.93), scaleFactor: 0.93, capangaRow: 1, dashChance: 0.25, strafeChance: 0.42, knockback: 18 },
  { name: 'GERENTE SANTANDER', hp: 115, speed: 2.1, power: 19, score: 300, w: 46, h: Math.round(PLAYER_BASE_HEIGHT * 1.00), spriteH: Math.round(PLAYER_BASE_HEIGHT * 1.00), scaleFactor: 1.00, capangaRow: 2, dashChance: 0.32, strafeChance: 0.36, knockback: 28 },
  { name: 'LUTADOR DE SUMÔ', hp: 210, speed: 1.2, power: 32, score: 500, w: 54, h: Math.round(PLAYER_BASE_HEIGHT * 1.08), spriteH: Math.round(PLAYER_BASE_HEIGHT * 1.08), scaleFactor: 1.08, capangaRow: 3, dashChance: 0.24, strafeChance: 0.18, knockback: 46 },
  { name: 'NINJA FRACO', hp: 82, speed: 2.85, power: 14, score: 200, w: 44, h: Math.round(PLAYER_BASE_HEIGHT * 0.95), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.95), scaleFactor: 0.95, capangaRow: 4, dashChance: 0.38, strafeChance: 0.55, knockback: 18 },
  { name: 'NINJA MÉDIO', hp: 112, speed: 3.15, power: 21, score: 250, w: 46, h: Math.round(PLAYER_BASE_HEIGHT * 0.98), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.98), scaleFactor: 0.98, capangaRow: 5, dashChance: 0.48, strafeChance: 0.52, knockback: 26 },
  { name: 'NINJA FORTE', hp: 148, speed: 3.4, power: 28, score: 350, w: 48, h: Math.round(PLAYER_BASE_HEIGHT * 1.00), spriteH: Math.round(PLAYER_BASE_HEIGHT * 1.00), scaleFactor: 1.00, capangaRow: 6, dashChance: 0.58, strafeChance: 0.60, knockback: 34, throwsBombs: true }
];

function getBgDifficultyProfile(bgNum) {
  if (bgNum <= 2) {
    return { bgNum, level: 'FÁCIL', baseCount: 4, hpMult: 0.80, dmgMult: 0.78, speedMult: 0.88, bombCooldownBase: 145, aiCooldownBase: 58, pool: [0, 1, 4] };
  }
  if (bgNum <= 4) {
    return { bgNum, level: 'MODERADA', baseCount: 6, hpMult: 0.95, dmgMult: 0.95, speedMult: 0.98, bombCooldownBase: 125, aiCooldownBase: 46, pool: [0, 1, 2, 4, 5] };
  }
  if (bgNum <= 6) {
    return { bgNum, level: 'INTERMEDIÁRIA', baseCount: 8, hpMult: 1.12, dmgMult: 1.12, speedMult: 1.06, bombCooldownBase: 108, aiCooldownBase: 38, pool: [0, 1, 2, 3, 4, 5] };
  }
  if (bgNum <= 8) {
    return { bgNum, level: 'DIFÍCIL', baseCount: 10, hpMult: 1.28, dmgMult: 1.28, speedMult: 1.14, bombCooldownBase: 92, aiCooldownBase: 32, pool: [2, 3, 4, 5, 6] };
  }
  if (bgNum <= 10) {
    return { bgNum, level: 'MUITO DIFÍCIL', baseCount: 12, hpMult: 1.45, dmgMult: 1.45, speedMult: 1.22, bombCooldownBase: 76, aiCooldownBase: 26, pool: [2, 3, 5, 6] };
  }
  if (bgNum === 11) {
    return { bgNum, level: 'EXTREMA', baseCount: 14, hpMult: 1.62, dmgMult: 1.62, speedMult: 1.28, bombCooldownBase: 64, aiCooldownBase: 22, pool: [2, 3, 5, 6] };
  }
  return { bgNum, level: 'FINAL', baseCount: 16, hpMult: 1.80, dmgMult: 1.80, speedMult: 1.35, bombCooldownBase: 54, aiCooldownBase: 18, pool: [2, 3, 5, 6] };
}

function getPlayerCountMultiplier(playerCount) {
  return Number(playerCount) >= 3 ? 1.5 : 1.0;
}

function buildMobSpawnsForAnchor(anchor, wIdx, playerCount = 1) {
  const bgNum = Math.min(BG_COUNT, Math.max(1, Math.floor(anchor.baseX / CHUNK_WIDTH) + 1));
  const prof = getBgDifficultyProfile(bgNum);
  const countMult = getPlayerCountMultiplier(playerCount);
  const totalCount = Math.max(1, Math.round(prof.baseCount * countMult));
  const spawns = [];

  for (let i = 0; i < totalCount; i++) {
    const type = prof.pool[(wIdx + i) % prof.pool.length];
    const laneY = LANE_TOP + ((i * 29 + wIdx * 17) % (LANE_BOTTOM - LANE_TOP + 1));
    const sideRoll = i % 3;
    const x = sideRoll === 0
      ? Math.max(80, anchor.lockX - 110 - (i * 56))
      : (sideRoll === 1
        ? anchor.baseX + (i * 96) + ((wIdx + i) % 3) * 34
        : Math.min(WORLD_WIDTH - 120, anchor.baseX + 260 + ((i % 4) * 150)));

    spawns.push({
      type,
      x,
      y: Math.max(LANE_TOP, Math.min(LANE_BOTTOM, laneY)),
      spawnOrigin: sideRoll === 0 ? 'left' : (sideRoll === 2 ? 'door' : 'right'),
      bgNum,
      hpMult: prof.hpMult,
      dmgMult: prof.dmgMult,
      speedMult: prof.speedMult,
      bombCooldownBase: prof.bombCooldownBase,
      aiCooldownBase: prof.aiCooldownBase
    });
  }

  return spawns;
}

const MOB_ANCHORS = [
  { triggerX: 240, lockX: 40, baseX: 760 },
  { triggerX: 1150, lockX: 950, baseX: 1720 },
  { triggerX: 2150, lockX: 1950, baseX: 2740 },
  { triggerX: 3150, lockX: 2950, baseX: 3760 },
  { triggerX: 4150, lockX: 3950, baseX: 4780 },
  { triggerX: 6050, lockX: 5850, baseX: 6720 },
  { triggerX: 7050, lockX: 6850, baseX: 7740 },
  { triggerX: 8050, lockX: 7850, baseX: 8760 },
  { triggerX: 9050, lockX: 8850, baseX: 9780 },
  { triggerX: 11100, lockX: 10900, baseX: 11850 },
  { triggerX: 12250, lockX: 12050, baseX: 12980 },
  { triggerX: 13450, lockX: 13250, baseX: 14180 }
];

function buildServerWaves(playerCount = 1) {
  const waves = [];

  MOB_ANCHORS.forEach((m, wIdx) => {
    waves.push({
      triggerX: m.triggerX,
      lockX: m.lockX,
      isBossWave: false,
      unlockDoor: false,
      anchor: m,
      wIdx,
      spawns: buildMobSpawnsForAnchor(m, wIdx, playerCount)
    });
  });

  waves.push({
    triggerX: 5150, lockX: 4950, isBossWave: true, bossTier: 1, unlockDoor: false,
    spawns: [
      { type: 2, name: 'LULA NINE', bossSlot: 0, isBoss: true, bossTier: 1, bossHp: 560, speed: 1.55, power: 24, knockback: 32, x: 5120, y: 392, entrySide: 'left' },
      { type: 3, name: 'TIRINGA', bossSlot: 1, isBoss: true, bossTier: 1, bossHp: 580, speed: 1.45, power: 28, knockback: 40, x: 5840, y: 486, entrySide: 'right' }
    ]
  });

  waves.push({
    triggerX: 9550, lockX: 9350, isBossWave: true, bossTier: 2, unlockDoor: false,
    spawns: [
      { type: 5, name: 'SEU NABI', bossSlot: 2, isBoss: true, bossTier: 2, bossHp: 780, speed: 2.35, power: 32, knockback: 38, x: 9520, y: 388, entrySide: 'left' },
      { type: 6, name: 'JUNINHO MANELLA', bossSlot: 3, isBoss: true, bossTier: 2, bossHp: 800, speed: 2.45, power: 34, knockback: 40, x: 10240, y: 492, entrySide: 'right' }
    ]
  });

  waves.push({
    triggerX: 13850, lockX: 13650, isBossWave: true, bossTier: 3, unlockDoor: true,
    spawns: [
      { type: 6, name: 'POLI', bossSlot: 4, isBoss: true, bossTier: 3, bossHp: 980, speed: 3.1, power: 40, knockback: 48, x: 13820, y: 386, entrySide: 'left' },
      { type: 4, name: 'MATUTO', bossSlot: 5, isBoss: true, bossTier: 3, bossHp: 1020, speed: 3.2, power: 44, knockback: 50, x: 14560, y: 494, entrySide: 'right' }
    ]
  });

  return waves.sort((a,b)=>a.triggerX-b.triggerX);
}

function buildServerPickups() {
  const pickups = [];
  let nextId = 1;
  const types = ['chicken', 'medkit', 'life'];

  for (let idx = 1; idx <= 11; idx++) {
    const x = idx * CHUNK_WIDTH + 260;
    const y = LANE_TOP + ((idx * 37) % (LANE_BOTTOM - LANE_TOP));
    pickups.push({
      id: `stage_item_${nextId++}`,
      type: types[(idx - 1) % types.length],
      x,
      y,
      collected: false,
      source: 'stage_agencies'
    });
  }

  const barBaseX = 3680;
  [
    { type: 'chicken', dx: -55, dy: 24 },
    { type: 'medkit', dx: 12, dy: 48 },
    { type: 'life', dx: 78, dy: 28 }
  ].forEach((b, i) => {
    pickups.push({
      id: `bar_item_${i + 1}`,
      type: b.type,
      x: barBaseX + b.dx,
      y: LANE_TOP + b.dy,
      collected: false,
      source: 'bar_do_baixinho'
    });
  });

  return pickups;
}

function normalizeEnemyStateForClient(en) {
  const cleanZ = en.isBoss && !en.landed ? Math.max(0, Number(en.z) || 0) : 0;
  return {
    id: en.id,
    bossKey: en.bossKey || null,
    waveIdx: en.waveIdx,
    type: en.type,
    capangaRow: en.capangaRow,
    name: en.name,
    bossSlot: en.bossSlot,
    isBoss: Boolean(en.isBoss),
    bossTier: en.bossTier || 0,
    x: Number(Number(en.x || 0).toFixed(2)),
    y: Number(Math.max(LANE_TOP, Math.min(LANE_BOTTOM, Number(en.y || LANE_TOP))).toFixed(2)),
    z: Number(cleanZ.toFixed(2)),
    facing: en.facing >= 0 ? 1 : -1,
    speed: en.speed,
    power: en.power,
    knockback: en.knockback,
    score: en.score,
    w: en.w,
    h: en.h,
    spriteH: en.spriteH,
    scaleFactor: en.scaleFactor,
    bossScale: en.bossScale,
    hp: Math.max(0, Math.round(en.hp)),
    maxHp: Math.max(1, Math.round(en.maxHp)),
    state: en.state,
    targetPlayerId: en.targetPlayerId || null,
    throwsBombs: Boolean(en.throwsBombs),
    dropProgress: en.dropProgress ?? 1,
    landed: en.landed !== false,
    unlockDoorOnClear: Boolean(en.unlockDoorOnClear)
  };
}

const boards = {solo:[],multi:[]};
function teamName(value){
  return typeof value==='string' ? value.trim().replace(/\s+/g,' ').slice(0,24) : '';
}
function recordResult(entry) {
  const list = boards[entry.mode];
  const existing=list.find(v=>v.id===entry.id);
  if(existing)return existing;
  const best=list[0];
  entry.record=!best || entry.score>best.score || (entry.score===best.score && entry.ms<best.ms);
  list.push(entry);
  list.sort((a,b)=>b.score-a.score || a.ms-b.ms);
  if(list.length>10)list.length=10;
  return entry;
}
app.get('/ranking/:mode',(req,res)=>{
  const mode=req.params.mode;
  if(mode!=='solo'&&mode!=='multi')return res.sendStatus(404);
  res.set('Cache-Control','no-store').json(boards[mode]);
});
app.post('/ranking/solo',express.json({limit:'1kb'}),(req,res)=>{
  const {id,score,ms,name}=req.body||{};
  if(!teamName(name)||typeof id!=='string'||!/^[-a-z0-9]{5,64}$/.test(id)||
     !Number.isSafeInteger(score)||score<1||score>1000000||!Number.isSafeInteger(ms)||ms<1||ms>86400000)
      return res.sendStatus(400);
  res.json(recordResult({mode:'solo',id,score,ms,name:teamName(name)}));
});
const rooms = new Map();
const {randomUUID} = require('node:crypto');
app.get('/rooms-online', (req,res) => {
  res.set('Cache-Control','no-store').json([...rooms.values()].filter(r=>/^\d+$/.test(r.id)).map(r=>({
    id:r.id, edition:r.edition, reserved:[...r.seats.values()].map(s=>s.seat), count:r.players.length, started:r.started,
    bg:Math.min(12,1+Math.floor((r.stageState.cameraX+480)/CHUNK_WIDTH))
  })).sort((a,b)=>a.id-b.id));
});

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      id: roomId, edition:randomUUID(), seats:new Map(),
      hostId: null,
      started: false,
      players: [],
      matchPlayerCount: 1,
      matchWaves: buildServerWaves(1),
      enemies: [],
      pickups: buildServerPickups(),
      bombs: [],
      nextEnemyId: 1,
      nextBombId: 1,
      spawnedWaves: {},
      defeatedBossKeys: {},
      triggeredCutscenes: {},
      activeCutscene: null,
      playerStates: {},
      matchElapsedMs: 0,
      lastTickTime: Date.now(),
      lastServerStepTime: Date.now(),
      iupiTimerMs: 0,
      iupiSpawnCount: 0,
      stageState: {
        cameraX: 0,
        cameraLocked: false,
        currentWave: 0,
        bossDefeated: false,
        defeatedBossCount: 0,
        santanderUnlocked: false,
        score: 0,
        activeCutscene: null,
        matchPlayerCount: 1
      }
    });
  }
  return rooms.get(roomId);
}

function reassignSlotsAndHost(room) {
  room.players.forEach((p, idx) => {
    p.slot = idx + 1;
    p.label = `P${idx + 1}`;
    p.color = PLAYER_COLORS[p.slot] || '#ffcc00';
    p.name = p.label;
  });
  room.hostId = room.players.length > 0 ? room.players[0].id : null;
}

function isHeroConfirmedByOther(room, heroIdx, playerId) {
  return room.players.some(
    (pl) => pl.id !== playerId && pl.ready && pl.confirmedHeroIdx === heroIdx
  );
}

function getLobbyPayload(room) {
  const playerCount = room.players.length;
  const readyPlayers = room.players.filter(
    (p) => p.ready && typeof p.confirmedHeroIdx === 'number' && p.confirmedHeroIdx >= 0
  );
  const readyCount = readyPlayers.length;
  const canHostStart = playerCount >= 1 && readyCount >= 1;

  return {
    roomId: room.id,
    hostId: room.hostId,
    maxPlayers: MAX_PLAYERS,
    playerCount,
    readyCount,
    players: room.players,
    allReady: canHostStart,
    canHostStart
  };
}

function broadcastLobbyState(room) {
  io.to(room.id).emit('lobby_update', getLobbyPayload(room));
}

function broadcastEnemiesState(room) {
  const visibleEnemies = room.enemies.filter((e) => e.state !== 'dead');
  io.to(room.id).emit('enemies_state', {
    enemies: visibleEnemies.map(normalizeEnemyStateForClient),
    pickups: room.pickups,
    bombs: room.bombs,
    stageState: room.stageState,
    playerStates: room.playerStates
  });
}

function triggerRoomCutscene(room, key, title, subtitle) {
  if (!key || room.triggeredCutscenes[key]) return;
  room.triggeredCutscenes[key] = true;
  const cs = { key, title, subtitle, remainingTicks: 75 };
  room.activeCutscene = cs;
  room.stageState.activeCutscene = cs;
  io.to(room.id).emit('cutscene_event', cs);
}

function spawnWaveInRoom(room, waveIdx) {
  if (room.spawnedWaves[waveIdx]) return;
  const wavesList = Array.isArray(room.matchWaves) ? room.matchWaves : buildServerWaves(room.matchPlayerCount || 1);
  const wave = wavesList[waveIdx];
  if (!wave) return;
  room.spawnedWaves[waveIdx] = true;

  const spawnsList = (!wave.isBossWave && wave.anchor)
    ? buildMobSpawnsForAnchor(wave.anchor, wave.wIdx ?? waveIdx, room.matchPlayerCount || room.players.length || 1)
    : wave.spawns;

  if (wave.isBossWave) {
    const bossNames = spawnsList.map((s) => s.name).join(' E ');
    triggerRoomCutscene(room, `boss_wave_${waveIdx}`, `CONFRONTO: ${bossNames}`, 'OS CHEFES DESCERAM DO CÉU!');
  }

  spawnsList.forEach((s, idx) => {
    const bossKey = s.isBoss ? `boss_${s.name || idx}` : null;
    if (bossKey && room.defeatedBossKeys[bossKey]) return;

    const base = ENEMY_TEMPLATES[s.type] || ENEMY_TEMPLATES[0];
    const hpMult = s.isBoss ? 1 : (s.hpMult || 1);
    const dmgMult = s.isBoss ? 1 : (s.dmgMult || 1);
    const speedMult = s.isBoss ? 1 : (s.speedMult || 1);
    const hp = Math.round((s.isBoss ? (s.bossHp || 600) : base.hp) * hpMult);
    const bossScale = s.bossTier === 3 ? 1.18 : (s.bossTier === 2 ? 1.14 : 1.10);
    const spriteH = s.isBoss
      ? Math.round(PLAYER_BASE_HEIGHT * bossScale)
      : (base.spriteH || PLAYER_BASE_HEIGHT);

    room.enemies.push({
      id: room.nextEnemyId++,
      bossKey,
      waveIdx,
      ...base,
      name: s.name || base.name,
      bossSlot: typeof s.bossSlot === 'number' ? s.bossSlot : idx,
      hp,
      maxHp: hp,
      speed: (s.speed || base.speed) * speedMult,
      power: Math.max(6, Math.round((s.power || base.power) * dmgMult)),
      knockback: s.knockback || base.knockback,
      score: s.isBoss ? hp * 2 : base.score,
      w: s.isBoss ? 72 : base.w,
      h: spriteH,
      spriteH,
      bossScale,
      isBoss: Boolean(s.isBoss),
      bossTier: s.bossTier || 0,
      entrySide: s.entrySide || (idx % 2 === 0 ? 'left' : 'right'),
      throwsBombs: Boolean(s.throwsBombs || base.throwsBombs || s.type === 6),
      bombCooldown: (s.isBoss ? 52 : (s.bombCooldownBase || 95)) + ((idx * 17) % 35),
      dropProgress: s.isBoss ? 0 : 1,
      landed: !s.isBoss,
      unlockDoorOnClear: Boolean(wave.unlockDoor),
      x: Math.min(wave.lockX+905-(idx%4)*37, Math.max(wave.lockX+55+(idx%4)*37, s.x)),
      y: Math.max(LANE_TOP, Math.min(LANE_BOTTOM, s.y)),
      z: s.isBoss ? 320 : 0,
      facing: s.entrySide === 'left' ? 1 : -1,
      state: s.isBoss ? 'idle' : 'walk',
      stateTimer: 0,
      targetPlayerId: null,
      aiCooldown: (s.bossTier === 3 ? 18 : (s.aiCooldownBase || 34)) + ((idx * 7) % 24),
      aiMode: 'chase',
      aiTimer: 18 + ((idx * 11) % 30),
      strafeDir: idx % 2 === 0 ? -1 : 1
    });
  });
}

function getAliveTargetsInRoom(room) {
  const fromStates = Object.values(room.playerStates || {})
    .filter((ps) => ps && ps.playerId && (ps.lives === undefined || ps.lives > 0) && (ps.hp === undefined || ps.hp > 0));
  if (fromStates.length > 0) {
    return fromStates.map((ps) => ({
      id: ps.playerId,
      x: typeof ps.x === 'number' ? ps.x : 180,
      y: typeof ps.y === 'number' ? ps.y : 420,
      z: typeof ps.z === 'number' ? ps.z : 0,
      invuln: ps.invuln || 0
    }));
  }
  return room.players.map((p, idx) => ({
    id: p.id,
    x: 180 + idx * 36,
    y: LANE_TOP + ((idx * 34) % (LANE_BOTTOM - LANE_TOP + 1)),
    z: 0,
    invuln: 0
  }));
}

function stepServerRoomEnemies(room, dtMs) {
  const stepFactor = dtMs / SERVER_TICK_MS;
  const targets = getAliveTargetsInRoom(room);

  room.enemies.forEach((en) => {
    if (en.isBoss && !en.landed && en.state !== 'dead') {
      en.dropProgress = Math.min(1, (en.dropProgress || 0) + 0.045 * stepFactor);
      en.z = Math.round((1 - en.dropProgress) * 320);
      if (en.dropProgress >= 1) {
        en.landed = true;
        en.z = 0;
        en.state = 'walk';
        io.to(room.id).emit('boss_landed', { enemyId: en.id, name: en.name });
      }
    }
  });

  const activeEnemies = room.enemies.filter((e) => e.state !== 'dead');

  activeEnemies.forEach((en, idx) => {
    en.z = en.isBoss && !en.landed ? (en.z || 0) : 0;

    if (en.stateTimer > 0) {
      en.stateTimer = Math.max(0, en.stateTimer - stepFactor);
      if (en.stateTimer === 0 && en.state === 'hurt') {
        en.state = en.landed === false ? 'idle' : 'walk';
      }
      return;
    }

    if (targets.length === 0) {
      en.state = 'idle';
      en.targetPlayerId = null;
      return;
    }

    const assignedTarget = targets[idx % targets.length];
    en.targetPlayerId = assignedTarget.id;

    const attackFromBehind = !en.isBoss && (idx % 3 === 1);
    const dirSign = attackFromBehind ? -1 : 1;
    const bandOffsetY = (((idx % 5) - 2) * 22);
    const slotSpreadX = dirSign * (48 + (idx % 4) * 18);

    const goalX = assignedTarget.x + slotSpreadX;
    const goalY = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, assignedTarget.y + bandOffsetY));

    const dxToTarget = assignedTarget.x - en.x;
    const dyToTarget = assignedTarget.y - en.y;
    const dxToGoal = goalX - en.x;
    const dyToGoal = goalY - en.y;

    en.facing = dxToTarget >= 0 ? 1 : -1;

    en.aiTimer = (en.aiTimer ?? 20) - stepFactor;
    if (en.aiTimer <= 0) {
      en.aiTimer = 14 + ((idx * 7 + Math.floor(Math.random() * 14)) % 24);
      en.strafeDir = en.strafeDir === 1 ? -1 : 1;
      const roll = Math.random();
      if (roll < (en.strafeChance || 0.35)) en.aiMode = 'strafe';
      else if (roll < (en.strafeChance || 0.35) + (en.dashChance || 0.25)) en.aiMode = 'dash';
      else en.aiMode = 'chase';
    }

    if ((en.throwsBombs || en.isBoss) && Math.abs(dxToTarget) > 110 && Math.abs(dxToTarget) < 580) {
      en.bombCooldown = (en.bombCooldown ?? 90) - stepFactor;
      if (en.bombCooldown <= 0) {
        en.bombCooldown = en.isBoss ? 68 : (en.bombCooldownBase || 105);
        en.state = 'attack';
        en.stateTimer = 14;
        const bomb = {
          id: room.nextBombId++,
          x: en.x + en.facing * 24,
          y: en.y,
          z: 34,
          vx: en.facing * (en.isBoss ? 4.1 : 3.5),
          vz: 5.6,
          power: en.power || 24,
          exploded: false,
          explodeTimer: 0
        };
        room.bombs.push(bomb);
        io.to(room.id).emit('bomb_spawned', bomb);
      }
    }

    const attackDistX = en.isBoss ? 92 : 58;
    const attackDistY = en.isBoss ? 26 : 18;

    const alreadyAttackingNearSlot = activeEnemies.some((other, oIdx) =>
      oIdx !== idx &&
      other.targetPlayerId === assignedTarget.id &&
      other.state === 'attack' &&
      Math.abs(other.x - en.x) < 34 &&
      Math.abs(other.y - en.y) < 16
    );

    if (Math.abs(dxToGoal) > attackDistX || Math.abs(dyToGoal) > attackDistY || alreadyAttackingNearSlot) {
      en.state = 'walk';
      const dashMult = en.aiMode === 'dash' ? (en.isBoss ? 1.45 : 1.35) : 1.0;
      const spd = (en.speed || 2.0) * dashMult * stepFactor;

      if (en.aiMode === 'strafe' && Math.abs(dxToTarget) < 260) {
        en.y += (en.strafeDir || 1) * spd * 0.85;
        en.x += Math.sign(dxToGoal) * spd * 0.65;
      } else {
        en.x += Math.sign(dxToGoal) * spd;
        en.y += Math.sign(dyToGoal) * spd * 0.75;
      }
    } else {
      en.aiCooldown = (en.aiCooldown ?? 24) - stepFactor;
      if (en.aiCooldown <= 0) {
        en.state = 'attack';
        en.stateTimer = 14;
        en.aiCooldown = (en.aiCooldownBase || 34) + ((idx * 9) % 22);

        if ((assignedTarget.invuln || 0) === 0 && (assignedTarget.z || 0) < (en.isBoss ? 46 : 24) && Math.abs(dyToTarget) <= 24) {
          io.to(room.id).emit('enemy_attack_hit', {
            enemyId: en.id,
            targetPlayerId: assignedTarget.id,
            damage: en.power || 16,
            knockbackX: en.facing * (en.knockback || 22)
          });
        }
      }
    }

    activeEnemies.forEach((other, oIdx) => {
      if (oIdx === idx) return;
      const sepX = en.x - other.x;
      const sepY = en.y - other.y;
      const minX = en.isBoss || other.isBoss ? 72 : 52;
      const minY = 24;
      if (Math.abs(sepX) < minX && Math.abs(sepY) < minY) {
        en.x += (sepX >= 0 ? 1 : -1) * 1.8 * stepFactor;
        en.y += (sepY >= 0 ? 1 : -1) * 1.4 * stepFactor;
      }
    });

    en.y = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, en.y));
    en.x = Math.max(room.stageState.cameraX+44, Math.min(room.stageState.cameraX+916, en.x));
  });

  room.enemies = room.enemies.filter((en) => {
    if (en.stateTimer > 0) {
      en.stateTimer = Math.max(0, en.stateTimer - stepFactor);
      if (en.stateTimer === 0 && en.state === 'hurt') {
        en.state = en.landed === false ? 'idle' : 'walk';
      }
    }
    return !(en.state === 'dead' && en.stateTimer <= 0);
  });

  room.bombs = (room.bombs || []).filter((b) => {
    if (!b.exploded) {
      b.x += b.vx * stepFactor;
      b.z += b.vz * stepFactor;
      b.vz -= 0.45 * stepFactor;
      if (b.z <= 0) {
        b.z = 0;
        b.exploded = true;
        b.explodeTimer = 18;
      }
      return true;
    }
    b.explodeTimer = Math.max(0, b.explodeTimer - stepFactor);
    return b.explodeTimer > 0;
  });

  const aliveAfterStep = room.enemies.filter((e) => e.state !== 'dead');
  if (room.stageState.cameraLocked && aliveAfterStep.length === 0) {
    room.stageState.cameraLocked = false;
    room.stageState.currentWave++;
    if (Object.keys(room.defeatedBossKeys).length >= 6) {
      room.stageState.bossDefeated = true;
      room.stageState.santanderUnlocked = true;
    }
  }
}

setInterval(() => {
  rooms.forEach((room) => {
    const now = Date.now();
    for (const [id,seat] of room.seats) if (seat.until <= now) room.seats.delete(id);
    if (!room.players.length) {
      if (!room.seats.size) rooms.delete(room.id);
      return;
    }
    if (!room.started || room.result) return;
    const dtMs = Math.min(250, Math.max(10, now - (room.lastServerStepTime || now)));
    room.lastServerStepTime = now;

    room.matchElapsedMs = now-room.startTime;
    room.iupiTimerMs += dtMs;
    if (room.iupiTimerMs >= 60000) {
      room.iupiTimerMs -= 60000;
      room.iupiSpawnCount++;
      io.to(room.id).emit('iupi_event', {
        spawnCount: room.iupiSpawnCount,
        elapsedMs: room.matchElapsedMs
      });
    }

    if (room.activeCutscene) {
      room.activeCutscene.remainingTicks--;
      if (room.activeCutscene.remainingTicks <= 0) {
        room.activeCutscene = null;
        room.stageState.activeCutscene = null;
      }
    }

    stepServerRoomEnemies(room, dtMs);
    broadcastEnemiesState(room);
  });
}, SERVER_TICK_MS);

io.on('connection', (socket) => {
  let currentRoomId = null;

  let seatId = randomUUID(), seat = randomUUID(), finished = false;
  socket.on('reach_door',()=>{
    const room=rooms.get(currentRoomId);
    if(!room?.started || room.result || !room.stageState.santanderUnlocked) return;
    if(!Object.values(room.playerStates).some(p=>p.lives>0 && Math.abs(p.x-DOOR_X)<=155 && p.y<=460))return;
    room.result={id:room.edition,mode:'multi',score:room.stageState.score,ms:Math.max(1,Date.now()-room.startTime)};
    room.seats.clear();
    io.to(room.id).emit('team_finish',room.result);
  });
  socket.on('save_team',(name,ack)=>{
    const room=rooms.get(currentRoomId);
    if(typeof ack!=='function')return;
    if(!room?.result || room.hostId!==socket.id || !teamName(name))return ack(null);
    if(!room.entry){
      room.entry=recordResult({...room.result,name:teamName(name)});
      io.to(room.id).emit('team_ranked',room.entry);
    }
    ack(room.entry);
  });
  socket.on('finish_room', () => {finished = true;});
  socket.on('join_room', ({roomId,intent,ticket}) => {
    let cleanRoom = String(roomId || '').trim();
    if (intent === 'create') {
      let n=1;
      while (rooms.has(String(n))) n++;
      cleanRoom=String(n);
    } else if (!/^\d{1,6}$/.test(cleanRoom) || !rooms.has(cleanRoom)) {
      return socket.emit('room_error','SALA NÃO ENCONTRADA. ATUALIZE A LISTA.');
    }
    const room = getOrCreateRoom(cleanRoom);
    if(room.result)return socket.emit('room_error','PARTIDA ENCERRADA.');
    const saved = room.seats.get(ticket);
    if (room.started && (!saved || saved.until<=Date.now())) return socket.emit('room_error','PARTIDA EM ANDAMENTO OU PRAZO DE RETORNO ENCERRADO.');
    finished=false;
    const existingIndex = room.players.findIndex((p) => p.id === socket.id);

    if (existingIndex === -1 && room.players.length >= MAX_PLAYERS) {
      socket.emit('room_full', { roomId: cleanRoom, maxPlayers: MAX_PLAYERS });
      return;
    }

    if (currentRoomId && currentRoomId !== cleanRoom) {
      const prevRoom = rooms.get(currentRoomId);
      socket.leave(currentRoomId);
      if (prevRoom) {
        prevRoom.players = prevRoom.players.filter((p) => p.id !== socket.id);
        delete prevRoom.playerStates[socket.id];
        if (prevRoom.players.length === 0) {
          rooms.delete(currentRoomId);
        } else {
          reassignSlotsAndHost(prevRoom);
          broadcastLobbyState(prevRoom);
        }
      }
    }

    currentRoomId = cleanRoom;
    socket.join(cleanRoom);

    if (existingIndex >= 0) {
      room.players[existingIndex] = {
        ...room.players[existingIndex],
        draftHeroIdx: null,
        confirmedHeroIdx: null,
        ready: false
      };
    } else {
      const slot = room.players.length + 1;
      room.players.push({
        id: socket.id,
        slot,
        label: `P${slot}`,
        color: PLAYER_COLORS[slot] || '#ffcc00',
        name: `P${slot}`,
        draftHeroIdx: null,
        confirmedHeroIdx: null,
        ready: false
      });
    }

    if (saved) {
      room.seats.delete(ticket);
      const current = room.players.find(p=>p.id===socket.id);
      Object.assign(current,saved.player,{id:socket.id});
      if (saved.state) room.playerStates[socket.id]={...saved.state,playerId:socket.id};
      room.lastServerStepTime=Date.now();
    }
    reassignSlotsAndHost(room);
    const selfPlayer = room.players.find((p) => p.id === socket.id);

    socket.emit('joined_room', {
      roomId: cleanRoom, ticket:seatId, seat, edition:room.edition,
      slot: selfPlayer.slot,
      label: selfPlayer.label,
      color: selfPlayer.color,
      isHost: room.hostId === socket.id,
      playerId: socket.id
    });
    broadcastLobbyState(room);
    if (saved) {
      socket.emit('resume_match',{elapsed:Date.now()-room.startTime,players:room.players,stage:room.stageState,states:room.playerStates,pickups:room.pickups,bombs:room.bombs});
      broadcastEnemiesState(room);
    }
  });

  socket.on('select_hero', ({ heroIdx }) => {
    if (!currentRoomId || !rooms.has(currentRoomId)) return;
    const room = rooms.get(currentRoomId);
    const p = room.players.find((pl) => pl.id === socket.id);
    if (!p) return;

    if (p.ready) {
      p.ready = false;
      p.confirmedHeroIdx = null;
    }

    if (heroIdx === null || heroIdx === -1) {
      p.draftHeroIdx = null;
      broadcastLobbyState(room);
      return;
    }

    if (typeof heroIdx !== 'number' || heroIdx < 0 || heroIdx >= HERO_COUNT) return;

    if (isHeroConfirmedByOther(room, heroIdx, socket.id)) {
      socket.emit('hero_locked', { heroIdx });
      broadcastLobbyState(room);
      return;
    }

    p.draftHeroIdx = heroIdx;
    broadcastLobbyState(room);
  });

  socket.on('set_ready', ({ ready }) => {
    if (!currentRoomId || !rooms.has(currentRoomId)) return;
    const room = rooms.get(currentRoomId);
    const p = room.players.find((pl) => pl.id === socket.id);
    if (!p) return;

    const wantReady = Boolean(ready);

    if (!wantReady) {
      p.ready = false;
      p.confirmedHeroIdx = null;
      broadcastLobbyState(room);
      return;
    }

    const chosen = typeof p.draftHeroIdx === 'number' ? p.draftHeroIdx : p.confirmedHeroIdx;
    if (typeof chosen !== 'number' || chosen < 0 || chosen >= HERO_COUNT) {
      socket.emit('hero_required');
      return;
    }

    if (isHeroConfirmedByOther(room, chosen, socket.id)) {
      p.draftHeroIdx = null;
      p.confirmedHeroIdx = null;
      p.ready = false;
      socket.emit('hero_locked', { heroIdx: chosen });
      broadcastLobbyState(room);
      return;
    }

    p.draftHeroIdx = chosen;
    p.confirmedHeroIdx = chosen;
    p.ready = true;
    broadcastLobbyState(room);
  });

  socket.on('host_start_match', () => {
    if (!currentRoomId || !rooms.has(currentRoomId)) return;
    const room = rooms.get(currentRoomId);

    if (room.started) return;
    if (room.hostId !== socket.id) {
      socket.emit('not_host');
      return;
    }

    const payload = getLobbyPayload(room);
    if (!payload.canHostStart) {
      socket.emit('cannot_start_yet', payload);
      return;
    }

    const realPlayerCount = Math.max(1, Math.min(MAX_PLAYERS, room.players.length));
    room.matchPlayerCount = realPlayerCount;
    room.matchWaves = buildServerWaves(realPlayerCount);

    room.started = true;
    room.enemies = [];
    room.pickups = buildServerPickups();
    room.bombs = [];
    room.nextEnemyId = 1;
    room.nextBombId = 1;
    room.spawnedWaves = {};
    room.defeatedBossKeys = {};
    room.triggeredCutscenes = {};
    room.activeCutscene = null;
    room.playerStates = {};
    room.matchElapsedMs = 0;
    room.startTime = Date.now();
    room.lastTickTime = Date.now();
    room.lastServerStepTime = Date.now();
    room.iupiTimerMs = 0;
    room.iupiSpawnCount = 0;
    room.stageState = {
      cameraX: 0,
      cameraLocked: false,
      currentWave: 0,
      bossDefeated: false,
      defeatedBossCount: 0,
      santanderUnlocked: false,
      score: 0,
      activeCutscene: null,
      matchPlayerCount: realPlayerCount
    };

    io.to(room.id).emit('match_start', {
      roomId: room.id,
      hostId: room.hostId,
      players: room.players,
      matchPlayerCount: realPlayerCount
    });
    triggerRoomCutscene(room, 'stage_start', 'FASE 1 — BG 1 A BG 12', 'AVANCE ATÉ O SANTANDER NO FINAL DO PERCURSO');
    broadcastEnemiesState(room);
  });

  socket.on('player_input', ({ keys }) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit('remote_input', {
      playerId: socket.id,
      keys
    });
  });

  socket.on('player_action', ({ action }) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit('remote_action', {
      playerId: socket.id,
      action
    });
  });

  socket.on('player_sync', (pState) => {
    if (!currentRoomId || !rooms.has(currentRoomId) || !pState) return;
    const room = rooms.get(currentRoomId);
    room.playerStates[socket.id] = {
      playerId: socket.id,
      x: pState.x,
      y: Math.max(LANE_TOP, Math.min(LANE_BOTTOM, Number(pState.y || LANE_TOP))),
      z: Math.max(0, Number(pState.z || 0)),
      facing: pState.facing,
      hp: pState.hp,
      maxHp: pState.maxHp,
      lives: pState.lives,
      sp: pState.sp,
      state: pState.state,
      stateTimer:pState.stateTimer,stateMaxTimer:pState.stateMaxTimer,
      invuln: pState.invuln
    };
    // Player states are included in the next 20 Hz room snapshot.
  });

  socket.on('collect_pickup', ({ pickupId }) => {
    if (!currentRoomId || !rooms.has(currentRoomId) || !pickupId) return;
    const room = rooms.get(currentRoomId);
    const item = room.pickups.find((p) => p.id === pickupId);
    if (!item || item.collected) return;

    item.collected = true;
    io.to(room.id).emit('pickup_collected', {
      pickupId: item.id,
      type: item.type,
      collectorId: socket.id
    });
    broadcastEnemiesState(room);
  });

  socket.on('ninja_bomb_throw', (bombPayload) => {
    if (!currentRoomId || !rooms.has(currentRoomId) || !bombPayload) return;
    const room = rooms.get(currentRoomId);
    if (room.hostId !== socket.id) return;

    const bomb = {
      id: room.nextBombId++,
      x: bombPayload.x,
      y: Math.max(LANE_TOP, Math.min(LANE_BOTTOM, Number(bombPayload.y || LANE_TOP))),
      z: bombPayload.z ?? 34,
      vx: bombPayload.vx ?? -3.6,
      vz: bombPayload.vz ?? 5.6,
      power: bombPayload.power ?? 28,
      exploded: false,
      explodeTimer: 0
    };
    room.bombs.push(bomb);
    io.to(room.id).emit('bomb_spawned', bomb);
  });

  socket.on('enemy_hit', ({ enemyId, damage, knockbackX }) => {
    if (!currentRoomId || !rooms.has(currentRoomId)) return;
    const room = rooms.get(currentRoomId);
    const en = room.enemies.find((e) => e.id === enemyId);
    if (!en || en.state === 'dead') return;

    const cleanDmg = Math.max(1, Math.round(Number(damage) || 0));
    en.hp = Math.max(0, en.hp - cleanDmg);
    en.state = 'hurt';
    en.stateTimer = en.isBoss ? 7 : 14;
    if (!en.isBoss && typeof knockbackX === 'number') {
      en.x = Math.max(40, Math.min(WORLD_WIDTH - 60, en.x + knockbackX));
    }

    if (en.hp <= 0) {
      en.hp = 0;
      en.state = 'dead';
      en.stateTimer = 0;
      room.stageState.score = (room.stageState.score || 0) + (en.score || 0);
      if (en.isBoss && en.bossKey) {
        if (!room.defeatedBossKeys[en.bossKey]) {
          room.defeatedBossKeys[en.bossKey] = true;
          room.stageState.defeatedBossCount = Object.keys(room.defeatedBossKeys).length;
        }
        triggerRoomCutscene(room, `boss_ko_${en.bossKey}`, `${en.name} DERROTADO!`, 'CONTINUE AVANÇANDO PELA RUA');
        io.to(room.id).emit('boss_defeated_egg', {
          bossKey: en.bossKey,
          bossName: en.name,
          defeatedBossCount: room.stageState.defeatedBossCount
        });
      }

      room.enemies = room.enemies.filter((e) => e.id !== en.id);
      const aliveRemaining = room.enemies.filter((e) => e.state !== 'dead');
      if (room.stageState.cameraLocked && aliveRemaining.length === 0) {
        room.stageState.cameraLocked = false;
        room.stageState.currentWave++;
        if (Object.keys(room.defeatedBossKeys).length >= 6) {
          room.stageState.bossDefeated = true;
          room.stageState.santanderUnlocked = true;
        }
      }
    }

    broadcastEnemiesState(room);
  });

  socket.on('game_state_sync', (snapshot) => {
    if (!currentRoomId || !rooms.has(currentRoomId)) return;
    const room = rooms.get(currentRoomId);
    if (room.hostId !== socket.id) return;

    const leadX = snapshot && typeof snapshot.leadX === 'number' ? snapshot.leadX : 0;
    if (leadX >= 3550 && leadX <= 3850) {
      triggerRoomCutscene(room, 'landmark_bar', 'BAR DO BAIXINHO', 'ITENS DE RECUPERAÇÃO DISPONÍVEIS');
    }
    if (leadX >= 11400 && leadX <= 12200) {
      triggerRoomCutscene(room, 'landmark_orsi', 'BISTECÃO DO ORSI', 'PONTO INTERMEDIÁRIO — A FASE CONTINUA ATÉ O SANTANDER (BG 12)');
    }
    if (leadX >= WORLD_WIDTH - 950) {
      triggerRoomCutscene(room, 'landmark_santander', 'CHEGADA AO SANTANDER (BG 12)', room.stageState.defeatedBossCount >= 6 ? 'PRONTO PARA ENCERRAR' : 'DERROTE TODOS OS 6 CHEFES PARA ENTRAR');
    }

    const wavesList = Array.isArray(room.matchWaves) ? room.matchWaves : buildServerWaves(room.matchPlayerCount || 1);
    // World progress belongs to the room. A late host update must never replay a cleared wave.
    const stage=room.stageState;
    if (!stage.cameraLocked) {
      const wave=wavesList[stage.currentWave];
      stage.cameraX=Math.max(stage.cameraX,Math.min(WORLD_WIDTH-960,leadX-336));
      if (wave && leadX>=wave.triggerX) {
        stage.cameraX=wave.lockX;
        stage.cameraLocked=true;
        spawnWaveInRoom(room,stage.currentWave);
        broadcastEnemiesState(room);
      }
    }

    socket.to(currentRoomId).emit('remote_state', room.stageState);
  });

  socket.on('disconnect', () => {
    if (!currentRoomId || !rooms.has(currentRoomId)) return;
    const room = rooms.get(currentRoomId);
    const player=room.players.find(p=>p.id===socket.id);
    if (room.started && player && !finished && !room.result) {
      room.seats.set(seatId,{seat,player,state:room.playerStates[socket.id],until:Date.now()+300000});
    }
    room.players = room.players.filter((p) => p.id !== socket.id);
    delete room.playerStates[socket.id];

    if (!room.players.length && !room.seats.size) {
      rooms.delete(currentRoomId);
    } else {
      reassignSlotsAndHost(room);
      broadcastLobbyState(room);
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Socket.IO Multiplayer rodando na porta ${PORT}`);
});