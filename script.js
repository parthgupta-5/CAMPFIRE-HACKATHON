// ══════════════════════════════
//  TUTORIAL LOGIC
// ══════════════════════════════
var currentPage = 0;
var totalPages = 5;

function goPage(n) {
  var pages = document.querySelectorAll('.tut-page');
  var dots = document.querySelectorAll('.dot');
  // exit current
  pages[currentPage].classList.remove('active');
  pages[currentPage].classList.add('exit');
  setTimeout((function(old){ return function(){ pages[old].classList.remove('exit'); }; })(currentPage), 600);
  currentPage = n;
  pages[currentPage].classList.add('active');
  dots.forEach(function(d,i){ d.classList.toggle('active', i===currentPage); });
}

function skipTutorial() {
  var tut = document.getElementById('tutorial');
  tut.style.transition = 'opacity 0.5s';
  tut.style.opacity = '0';
  setTimeout(function(){ tut.style.display='none'; launchGame(); }, 500);
}

function startFromTutorial() {
  var tut = document.getElementById('tutorial');
  tut.style.transition = 'opacity 0.6s';
  tut.style.opacity = '0';
  setTimeout(function(){ tut.style.display='none'; launchGame(); }, 600);
}

function launchGame() {
  ensureAudio(); resetWorld(); gameActive=true;
  music.running=false;
  restartMusic();
  stopHeartbeat(); startHeartbeat();
  showBanner(1);
}

// ── Tutorial background particle canvas ──
(function(){
  var c = document.getElementById('tut-bg-canvas');
  var ctx = c.getContext('2d');
  var W, H, dots2=[];
  function resize(){ W=c.width=window.innerWidth; H=c.height=window.innerHeight; }
  resize();
  window.addEventListener('resize', resize);
  for(var i=0;i<120;i++) dots2.push({
    x:Math.random()*2000, y:Math.random()*1200,
    r:Math.random()*1.5+0.3,
    vx:(Math.random()-.5)*0.15, vy:(Math.random()-.5)*0.15,
    op:Math.random()*0.5+0.1
  });
  function draw(){
    ctx.clearRect(0,0,W,H);
    dots2.forEach(function(d){
      d.x+=d.vx; d.y+=d.vy;
      if(d.x<0)d.x=W; if(d.x>W)d.x=0;
      if(d.y<0)d.y=H; if(d.y>H)d.y=0;
      ctx.beginPath();
      ctx.arc(d.x,d.y,d.r,0,Math.PI*2);
      ctx.fillStyle='rgba(140,155,170,'+d.op+')';
      ctx.fill();
    });
    requestAnimationFrame(draw);
  }
  draw();
})();

// keyboard: arrow right/left on tutorial
window.addEventListener('keydown', function(e){
  var tut = document.getElementById('tutorial');
  if(tut.style.display==='none') return;
  if(e.key==='ArrowRight'&&currentPage<totalPages-1) goPage(currentPage+1);
  if(e.key==='ArrowLeft'&&currentPage>0) goPage(currentPage-1);
  if(e.key==='Enter'&&currentPage===totalPages-1) startFromTutorial();
  if(e.key==='Escape') skipTutorial();
});

// ══════════════════════════════
//  GAME CODE (unchanged from original)
// ══════════════════════════════
var scene,camera,renderer,clock;
var gameActive=false;
var score=0;
var highScore=parseInt(localStorage.getItem('absHigh')||'0');
var deaths=parseInt(localStorage.getItem('absDead')||'0');
var combo=0,comboTimer=0;
var currentLevel=1;
var sharkThreat=0.2;
var activePowerup=null;
var shieldActive=false,inkActive=false,sonarActive=false;
var reverseActive=false,slowActive=false,boostActive=false;
var shakeAmount=0;
var baseSpeed=0.42,speed=0.42;
var ACC=0.000045;
var BNDX=7,BNDY=5,SEG_LEN=22,MAX_SEGS=14;
var tunnelSegs=[],obstacles=[],pickups=[];
var particles,player,sharkRoot,sharkSegs=[];
var legL=null,legR=null;
var camTarget=new THREE.Vector3();
var camS={theta:0.48,phi:1.1,r:28};
var ambLight,hemiLight;

var LEVELS=[
  {num:1,name:'COASTAL SHALLOWS',sub:'Warm water. False safety.',fogColor:0x001a33,fogDensity:0.028,ambColor:0x90c0d0,ambInt:1.2,wallColor:0x2a4a6a,floorColor:0x1a3a5a,hueShift:'#00f2ff',obsRate:3,sharkSpd:0.018,nextAt:300},
  {num:2,name:'KELP FOREST',sub:'Green labyrinth. No escape.',fogColor:0x001408,fogDensity:0.034,ambColor:0x306040,ambInt:1.0,wallColor:0x1a3a1a,floorColor:0x0a2a0a,hueShift:'#44ff88',obsRate:11,sharkSpd:0.022,nextAt:700},
  {num:3,name:'SHIPWRECK ZONE',sub:'Rust and silence.',fogColor:0x080810,fogDensity:0.040,ambColor:0x405060,ambInt:0.8,wallColor:0x2a2a3a,floorColor:0x1a1a2a,hueShift:'#ff8800',obsRate:15,sharkSpd:0.027,nextAt:1300},
  {num:4,name:'THE DEEP TRENCH',sub:'No light. No mercy.',fogColor:0x000008,fogDensity:0.048,ambColor:0x102030,ambInt:0.5,wallColor:0x0a0a1a,floorColor:0x050510,hueShift:'#8866ff',obsRate:20,sharkSpd:0.034,nextAt:2200},
  {num:5,name:'THE ABYSS',sub:'You should not be here.',fogColor:0x080008,fogDensity:0.058,ambColor:0x300010,ambInt:0.4,wallColor:0x180010,floorColor:0x100008,hueShift:'#ff0044',obsRate:26,sharkSpd:0.046,nextAt:999999}
];

var PUDEFS={
  boost:{icon:'⚡',label:'SPEED BURST',duration:4,color:'#00ff88',good:true},
  shield:{icon:'🛡',label:'SHIELD',duration:6,color:'#00aaff',good:true},
  sonar:{icon:'📡',label:'SONAR PULSE',duration:5,color:'#ffdd00',good:true},
  slow:{icon:'🌀',label:'SLOW CURSE',duration:5,color:'#cc44ff',good:false},
  reverse:{icon:'💀',label:'REVERSED!',duration:3,color:'#ff4400',good:false},
  ink:{icon:'🦑',label:'INK CLOUD',duration:5,color:'#6688aa',good:false}
};
var PU_TYPES=['boost','shield','sonar','slow','reverse','ink'];

var keys={};
window.addEventListener('keydown',function(e){
  if(document.getElementById('tutorial').style.display==='none'||document.getElementById('tutorial').style.opacity==='0'){
    keys[e.key]=true;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].indexOf(e.key)>=0)e.preventDefault();
  }
});
window.addEventListener('keyup',function(e){keys[e.key]=false;});

// ══════════════════════════════════════════════════════
//  SOUND ENGINE — full procedural Web Audio
// ══════════════════════════════════════════════════════
var audioCtx=null;
var masterGain=null;
var ambientNode=null, ambientGain=null;
var heartbeatInterval=null;
var lastHeartbeatRate=0;
var _sharkThreatRef=0; // updated each frame

function ensureAudio(){
  if(audioCtx) return;
  audioCtx=new(window.AudioContext||window.webkitAudioContext)();
  masterGain=audioCtx.createGain();
  masterGain.gain.value=0.72;
  masterGain.connect(audioCtx.destination);
  startAmbience();
}

// ── helpers ──────────────────────────────────────────
function note(freq,type,attack,sustain,release,vol,dest){
  if(!audioCtx) return;
  dest = dest||masterGain;
  try{
    var o=audioCtx.createOscillator();
    var g=audioCtx.createGain();
    o.connect(g); g.connect(dest);
    o.type=type; o.frequency.value=freq;
    var now=audioCtx.currentTime;
    g.gain.setValueAtTime(0,now);
    g.gain.linearRampToValueAtTime(vol,now+attack);
    g.gain.setValueAtTime(vol,now+attack+sustain);
    g.gain.exponentialRampToValueAtTime(0.0001,now+attack+sustain+release);
    o.start(now); o.stop(now+attack+sustain+release+0.05);
  }catch(e){}
}

function noise(dur,vol,freq,q,dest){
  // filtered noise burst
  if(!audioCtx) return;
  dest=dest||masterGain;
  try{
    var buf=audioCtx.createBuffer(1,audioCtx.sampleRate*dur,audioCtx.sampleRate);
    var d=buf.getChannelData(0);
    for(var i=0;i<d.length;i++) d[i]=(Math.random()*2-1);
    var src=audioCtx.createBufferSource();
    src.buffer=buf;
    var flt=audioCtx.createBiquadFilter();
    flt.type='bandpass'; flt.frequency.value=freq; flt.Q.value=q;
    var g=audioCtx.createGain();
    g.gain.setValueAtTime(vol,audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+dur);
    src.connect(flt); flt.connect(g); g.connect(dest);
    src.start(); src.stop(audioCtx.currentTime+dur+0.05);
  }catch(e){}
}

// ══════════════════════════════════════════════════════
//  PROCEDURAL MUSIC ENGINE
//  Layers: bass | pad | melody | perc | tension
//  All evolve with shark threat in real-time
// ══════════════════════════════════════════════════════

// --- Shared music state ---
var music = {
  bpm: 72,
  running: false,
  beat: 0,
  scheduledUntil: 0,
  // gain nodes per layer
  bassGain: null,
  padGain: null,
  melGain: null,
  percGain: null,
  tensionGain: null,
  reverbNode: null,
  reverbGain: null,
  // bubble sfx
  bubbleTimer: null
};

// D minor scale (Hz), two octaves
var SCALE = [
  36.71, 41.20, 43.65, 49.00, 55.00, 58.27, 65.41,
  73.42, 82.41, 87.31, 98.00, 110.0, 116.5, 130.8
];
// chord roots in D minor: Dm, Bb, F, Am, Gm, Dm
var CHORDS = [
  [36.71,43.65,55.00],  // Dm
  [29.14,36.71,46.25],  // Bb
  [21.83,32.70,43.65],  // F
  [27.50,36.71,41.20],  // Am
  [24.50,36.71,43.65],  // Gm
  [36.71,43.65,55.00]   // Dm
];
var chordIdx = 0;
var chordLen = 8; // beats per chord change

// --- Reverb (convolver with synthesised IR) ---
function makeReverb(){
  if(!audioCtx) return null;
  try{
    var len = audioCtx.sampleRate * 3.2;
    var buf = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
    for(var c=0;c<2;c++){
      var d = buf.getChannelData(c);
      for(var i=0;i<len;i++){
        d[i] = (Math.random()*2-1) * Math.pow(1 - i/len, 2.4);
      }
    }
    var conv = audioCtx.createConvolver();
    conv.buffer = buf;
    return conv;
  }catch(e){ return null; }
}

// --- Low-pass filter for wet mix ---
function makeLPF(freq){
  var f = audioCtx.createBiquadFilter();
  f.type='lowpass'; f.frequency.value=freq; f.Q.value=0.7;
  return f;
}

// --- Schedule a single oscillator note ---
function schedNote(freq, type, startTime, dur, vol, dest, detune){
  if(!audioCtx||!dest) return;
  try{
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    if(detune) o.detune.value = detune;
    var atk = Math.min(0.04, dur*0.12);
    var rel = Math.min(dur*0.45, 0.35);
    g.gain.setValueAtTime(0, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime+atk);
    g.gain.setValueAtTime(vol, startTime+dur-rel);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime+dur);
    o.connect(g); g.connect(dest);
    o.start(startTime); o.stop(startTime+dur+0.05);
  }catch(e){}
}

