const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d',{alpha:false});
const lite = location.search === '?leve=1' || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
const VIEW_W=960, VIEW_H=540;
if(lite){
  canvas.width=720;canvas.height=405;
  ctx.setTransform(.75,0,0,.75,0,0);
}
const byId = id => document.getElementById(id);
const assetPath = lite ? 'assets/mobile/' : 'assets/';
ctx.imageSmoothingEnabled = false;

// ==========================================
// 1. CONFIGURAÇÕES, ÁUDIO E MÚSICAS
// ==========================================
const MUSIC_VOL_STORAGE_KEY = 'take_adventure_music_volume_v1';
const PRADO_UNLOCK_STORAGE_KEY = 'take_adventure_prado_record_v2';

function loadSavedMusicVolume() {
  try {
    const raw = localStorage.getItem(MUSIC_VOL_STORAGE_KEY);
    if (raw === null) return 60;
    const num = Number(raw);
    if (!Number.isFinite(num)) return 60;
    return Math.max(0, Math.min(100, Math.round(num)));
  } catch (e) {
    return 60;
  }
}

function saveMusicVolume(pct) {
  try {
    localStorage.setItem(MUSIC_VOL_STORAGE_KEY, String(pct));
  } catch (e) {}
}

function isPradoUnlocked() {
  try {
    return localStorage.getItem(PRADO_UNLOCK_STORAGE_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function setPradoUnlocked(unlocked = true) {
  try {
    localStorage.setItem(PRADO_UNLOCK_STORAGE_KEY, unlocked ? '1' : '0');
  } catch (e) {}
}

const Settings = {
  sfx: true,
  musicVolume: loadSavedMusicVolume(),
  difficulty: 'NORMAL',
  touchMode: 'AUTO'
};

const PLAYER_COLORS = {
  1: '#ffcc00',
  2: '#38bdf8',
  3: '#4dff88',
  4: '#ef4444',
  5: '#a855f7'
};

const MusicFX = {
  intro: null,
  stage: null,
  currentTrack: null,

  getNormalizedVolume() {
    return Math.max(0, Math.min(1, Settings.musicVolume / 100));
  },

  applyVolume() {
    const vol = this.getNormalizedVolume();
    if (this.intro) {
      this.intro.volume = vol;
      this.intro.muted = vol <= 0;
    }
    if (this.stage) {
      this.stage.volume = vol;
      this.stage.muted = vol <= 0;
    }
  },

  setVolumePercent(pct) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    Settings.musicVolume = clamped;
    saveMusicVolume(clamped);
    this.applyVolume();
    syncVolumeControlsUI();
  },

  init() {
    if (!this.intro) {
      this.intro = new Audio();
      this.intro.loop = true;this.intro.preload='none';
      this.loadWithFallback(this.intro, ['assets/intro.m4a']);
    }
    if (!this.stage) {
      this.stage = new Audio();
      this.stage.loop = true;this.stage.preload='none';
      this.loadWithFallback(this.stage, ['assets/matuto.mp3']);
    }
    this.applyVolume();
  },

  loadWithFallback(audioEl, sources, idx = 0) {
    if (idx >= sources.length) return;
    audioEl.src = encodeURI(sources[idx]);
    audioEl.onerror = () => this.loadWithFallback(audioEl, sources, idx + 1);
  },

  playIntro() {
    this.init();
    if (this.currentTrack === 'intro' && !this.intro.paused) return;
    this.currentTrack = 'intro';
    if (this.stage) this.stage.pause();
    this.intro.play().catch(() => {});
  },

  playStage() {
    this.init();
    this.applyVolume();
    if (this.currentTrack === 'stage' && !this.stage.paused) return;
    this.currentTrack = 'stage';
    if (this.intro) this.intro.pause();
    if (this.stage) {
      this.stage.currentTime = 0;
      this.stage.play().catch(() => {});
    }
  },

  stopAll() {
    this.currentTrack = null;
    if (this.intro) this.intro.pause();
    if (this.stage) this.stage.pause();
  }
};

['pointerdown', 'touchstart', 'keydown'].forEach(ev => {
  window.addEventListener(ev, () => {
    MusicFX.applyVolume();
    if (!MusicFX.currentTrack) {
      MusicFX.playIntro();
    } else if (MusicFX.currentTrack === 'intro' && MusicFX.intro && MusicFX.intro.paused) {
      MusicFX.intro.play().catch(() => {});
    } else if (MusicFX.currentTrack === 'stage' && MusicFX.stage && MusicFX.stage.paused) {
      MusicFX.stage.play().catch(() => {});
    }
  }, { passive: true });
});

const AudioFX = {
  ctx: null,
  pradoEggAudio: null,

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
  },
  playTone(freq, type, duration, vol = 0.14, slide = 0) {
    if (!Settings.sfx || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (slide !== 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), this.ctx.currentTime + duration);
    }
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  },
  menuMove() { this.playTone(520, 'square', 0.06, 0.08); },
  menuConfirm() { this.playTone(660, 'square', 0.12, 0.12, 220); },
  hit() { this.playTone(150, 'sawtooth', 0.12, 0.2, -90); },
  heavyHit() { this.playTone(95, 'square', 0.22, 0.25, -60); },
  explosion() {
    this.playTone(85, 'sawtooth', 0.32, 0.28, -55);
    setTimeout(() => this.playTone(55, 'square', 0.28, 0.22, -25), 55);
  },
  pickup() {
    this.playTone(587, 'square', 0.09, 0.14, 180);
    setTimeout(() => this.playTone(880, 'square', 0.14, 0.14, 120), 75);
  },
  jump() { this.playTone(220, 'square', 0.16, 0.1, 260); },
  special() {
    this.playTone(300, 'sawtooth', 0.35, 0.18, 450);
    setTimeout(() => this.playTone(520, 'square', 0.3, 0.18, 300), 100);
  },
  unlock() {
    [440, 554, 659, 880].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 'square', 0.18, 0.14), i * 90);
    });
  },
  playPradoEasterEggAudio() {
    if (!Settings.sfx) return;
    if (!this.pradoEggAudio) {
      this.pradoEggAudio = new Audio();
      const candidates = ['assets/toasty.mp3'];
      const tryLoad = (idx = 0) => {
        if (idx >= candidates.length) return;
        this.pradoEggAudio.src = encodeURI(candidates[idx]);
        this.pradoEggAudio.onerror = () => tryLoad(idx + 1);
      };
      tryLoad(0);
    }
    if (this.pradoEggAudio && this.pradoEggAudio.src) {
      this.pradoEggAudio.currentTime = 0;
      this.pradoEggAudio.play().catch(() => {
        this.init();
        this.playTone(620, 'square', 0.12, 0.15, 220);
        setTimeout(() => this.playTone(930, 'square', 0.18, 0.16, 120), 110);
      });
    } else {
      this.init();
      this.playTone(620, 'square', 0.12, 0.15, 220);
      setTimeout(() => this.playTone(930, 'square', 0.18, 0.16, 120), 110);
    }
  }
};

// ==========================================
// 2. DADOS DOS 5 HERÓIS + PRADO SECRETO + CAPANGAS
// ==========================================
const PLAYER_BASE_HEIGHT = 96;

const HEROES = [
  {
    id: 'take',
    name: 'TAKE',
    role: 'JIU-JITSU',
    color: '#ffffff',
    accent: '#2563eb',
    vehicle: 'BMX',
    stats: { str: 4, def: 4, spd: 3, rng: 3 },
    speed: 3.3,
    power: 26,
    maxHp: 150,
    fileKey: 'take_sheet',
    cardIndex: 0
  },
  {
    id: 'pedro',
    name: 'PEDRO',
    role: 'SEGURANÇA',
    color: '#1e293b',
    accent: '#facc15',
    vehicle: 'BYD DOLPHIN MINI',
    stats: { str: 5, def: 5, spd: 2, rng: 3 },
    speed: 3.2,
    power: 32,
    maxHp: 190,
    fileKey: 'pedro_sheet',
    cardIndex: 1
  },
  {
    id: 'lucao',
    name: 'LUCÃO',
    role: 'SKATISTA',
    color: '#0f172a',
    accent: '#ef4444',
    vehicle: 'SKATE',
    stats: { str: 3, def: 3, spd: 5, rng: 4 },
    speed: 4.1,
    power: 22,
    maxHp: 135,
    fileKey: 'lucao_sheet',
    cardIndex: 2
  },
  {
    id: 'plinio',
    name: 'PLÍNIO',
    role: 'MOTOQUEIRO',
    color: '#334155',
    accent: '#f97316',
    vehicle: 'MOTO CUSTOM',
    stats: { str: 4, def: 4, spd: 4, rng: 3 },
    speed: 3.7,
    power: 28,
    maxHp: 155,
    fileKey: 'plinio_sheet',
    cardIndex: 3
  },
  {
    id: 'rochinha',
    name: 'ROCHINHA',
    role: 'SINUCA / PAGAMENTOS',
    color: '#dc2626',
    accent: '#fbbf24',
    vehicle: 'MAQUININHA GETNET',
    stats: { str: 4, def: 3, spd: 3, rng: 5 },
    speed: 3.4,
    power: 27,
    maxHp: 145,
    fileKey: 'rochinha_sheet',
    cardIndex: 4
  },
  {
    id: 'prado',
    name: 'PRADO',
    role: 'PERSONAGEM SECRETO',
    color: '#a855f7',
    accent: '#facc15',
    vehicle: 'TURBO SECRETO',
    stats: { str: 5, def: 4, spd: 5, rng: 4 },
    speed: 3.8,
    power: 30,
    maxHp: 170,
    fileKey: 'prado_sheet',
    cardIndex: 0,
    secret: true
  }
];

const ENEMY_TYPES = [
  { name: 'CLIENTE ATRITADO', mechanic: 'CADEIRADA', hp: 72, speed: 1.85, power: 11, score: 150, w: 44, h: Math.round(PLAYER_BASE_HEIGHT * 0.96), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.96), scaleFactor: 0.96, capangaRow: 0, dashChance: 0.18, strafeChance: 0.30, knockback: 20 },
  { name: 'CLIENTE ATRITADA', mechanic: 'BOLSADA RÁPIDA', hp: 70, speed: 2.35, power: 13, score: 150, w: 42, h: Math.round(PLAYER_BASE_HEIGHT * 0.93), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.93), scaleFactor: 0.93, capangaRow: 1, dashChance: 0.25, strafeChance: 0.42, knockback: 18 },
  { name: 'GERENTE SANTANDER', mechanic: 'MALETADA', hp: 115, speed: 2.1, power: 19, score: 300, w: 46, h: Math.round(PLAYER_BASE_HEIGHT * 1.00), spriteH: Math.round(PLAYER_BASE_HEIGHT * 1.00), scaleFactor: 1.00, capangaRow: 2, dashChance: 0.32, strafeChance: 0.36, knockback: 28 },
  { name: 'LUTADOR DE SUMÔ', mechanic: 'IMPACTO PESADO', hp: 210, speed: 1.2, power: 32, score: 500, w: 54, h: Math.round(PLAYER_BASE_HEIGHT * 1.08), spriteH: Math.round(PLAYER_BASE_HEIGHT * 1.08), scaleFactor: 1.08, capangaRow: 3, dashChance: 0.24, strafeChance: 0.18, knockback: 46 },
  { name: 'NINJA FRACO', mechanic: 'FLANCO RÁPIDO', hp: 82, speed: 2.85, power: 14, score: 200, w: 44, h: Math.round(PLAYER_BASE_HEIGHT * 0.95), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.95), scaleFactor: 0.95, capangaRow: 4, dashChance: 0.38, strafeChance: 0.55, knockback: 18 },
  { name: 'NINJA MÉDIO', mechanic: 'CORTE DUPLO', hp: 112, speed: 3.15, power: 21, score: 250, w: 46, h: Math.round(PLAYER_BASE_HEIGHT * 0.98), spriteH: Math.round(PLAYER_BASE_HEIGHT * 0.98), scaleFactor: 0.98, capangaRow: 5, dashChance: 0.48, strafeChance: 0.52, knockback: 26 },
  { name: 'NINJA FORTE', mechanic: 'BOMBA NINJA', hp: 148, speed: 3.4, power: 28, score: 350, w: 48, h: Math.round(PLAYER_BASE_HEIGHT * 1.00), spriteH: Math.round(PLAYER_BASE_HEIGHT * 1.00), scaleFactor: 1.00, capangaRow: 6, dashChance: 0.58, strafeChance: 0.60, knockback: 34, throwsBombs: true }
];

// ==========================================
// 3. CARREGADOR DE IMAGENS (bg1..bg12 + SPRITES + IUPI)
// ==========================================
const BG_COUNT = 12;
const CHUNK_WIDTH = 1280;
const WORLD_WIDTH = BG_COUNT * CHUNK_WIDTH;
const DOOR_X = WORLD_WIDTH - 190;

const Assets = {
  bg: new Array(BG_COUNT).fill(null),
  cardsImg: null,
  sheets: {},
  animations: {},
  capangasImg: null,
  capangasMap: [],
  bossesImg: null,
  bossMap: null,
  iupiImg: null,
  loadedCount: 0,
  totalTargets: 8 + BG_COUNT
};

const ASSET_MANIFEST = [
  'take_sheet','pedro_sheet','lucao_sheet','plinio_sheet','rochinha_sheet',
  'iupi','capangas','bosses'
].map(key => ({key, candidates: [assetPath + key + '.webp']}));
const requested = new Set();
function preloadStreet(index) {
  for (let i = Math.max(0,index-1); i < Math.min(index+3,BG_COUNT); i++) {
    if (requested.has(i)) continue;
    requested.add(i);
    loadCandidateSequence({key:'bg_'+i,candidates:[assetPath+'bg'+(i+1)+'.webp']});
  }
}

function normBox(img, nx, ny, nw, nh) {
  const x = Math.max(0, Math.min(img.width - 1, Math.round(nx * img.width)));
  const y = Math.max(0, Math.min(img.height - 1, Math.round(ny * img.height)));
  const w = Math.max(1, Math.min(img.width - x, Math.round(nw * img.width)));
  const h = Math.max(1, Math.min(img.height - y, Math.round(nh * img.height)));
  return { x, y, w, h };
}

const heroFrames = {"lucao_sheet":{"idle":[[29,12,100,168],[155,12,101,168]] ,
"walk":[[533,11,113,170],[671,12,75,171],[778,11,83,172],[876,10,94,171]] ,
"jump":[[448,217,116,153],[579,211,107,136],[712,199,111,157],[849,214,110,147]] ,
"attack":[[243,404,112,151],[363,404,137,152],[495,404,129,152],[631,406,122,150],[756,406,142,150]] ,
"hurt":[[18,592,106,140],[134,586,114,146],[251,586,116,146]] ,
"special":[[157,753,95,125],[313,750,107,131],[476,748,115,125],[645,742,123,127]]} ,
"rochinha_sheet":{"idle":[[24,13,105,168],[155,14,100,166]] ,
"walk":[[542,13,112,167],[667,13,79,167],[773,14,89,167],[876,13,94,167]] ,
"jump":[[452,220,114,145],[587,213,104,130],[715,206,121,148],[848,213,121,144]] ,
"attack":[[242,402,117,157],[362,402,140,157],[495,402,132,157],[627,401,125,157],[759,404,149,154]] ,
"hurt":[[18,593,101,142],[135,591,115,143],[250,593,118,142]] ,
"special":[[179,749,132,131],[332,757,165,123],[517,756,174,124],[707,755,202,125]]} ,
"pedro_sheet":{"idle":[[29,11,93,170],[157,11,93,169]] ,
"walk":[[544,11,106,167],[668,11,75,169],[776,12,83,168],[873,11,93,166]] ,
"jump":[[452,219,107,150],[593,213,93,125],[721,201,100,150],[848,211,101,144]] ,
"attack":[[238,405,116,152],[357,404,138,154],[490,407,122,151],[624,407,127,151],[762,406,135,150]] ,
"hurt":[[23,598,93,139],[139,593,105,144],[259,598,111,137]] ,
"special":[[266,766,207,110],[491,766,255,109],[763,766,275,108],[1047,770,243,105]]} ,
"take_sheet":{"idle":[[25,12,108,165],[156,11,105,168]] ,
"walk":[[548,9,111,172],[675,10,93,171],[793,9,105,174],[905,11,105,175]] ,
"jump":[[430,216,119,153],[565,200,113,136],[711,200,117,148],[847,204,126,146]] ,
"attack":[[237,393,128,159],[356,393,147,159],[480,393,139,160],[615,393,159,159],[767,393,154,160]] ,
"hurt":[[15,591,110,142],[125,581,118,148],[247,587,129,144]] ,
"special":[[253,742,163,142],[435,742,259,142],[710,744,256,140],[982,746,229,138]]} ,
"plinio_sheet":{"idle":[[44,8,85,144],[187,8,86,143]] ,
"walk":[[598,7,89,144],[738,7,80,145],[862,7,81,144],[968,8,106,143]] ,
"jump":[[599,180,103,123],[750,167,101,130],[907,162,101,135],[1058,167,98,136]] ,
"attack":[[353,320,115,129],[499,321,161,128],[669,321,130,128],[846,321,123,128],[1016,320,141,129]] ,
"hurt":[[44,457,104,121],[194,456,124,122],[346,452,129,126]] ,
"special":[[302,593,198,127],[520,593,211,127],[747,592,240,127],[1020,592,245,127]]}};
function buildHeroMap(key,img) {
  const width=key==='plinio_sheet'?2172:1774, height=key==='plinio_sheet'?724:887;
  return Object.fromEntries(Object.entries(heroFrames[key]).map(([pose,boxes])=>[pose,
    boxes.map(([x,y,w,h])=>normBox(img,x/width,y/height,w/width,h/height))]));
}