// --- Percussion hit (filtered noise) ---
function schedPerc(startTime, freq, dur, vol, dest){
  if(!audioCtx||!dest) return;
  try{
    var bufLen = Math.ceil(audioCtx.sampleRate * dur);
    var buf = audioCtx.createBuffer(1, bufLen, audioCtx.sampleRate);
    var d = buf.getChannelData(0);
    for(var i=0;i<bufLen;i++) d[i]=(Math.random()*2-1);
    var src = audioCtx.createBufferSource();
    src.buffer = buf;
    var flt = audioCtx.createBiquadFilter();
    flt.type='bandpass'; flt.frequency.value=freq; flt.Q.value=2.5;
    var g = audioCtx.createGain();
    g.gain.setValueAtTime(vol, startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime+dur);
    src.connect(flt); flt.connect(g); g.connect(dest);
    src.start(startTime); src.stop(startTime+dur+0.05);
  }catch(e){}
}

// --- Core scheduler loop (runs every 100ms) ---
function musicScheduler(){
  if(!music.running||!audioCtx) return;
  var now = audioCtx.currentTime;
  var lookahead = 0.22; // seconds ahead to schedule
  var beatDur = 60/music.bpm;

  while(music.scheduledUntil < now + lookahead){
    var beat = music.beat;
    var t = music.scheduledUntil;
    var threat = _sharkThreatRef;

    // Chord change every chordLen beats
    if(beat % chordLen === 0) chordIdx = (chordIdx+1) % CHORDS.length;
    var chord = CHORDS[chordIdx];

    // ── BASS LINE ────────────────────────────────────
    // Root on beat 0, walking notes on off-beats
    var bassVol = 0.28 + threat*0.08;
    if(beat%4===0){
      // Root note — strong downbeat
      schedNote(chord[0]*2, 'triangle', t, beatDur*1.8, bassVol, music.bassGain);
    } else if(beat%4===2){
      // Fifth — subtle movement
      schedNote(chord[2]*2*0.94, 'sine', t, beatDur*0.85, bassVol*0.7, music.bassGain);
    } else if(beat%4===1 && threat>0.4){
      // Walking note when tension builds
      var walkNote = SCALE[Math.floor(Math.random()*4+2)]*2;
      schedNote(walkNote, 'triangle', t, beatDur*0.55, bassVol*0.45, music.bassGain);
    }

    // ── PAD / CHORDS ──────────────────────────────────
    // Slow swelling chords, one per 2 beats
    if(beat%8===0){
      chord.forEach(function(f,i){
        var padVol = (0.055 - i*0.008) * (1+threat*0.3);
        // slight detuning for width
        schedNote(f*4, 'sine', t, beatDur*7.5, padVol, music.padGain, -6+i*4);
        schedNote(f*4, 'sine', t, beatDur*7.5, padVol*0.5, music.padGain, 6-i*3);
      });
    }

    // ── MELODY ───────────────────────────────────────
    // Sparse eerie notes, more active as threat rises
    var melProb = 0.18 + threat*0.28;
    if(Math.random() < melProb){
      var melIdx = Math.floor(Math.random()*SCALE.length);
      var melFreq = SCALE[melIdx]*8 + Math.random()*SCALE[melIdx]*2; // upper register
      var melVol  = 0.038 + threat*0.022;
      var melDur  = beatDur*(0.4+Math.random()*0.8);
      schedNote(melFreq, 'sine', t+Math.random()*beatDur*0.3, melDur, melVol, music.melGain);
    }

    // ── PERCUSSION ───────────────────────────────────
    // Heartbeat-style kick on 1&3, hi-hat on 2&4 at high threat
    if(beat%4===0){
      // Deep kick thud
      schedPerc(t, 55+threat*30, 0.22, 0.18+threat*0.12, music.percGain);
    }
    if(beat%4===2 && threat>0.3){
      schedPerc(t, 80+threat*20, 0.18, 0.10+threat*0.08, music.percGain);
    }
    if(beat%2===1 && threat>0.55){
      // Off-beat hi-hat texture
      schedPerc(t, 3200+Math.random()*1000, 0.06, 0.05+threat*0.04, music.percGain);
    }
    if(beat%16===8 && threat>0.7){
      // Accent crash at high tension
      schedPerc(t, 1200, 0.35, 0.14, music.percGain);
    }

    // ── TENSION LAYER ─────────────────────────────────
    // High-pitched tremolo strings that swell with threat
    if(threat > 0.45 && beat%2===0){
      var tensFreqs = [chord[0]*16, chord[1]*12, chord[2]*10];
      tensFreqs.forEach(function(f,i){
        var tv = (threat-0.45)*0.055 * (1-i*0.2);
        if(tv>0) schedNote(f, 'sawtooth', t, beatDur*1.9, tv, music.tensionGain, -8+i*4);
      });
    }
    // Stab accents at max threat
    if(threat > 0.82 && beat%4===3){
      schedNote(chord[0]*12,'sawtooth',t+beatDur*0.75,beatDur*0.18,(threat-0.82)*0.18,music.tensionGain);
    }

    music.scheduledUntil += beatDur;
    music.beat++;
  }

  setTimeout(musicScheduler, 80);
}

// --- Start music ---
function startAmbience(){
  if(!audioCtx||music.running) return;
  try{
    ambientGain = audioCtx.createGain();
    ambientGain.gain.value = 0;
    ambientGain.connect(masterGain);

    // Build reverb
    music.reverbNode = makeReverb();
    music.reverbGain = audioCtx.createGain();
    music.reverbGain.gain.value = 0.28;
    if(music.reverbNode){
      music.reverbNode.connect(music.reverbGain);
      music.reverbGain.connect(ambientGain);
    }

    // Create layer gain nodes — all feed into ambientGain (dry) + reverb (wet)
    function makeLayer(dryVol, wetVol){
      var g = audioCtx.createGain();
      g.gain.value = dryVol;
      g.connect(ambientGain);
      if(music.reverbNode){
        var wg = audioCtx.createGain();
        wg.gain.value = wetVol;
        g.connect(wg);
        wg.connect(music.reverbNode);
      }
      return g;
    }

    music.bassGain    = makeLayer(1.0, 0.15);
    music.padGain     = makeLayer(0.85, 0.55);
    music.melGain     = makeLayer(0.7, 0.8);
    music.percGain    = makeLayer(0.9, 0.12);
    music.tensionGain = makeLayer(0.6, 0.35);

    // Apply lowpass to pad & tension for warmth
    var padLPF = makeLPF(900);
    padLPF.connect(ambientGain);
    music.padGain.disconnect();
    music.padGain.connect(padLPF);

    // Sub-bass continuous rumble (not scheduled — always on)
    var sub = audioCtx.createOscillator();
    sub.type='sine'; sub.frequency.value=36.71; // D1
    var subLFO = audioCtx.createOscillator();
    subLFO.type='sine'; subLFO.frequency.value=0.08;
    var subLFOG = audioCtx.createGain(); subLFOG.gain.value=2.5;
    var subG = audioCtx.createGain(); subG.gain.value=0.11;
    subLFO.connect(subLFOG); subLFOG.connect(sub.frequency);
    sub.connect(subG); subG.connect(ambientGain);
    sub.start(); subLFO.start();

    // Water pressure hiss (very subtle)
    (function hiss(){
      if(!music.running) return;
      noise(1.8+Math.random(), 0.012, 200+Math.random()*120, 0.4, ambientGain);
      setTimeout(hiss, 1600+Math.random()*1200);
    })();

    // Bubble pops
    function bubbleTick(){
      if(!music.running){ return; }
      noise(0.05+Math.random()*0.1, 0.025+Math.random()*0.03,
            500+Math.random()*700, 10+Math.random()*14, ambientGain);
      music.bubbleTimer = setTimeout(bubbleTick, 280+Math.random()*1600);
    }
    music.bubbleTimer = setTimeout(bubbleTick, 1200);

    // Prime scheduler
    music.running = true;
    music.beat = 0;
    music.scheduledUntil = audioCtx.currentTime + 0.05;
    chordIdx = 0;

    // Fade master in
    ambientGain.gain.setValueAtTime(0, audioCtx.currentTime);
    ambientGain.gain.linearRampToValueAtTime(1.0, audioCtx.currentTime+4.0);

    musicScheduler();

  }catch(e){ console.warn('Music init error',e); }
}

// --- Restart music (on new run) ---
function restartMusic(){
  if(!audioCtx) return;
  music.beat = 0;
  music.scheduledUntil = audioCtx.currentTime + 0.05;
  chordIdx = 0;
  music.bpm = 72;
  if(ambientGain){
    ambientGain.gain.setValueAtTime(0, audioCtx.currentTime);
    ambientGain.gain.linearRampToValueAtTime(1.0, audioCtx.currentTime+3.5);
  }
  if(!music.running){ music.running=true; musicScheduler(); }
}

// --- Update BPM based on level (called in applyTheme) ---
function setMusicLevel(lvl){
  var bpms=[72,80,90,102,118];
  music.bpm = bpms[Math.min(lvl-1,4)];
}

// ── HEARTBEAT — shark threat pulse ───────────────────
function startHeartbeat(){
  if(heartbeatInterval) return;
  tickHeartbeat();
}
function stopHeartbeat(){
  if(heartbeatInterval){ clearTimeout(heartbeatInterval); heartbeatInterval=null; }
}
function tickHeartbeat(){
  if(!audioCtx||!gameActive){ heartbeatInterval=null; return; }
  var threat=_sharkThreatRef;
  if(threat>0.25){
    var vol=0.06+threat*0.22;
    var freq=48+threat*18;
    // THUD
    try{
      var o=audioCtx.createOscillator();
      var g=audioCtx.createGain();
      o.type='sine'; o.frequency.setValueAtTime(freq,audioCtx.currentTime);
      o.frequency.exponentialRampToValueAtTime(freq*0.4,audioCtx.currentTime+0.08);
      g.gain.setValueAtTime(vol,audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.18);
      o.connect(g); g.connect(masterGain);
      o.start(); o.stop(audioCtx.currentTime+0.2);
      // double-thud if very close
      if(threat>0.72){
        setTimeout(function(){
          note(freq*0.85,'sine',0.005,0.04,0.12,vol*0.65);
        },120);
      }
    }catch(e){}
  }
  var interval=threat>0.85?280:threat>0.65?420:threat>0.45?620:900;
  heartbeatInterval=setTimeout(tickHeartbeat, interval);
}

// ── MOVEMENT — fins kicking ───────────────────────────
var _lastKickTime=0;
function sfxKick(isSprint){
  if(!audioCtx) return;
  var now=audioCtx.currentTime;
  var gap=isSprint?0.11:0.18;
  if(now-_lastKickTime<gap) return;
  _lastKickTime=now;
  noise(0.06, 0.028, 180+Math.random()*60, 3, masterGain);
}

// ── NEAR MISS — whoosh past obstacle ─────────────────
function sfxNear(){
  if(!audioCtx) return;
  // downward frequency sweep — air rushing past
  try{
    var o=audioCtx.createOscillator();
    var g=audioCtx.createGain();
    o.type='sawtooth';
    o.frequency.setValueAtTime(320,audioCtx.currentTime);
    o.frequency.exponentialRampToValueAtTime(80,audioCtx.currentTime+0.18);
    g.gain.setValueAtTime(0.0001,audioCtx.currentTime);
    g.gain.linearRampToValueAtTime(0.13,audioCtx.currentTime+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.18);
    var flt=audioCtx.createBiquadFilter();
    flt.type='bandpass'; flt.frequency.value=200; flt.Q.value=0.8;
    o.connect(flt); flt.connect(g); g.connect(masterGain);
    o.start(); o.stop(audioCtx.currentTime+0.22);
    // subtle combo tick
    setTimeout(function(){ note(880,'sine',0.005,0.015,0.06,0.07); },40);
  }catch(e){}
}

// ── PICKUPS ───────────────────────────────────────────
function sfxPickup(t){
  if(!audioCtx) return;
  if(t==='boost'){
    // rising arpeggio — energetic
    var notes=[330,440,550,660,880];
    notes.forEach(function(f,i){
      setTimeout(function(){ note(f,'square',0.008,0.03,0.08,0.11); },i*38);
    });
    setTimeout(function(){ noise(0.12,0.06,1200,5); },80);
  }
  else if(t==='shield'){
    // crystalline shimmer
    [523,659,784,1047].forEach(function(f,i){
      setTimeout(function(){ note(f,'sine',0.02,0.12,0.28,0.09-i*0.01); },i*55);
    });
    setTimeout(function(){ note(1200,'triangle',0.01,0.3,0.6,0.05); },100);
  }
  else if(t==='sonar'){
    // PING — classic sonar
    note(1800,'sine',0.003,0.04,1.4,0.14);
    setTimeout(function(){ note(1200,'sine',0.003,0.03,0.9,0.07); },320);
    setTimeout(function(){ note(900,'sine',0.003,0.02,0.6,0.04); },580);
  }
  else if(t==='curse'||t==='slow'||t==='reverse'||t==='ink'){
    // nasty descending growl
    try{
      var o=audioCtx.createOscillator();
      var g=audioCtx.createGain();
      o.type='sawtooth';
      o.frequency.setValueAtTime(280,audioCtx.currentTime);
      o.frequency.exponentialRampToValueAtTime(55,audioCtx.currentTime+0.5);
      g.gain.setValueAtTime(0.22,audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.55);
      var dist=audioCtx.createWaveShaper();
      var curve=new Float32Array(256);
      for(var i=0;i<256;i++){var x=i*2/256-1;curve[i]=x*(Math.PI+18)/(Math.PI+18*Math.abs(x));}
      dist.curve=curve;
      o.connect(dist); dist.connect(g); g.connect(masterGain);
      o.start(); o.stop(audioCtx.currentTime+0.6);
    }catch(e){}
    noise(0.3,0.12,140,2);
  }
}

// ── DEATH ─────────────────────────────────────────────
function sfxDeath(){
  if(!audioCtx) return;
  stopHeartbeat();
  // impact thud
  try{
    var o=audioCtx.createOscillator();
    var g=audioCtx.createGain();
    o.type='sine';
    o.frequency.setValueAtTime(120,audioCtx.currentTime);
    o.frequency.exponentialRampToValueAtTime(28,audioCtx.currentTime+0.6);
    g.gain.setValueAtTime(0.45,audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.7);
    o.connect(g); g.connect(masterGain);
    o.start(); o.stop(audioCtx.currentTime+0.75);
  }catch(e){}
  // crunch noise
  noise(0.25,0.28,300,1.5);
  // low drone tail
  setTimeout(function(){
    note(55,'sine',0.1,0.8,1.2,0.18);
    note(82,'sine',0.1,0.6,1.0,0.08);
  },180);
  // fade ambience down
  music.running=false;
  if(ambientGain){
    ambientGain.gain.setValueAtTime(ambientGain.gain.value,audioCtx.currentTime);
    ambientGain.gain.linearRampToValueAtTime(0.0,audioCtx.currentTime+1.5);
  }
}

// ── LEVEL UP ──────────────────────────────────────────
function sfxLevel(){
  if(!audioCtx) return;
  // ascending chord stab then low warning tone
  [220,277,330,440].forEach(function(f,i){
    setTimeout(function(){ note(f,'triangle',0.01,0.1,0.3,0.10-i*0.01); },i*45);
  });
  setTimeout(function(){
    note(110,'sine',0.05,0.4,0.8,0.14);
    noise(0.4,0.06,90,2);
  },280);
}

// ── COMBO ─────────────────────────────────────────────
function sfxCombo(n){
  if(!audioCtx) return;
  var baseFreq=440*Math.pow(1.06,Math.min(n,12));
  note(baseFreq,'triangle',0.005,0.02,0.1,0.09);
  if(n>=5) note(baseFreq*2,'sine',0.005,0.015,0.08,0.05);
}

function init(){
  scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x001a33,0.028);scene.background=new THREE.Color(0x001a33);
  camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,0.1,600);camera.position.set(12,7,24);
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=0.85;
  document.body.appendChild(renderer.domElement);
  clock=new THREE.Clock();
  ambLight=new THREE.AmbientLight(0x6090a8,0.55);scene.add(ambLight);
  hemiLight=new THREE.HemisphereLight(0x2255aa,0x001122,0.7);scene.add(hemiLight);
  var pl=new THREE.PointLight(0x88bbdd,1.8,80);pl.position.set(0,6,0);pl.castShadow=true;
  pl.shadow.mapSize.width=512;pl.shadow.mapSize.height=512;pl.shadow.radius=4;scene.add(pl);
  // Warm fill from below — scattered light from bioluminescence
  var fillL=new THREE.PointLight(0x002244,0.9,60);fillL.position.set(0,-8,0);scene.add(fillL);
  buildPlayer();buildShark();buildParticles();setupOrbit();resetWorld();
  document.getElementById('start-btn').onclick=startGame;
  document.getElementById('record-display').textContent=highScore+' m';
  document.getElementById('ms-record').textContent=highScore;
  document.getElementById('ms-deaths').textContent=deaths;
  window.addEventListener('resize',function(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
  requestAnimationFrame(loop);
}

function setupOrbit(){
  var drag=false,lx=0,ly=0;
  renderer.domElement.addEventListener('mousedown',function(e){drag=true;lx=e.clientX;ly=e.clientY;});
  window.addEventListener('mouseup',function(){drag=false;});
  window.addEventListener('mousemove',function(e){if(!drag)return;camS.theta-=(e.clientX-lx)*0.005;camS.phi=Math.max(0.2,Math.min(Math.PI-0.2,camS.phi+(e.clientY-ly)*0.005));lx=e.clientX;ly=e.clientY;});
  renderer.domElement.addEventListener('wheel',function(e){camS.r=Math.max(6,Math.min(60,camS.r+e.deltaY*0.04));},{passive:true});
  var ltx=0,lty=0;
  renderer.domElement.addEventListener('touchstart',function(e){ltx=e.touches[0].clientX;lty=e.touches[0].clientY;},{passive:true});
  renderer.domElement.addEventListener('touchmove',function(e){camS.theta-=(e.touches[0].clientX-ltx)*0.005;camS.phi=Math.max(0.2,Math.min(Math.PI-0.2,camS.phi+(e.touches[0].clientY-lty)*0.005));ltx=e.touches[0].clientX;lty=e.touches[0].clientY;},{passive:true});
}

function updateCam(){
  var ox=camS.r*Math.sin(camS.phi)*Math.sin(camS.theta);
  var oy=camS.r*Math.cos(camS.phi);
  var oz=camS.r*Math.sin(camS.phi)*Math.cos(camS.theta);
  var desired=new THREE.Vector3(camTarget.x+ox,camTarget.y+oy,camTarget.z+oz);
  camera.position.lerp(desired,0.07);camera.lookAt(camTarget);
}

function buildPlayer(){
  player=new THREE.Group();
  var S=new THREE.MeshStandardMaterial({color:0x2e4a62,roughness:0.78,metalness:0.18});
  var SK=new THREE.MeshStandardMaterial({color:0xb88060,roughness:0.85,metalness:0.0});
  var TK=new THREE.MeshStandardMaterial({color:0x6a6a6a,roughness:0.38,metalness:0.72});
  var MK=new THREE.MeshStandardMaterial({color:0x0099bb,emissive:0x003344,emissiveIntensity:0.4,roughness:0.3,metalness:0.6});
  var FL=new THREE.MeshStandardMaterial({color:0x0d0d0d,roughness:0.9,metalness:0.1});
  player.add(new THREE.Mesh(new THREE.BoxGeometry(0.65,0.42,1.25,3,2,4),S));
  var tank=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.16,0.85,10),TK);tank.rotation.x=Math.PI/2;tank.position.set(0,0.28,0.12);player.add(tank);
  var head=new THREE.Mesh(new THREE.SphereGeometry(0.27,24,20),SK);head.position.set(0,0.1,-0.78);player.add(head);
  var mask=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.18,0.08),MK);mask.position.set(0,0.1,-0.99);player.add(mask);
  var lA=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.09,0.62,8),S);lA.rotation.x=Math.PI/2;lA.rotation.y=0.3;lA.position.set(-0.42,0,-0.42);player.add(lA);
  var rA=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.09,0.62,8),S);rA.rotation.x=Math.PI/2;rA.rotation.y=-0.3;rA.position.set(0.42,0,-0.42);player.add(rA);
  legL=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.09,0.85,8),S);legL.rotation.x=Math.PI/2;legL.position.set(-0.22,-0.12,0.82);player.add(legL);
  legR=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.09,0.85,8),S);legR.rotation.x=Math.PI/2;legR.position.set(0.22,-0.12,0.82);player.add(legR);
  var lF=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.04,0.52),FL);lF.position.z=0.5;legL.add(lF);
  var rF=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.04,0.52),FL);rF.position.z=0.5;legR.add(rF);
  var spot=new THREE.SpotLight(0x00f2ff,14,70,Math.PI/5,0.5);spot.position.set(0,0.3,-0.8);
  var st=new THREE.Object3D();st.position.set(0,0,-30);player.add(st);spot.target=st;player.add(spot);
  var bubble=new THREE.Mesh(new THREE.SphereGeometry(1.6,20,20),new THREE.MeshStandardMaterial({color:0x3399cc,transparent:true,opacity:0,roughness:0.1,metalness:0.2,side:THREE.DoubleSide}));
  bubble.name='shield_bubble';player.add(bubble);
  scene.add(player);
}