function buildCapangasMap(img) {
  return [[[38,4,99,110],[174,4,88,109],[296,7,82,105],[414,5,79,106],[535,10,85,101],[644,12,70,98],[734,12,69,97],[830,12,61,98],[919,13,64,97],[1005,15,98,96],[1115,12,95,100]],
    [[43,128,77,100],[181,128,73,101],[299,129,73,100],[419,129,72,99],[550,128,68,99],[650,129,63,97],[739,129,63,98],[829,134,65,93],[929,131,86,96],[1037,131,91,96],[1140,131,97,96]],
    [[39,236,90,106],[176,237,80,104],[305,240,68,100],[418,240,65,99],[543,241,63,98],[645,240,62,98],[741,241,61,97],[831,241,59,97],[926,240,64,98],[1041,241,87,98],[1153,241,90,98]],
    [[38,346,99,98],[175,348,88,96],[302,349,77,94],[419,349,77,91],[534,353,68,86],[626,354,66,85],[716,354,64,85],[801,354,67,85],[895,354,66,85],[995,349,109,94],[1127,349,112,92]],
    [[36,453,84,79],[176,453,76,78],[304,455,70,76],[420,455,66,75],[529,455,63,75],[622,456,63,74],[719,456,61,74],[812,456,65,74],[908,456,70,74],[1019,456,88,74],[1137,456,91,74]],
    [[39,543,75,84],[177,543,79,84],[299,543,74,82],[416,544,67,79],[515,544,68,79],[616,545,66,78],[713,545,67,78],[812,545,70,78],[917,545,62,78],[1015,544,97,79],[1139,544,103,79]],
    [[34,633,80,88],[166,633,83,88],[289,632,81,89],[406,634,77,86],[514,635,74,84],[618,636,70,83],[718,636,66,83],[815,636,69,83],[911,635,72,84],[1010,635,106,84],[1133,637,105,82]]].map(row => {
    const f = row.map(([x,y,w,h]) => normBox(img,(x-1)/2172,(y-1)/724,(w+2)/2172,(h+2)/724));
    return {idle:f.slice(0,2),walk:f.slice(2,7),attack:f.slice(8,11),hurt:[f[7]],dead:[f[7]]};
  });
}
function buildBossesMap(img) {
  return [[[30,11,98,118],[158,11,94,118],[284,11,99,118],[421,11,90,117],[562,11,74,114],[675,13,89,115],[784,12,96,110],[896,15,112,107],[1011,17,118,106],[1131,18,116,104],[1256,1,190,121]],
    [[28,136,99,134],[165,137,88,133],[292,148,81,122],[409,148,83,119],[515,144,74,123],[605,147,85,118],[698,148,79,119],[798,146,107,122],[925,144,117,123],[1059,147,120,122],[1207,147,101,123]],
    [[29,278,83,104],[151,278,83,104],[286,280,78,101],[401,283,74,98],[503,282,79,97],[614,283,70,99],[694,283,72,96],[786,283,66,96],[865,284,54,95],[939,283,76,96],[1027,283,73,96]],
    [[25,388,95,110],[151,388,93,110],[280,388,89,109],[410,398,74,96],[519,398,77,97],[624,397,71,98],[723,398,69,98],[811,397,76,97],[911,397,92,99],[1010,397,111,97],[1126,401,97,94]],
    [[32,505,77,105],[154,505,77,105],[281,505,80,105],[400,508,68,98],[509,507,68,98],[617,506,73,102],[709,507,74,101],[803,508,74,101],[900,510,95,99],[1005,513,90,95],[1114,507,92,100]],
    [[23,615,84,107],[147,615,83,107],[266,618,78,104],[379,625,73,94],[480,620,80,100],[591,621,71,98],[698,621,69,98],[794,619,82,101],[903,621,94,98],[1012,622,86,97],[1118,623,97,96]]].map(row => {
    const f = row.map(([x,y,w,h]) => normBox(img,(x-1)/2172,(y-1)/724,(w+2)/2172,(h+2)/724));
    return {idle:f.slice(0,2),walk:f.slice(2,7),attack:f.slice(8,11),hurt:[f[7]],dead:[f[7]]};
  });
}
function loadCandidateSequence(item, idx = 0) {
  if (idx >= item.candidates.length) {
    failedImages.set(item.key,item);
    byId('retry-load').hidden=false;
    byId('load-status').textContent='FALHA AO CARREGAR • TENTE NOVAMENTE';
    return;
  }
  const img = new Image();
  img.decoding='async';
  img.onload = () => {
    Assets.loadedCount++;
    if (item.key.startsWith('bg_')) {
      const bgIdx = Number(item.key.split('_')[1]);
      Assets.bg[bgIdx] = img;
    } else if (item.key === 'cards') {
      Assets.cardsImg = img;
    } else if (item.key === 'iupi') {
      Assets.iupiImg = img;
      // Sem folha animada no projeto original. Usa o retrato completo.
      Assets.sheets.prado_sheet = img;
      Assets.animations.prado_sheet = {idle:[normBox(img,0,0,1,1)]};
    } else if (item.key === 'capangas') {
      Assets.capangasImg = img;
      Assets.capangasMap = buildCapangasMap(img);
    } else if (item.key === 'bosses') {
      Assets.bossesImg = img;
      Assets.bossMap = buildBossesMap(img);
    } else {
      Assets.sheets[item.key] = img;
      Assets.animations[item.key] = buildHeroMap(item.key,img);
    }

    const st = document.getElementById('load-status');
    if (st && !failedImages.size) st.textContent = readyToPlay() ? (lite?'MODO LEVE • PRONTO':'PRONTO PARA JOGAR') : 'CARREGANDO '+Assets.loadedCount+'/'+loadGoal;
    if (!item.key.startsWith('bg_') && !byId('select-screen').classList.contains('hidden')) renderCharCards();
  };
  img.onerror = () => {
    if(idx===0) item.candidates.push(item.candidates[0]+'?retry=1',item.candidates[0]+'?retry=2');
    setTimeout(()=>loadCandidateSequence(item,idx+1),400*(idx+1));
  };
  img.src = encodeURI(item.candidates[idx]);
}

// ==========================================
// 4. CONTROLE DE VOLUME (SOMENTE MENU INICIAL) + MOBILE UI
// ==========================================
function ensureAudioAndMobileControls() {
  const titleScreen = document.getElementById('title-screen');
  if (titleScreen && !document.getElementById('title-music-vol-control-box')) {
    const box = document.createElement('div');
    box.id = 'title-music-vol-control-box';
    box.style.cssText = 'margin:12px auto 0;max-width:380px;padding:8px 12px;background:rgba(10,6,24,0.88);border:2px solid #ffcc00;border-radius:6px;text-align:center;';
    box.innerHTML = `
      <div style="font-size:8px;color:#ffcc00;margin-bottom:6px;">VOLUME DA MÚSICA: <span id="title-music-val">${Settings.musicVolume}%</span></div>
      <div style="display:flex;align-items:center;gap:8px;justify-content:center;">
        <button id="btn-title-music-mute" type="button" style="padding:5px 8px;font-family:'Press Start 2P',monospace;font-size:7px;cursor:pointer;background:#1e293b;color:#fff;border:1px solid #94a3b8;">${Settings.musicVolume === 0 ? 'ATIVAR' : 'MUDO'}</button>
        <input id="title-music-slider" type="range" min="0" max="100" step="1" value="${Settings.musicVolume}" style="flex:1;max-width:220px;cursor:pointer;" />
      </div>
    `;
    titleScreen.appendChild(box);
  }

  const cfgScreen = document.getElementById('config-screen');
  if (cfgScreen && !document.getElementById('music-vol-control-box')) {
    const box = document.createElement('div');
    box.id = 'music-vol-control-box';
    box.style.cssText = 'margin:14px auto;max-width:460px;padding:10px 14px;background:rgba(15,23,42,0.88);border:2px solid #38bdf8;border-radius:6px;text-align:center;';
    box.innerHTML = `
      <div style="font-size:9px;color:#ffcc00;margin-bottom:8px;">VOLUME DA MÚSICA: <span id="cfg-music-val">${Settings.musicVolume}%</span></div>
      <div style="display:flex;align-items:center;gap:10px;justify-content:center;">
        <button id="btn-music-mute" type="button" style="padding:6px 10px;font-family:'Press Start 2P',monospace;font-size:8px;cursor:pointer;background:#1e293b;color:#fff;border:1px solid #94a3b8;">${Settings.musicVolume === 0 ? 'ATIVAR' : 'MUDO'}</button>
        <input id="cfg-music-slider" type="range" min="0" max="100" step="1" value="${Settings.musicVolume}" style="flex:1;max-width:260px;cursor:pointer;" />
      </div>
    `;
    const backBtn = document.getElementById('btn-back-title');
    if (backBtn && backBtn.parentNode) {
      backBtn.parentNode.insertBefore(box, backBtn);
    } else {
      cfgScreen.appendChild(box);
    }
  }

  const legacyHudWidget = document.getElementById('hud-music-widget');
  if (legacyHudWidget) {
    legacyHudWidget.remove();
  }

  const sliderIds = ['title-music-slider', 'cfg-music-slider'];
  sliderIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el && !el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('input', (e) => {
        MusicFX.setVolumePercent(e.target.value);
      });
      el.addEventListener('change', (e) => {
        MusicFX.setVolumePercent(e.target.value);
      });
    }
  });

  ['btn-title-music-mute', 'btn-music-mute'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        if (Settings.musicVolume > 0) {
          btn.dataset.prevVol = String(Settings.musicVolume);
          MusicFX.setVolumePercent(0);
        } else {
          const restoreVol = Number(btn.dataset.prevVol) || 60;
          MusicFX.setVolumePercent(restoreVol);
        }
      });
    }
  });

  const actionButtons = Array.from(document.querySelectorAll('#touch-controls [data-key="KeyK"], #touch-controls [data-key="KeyJ"], #touch-controls [data-key="KeyL"], .touch-action, .btn-jump, .btn-attack, .btn-special'));
  actionButtons.forEach((btn) => {
    btn.style.minWidth = lite?'50px':'68px';
    btn.style.minHeight = lite?'50px':'68px';
    btn.style.margin = '4px';
    btn.style.fontSize = '10px';
  });

  syncVolumeControlsUI();
}

function syncVolumeControlsUI() {
  const pct = Settings.musicVolume;
  const titleVal = document.getElementById('title-music-val');
  const cfgVal = document.getElementById('cfg-music-val');
  const titleSlider = document.getElementById('title-music-slider');
  const cfgSlider = document.getElementById('cfg-music-slider');
  const titleMute = document.getElementById('btn-title-music-mute');
  const cfgMute = document.getElementById('btn-music-mute');
  if (titleVal) titleVal.textContent = `${pct}%`;
  if (cfgVal) cfgVal.textContent = `${pct}%`;
  if (titleSlider && Number(titleSlider.value) !== pct) titleSlider.value = String(pct);
  if (cfgSlider && Number(cfgSlider.value) !== pct) cfgSlider.value = String(pct);
  if (titleMute) titleMute.textContent = pct === 0 ? 'ATIVAR' : 'MUDO';
  if (cfgMute) cfgMute.textContent = pct === 0 ? 'ATIVAR' : 'MUDO';
}

// ==========================================
// 5. SOCKET.IO MULTIPLAYER (P1..P5 + CORES + PRONTO)
// ==========================================
let gameMode = '1p';
let p1HeroIdx = 0;
let p2HeroIdx = 1;
let nextSelectSlot = 1;