function buildShark(){
  sharkRoot=new THREE.Group();
  var GM=new THREE.MeshStandardMaterial({color:0x5a7080,roughness:0.55,metalness:0.05});
  var WM=new THREE.MeshStandardMaterial({color:0xe8e8e8,roughness:0.72,metalness:0.0});
  var EM=new THREE.MeshStandardMaterial({color:0x080808,roughness:1.0,metalness:0.0});
  var radii=[0.05,0.4,0.65,0.75,0.6,0.4,0.2,0.1];
  var lengths=[0.8,0.6,0.8,1.0,1.0,0.8,0.6,0.4];
  var prev=sharkRoot;
  for(var i=0;i<radii.length;i++){
    var seg=new THREE.Group();seg.position.z=i===0?0:-lengths[i-1];
    var r0=radii[i],r1=i<radii.length-1?radii[i+1]:0.05,L=lengths[i];
    var tm=new THREE.Mesh(new THREE.CylinderGeometry(r0,r1,L,22,2,true,0,Math.PI),GM);tm.rotation.x=Math.PI/2;tm.position.z=-L/2;seg.add(tm);
    var bm=new THREE.Mesh(new THREE.CylinderGeometry(r0*0.97,r1*0.97,L,22,2,true,Math.PI,Math.PI),WM);bm.rotation.x=Math.PI/2;bm.position.z=-L/2;seg.add(bm);
    if(i===1){
      var snout=new THREE.Mesh(new THREE.ConeGeometry(r0,1.1,14),GM);snout.rotation.x=Math.PI/2;snout.position.set(0,-0.06,0.5);seg.add(snout);
      var jaw=new THREE.Mesh(new THREE.BoxGeometry(0.42,0.12,0.45),WM);jaw.name='jaw';jaw.position.set(0,-0.22,0.1);seg.add(jaw);
      for(var tt=0;tt<6;tt++){var tooth=new THREE.Mesh(new THREE.ConeGeometry(0.04,0.14,6),WM);tooth.position.set(-0.18+tt*0.07,-0.16,0.3);tooth.rotation.x=-0.3;seg.add(tooth);}
      var lE=new THREE.Mesh(new THREE.SphereGeometry(0.08,10,10),EM);lE.position.set(-0.36,0.1,0.22);seg.add(lE);
      var rE=new THREE.Mesh(new THREE.SphereGeometry(0.08,10,10),EM);rE.position.set(0.36,0.1,0.22);seg.add(rE);
      var PM=new THREE.MeshBasicMaterial({color:0x002244});
      var lP=new THREE.Mesh(new THREE.SphereGeometry(0.04,8,8),PM);lP.position.set(-0.06,0,-0.04);lE.add(lP);
      var rP=new THREE.Mesh(new THREE.SphereGeometry(0.04,8,8),PM);rP.position.set(-0.06,0,-0.04);rE.add(rP);
    }
    if(i===3){
      var dF=new THREE.Mesh(new THREE.BoxGeometry(0.12,1.5,0.95),GM);dF.position.set(0,0.85,-0.3);dF.rotation.x=-0.5;seg.add(dF);
      var lPF=new THREE.Mesh(new THREE.BoxGeometry(2.1,0.05,0.75),GM);lPF.position.set(-1.15,-0.22,0.1);lPF.rotation.set(0.2,0.3,0.4);seg.add(lPF);
      var rPF=new THREE.Mesh(new THREE.BoxGeometry(2.1,0.05,0.75),GM);rPF.position.set(1.15,-0.22,0.1);rPF.rotation.set(0.2,-0.3,-0.4);seg.add(rPF);
    }
    if(i===radii.length-1){
      var tf=new THREE.Mesh(new THREE.BoxGeometry(0.1,3.4,1.5),GM);tf.position.z=-0.6;tf.rotation.x=0.2;seg.add(tf);
      var tfl=new THREE.Mesh(new THREE.BoxGeometry(0.1,1.6,0.9),GM);tfl.position.set(0,-1.2,-0.5);tfl.rotation.x=-0.3;seg.add(tfl);
    }
    prev.add(seg);sharkSegs.push(seg);prev=seg;
  }
  sharkRoot.rotation.y=Math.PI;
  scene.add(sharkRoot);
}

function buildParticles(){
  var count=2000,geo=new THREE.BufferGeometry(),pos=new Float32Array(count*3);
  for(var i=0;i<count;i++){pos[i*3]=(Math.random()-0.5)*80;pos[i*3+1]=(Math.random()-0.5)*60;pos[i*3+2]=(Math.random()-0.5)*300;}
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  particles=new THREE.Points(geo,new THREE.PointsMaterial({color:0x44aacc,size:0.1,transparent:true,opacity:0.3}));
  scene.add(particles);
}

function buildTunnelSeg(z){
  var L=LEVELS[currentLevel-1];var g=new THREE.Group();
  var wall=new THREE.Mesh(new THREE.CylinderGeometry(11,11,SEG_LEN,16,1,true),new THREE.MeshStandardMaterial({color:L.wallColor,side:THREE.BackSide,roughness:0.92,metalness:0.04}));
  wall.rotation.x=Math.PI/2;g.add(wall);
  for(var r=0;r<4;r++){var rock=new THREE.Mesh(new THREE.DodecahedronGeometry(0.4+Math.random()*0.7,0),new THREE.MeshStandardMaterial({color:L.floorColor,roughness:0.96,metalness:0.0}));rock.position.set((Math.random()-0.5)*16,-9.5,(Math.random()-0.5)*SEG_LEN);rock.rotation.set(Math.random()*Math.PI,Math.random()*Math.PI,0);g.add(rock);}
  g.position.z=z;scene.add(g);tunnelSegs.push(g);
}

function buildObs(zPos){
  var L=LEVELS[currentLevel-1];var count=L.obsRate+Math.floor(score/600);
  for(var i=0;i<count;i++){
    var t=Math.random(),mesh,hitR,type,spins=false,sway=false;
    if(t<0.18){var g=new THREE.Group();var bM=new THREE.MeshStandardMaterial({color:0x99ccdd,transparent:true,opacity:0.45,roughness:0.05,metalness:0.1});g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.22,0.9,10),bM));var cap=new THREE.Mesh(new THREE.ConeGeometry(0.22,0.35,10),bM);cap.position.y=0.62;g.add(cap);mesh=g;hitR=0.95;type='bottle';spins=true;}
    else if(t<0.34){mesh=new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.22,0.55,12),new THREE.MeshStandardMaterial({color:0xcc2222,metalness:0.78,roughness:0.35,emissive:0x110000}));hitR=0.85;type='can';spins=true;}
    else if(t<0.50){mesh=new THREE.Mesh(new THREE.PlaneGeometry(3.2,3.2,8,8),new THREE.MeshBasicMaterial({color:0xbbbbbb,wireframe:true,transparent:true,opacity:0.55,side:THREE.DoubleSide}));hitR=1.9;type='net';}
    else if(t<0.62){mesh=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.24,4.5,6),new THREE.MeshStandardMaterial({color:0x1a6b1a,side:THREE.DoubleSide,roughness:0.85,emissive:0x0a1a08}));hitR=0.85;type='kelp';sway=true;}
    else if(t<0.72){mesh=new THREE.Mesh(new THREE.ConeGeometry(0.4+Math.random()*0.4,1.2+Math.random(),6,1),new THREE.MeshStandardMaterial({color:0xd05030,roughness:0.88,metalness:0.0,emissive:0x180600}));hitR=1.1;type='coral';}
    else if(t<0.82){mesh=new THREE.Mesh(new THREE.CylinderGeometry(0.17,0.17,5,8),new THREE.MeshStandardMaterial({color:0x7a5228,roughness:0.96,metalness:0.0}));hitR=1.2;type='rope';}
    else if(t<0.91){mesh=new THREE.Mesh(new THREE.CylinderGeometry(0.7,0.7,1.2,12),new THREE.MeshStandardMaterial({color:0x4a3018,metalness:0.18,roughness:0.88,emissive:0x080400}));hitR=1.25;type='barrel';spins=true;}
    else{var pipe=new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.12,3.5,10),new THREE.MeshStandardMaterial({color:0x445566,metalness:0.72,roughness:0.52}));pipe.rotation.z=Math.PI/2;mesh=pipe;hitR=1.35;type='pipe';}
    mesh.position.x=(Math.random()-0.5)*BNDX*2;mesh.position.y=type==='kelp'?-BNDY+0.5:(Math.random()-0.5)*BNDY*2;mesh.position.z=zPos-Math.random()*SEG_LEN;
    if(type!=='pipe'&&type!=='net')mesh.rotation.set(Math.random()*Math.PI,Math.random()*Math.PI,Math.random()*Math.PI);
    mesh.userData={hitR:hitR,type:type,spins:spins,sway:sway,origX:mesh.position.x,nearMissed:false};
    scene.add(mesh);obstacles.push(mesh);
  }
}

function spawnPickup(z){
  if(Math.random()>0.38)return;
  var type=PU_TYPES[Math.floor(Math.random()*PU_TYPES.length)];
  var def=PUDEFS[type];var g=new THREE.Group();var col=new THREE.Color(def.color);
  var core=new THREE.Mesh(def.good?new THREE.OctahedronGeometry(0.45,0):new THREE.TetrahedronGeometry(0.5,0),new THREE.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:0.55,roughness:0.25,metalness:0.3,transparent:true,opacity:0.88}));g.add(core);
  var ring=new THREE.Mesh(new THREE.TorusGeometry(0.72,0.06,8,32),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:0.5}));g.add(ring);
  var pl=new THREE.PointLight(col,1.8,10);g.add(pl);
  g.position.set((Math.random()-0.5)*BNDX*1.5,(Math.random()-0.5)*BNDY*1.5,z-Math.random()*SEG_LEN*0.7);
  g.userData={type:type,hitR:1.4};scene.add(g);pickups.push(g);
}

function applyTheme(lvl){
  var L=LEVELS[lvl-1];
  scene.fog.color.setHex(L.fogColor);scene.fog.density=L.fogDensity;scene.background.setHex(L.fogColor);
  ambLight.color.setHex(L.ambColor);ambLight.intensity=L.ambInt;
  document.getElementById('score-display').style.color=L.hueShift;document.getElementById('score-display').style.textShadow='0 0 20px '+L.hueShift;
  document.getElementById('level-display').textContent=lvl;document.getElementById('biome-label').textContent=L.name;
}

function showBanner(lvl){
  var L=LEVELS[lvl-1];var bn=document.getElementById('level-banner');
  document.getElementById('level-name').textContent='LEVEL '+L.num+' — '+L.name;
  document.getElementById('level-name').style.color=L.hueShift;
  document.getElementById('level-sub').textContent=L.sub;
  bn.style.opacity='1';setTimeout(function(){bn.style.opacity='0';},2800);
}

function resetWorld(){
  score=0;speed=baseSpeed;currentLevel=1;sharkThreat=0.2;combo=0;comboTimer=0;activePowerup=null;
  deathAnim.active=false;deathAnim.phase=0;deathAnim.t=0;deathAnim.totalT=0;deathAnim.timeScale=1.0;
  // clean up any leftover blood/debris particles
  for(var i=0;i<deathAnim.bloodParticles.length;i++) scene.remove(deathAnim.bloodParticles[i].mesh);
  deathAnim.bloodParticles=[];
  for(var i=0;i<deathAnim.debrisParticles.length;i++) scene.remove(deathAnim.debrisParticles[i].mesh);
  deathAnim.debrisParticles=[];
  document.getElementById('death-blackout').style.opacity='0';
  resetMilestones();resetTimer();
  shieldActive=false;inkActive=false;sonarActive=false;reverseActive=false;slowActive=false;boostActive=false;
  player.position.set(0,0,0);player.rotation.set(0,0,0);sharkRoot.position.set(0,-1,10);sharkRoot.rotation.set(0,Math.PI,0);
  for(var i=0;i<tunnelSegs.length;i++)scene.remove(tunnelSegs[i]);tunnelSegs=[];
  for(var i=0;i<obstacles.length;i++)scene.remove(obstacles[i]);obstacles=[];
  for(var i=0;i<pickups.length;i++)scene.remove(pickups[i]);pickups=[];
  applyTheme(1);
  for(var i=-3;i<MAX_SEGS;i++){buildTunnelSeg(-i*SEG_LEN);if(i>1){buildObs(-i*SEG_LEN);spawnPickup(-i*SEG_LEN);}}
  document.getElementById('ink-overlay').style.opacity='0';document.getElementById('shield-visual').style.opacity='0';
  document.getElementById('blood-overlay').style.opacity='0';document.getElementById('pu-wrap').style.display='none';
  document.getElementById('combo-display').style.opacity='0';
  var b=player.getObjectByName('shield_bubble');if(b)b.material.opacity=0;
}