const SocketMP = {
  socket: null,
  connected: false,
  serverUrl: window.SOCKET_IO_URL || location.origin,
  roomId: 'SANTANDER01',
  mySlot: 1,
  myId: null,
  isHost: false,
  isReady: false,
  readyCount: 0,
  canHostStart: false,
  playersInRoom: [],
  remoteKeysByPlayer: {},
  remoteActionsByPlayer: {},
  lastSyncTime: 0,
  lastPlayerSyncTime: 0,

  bindSocketEvents(sock) {
    sock.on('connect', () => {
      this.connected = true;
      this.myId = sock.id;
      this.joinCurrentRoom();
    });

    sock.on('connect_error', () => {
      this.connected = false;
      this.isHost = false;
      this.canHostStart = false;
      this.updateLobbyUI();
      this.setStatus(`FALHA AO CONECTAR EM ${this.serverUrl} — VERIFIQUE O SERVIDOR`);
    });

    sock.on('disconnect', () => {
      if (Game.running && gameMode === '2p') {
        Game.running = false;
        cancelAnimationFrame(frameId);
        applyTouchVisibility();
        document.getElementById('exit-room').hidden = true;
        document.getElementById('select-screen').classList.remove('hidden');
      }
      this.connected = false;
      this.isHost = false;
      this.isReady = false;
      this.readyCount = 0;
      this.canHostStart = false;
      this.playersInRoom = [];
      this.updateLobbyUI();
      renderCharCards();
      this.setStatus('DESCONECTADO DO SERVIDOR SOCKET.IO');
      refreshRooms();
    });

    sock.on('joined_room', ({ roomId, slot, isHost, playerId, ticket, edition, seat }) => {
      try {
        const data = JSON.stringify({ticket,edition,seat});
        sessionStorage.setItem('take.room.'+roomId,data);
        localStorage.setItem('take.room.'+roomId,data);
      } catch {}
      document.getElementById('exit-room').textContent = '◀ SALAS • '+roomId;
      this.ticket = ticket;
      this.intent = 'join';
      document.getElementById('mp-room-input').value = roomId;
      this.roomId = roomId;
      this.mySlot = slot;
      this.myId = playerId || sock.id;
      this.isHost = Boolean(isHost);
      this.isReady = false;
      this.updateLobbyUI();
    });

    sock.on('room_error', msg => {
      this.socket.disconnect();
      this.setStatus(msg);
      refreshRooms();
    });

    sock.on('room_full', ({ roomId, maxPlayers }) => {
      this.socket.disconnect();
      this.setStatus(`SALA ${roomId} LOTADA (MÁX. ${maxPlayers || 5} JOGADORES)`);
    });

    sock.on('hero_locked', () => {
      this.setStatus('ESSE PERSONAGEM JÁ FOI CONFIRMADO POR OUTRO JOGADOR');
    });

    sock.on('hero_required', () => {
      this.setStatus('ESCOLHA UM PERSONAGEM ANTES DE CLICAR EM ESTOU PRONTO');
    });

    sock.on('not_host', () => {
      this.setStatus('APENAS O ANFITRIÃO (P1) PODE INICIAR A FASE');
    });

    sock.on('cannot_start_yet', () => {
      this.setStatus('É PRECISO PELO MENOS 1 JOGADOR PRONTO PARA O P1 INICIAR');
    });

    sock.on('lobby_update', ({ roomId, hostId, players, readyCount, canHostStart, allReady, playerCount, maxPlayers }) => {
      this.playersInRoom = Array.isArray(players) ? players : [];
      this.readyCount = typeof readyCount === 'number'
        ? readyCount
        : this.playersInRoom.filter((p) => p.ready).length;
      this.canHostStart = Boolean(canHostStart ?? allReady ?? (this.readyCount >= 1));
      this.isHost = Boolean(hostId && this.myId && hostId === this.myId);

      const me = this.playersInRoom.find((p) => p.id === this.myId);
      if (me && Game.running && gameMode === '2p') {
        const ids = new Set(this.playersInRoom.map(p => p.id));
        Game.players = Game.players.filter(p => ids.has(p.socketId));
        for (const rp of this.playersInRoom) {
          let p = Game.players.find(v=>v.socketId===rp.id);
          if (!p) {
            p = createPlayerEntity(rp.confirmedHeroIdx ?? rp.draftHeroIdx ?? 0,rp.slot,Game.cameraX+160,420);
            p.socketId=rp.id;
            Game.players.push(p);
          }
          Object.assign(p,{label:rp.label,slot:rp.slot,color:rp.color});
        }
      }
      if (me) {
        this.mySlot = me.slot;
        this.isReady = Boolean(me.ready);
      }

      if (this.playersInRoom[0]) {
        const h0 = this.playersInRoom[0].ready ? this.playersInRoom[0].confirmedHeroIdx : this.playersInRoom[0].draftHeroIdx;
        if (typeof h0 === 'number') p1HeroIdx = h0;
      }
      if (this.playersInRoom[1]) {
        const h1 = this.playersInRoom[1].ready ? this.playersInRoom[1].confirmedHeroIdx : this.playersInRoom[1].draftHeroIdx;
        if (typeof h1 === 'number') p2HeroIdx = h1;
      }

      if(currentResult?.mode==='multi' && this.isHost && !byId('end-screen').classList.contains('hidden') && !currentResult.saved){
        byId('team-form').hidden=false;
        byId('rank-note').textContent='Você é o anfitrião. Registre o nome do time.';
      }
      this.updateLobbyUI(roomId, playerCount, maxPlayers);
      renderCharCards();
    });

    sock.on('team_finish', result => {
      if(Game.running && gameMode==='2p') showWin(result, this.isHost);
    });
    sock.on('team_ranked', row => {
      if(currentResult?.id===row.id) registered(row);
    });
    sock.on('resume_match', ({players, stage, states, pickups, bombs, elapsed}) => {
      startGame(true,players);
      runStart=performance.now()-(elapsed||0);
      Object.assign(Game,stage,{activeCutscene:null,pickups,bombs});
      for (const player of Game.players) {
        const saved = states[player.socketId];
        if (saved) Object.assign(player, saved, {state:'idle',z:0});
        player.x = Math.min(Game.cameraX+900, Math.max(Game.cameraX+60,player.x));
      }
      preloadStreet(Math.floor(Game.cameraX/CHUNK_WIDTH));
    });
    sock.on('match_start', ({ players, matchPlayerCount }) => {
      if (Array.isArray(players)) {
        this.playersInRoom = players;
      }
      if (typeof matchPlayerCount === 'number') {
        Game.matchPlayerCount = matchPlayerCount;
      }
      if (!Game.running) {
        startGame(true, players);
      }
    });

    sock.on('remote_input', ({ playerId, keys }) => {
      if (playerId) {
        this.remoteKeysByPlayer[playerId] = keys || {};
      }
    });

    sock.on('remote_action', ({ playerId, action }) => {
      if (!playerId || !action) return;
      if (!this.remoteActionsByPlayer[playerId]) {
        this.remoteActionsByPlayer[playerId] = { attack: false, special: false };
      }
      if (action === 'attack') this.remoteActionsByPlayer[playerId].attack = true;
      if (action === 'special') this.remoteActionsByPlayer[playerId].special = true;
    });



    sock.on('enemy_attack_hit', ({ targetPlayerId, damage, knockbackX }) => {
      if (!Game.running || !targetPlayerId || targetPlayerId !== this.myId) return;
      const mePl = Game.players.find(pl => pl.socketId === this.myId);
      if (!mePl || mePl.lives <= 0 || mePl.invuln > 0) return;

      const hitDmg = Math.max(6, Math.round(Number(damage) || 16));
      mePl.hp -= hitDmg;
      mePl.state = 'hurt';
      mePl.stateTimer = 15;
      mePl.invuln = 32;
      if (typeof knockbackX === 'number') {
        mePl.x = Math.max(35, Math.min(WORLD_WIDTH - 50, mePl.x + knockbackX));
      }
      Game.shake = 7;
      AudioFX.hit();
      spawnHitParticles(mePl.x, mePl.y - 45, '#ef4444');
      spawnFloatingText(`-${hitDmg}`, mePl.x, mePl.y - 75, '#ef4444');

      if (mePl.hp <= 0) {
        mePl.lives--;
        if (mePl.lives > 0) {
          mePl.hp = mePl.maxHp;
          mePl.sp = 100;
          mePl.invuln = 90;
          spawnFloatingText('VIDA RESTAURADA!', mePl.x, mePl.y - 95, '#4dff88');
        }
      }
      this.emitPlayerSync(mePl, true);
    });

    sock.on('pickup_collected', ({ pickupId }) => {
      if (!Game.running || !pickupId) return;
      const item = Game.pickups.find(pk => pk.id === pickupId);
      if (item) item.collected = true;
    });

    sock.on('bomb_spawned', (bomb) => {
      if (!Game.running || !bomb || this.isHost) return;
      if (!Game.bombs.some(b => b.id === bomb.id)) {
        Game.bombs.push({ ...bomb });
      }
    });

    sock.on('cutscene_event', (cs) => {
      if (!Game.running || !cs) return;
      if (!Game.triggeredCutscenes[cs.key]) {
        Game.triggeredCutscenes[cs.key] = true;
        Game.activeCutscene = { title: cs.title, subtitle: cs.subtitle, timer: 85, maxTimer: 85 };
      }
    });

    sock.on('iupi_event', () => {
      if (!Game.running) return;
      triggerIupiAppearance();
    });

    sock.on('boss_defeated_egg', ({ bossKey, bossName, defeatedBossCount }) => {
      if (!Game.running) return;
      if (typeof defeatedBossCount === 'number') {
        Game.defeatedBossCount = defeatedBossCount;
      }
      triggerPradoEasterEgg(bossKey || bossName || String(Date.now()));
    });

    sock.on('remote_state', (snapshot) => {
      if (!snapshot || !Game.running || this.isHost) return;
      Game.cameraX = snapshot.cameraX ?? Game.cameraX;
      Game.cameraLocked = snapshot.cameraLocked ?? Game.cameraLocked;
      Game.currentWave = snapshot.currentWave ?? Game.currentWave;
      Game.bossDefeated = snapshot.bossDefeated ?? Game.bossDefeated;
      Game.defeatedBossCount = snapshot.defeatedBossCount ?? Game.defeatedBossCount;
      Game.santanderUnlocked = snapshot.santanderUnlocked ?? Game.santanderUnlocked;
      Game.score = snapshot.score ?? Game.score;
      if (typeof snapshot.matchPlayerCount === 'number') {
        Game.matchPlayerCount = snapshot.matchPlayerCount;
      }
    });

    sock.on('enemies_state', ({ enemies, pickups, bombs, stageState, playerStates }) => {
      if (!Game.running) return;
      if (stageState) {
        Game.cameraX = stageState.cameraX ?? Game.cameraX;
        Game.cameraLocked = stageState.cameraLocked ?? Game.cameraLocked;
        Game.currentWave = stageState.currentWave ?? Game.currentWave;
        Game.bossDefeated = stageState.bossDefeated ?? Game.bossDefeated;
        Game.defeatedBossCount = stageState.defeatedBossCount ?? Game.defeatedBossCount;
        Game.santanderUnlocked = stageState.santanderUnlocked ?? Game.santanderUnlocked;
        Game.score = stageState.score ?? Game.score;
        if (typeof stageState.matchPlayerCount === 'number') {
          Game.matchPlayerCount = stageState.matchPlayerCount;
        }
      }

      if (Array.isArray(enemies)) {
        const incomingIds = new Set();
        const existingById = new Map(Game.enemies.map(e => [e.id, e]));

        enemies.forEach((srvEn, idx) => {
          if (!srvEn || srvEn.id === undefined || srvEn.state === 'dead') return;
          incomingIds.add(srvEn.id);

          const baseType = ENEMY_TYPES[srvEn.capangaRow] || ENEMY_TYPES[srvEn.type] || ENEMY_TYPES[0];
          const computedH = srvEn.isBoss
            ? Math.round(PLAYER_BASE_HEIGHT * (srvEn.bossScale || 1.12))
            : (baseType.spriteH || PLAYER_BASE_HEIGHT);
          const cleanZ = srvEn.isBoss && !srvEn.landed ? Math.max(0, Number(srvEn.z) || 0) : 0;
          const clampedY = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, Number(srvEn.y || LANE_TOP)));

          const prev = existingById.get(srvEn.id);
          if (prev) {
            Object.assign(prev, baseType, srvEn, {
              h: computedH,
              spriteH: computedH,
              z: cleanZ,
              targetX: Number(srvEn.x),
              targetY: clampedY,
              targetZ: cleanZ
            });
          } else {
            Game.enemies.push({
              ...baseType,
              ...srvEn,
              h: computedH,
              spriteH: computedH,
              x: Number(srvEn.x),
              y: clampedY,
              z: cleanZ,
              targetX: Number(srvEn.x),
              targetY: clampedY,
              targetZ: cleanZ,
              animTick: idx * 7
            });
          }
        });

        Game.enemies = Game.enemies.filter(e => incomingIds.has(e.id));

        const aliveServerEnemies = enemies.filter(e => e && e.state !== 'dead');
        if (aliveServerEnemies.length === 0) {
          Game.cameraLocked = false;
        }
      }

      if (Array.isArray(pickups)) {
        Game.pickups = pickups;
      }
      if (Array.isArray(bombs) && !this.isHost) {
        Game.bombs = bombs;
      }
      if (playerStates && typeof playerStates === 'object') {
        Object.values(playerStates).forEach((pState) => {
          if (!pState || !pState.playerId || pState.playerId === this.myId) return;
          const targetPl = Game.players.find(pl => pl.socketId === pState.playerId);
          if (!targetPl) return;
          targetPl.x = pState.x ?? targetPl.x;
          targetPl.y = pState.y ?? targetPl.y;
          targetPl.z = pState.z ?? targetPl.z;
          targetPl.facing = pState.facing ?? targetPl.facing;
          targetPl.hp = pState.hp ?? targetPl.hp;
          targetPl.maxHp = pState.maxHp ?? targetPl.maxHp;
          targetPl.lives = pState.lives ?? targetPl.lives;
          targetPl.sp = pState.sp ?? targetPl.sp;
          targetPl.state = pState.state ?? targetPl.state;
          targetPl.stateTimer = pState.stateTimer ?? 0;
          targetPl.stateMaxTimer = pState.stateMaxTimer ?? (targetPl.state==='attack'?22:46);
          targetPl.invuln = pState.invuln ?? targetPl.invuln;
        });
      }
    });
  },

  connect() {
    if (typeof io === 'undefined') {
      this.setStatus('SOCKET.IO NÃO ENCONTRADO — MODO 2P LOCAL ATIVO');
      return;
    }

    const serverInput = document.getElementById('mp-server-input');
    const roomInput = document.getElementById('mp-room-input');
    const defaultHostUrl = location.origin;
    const nextUrl = (serverInput && serverInput.value.trim()) || this.serverUrl || defaultHostUrl;
    const nextRoom = (roomInput && roomInput.value.trim().toUpperCase()) || 'SANTANDER01';

    const urlChanged = nextUrl !== this.serverUrl;
    this.serverUrl = nextUrl;
    this.roomId = nextRoom;

    if (!this.socket || urlChanged) {
      if (this.socket) {
        this.socket.disconnect();
      }
      this.connected = false;
      this.isHost = false;
      this.canHostStart = false;
      this.updateLobbyUI();
      this.socket = io(this.serverUrl, {
        transports: ['websocket', 'polling']
      });
      this.bindSocketEvents(this.socket);
    } else if (this.socket.connected) {
      this.joinCurrentRoom();
    } else {
      this.socket.connect();
    }
  },

  joinCurrentRoom() {
    if (!this.socket || !this.socket.connected) return;
    this.isReady = false;
    this.socket.emit('join_room', { roomId: this.roomId, intent: this.intent, ticket: this.ticket });
  },

  sendSelectedHero(heroIdx) {
    this.isReady = false;
    this.updateLobbyUI();
    if (this.socket && this.socket.connected) {
      this.socket.emit('select_hero', { heroIdx });
    }
  },

  toggleReady() {
    if (!this.connected) {
      this.connect();
      return;
    }
    const me = this.playersInRoom.find((p) => p.id === this.myId);
    const chosenIdx = me ? (me.draftHeroIdx ?? me.confirmedHeroIdx) : null;
    if (!this.isReady && (typeof chosenIdx !== 'number' || chosenIdx < 0)) {
      this.setStatus('ESCOLHA UM PERSONAGEM ANTES DE CLICAR EM ESTOU PRONTO');
      return;
    }
    this.isReady = !this.isReady;
    this.updateLobbyUI();
    this.socket.emit('set_ready', { ready: this.isReady });
  },

  hostStartMatch() {
    if (!this.connected || !this.isHost || !this.canHostStart) return;
    this.socket.emit('host_start_match');
  },

  updateLobbyUI(roomId = this.roomId, playerCount = this.playersInRoom.length, maxPlayers = 5) {
    const readyBtn = document.getElementById('btn-mp-ready');
    const hostStartBtn = document.getElementById('btn-mp-host-start');
    const bottomStartBtn = document.getElementById('btn-start-fight');
    const myTag = this.connected
      ? `P${this.mySlot}${this.isHost ? ' (ANFITRIÃO)' : ''}`
      : 'SEM CONEXÃO';

    if (readyBtn) {
      readyBtn.classList.remove('hidden');
      readyBtn.classList.toggle('is-ready', this.isReady);
      readyBtn.textContent = this.isReady ? 'PRONTO! (CANCELAR)' : 'ESTOU PRONTO';
    }

    if (hostStartBtn) {
      hostStartBtn.classList.remove('hidden');
      hostStartBtn.textContent = this.connected && !this.isHost ? 'AGUARDANDO P1' : 'INICIAR PARTIDA ▶';
      hostStartBtn.disabled = !(this.connected && this.isHost && this.canHostStart);
    }

    if (bottomStartBtn) {
      if (gameMode === '2p') {
        bottomStartBtn.classList.add('hidden');
        const joined = this.connected && this.playersInRoom.some(p => p.id === this.myId);
        document.getElementById('char-grid').classList.toggle('hidden', !joined);
        document.getElementById('mp-room-input').readOnly = joined;
        document.getElementById('mp-create').textContent = joined ? 'SAIR DA SALA' : '+ CRIAR SALA';
        document.getElementById('btn-mp-connect').classList.toggle('hidden', joined);
        readyBtn.disabled = !joined;
        document.getElementById('online-list').hidden = joined;
      } else {
        document.getElementById('char-grid').classList.remove('hidden');
        bottomStartBtn.classList.remove('hidden');
        bottomStartBtn.disabled = false;
        bottomStartBtn.textContent = 'INICIAR FASE 1 ▶';
      }
    }

    const detailsEl = document.getElementById('mp-lobby-details');
    if (detailsEl) {
      const listText = this.playersInRoom
        .map((p) => {
          const activeIdx = p.ready ? p.confirmedHeroIdx : p.draftHeroIdx;
          const hName = typeof activeIdx === 'number' && HEROES[activeIdx] ? HEROES[activeIdx].name : 'SEM ESCOLHA';
          const isMeTag = p.id === this.myId ? ' [VOCÊ]' : '';
          return `${p.label}${isMeTag}[${hName}:${p.ready ? 'PRONTO' : 'PENDENTE'}]`;
        })
        .join(' • ');

      detailsEl.textContent = !this.connected ? "" : `SALA ${roomId} • VOCÊ: ${myTag} • JOGADORES: ${playerCount}/${maxPlayers} • PRONTOS: ${this.readyCount}${listText ? ' • ' + listText : ''}`;
    }

    if (this.connected) {
      if (!this.canHostStart) {
        this.setStatus(
          this.isHost
            ? `SALA ${roomId} • VOCÊ É ${myTag} • ESCOLHA UM HERÓI E CLIQUE EM ESTOU PRONTO`
            : `SALA ${roomId} • VOCÊ É ${myTag} • ESCOLHA SEU HERÓI E CLIQUE ESTOU PRONTO`
        );
      } else if (this.isHost) {
        this.setStatus(`SALA ${roomId} • VOCÊ É ${myTag} • ${this.readyCount} PRONTO(S)! CLIQUE PARA INICIAR`);
      } else {
        this.setStatus(`SALA ${roomId} • VOCÊ É ${myTag} • ${this.readyCount} PRONTO(S) • AGUARDANDO P1 INICIAR A FASE`);
      }
    }
  },

  setStatus(msg) {
    const el = document.getElementById('mp-status-text');
    if (el) el.textContent = msg;
  },

  emitInput(keysObj) {
    if (gameMode === '2p' && this.socket && this.socket.connected && Game.running) {
      this.socket.emit('player_input', { keys: keysObj });
    }
  },

  emitAction(action) {
    if (gameMode === '2p' && this.socket && this.socket.connected && Game.running) {
      this.socket.emit('player_action', { action });
    }
  },

  emitPlayerSync(p, force = false) {
    if (gameMode !== '2p' || !this.socket || !this.socket.connected || !Game.running || !p) return;
    const now = performance.now();
    if (!force && now - this.lastPlayerSyncTime < 50) return;
    this.lastPlayerSyncTime = now;

    this.socket.emit('player_sync', {
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
      hp: p.hp,
      maxHp: p.maxHp,
      lives: p.lives,
      sp: p.sp,
      state: p.state,
      stateTimer:p.stateTimer, stateMaxTimer:p.stateMaxTimer,
      invuln: p.invuln
    });
  },

  emitCollectPickup(pickupId) {
    if (gameMode === '2p' && this.socket && this.socket.connected && Game.running) {
      this.socket.emit('collect_pickup', { pickupId });
    }
  },

  emitNinjaBomb(bomb) {
    if (gameMode === '2p' && this.socket && this.socket.connected && Game.running && this.isHost) {
      this.socket.emit('ninja_bomb_throw', bomb);
    }
  },

  emitEnemyHit(enemyId, damage, knockbackX) {
    if (gameMode === '2p' && this.socket && this.socket.connected && Game.running) {
      this.socket.emit('enemy_hit', { enemyId, damage, knockbackX });
    }
  },

  emitState(force = false, leadX = 0) {
    if (gameMode !== '2p' || !this.socket || !this.socket.connected || !Game.running || !this.isHost) return;
    const now = performance.now();
    if (!force && now - this.lastSyncTime < 50) return;
    this.lastSyncTime = now;

    this.socket.emit('game_state_sync', {
      cameraX: Game.cameraX,

      leadX
    });
  }
};