function startGame(){
  ensureAudio();resetWorld();gameActive=true;document.getElementById('menu').style.display='none';
  music.running=false;
  restartMusic();
  stopHeartbeat(); startHeartbeat();
  showBanner(1);
}

// ══════════════════════════════════════════════════════
//  REALISTIC DEATH ANIMATION
//  Phases: approach → slowmo_bite → thrash → drag → abyss → blackout
// ══════════════════════════════════════════════════════
var deathAnim = {
  active: false,
  phase: 0,
  t: 0,
  totalT: 0,
  reason: '',
  savedPlayerPos: new THREE.Vector3(),
  savedSharkPos:  new THREE.Vector3(),
  savedCamPos:    new THREE.Vector3(),
  jawOpen: 0,
  bloodParticles: [],
  debrisParticles: [],
  // camera orbit for cinematic pull-back
  camAngle: 0,
  camRadius: 0,
  camHeight: 0,
  // slow-motion factor
  timeScale: 1.0,
  // water turbulence overlays
  turbulence: 0,
  // diver tumble angles
  diverRX: 0, diverRZ: 0,
  diverVRX: 0, diverVRZ: 0,
};

// ── Easing helpers ──────────────────────────────────
function easeInOut(x){ return x<0.5?2*x*x:(1-Math.pow(-2*x+2,2)/2); }
function easeIn(x)   { return x*x*x; }
function easeOut(x)  { return 1-Math.pow(1-x,3); }
function easeSpring(x){ // slight overshoot
  var c4=(2*Math.PI)/3;
  return x<=0?0:x>=1?1:Math.pow(2,-8*x)*Math.sin((x*8-0.75)*c4)+1;
}

// ── Blood cloud — volumetric dissolving spheres ──────
function spawnBloodCloud(pos){
  deathAnim.bloodParticles=[];
  // Large slow-diffusing blobs
  for(var i=0;i<55;i++){
    var spd = 0.005+Math.random()*0.028;
    var dir = new THREE.Vector3(
      (Math.random()-.5),(Math.random()-.5)*0.6,(Math.random()-.5)
    ).normalize().multiplyScalar(spd);
    var r   = 0.06+Math.random()*0.18;
    var col = Math.random()<0.7?0xaa0000:(Math.random()<0.5?0xcc1100:0x880000);
    var mesh=new THREE.Mesh(
      new THREE.SphereGeometry(r,6,6),
      new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:0.82,depthWrite:false})
    );
    mesh.position.copy(pos);
    mesh.position.x+=(Math.random()-.5)*0.3;
    mesh.position.y+=(Math.random()-.5)*0.3;
    scene.add(mesh);
    deathAnim.bloodParticles.push({
      mesh:mesh, vel:dir,
      life:1.0, decay:0.004+Math.random()*0.008,
      grow:0.008+Math.random()*0.012, // blood blooms outward
      r:r
    });
  }
  // Fine mist streaks
  for(var i=0;i<30;i++){
    var spd2=0.018+Math.random()*0.06;
    var dir2=new THREE.Vector3(
      (Math.random()-.5),(Math.random()-.5)*0.4,(Math.random()-.5)
    ).normalize().multiplyScalar(spd2);
    var mesh2=new THREE.Mesh(
      new THREE.SphereGeometry(0.02+Math.random()*0.04,4,4),
      new THREE.MeshBasicMaterial({color:0xdd0011,transparent:true,opacity:0.6,depthWrite:false})
    );
    mesh2.position.copy(pos);
    scene.add(mesh2);
    deathAnim.bloodParticles.push({
      mesh:mesh2, vel:dir2,
      life:1.0, decay:0.015+Math.random()*0.02,
      grow:0, r:0.03
    });
  }
}

// ── Debris — gear fragments from diver ──────────────
function spawnDebris(pos){
  deathAnim.debrisParticles=[];
  var debrisCols=[0x334455,0x223344,0x667788,0x445566,0xcc8840];
  for(var i=0;i<18;i++){
    var mesh=new THREE.Mesh(
      Math.random()<0.5
        ? new THREE.BoxGeometry(0.05+Math.random()*0.12,0.03+Math.random()*0.08,0.04+Math.random()*0.1)
        : new THREE.TetrahedronGeometry(0.04+Math.random()*0.09),
      new THREE.MeshStandardMaterial({color:debrisCols[Math.floor(Math.random()*debrisCols.length)],roughness:0.8})
    );
    mesh.position.copy(pos);
    var spd=0.03+Math.random()*0.09;
    var vel=new THREE.Vector3((Math.random()-.5),(Math.random()-.5),(Math.random()-.5)).normalize().multiplyScalar(spd);
    scene.add(mesh);
    deathAnim.debrisParticles.push({
      mesh:mesh, vel:vel,
      spin:new THREE.Vector3((Math.random()-.5)*0.15,(Math.random()-.5)*0.15,(Math.random()-.5)*0.15),
      life:1.0, decay:0.006+Math.random()*0.008
    });
  }
}

// ── Cinematic death sounds ───────────────────────────
function sfxDeathCinematic(){
  if(!audioCtx) return;
  stopHeartbeat();
  var now=audioCtx.currentTime;

  // SNAP — high bone-crack transient
  noise(0.04,0.55,2400,1.8);

  // DEEP IMPACT THUD
  try{
    var o=audioCtx.createOscillator(),g=audioCtx.createGain();
    o.type='sine';
    o.frequency.setValueAtTime(180,now);
    o.frequency.exponentialRampToValueAtTime(18,now+0.7);
    g.gain.setValueAtTime(0.65,now);
    g.gain.exponentialRampToValueAtTime(0.0001,now+0.8);
    o.connect(g);g.connect(masterGain);o.start(now);o.stop(now+0.85);
  }catch(e){}

  // SUB-BASS BODY HIT
  setTimeout(function(){
    try{
      var o2=audioCtx.createOscillator(),g2=audioCtx.createGain();
      o2.type='sine';
      o2.frequency.setValueAtTime(60,audioCtx.currentTime);
      o2.frequency.exponentialRampToValueAtTime(22,audioCtx.currentTime+0.4);
      g2.gain.setValueAtTime(0.5,audioCtx.currentTime);
      g2.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.5);
      o2.connect(g2);g2.connect(masterGain);o2.start();o2.stop(audioCtx.currentTime+0.55);
    }catch(e){}
  },40);

  // WET CRUNCH — layered noise
  setTimeout(function(){ noise(0.12,0.42,900,2.0); },15);
  setTimeout(function(){ noise(0.09,0.28,400,3.0); },60);

  // SHARK THRASH — distorted low growl + harmonic
  setTimeout(function(){
    try{
      var ot=audioCtx.createOscillator(),gt=audioCtx.createGain();
      ot.type='sawtooth';
      ot.frequency.setValueAtTime(80,audioCtx.currentTime);
      ot.frequency.exponentialRampToValueAtTime(28,audioCtx.currentTime+1.2);
      var dw=audioCtx.createWaveShaper();
      var cv=new Float32Array(512);
      for(var i=0;i<512;i++){var x=i*2/512-1;cv[i]=Math.tanh(x*6);}
      dw.curve=cv;
      gt.gain.setValueAtTime(0.38,audioCtx.currentTime);
      gt.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+1.3);
      ot.connect(dw);dw.connect(gt);gt.connect(masterGain);
      ot.start();ot.stop(audioCtx.currentTime+1.4);
    }catch(e){}
    // Harmonic overtone
    note(160,'sawtooth',0.01,0.08,0.5,0.08);
  },120);

  // EQUIPMENT bubbles — pressurised air bursting
  setTimeout(function(){
    for(var i=0;i<8;i++)(function(ii){
      var delay=ii*(60+Math.random()*80);
      setTimeout(function(){
        noise(0.04+Math.random()*0.06, 0.08+Math.random()*0.06, 600+Math.random()*800, 14+Math.random()*8);
      },delay);
    })(i);
  },200);

  // WATER WHOOSH as shark thrashes
  setTimeout(function(){
    try{
      var ow=audioCtx.createOscillator(),gw=audioCtx.createGain();
      var fw=audioCtx.createBiquadFilter();
      fw.type='bandpass'; fw.frequency.value=280; fw.Q.value=0.5;
      ow.type='sawtooth'; ow.frequency.value=30;
      gw.gain.setValueAtTime(0.0001,audioCtx.currentTime);
      gw.gain.linearRampToValueAtTime(0.22,audioCtx.currentTime+0.15);
      gw.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.9);
      ow.connect(fw);fw.connect(gw);gw.connect(masterGain);
      ow.start();ow.stop(audioCtx.currentTime+1.0);
    }catch(e){}
    noise(0.8,0.14,180,0.6);
  },300);

  // DOOM CHORD — two minor notes settling into silence
  setTimeout(function(){
    note(29,'sine',0.3,2.0,2.5,0.22);  // D1
    note(43,'sine',0.3,1.6,2.0,0.10);  // G1
    note(55,'sine',0.4,0.8,1.5,0.05);  // A1
  },700);

  // Fade music out slowly
  music.running=false;
  if(ambientGain){
    ambientGain.gain.setValueAtTime(ambientGain.gain.value,now);
    ambientGain.gain.linearRampToValueAtTime(0.0,now+3.0);
  }
}

function gameOver(reason){
  if(deathAnim.active) return;
  gameActive=false;
  deathAnim.active=true;
  deathAnim.phase=0;
  deathAnim.t=0;
  deathAnim.totalT=0;
  deathAnim.reason=reason||('Depth: '+Math.floor(score)+'m');
  deathAnim.jawOpen=0;
  deathAnim.bloodParticles=[];
  deathAnim.debrisParticles=[];
  deathAnim.savedPlayerPos.copy(player.position);
  deathAnim.savedSharkPos.copy(sharkRoot.position);
  deathAnim.savedCamPos.copy(camera.position);
  deathAnim.timeScale=1.0;
  deathAnim.turbulence=0;
  deathAnim.diverRX=player.rotation.x;
  deathAnim.diverRZ=player.rotation.z;
  deathAnim.diverVRX=0.04+Math.random()*0.08;
  deathAnim.diverVRZ=(Math.random()-.5)*0.1;
  // Camera orbit setup — circle around the bite point
  var dx=camera.position.x-player.position.x;
  var dz=camera.position.z-player.position.z;
  deathAnim.camAngle=Math.atan2(dx,dz);
  deathAnim.camRadius=Math.sqrt(dx*dx+dz*dz);
  deathAnim.camHeight=camera.position.y-player.position.y;

  shakeAmount=0;
  sfxDeathCinematic();

  deaths++;localStorage.setItem('absDead',deaths);
  if(score>highScore){highScore=Math.floor(score);localStorage.setItem('absHigh',highScore);}
}

function updateDeathAnim(dt){
  // Slow-motion time scaling — dilate dt for phases
  var scaledDt = dt * deathAnim.timeScale;
  deathAnim.t     += scaledDt;
  deathAnim.totalT += dt; // real time for camera
  var t  = deathAnim.t;
  var rt = deathAnim.totalT;

  var jaw = sharkSegs[0] ? sharkSegs[0].getObjectByName('jaw') : null;

  // ────────────────────────────────────────────────────
  // PHASE 0 — SLOW-MOTION APPROACH (0..0.5s scaled)
  // Shark glides in with jaw opening, time slows
  // ────────────────────────────────────────────────────
  if(deathAnim.phase===0){
    // Ramp to slow-mo 0.25×
    deathAnim.timeScale = Math.max(0.20, 1.0 - t/0.3*0.8);
    var p=Math.min(t/0.5,1);

    // Shark slides smoothly forward
    sharkRoot.position.x=THREE.MathUtils.lerp(deathAnim.savedSharkPos.x, deathAnim.savedPlayerPos.x, easeOut(p));
    sharkRoot.position.y=THREE.MathUtils.lerp(deathAnim.savedSharkPos.y, deathAnim.savedPlayerPos.y+0.3, easeOut(p));
    sharkRoot.position.z=THREE.MathUtils.lerp(deathAnim.savedSharkPos.z, deathAnim.savedPlayerPos.z+0.5, easeOut(p));

    // Jaw opens smoothly — max 0.9 rad (wide gape)
    deathAnim.jawOpen=easeOut(p)*0.9;
    if(jaw) jaw.rotation.x=deathAnim.jawOpen;

    // Body undulates naturally
    for(var i=1;i<sharkSegs.length;i++){
      sharkSegs[i].rotation.y=Math.sin(rt*3.5-i*0.5)*0.10;
    }

    // Camera slowly orbits around bite point — cinematic
    deathAnim.camAngle += dt*0.4; // real-time orbit speed
    var focus=deathAnim.savedPlayerPos;
    camera.position.x=focus.x+Math.sin(deathAnim.camAngle)*deathAnim.camRadius;
    camera.position.z=focus.z+Math.cos(deathAnim.camAngle)*deathAnim.camRadius;
    camera.position.y=THREE.MathUtils.lerp(camera.position.y, focus.y+deathAnim.camHeight+1.5, 0.04);
    camera.lookAt(focus);

    // Very subtle red tint
    document.getElementById('blood-overlay').style.opacity=String(p*0.12);

    if(p>=1){
      deathAnim.phase=1; deathAnim.t=0;
      deathAnim.timeScale=0.18; // freeze almost to stop at bite moment
    }
  }

  // ────────────────────────────────────────────────────
  // PHASE 1 — THE BITE (0..0.18s scaled ≈ ~1s real)
  // Jaw SLAMS shut, shockwave, world goes dark red
  // ────────────────────────────────────────────────────
  else if(deathAnim.phase===1){
    var p=Math.min(t/0.18,1);

    // Jaw snaps violently shut
    deathAnim.jawOpen=0.9*(1-easeIn(p));
    if(jaw) jaw.rotation.x=deathAnim.jawOpen;

    // Screen flash: white → deep red
    var rl=document.getElementById('blood-overlay');
    if(p<0.15) rl.style.opacity=String(p/0.15*0.9);
    else rl.style.opacity=String(0.9-((p-0.15)/0.85)*0.5);

    // Player jolts toward shark mouth
    var jolt=easeIn(p);
    player.position.lerp(sharkRoot.position,jolt*0.35);
    deathAnim.diverRX+=deathAnim.diverVRX*(1+jolt*3);
    deathAnim.diverRZ+=deathAnim.diverVRZ*(1+jolt*2);
    player.rotation.x=deathAnim.diverRX;
    player.rotation.z=deathAnim.diverRZ;

    // Camera hard-shake at bite moment
    if(p<0.4){
      var shk=(0.4-p)/0.4;
      camera.position.x+=(Math.random()-.5)*shk*0.9;
      camera.position.y+=(Math.random()-.5)*shk*0.5;
    }

    // Spawn particles at bite point
    if(p>=0.5&&deathAnim.bloodParticles.length===0){
      spawnBloodCloud(player.position.clone());
      spawnDebris(player.position.clone());
    }

    // Screen distortion — chromatic aberration sim via CSS filter
    var caf=p<0.3?p/0.3:1-(p-0.3)/0.7;
    document.getElementById('distort-overlay').style.opacity=String(caf*0.7);
    document.getElementById('distort-overlay').style.backdropFilter=
      'hue-rotate('+(caf*-30).toFixed(0)+'deg) saturate('+(1+caf*2)+') blur('+(caf*1.5).toFixed(1)+'px)';
    document.getElementById('distort-overlay').style.webkitBackdropFilter=
      document.getElementById('distort-overlay').style.backdropFilter;

    if(p>=1){
      deathAnim.phase=2; deathAnim.t=0;
      deathAnim.timeScale=0.55; // partial slow-mo for thrash
    }
  }

  // ────────────────────────────────────────────────────
  // PHASE 2 — DEATH ROLL THRASH (0..0.9s scaled)
  // Shark rolls violently — diver tumbles with it
  // ────────────────────────────────────────────────────
  else if(deathAnim.phase===2){
    deathAnim.timeScale=Math.min(1.0, 0.55+t/0.9*0.45); // ramp back to normal
    var p=Math.min(t/0.9,1);
    var decay=1-p;

    // DEATH ROLL — shark rotates on its long axis
    sharkRoot.rotation.z += dt*deathAnim.timeScale*8.0*decay;
    // Lateral thrash
    sharkRoot.rotation.y += dt*deathAnim.timeScale*Math.sin(rt*28)*3.0*decay;
    // Drag backward
    sharkRoot.position.z=THREE.MathUtils.lerp(
      deathAnim.savedPlayerPos.z+0.5, 9.0, easeOut(p)
    );
    sharkRoot.position.x=deathAnim.savedPlayerPos.x+Math.sin(rt*22)*1.2*decay;
    sharkRoot.position.y=deathAnim.savedPlayerPos.y+Math.cos(rt*18)*0.6*decay;

    // Body segments whip violently
    for(var i=1;i<sharkSegs.length;i++){
      sharkSegs[i].rotation.y=Math.sin(rt*28-i*0.35)*0.55*decay;
      sharkSegs[i].rotation.z=Math.sin(rt*22+i*0.6)*0.25*decay;
    }

    // Diver tumbles inside shark
    deathAnim.diverRX+=deathAnim.diverVRX*deathAnim.timeScale;
    deathAnim.diverRZ+=deathAnim.diverVRZ*deathAnim.timeScale*0.5+Math.sin(rt*20)*0.02*decay;
    player.position.copy(sharkRoot.position);
    player.position.y+=0.2;
    player.rotation.x=deathAnim.diverRX;
    player.rotation.z=deathAnim.diverRZ;
    player.scale.setScalar(Math.max(0.06, 1.0-p*0.95));

    // Camera — orbit widens and tilts
    deathAnim.camAngle+=dt*1.2;
    deathAnim.camRadius=THREE.MathUtils.lerp(deathAnim.camRadius, 16, 0.04);
    deathAnim.camHeight=THREE.MathUtils.lerp(deathAnim.camHeight, 5, 0.04);
    var focus=new THREE.Vector3(
      sharkRoot.position.x*0.4+deathAnim.savedPlayerPos.x*0.6,
      sharkRoot.position.y*0.4+deathAnim.savedPlayerPos.y*0.6,
      sharkRoot.position.z*0.5+deathAnim.savedPlayerPos.z*0.5
    );
    camera.position.x=focus.x+Math.sin(deathAnim.camAngle)*deathAnim.camRadius;
    camera.position.z=focus.z+Math.cos(deathAnim.camAngle)*deathAnim.camRadius;
    camera.position.y=focus.y+deathAnim.camHeight;
    camera.lookAt(focus);

    // Residual shake fading
    if(p<0.5){
      var shk2=(0.5-p)/0.5*0.4;
      camera.position.x+=(Math.random()-.5)*shk2;
      camera.position.y+=(Math.random()-.5)*shk2*0.5;
    }

    // Red overlay fades
    document.getElementById('blood-overlay').style.opacity=String(Math.max(0, 0.45-p*0.35));
    document.getElementById('distort-overlay').style.opacity='0';

    // Turbulence water ripple overlay
    deathAnim.turbulence=decay*0.9;
    document.getElementById('water-overlay').style.opacity=String(0.07+deathAnim.turbulence*0.25);

    if(p>=1){ deathAnim.phase=3; deathAnim.t=0; deathAnim.timeScale=1.0; }
  }

  // ────────────────────────────────────────────────────
  // PHASE 3 — DESCENT INTO THE ABYSS (0..2.2s)
  // Shark carries diver downward and recedes into darkness
  // ────────────────────────────────────────────────────
  else if(deathAnim.phase===3){
    var p=Math.min(t/2.2,1);

    // Shark swims deep and away with natural body motion
    sharkRoot.position.z=THREE.MathUtils.lerp(sharkRoot.position.z, 28, 0.025);
    sharkRoot.position.y=THREE.MathUtils.lerp(sharkRoot.position.y, sharkRoot.position.y-0.015, 0.5);
    sharkRoot.rotation.z=THREE.MathUtils.lerp(sharkRoot.rotation.z, 0, 0.04);
    sharkRoot.rotation.y=THREE.MathUtils.lerp(sharkRoot.rotation.y, 0, 0.03);

    // Natural body undulation — settling swim
    for(var i=1;i<sharkSegs.length;i++){
      var wave=Math.sin(rt*3.5-i*0.5)*0.14;
      sharkSegs[i].rotation.y=THREE.MathUtils.lerp(sharkSegs[i].rotation.y, wave, 0.08);
    }

    // Camera slowly pulls back more — wide long shot
    deathAnim.camAngle+=dt*0.2;
    deathAnim.camRadius=THREE.MathUtils.lerp(deathAnim.camRadius, 22, 0.02);
    deathAnim.camHeight=THREE.MathUtils.lerp(deathAnim.camHeight, 8, 0.02);
    var focus2=new THREE.Vector3(
      THREE.MathUtils.lerp(camera.position.x, sharkRoot.position.x, 0.02),
      THREE.MathUtils.lerp(camera.position.y-deathAnim.camHeight, sharkRoot.position.y, 0.02),
      sharkRoot.position.z-6
    );
    camera.position.x=focus2.x+Math.sin(deathAnim.camAngle)*deathAnim.camRadius;
    camera.position.z=focus2.z+Math.cos(deathAnim.camAngle)*deathAnim.camRadius;
    camera.position.y=THREE.MathUtils.lerp(camera.position.y, sharkRoot.position.y+deathAnim.camHeight, 0.04);
    camera.lookAt(new THREE.Vector3(sharkRoot.position.x, sharkRoot.position.y, sharkRoot.position.z-2));

    // Blood disperses slowly
    document.getElementById('blood-overlay').style.opacity=String(Math.max(0,0.1-p*0.1));
    // Water calms
    document.getElementById('water-overlay').style.opacity=String(Math.max(0.07, 0.32-p*0.25));
    // Blackout starts halfway through
    if(p>0.5){
      var bl=document.getElementById('death-blackout');
      if(bl) bl.style.opacity=String(easeInOut((p-0.5)/0.5));
    }

    if(p>=1){ deathAnim.phase=4; deathAnim.t=0; }
  }

  // ────────────────────────────────────────────────────
  // PHASE 4 — BLACKOUT HOLD then MENU
  // ────────────────────────────────────────────────────
  else if(deathAnim.phase===4){
    if(t>=0.6){
      deathAnim.active=false;
      // Reset overlays
      document.getElementById('blood-overlay').style.opacity='0';
      document.getElementById('distort-overlay').style.opacity='0';
      document.getElementById('water-overlay').style.opacity='0.07';
      player.scale.setScalar(1);
      player.rotation.set(0,0,0);
      if(jaw) jaw.rotation.x=0;
      sharkRoot.rotation.set(0,Math.PI,0);
      // Show menu
      document.getElementById('record-display').textContent=highScore+' m';
      document.getElementById('ms-record').textContent=highScore;
      document.getElementById('ms-deaths').textContent=deaths;
      document.getElementById('menu').style.display='flex';
      document.getElementById('menu-title').innerHTML='YOU WERE<br>HUNTED';
      document.getElementById('menu-sub').textContent=deathAnim.reason;
      document.getElementById('menu-death-msg').textContent='▸ '+Math.floor(score)+'m  |  '+formatTime(surviveTime)+'  |  Level '+currentLevel+'  |  Combo x'+combo;
      document.getElementById('start-btn').textContent='▶ DIVE AGAIN';
      var bl=document.getElementById('death-blackout');
      if(bl){bl.style.transition='opacity 1.0s ease';bl.style.opacity='0';}
    }
  }

  // ── Update all particles each frame ─────────────────
  for(var i=deathAnim.bloodParticles.length-1;i>=0;i--){
    var bp=deathAnim.bloodParticles[i];
    bp.mesh.position.add(bp.vel);
    bp.vel.multiplyScalar(0.965); // water drag
    bp.vel.y-=0.0002;             // very slight buoyancy (negative = rising blood)
    // Blood blobs grow then fade
    if(bp.grow>0){
      bp.r+=bp.grow*deathAnim.timeScale;
      bp.grow*=0.96;
      bp.mesh.scale.setScalar(bp.r/(bp.mesh.geometry.parameters.radius||0.1));
    }
    bp.life-=bp.decay*deathAnim.timeScale;
    bp.mesh.material.opacity=Math.max(0, bp.life*0.85);
    if(bp.life<=0){scene.remove(bp.mesh);deathAnim.bloodParticles.splice(i,1);}
  }
  for(var i=deathAnim.debrisParticles.length-1;i>=0;i--){
    var dp=deathAnim.debrisParticles[i];
    dp.mesh.position.add(dp.vel);
    dp.vel.y-=0.0008; // sinks
    dp.vel.multiplyScalar(0.97);
    dp.mesh.rotation.x+=dp.spin.x;
    dp.mesh.rotation.y+=dp.spin.y;
    dp.mesh.rotation.z+=dp.spin.z;
    dp.life-=dp.decay;
    if(dp.life<=0){scene.remove(dp.mesh);deathAnim.debrisParticles.splice(i,1);}
  }
}