function savedRoom(id) {
  try { return JSON.parse(sessionStorage.getItem('take.room.'+id) || localStorage.getItem('take.room.'+id)) || {}; } catch { return {}; }
}
const directory = document.getElementById('room-directory');
async function refreshRooms() {
  if (gameMode !== '2p' || SocketMP.connected || document.getElementById('select-screen').classList.contains('hidden')) return;
  try {
    const response = await fetch('/rooms-online',{cache:'no-store'});
    if (!response.ok) throw Error();
    const rooms = await response.json();
    directory.replaceChildren();
    if (!rooms.length) directory.textContent='NENHUMA SALA ABERTA • CRIE A PRIMEIRA';
    for (const r of rooms) {
      const mine = savedRoom(r.id);
      const back = r.started && mine.edition === r.edition && mine.ticket && r.reserved.includes(mine.seat);
      const button = document.createElement('button');
      button.disabled = r.count>=5 || (r.started && !back);
      const status = r.count>=5 ? 'LOTADA' : back ? 'RETOMAR' : r.started ? 'EM PARTIDA' : 'ENTRAR';
      button.textContent = 'SALA '+r.id+'   •   '+r.count+'/5   •   BG '+r.bg+'/12   •   '+status;
      button.onclick = () => {document.getElementById('mp-room-input').value = r.id; openLobby(false);};
      directory.appendChild(button);
    }
  } catch {directory.textContent='ATUALIZANDO SALAS…';}
}
setInterval(refreshRooms,4000);
function leaveLobby() {
  SocketMP.socket?.disconnect();
  SocketMP.socket = null;
  refreshRooms();
  setTimeout(refreshRooms,500);
  document.getElementById('mp-room-input').value = '';
  SocketMP.updateLobbyUI();
  SocketMP.setStatus('CRIE UMA SALA OU DIGITE O CÓDIGO DE UM AMIGO.');
}
function openLobby(create) {
  const input = document.getElementById('mp-room-input');
  if (create && SocketMP.connected && SocketMP.playersInRoom.length) return leaveLobby();
  if (create) input.value = '0';
  SocketMP.ticket = create ? null : savedRoom(input.value.trim()).ticket;
  if (!input.value.trim()) return SocketMP.setStatus('DIGITE O CÓDIGO DA SALA.');
  SocketMP.intent = create ? 'create' : 'join';
  SocketMP.setStatus('CONECTANDO...');
  SocketMP.connect();
}
document.getElementById('mp-create').onclick = () => openLobby(true);
document.getElementById('btn-mp-connect').onclick = () => openLobby(false);
document.getElementById('btn-mp-ready').onclick = () => SocketMP.toggleReady();
document.getElementById('btn-mp-host-start').onclick = () => SocketMP.hostStartMatch();

// ==========================================
// 6. NAVEGAÇÃO DE TELAS
// ==========================================
let menuIndex = 0;
const menuButtons = Array.from(document.querySelectorAll('.menu-item'));

function updateMenuSelection() {
  menuButtons.forEach((btn, i) => btn.classList.toggle('active', i === menuIndex));
}

function handleMenuAction(action) {
  if(action==='ranking') return browseRanks();
  if((action==='1p'||action==='2p') && !readyToPlay() && !byId('title-screen').classList.contains('hidden')) {
    byId('load-status').textContent = failedImages.size ? 'TOQUE EM TENTAR NOVAMENTE' : 'AGUARDE O CARREGAMENTO • '+Assets.loadedCount+'/'+loadGoal;
    return;
  }
  AudioFX.init();
  AudioFX.menuConfirm();
  MusicFX.playIntro();

  const lobbyBar = document.getElementById('mp-lobby-bar');

  if (action === '1p' || action === '2p') {
    gameMode = action;
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('select-screen').classList.remove('hidden');

    if (action === '2p') {
      lobbyBar.classList.remove('hidden');
      document.getElementById('select-title').textContent = 'MULTIPLAYER';
      document.getElementById('select-subtitle').textContent = 'P1 CRIA A SALA E ENVIA O CÓDIGO AOS AMIGOS';
      leaveLobby();
    } else {
      lobbyBar.classList.add('hidden');
      document.getElementById('select-title').textContent = 'ESCOLHA SEU PERSONAGEM';
      document.getElementById('select-subtitle').textContent = 'PLAYER 1 — SELECIONE O HERÓI PARA A FASE 1';
      SocketMP.updateLobbyUI();
    }
    renderCharCards();
  } else if (action === 'config') {
    ensureAudioAndMobileControls();
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('config-screen').classList.remove('hidden');
  }
}

menuButtons.forEach((btn, i) => {
  btn.addEventListener('mouseenter', () => { menuIndex = i; updateMenuSelection(); });
  btn.addEventListener('click', () => handleMenuAction(btn.dataset.action));
});

document.getElementById('cfg-sfx').onclick = (e) => {
  Settings.sfx = !Settings.sfx;
  e.target.textContent = Settings.sfx ? 'LIGADO' : 'MUDO';
  AudioFX.init();
  AudioFX.menuConfirm();
};

const DIFFS = ['FÁCIL', 'NORMAL', 'DIFÍCIL'];
document.getElementById('cfg-diff').onclick = (e) => {
  const next = (DIFFS.indexOf(Settings.difficulty) + 1) % DIFFS.length;
  Settings.difficulty = DIFFS[next];
  e.target.textContent = Settings.difficulty;
  AudioFX.menuMove();
};

const TOUCH_MODES = ['AUTO', 'LIGADO', 'DESLIGADO'];
document.getElementById('cfg-touch').onclick = (e) => {
  const next = (TOUCH_MODES.indexOf(Settings.touchMode) + 1) % TOUCH_MODES.length;
  Settings.touchMode = TOUCH_MODES[next];
  e.target.textContent = Settings.touchMode;
  applyTouchVisibility();
  AudioFX.menuMove();
};

function applyTouchVisibility() {
  ensureAudioAndMobileControls();
  const tc = document.getElementById('touch-controls');
  if (!tc) return;
  if (!Game.running) tc.style.display = 'none';
  else if (Settings.touchMode === 'LIGADO') tc.style.display = 'block';
  else if (Settings.touchMode === 'DESLIGADO') tc.style.display = 'none';
  else tc.style.display = lite || matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0 ? 'block' : 'none';
}

document.getElementById('btn-back-title').onclick = () => {
  AudioFX.menuMove();
  MusicFX.playIntro();
  document.getElementById('config-screen').classList.add('hidden');
  document.getElementById('title-screen').classList.remove('hidden');
};

document.getElementById('btn-back-from-select').onclick = () => {
  if (gameMode === '2p') leaveLobby();
  AudioFX.menuMove();
  MusicFX.playIntro();
  document.getElementById('select-screen').classList.add('hidden');
  document.getElementById('title-screen').classList.remove('hidden');
};

// ==========================================
// 7. CARDS DE SELEÇÃO (5 HERÓIS + PRADO SECRETO)
// ==========================================
function renderCharCards() {
  const grid = document.getElementById('char-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const isSocketLobby = gameMode === '2p' && SocketMP.connected && SocketMP.playersInRoom.length > 0;
  const pradoUnlocked = isPradoUnlocked();

  HEROES.forEach((hero, idx) => {
    const isSecretLocked = Boolean(hero.secret && !pradoUnlocked);

    const confirmedByPlayer = isSocketLobby && !isSecretLocked
      ? SocketMP.playersInRoom.find((p) => p.ready && p.confirmedHeroIdx === idx)
      : null;

    const lockedByOther = Boolean(confirmedByPlayer && confirmedByPlayer.id !== SocketMP.myId);
    const confirmedByMe = Boolean(confirmedByPlayer && confirmedByPlayer.id === SocketMP.myId);

    const draftByPlayers = isSocketLobby && !isSecretLocked
      ? SocketMP.playersInRoom.filter((p) => !p.ready && p.draftHeroIdx === idx)
      : [];

    const isP1 = !isSocketLobby && !isSecretLocked && idx === p1HeroIdx;
    const isP2 = !isSocketLobby && !isSecretLocked && gameMode === '2p' && idx === p2HeroIdx;

    const highlightSlot = confirmedByPlayer
      ? confirmedByPlayer.slot
      : (draftByPlayers[0] ? draftByPlayers[0].slot : (isP1 ? 1 : (isP2 ? 2 : 0)));

    const card = document.createElement('div');
    card.className = `char-card ${highlightSlot ? 'slot-' + highlightSlot : ''} ${lockedByOther || isSecretLocked ? 'locked-by-other' : ''}`;
    if (isSecretLocked) {
      card.style.opacity = '0.88';
      card.style.borderStyle = 'dashed';
    }

    card.onclick = () => {
      if (lockedByOther) return;
      if (isSecretLocked) {
        AudioFX.menuMove();
        SocketMP.setStatus('PRADO • REGISTRE UM NOVO 1º LUGAR NO RANKING');
        return;
      }

      AudioFX.init();
      AudioFX.menuMove();
      MusicFX.playIntro();

      if (gameMode === '1p') {
        p1HeroIdx = idx;
      } else if (SocketMP.connected) {
        if (confirmedByMe) {
          SocketMP.toggleReady();
        } else {
          SocketMP.sendSelectedHero(idx);
        }
      } else {
        if (nextSelectSlot === 1) {
          p1HeroIdx = idx;
          if (p2HeroIdx === idx) p2HeroIdx = (idx + 1) % HEROES.length;
          nextSelectSlot = 2;
        } else {
          p2HeroIdx = idx;
          if (p1HeroIdx === idx) p1HeroIdx = (idx + 1) % HEROES.length;
          nextSelectSlot = 1;
        }
      }
      renderCharCards();
    };

    const bars = (n) => '■'.repeat(n) + '□'.repeat(5 - n);
    let badgeHTML = '';
    if (isSecretLocked) {
      badgeHTML = `<div class="player-badge" style="background:#312e81;color:#facc15;">🔒 ?</div>`;
    } else if (confirmedByPlayer) {
      badgeHTML = `<div class="player-badge badge-p${confirmedByPlayer.slot}">${confirmedByPlayer.label} ✓</div>`;
    } else if (draftByPlayers.length > 0) {
      const firstDraft = draftByPlayers[0];
      badgeHTML = `<div class="player-badge badge-p${firstDraft.slot}">${firstDraft.label}</div>`;
    } else if (isP1) {
      badgeHTML = `<div class="player-badge badge-p1">P1</div>`;
    } else if (isP2) {
      badgeHTML = `<div class="player-badge badge-p2">P2</div>`;
    }

    const displayName = isSecretLocked ? '🔒 ??? (PRADO)' : hero.name;
    const displayRole = isSecretLocked ? 'BLOQUEADO • BATA O RECORDE' : hero.role;
    const displayVehicle = isSecretLocked ? '🔒 NOVO 1º NO RANKING' : `★ ${hero.vehicle}`;

    card.innerHTML = `
      ${badgeHTML}
      <div class="char-avatar"></div>
      <div class="char-name">${displayName}</div>
      <div class="char-role">${displayRole}</div>
      <div class="stat-row"><span>FOR</span><span class="stat-bars">${isSecretLocked ? '?????' : bars(hero.stats.str)}</span></div>
      <div class="stat-row"><span>DEF</span><span class="stat-bars">${isSecretLocked ? '?????' : bars(hero.stats.def)}</span></div>
      <div class="stat-row"><span>VEL</span><span class="stat-bars">${isSecretLocked ? '?????' : bars(hero.stats.spd)}</span></div>
      <div class="stat-row"><span>ALC</span><span class="stat-bars">${isSecretLocked ? '?????' : bars(hero.stats.rng)}</span></div>
      <div class="char-vehicle">${displayVehicle}</div>
    `;
    grid.appendChild(card);

    const av = card.querySelector('.char-avatar');
    const mini = document.createElement('canvas');
    mini.width = 72;
    mini.height = 72;
    const mctx = mini.getContext('2d');
    mctx.imageSmoothingEnabled = false;

    if (isSecretLocked) {
      if (Assets.animations[hero.fileKey] && Assets.sheets[hero.fileKey]) {
        const f = Assets.animations[hero.fileKey].idle[0];
        const scale = Math.min(58 / f.w, 58 / f.h);
        const dw = Math.round(f.w * scale);
        const dh = Math.round(f.h * scale);
        mctx.save();
        mctx.filter = 'brightness(0) contrast(200%)';
        mctx.drawImage(Assets.sheets[hero.fileKey], f.x, f.y, f.w, f.h, Math.round((72 - dw) / 2), Math.round((72 - dh) / 2), dw, dh);
        mctx.restore();
      } else {
        mctx.fillStyle = '#09090b';
        mctx.beginPath();
        mctx.arc(36, 36, 26, 0, Math.PI * 2);
        mctx.fill();
      }
      mctx.fillStyle = '#facc15';
      mctx.font = 'bold 24px "Press Start 2P", monospace';
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      mctx.fillText('?', 36, 39);
      av.appendChild(mini);
    } else if (Assets.animations[hero.fileKey] && Assets.sheets[hero.fileKey]) {
      const f = Assets.animations[hero.fileKey].idle[0];
      const scale = Math.min(62 / f.w, 62 / f.h);
      const dw = Math.round(f.w * scale);
      const dh = Math.round(f.h * scale);
      mctx.drawImage(Assets.sheets[hero.fileKey], f.x, f.y, f.w, f.h, Math.round((72 - dw) / 2), Math.round((72 - dh) / 2), dw, dh);
      av.appendChild(mini);
    } else if (Assets.cardsImg && !hero.secret) {
      const sliceH = Assets.cardsImg.height / 5;
      const sy = hero.cardIndex * sliceH + sliceH * 0.06;
      const sh = sliceH * 0.88;
      const sw = Assets.cardsImg.width * 0.36;
      mctx.drawImage(Assets.cardsImg, 6, sy, sw, sh, 0, 0, 72, 72);
      av.appendChild(mini);
    } else {
      av.style.background = hero.accent;
      av.textContent = hero.name[0];
    }
  });
}

// ==========================================
// 8. CONTROLES (TECLADO + TOUCH + SOCKET.IO)
// ==========================================
const Keys = {};
const localPendingActions = { attack: false, special: false };

function dispatchActionKey(code) {
  if (code === 'KeyJ' || code === 'KeyZ' || code === 'Numpad1' || code === 'Digit1') {
    localPendingActions.attack = true;
    SocketMP.emitAction('attack');
  } else if (code === 'KeyL' || code === 'KeyC' || code === 'Numpad3' || code === 'Digit3') {
    localPendingActions.special = true;
    SocketMP.emitAction('special');
  }
}

window.addEventListener('keydown', e => {
  if(e.target?.tagName==='INPUT' || !byId('end-screen').classList.contains('hidden')) return;
  const wasDown = Boolean(Keys[e.code]);
  Keys[e.code] = true;
  if (!wasDown) {
    dispatchActionKey(e.code);
  }
  SocketMP.emitInput(Keys);

  if (!document.getElementById('title-screen').classList.contains('hidden')) {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      menuIndex = (menuIndex - 1 + menuButtons.length) % menuButtons.length;
      updateMenuSelection();
      AudioFX.menuMove();
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      menuIndex = (menuIndex + 1) % menuButtons.length;
      updateMenuSelection();
      AudioFX.menuMove();
    } else if (e.code === 'Enter' || e.code === 'Space') {
      handleMenuAction(menuButtons[menuIndex].dataset.action);
    }
  }

  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
});
window.addEventListener('keyup', e => {
  if(e.target?.tagName==='INPUT') return;
  Keys[e.code] = false;
  SocketMP.emitInput(Keys);
});

const heldButtons=[];
document.querySelectorAll('[data-key]').forEach(btn => {
  const code = btn.getAttribute('data-key');
  const press = (e) => {
    e.preventDefault();
    AudioFX.init();
    if(code==='KeyE') enterUntil=performance.now()+400;
    const wasDown = Boolean(Keys[code]);
    Keys[code] = true;
    btn.classList.add('active');
    if (!wasDown) {
      dispatchActionKey(code);
    }
    SocketMP.emitInput(Keys);
  };
  const release = (e) => {
    e.preventDefault();
    Keys[code] = false;
    btn.classList.remove('active');
    SocketMP.emitInput(Keys);
  };
  if(window.PointerEvent){
    const held = new Set();
    heldButtons.push(held);
    btn.addEventListener('pointerdown',e=>{
      if(!Game.running)return;
      held.add(e.pointerId);
      if(btn.hasPointerCapture && !btn.hasPointerCapture(e.pointerId)) btn.setPointerCapture(e.pointerId);
      press(e);
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture']){
      btn.addEventListener(event,e=>{
        if(held.delete(e.pointerId) && held.size===0)release(e);
      });
    }
  }else{
    btn.addEventListener('touchstart', press,{passive:false});
    btn.addEventListener('touchend', release,{passive:false});
    btn.addEventListener('touchcancel', release,{passive:false});
    btn.addEventListener('mousedown',press);
    btn.addEventListener('mouseup',release);
    btn.addEventListener('mouseleave',release);
  }
});

// ==========================================
// 9. ONDAS DE CAPANGAS + 6 CHEFES + ITENS + CUTSCENES
// ==========================================
const LANE_TOP = 355;
const LANE_BOTTOM = 515;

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

function buildStageWaves(playerCount = 1) {
  const waves = [];

  const mobAnchors = [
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

  mobAnchors.forEach((m, wIdx) => {
    waves.push({
      triggerX: m.triggerX,
      lockX: m.lockX,
      label: `ONDA ${wIdx + 1}`,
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

  return waves.sort((a,b) => a.triggerX - b.triggerX);
}

function buildLocalPickups() {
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

let activeWaves = buildStageWaves(1);

let Game = {
  running: false,
  matchPlayerCount: 1,
  cameraX: 0,
  cameraLocked: false,
  currentWave: 0,
  bossDefeated: false,
  defeatedBossCount: 0,
  defeatedBossSet: {},
  santanderUnlocked: false,
  score: 0,
  shake: 0,
  hitStop: 0,
  iupiTimerFrames: 0,
  iupiVisual: null,
  pradoEggVisual: null,
  triggeredEggKeys: {},
  triggeredCutscenes: {},
  activeCutscene: null,
  players: [],
  enemies: [],
  pickups: [],
  bombs: [],
  particles: [],
  floatingTexts: []
};

function triggerCutscene(key, title, subtitle) {
  if (!key || Game.triggeredCutscenes[key]) return;
  Game.triggeredCutscenes[key] = true;
  Game.activeCutscene = {
    title,
    subtitle,
    timer: 85,
    maxTimer: 85
  };
}

function triggerIupiAppearance() {
  Game.iupiVisual = {
    x: Game.cameraX + VIEW_W - 66,
    y: VIEW_H - 135,
    timer: 110,
    maxTimer: 110
  };
  AudioFX.playTone(740, 'triangle', 0.12, 0.14, 180);
  spawnFloatingText('IUPI!', Game.cameraX + VIEW_W - 80, VIEW_H - 185, '#38bdf8');
}

function triggerPradoEasterEgg(key) {
  const safeKey = String(key || Date.now());
  if (Game.triggeredEggKeys[safeKey]) return;
  Game.triggeredEggKeys[safeKey] = true;
  Game.pradoEggVisual = {
    timer: 75,
    maxTimer: 75
  };
  AudioFX.playPradoEasterEggAudio();
}

function createPlayerEntity(heroIdx, slot, startX, startY) {
  const hero = HEROES[heroIdx] || HEROES[0];
  return {
    slot,
    label: `P${slot}`,
    color: PLAYER_COLORS[slot] || '#ffcc00',
    socketId: null,
    hero,
    x: startX,
    y: Math.max(LANE_TOP, Math.min(LANE_BOTTOM, startY)),
    z: 0,
    vz: 0,
    facing: 1,
    hp: hero.maxHp,
    maxHp: hero.maxHp,
    lives: 3,
    sp: 100,
    state: 'idle',
    stateTimer: 0,
    stateMaxTimer: 1,
    comboStep: 0,
    invuln: 0,
    animTick: 0
  };
}

function startGame(fromMatchStartEvent = false, rosterPlayers = null) {
  if (gameMode === '2p' && SocketMP.connected) {
    if (!fromMatchStartEvent) {
      if (SocketMP.isHost && SocketMP.canHostStart) {
        SocketMP.hostStartMatch();
      }
      return;
    }
  }

  if (gameMode === '1p' && HEROES[p1HeroIdx] && HEROES[p1HeroIdx].secret && !isPradoUnlocked()) {
    p1HeroIdx = 0;
    renderCharCards();
  }

  ensureAudioAndMobileControls();
  MusicFX.applyVolume();
  AudioFX.init();
  AudioFX.menuConfirm();
  MusicFX.playStage();

  let activePlayers = [];
  if (gameMode === '2p' && SocketMP.connected && Array.isArray(rosterPlayers) && rosterPlayers.length >= 1) {
    activePlayers = rosterPlayers.slice(0, 5).map((rp, i) => {
      const hIdx = typeof rp.confirmedHeroIdx === 'number' && HEROES[rp.confirmedHeroIdx] && (rp.id!==SocketMP.myId || !HEROES[rp.confirmedHeroIdx].secret || isPradoUnlocked())
        ? rp.confirmedHeroIdx
        : (typeof rp.draftHeroIdx === 'number' && HEROES[rp.draftHeroIdx] && (rp.id!==SocketMP.myId || !HEROES[rp.draftHeroIdx].secret || isPradoUnlocked()) ? rp.draftHeroIdx : i % 5);
      const slotNum = rp.slot || i + 1;
      const entity = createPlayerEntity(hIdx, slotNum, 160 + i * 26, 395 + i * 22);
      entity.socketId = rp.id;
      entity.label = rp.label || `P${slotNum}`;
      entity.color = rp.color || PLAYER_COLORS[slotNum] || '#ffcc00';
      return entity;
    });
  } else {
    activePlayers = [createPlayerEntity(p1HeroIdx, 1, 180, 420)];
    if (gameMode === '2p') {
      activePlayers.push(createPlayerEntity(p2HeroIdx, 2, 140, 470));
    }
  }

  const realPlayerCount = Math.max(1, Math.min(5, activePlayers.length));
  activeWaves = buildStageWaves(realPlayerCount);

  Game = {
    running: true,
    matchPlayerCount: realPlayerCount,
    cameraX: 0,
    cameraLocked: false,
    currentWave: 0,
    bossDefeated: false,
    defeatedBossCount: 0,
    defeatedBossSet: {},
    santanderUnlocked: false,
    score: 0,
    shake: 0,
    hitStop: 0,
    iupiTimerFrames: 0,
    iupiVisual: null,
    pradoEggVisual: null,
    triggeredEggKeys: {},
    triggeredCutscenes: {},
    activeCutscene: null,
    players: activePlayers,
    enemies: [],
    pickups: buildLocalPickups(),
    bombs: [],
    particles: [],
    floatingTexts: []
  };

  resetControls();
  runStart=performance.now();
  runId=makeId();lastFinishRequest=-Infinity;
  lastDraw=-Infinity;
  browsing=false;
  byId('results').hidden=true;
  byId('btn-restart').textContent = gameMode === '2p' ? 'VOLTAR ÀS SALAS' : 'MENU PRINCIPAL';
  document.getElementById('exit-room').hidden = gameMode !== '2p';
  triggerCutscene('stage_start', 'FASE 1 — RUA DOS BANCOS (BG 1 A BG 12)', 'DERROTE OS 6 CHEFES E CHEGUE AO SANTANDER NO BG 12');

  document.getElementById('select-screen').classList.add('hidden');
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('btn-touch-enter').classList.add('hidden');
  applyTouchVisibility();
  lastFrame = null; accumulated = 0;
  cancelAnimationFrame(frameId);
  frameId = requestAnimationFrame(gameLoop);
}

document.getElementById('btn-start-fight').onclick = () => startGame(false);
function showServers() {
  Game.running=false;
  cancelAnimationFrame(frameId);
  applyTouchVisibility();
  document.getElementById('exit-room').hidden=true;
  document.getElementById('end-screen').classList.add('hidden');
  handleMenuAction('2p');
}
document.getElementById('exit-room').onclick = showServers;
document.getElementById('btn-restart').onclick = () => {
  if(browsing) {
    browsing=false;
    byId('end-screen').classList.add('hidden');
    byId('title-screen').classList.remove('hidden');
    return;
  }
  if (gameMode === '2p') return showServers();
  MusicFX.playIntro();
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('title-screen').classList.remove('hidden');
  renderCharCards();
};

function spawnFloatingText(text, x, y, color = '#ffcc00') {
  Game.floatingTexts.push({ text, x, y, color, life: 45 });
}

function spawnHitParticles(x, y, color = '#ffcc00') {
  for (let i = 0; i < (lite?3:8); i++) {
    Game.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 9,
      vy: (Math.random() - 0.5) * 9,
      size: 4 + Math.random() * 5,
      color,
      life: 18
    });
  }
}

function applyPickupToPlayer(p, item) {
  if (!p || !item || item.collected) return;
  item.collected = true;
  AudioFX.pickup();

  if (item.type === 'chicken') {
    const heal = Math.round(p.maxHp * 0.45);
    p.hp = Math.min(p.maxHp, p.hp + heal);
    spawnFloatingText(`FRANGO +${heal} HP`, p.x, p.y - 80, '#fb923c');
  } else if (item.type === 'medkit') {
    const heal = Math.round(p.maxHp * 0.70);
    p.hp = Math.min(p.maxHp, p.hp + heal);
    spawnFloatingText(`KIT MÉDICO +${heal} HP`, p.x, p.y - 80, '#4dff88');
  } else if (item.type === 'life') {
    p.lives += 1;
    p.hp = p.maxHp;
    spawnFloatingText('1UP! +1 VIDA', p.x, p.y - 85, '#38bdf8');
  }

  SocketMP.emitCollectPickup(item.id);
  SocketMP.emitPlayerSync(p, true);
}

function performPlayerAttack(p, isSpecial = false) {
  if (isSpecial) {
    if (p.sp < 100) return;
    p.sp = 0;
    p.state = 'special';
    p.stateTimer = 46;
    p.stateMaxTimer = 46;
    p.invuln = 55;
    AudioFX.special();
    Game.shake = 12;
    spawnFloatingText(`${p.hero.vehicle}!`, p.x, p.y - 85, '#4dff88');
  } else {
    p.state = 'attack';
    p.stateTimer = 22;
    p.stateMaxTimer = 22;
    p.comboStep = (p.comboStep + 1) % 3;
    AudioFX.playTone(320 + p.comboStep * 80, 'triangle', 0.08, 0.12, -120);
  }

  const reach = isSpecial ? 270 : 112;
  const dmg = isSpecial ? p.hero.power * 3.0 : p.hero.power + p.comboStep * 6;
  const isServerAuthoritativeEnemies = gameMode === '2p' && SocketMP.connected;

  Game.enemies.forEach(en => {
    if (en.state === 'dead') return;
    const dx = (en.x - p.x) * p.facing;
    const dy = Math.abs(en.y - p.y);
    const yTol = en.isBoss ? 58 : 44;
    if (dx > -35 && dx < reach && dy < yTol) {
      Game.hitStop = isSpecial ? 4 : 2;
      Game.shake = isSpecial ? 10 : 4;
      AudioFX.heavyHit();
      spawnHitParticles(en.x, en.y - en.h * 0.45, isSpecial ? '#4dff88' : '#ffcc00');
      spawnFloatingText(`-${Math.round(dmg)}`, en.x, en.y - en.h - 10, '#fff');

      if (!isSpecial) p.sp = Math.min(100, p.sp + 12);

      if (isServerAuthoritativeEnemies) {
        SocketMP.emitEnemyHit(en.id, dmg, !en.isBoss ? p.facing * (isSpecial ? 55 : 22) : 0);
      } else {
        en.hp -= dmg;
        en.state = 'hurt';
        en.stateTimer = en.isBoss ? 7 : 16;
        if (!en.isBoss) en.x += p.facing * (isSpecial ? 55 : 22);

        if (en.hp <= 0) {
          en.hp = 0;
          en.state = 'dead';
          en.stateTimer = 34;
          Game.score += en.score;
          spawnFloatingText(`+${en.score}`, en.x, en.y - en.h - 25, '#66e0ff');
          if (en.isBoss) {
            const bKey = en.bossKey || `boss_${en.name}`;
            if (!Game.defeatedBossSet[bKey]) {
              Game.defeatedBossSet[bKey] = true;
              Game.defeatedBossCount = Object.keys(Game.defeatedBossSet).length;
            }
            triggerCutscene(`ko_${bKey}`, `${en.name} DERROTADO!`, `CHEFES DERROTADOS: ${Game.defeatedBossCount}/6`);
            triggerPradoEasterEgg(`${bKey}_${en.id}`);
            triggerIupiAppearance();
          }
        }
      }
    }
  });
}

function updatePlayer(p) {
  if (p.lives <= 0) return;
  p.animTick++;
  if (p.invuln > 0) p.invuln--;

  if (p.stateTimer <= 0 && ['hurt','attack','special'].includes(p.state)) p.state=p.z>0?'jump':'idle';
  if (p.stateTimer > 0) {
    p.stateTimer--;
    if (p.state === 'special') {
      p.x += p.facing * 6.5;
    }
    if (p.stateTimer === 0) {
      p.state = p.z > 0 ? 'jump' : 'idle';
    }
  }

  const isSocketMatch = gameMode === '2p' && SocketMP.connected && Game.players.some(pl => pl.socketId);
  const isLocalControlled = !isSocketMatch
    ? (p.slot === 1 || !SocketMP.connected)
    : (p.socketId === SocketMP.myId);

  if (isSocketMatch && !isLocalControlled) {
    p.y = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, p.y));
    return;
  }

  const rem = p.socketId ? (SocketMP.remoteKeysByPlayer[p.socketId] || {}) : {};
  const remAct = p.socketId ? (SocketMP.remoteActionsByPlayer[p.socketId] || { attack: false, special: false }) : { attack: false, special: false };

  let moveLeft, moveRight, moveUp, moveDown, pressAttack, pressJump, pressSpecial;

  if (isSocketMatch) {
    const src = Keys;
    moveLeft = src['KeyA'] || src['ArrowLeft'];
    moveRight = src['KeyD'] || src['ArrowRight'];
    moveUp = src['KeyW'] || src['ArrowUp'];
    moveDown = src['KeyS'] || src['ArrowDown'];
    pressAttack = localPendingActions.attack || src['KeyJ'] || src['KeyZ'] || src['Numpad1'] || src['Digit1'];
    pressJump = src['KeyK'] || src['KeyX'] || src['Numpad2'] || src['Digit2'];
    pressSpecial = localPendingActions.special || src['KeyL'] || src['KeyC'] || src['Numpad3'] || src['Digit3'];
  } else if (p.slot === 1) {
    moveLeft = Keys['KeyA'] || (gameMode === '1p' && Keys['ArrowLeft']);
    moveRight = Keys['KeyD'] || (gameMode === '1p' && Keys['ArrowRight']);
    moveUp = Keys['KeyW'] || (gameMode === '1p' && Keys['ArrowUp']);
    moveDown = Keys['KeyS'] || (gameMode === '1p' && Keys['ArrowDown']);
    pressAttack = localPendingActions.attack || Keys['KeyJ'] || Keys['KeyZ'];
    pressJump = Keys['KeyK'] || Keys['KeyX'];
    pressSpecial = localPendingActions.special || Keys['KeyL'] || Keys['KeyC'];
  } else {
    const useRemoteP2 = SocketMP.connected && SocketMP.mySlot === 2;
    const src = useRemoteP2 ? Keys : rem;
    moveLeft = Keys['ArrowLeft'] || src['ArrowLeft'] || src['KeyA'];
    moveRight = Keys['ArrowRight'] || src['ArrowRight'] || src['KeyD'];
    moveUp = Keys['ArrowUp'] || src['ArrowUp'] || src['KeyW'];
    moveDown = Keys['ArrowDown'] || src['ArrowDown'] || src['KeyS'];
    pressAttack = Keys['Numpad1'] || Keys['Digit1'] || remAct.attack || src['KeyJ'];
    pressJump = Keys['Numpad2'] || Keys['Digit2'] || src['KeyK'];
    pressSpecial = Keys['Numpad3'] || Keys['Digit3'] || remAct.special || src['KeyL'];
  }

  if (p.state === 'idle' || p.state === 'walk' || p.state === 'jump') {
    let moving = false;
    if (moveLeft) { p.x -= p.hero.speed; p.facing = -1; moving = true; }
    if (moveRight) { p.x += p.hero.speed; p.facing = 1; moving = true; }
    if (moveUp) { p.y -= p.hero.speed * 0.72; moving = true; }
    if (moveDown) { p.y += p.hero.speed * 0.72; moving = true; }

    if (p.z === 0) {
      p.state = moving ? 'walk' : 'idle';
    }

    if (pressJump && p.z === 0) {
      p.vz = 11.5;
      p.state = 'jump';
      AudioFX.jump();
    }

    if (pressAttack) {
      if (isLocalControlled) {
        localPendingActions.attack = false;
      }
      if (p.socketId && SocketMP.remoteActionsByPlayer[p.socketId]) {
        SocketMP.remoteActionsByPlayer[p.socketId].attack = false;
      }
      performPlayerAttack(p, false);
      SocketMP.emitPlayerSync(p, true);
    }

    if (pressSpecial && p.sp >= 100) {
      if (isLocalControlled) {
        localPendingActions.special = false;
      }
      if (p.socketId && SocketMP.remoteActionsByPlayer[p.socketId]) {
        SocketMP.remoteActionsByPlayer[p.socketId].special = false;
      }
      performPlayerAttack(p, true);
      SocketMP.emitPlayerSync(p, true);
    }
  }

  if (p.z > 0 || p.vz !== 0) {
    p.z += p.vz;
    p.vz -= 0.65;
    if (p.z <= 0) {
      p.z = 0;
      p.vz = 0;
      if (p.state === 'jump') p.state = 'idle';
    }
  }

  p.y = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, p.y));
  const minX = Game.cameraLocked ? Game.cameraX + 35 : 35;
  const maxX = Game.cameraLocked ? Game.cameraX + VIEW_W - 35 : WORLD_WIDTH - 50;
  p.x = Math.max(minX, Math.min(maxX, p.x));

  Game.pickups.forEach(item => {
    if (item.collected) return;
    if (Math.abs(p.x - item.x) < 44 && Math.abs(p.y - item.y) < 36) {
      applyPickupToPlayer(p, item);
    }
  });

  if (isSocketMatch && isLocalControlled) {
    SocketMP.emitPlayerSync(p, false);
  }
}

function update() {
  if (!Game.running) return;
  if (Game.hitStop > 0) { Game.hitStop--; return; }
  if (Game.shake > 0) Game.shake--;

  if (Game.activeCutscene) {
    Game.activeCutscene.timer--;
    if (Game.activeCutscene.timer <= 0) Game.activeCutscene = null;
  }

  if (Game.iupiVisual) {
    Game.iupiVisual.timer--;
    if (Game.iupiVisual.timer <= 0) Game.iupiVisual = null;
  }
  if (Game.pradoEggVisual) {
    Game.pradoEggVisual.timer--;
    if (Game.pradoEggVisual.timer <= 0) Game.pradoEggVisual = null;
  }

  const alivePlayers = Game.players.filter(p => p.lives > 0);
  if (alivePlayers.length === 0) {
    Game.running = false;
    document.getElementById('exit-room').hidden = true;
    if (gameMode === '2p') SocketMP.socket?.emit('finish_room');
    applyTouchVisibility();
    MusicFX.playIntro();
    document.getElementById('end-title').textContent = 'GAME OVER';
    document.getElementById('end-subtitle').textContent = 'Suas 3 vidas acabaram na Rua dos Bancos!';
    document.getElementById('end-score').textContent = `PONTUAÇÃO: ${String(Game.score).padStart(6, '0')}`;
    document.getElementById('end-screen').classList.remove('hidden');
    return;
  }

  alivePlayers.forEach(updatePlayer);

  const leadX = Math.max(...alivePlayers.map(p => p.x));
  const isServerAuthoritativeEnemies = gameMode === '2p' && SocketMP.connected;

  if (leadX >= 3550 && leadX <= 3850) {
    triggerCutscene('landmark_bar', 'BAR DO BAIXINHO', 'ITENS DE RECUPERAÇÃO DISPONÍVEIS');
  }
  if (leadX >= 11400 && leadX <= 12200) {
    triggerCutscene('landmark_orsi', 'BISTECÃO DO ORSI', 'PONTO INTERMEDIÁRIO — CONTINUE ATÉ O SANTANDER NO BG 12');
  }
  if (leadX >= WORLD_WIDTH - 950) {
    triggerCutscene(
      'landmark_santander',
      'CHEGADA AO SANTANDER (BG 12)',
      Game.defeatedBossCount >= 6 ? '6/6 CHEFES DERROTADOS — FASE LIBERADA' : `DERROTE OS 6 CHEFES (${Game.defeatedBossCount}/6)`
    );
  }

  if (!isServerAuthoritativeEnemies) {
    Game.iupiTimerFrames++;
    if (Game.iupiTimerFrames >= 3600) {
      Game.iupiTimerFrames = 0;
      triggerIupiAppearance();
    }

    if (!Game.cameraLocked) {
      const targetCam = leadX - VIEW_W * 0.35;
      Game.cameraX = Math.max(0, Math.min(WORLD_WIDTH - VIEW_W, targetCam));
    }

    const diffMult = Settings.difficulty === 'FÁCIL' ? 0.85 : (Settings.difficulty === 'DIFÍCIL' ? 1.25 : 1.0);
    if (Game.currentWave < activeWaves.length) {
      const wave = activeWaves[Game.currentWave];
      if (!Game.cameraLocked && leadX >= wave.triggerX) {
        Game.cameraLocked = true;
        Game.cameraX = Math.max(0, Math.min(WORLD_WIDTH - VIEW_W, wave.lockX));

        if (wave.isBossWave) {
          const names = wave.spawns.map(s => s.name).join(' E ');
          triggerCutscene(`boss_wave_${Game.currentWave}`, `CHEFES: ${names}`, 'ENTRADA DO CÉU — FIQUE ATENTO AOS FLANCOS');
          spawnFloatingText(`CHEFES: ${names}!`, Game.cameraX + VIEW_W * 0.5, 215, '#ff4d6d');
        }

        wave.spawns.forEach((s, idx) => {
          const base = ENEMY_TYPES[s.type] || ENEMY_TYPES[0];
          const hpMult = s.isBoss ? 1 : (s.hpMult || 1);
          const dmgMult = s.isBoss ? 1 : (s.dmgMult || 1);
          const speedMult = s.isBoss ? 1 : (s.speedMult || 1);
          const hp = Math.round((s.isBoss ? (s.bossHp || 600) : base.hp) * hpMult * diffMult);
          const bossScale = s.bossTier === 3 ? 1.18 : (s.bossTier === 2 ? 1.14 : 1.10);
          const spriteH = s.isBoss
            ? Math.round(PLAYER_BASE_HEIGHT * bossScale)
            : (base.spriteH || PLAYER_BASE_HEIGHT);

          Game.enemies.push({
            ...base,
            name: s.name || base.name,
            bossSlot: typeof s.bossSlot === 'number' ? s.bossSlot : idx,
            hp,
            maxHp: hp,
            speed: (s.speed || base.speed) * speedMult,
            power: Math.max(6, Math.round((s.power || base.power) * dmgMult * diffMult)),
            knockback: s.knockback || base.knockback,
            score: s.isBoss ? hp * 2 : base.score,
            w: s.isBoss ? 72 : base.w,
            h: spriteH,
            spriteH,
            isBoss: !!s.isBoss,
            bossTier: s.bossTier || 0,
            entrySide: s.entrySide || (idx % 2 === 0 ? 'left' : 'right'),
            throwsBombs: Boolean(s.throwsBombs || base.throwsBombs || s.type === 6),
            bombCooldown: (s.isBoss ? 52 : (s.bombCooldownBase || 95)) + idx * 18,
            dropProgress: s.isBoss ? 0 : 1,
            landed: !s.isBoss,
            unlockDoorOnClear: !!wave.unlockDoor,
            x: Math.min(wave.lockX+905-(idx%4)*37, Math.max(wave.lockX+55+(idx%4)*37, s.x)),
            y: Math.max(LANE_TOP, Math.min(LANE_BOTTOM, s.y)),
            z: s.isBoss ? 320 : 0,
            facing: s.entrySide === 'left' ? 1 : -1,
            state: s.isBoss ? 'idle' : 'walk',
            stateTimer: 0,
            animTick: idx * 7,
            aiCooldown: (s.bossTier === 3 ? 18 : (s.aiCooldownBase || 34)) + Math.floor(Math.random() * 24),
            aiMode: 'chase',
            aiTimer: 18 + Math.floor(Math.random() * 30),
            strafeDir: idx % 2 === 0 ? -1 : 1,
            bossScale
          });
        });
      }
    }

    if (Game.cameraLocked && Game.enemies.length === 0) {
      Game.cameraLocked = false;
      const finishedWave = activeWaves[Game.currentWave];
      Game.currentWave++;
      AudioFX.unlock();

      const allSixDefeated = Object.keys(Game.defeatedBossSet).length >= 6 || (finishedWave && finishedWave.unlockDoor && Game.defeatedBossCount >= 6);
      if (allSixDefeated) {
        Game.bossDefeated = true;
        Game.santanderUnlocked = true;
        document.getElementById('btn-touch-enter').classList.remove('hidden');
        spawnFloatingText('6 CHEFES DERROTADOS! VÁ ATÉ O SANTANDER (BG 12)!', Game.cameraX + VIEW_W * 0.5, 255, '#4dff88');
      } else if (Game.currentWave < activeWaves.length) {
        spawnFloatingText('GO! →', Game.cameraX + VIEW_W * 0.78, 255, '#ffcc00');
      }
    }
  } else {
    const aliveInGame = Game.enemies.filter(e => e.state !== 'dead');
    if (aliveInGame.length === 0) {
      Game.cameraLocked = false;
    }
    if (!Game.cameraLocked) {
      const targetCam = leadX - VIEW_W * 0.35;
      const desiredCam = Math.max(0, Math.min(WORLD_WIDTH - VIEW_W, targetCam));
      if (desiredCam > Game.cameraX) {
        Game.cameraX = desiredCam;
      }
    }
    if (Game.santanderUnlocked) {
      document.getElementById('btn-touch-enter').classList.remove('hidden');
    }
  }

  const canFinishAtSantander = Game.santanderUnlocked && Game.defeatedBossCount >= 6;
  const pressEnter = Keys['KeyE'] || Keys['Enter'] || performance.now()<enterUntil;
  if (canFinishAtSantander && alivePlayers.some(p => Math.abs(p.x - DOOR_X) <= 135 && p.y <= 445) && pressEnter) {
    if(gameMode==='2p') {
      if(performance.now()-lastFinishRequest>750) {
        lastFinishRequest=performance.now();
        const me=Game.players.find(p=>p.socketId===SocketMP.myId);
        if(me)SocketMP.emitPlayerSync(me,true);
        SocketMP.socket?.emit('reach_door');
      }
    } else showWin({mode:'solo',id:runId,score:Game.score,ms:elapsedMs()},true);
    return;
  }

  const diffMultForEnemies = Settings.difficulty === 'FÁCIL' ? 0.85 : (Settings.difficulty === 'DIFÍCIL' ? 1.25 : 1.0);

  if (isServerAuthoritativeEnemies) {
    const interpAlpha = 0.28;
    Game.enemies.forEach((en) => {
      en.animTick = (en.animTick || 0) + 1;
      if (typeof en.targetX === 'number') {
        en.x += (en.targetX - en.x) * interpAlpha;
      }
      if (typeof en.targetY === 'number') {
        en.y += (en.targetY - en.y) * interpAlpha;
      }
      en.z = en.isBoss && !en.landed
        ? (typeof en.targetZ === 'number' ? en.z + (en.targetZ - en.z) * interpAlpha : 0)
        : 0;
      en.y = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, en.y));
    });
  } else {
    Game.enemies.forEach((en, enIdx) => {
      if (Game.cameraLocked) en.x = Math.max(Game.cameraX+44,Math.min(Game.cameraX+916,en.x));
      en.animTick++;
      en.z = en.isBoss && !en.landed ? Math.round((1 - (en.dropProgress || 0)) * 320) : 0;

      if (en.state === 'dead') { en.stateTimer--; return; }

      if (en.isBoss && !en.landed) {
        en.dropProgress = Math.min(1, (en.dropProgress || 0) + 0.045);
        en.z = Math.round((1 - en.dropProgress) * 320);
        if (en.dropProgress >= 1) {
          en.landed = true;
          en.z = 0;
          en.state = 'walk';
          Game.shake = 12;
          AudioFX.heavyHit();
          spawnHitParticles(en.x, en.y, '#ffcc00');
          spawnFloatingText(`${en.name} CHEGOU!`, en.x, en.y - en.h - 20, '#ff4d6d');
        }
        return;
      }

      if (en.stateTimer > 0) {
        en.stateTimer--;
        if (en.stateTimer === 0) en.state = 'walk';
        return;
      }

      const target = alivePlayers[enIdx % alivePlayers.length] || alivePlayers[0];
      const flankSign = en.isBoss
        ? (en.entrySide === 'left' ? -1 : 1)
        : (enIdx % 2 === 0 ? 1 : -1);
      const desiredOffsetX = en.isBoss ? flankSign * 78 : flankSign * (52 + (enIdx % 4) * 14);
      const desiredOffsetY = en.isBoss
        ? (enIdx % 2 === 0 ? -18 : 22)
        : (((enIdx % 5) - 2) * 18);

      const goalX = target.x + desiredOffsetX;
      const goalY = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, target.y + desiredOffsetY));
      const dxToTarget = target.x - en.x;
      const dxToGoal = goalX - en.x;
      const dyToGoal = goalY - en.y;
      en.facing = dxToTarget >= 0 ? 1 : -1;

      if ((en.throwsBombs || en.isBoss) && Math.abs(dxToTarget) > 105 && Math.abs(dxToTarget) < 580) {
        en.bombCooldown = (en.bombCooldown ?? 80) - 1;
        if (en.bombCooldown <= 0) {
          en.bombCooldown = en.isBoss ? 68 : 115;
          en.state = 'attack';
          en.stateTimer = 18;
          const dir = dxToTarget >= 0 ? 1 : -1;
          const bomb = {
            id: `bomb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            x: en.x + dir * 24,
            y: en.y,
            z: 36,
            vx: dir * (en.isBoss ? 4.1 : 3.5),
            vz: 5.8,
            power: Math.max(12, Math.round((en.power || 22) * diffMultForEnemies)),
            exploded: false,
            explodeTimer: 0
          };
          Game.bombs.push(bomb);
          SocketMP.emitNinjaBomb(bomb);
        }
      }

      en.aiTimer--;
      if (en.aiTimer <= 0) {
        en.aiTimer = (en.bossTier === 3 ? 14 : 24) + Math.floor(Math.random() * 28);
        en.strafeDir = Math.random() < 0.5 ? -1 : 1;
        const r = Math.random();
        if (r < (en.strafeChance || 0.35)) en.aiMode = 'strafe';
        else if (r < (en.strafeChance || 0.35) + (en.dashChance || 0.25)) en.aiMode = 'dash';
        else en.aiMode = 'chase';
      }

      const attackDistX = en.isBoss ? 98 : 62;
      const attackDistY = en.isBoss ? 30 : 20;

      if (Math.abs(dxToTarget) > attackDistX || Math.abs(target.y - en.y) > attackDistY) {
        en.state = 'walk';
        const dashMult = en.bossTier === 1 ? 1.25 : (en.bossTier === 3 ? 1.75 : 1.5);
        const speedMult = en.aiMode === 'dash' ? dashMult : 1.0;

        if (en.aiMode === 'strafe' && Math.abs(dxToTarget) < 250) {
          en.y += en.strafeDir * en.speed * 0.95;
          en.x += Math.sign(dxToGoal) * en.speed * 0.65;
        } else {
          en.x += Math.sign(dxToGoal) * en.speed * speedMult;
          en.y += Math.sign(dyToGoal) * (en.speed * 0.78) * speedMult;
        }

        Game.enemies.forEach((other, oIdx) => {
          if (oIdx === enIdx || other.state === 'dead') return;
          const sepX = en.x - other.x;
          const sepY = en.y - other.y;
          const minSepX = en.isBoss || other.isBoss ? 68 : 48;
          const minSepY = 24;
          if (Math.abs(sepX) < minSepX && Math.abs(sepY) < minSepY) {
            en.x += (sepX >= 0 ? 1 : -1) * 1.3;
            en.y += (sepY >= 0 ? 1 : -1) * 1.1;
          }
        });

        en.y = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, en.y));
      } else {
        en.aiCooldown--;
        if (en.aiCooldown <= 0) {
          en.state = 'attack';
          en.stateTimer = en.bossTier === 3 ? 16 : 22;
          en.aiCooldown = en.bossTier === 3
            ? 20 + Math.floor(Math.random() * 16)
            : en.bossTier === 2
              ? 30 + Math.floor(Math.random() * 20)
              : 42 + Math.floor(Math.random() * 28);

          if (target.invuln === 0 && target.z < (en.isBoss ? 48 : 26)) {
            const hitDmg = Math.max(7, Math.round(en.power * diffMultForEnemies));
            target.hp -= hitDmg;
            target.state = 'hurt';
            target.stateTimer = 15;
            target.invuln = 32;
            target.x = Math.max(35, Math.min(WORLD_WIDTH - 50, target.x + en.facing * (en.knockback || 24)));
            Game.shake = en.isBoss ? 14 : 6;
            AudioFX.hit();
            spawnHitParticles(target.x, target.y - 45, '#ef4444');
            spawnFloatingText(`-${hitDmg}`, target.x, target.y - 75, '#ef4444');

            if (target.hp <= 0) {
              target.lives--;
              if (target.lives > 0) {
                target.hp = target.maxHp;
                target.sp = 100;
                target.invuln = 90;
                spawnFloatingText('VIDA RESTAURADA!', target.x, target.y - 95, '#4dff88');
              }
            }
          }
        }
      }
    });

    Game.enemies = Game.enemies.filter(en => !(en.state === 'dead' && en.stateTimer <= 0));
  }

  Game.bombs.forEach(b => {
    if (!b.exploded) {
      b.x += b.vx;
      b.z += b.vz;
      b.vz -= 0.45;
      if (b.z <= 0) {
        b.z = 0;
        b.exploded = true;
        b.explodeTimer = 18;
        AudioFX.explosion();
        Game.shake = 10;
        spawnHitParticles(b.x, b.y - 12, '#f97316');

        alivePlayers.forEach(pl => {
          if(isServerAuthoritativeEnemies && pl.socketId!==SocketMP.myId)return;
          if (pl.invuln === 0 && Math.hypot(pl.x - b.x, pl.y - b.y) < 68 && pl.z < 30) {
            const bDmg = b.power || 24;
            pl.hp -= bDmg;
            pl.state = 'hurt';
            pl.stateTimer = 15;
            pl.invuln = 35;
            spawnFloatingText(`BOMBA -${bDmg}`, pl.x, pl.y - 75, '#f97316');
            if (pl.hp <= 0) {
              pl.lives--;
              if (pl.lives > 0) {
                pl.hp = pl.maxHp;
                pl.sp = 100;
                pl.invuln = 90;
              }
            }
            if(isServerAuthoritativeEnemies) SocketMP.emitPlayerSync(pl,true);
          }
        });
      }
    } else {
      b.explodeTimer--;
    }
  });
  Game.bombs = Game.bombs.filter(b => !(b.exploded && b.explodeTimer <= 0));

  Game.particles.forEach(pt => { pt.x += pt.vx; pt.y += pt.vy; pt.life--; });
  Game.particles = Game.particles.filter(pt => pt.life > 0);
  Game.floatingTexts.forEach(ft => { ft.y -= 1.1; ft.life--; });
  Game.floatingTexts = Game.floatingTexts.filter(ft => ft.life > 0);

  SocketMP.emitState(false, leadX);
}

// ==========================================
// 10. RENDERIZAÇÃO (12 BGs + BARRA DE PROGRESSÃO + CUTSCENES)
// ==========================================
function drawBackground() {
  preloadStreet(Math.floor(Game.cameraX / CHUNK_WIDTH));
  const first = Math.floor(Game.cameraX/CHUNK_WIDTH);
  for (let i = first; i <= Math.min(first+1,BG_COUNT-1); i++) {
    const drawX = Math.floor(i * CHUNK_WIDTH - Game.cameraX);
    if (drawX + CHUNK_WIDTH < 0 || drawX > VIEW_W) continue;

    if (Assets.bg[i]) {
      const bg = Assets.bg[i];
      const start = Math.max(0,-drawX), end = Math.min(CHUNK_WIDTH,VIEW_W-drawX);
      if(end>start) ctx.drawImage(bg,start*bg.width/CHUNK_WIDTH,0,(end-start)*bg.width/CHUNK_WIDTH,bg.height,drawX+start,0,end-start,VIEW_H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, 340);
      grad.addColorStop(0, '#1e1035');
      grad.addColorStop(0.5, '#6b21a8');
      grad.addColorStop(1, '#f97316');
      ctx.fillStyle = grad;
      ctx.fillRect(drawX, 0, CHUNK_WIDTH, 340);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(drawX, 320, CHUNK_WIDTH, 35);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(drawX, 355, CHUNK_WIDTH, 185);
    }
  }

  const doorScreenX = Math.floor(DOOR_X - Game.cameraX);
  if (doorScreenX > -190 && doorScreenX < VIEW_W + 190) {
    const bounce = Math.sin(Date.now() / 160) * 8;
    const canFinish = Game.santanderUnlocked && Game.defeatedBossCount >= 6;

    if (canFinish) {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(doorScreenX, 325 + bounce);
      ctx.lineTo(doorScreenX - 18, 295 + bounce);
      ctx.lineTo(doorScreenX + 18, 295 + bounce);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(21, 128, 61, 0.95)';
      ctx.fillRect(doorScreenX - 140, 338, 280, 44);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect(doorScreenX - 140, 338, 280, 44);
      ctx.fillStyle = '#fff';
      ctx.font = '8px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('[E] ENTRAR NO SANTANDER', doorScreenX, 356);
      ctx.fillStyle = '#ffcc00';
      ctx.fillText('ENCERRAR FASE (BG 12)', doorScreenX, 372);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(doorScreenX - 165, 290, 330, 28);
      ctx.fillStyle = '#f87171';
      ctx.font = '7px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`SANTANDER (BG 12) — CHEFES: ${Game.defeatedBossCount}/6`, doorScreenX, 307);
    }
  }
}

function drawPickups() {
  Game.pickups.forEach(item => {
    if (item.collected) return;
    const sx = Math.floor(item.x - Game.cameraX);
    const sy = Math.floor(item.y);
    if (sx < -60 || sx > VIEW_W + 60) return;

    const bob = Math.sin(Date.now() / 180 + item.x) * 3;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 6, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (item.type === 'chicken') {
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 6 + bob, 13, 9, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(sx + 9, sy - 11 + bob, 7, 4);
    } else if (item.type === 'medkit') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(sx - 11, sy - 14 + bob, 22, 16);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - 11, sy - 14 + bob, 22, 16);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(sx - 2, sy - 11 + bob, 4, 10);
      ctx.fillRect(sx - 5, sy - 8 + bob, 10, 4);
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(sx, sy - 7 + bob, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '7px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('1UP', sx, sy - 4 + bob);
    }
  });
}

function drawBombs() {
  Game.bombs.forEach(b => {
    const sx = Math.floor(b.x - Game.cameraX);
    const sy = Math.floor(b.y - (b.z || 0));
    if (sx < -80 || sx > VIEW_W + 80) return;

    if (!b.exploded) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(sx, sy - 8, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffcc00';
      ctx.fillRect(sx + 4, sy - 18, 4, 4);
    } else {
      const r = 24 + (18 - (b.explodeTimer || 0)) * 2.5;
      ctx.fillStyle = 'rgba(249, 115, 22, 0.65)';
      ctx.beginPath();
      ctx.arc(sx, Math.floor(b.y) - 10, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function drawSinglePlayer(p) {
  if (p.lives <= 0) return;
  if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) return;

  const sx = Math.floor(p.x - Game.cameraX);
  const sy = Math.floor(p.y);

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(sx, sy, 28, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawY = sy - (p.z || 0);
  const sheet = Assets.sheets[p.hero.fileKey];
  const animSet = Assets.animations[p.hero.fileKey];

  if (sheet && animSet) {
    const frames = (animSet[p.state] && animSet[p.state].length) ? animSet[p.state] : animSet.idle;

    let f;
    if (p.state === 'attack' || p.state === 'special') {
      const progress = Math.max(0, Math.min(1, 1 - (p.stateTimer || 0) / Math.max(1,p.stateMaxTimer || 1)));
      const idx = Math.min(frames.length - 1, Math.floor(progress * frames.length));
      f = frames[idx] || frames[0];
    } else if (p.state === 'idle') {
      f = frames[0];
    } else {
      f = frames[Math.floor(p.animTick / 8) % frames.length];
    }

    const targetH = p.state === 'special' ? Math.round(PLAYER_BASE_HEIGHT * 1.125) : PLAYER_BASE_HEIGHT;
    const scale = targetH / f.h;
    const dw = Math.round(f.w * scale);
    const dh = Math.round(f.h * scale);

    ctx.save();
    ctx.translate(sx, drawY);
    ctx.scale(p.facing, 1);
    ctx.drawImage(sheet, f.x, f.y, f.w, f.h, -dw / 2, -dh, dw, dh);

    if (p.state === 'attack') {
      ctx.strokeStyle = '#ffcc00';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(dw * 0.35, -dh * 0.52, 26, -0.7, 0.7);
      ctx.stroke();
    } else if (p.state === 'special') {
      ctx.fillStyle = 'rgba(255, 204, 0, 0.35)';
      ctx.beginPath();
      ctx.arc(dw * 0.45, -dh * 0.4, 34, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  if (gameMode === '2p' || Game.players.length > 1) {
    ctx.fillStyle = p.color || PLAYER_COLORS[p.slot] || '#ffcc00';
    ctx.font = '8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.label || `P${p.slot}`, sx, drawY - 104);
  }
}

function drawSingleEnemy(en) {
  if (en.state === 'dead') return;

  const clampedWorldY = Math.max(LANE_TOP, Math.min(LANE_BOTTOM, Number(en.y ?? LANE_TOP)));
  const sx = Math.floor(Number(en.x || 0) - Game.cameraX);
  const sy = Math.floor(clampedWorldY);
  const zHeight = en.isBoss && !en.landed ? Math.max(0, Number(en.z) || 0) : 0;
  const drawSy = sy - zHeight;

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(sx, sy, en.w * 0.42, en.isBoss ? 14 : 9, 0, 0, Math.PI * 2);
  ctx.fill();

  let visualH = en.spriteH || PLAYER_BASE_HEIGHT;

  if (en.isBoss && Assets.bossesImg && Array.isArray(Assets.bossMap)) {
    const slotIdx = Math.max(0, Math.min(5, typeof en.bossSlot === 'number' ? en.bossSlot : 0));
    const bossAnim = Assets.bossMap[slotIdx] || Assets.bossMap[0];
    const frames = bossAnim[en.state] || bossAnim.idle;
    const f = frames[Math.floor((en.animTick || 0) / 8) % frames.length];
    const dh = Math.round(PLAYER_BASE_HEIGHT * (en.bossScale || 1.12));
    visualH = dh;
    const dw = Math.round(f.w * (dh / f.h));
    ctx.save();
    ctx.translate(sx, drawSy);
    ctx.scale(en.facing || 1, 1);
    ctx.drawImage(Assets.bossesImg, f.x, f.y, f.w, f.h, -dw / 2, -dh, dw, dh);
    ctx.restore();
  } else if (Assets.capangasImg && Assets.capangasMap[en.capangaRow]) {
    const rowData = Assets.capangasMap[en.capangaRow];
    const frames = rowData[en.state] || rowData.idle;
    const f = frames[Math.floor((en.animTick || 0) / 8) % frames.length];
    const dh = Math.round(PLAYER_BASE_HEIGHT * (en.scaleFactor || 1.0));
    visualH = dh;
    const dw = Math.round(f.w * (dh / f.h));
    ctx.save();
    ctx.translate(sx, drawSy);
    ctx.scale(en.facing || 1, 1);
    ctx.drawImage(Assets.capangasImg, f.x, f.y, f.w, f.h, -dw / 2, -dh, dw, dh);
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(sx, drawSy);
    ctx.scale(en.facing || 1, 1);
    ctx.fillStyle = en.state === 'hurt' ? '#ffffff' : '#dc2626';
    ctx.fillRect(-20, -visualH + 22, 40, visualH - 38);
    ctx.fillStyle = '#fdba74';
    ctx.fillRect(-13, -visualH, 26, 22);
    ctx.restore();
  }

  const hpPct = Math.max(0, en.hp / en.maxHp);
  const barW = en.isBoss ? 104 : 48;
  ctx.fillStyle = '#000';
  ctx.fillRect(sx - barW / 2 - 1, drawSy - visualH - 16, barW + 2, en.isBoss ? 9 : 7);
  ctx.fillStyle = en.bossTier === 3 ? '#ff0055' : (en.bossTier === 2 ? '#f97316' : '#ef4444');
  ctx.fillRect(sx - barW / 2, drawSy - visualH - 15, barW * hpPct, en.isBoss ? 7 : 5);

  if (en.isBoss) {
    ctx.fillStyle = '#ffcc00';
    ctx.font = '8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${en.name} ${Math.ceil(en.hp)}/${en.maxHp}`, sx, drawSy - visualH - 22);
  }
}

function drawStageProgressBar() {
  const alivePlayers = Game.players.filter(p => p.lives > 0);
  const leadX = alivePlayers.length > 0 ? Math.max(...alivePlayers.map(p => p.x)) : 0;
  const pct = Math.max(0, Math.min(100, (leadX / WORLD_WIDTH) * 100));
  const remPct = Math.max(0, 100 - pct);

  const barW = Math.min(460, VIEW_W - 480);
  const barX = Math.floor((VIEW_W - barW) / 2);
  const barY = 58;
  const barH = 9;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 6, 24, 0.85)';
  ctx.fillRect(barX - 8, barY - 11, barW + 16, 26);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
  ctx.lineWidth = 1;
  ctx.strokeRect(barX - 8, barY - 11, barW + 16, 26);

  for (let i = 0; i < BG_COUNT; i++) {
    const sx = barX + (i / BG_COUNT) * barW;
    const sw = barW / BG_COUNT;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(sx, barY, sw, barH);
  }

  ctx.fillStyle = '#22c55e';
  ctx.fillRect(barX, barY, (barW * pct) / 100, barH);

  const markers = [
    { x: 3680, color: '#38bdf8' },
    { x: 11800, color: '#f97316' },
    { x: 5450, color: '#ef4444' },
    { x: 9850, color: '#ef4444' },
    { x: 14150, color: '#ef4444' },
    { x: DOOR_X, color: '#ffcc00' }
  ];
  markers.forEach(m => {
    const mx = barX + (m.x / WORLD_WIDTH) * barW;
    ctx.fillStyle = m.color;
    ctx.fillRect(mx - 1.5, barY - 3, 3, barH + 6);
  });

  alivePlayers.forEach(p => {
    const px = barX + Math.max(0, Math.min(1, p.x / WORLD_WIDTH)) * barW;
    ctx.fillStyle = p.color || '#ffcc00';
    ctx.beginPath();
    ctx.moveTo(px, barY - 2);
    ctx.lineTo(px - 5, barY - 9);
    ctx.lineTo(px + 5, barY - 9);
    ctx.closePath();
    ctx.fill();
  });

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '7px "Press Start 2P", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`INÍCIO ${pct.toFixed(0)}%`, barX - 4, barY - 2);
  ctx.textAlign = 'right';
  ctx.fillText(`REST ${remPct.toFixed(0)}% • SANTANDER`, barX + barW + 4, barY - 2);
  ctx.restore();
}