function applyPickup(type){
  var def=PUDEFS[type];activePowerup={type:type,timeLeft:def.duration};sfxPickup(def.good?type:'curse');
  var el=document.getElementById('pickup-notif');el.textContent=def.icon+' '+def.label;el.style.color=def.color;
  el.style.opacity='1';el.style.transform='translateX(-50%) scale(1.15)';
  setTimeout(function(){el.style.opacity='0';el.style.transform='translateX(-50%) scale(1)';},1800);
  document.getElementById('pu-wrap').style.display='block';document.getElementById('pu-slot').style.borderColor=def.color;document.getElementById('pu-icon').textContent=def.icon;
  shieldActive=false;inkActive=false;sonarActive=false;reverseActive=false;slowActive=false;boostActive=false;
  var bubble=player.getObjectByName('shield_bubble');
  if(type==='boost')boostActive=true;
  if(type==='shield'){shieldActive=true;if(bubble)bubble.material.opacity=0.15;document.getElementById('shield-visual').style.opacity='1';}
  if(type==='sonar')sonarActive=true;
  if(type==='slow'){slowActive=true;shakeAmount=0.3;}
  if(type==='reverse'){reverseActive=true;shakeAmount=0.5;}
  if(type==='ink'){inkActive=true;document.getElementById('ink-overlay').style.opacity='1';}
}

function addCombo(){combo++;comboTimer=3;sfxCombo(combo);if(combo>1){document.getElementById('combo-display').style.opacity='1';document.getElementById('combo-number').textContent='x'+combo;}}
function resetCombo(){combo=0;document.getElementById('combo-display').style.opacity='0';}

function animateShark(t){
  for(var i=0;i<sharkSegs.length;i++){if(i===0)continue;sharkSegs[i].rotation.y=Math.sin(t*3.5-i*0.5)*0.14;}
  sharkRoot.rotation.z=Math.sin(t*1.5)*0.06;
}

function loop(){
  requestAnimationFrame(loop);var dt=Math.min(clock.getDelta(),0.05);var t=clock.elapsedTime;

  // ── DEATH ANIMATION ──────────────────────────────────
  if(deathAnim.active){
    updateDeathAnim(dt);
    updateCam();renderer.render(scene,camera);return;
  }

  if(!gameActive){
    player.position.y=Math.sin(t)*0.25;player.rotation.z=Math.sin(t*0.6)*0.1;
    sharkRoot.position.z=10+Math.sin(t*0.5)*2;sharkRoot.position.x=Math.sin(t*0.3)*2;
    animateShark(t);camTarget.set(0,0,5);updateCam();renderer.render(scene,camera);return;
  }
  score+=speed;speed+=ACC;
  document.getElementById('score-display').textContent=Math.floor(score)+' m';
  document.getElementById('record-display').textContent=Math.max(highScore,Math.floor(score))+' m';
  if(score>highScore){highScore=Math.floor(score);localStorage.setItem('absHigh',highScore);}
  var L=LEVELS[currentLevel-1];
  if(score>=L.nextAt&&currentLevel<LEVELS.length){currentLevel++;applyTheme(currentLevel);showBanner(currentLevel);sharkThreat=Math.min(0.9,sharkThreat+0.1);sfxLevel();setMusicLevel(currentLevel);}
  if(activePowerup){
    activePowerup.timeLeft-=dt;document.getElementById('pu-timer').textContent=activePowerup.timeLeft.toFixed(1)+'s';
    if(activePowerup.timeLeft<=0){
      activePowerup=null;shieldActive=false;inkActive=false;sonarActive=false;reverseActive=false;slowActive=false;boostActive=false;
      document.getElementById('pu-wrap').style.display='none';document.getElementById('ink-overlay').style.opacity='0';document.getElementById('shield-visual').style.opacity='0';
      var b=player.getObjectByName('shield_bubble');if(b)b.material.opacity=0;
    }
  }
  if(comboTimer>0){comboTimer-=dt;if(comboTimer<=0)resetCombo();}
  var spd=boostActive?0.30:slowActive?0.06:keys['Shift']?0.22:0.14;
  var flip=reverseActive?-1:1;var dx=0,dy=0;
  if(keys['a']||keys['ArrowLeft'])dx-=spd*flip;if(keys['d']||keys['ArrowRight'])dx+=spd*flip;
  if(keys['w']||keys['ArrowUp'])dy+=spd*flip;if(keys['s']||keys['ArrowDown'])dy-=spd*flip;
  if(dx!==0||dy!==0) sfxKick(keys['Shift']);
  player.position.x=THREE.MathUtils.clamp(player.position.x+dx,-BNDX,BNDX);
  player.position.y=THREE.MathUtils.clamp(player.position.y+dy,-BNDY,BNDY);
  player.position.y+=Math.sin(Date.now()*0.0015)*0.008;
  player.rotation.z=THREE.MathUtils.lerp(player.rotation.z,-dx*2.5,0.12);
  player.rotation.x=THREE.MathUtils.lerp(player.rotation.x,-dy*2.0,0.12);
  var kf=keys['Shift']?20:13;
  if(legL)legL.rotation.x=Math.PI/2+Math.sin(t*kf)*0.5;if(legR)legR.rotation.x=Math.PI/2+Math.sin(t*kf+Math.PI)*0.5;
  var bubble=player.getObjectByName('shield_bubble');
  if(bubble){bubble.material.opacity=shieldActive?(0.1+Math.sin(t*4)*0.05):0;if(shieldActive)bubble.rotation.y+=0.02;}
  var CL=LEVELS[currentLevel-1];
  sharkRoot.position.x=THREE.MathUtils.lerp(sharkRoot.position.x,player.position.x,CL.sharkSpd);
  sharkRoot.position.y=THREE.MathUtils.lerp(sharkRoot.position.y,player.position.y-1.5,CL.sharkSpd*0.8);
  var tgtZ=(reverseActive||slowActive)?3.5:5.5+Math.sin(t*1.4)*0.7;
  sharkRoot.position.z=THREE.MathUtils.lerp(sharkRoot.position.z,tgtZ,0.06);
  animateShark(t);
  var distS=player.position.distanceTo(sharkRoot.position);
  sharkThreat=THREE.MathUtils.lerp(sharkThreat,1-Math.min(distS/15,1),0.03);
  sharkThreat=Math.max(0,Math.min(1,sharkThreat));
  _sharkThreatRef=sharkThreat;
  document.getElementById('threat-fill').style.height=(sharkThreat*100)+'%';
  if(distS<2.2){
    if(shieldActive){shieldActive=false;if(activePowerup&&activePowerup.type==='shield')activePowerup.timeLeft=0;document.getElementById('shield-visual').style.opacity='0';if(bubble)bubble.material.opacity=0;shakeAmount=0.9;sfxPickup('curse');}
    else{gameOver('The shark got you.');return;}
  }
  for(var i=0;i<tunnelSegs.length;i++)tunnelSegs[i].position.z+=speed;
  if(tunnelSegs.length>0&&tunnelSegs[0].position.z>80){
    var old=tunnelSegs.shift();old.position.z=tunnelSegs[tunnelSegs.length-1].position.z-SEG_LEN;tunnelSegs.push(old);buildObs(old.position.z);spawnPickup(old.position.z);
  }
  for(var i=obstacles.length-1;i>=0;i--){
    var o=obstacles[i];o.position.z+=speed;
    if(o.userData.spins){o.rotation.x+=0.012;o.rotation.y+=0.016;}
    if(o.userData.sway)o.rotation.z=Math.sin(t*2+o.userData.origX)*0.12;
    if(o.material&&o.material.emissive)o.material.emissiveIntensity=sonarActive?(0.35+Math.sin(t*8)*0.2):0;
    var dist=player.position.distanceTo(o.position);
    if(dist<o.userData.hitR){
      if(shieldActive){shieldActive=false;if(activePowerup&&activePowerup.type==='shield')activePowerup.timeLeft=0;document.getElementById('shield-visual').style.opacity='0';if(bubble)bubble.material.opacity=0;shakeAmount=0.9;sfxPickup('curse');scene.remove(o);obstacles.splice(i,1);}
      else{gameOver('Tangled in '+o.userData.type+'. The shark finished the job.');return;}
    }else if(dist<o.userData.hitR*2.4&&dist>o.userData.hitR*1.7){if(!o.userData.nearMissed){o.userData.nearMissed=true;addCombo();sfxNear();}}
    else if(dist>o.userData.hitR*3){o.userData.nearMissed=false;}
    if(o.position.z>38){scene.remove(o);obstacles.splice(i,1);}
  }
  for(var i=pickups.length-1;i>=0;i--){
    var p=pickups[i];p.position.z+=speed;p.rotation.y+=0.03;p.rotation.x+=0.01;p.position.y+=Math.sin(t*2+i)*0.004;
    if(player.position.distanceTo(p.position)<1.5){applyPickup(p.userData.type);scene.remove(p);pickups.splice(i,1);shakeAmount=0.2;continue;}
    if(p.position.z>38){scene.remove(p);pickups.splice(i,1);}
  }
  var pp=particles.geometry.attributes.position;
  for(var i=0;i<pp.count;i++){pp.array[i*3+2]+=speed*0.6;if(pp.array[i*3+2]>60)pp.array[i*3+2]=-240;}
  pp.needsUpdate=true;
  var cx=player.position.x*0.5+sharkRoot.position.x*0.5;var cy=player.position.y*0.5+sharkRoot.position.y*0.5;var cz=player.position.z*0.5+sharkRoot.position.z*0.5;
  camTarget.lerp(new THREE.Vector3(cx,cy,cz),0.06);updateCam();
  if(shakeAmount>0.01){camera.position.x+=(Math.random()-0.5)*shakeAmount;camera.position.y+=(Math.random()-0.5)*shakeAmount*0.4;shakeAmount*=0.84;}
  document.getElementById('blood-overlay').style.opacity=shakeAmount>0.3?'0.4':'0';
  document.getElementById('depth-fill').style.height=Math.min(100,(score/2200)*100)+'%';
  // Survival timer
  surviveTime=(Date.now()-surviveStart)/1000;
  document.getElementById('time-display').textContent=formatTime(surviveTime);
  // Depth milestones
  checkMilestone(Math.floor(score));
  // Shark distortion
  updateDistortion(sharkThreat);
  // Speed lines
  drawSpeedLines(keys['Shift']||boostActive, sharkThreat);
  renderer.render(scene,camera);
}