function drawEventsOverlays() {
  if (Game.activeCutscene) {
    const csX = Math.floor((VIEW_W - 520) / 2);
    const csY = 86;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.fillRect(csX, csY, 520, 42);
    ctx.strokeStyle = '#ffcc00';
    ctx.lineWidth = 2;
    ctx.strokeRect(csX, csY, 520, 42);
    ctx.fillStyle = '#ffcc00';
    ctx.font = '9px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(Game.activeCutscene.title, VIEW_W / 2, csY + 17);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '7px "Press Start 2P", monospace';
    ctx.fillText(Game.activeCutscene.subtitle, VIEW_W / 2, csY + 32);
    ctx.restore();
  }

  if (Game.iupiVisual) {
    const ix = Math.floor(Game.iupiVisual.x);
    const iy = Math.floor(Game.iupiVisual.y + Math.sin(Date.now() / 140) * 6);
    if (Assets.iupiImg) {
      ctx.drawImage(Assets.iupiImg, ix - 36, iy - 36, 72, 72);
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(ix - 42, iy - 22, 84, 44);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(ix - 42, iy - 22, 84, 44);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '10px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('IUPI!', ix, iy + 4);
    }
  }

  if (Game.pradoEggVisual) {
    const prog = Math.min(1, (Game.pradoEggVisual.maxTimer - Game.pradoEggVisual.timer) / 14);
    const slideOffset = Math.round((1 - prog) * 120);
    const px = VIEW_W - 118 + slideOffset;
    const py = VIEW_H - 152;

    ctx.save();
    ctx.fillStyle = 'rgba(24, 10, 48, 0.92)';
    ctx.fillRect(px, py, 106, 114);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, 106, 114);

    if (Assets.animations['prado_sheet'] && Assets.sheets['prado_sheet']) {
      const f = Assets.animations['prado_sheet'].idle[0];
      const sc = Math.min(66 / f.w, 66 / f.h);
      const dw = Math.round(f.w * sc);
      const dh = Math.round(f.h * sc);
      ctx.drawImage(Assets.sheets['prado_sheet'], f.x, f.y, f.w, f.h, px + Math.round((106 - dw) / 2), py + 8, dw, dh);
    } else {
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(px + 28, py + 12, 50, 58);
    }

    ctx.fillStyle = '#facc15';
    ctx.font = '8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PRADO!', px + 53, py + 94);
    ctx.restore();
  }
}

function drawHUD() {
  Game.players.forEach((p, idx) => {
    const pColor = p.color || PLAYER_COLORS[p.slot] || '#ffcc00';
    const boxW = 210;
    const boxX = idx % 2 === 0 ? 14 : VIEW_W - boxW - 14;
    const boxY = 12 + Math.floor(idx / 2) * 74;

    ctx.fillStyle = 'rgba(10, 6, 24, 0.85)';
    ctx.fillRect(boxX, boxY, boxW, 66);
    ctx.strokeStyle = pColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, boxY, boxW, 66);

    ctx.fillStyle = pColor;
    ctx.font = '10px "Press Start 2P", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${p.label || 'P' + p.slot} ${p.hero.name} x${Math.max(0, p.lives)}`, boxX + 10, boxY + 19);

    const barInnerW = boxW - 20;
    const hpRatio = Math.max(0, p.hp / p.maxHp);
    ctx.fillStyle = '#333';
    ctx.fillRect(boxX + 10, boxY + 27, barInnerW, 14);
    ctx.fillStyle = hpRatio > 0.35 ? '#36d68a' : '#ef4444';
    ctx.fillRect(boxX + 10, boxY + 27, barInnerW * hpRatio, 14);
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(boxX + 10, boxY + 27, barInnerW, 14);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(boxX + 10, boxY + 45, barInnerW, 10);
    ctx.fillStyle = p.sp >= 100 ? '#67e8f9' : '#38bdf8';
    ctx.fillRect(boxX + 10, boxY + 45, barInnerW * (p.sp / 100), 10);
  });

  const currentBgNum = Math.min(BG_COUNT, Math.max(1, Math.floor((Game.cameraX + VIEW_W * 0.5) / CHUNK_WIDTH) + 1));
  const bgProf = getBgDifficultyProfile(currentBgNum);

  ctx.fillStyle = '#fff';
  ctx.font = '11px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0a0618df';
  ctx.fillRect(VIEW_W/2-150, 6, 300, 37);
  ctx.fillStyle = '#fff';
  ctx.fillText(`SCORE ${String(Game.score).padStart(6, '0')}   ${clock(elapsedMs()).split('.')[0]}`, VIEW_W / 2, 22);
  ctx.fillStyle = '#ffcc00';
  ctx.font = '8px "Press Start 2P", monospace';
  ctx.fillText(`BG ${currentBgNum}/${BG_COUNT} (${bgProf.level}) • CHEFES ${Game.defeatedBossCount}/6`, VIEW_W / 2, 37);

  drawStageProgressBar();
}