// ════════════════════════════════════════════════
//  CINEMATIC SPLASH SCREEN
// ════════════════════════════════════════════════
(function(){
  var splash = document.getElementById('cinematic-splash');
  var sc = document.getElementById('splash-canvas');
  var ctx = sc.getContext('2d');
  var W,H, particles=[], done=false;

  function resize(){ W=sc.width=window.innerWidth; H=sc.height=window.innerHeight; }
  resize(); window.addEventListener('resize',resize);

  // Spawn caustic/particle field
  for(var i=0;i<180;i++) particles.push({
    x:Math.random(),y:Math.random()+1,
    vx:(Math.random()-.5)*0.0003,
    vy:-(0.0002+Math.random()*0.0004),
    r:Math.random()*1.8+0.3,
    op:Math.random()*0.5+0.1,
    col:Math.random()<0.4?'80,180,255':'120,220,200'
  });

  // Fade in title after 0.4s
  setTimeout(function(){
    document.getElementById('splash-title').classList.add('visible');
    document.getElementById('splash-tagline').classList.add('visible');
  }, 400);
  setTimeout(function(){
    document.getElementById('splash-enter').classList.add('visible');
  }, 1600);

  function draw(){
    if(done) return;
    ctx.clearRect(0,0,W,H);
    // Deep water gradient background
    var gr=ctx.createLinearGradient(0,0,0,H);
    gr.addColorStop(0,'#000810');gr.addColorStop(1,'#000004');
    ctx.fillStyle=gr; ctx.fillRect(0,0,W,H);
    // Slow caustic shimmer lines
    var t=Date.now()*0.0003;
    for(var i=0;i<6;i++){
      ctx.beginPath();
      var y0=H*(0.15+i*0.13+Math.sin(t*0.7+i)*0.04);
      ctx.moveTo(0,y0);
      for(var x=0;x<W;x+=8){
        ctx.lineTo(x, y0+Math.sin(x*0.018+t+i)*12+Math.sin(x*0.008-t*1.3+i)*7);
      }
      ctx.strokeStyle='rgba(60,130,200,'+(0.015+Math.sin(t+i)*0.01)+')';
      ctx.lineWidth=1; ctx.stroke();
    }
    // Particles drifting upward
    particles.forEach(function(p){
      p.x+=p.vx; p.y+=p.vy;
      if(p.y<-0.05){p.y=1.05;p.x=Math.random();}
      ctx.beginPath();
      ctx.arc(p.x*W,p.y*H,p.r,0,Math.PI*2);
      ctx.fillStyle='rgba('+p.col+','+p.op+')';
      ctx.fill();
    });
    requestAnimationFrame(draw);
  }
  draw();

  function dismiss(){
    if(done) return; done=true;
    splash.style.transition='opacity 0.9s ease';
    splash.style.opacity='0';
    setTimeout(function(){ splash.style.display='none'; },950);
  }
  window.addEventListener('keydown',function(e){ if(e.key!=='F5'&&e.key!=='F12') dismiss(); },{once:true});
  splash.addEventListener('click', dismiss, {once:true});
})();

// ════════════════════════════════════════════════
//  BIOLUMINESCENT PARTICLES
// ════════════════════════════════════════════════
var bioCanvas = document.getElementById('bio-canvas');
var bioCtx = bioCanvas.getContext('2d');
var bioParts = [];
var BIO_COLORS = [
  '0,220,180','0,180,255','80,255,200',
  '160,100,255','255,180,60','0,255,150'
];
function resizeBio(){
  bioCanvas.width=window.innerWidth;
  bioCanvas.height=window.innerHeight;
}
resizeBio();
window.addEventListener('resize',resizeBio);

function spawnBioPart(){
  var side = Math.random()<0.5?-1:1;
  bioParts.push({
    x: 0.5 + side*(0.35+Math.random()*0.45),
    y: Math.random(),
    vx: (Math.random()-0.5)*0.0008,
    vy: (Math.random()-0.5)*0.0006,
    r: Math.random()*3+1,
    life:1, decay:0.002+Math.random()*0.003,
    col: BIO_COLORS[Math.floor(Math.random()*BIO_COLORS.length)],
    pulse: Math.random()*Math.PI*2
  });
}

function drawBio(){
  requestAnimationFrame(drawBio);
  if(!gameActive){ bioCtx.clearRect(0,0,bioCanvas.width,bioCanvas.height); return; }
  bioCtx.clearRect(0,0,bioCanvas.width,bioCanvas.height);
  var t=Date.now()*0.002;
  // Spawn
  if(Math.random()<0.06) spawnBioPart();

  bioParts = bioParts.filter(function(p){
    p.x+=p.vx; p.y+=p.vy; p.life-=p.decay;
    var op = p.life*(0.55+Math.sin(t+p.pulse)*0.25);
    if(op<=0) return false;
    var W=bioCanvas.width,H=bioCanvas.height;
    // Glow
    var grd=bioCtx.createRadialGradient(p.x*W,p.y*H,0,p.x*W,p.y*H,p.r*5);
    grd.addColorStop(0,'rgba('+p.col+','+op+')');
    grd.addColorStop(1,'rgba('+p.col+',0)');
    bioCtx.beginPath();
    bioCtx.arc(p.x*W,p.y*H,p.r*5,0,Math.PI*2);
    bioCtx.fillStyle=grd; bioCtx.fill();
    // Core dot
    bioCtx.beginPath();
    bioCtx.arc(p.x*W,p.y*H,p.r,0,Math.PI*2);
    bioCtx.fillStyle='rgba('+p.col+','+(op*0.9)+')';
    bioCtx.fill();
    return p.life>0;
  });
}
drawBio();

// ════════════════════════════════════════════════
//  SPEED LINES
// ════════════════════════════════════════════════
var speedCanvas = document.getElementById('speed-canvas');
var sCtx = speedCanvas.getContext('2d');
var speedLines = [];
function resizeSpeed(){
  speedCanvas.width=window.innerWidth;
  speedCanvas.height=window.innerHeight;
}
resizeSpeed();
window.addEventListener('resize',resizeSpeed);

function initSpeedLines(){
  speedLines=[];
  var W=speedCanvas.width, H=speedCanvas.height;
  for(var i=0;i<60;i++){
    var angle=Math.random()*Math.PI*2;
    var dist=80+Math.random()*Math.min(W,H)*0.45;
    speedLines.push({
      angle:angle, dist:dist,
      len:30+Math.random()*80,
      op:Math.random()*0.5+0.2,
      speed:4+Math.random()*8
    });
  }
}
initSpeedLines();

var _speedLinesActive=false;
function drawSpeedLines(isSprinting,threat){
  var W=speedCanvas.width, H=speedCanvas.height;
  var cx=W/2, cy=H/2;
  var intensity = isSprinting?1.0:0;
  var slEl = document.getElementById('speed-lines');
  slEl.style.opacity = intensity>0?intensity:0;
  if(intensity<=0){sCtx.clearRect(0,0,W,H);return;}
  sCtx.clearRect(0,0,W,H);
  speedLines.forEach(function(l){
    l.dist -= l.speed*intensity;
    if(l.dist<30){l.dist=Math.min(W,H)*0.5+Math.random()*100;l.len=30+Math.random()*80;}
    var x0=cx+Math.cos(l.angle)*l.dist;
    var y0=cy+Math.sin(l.angle)*l.dist;
    var x1=cx+Math.cos(l.angle)*(l.dist+l.len);
    var y1=cy+Math.sin(l.angle)*(l.dist+l.len);
    var grd=sCtx.createLinearGradient(x0,y0,x1,y1);
    grd.addColorStop(0,'rgba(160,210,255,0)');
    grd.addColorStop(0.5,'rgba(160,210,255,'+(l.op*intensity)+')');
    grd.addColorStop(1,'rgba(160,210,255,0)');
    sCtx.beginPath();sCtx.moveTo(x0,y0);sCtx.lineTo(x1,y1);
    sCtx.strokeStyle=grd;sCtx.lineWidth=1;sCtx.stroke();
  });
}

// ════════════════════════════════════════════════
//  SHARK DISTORTION
// ════════════════════════════════════════════════
function updateDistortion(threat){
  var el = document.getElementById('distort-overlay');
  if(threat > 0.55){
    var intensity = (threat-0.55)/0.45; // 0..1
    var blur = intensity*2.2;
    var hue = intensity*-18;
    el.style.opacity = '1';
    el.style.backdropFilter='blur('+blur.toFixed(1)+'px) hue-rotate('+hue.toFixed(0)+'deg) saturate('+(1+intensity*0.5)+')';
    el.style.webkitBackdropFilter=el.style.backdropFilter;
    // Radial vignette tint
    el.style.background='radial-gradient(ellipse at center,transparent 30%,rgba('+(Math.floor(intensity*40))+',0,0,'+(intensity*0.18)+') 100%)';
  } else {
    el.style.opacity='0';
    el.style.backdropFilter='none';
    el.style.background='none';
  }
}

// ════════════════════════════════════════════════
//  DEPTH MILESTONES
// ════════════════════════════════════════════════
var MILESTONES = [
  {depth:100, text:'PRESSURE INCREASING'},
  {depth:300, text:'RADIO SIGNAL LOST'},
  {depth:500, text:'NO LIGHT REACHES HERE'},
  {depth:700, text:'THE KELP CLOSES IN'},
  {depth:1000,text:'SOMETHING IS DOWN HERE'},
  {depth:1300,text:'WRECKAGE. SILENCE.'},
  {depth:1600,text:'YOUR TANK IS RUNNING LOW'},
  {depth:2000,text:'YOU WERE WARNED'},
  {depth:2200,text:'WELCOME TO THE ABYSS'},
];
var _nextMilestone=0;
var _milestoneTimer=null;

function resetMilestones(){ _nextMilestone=0; }

function checkMilestone(depth){
  if(_nextMilestone>=MILESTONES.length) return;
  var m=MILESTONES[_nextMilestone];
  if(depth>=m.depth){
    _nextMilestone++;
    var popup=document.getElementById('milestone-popup');
    document.getElementById('milestone-depth').textContent=m.depth+'m';
    document.getElementById('milestone-text').textContent=m.text;
    popup.classList.add('show');
    if(_milestoneTimer) clearTimeout(_milestoneTimer);
    _milestoneTimer=setTimeout(function(){popup.classList.remove('show');},3200);
  }
}

// ════════════════════════════════════════════════
//  SURVIVAL TIMER
// ════════════════════════════════════════════════
var surviveTime=0;
var surviveStart=0;

function formatTime(secs){
  var m=Math.floor(secs/60);
  var s=Math.floor(secs%60);
  return m+':'+(s<10?'0':'')+s;
}

function resetTimer(){ surviveTime=0; surviveStart=Date.now(); }

init();