function draw() {
  ctx.save();
  if (Game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * Game.shake, (Math.random() - 0.5) * Game.shake);
  }

  if(Game.shake>0) ctx.clearRect(0,0,VIEW_W,VIEW_H);
  drawBackground();
  drawPickups();

  const renderables = [
    ...Game.enemies.map((en) => ({ kind: 'enemy', y: en.y, data: en })),
    ...Game.players.map((p) => ({ kind: 'player', y: p.y, data: p }))
  ].sort((a, b) => a.y - b.y);

  renderables.forEach((item) => {
    if (item.kind === 'enemy') drawSingleEnemy(item.data);
    else drawSinglePlayer(item.data);
  });

  drawBombs();

  Game.particles.forEach(pt => {
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - Game.cameraX, pt.y, pt.size, pt.size);
  });

  Game.floatingTexts.forEach(ft => {
    ctx.fillStyle = ft.color;
    ctx.font = '10px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ft.text, ft.x - Game.cameraX, ft.y);
  });

  drawEventsOverlays();
  drawHUD();
  ctx.restore();
}

let runStart=0,runId='',enterUntil=0,lastDraw=-Infinity,lastFinishRequest=-Infinity;
let currentResult=null,browsing=false,rankMode='solo',rankRequest=0;
const makeId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const elapsedMs=()=>Math.max(1,Math.round(performance.now()-runStart));
function clock(ms){
  const pad=n=>String(n).padStart(2,'0');
  return pad(Math.floor(ms/60000))+':'+pad(Math.floor(ms/1000)%60)+'.'+pad(Math.floor(ms/10)%100);
}
function localRows(mode){
  try {return JSON.parse(localStorage.getItem('take.rank.v1.'+mode))||[];}catch{return [];}
}
function sortedRows(rows){
  return [...new Map(rows.map(row=>[row.id,row])).values()].sort((a,b)=>b.score-a.score||a.ms-b.ms).slice(0,10);
}
function keepRow(row){
  try {localStorage.setItem('take.rank.v1.'+row.mode,JSON.stringify(sortedRows([...localRows(row.mode),row])));return true;}catch{return false;}
}
function paintRows(rows){
  const body=byId('rank-rows');body.replaceChildren();
  if(!rows.length){
    const td=body.insertRow().insertCell();td.colSpan=4;td.textContent='Nenhum tempo registrado.';return;
  }
  rows.forEach((r,i)=>{
    const tr=body.insertRow();
    if(r.id===currentResult?.id)tr.className='mine';
    for(const value of [['🥇','🥈','🥉'][i] || i+1,r.name,r.score,clock(r.ms)]) tr.insertCell().textContent=value;
  });
}
async function ranking(mode){
  rankMode=mode;
  const req=++rankRequest;
  byId('solo-tab').setAttribute('aria-pressed',String(mode==='solo'));
  byId('multi-tab').setAttribute('aria-pressed',String(mode==='multi'));
  paintRows(localRows(mode));
  byId('rank-source').textContent='Buscando placar…';
  try {
    const response=await fetch('/ranking/'+mode,{cache:'no-store'});
    if(!response.ok)throw Error();
    const online=await response.json();
    if(req!==rankRequest)return;
    paintRows(sortedRows([...localRows(mode),...online]));
    byId('rank-source').textContent='Top 10 • servidor atual + recordes deste navegador';
  } catch {if(req===rankRequest)byId('rank-source').textContent='Recordes deste navegador';}
}
function browseRanks(){
  browsing=true;currentResult=null;
  byId('title-screen').classList.add('hidden');
  byId('end-screen').classList.remove('hidden');
  byId('results').hidden=false;byId('team-form').hidden=true;
  byId('end-title').textContent='RANKING';
  byId('end-subtitle').textContent='FASE 1 • RUA DOS BANCOS';
  byId('end-score').textContent='Maior score • Menor tempo no desempate';
  byId('rank-note').textContent='';
  byId('btn-restart').textContent='VOLTAR AO MENU';
  ranking(rankMode);
}
function showWin(result,canSubmit){
  Game.running=false;Game.score=result.score;
  currentResult=result;
  byId('exit-room').hidden=true;applyTouchVisibility();
  AudioFX.unlock();MusicFX.playIntro();
  byId('end-title').textContent='FASE 1 CONCLUÍDA!';
  byId('end-subtitle').textContent='6/6 CHEFES • REGISTRE SEU RESULTADO';
  byId('end-score').textContent='SCORE '+result.score+'   •   TEMPO '+clock(result.ms);
  byId('results').hidden=false;byId('team-form').hidden=!canSubmit;
  byId('team').value='';byId('save-team').disabled=false;
  byId('rank-note').textContent=canSubmit?'O nome do time será público.':'O anfitrião registra o nome do time.';
  byId('end-screen').classList.remove('hidden');
  byId('end-screen').scrollTop=0;
  ranking(result.mode);
}
function registered(row){
  if(currentResult?.id!==row.id)return;
  if(currentResult.saved)return;
  const best=sortedRows(localRows(row.mode))[0];
  const newRecord=row.record===true && (!best || best.id===row.id || row.score>best.score || (row.score===best.score && row.ms<best.ms));
  if(newRecord){
    setPradoUnlocked(true);
    byId('end-subtitle').textContent='NOVO RECORDE • PRADO DESBLOQUEADO!';
  }else if(!isPradoUnlocked()){
    byId('end-subtitle').textContent='PRADO BLOQUEADO • BATA O 1º LUGAR';
  }
  currentResult.saved=true;keepRow(row);byId('team-form').hidden=true;
  byId('rank-note').textContent='Time registrado • '+row.name;
  ranking(row.mode);
}
byId('solo-tab').onclick=()=>ranking('solo');
byId('multi-tab').onclick=()=>ranking('multi');
byId('team-form').onsubmit=async event=>{
  event.preventDefault();
  const name=byId('team').value.trim().replace(/\s+/g,' ');
  if(!name){byId('rank-note').textContent='Digite o nome do time.';return;}
  if(!currentResult||byId('save-team').disabled)return;
  const row={...currentResult,name};byId('save-team').disabled=true;
  try{
    if(row.mode==='multi'){
      const saved=await SocketMP.socket.timeout(6000).emitWithAck('save_team',name);
      if(!saved?.id)throw Error();
      registered(saved);
    }else{
      const response=await fetch('/ranking/solo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(row)});
      if(!response.ok)throw Error();
      registered(await response.json());
    }
  }catch{
    if(currentResult?.id!==row.id||byId('team-form').hidden)return;
    const ok=keepRow(row);
    byId('rank-note').textContent=(ok?'Salvo neste navegador. ':'')+'Tente enviar novamente.';
    byId('save-team').disabled=false;ranking(row.mode);
  }
};

const STEP = 1000 / 60;
let accumulated = 0, lastFrame = null, frameId;
function gameLoop(now) {
  if (!Game.running) return;
  accumulated += lastFrame === null ? STEP : Math.min(100, now - lastFrame);
  lastFrame = now;
  if (accumulated + 1e-7 >= STEP) {
    while (accumulated + 1e-7 >= STEP && Game.running) {
      update();
      accumulated -= STEP;
    }
    if (!lite || now-lastDraw>=32) {
      lastDraw=Number.isFinite(lastDraw) && now-lastDraw<65 ? lastDraw+1000/30 : now;
      draw();
    }
  }
  if (Game.running) frameId = requestAnimationFrame(gameLoop);
}
function resetControls(){
  heldButtons.forEach(set=>set.clear());
  document.querySelectorAll('[data-key].active').forEach(btn=>btn.classList.remove('active'));
  enterUntil=0;
  for (const key of Object.keys(Keys)) Keys[key] = false;
  localPendingActions.attack = localPendingActions.special = false;
  SocketMP.emitInput(Keys);
}
window.addEventListener('blur',resetControls);
window.addEventListener('pagehide',resetControls);
window.addEventListener('orientationchange',resetControls);
document.addEventListener('visibilitychange', () => { lastFrame = null; resetControls(); });
ensureAudioAndMobileControls();
MusicFX.applyVolume();
renderCharCards();
const failedImages=new Map();
const loadGoal=lite?20:11;
const readyToPlay=()=>Assets.loadedCount>=loadGoal && !!Assets.bg[0] && !!Assets.capangasImg;
byId('retry-load').onclick=()=>{
  const items=[...failedImages.values()];failedImages.clear();byId('retry-load').hidden=true;
  for(const item of items) loadCandidateSequence({key:item.key,candidates:[item.candidates[0].split('?')[0]+'?manual='+Date.now()]});
};
preloadStreet(0);
ASSET_MANIFEST.forEach(item => loadCandidateSequence(item, 0));
if(lite) for(let i=3;i<BG_COUNT;i+=3) preloadStreet(i);
