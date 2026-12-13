window.onerror = function(msg, src, line) {
  const sb = document.getElementById('statusBar');
  if (sb) sb.textContent = '[JS Error L' + line + '] ' + msg;
};
const APP_VERSION = 'v69.0';

function startAmbientBGMAndSFX(audioCtx, destNode) {
  const toggle = document.getElementById("bgmToggle");
  if (toggle && !toggle.checked) return { playWhoosh: () => {}, stop: () => {} };
  try {
    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.055; // Subtle 5.5% background bed so voice stays 100% clear
    masterGain.connect(destNode);

    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 340;

    osc1.type = "sine";
    osc1.frequency.value = 110; // Warm A2 drone
    osc2.type = "triangle";
    osc2.frequency.value = 164.81; // E3 fifth harmony

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(masterGain);
    osc1.start();
    osc2.start();

    const playWhoosh = () => {
      try {
        const sfxOsc = audioCtx.createOscillator();
        const sfxGain = audioCtx.createGain();
        sfxOsc.type = "sine";
        const now = audioCtx.currentTime;
        sfxOsc.frequency.setValueAtTime(220, now);
        sfxOsc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
        sfxGain.gain.setValueAtTime(0.06, now);
        sfxGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        sfxOsc.connect(sfxGain);
        sfxGain.connect(destNode);
        sfxOsc.start(now);
        sfxOsc.stop(now + 0.17);
      } catch {}
    };

    return {
      playWhoosh,
      stop: () => {
        try { osc1.stop(); osc2.stop(); } catch {}
      }
    };
  } catch {
    return { playWhoosh: () => {}, stop: () => {} };
  }
}

const canvas = document.getElementById('stageCanvas');
const ctx = canvas.getContext('2d');
const canvasWrap = document.getElementById('canvasWrap');
const apiKeyInput = document.getElementById('apiKeyInput');
const sarvamKeyInput = document.getElementById('sarvamKeyInput');
const topicInput = document.getElementById('topicInput');
const formatSelect = document.getElementById('formatSelect');
const episodeModeSelect = document.getElementById('episodeModeSelect');
const toneSelect = document.getElementById('toneSelect');
const voiceEngineSelect = document.getElementById('voiceEngineSelect');
const scriptEditor = document.getElementById('scriptEditor');
const statusBar = document.getElementById('statusBar');
const downloadLink = document.getElementById('downloadLink');

const VALID_LOCATIONS = ['room', 'cafe', 'college', 'office', 'park', 'street', 'hospital', 'gym', 'club', 'hotel', 'lab'];
const FEMALE_ROLES = ['mom', 'bhabhi', 'gf', 'gf2', 'sister'];
const INTERNAL_PUNCH_LABELS = /^(act\s*\d+|scene\s*\d+|intro|outro|climax|grand\s*finale|setup|twist|ending|the\s*end|fin|part\s*\d+|hook)$/i;

const randomTopics = [
  "Grandfather Paradox kya hota hai — agar koi past mein jaakar apne dada ji ko rok de toh kya hoga?",
  "Office mein Naya Topic karte waqt peeche khud boss khada tha",
  "Black Hole ke andar samay (time) dheema kyun ho jaata hai?",
  "Cafe date par bill aaya 5000 aur dost ne bola mera wallet ghar reh gaya",
  "Middle class ghar mein jab papa ko bina bataye naya phone kharid lo",
  "Exam se ek raat pehle dost bolta hai bhai maine toh kuch nahi padha aur top kar jaata hai"
];
const rndBtn = document.getElementById("randomTopicBtn");
if (rndBtn) {
  rndBtn.onclick = () => {
    const pick = randomTopics[Math.floor(Math.random() * randomTopics.length)];
    topicInput.value = pick;
    setStatus("🎲 Viral topic loaded! Click Action to shoot.");
  };
}

if (toneSelect) {
  const savedTone = localStorage.getItem('st_selected_tone');
  if (savedTone) toneSelect.value = savedTone;
  toneSelect.addEventListener('change', () => localStorage.setItem('st_selected_tone', toneSelect.value));
}
apiKeyInput.value = localStorage.getItem('gemini_api_key') || '';
apiKeyInput.addEventListener('input', () => {
  localStorage.setItem('gemini_api_key', apiKeyInput.value.trim());
});

if (sarvamKeyInput) {
  sarvamKeyInput.value = localStorage.getItem('sarvam_api_key') || '';
  sarvamKeyInput.addEventListener('input', () => {
    localStorage.setItem('sarvam_api_key', sarvamKeyInput.value.trim());
  });
}

// =========================================================================
// DUAL INPUT MODE: TOPIC MODE (AI) vs CUSTOM SCRIPT MODE (USER SCRIPT)
// =========================================================================
let inputMode = "topic";
const modeTopicBtn = document.getElementById("modeTopicBtn");
const modeCustomScriptBtn = document.getElementById("modeCustomScriptBtn");
const topicInputWrap = document.getElementById("topicInputWrap");
const customScriptWrap = document.getElementById("customScriptWrap");
const customScriptInput = document.getElementById("customScriptInput");
const fillSampleCustomBtn = document.getElementById("fillSampleCustomBtn");

function setInputMode(mode) {
  inputMode = mode;
  if (mode === "custom") {
    modeCustomScriptBtn.className = "btn primary";
    modeTopicBtn.className = "btn secondary";
    customScriptWrap.classList.remove("hidden");
    topicInputWrap.classList.add("hidden");
    setStatus("📝 Custom Script Mode active! Apni script paste karke Action dabao.");
  } else {
    modeTopicBtn.className = "btn primary";
    modeCustomScriptBtn.className = "btn secondary";
    topicInputWrap.classList.remove("hidden");
    customScriptWrap.classList.add("hidden");
    setStatus("💡 Topic Mode active! Topic likho ya Random Viral Topic chuno.");
  }
}

if (modeTopicBtn) modeTopicBtn.onclick = () => setInputMode("topic");
if (modeCustomScriptBtn) modeCustomScriptBtn.onclick = () => setInputMode("custom");

if (fillSampleCustomBtn) {
  fillSampleCustomBtn.onclick = () => {
    customScriptInput.value = [
      "Hero: Bhai soch agar tu time machine banakar past mein jaaye aur apne hi dada ji ki shaadi rok de!",
      "Bro: Toh phir mere papa paida hi nahi honge, aur agar papa nahi honge toh main time machine kaise banaunga?",
      "Hero: Exactly! Isi dimaag ghumane wale loop ko science mein Grandfather Paradox kehte hain!"
    ].join("\n");
    setStatus("✨ Sample Custom Script loaded! Ab Action dabao.");
  };
}

function mapSpeakerLabelToRole(rawName, fallbackIdx = 0) {
  const n = (rawName || "").toLowerCase().trim();
  if (/^(gf2|girlfriend2|second\s*gf)$/.test(n)) return "gf2";
  if (/^(gf|girlfriend|crush|ladki|baby|jaan|riya|priya|ananya|neha)$/.test(n)) return "gf";
  if (/^(sister|behen|didi|sis)$/.test(n)) return "sister";
  if (/^(bhabhi)$/.test(n)) return "bhabhi";
  if (/^(mom|mummy|maa|mother|aunty)$/.test(n)) return "mom";
  if (/^(bro|dost|friend|yaar|rahul|rohit|aman)$/.test(n)) return "bro";
  if (/^(boss|villain|sir|teacher|doctor|uncle|papa|dad|inspector|police)$/.test(n)) return "villain";
  if (/^(npc|chaiwala|waiter|shopkeeper|guard|scientist)$/.test(n)) return "npc";
  if (/^(hero|main|me|boy|guy)$/.test(n)) return "hero";
  return fallbackIdx % 2 === 0 ? "hero" : "bro";
}

function stripRepetitiveBhai(str, idx) {
  if (!str) return str;
  // Allow "bhai" ONLY twice in the entire video (e.g. Scene 1 and Scene 25)
  if (idx === 0 || idx === 24) return str;
  return str
    // Remove at start of sentence
    .replace(/^(haan\s+bhai|achha\s+bhai|toh\s+bhai|par\s+bhai|lekin\s+bhai|arey\s+bhai|sun\s+bhai|oh\s+bhai|wah\s+bhai|done\s+bhai|chalo\s+bhai|bhai\s+jaan|bhai)[,\s!?-]+/gi, "")
    .replace(/^(हाँ\s+भाई|अच्छा\s+भाई|तो\s+भाई|पर\s+भाई|लेकिन\s+भाई|अरे\s+भाई|सुन\s+भाई|ओह\s+भाई|वाह\s+भाई|डन\s+भाई|चलो\s+भाई|भाई)[,\s!?-]+/gu, "")
    // Remove in middle after words (e.g. "मतलब भाई", "लेकिन भाई", "बिल्कुल भाई", "सही कहा भाई")
    .replace(/\b(bilkul|exactly|sahi\s+kaha|matlab|lekin|par|toh|dekho|socho|arre|arey|haan|kyunki|tab\s+toh|phir\s+toh)\s+bhai\b[,!]?/gi, "$1")
    .replace(/(बिल्कुल|एक्जैक्टली|एक्जैक्ट|सही कहा|मतलब|लेकिन|पर|तो|देखो|सोच|अरे|हां|हाँ|क्योंकि|तब तो|फिर तो)\s+भाई[,!]?/gu, "$1")
    // Remove standalone ", bhai" or " bhai?" / " bhai!" anywhere
    .replace(/[,\s]+\bbhai\b(?=[\s,?.!]|$)/gi, "")
    .replace(/[,\s]+भाई(?=[\s,?.!।]|$)/gu, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[,\s.!?-]+/, "")
    .replace(/^./, c => c.toUpperCase())
    .trim();
}

const CHARACTER_PROFILES = {
  hero:    { gender: "M", label: "Hero",      entryRegex: null },
  bro:     { gender: "M", label: "Dost",      entryRegex: /\b(dost|bro|rahul|rohit)\b.*\b(aa\s*gaya|aa\s*raha|entry|saamne)\b/ },
  villain: { gender: "M", label: "Boss/Papa", entryRegex: /\b(papa|dad|boss|sir|police|inspector|uncle)\b.*\b(aa\s*gaye|aa\s*gaya|aa\s*rahe|khade|saamne|entry|pakad)\b|\b(aa\s*gaye|aa\s*gaya|aa\s*rahe)\s*(papa|dad|boss|police)\b/ },
  npc:     { gender: "M", label: "Stranger",  entryRegex: /\b(waiter|guard|doctor|scientist)\b.*\b(aa\s*gaya|aa\s*raha|saamne)\b/ },
  gf:      { gender: "F", label: "GF",        entryRegex: /\b(girlfriend|gf|anjali|riya|priya)\b.*\b(aa\s*gayi|aa\s*rahi|saamne|entry)\b/ },
  gf2:     { gender: "F", label: "GF2",       entryRegex: null },
  sister:  { gender: "F", label: "Sister",    entryRegex: /\b(behen|sister|didi)\b.*\b(aa\s*gayi|aa\s*rahi|saamne|entry)\b/ },
  mom:     { gender: "F", label: "Mummy",     entryRegex: /\b(mummy|mom|maa|aunty|belan)\b.*\b(aa\s*gayi|aa\s*gyi|aa\s*rahi|khadi|saamne|entry|darwaza|bulati|bula\s*rahi)\b|\b(aa\s*gayi|aa\s*rahi|saamne\s*khadi)\s*(mummy|mom|maa)\b/ },
  bhabhi:  { gender: "F", label: "Bhabhi",    entryRegex: /\b(bhabhi)\b.*\b(aa\s*gayi|aa\s*rahi|saamne)\b/ }
};

function repairSubtitleText(raw) {
  return String(raw || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\bM\s+(mummy|mom|maine|main|mujhe|mere|meri)\b/gi, "Main $1")
    .replace(/\bgng\b/gi, "gang")
    .replace(/\bpls\b/gi, "please")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function sanitizePunchText(p) {
  const raw = String(p || '').replace(/[\u201C\u201D"]/g, '').trim();
  if (!raw || INTERNAL_PUNCH_LABELS.test(raw)) return '';
  return raw.slice(0, 34);
}

function parseCustomUserScript(rawText) {
  const trimmed = (rawText || "").trim();
  if (!trimmed) throw new Error("Pehle apni script paste ya type karo!");

  if (trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("JSON script empty hai!");
    return parsed;
  }

  const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const fullStoryText = lines.join(" ");
  const detectedLoc = inferTopicLocation(fullStoryText) || "room";
  const activeCast = [];
  lines.forEach((line, idx) => {
    const m = line.match(/^([a-zA-Z0-9_\s]{1,18})\s*:\s*(.+)$/);
    const role = m ? mapSpeakerLabelToRole(m[1], idx) : (idx % 2 === 0 ? "hero" : "bro");
    if (!activeCast.includes(role) && activeCast.length < 4) activeCast.push(role);
  });
  if (activeCast.length < 2) activeCast.push(activeCast[0] === 'hero' ? 'bro' : 'hero');

  const scenes = [];
  lines.forEach((line, idx) => {
    let speaker = idx % 2 === 0 ? "hero" : "bro";
    let dialogue = line;

    const colonMatch = line.match(/^([a-zA-Z0-9_\s]{1,18})\s*:\s*(.+)$/);
    if (colonMatch) {
      speaker = mapSpeakerLabelToRole(colonMatch[1], idx);
      dialogue = colonMatch[2].trim();
    }

    const t = dialogue.toLowerCase();
    let emotion = "normal";
    let sfx = "none";
    let punch = "";
    if (/!|\?|kya|kaise|shock|omg|pagal|paradox/.test(t)) { emotion = "shocked"; sfx = idx > 0 ? "gasp" : "none"; }
    if (/saale|kamine|harami|gussa|maar|bhag|nikal|bsdk|chomu|fire|bakwas/.test(t)) { emotion = "angry"; sfx = "bonk"; }
    if (/haha|treat|bill|wallet|maza|chill|smart|exactly/.test(t)) { emotion = "smug"; }
    if (/sorry|dard|rona|cry|tension|darr|maaf/.test(t)) { emotion = "sweat"; }

    const reactions = {};
    activeCast.forEach((r) => {
      if (r === speaker) reactions[r] = emotion;
      else if (r === 'villain' && emotion === 'sweat') reactions[r] = 'angry';
      else if (emotion === 'angry') reactions[r] = 'sweat';
      else reactions[r] = 'normal';
    });

    const lineLoc = inferTopicLocation(dialogue) || detectedLoc;
    scenes.push({
      char: speaker,
      cast: [...activeCast],
      reactions,
      emotion,
      otherEmotion: emotion === "angry" ? "sweat" : "normal",
      gesture: emotion === "angry" ? "point" : (emotion === "smug" ? "crossed" : "explain"),
      shot: activeCast.length >= 3 ? "wide" : "normal",
      location: lineLoc,
      lighting: /raat|night|andhera|light off/.test(t) ? "night" : "pastel",
      punch,
      prop: /phone|mobile|upi|message|call/.test(t) ? "phone" : (/\b(ye lo chai|garam chai|ek cup chai|chai piyo|coffee piyo)\b/.test(t) ? "chai" : "none"),
      sfx,
      text: dialogue
    });
  });

  return scenes;
}

function parseEpisodeConfig() {
  const val = episodeModeSelect.value;
  if (val === 'single_300') return { totalParts: 1, targetLines: 54, isLongMovie: true, label: '5-Min Continuous Movie' };
  if (val === 'single_150') return { totalParts: 1, targetLines: 28, isLongMovie: true, label: '2.5-Min Continuous Drama' };
  if (val === '1_60') return { totalParts: 1, targetLines: 16, isLongMovie: false, label: '1 Minute (~60s)' };
  if (val === '1_45') return { totalParts: 1, targetLines: 12, isLongMovie: false, label: 'Single Short (~45s)' };
  const parts = parseInt(val, 10) || 1;
  return { totalParts: parts, targetLines: 14, isLongMovie: false, label: `${parts}-Part Episode` };
}

function setCrewState(role, state) {
  const roles = ['writer', 'director', 'light', 'sound', 'editor'];
  if (role === 'reset') {
    roles.forEach(r => {
      const el = document.getElementById(`crew-${r}`);
      if (el) el.className = 'crew-chip';
    });
    return;
  }
  const el = document.getElementById(`crew-${role}`);
  if (el) el.className = `crew-chip ${state}`;
}

function applyFormat() {
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  const fmt = formatSelect.value;
  if (fmt === '16:9') {
    canvas.width = 1280; canvas.height = 720;
    canvasWrap.style.aspectRatio = '16 / 9'; canvasWrap.style.maxWidth = '100%';
  } else if (fmt === '1:1') {
    canvas.width = 960; canvas.height = 960;
    canvasWrap.style.aspectRatio = '1 / 1'; canvasWrap.style.maxWidth = '380px';
  } else {
    canvas.width = 720; canvas.height = 1280;
    canvasWrap.style.aspectRatio = '9 / 16'; canvasWrap.style.maxWidth = '330px';
  }
}
formatSelect.addEventListener('change', applyFormat);
applyFormat();

const DEMO_SCRIPT = [
  { char: "bro", cast: ["hero", "bro"], reactions: { hero: "sweat", bro: "smug" }, emotion: "smug", otherEmotion: "sweat", gesture: "point", shot: "normal", location: "office", lighting: "pastel", punch: "Naya Topic", prop: "none", sfx: "none", text: "Bhai ye boss khud ko bahut bada tees maar khan samajhta hai, par ek number ka kanjoos hai!" },
  { char: "hero", cast: ["hero", "bro"], reactions: { hero: "smug", bro: "smug" }, emotion: "smug", otherEmotion: "smug", gesture: "explain", shot: "in", location: "office", lighting: "pastel", punch: "Full Attitude", prop: "none", sfx: "none", text: "Sahi bola bhai, agar aaj samne aa gaya na toh seedha uske muh par bol dunga!" },
  { char: "villain", cast: ["hero", "bro", "villain"], reactions: { hero: "sweat", bro: "shocked", villain: "angry" }, emotion: "angry", otherEmotion: "sweat", gesture: "point", shot: "wide", location: "office", lighting: "dramatic", punch: "Boss Entry!", prop: "none", sfx: "boom", text: "Achha beta! Chalo aaj mera muh samne hai, ab bol kya bolna chahta tha?" },
  { char: "hero", cast: ["hero", "bro", "villain"], reactions: { hero: "sweat", bro: "sweat", villain: "angry" }, emotion: "sweat", otherEmotion: "angry", gesture: "facepalm", shot: "wide", location: "office", lighting: "dramatic", punch: "Lag Gayi", prop: "none", sfx: "gasp", text: "S-Sorry sir! Hum toh aapki tareef kar rahe the ki aap kitne mehnati hain!" }
];
scriptEditor.value = JSON.stringify(DEMO_SCRIPT, null, 2);

function setStatus(msg) { statusBar.textContent = `[${APP_VERSION}] ${msg}`; }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const customMicBuffers = {};

const scriptCard = document.querySelector('.script-card');
const micPanel = document.createElement('div');
micPanel.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-top:6px;';
scriptCard.appendChild(micPanel);

let activeMediaRecorder = null;
let recordingSceneIdx = -1;

function renderMicControls() {
  micPanel.innerHTML = '<div style="font-size:0.74rem;color:#94a3b8;font-weight:700;margin-top:4px;">🎙️ Dubbing Booth: Apni Voice Record Karo (Optional)</div>';
  let scenes = [];
  try { scenes = JSON.parse(scriptEditor.value); } catch { return; }

  scenes.forEach((sc, idx) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;background:#0b0e14;padding:6px 8px;border-radius:8px;border:1px solid #262c3d;gap:6px;';
    const castCount = Array.isArray(sc.cast) ? sc.cast.length : 2;
    const label = document.createElement('span');
    label.style.cssText = 'font-size:0.71rem;color:#e2e8f0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
    label.textContent = `${idx + 1}. [${castCount}P • ${(sc.location || 'room').toUpperCase()} • ${(sc.char || 'hero').toUpperCase()}] ${sc.text}`;

    const btn = document.createElement('button');
    btn.className = 'btn tiny';
    btn.style.background = customMicBuffers[idx] ? '#10b981' : '#334155';
    btn.style.color = '#fff';
    btn.textContent = recordingSceneIdx === idx ? '⏹ Stop' : (customMicBuffers[idx] ? '✅ Re-rec' : '🎙️ Rec');

    btn.onclick = async () => {
      initAudio();
      if (recordingSceneIdx === idx && activeMediaRecorder) { activeMediaRecorder.stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks = [];
        activeMediaRecorder = new MediaRecorder(stream);
        recordingSceneIdx = idx;
        renderMicControls();
        setStatus(`🎙️ Dubbing Scene ${idx + 1}...`);
        activeMediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
        activeMediaRecorder.onstop = async () => {
          stream.getTracks().forEach(t => t.stop());
          const blob = new Blob(chunks, { type: 'audio/webm' });
          customMicBuffers[idx] = await audioCtx.decodeAudioData(await blob.arrayBuffer());
          recordingSceneIdx = -1;
          renderMicControls();
          setStatus(`✅ Scene ${idx + 1} voice saved!`);
        };
        activeMediaRecorder.start();
      } catch (err) { setStatus('Mic error: ' + err.message); }
    };
    row.appendChild(label); row.appendChild(btn); micPanel.appendChild(row);
  });
}

scriptEditor.addEventListener('change', () => { renderMicControls(); });
document.getElementById('loadDemoBtn').onclick = () => {
  scriptEditor.value = JSON.stringify(DEMO_SCRIPT, null, 2);
  renderMicControls();
  setStatus('Office Boss Entry + Per-Character Reactions Demo loaded!');
};

// =========================================================================
// WEB AUDIO ENGINE + BALANCED BGM + FOLEY SFX
// =========================================================================
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null, destNode = null, analyser = null, timeDomainArray = null, bgmGain = null, bgmInterval = null;
let isPlayingSequence = false;
let isSpeakingNow = false;
let smoothedMouth = 0;

function initAudio() {
  if (!audioCtx) {
    audioCtx = new AudioCtx();
    destNode = audioCtx.createMediaStreamDestination();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.45;
    timeDomainArray = new Uint8Array(analyser.fftSize);

    bgmGain = audioCtx.createGain();
    bgmGain.gain.value = 0.16;
    bgmGain.connect(audioCtx.destination);
    bgmGain.connect(destNode);
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function startAdaptiveBGM() {
  stopAdaptiveBGM();
  if (bgmGain && audioCtx) { try { bgmGain.gain.setValueAtTime(0.16, audioCtx.currentTime); } catch {} }
  const brightNotes = [261.63, 329.63, 392.00, 493.88, 220.00, 261.63, 329.63, 392.00];
  const suspenseNotes = [220.00, 246.94, 261.63, 246.94, 196.00, 220.00, 246.94, 164.81];
  let step = 0;
  bgmInterval = setInterval(() => {
    if (!audioCtx || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime;
    const isSuspense = currentScene.lighting === 'night' || currentScene.lighting === 'dramatic' || currentScene.location === 'lab';
    const scale = isSuspense ? suspenseNotes : brightNotes;
    const osc = audioCtx.createOscillator(), noteGain = audioCtx.createGain();
    osc.type = isSuspense ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(scale[step % scale.length], now);
    step++;
    noteGain.gain.setValueAtTime(0.001, now);
    noteGain.gain.linearRampToValueAtTime(0.28, now + 0.04);
    noteGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(noteGain); noteGain.connect(bgmGain);
    osc.start(now); osc.stop(now + 0.38);
  }, 380);
}
function stopAdaptiveBGM() {
  if (bgmGain && audioCtx) {
    try { bgmGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08); } catch {}
  }
  if (bgmInterval) { clearInterval(bgmInterval); bgmInterval = null; }
}
function duckBGM(speaking) {
  isSpeakingNow = speaking;
  if (!speaking) {
    smoothedMouth = 0;
    mouthOpen = 0;
  }
  if (bgmGain && audioCtx) bgmGain.gain.setTargetAtTime(speaking ? 0.09 : 0.18, audioCtx.currentTime, 0.05);
}

function playSFX(type) {
  if (!type || type === 'none') return;
  initAudio();
  const now = audioCtx.currentTime;
  if (type === 'boom' || type === 'vine') {
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.7);
    gain.gain.setValueAtTime(0.95, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    osc.connect(gain); gain.connect(audioCtx.destination); gain.connect(destNode);
    osc.start(now); osc.stop(now + 0.72);
  } else if (type === 'bonk') {
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);
    gain.gain.setValueAtTime(0.85, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain); gain.connect(audioCtx.destination); gain.connect(destNode);
    osc.start(now); osc.stop(now + 0.18);
  } else if (type === 'sting') {
    [220, 261.63, 329.63].forEach(freq => {
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain); gain.connect(audioCtx.destination); gain.connect(destNode);
      osc.start(now); osc.stop(now + 0.66);
    });
  } else if (type === 'gasp') {
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(280, now); osc.frequency.exponentialRampToValueAtTime(760, now + 0.18);
    gain.gain.setValueAtTime(0.4, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain); gain.connect(audioCtx.destination); gain.connect(destNode);
    osc.start(now); osc.stop(now + 0.2);
  }
}

// =========================================================================
// ADVANCED HUMAN FILM CREW + STRICT TOPIC & GENRE LOCKS
// =========================================================================
async function getBestGeminiModel(key) {
  return ["server-auto"];
}

async function callGeminiAgent(key, models, prompt, temp = 0.85, expectObject = false) {
  const sKey = sarvamKeyInput ? sarvamKeyInput.value.trim() : "";
  const allGeminiKeys = apiKeyInput ? apiKeyInput.value.trim() : key;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        action: "text",
        geminiKey: allGeminiKeys,
        sarvamKey: sKey,
        prompt,
        temp,
        expectObject
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server HTTP ${res.status}`);
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

function getGenreRules(genre) {
  if (genre.includes("Educational")) {
    return {
      isClean: true,
      isEdu: true,
      styleDirection: "REAL HUMAN PODCAST / YOUTUBE EXPLAINER CONVERSATION IN HINGLISH! Two smart friends (Aarav and Kabir) discuss the topic like real humans — using relatable examples, thought experiments, and genuine curiosity. STRICT BANNED WORDS: NEVER use the word 'bhai', 'bro', or 'yaar'! Address each other naturally without repetitive filler words."
    };
  }
  if (genre.includes("Normal Real-Life")) {
    return {
      isClean: true,
      isEdu: false,
      styleDirection: "REALISTIC, NATURAL EVERYDAY REAL-LIFE HINGLISH STORY (slice-of-life, relatable human emotions, authentic dialogue). STRICTLY ZERO GAALI / ZERO PROFANITY (do NOT use saale, kamine, harami, bsdk, or any abusive words). Keep characters grounded and lifelike."
    };
  }
  if (genre.includes("Double Meaning")) {
    return { isClean: false, isEdu: false, styleDirection: "BOLD 18+ DOUBLE MEANING NAUGHTY DESI COMEDY with spicy misunderstandings." };
  }
  if (genre.includes("Savage")) {
    return { isClean: false, isEdu: false, styleDirection: "ULTRA SAVAGE & BRUTAL ROAST with ruthless comebacks." };
  }
  if (genre.includes("Emotional")) {
    return { isClean: true, isEdu: false, styleDirection: "DEEP EMOTIONAL & RELATABLE Hinglish drama with heartfelt twists and zero cheap slang." };
  }
  if (genre.includes("Dark")) {
    return { isClean: false, isEdu: false, styleDirection: "DARK COMEDY & IRONIC TWIST! Catching someone red-handed or savage karma." };
  }
  return { isClean: false, isEdu: false, styleDirection: "RAW UNFILTERED DESI YOUTUBE COMEDY (BB Ki Vines / Ashish Chanchlani vibe). Natural Indian slang & sharp comic timing." };
}

// AGENT 1: TOPIC-LOCKED STORY ARCHITECT & BEAT-SHEET SCRIPTWRITER
async function runScriptwriterAgent(key, models, topic, partNum, totalParts, prevEnding, targetLines) {
  setCrewState("writer", "active");
  const isLong = targetLines >= 26;
  const genre = toneSelect.value;
  const { isClean, isEdu, styleDirection } = getGenreRules(genre);

  setStatus(`✍️ [1/4 Story Architect] Locking cast & plot outline for "${topic.slice(0, 32)}..."`);
  const biblePrompt = `You are a Story Architect for an Indian animated show.
Analyze this topic: "${topic}"
Genre: ${genre}
${partNum > 1 ? `Previous episode ended with: "${prevEnding}"` : ""}

STRICT TOPIC & CAST RULES:
- Stay 100% faithful to the topic "${topic}". Do NOT invent random unrelated errands like buying milk/vegetables/chai unless the topic explicitly asks for it!
- ONLY include characters strictly needed by the topic!
- NEVER add a girlfriend ("gf" or "gf2") unless the topic explicitly mentions girlfriend/love/date/crush/ladki!
- Available role IDs:
  * "hero": Main male lead (Curious thinker / Lead)
  * "bro": Male best friend / Co-host / Dost
  * "npc": Scientist / Shopkeeper / Waiter / Guard / Stranger
  * "villain": Boss / Papa / Teacher / Strict Uncle / Inspector
  * "gf": 1st Girlfriend / Female Lead
  * "gf2": 2nd Girlfriend (NEVER call her Bhabhi!)
  * "mom": Mother / Aunty
  * "bhabhi": Sister-in-law
  * "sister": Sister / Behen

Available locations: ["room","cafe","college","office","park","street","hospital","gym","club","hotel","lab"]
(Use "lab" for science, time-travel, paradox, tech, space, or experiments; "room" for home/hostel discussions).

Return ONLY a JSON object:
{
  "allowedCast": ["hero", "bro"],
  "characterRules": {
    "hero": "Talks directly TO the other person in the moment (e.g. 'Tumhe kya lagta hai...', 'Ruko ek second...', 'Arey meri baat toh suno!'). NEVER narrate what is happening.",
    "other": "Replies back actively in present tense! Every character on screen MUST speak and argue/flirt back — never let one character monologue alone."
  },
  "primaryLocation": "${inferTopicLocation(topic) || 'room'}",
  "acts": [
    "Act 1: Hook & introduce the exact topic directly",
    "Act 2: Core concept / conflict unfolds with concrete example",
    "Act 3: Deep twist / paradox / turning point",
    "Act 4: Resolution / takeaway",
    "Act 5: Memorable closing line"
  ]
}`;

  const bible = await callGeminiAgent(key, models, biblePrompt, 0.35, true);
  const lowTopic = (topic || "").toLowerCase();
  const hasSister = /\b(behen|behan|sister|didi|sis)\b/.test(lowTopic);
  const hasGf = /\b(girlfriend|gf|crush|biwi|wife|jaan|baby|date|romance|kiss|pyaar|love)\b/.test(lowTopic);
  const isCoupleOnly = hasGf && !hasSister && !/\b(dost|friend|bro|boss|papa|police|guard|bhabhi|mom|mummy)\b/.test(lowTopic);
  let allowedCast;
  if (hasGf && hasSister) {
    allowedCast = ["hero", "gf", "sister"];
  } else if (isCoupleOnly) {
    allowedCast = ["hero", "gf"];
  } else if (Array.isArray(bible.allowedCast) && bible.allowedCast.length >= 2) {
    allowedCast = bible.allowedCast.slice(0, 4);
  } else {
    allowedCast = /\b(girlfriend|gf|crush)\b/.test(lowTopic) ? ["hero", "gf"] : ["hero", "bro"];
  }
  const acts = Array.isArray(bible.acts) && bible.acts.length >= 3
    ? bible.acts
    : ["Act 1: Hook", "Act 2: Core Explanation/Conflict", "Act 3: Twist & Climax"];

  const writeBatch = async (lineCount, actInstruction, priorLines = []) => {
    const priorSummary = priorLines.length
      ? `ALREADY COVERED BEATS (DO NOT REPEAT ANY POINT OR DIALOGUE! Move the story forward):
${priorLines.slice(-12).map((l, i) => `${i + 1}. ${l.char}: ${l.text}`).join('\n')}`
      : "Start directly from Scene 1.";

    const cleanRule = isClean
      ? "STRICT CLEAN LANGUAGE: Zero gaali, zero abuses (NO saale, kamine, harami, bsdk, etc.). Keep language respectful, natural, and family-friendly."
      : "Keep Hinglish punchy and natural.";

    const batchPrompt = `Write EXACTLY ${lineCount} lines of direct spoken Hinglish dialogue.
Topic: "${topic}"
Style: ${styleDirection}
${cleanRule}
LOCKED CAST (ONLY use these exact role IDs in "char" and "cast" — NEVER invent new roles!): ${JSON.stringify(allowedCast)}
CHARACTER SPEAKING RULES: ${JSON.stringify(bible.characterRules || {})}
MASTER STORY OUTLINE: ${JSON.stringify(acts)}
CURRENT ASSIGNMENT: ${actInstruction}
${priorSummary}

STRICT JSON & STORY RULES:
1. LIVE PRESENT-TIME ACTING (ZERO STORYTELLING / ZERO COMMENTARY):
   - Characters are LIVING the scene right now — talking directly TO each other ("Tum...", "Aap...", "Meri baat suno!"), NEVER describing the scene to the viewer!
   - STRICTLY BANNED STORYTELLER OPENERS: NEVER start sentences with "Suno", "Dekho", "Achha soch", "Matlab", "Iske jaate hi", or "Ab ye dono"!
   - STRICTLY BANNED FILLERS: NEVER use "bhai", "bro", or "yaar".
   - ALTERNATING SPEAKERS (CRITICAL): NEVER give the same character 2 lines in a row! Every line MUST switch speakers (e.g. hero -> gf -> hero -> sister -> gf) so everyone talks and reacts live.
   - NO REPEATED CLIMAX LOOP: Once a twist/confrontation happens, resolve the scene cleanly in 3-4 punchy lines — NEVER repeat the same threat 20 times!
2. ROLE LOCK: A male character ("hero", "bro", "villain", "npc") NEVER speaks feminine grammar ("karti hoon", "gayi"). A female character ("gf", "gf2", "mom", "bhabhi", "sister") NEVER speaks masculine grammar ("karta hoon", "gaya").
3. SUBTITLE & TTS FIELDS (MANDATORY ON EVERY OBJECT):
   - "text": 100% clean Roman Hinglish subtitle (10-15 words). NEVER leave empty!
   - "ttsText": Same line in natural Devanagari Hindi script for authentic Indian voice acting.
4. "punch": Short 2-3 word funny/catchy on-screen hook ONLY on key punchline moments (otherwise ""). NEVER write internal labels like "Act 1", "Grand Finale", or "Climax"!
5. "sceneType": Always "live" (ONLY use "flashback" if the character explicitly narrates a past memory).
6. "location": one of ["room","cafe","college","office","park","street","hospital","gym","club","hotel","lab"].
7. "reactions": emotion ("normal","shocked","smug","angry","crying","sweat") for each character in "cast".

Return ONLY a JSON array of ${lineCount} scene objects:
[{"char":"${allowedCast[0]}","cast":${JSON.stringify(allowedCast.slice(0,2))},"reactions":{"${allowedCast[0]}":"normal"},"sceneType":"live","location":"${bible.primaryLocation || 'room'}","lighting":"pastel","punch":"","text":"Roman Hinglish subtitle","ttsText":"देवनागरी हिंदी संवाद"}]`;

    const res = await callGeminiAgent(key, models, batchPrompt, 0.78, false);
    return Array.isArray(res) ? res : (res.scenes || []);
  };

  let finalScenes = [];
  if (isLong) {
    const chunkCount = targetLines >= 50 ? 6 : 3;
    const perChunk = Math.ceil(targetLines / chunkCount);
    for (let c = 0; c < chunkCount; c++) {
      const remaining = targetLines - finalScenes.length;
      if (remaining <= 0) break;
      const count = Math.min(perChunk, remaining);
      const actLabel = c === 0
        ? `Write Act 1 (Setup & Hook on "${topic}") ONLY. Do NOT finish the story.`
        : (c === chunkCount - 1
          ? `Write the Final Conclusion & Ending Punchline ONLY. Resolve the conflict completely in these final lines.`
          : `Write Chapter ${c + 1}/${chunkCount} — advance the plot to a brand-new turning point or twist. STRICTLY FORBIDDEN to repeat arguments, threats, or jokes from earlier chapters, and NEVER end the story yet.`);
      setStatus(`✍️ [1/4 Writer] Writing Chapter ${c + 1}/${chunkCount} (${finalScenes.length + 1}-${finalScenes.length + count}/${targetLines} lines)...`);
      const part = await writeBatch(count, actLabel, finalScenes);
      finalScenes.push(...part);
    }
  } else {
    setStatus(`✍️ [1/4 Writer] Writing ${targetLines}-line script with locked cast...`);
    finalScenes = await writeBatch(targetLines, "Write the complete 3-Act script from start to memorable finish.");
  }

  // Enforce allowedCast & non-empty text lock in post-processing
  finalScenes = finalScenes.map((sc, i) => {
    let validSpeaker = allowedCast.includes(sc.char) ? sc.char : allowedCast[i % allowedCast.length];
    if (i > 0 && finalScenes[i - 1] && finalScenes[i - 1].char === validSpeaker && allowedCast.length >= 2) {
      validSpeaker = allowedCast.find(r => r !== validSpeaker) || validSpeaker;
    }
    let validCast = Array.isArray(sc.cast) ? sc.cast.filter(r => allowedCast.includes(r)) : [];
    if (!validCast.includes(validSpeaker)) validCast.unshift(validSpeaker);
    if (validCast.length < 2 && allowedCast.length >= 2) {
      validCast.push(allowedCast.find(r => r !== validSpeaker));
    }
    const rawSafe = String(sc.text || sc.dialogue || sc.line || '').trim() || 'Bilkul sahi baat hai!';
    const safeText = stripRepetitiveBhai(rawSafe, i);
    const safeTts = sc.ttsText ? stripRepetitiveBhai(String(sc.ttsText).trim(), i) : '';
    return {
      ...sc,
      char: validSpeaker,
      cast: validCast,
      text: safeText,
      ttsText: safeTts,
      punch: sanitizePunchText(sc.punch)
    };
  });

  finalScenes = finalScenes.filter((sc, idx) => idx === 0 || sc.text.toLowerCase() !== finalScenes[idx - 1].text.toLowerCase());
  setCrewState("writer", "done");
  return finalScenes;
}

// AGENT 2: DOP / CAMERAMAN (STRICTLY PRESERVES char, cast, text, ttsText)
async function runDirectorDOPAgent(key, models, draftScript) {
  setCrewState('director', 'active');
  const results = [];
  const CHUNK = 12;
  for (let i = 0; i < draftScript.length; i += CHUNK) {
    const part = draftScript.slice(i, i + CHUNK);
    setStatus(`🎥 [2/4 DOP & VFX] Framing shots ${i + 1}-${i + part.length}/${draftScript.length}...`);
    const minimalInput = part.map((s, idx) => ({ idx, char: s.char, castCount: (s.cast || []).length, emotion: s.emotion, text: s.text }));
    const prompt = `You are a Film Director & Cinematographer. Return camera direction for each line index:
- shot: "wide" (if castCount >= 3), "normal" (2-person two-shot), or "in" (occasional solo close-up).
- gesture: "explain", "point", "facepalm", "crossed", "shocked_hands", "shrug".
- prop: "none" (default), "phone", "chai" (ONLY if character is literally drinking/holding it right now).
- sfx: "none", "bonk", "boom", "sting", "gasp".

Lines:
${JSON.stringify(minimalInput)}

Return ONLY a JSON array: [{"idx":0,"shot":"normal","gesture":"explain","prop":"none","sfx":"none"}]`;
    try {
      const directedChunk = await callGeminiAgent(key, models, prompt, 0.3, false);
      part.forEach((orig, localIdx) => {
        const dir = Array.isArray(directedChunk) ? (directedChunk.find(d => d.idx === localIdx) || directedChunk[localIdx] || {}) : {};
        results.push({
          ...orig,
          shot: dir.shot || orig.shot || 'normal',
          gesture: dir.gesture || orig.gesture || 'explain',
          prop: dir.prop || 'none',
          sfx: dir.sfx || 'none'
        });
      });
    } catch {
      results.push(...part);
    }
  }
  setCrewState('director', 'done');
  return results.length ? results : draftScript;
}

function inferTopicLocation(topicText) {
  const t = (topicText || '').toLowerCase();
  if (/exam|padhai|topper|marks|result|syllabus|notes|fail|pass|homework|assignment|hostel|study/.test(t)) return 'room';
  if (/paradox|time\s*machine|quantum|physics|experiment|lab\b|scientist|black\s*hole|universe|space|wormhole|relativity/.test(t)) return 'lab';
  if (/club|nightclub|disco|dj|bar|tequila/.test(t)) return 'club';
  if (/hotel|suite|resort|oyo|bedroom/.test(t)) return 'hotel';
  if (/cafe|coffee|restaurant|date|dinner|lunch|bill|waiter/.test(t)) return 'cafe';
  if (/college|school|class|exam|teacher|sir|madam|padhai|lecture|campus/.test(t)) return 'college';
  if (/office|boss|interview|salary|job|company|meeting|corporate/.test(t)) return 'office';
  if (/gym|workout|body|muscle|trainer|protein|diet|exercise|dumbbell/.test(t)) return 'gym';
  if (/hospital|doctor|clinic|dawai|patient|bimari|checkup|injection/.test(t)) return 'hospital';
  if (/road|street|traffic|bike|scooty|car|market|bazaar|gali/.test(t)) return 'street';
  if (/park|garden|bench|walk|ground/.test(t)) return 'park';
  return null;
}

function hasFemaleCueInText(text) {
  const t = (text || '').toLowerCase();
  if (/\b(meri\s+girlfriend|meri\s+gf|meri\s+behen|meri\s+didi|meri\s+bhabhi|meri\s+mummy|uski\s+girlfriend)\b/.test(t)) return false;
  return /\b(main\s+.*?(sakti|rahi|karti|karungi|jaungi)|ladki\s+hoon)\b/.test(t);
}

// AGENT 3: SET, COSTUME & PER-CHARACTER REACTION SUPERVISOR
function runContinuityAndCostumeSupervisor(directedScenes, topicHint = "") {
  setCrewState("light", "active");
  setStatus("👔 [3/4 State Machine & Continuity] Locking scene state, persistent cast & character identities...");

  const inferredTopicLoc = inferTopicLocation(topicHint);
  const topicWantsGirl = /ladki|girl|crush|gf|girlfriend|bhabhi|sister|behen|mom|mummy|wife|biwi|aurat|lady/.test((topicHint || "").toLowerCase());
  const isCleanGenre = toneSelect && (toneSelect.value.includes("Educational") || toneSelect.value.includes("Normal Real-Life"));
  const isEduGenre = toneSelect && toneSelect.value.includes("Educational");

  // Single Source of Truth: SceneState
  const sceneState = {
    activeLocation: inferredTopicLoc || null,
    persistentLighting: null,
    presentCharacters: [],
    masterCastOrder: []
  };

  directedScenes.forEach(sc => {
    const list = Array.isArray(sc.cast) ? sc.cast : [sc.char];
    list.forEach(r => {
      if (r && !sceneState.masterCastOrder.includes(r)) sceneState.masterCastOrder.push(r);
    });
  });
  sceneState.presentCharacters = sceneState.masterCastOrder.slice(0, 3);

  const litScenes = directedScenes.map((sc, idx) => {
    const s = { ...sc };
    s.text = repairSubtitleText(s.text);
    if (s.ttsText) s.ttsText = repairSubtitleText(s.ttsText);
    const txt = (s.text || "").toLowerCase();

    if (s.emotion === "dead") s.emotion = "shocked";
    s.punch = sanitizePunchText(s.punch);

    if (isCleanGenre && s.text) {
      s.text = s.text.replace(/\b(saale|saala|kamine|kamina|harami|bsdk|chomu|chutiya|bhosda|mc|bc)\b/gi, "yaar");
    }

    // Gender-grammar guard
    if (hasFemaleCueInText(txt) && !FEMALE_ROLES.includes(s.char)) {
      const existingFem = sceneState.presentCharacters.find(r => FEMALE_ROLES.includes(r));
      if (existingFem) s.char = existingFem;
    }

    // Check if dialogue triggers a new character entering the scene (and keep them present!)
    Object.entries(CHARACTER_PROFILES).forEach(([role, prof]) => {
      if (prof.entryRegex && prof.entryRegex.test(txt)) {
        if (!sceneState.presentCharacters.includes(role) && sceneState.presentCharacters.length < 4) {
          sceneState.presentCharacters.push(role);
          if (!sceneState.masterCastOrder.includes(role)) sceneState.masterCastOrder.push(role);
        }
      }
    });

    if (s.char && !sceneState.presentCharacters.includes(s.char)) {
      if (sceneState.presentCharacters.length < 4) sceneState.presentCharacters.push(s.char);
      else sceneState.presentCharacters[sceneState.presentCharacters.length - 1] = s.char;
    }

    let castList = [...sceneState.presentCharacters];
    if (castList.length < 2) {
      const topicIsGf = /\b(girlfriend|gf|crush|biwi|wife|date|romance)\b/.test((topicHint || "").toLowerCase());
      const defaultPair = topicIsGf ? "gf" : "bro";
      const fallbackOther = (s.other && s.other !== s.char) ? s.other : (s.char === "hero" ? defaultPair : "hero");
      castList.push(fallbackOther);
      sceneState.presentCharacters = [...castList];
    }

    castList.sort((a, b) => {
      const ia = sceneState.masterCastOrder.indexOf(a);
      const ib = sceneState.masterCastOrder.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    s.cast = castList;
    s.other = castList.find(c => c !== s.char) || "bro";

    const hasExplicitFlashback = /\b(flashback|pichli\s*raat\s*ka\s*scene|us\s*raat\s*hua\s*ye\s*tha)\b/.test(txt);
    if (s.sceneType !== "flashback" && !hasExplicitFlashback) {
      s.sceneType = "live";
    }

    // Balanced Camera Framing
    if (s.sceneType === "climax_closeup") {
      s.shot = "in";
    } else if (s.cast.length >= 3) {
      s.shot = (idx % 4 === 3) ? "in" : "wide";
    } else {
      s.shot = (idx > 0 && idx % 3 === 1) ? "in" : "normal";
    }

    // Real-Life Location Continuity: Only switch on explicit physical movement!
    let loc = (s.location || "").toLowerCase().trim();
    if (/\b(chalo\s+ghar|ghar\s+chalte|ghar\s+aa\s+gaye|ghar\s+pahunch|apne\s+kamre|bedroom\s+mein)\b/.test(txt)) loc = "room";
    else if (/\b(park\s+chalte|park\s+aa\s+gaye|garden\s+mein\s+aa)\b/.test(txt)) loc = "park";
    else if (/\b(cafe\s+chalte|cafe\s+aa\s+gaye|restaurant\s+aa\s+gaye)\b/.test(txt)) loc = "cafe";
    else if (/\b(office\s+aa\s+gaye|office\s+pahunche)\b/.test(txt)) loc = "office";
    else if (/\b(college\s+aa\s+gaye|class\s+mein\s+aa)\b/.test(txt)) loc = "college";
    else if (/\b(hospital\s+aa\s+gaye|hospital\s+pahunche)\b/.test(txt)) loc = "hospital";
    else if (sceneState.activeLocation) {
      loc = sceneState.activeLocation;
    } else if (!VALID_LOCATIONS.includes(loc)) {
      loc = inferredTopicLoc || "room";
    }
    s.location = VALID_LOCATIONS.includes(loc) ? loc : "room";
    sceneState.activeLocation = s.location;

    if (/light\s*off|lights\s*off|batti\s*bujha|batti\s*band|andhera\s*kar|light\s*band/.test(txt)) {
      sceneState.persistentLighting = "night";
    } else if (/light\s*on|lights\s*on|batti\s*jala|light\s*jala|roshni/.test(txt)) {
      sceneState.persistentLighting = "pastel";
    }

    if (sceneState.persistentLighting !== null) {
      s.lighting = sceneState.persistentLighting;
    } else if (s.lighting !== "night" && s.lighting !== "dramatic" && s.lighting !== "pastel") {
      if (/raat|night|andhera|bhoot|kabr|aatma/.test(txt)) {
        s.lighting = "night";
        sceneState.persistentLighting = "night";
      } else if (s.emotion === "angry") {
        s.lighting = "dramatic";
      } else {
        s.lighting = "pastel";
      }
    }

    // Situation-Aware Reactions
    const isGenuineFearOrPanic = /\b(darr|bhoot|pakda|pakde|sorry|maaf|lag gayi|boss|papa|mummy|belan|police|mar gaye|phas|tension|bill|paise nahi)\b/.test(txt);
    const isQuestionOrConcept = isEduGenre && !isGenuineFearOrPanic;

    const rx = (s.reactions && typeof s.reactions === "object") ? { ...s.reactions } : {};
    if (!rx[s.char]) rx[s.char] = s.emotion || "normal";

    if (isQuestionOrConcept && !isGenuineFearOrPanic) {
      if (rx[s.char] === "sweat" || rx[s.char] === "shocked") {
        rx[s.char] = txt.includes("?") ? "thinking" : "curious";
      }
    }

    s.cast.forEach((role) => {
      if (role === s.char) return;
      if (role === "mom" || role === "villain") {
        rx[role] = isGenuineFearOrPanic ? "angry" : (rx[role] || "normal");
      } else if (!rx[role]) {
        rx[role] = isQuestionOrConcept ? "curious" : (isGenuineFearOrPanic ? "sweat" : (s.otherEmotion || "normal"));
      }
    });

    s.reactions = rx;
    s.emotion = rx[s.char] || "normal";
    const firstListener = s.cast.find(c => c !== s.char);
    s.otherEmotion = firstListener ? (rx[firstListener] || "normal") : "normal";

    if (!s.gesture) {
      if (s.emotion === "angry") s.gesture = "point";
      else if (s.emotion === "thinking") s.gesture = "thinking";
      else if (s.emotion === "curious") s.gesture = "explain";
      else if (s.emotion === "smug") s.gesture = "crossed";
      else if (s.emotion === "sweat" || s.emotion === "crying") s.gesture = "shrug";
      else if (s.emotion === "shocked") s.gesture = "shocked_hands";
      else s.gesture = "explain";
    }

    if (s.prop === "phone" && !/\b(phone|mobile|reel|video|game|call|password|message|chat|upi|scan)\b/.test(txt)) s.prop = "none";
    if (s.prop === "chai" && !/\b(ye lo chai|garam chai|ek cup chai|chai piyo|coffee piyo|sip)\b/.test(txt)) s.prop = "none";

    return s;
  });

  const anyFemaleCast = litScenes.some(s => s.cast.some(c => FEMALE_ROLES.includes(c)));
  if (topicWantsGirl && !anyFemaleCast && litScenes.length >= 3) {
    const climaxIdx = Math.max(1, litScenes.length - 3);
    litScenes[climaxIdx].cast = ["hero", "bro", "gf"];
    litScenes[climaxIdx].reactions = { hero: "sweat", bro: "shocked", gf: "angry" };
    litScenes[climaxIdx].shot = "wide";
  }

  setCrewState("light", "done");
  return litScenes;
}

async function runPreProductionCrew(key, topic, partNum, totalParts, prevEnding, targetLines = 12) {
  setCrewState('reset');
  const models = await getBestGeminiModel(key);
  const draft = await runScriptwriterAgent(key, models, topic, partNum, totalParts, prevEnding, targetLines);
  scriptEditor.value = JSON.stringify(draft, null, 2);
  await saveCheckpoint({ stage: 'writer', stepLabel: `Writer Done (${draft.length} lines)`, status: 'wip', audioBlobs: [] });

  const directed = await runDirectorDOPAgent(key, models, draft);
  scriptEditor.value = JSON.stringify(directed, null, 2);
  await saveCheckpoint({ stage: 'director', stepLabel: 'DOP/VFX Done', status: 'wip' });

  const finalScenes = runContinuityAndCostumeSupervisor(directed, topic);
  scriptEditor.value = JSON.stringify(finalScenes, null, 2);
  await saveCheckpoint({ stage: 'costume', stepLabel: 'Ready for Voice & Export', status: 'wip' });
  return finalScenes;
}

// =========================================================================
// 11-SET RENDERER + GROUNDED HUMAN ACTING + EXPRESSIVE FACES + SUBTITLES
// =========================================================================
let currentScene = DEMO_SCRIPT[0];
let sceneStartTime = performance.now();
let mouthOpen = 0, frameTick = 0, blinkTimer = 0;

function easeOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function isFemaleChar(char) {
  return FEMALE_ROLES.includes(char);
}

function adjustColorBrightness(hex, percent) {
  if (!hex || !hex.startsWith('#')) return hex;
  return '#' + hex.replace(/^#/, '').match(/.{2}/g).map(val => {
    let num = parseInt(val, 16) + Math.round((percent / 100) * 255);
    num = Math.min(255, Math.max(0, num));
    return ('0' + num.toString(16)).slice(-2);
  }).join('');
}

function drawWeatherEffects(loc, lighting, tick) {
  const W = canvas.width, H = canvas.height;
  ctx.save();
  if ((loc === 'street' || loc === 'park') && (lighting === 'night' || lighting === 'dramatic')) {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 95; i++) {
      const rx = (tick * 6 + i * 47) % W;
      const ry = ((tick * 22 + i * 29) % (H + 60)) - 30;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 16);
      ctx.stroke();
    }
  } else if (lighting === 'night') {
    const fog = ctx.createLinearGradient(0, H, 0, H * 0.55);
    fog.addColorStop(0, 'rgba(148, 163, 184, 0.22)');
    fog.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);
  } else if (loc === 'club' || loc === 'lab') {
    for (let i = 0; i < 18; i++) {
      const px = (Math.sin(tick * 0.02 + i * 1.7) * 0.45 + 0.5) * W;
      const py = (Math.cos(tick * 0.015 + i * 2.3) * 0.4 + 0.45) * H;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.32)' : 'rgba(168, 85, 247, 0.32)';
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function getCharacterPalette(char, loc = 'room') {
  const base = {
    hero:    { shirt: '#e2e8f0', collar: '#cbd5e1', hair: '#1e293b', skin: '#fde6d8', skinShadow: '#f5ccb8', pants: '#334155', tie: null, coat: false, vest: false },
    bro:     { shirt: '#fed7aa', collar: '#fdba74', hair: '#1e293b', skin: '#f9dcc4', skinShadow: '#ecc0a0', pants: '#1e3a8a', tie: null, coat: false, vest: false },
    villain: { shirt: '#334155', collar: '#1e293b', hair: '#0f172a', skin: '#f1d5c5', skinShadow: '#dfb9a4', pants: '#0f172a', tie: null, coat: false, vest: false },
    mom:     { shirt: '#9d174d', collar: '#f59e0b', hair: '#1f1612', skin: '#f8d8c6', skinShadow: '#eabca4', pants: '#500724', tie: null, coat: false, vest: false },
    bhabhi:  { shirt: '#ddd6fe', collar: '#a78bfa', hair: '#1e1b18', skin: '#fde6d8', skinShadow: '#f5ccb8', pants: '#4c1d95', tie: null, coat: false, vest: false },
    gf:      { shirt: '#fecdd3', collar: '#fb7185', hair: '#3b2316', skin: '#fde6d8', skinShadow: '#f5ccb8', pants: '#881337', tie: null, coat: false, vest: false },
    gf2:     { shirt: '#e9d5ff', collar: '#c084fc', hair: '#1e1b18', skin: '#fde6d8', skinShadow: '#f5ccb8', pants: '#581c87', tie: null, coat: false, vest: false },
    sister:  { shirt: '#bae6fd', collar: '#38bdf8', hair: '#291d18', skin: '#fde6d8', skinShadow: '#f5ccb8', pants: '#0369a1', tie: null, coat: false, vest: false },
    npc:     { shirt: '#bbf7d0', collar: '#4ade80', hair: '#334155', skin: '#f9dcc4', skinShadow: '#ecc0a0', pants: '#14532d', tie: null, coat: false, vest: false }
  };
  const pal = { ...(base[char] || base.hero) };

  if (loc === 'office') {
    pal.shirt = char === 'villain' ? '#1e293b' : '#f8fafc';
    pal.collar = '#cbd5e1';
    pal.pants = '#0f172a';
    if (!isFemaleChar(char)) pal.tie = char === 'hero' ? '#2563eb' : (char === 'villain' ? '#f59e0b' : '#dc2626');
  } else if (loc === 'gym') {
    pal.vest = true;
    pal.shirt = char === 'hero' ? '#38bdf8' : (char === 'bro' ? '#fb923c' : '#f472b6');
    pal.pants = '#1e293b';
  } else if ((loc === 'hospital' || loc === 'lab') && (char === 'npc' || char === 'villain')) {
    pal.shirt = '#ffffff';
    pal.collar = '#38bdf8';
    pal.coat = true;
  } else if (loc === 'college') {
    pal.tie = '#0284c7';
  }
  const activeLight = (typeof currentScene !== 'undefined' && currentScene.lighting) ? currentScene.lighting : 'pastel';
  if (activeLight === 'night' || loc === 'club' || loc === 'hotel') {
    pal.shirt = adjustColorBrightness(pal.shirt, -16);
    pal.pants = adjustColorBrightness(pal.pants, -10);
  }
  return pal;
}

function drawPastelEnvironment(loc, lighting = 'pastel') {
  const W = canvas.width, H = canvas.height;
  const floorY = Math.round(H * 0.78);
  const isNight = lighting === 'night' || lighting === 'dramatic';

  if (loc === "lab") {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, "#090d16");
    wall.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    // Dynamic Smart Monitor synced to active dialogue keywords
    const activeTxt = (typeof currentScene !== "undefined" && currentScene.text ? currentScene.text : "").toLowerCase();
    let headerTitle = "⏳ TIME & QUANTUM LAB";
    let subDiagram = "PAST ⇄ PRESENT ⇄ PARADOX";
    let accentCol = "#38bdf8";
    if (/multiverse|parallel|alags*timeline|branch|doosris*duniya/.test(activeTxt)) {
      headerTitle = "🌌 MULTIVERSE TIMELINE";
      subDiagram = "TIMELINE A ⑂ TIMELINE B";
      accentCol = "#c084fc";
    } else if (/dada|grandfather|shaadi|paida|birth|existence/.test(activeTxt)) {
      headerTitle = "🧬 CAUSALITY LOOP";
      subDiagram = "GRANDFATHER ➔ NO YOU ➔ ?";
      accentCol = "#facc15";
    } else if (/blacks*hole|gravity|speed|light|relativity/.test(activeTxt)) {
      headerTitle = "🕳️ SPACETIME WARP";
      subDiagram = "HIGH GRAVITY = SLOW TIME";
      accentCol = "#fb7185";
    } else if (/loop|paheli|riddle|sawaal|paradox/.test(activeTxt)) {
      headerTitle = "♾️ INFINITE TIME LOOP";
      subDiagram = "CAUSE ↻ EFFECT ↻ CAUSE";
      accentCol = "#34d399";
    }

    ctx.fillStyle = "#0f172a"; ctx.strokeStyle = accentCol; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(W * 0.5 - 155, floorY - 568, 310, 122, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = accentCol; ctx.font = "900 18px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(headerTitle, W * 0.5, floorY - 524);
    ctx.fillStyle = "#e2e8f0"; ctx.font = "700 14px monospace";
    ctx.fillText(subDiagram, W * 0.5, floorY - 490);

    // Top-Half Visual Hologram Stage (fills empty upper 45% in 9:16 Reels/Shorts)
    if (H > W) {
      const stageY = floorY - 760;
      const stageH = 165;
      ctx.save();
      const holoGrad = ctx.createRadialGradient(W * 0.5, stageY + stageH * 0.5, 10, W * 0.5, stageY + stageH * 0.5, 175);
      holoGrad.addColorStop(0, "rgba(56, 189, 248, 0.22)");
      holoGrad.addColorStop(0.6, "rgba(139, 92, 246, 0.12)");
      holoGrad.addColorStop(1, "rgba(15, 23, 42, 0)");
      ctx.fillStyle = holoGrad;
      ctx.fillRect(W * 0.5 - 190, stageY - 15, 380, stageH + 30);

      const cx = W * 0.5;
      const cy = stageY + stageH * 0.5;
      if (/black\s*hole|gravity|spacetime|warp|trampoline|mass/.test(activeTxt)) {
        // Warped Spacetime Grid + Accretion Vortex
        ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
        ctx.lineWidth = 1.5;
        for (let gx = -120; gx <= 120; gx += 30) {
          ctx.beginPath();
          for (let gy = -55; gy <= 55; gy += 11) {
            const dist = Math.hypot(gx, gy) + 1;
            const pull = Math.min(28, 900 / dist);
            const px = cx + gx;
            const py = cy + gy + pull;
            if (gy === -55) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.fillStyle = "#020617";
        ctx.beginPath(); ctx.arc(cx, cy + 16, 24, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#f97316"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(cx, cy + 16, 46, 13, Math.sin(frameTick * 0.03) * 0.15, 0, Math.PI * 2); ctx.stroke();
      } else if (/multiverse|parallel|branch|timeline|alag/.test(activeTxt)) {
        // Branching Multiverse Nodes
        ctx.strokeStyle = "#c084fc"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx - 110, cy); ctx.lineTo(cx - 20, cy);
        ctx.lineTo(cx + 95, cy - 42); ctx.moveTo(cx - 20, cy); ctx.lineTo(cx + 95, cy + 42); ctx.stroke();
        [[cx - 110, cy, "#38bdf8"], [cx - 20, cy, "#facc15"], [cx + 95, cy - 42, "#34d399"], [cx + 95, cy + 42, "#fb7185"]].forEach(([nx, ny, col], k) => {
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(nx, ny, 10 + Math.sin(frameTick * 0.1 + k) * 2.5, 0, Math.PI * 2); ctx.fill();
        });
      } else {
        // Animated Quantum Time Clock Hologram
        ctx.strokeStyle = "rgba(56, 189, 248, 0.65)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cx, cy, 56, 0, Math.PI * 2); ctx.stroke();
        for (let t = 0; t < 12; t++) {
          const a = (t / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46);
          ctx.lineTo(cx + Math.cos(a) * 54, cy + Math.sin(a) * 54);
          ctx.stroke();
        }
        const fastHand = frameTick * 0.12;
        const slowHand = frameTick * 0.02;
        ctx.strokeStyle = "#facc15"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(fastHand) * 42, cy + Math.sin(fastHand) * 42); ctx.stroke();
        ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(slowHand) * 28, cy + Math.sin(slowHand) * 28); ctx.stroke();
      }
      ctx.restore();
    }

    // Animated rotating clock / wormhole rings behind characters
    const pulse = Math.sin(frameTick * 0.08) * 6;
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(W * 0.5, floorY - 240, 115 + pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(168, 85, 247, 0.32)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(W * 0.5, floorY - 240, 92 - pulse, 0, Math.PI * 2); ctx.stroke();
    const handAng = frameTick * 0.04;
    ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, floorY - 240);
    ctx.lineTo(W * 0.5 + Math.cos(handAng) * 75, floorY - 240 + Math.sin(handAng) * 75);
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === "cafe") {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, isNight ? '#1c1917' : '#ffedd5');
    wall.addColorStop(1, isNight ? '#292524' : '#fed7aa');
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    [W * 0.22, W * 0.78].forEach(lx => {
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, H * 0.14); ctx.stroke();
      ctx.fillStyle = isNight ? '#fbbf24' : '#ea580c';
      ctx.beginPath(); ctx.arc(lx, H * 0.16, 22, Math.PI, 0); ctx.fill(); ctx.stroke();
    });

    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#92400e'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.roundRect(W * 0.5 - 75, floorY - 545, 150, 76, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fef08a'; ctx.font = '800 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('CAFE MENU', W * 0.5, floorY - 515);
    ctx.fillStyle = '#e2e8f0'; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('Coffee • Chai • Snacks', W * 0.5, floorY - 490);

    ctx.fillStyle = isNight ? "#292524" : "#fed7aa";
    ctx.fillRect(-W, floorY - 140, W * 3, 140);
    ctx.fillStyle = isNight ? "#44403c" : "#fb923c";
    ctx.fillRect(-W, floorY - 144, W * 3, 6);
    ctx.fillStyle = isNight ? "#1c1917" : "#d6a87c";
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === 'college') {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, isNight ? '#0f172a' : '#ecfdf5');
    wall.addColorStop(1, isNight ? '#1e293b' : '#d1fae5');
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    ctx.fillStyle = isNight ? '#064e3b' : '#15803d';
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.roundRect(W * 0.5 - 135, floorY - 565, 270, 105, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.font = '700 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('CLASSROOM LECTURE', W * 0.5, floorY - 522);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('E = mc²   |   Focus & Logic', W * 0.5, floorY - 492);

    ctx.fillStyle = isNight ? '#334155' : '#cbd5e1';
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === 'office') {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, isNight ? '#090d16' : '#f1f5f9');
    wall.addColorStop(1, isNight ? '#1e293b' : '#cbd5e1');
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    const wx = W * 0.5 - 135, wy = floorY - 560, ww = 270, wh = 120;
    ctx.fillStyle = isNight ? '#0f172a' : '#bae6fd';
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(wx, wy, ww, wh, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = isNight ? '#334155' : '#94a3b8';
    ctx.fillRect(wx + 24, wy + 40, 45, 77);
    ctx.fillRect(wx + 85, wy + 25, 55, 92);
    ctx.fillRect(wx + 160, wy + 50, 50, 67);

    ctx.fillStyle = isNight ? '#1e293b' : '#94a3b8';
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === 'hospital') {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, isNight ? '#0f172a' : '#f0fdf4');
    wall.addColorStop(1, isNight ? '#1e293b' : '#dcfce7');
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(W * 0.16, floorY - 535, 68, 68, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(W * 0.16 + 28, floorY - 521, 12, 40);
    ctx.fillRect(W * 0.16 + 14, floorY - 507, 40, 12);

    ctx.fillStyle = isNight ? '#1e293b' : '#bbf7d0';
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === 'club') {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, '#070312');
    wall.addColorStop(1, '#1e1035');
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    const bx = W * 0.5, by = 78;
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx, 0); ctx.lineTo(bx, by - 26); ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath(); ctx.arc(bx, by, 26, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#090d16'; ctx.strokeStyle = '#ec4899'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(W * 0.5 - 105, floorY - 545, 210, 52, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f472b6'; ctx.font = '900 21px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('VIP NIGHT CLUB', W * 0.5, floorY - 511);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === 'hotel') {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, '#1c192b');
    wall.addColorStop(1, '#2e2647');
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    const bedX = W * 0.5 - 155, bedY = floorY - 130;
    ctx.fillStyle = '#451a03'; ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(bedX, bedY - 40, 310, 55, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.roundRect(bedX + 10, bedY, 290, 130, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#881337';
    ctx.beginPath(); ctx.roundRect(bedX + 10, bedY + 38, 290, 92, 6); ctx.fill();

    ctx.fillStyle = '#1e1b38';
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === 'gym') {
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, '#1e293b');
    wall.addColorStop(1, '#334155');
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(W * 0.5 - 110, floorY - 545, 220, 68, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fbbf24'; ctx.font = '900 20px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('NO PAIN • NO GAIN', W * 0.5, floorY - 504);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else if (loc === 'street') {
    const sky = ctx.createLinearGradient(0, 0, 0, floorY);
    sky.addColorStop(0, isNight ? '#090d16' : '#fed7aa');
    sky.addColorStop(1, isNight ? '#1e1b4b' : '#fef3c7');
    ctx.fillStyle = sky;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    ctx.fillStyle = isNight ? '#1e293b' : '#cbd5e1';
    ctx.fillRect(W * 0.08, floorY - 340, 120, 340);
    ctx.fillRect(W * 0.72, floorY - 380, 140, 380);

    ctx.fillStyle = '#334155';
    ctx.fillRect(-W, floorY, W * 3, H * 2);
    ctx.fillStyle = '#fef08a';
    for (let rx = -W; rx < W * 2; rx += 110) {
      ctx.fillRect(rx, floorY + 55, 60, 10);
    }

  } else if (loc === 'park') {
    const sky = ctx.createLinearGradient(0, 0, 0, floorY);
    if (isNight) {
      sky.addColorStop(0, '#090d16');
      sky.addColorStop(1, '#1e1b4b');
    } else {
      sky.addColorStop(0, '#bae6fd');
      sky.addColorStop(0.65, '#e0f2fe');
      sky.addColorStop(1, '#fef3c7');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    // Clouds or Stars in upper sky
    if (isNight) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(W * 0.80, floorY - 680, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      [[0.18, 650], [0.35, 720], [0.58, 670], [0.68, 740]].forEach(([sx, sy]) => {
        ctx.beginPath(); ctx.arc(W * sx, floorY - sy, 2.5, 0, Math.PI * 2); ctx.fill();
      });
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      [[0.22, 690], [0.74, 650]].forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.arc(W * cx, floorY - cy, 32, 0, Math.PI * 2);
        ctx.arc(W * cx + 28, floorY - cy + 4, 26, 0, Math.PI * 2);
        ctx.arc(W * cx - 26, floorY - cy + 6, 24, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // Tall Park Trees & Lamp Post
    [W * 0.14, W * 0.86].forEach(tx => {
      ctx.fillStyle = isNight ? '#451a03' : '#78350f';
      ctx.fillRect(tx - 14, floorY - 460, 28, 460);
      ctx.fillStyle = isNight ? '#064e3b' : '#22c55e';
      ctx.beginPath(); ctx.arc(tx, floorY - 485, 86, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isNight ? '#065f46' : '#4ade80';
      ctx.beginPath(); ctx.arc(tx - 38, floorY - 445, 62, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(tx + 38, floorY - 445, 62, 0, Math.PI * 2); ctx.fill();
    });
    // Park Lamp Post in center-back
    ctx.fillStyle = '#334155';
    ctx.fillRect(W * 0.5 - 5, floorY - 430, 10, 430);
    ctx.fillStyle = isNight ? '#fde047' : '#fef9c3';
    ctx.beginPath(); ctx.arc(W * 0.5, floorY - 442, 18, 0, Math.PI * 2); ctx.fill();
    // Bushes
    // Clouds or Stars in upper sky
    if (isNight) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(W * 0.80, floorY - 680, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      [[0.18, 650], [0.35, 720], [0.58, 670], [0.68, 740]].forEach(([sx, sy]) => {
        ctx.beginPath(); ctx.arc(W * sx, floorY - sy, 2.5, 0, Math.PI * 2); ctx.fill();
      });
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      [[0.22, 690], [0.74, 650]].forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.arc(W * cx, floorY - cy, 32, 0, Math.PI * 2);
        ctx.arc(W * cx + 28, floorY - cy + 4, 26, 0, Math.PI * 2);
        ctx.arc(W * cx - 26, floorY - cy + 6, 24, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // Tall Park Trees & Lamp Post
    [W * 0.14, W * 0.86].forEach(tx => {
      ctx.fillStyle = isNight ? '#451a03' : '#78350f';
      ctx.fillRect(tx - 14, floorY - 460, 28, 460);
      ctx.fillStyle = isNight ? '#064e3b' : '#22c55e';
      ctx.beginPath(); ctx.arc(tx, floorY - 485, 86, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isNight ? '#065f46' : '#4ade80';
      ctx.beginPath(); ctx.arc(tx - 38, floorY - 445, 62, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(tx + 38, floorY - 445, 62, 0, Math.PI * 2); ctx.fill();
    });
    // Park Lamp Post in center-back
    ctx.fillStyle = '#334155';
    ctx.fillRect(W * 0.5 - 5, floorY - 430, 10, 430);
    ctx.fillStyle = isNight ? '#fde047' : '#fef9c3';
    ctx.beginPath(); ctx.arc(W * 0.5, floorY - 442, 18, 0, Math.PI * 2); ctx.fill();
    // Bushes
    // Clouds or Stars in upper sky
    if (isNight) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(W * 0.80, floorY - 680, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      [[0.18, 650], [0.35, 720], [0.58, 670], [0.68, 740]].forEach(([sx, sy]) => {
        ctx.beginPath(); ctx.arc(W * sx, floorY - sy, 2.5, 0, Math.PI * 2); ctx.fill();
      });
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      [[0.22, 690], [0.74, 650]].forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.arc(W * cx, floorY - cy, 32, 0, Math.PI * 2);
        ctx.arc(W * cx + 28, floorY - cy + 4, 26, 0, Math.PI * 2);
        ctx.arc(W * cx - 26, floorY - cy + 6, 24, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // Tall Park Trees & Lamp Post
    [W * 0.14, W * 0.86].forEach(tx => {
      ctx.fillStyle = isNight ? '#451a03' : '#78350f';
      ctx.fillRect(tx - 14, floorY - 460, 28, 460);
      ctx.fillStyle = isNight ? '#064e3b' : '#22c55e';
      ctx.beginPath(); ctx.arc(tx, floorY - 485, 86, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isNight ? '#065f46' : '#4ade80';
      ctx.beginPath(); ctx.arc(tx - 38, floorY - 445, 62, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(tx + 38, floorY - 445, 62, 0, Math.PI * 2); ctx.fill();
    });
    // Park Lamp Post in center-back
    ctx.fillStyle = '#334155';
    ctx.fillRect(W * 0.5 - 5, floorY - 430, 10, 430);
    ctx.fillStyle = isNight ? '#fde047' : '#fef9c3';
    ctx.beginPath(); ctx.arc(W * 0.5, floorY - 442, 18, 0, Math.PI * 2); ctx.fill();
    // Bushes
    ctx.fillStyle = isNight ? '#064e3b' : '#bbf7d0';
    ctx.beginPath(); ctx.arc(W * 0.25, floorY + 25, W * 0.52, Math.PI, 0); ctx.fill();
    ctx.fillStyle = isNight ? '#065f46' : '#86efac';
    ctx.beginPath(); ctx.arc(W * 0.78, floorY + 25, W * 0.56, Math.PI, 0); ctx.fill();

    ctx.fillStyle = isNight ? '#022c22' : '#a7f3d0';
    ctx.fillRect(-W, floorY, W * 3, H * 2);

  } else {
    // Cozy Room (Window & Frame positioned high above character heads so they NEVER overlap!)
    const wall = ctx.createLinearGradient(0, 0, 0, floorY);
    if (isNight) {
      wall.addColorStop(0, '#0f172a');
      wall.addColorStop(1, '#1e293b');
    } else {
      wall.addColorStop(0, '#fef9c3');
      wall.addColorStop(1, '#fde68a');
    }
    ctx.fillStyle = wall;
    ctx.fillRect(-W, -H, W * 3, floorY + H);

    const winW = 115, winH = 95;
    const winX = W * 0.12;
    const winY = floorY - 565;
    ctx.fillStyle = isNight ? '#1e3a8a' : '#e0f2fe';
    ctx.strokeStyle = isNight ? '#475569' : '#334155';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.roundRect(winX, winY, winW, winH, 8); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(winX + winW * 0.5, winY); ctx.lineTo(winX + winW * 0.5, winY + winH); ctx.stroke();

    ctx.fillStyle = isNight ? '#1e293b' : '#ffffff';
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(W * 0.76, floorY - 555, 90, 68, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath(); ctx.arc(W * 0.76 + 45, floorY - 521, 16, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = isNight ? '#334155' : '#e7c697';
    ctx.fillRect(-W, floorY, W * 3, H * 2);
  }

  ctx.strokeStyle = isNight ? '#475569' : '#334155';
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-W, floorY); ctx.lineTo(W * 2, floorY); ctx.stroke();
}

function drawFilledArm(sx, sy, ex, ey, hx, hy, pal, dir = 1, heldProp = 'none') {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 20;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();

  ctx.strokeStyle = pal.skin;
  ctx.lineWidth = 14;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();

  if (!pal.vest) {
    const sleeveX = sx + (ex - sx) * 0.52;
    const sleeveY = sy + (ey - sy) * 0.52;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 25;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sleeveX, sleeveY); ctx.stroke();
    ctx.strokeStyle = pal.shirt;
    ctx.lineWidth = 19;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sleeveX, sleeveY); ctx.stroke();
  }

  if (heldProp === 'phone') {
    ctx.save();
    ctx.translate(hx, hy - 14);
    ctx.rotate(dir * 0.16);
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-12, -24, 24, 44, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(-9, -19, 18, 32);
    ctx.restore();
  } else if (heldProp === 'chai') {
    ctx.save();
    ctx.translate(hx, hy - 8);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-10, -12); ctx.lineTo(10, -12); ctx.lineTo(8, 10); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = pal.skin;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.arc(hx, hy, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawPastelCharacter(char, emotion, gesture, talkAmt, footX, groundY, scaleVal, isSpeaker, lookDir = 1, heldProp = 'none', loc = 'room', isSoloCloseUp = false) {
  const pal = getCharacterPalette(char, loc);
  const fem = isFemaleChar(char);
  const dir = lookDir >= 0 ? 1 : -1;
  const breath = Math.sin(frameTick * 0.08) * 2.2;
  // Upper-body talk bounce ONLY — feet stay 100% planted on groundY!
  const torsoBounce = isSpeaker ? (talkAmt * 5.5 + Math.abs(Math.sin(frameTick * 0.22)) * talkAmt * 2.5) : 0;

  const isScared = emotion === 'sweat' || emotion === 'shocked' || emotion === 'crying';
  const isAngry = emotion === 'angry';
  const shiverX = isScared ? Math.sin(frameTick * 0.85) * 2.0 : 0;
  const bodyLean = isAngry ? dir * 0.05 : (isScared ? -dir * 0.03 : 0);

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.beginPath(); ctx.ellipse(footX, groundY + 3, 52 * scaleVal, 10 * scaleVal, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Planted at groundY (zero vertical jumping!)
  ctx.save();
  ctx.translate(footX + shiverX, groundY);
  ctx.scale(scaleVal, scaleVal);

  // Legs & Shoes firmly planted on floor
  ctx.fillStyle = pal.pants;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.roundRect(-25, -118, 21, 108, 8); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(4, -118, 21, 108, 8); ctx.fill(); ctx.stroke();

  ctx.fillStyle = fem ? '#fbcfe8' : '#ffffff';
  ctx.beginPath(); ctx.roundRect(-29, -16, 27, 16, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(2, -16, 27, 16, 7); ctx.fill(); ctx.stroke();

  // Upper Torso + Head moves naturally with breath & speech
  ctx.save();
  ctx.translate(0, -torsoBounce);
  ctx.rotate(bodyLean);

  if (fem) {
    ctx.fillStyle = pal.hair;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3.2;
    if (char === 'mom') {
      // Prominent top-back bun + shoulder hair so Mom never looks male
      ctx.beginPath();
      ctx.arc(0, -396 + breath * 0.4, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-dir * 42, -335 + breath * 0.4, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (char === 'sister') {
      // Distinct high twin ponytails with sky-blue hair ties for sister
      ctx.beginPath(); ctx.arc(-58, -352, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(58, -352, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(-44, -344, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(44, -344, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.hair;
    } else {
      ctx.beginPath();
      ctx.moveTo(-48, -310);
      ctx.quadraticCurveTo(-56, -230, -46, -185);
      ctx.lineTo(46, -185);
      ctx.quadraticCurveTo(56, -230, 48, -310);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.translate(0, breath * 0.5);
  ctx.fillStyle = pal.shirt;
  if (fem) {
    ctx.beginPath();
    ctx.moveTo(-34, -230);
    ctx.lineTo(34, -230);
    ctx.lineTo(40, -112);
    ctx.lineTo(-40, -112);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.roundRect(-38, -232, 76, 122, 22);
    ctx.fill();
    ctx.stroke();
  }

  if (char === 'mom') {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(-32, -230);
    ctx.lineTo(-12, -230);
    ctx.lineTo(38, -112);
    ctx.lineTo(16, -112);
    ctx.closePath();
    ctx.fill();
  }
  if (pal.tie) {
    ctx.fillStyle = pal.tie;
    ctx.beginPath();
    ctx.moveTo(-5, -214); ctx.lineTo(5, -214); ctx.lineTo(8, -162); ctx.lineTo(0, -150); ctx.lineTo(-8, -162);
    ctx.closePath(); ctx.fill();
  }
  if (pal.coat) {
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -214); ctx.lineTo(0, -112); ctx.stroke();
  }

  ctx.fillStyle = pal.collar;
  ctx.beginPath();
  ctx.arc(0, -230, 17, 0, Math.PI);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = pal.skin;
  ctx.fillRect(-11, -254, 22, 26);
  ctx.strokeRect(-11, -254, 22, 26);
  ctx.fillStyle = pal.skinShadow;
  ctx.fillRect(-10, -254, 20, 9);

  const actWave = isSpeaker ? Math.sin(frameTick * 0.16) * (6 + talkAmt * 14) : Math.sin(frameTick * 0.07) * 3;
  // Varied natural listener poses (no repetitive facepalm spam!)
  const effGesture = isSpeaker
    ? gesture
    : (emotion === "thinking" ? "thinking"
      : (emotion === "shocked" ? "shocked_hands"
        : (emotion === "sweat" || emotion === "crying" ? "shrug"
          : (emotion === "smug" || emotion === "angry" ? "crossed" : "idle"))));
  const shoulderX = fem ? 31 : 35;

  if (heldProp === 'phone' || heldProp === 'chai') {
    drawFilledArm(-dir * shoulderX, -214, -dir * 48, -172, -dir * 38, -135, pal, dir, 'none');
    drawFilledArm(dir * shoulderX, -214, dir * 60, -185, dir * 74, -220 + actWave * 0.3, pal, dir, heldProp);
  } else if (effGesture === 'point') {
    drawFilledArm(-dir * shoulderX, -214, -dir * 50, -172, -dir * 36, -135, pal, dir);
    drawFilledArm(dir * shoulderX, -214, dir * 70, -206 + actWave * 0.3, dir * 108, -214 + actWave * 0.4, pal, dir);
  } else if (effGesture === "thinking") {
    drawFilledArm(-dir * shoulderX, -214, -dir * 42, -172, dir * 10, -176, pal, dir);
    drawFilledArm(dir * shoulderX, -214, dir * 56, -238, dir * 16, -280, pal, dir);
  } else if (effGesture === "facepalm") {
    drawFilledArm(-dir * shoulderX, -214, -dir * 48, -172, -dir * 36, -132, pal, dir);
    drawFilledArm(dir * shoulderX, -214, dir * 68, -262, dir * 24, -312, pal, dir);
  } else if (effGesture === 'crossed') {
    drawFilledArm(-shoulderX, -214, -44, -180, 22, -182, pal, dir);
    drawFilledArm(shoulderX, -214, 44, -174, -22, -174, pal, dir);
  } else if (effGesture === 'shocked_hands') {
    drawFilledArm(-shoulderX, -214, -68, -238, -56, -286, pal, dir);
    drawFilledArm(shoulderX, -214, 68, -238, 56, -286, pal, dir);
  } else if (effGesture === 'shrug') {
    drawFilledArm(-shoulderX, -214, -56, -186, -70, -196, pal, dir);
    drawFilledArm(shoulderX, -214, 56, -186, 70, -196, pal, dir);
  } else if (effGesture === 'explain') {
    drawFilledArm(-shoulderX, -214, -58, -184 - actWave * 0.35, -74, -202 - actWave * 0.7, pal, dir);
    drawFilledArm(shoulderX, -214, 58, -184 + actWave * 0.35, 76, -200 + actWave * 0.7, pal, dir);
  } else {
    drawFilledArm(-shoulderX, -214, -46, -170, -38, -126, pal, dir);
    drawFilledArm(shoulderX, -214, 46, -170, 38, -126, pal, dir);
  }
  ctx.restore();

  const headY = -318;
  const headNod = isSpeaker ? (talkAmt * 6.0 + Math.sin(frameTick * 0.25) * talkAmt * 2.5) : (Math.sin(frameTick * 0.1) * 1.8);
  const headTilt = isSpeaker ? Math.sin(frameTick * 0.14) * 0.04 * (0.3 + talkAmt) : (isAngry ? dir * 0.035 : 0.01);

  ctx.save();
  ctx.translate(0, headY + headNod);
  ctx.rotate(headTilt);

  ctx.fillStyle = pal.skin;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, fem ? 64 : 68, 70, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fem ? 'rgba(244, 114, 182, 0.32)' : 'rgba(244, 114, 182, 0.20)';
  ctx.beginPath(); ctx.ellipse(-32, 14, 12, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(32, 14, 12, 7, 0, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = pal.hair;
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3.4;
  if (char === 'bro') {
    ctx.fillStyle = '#f87171';
    ctx.beginPath(); ctx.arc(0, -24, 66, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.fillRect(dir > 0 ? -90 : 44, -30, 46, 11); ctx.strokeRect(dir > 0 ? -90 : 44, -30, 46, 11);
  } else if (fem) {
    ctx.beginPath();
    ctx.moveTo(-64, -10);
    ctx.quadraticCurveTo(-56, -84, 0, -82);
    ctx.quadraticCurveTo(56, -84, 64, -10);
    ctx.quadraticCurveTo(60, 12, 52, 16);
    ctx.quadraticCurveTo(50, -28, 12, -44);
    ctx.quadraticCurveTo(-24, -34, -50, -26);
    ctx.quadraticCurveTo(-52, 12, -52, 16);
    ctx.quadraticCurveTo(-60, 12, -64, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (char === 'mom' || char === 'bhabhi') {
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.arc(0, -22, 4.8, 0, Math.PI * 2); ctx.fill();
      if (char === 'mom') {
        // Distinct glasses for Mom so she never looks like GF!
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 2.6;
        ctx.strokeRect(-37, -18, 32, 26);
        ctx.strokeRect(5, -18, 32, 26);
        ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(5, -6); ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.roundRect(26, -46, 16, 6, 3); ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(-66, -18);
    ctx.quadraticCurveTo(-55, -86, 0, -84);
    ctx.quadraticCurveTo(55, -86, 66, -18);
    ctx.quadraticCurveTo(20, -48, -22, -32);
    ctx.quadraticCurveTo(-48, -42, -66, -18);
    ctx.fill();
    ctx.stroke();
    if (char === 'villain') {
      // Moustache for Villain/Boss/Papa
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.roundRect(-22, 14, 44, 8, 4); ctx.fill();
    }
  }

  if (emotion === 'crying') {
    const tearY = ((frameTick * 1.4) % 28);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-22 + dir * 4, 12 + tearY, 3.5, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(18 + dir * 4, 12 + ((tearY + 14) % 28), 3.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (emotion === 'sweat' || emotion === 'shocked') {
    const dropOffset = (frameTick % 45) * 0.35;
    const sx = -dir * 48;
    const sy = -22 + dropOffset;
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 11);
    ctx.quadraticCurveTo(sx + 8, sy + 2, sx, sy + 8);
    ctx.quadraticCurveTo(sx - 8, sy + 2, sx, sy - 11);
    ctx.fill();
    ctx.stroke();
  } else if (emotion === 'angry') {
    const vx = -dir * 42;
    const vy = -38;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(vx - 8, vy - 2); ctx.lineTo(vx - 2, vy - 2); ctx.lineTo(vx - 2, vy - 8);
    ctx.moveTo(vx + 8, vy + 2); ctx.lineTo(vx + 2, vy + 2); ctx.lineTo(vx + 2, vy + 8);
    ctx.stroke();
  }

  // Eye Gaze: Looks at camera in Solo Close-Up, otherwise looks directly at the conversation partner!
  const eyeY = -4;
  const pupilX = isSoloCloseUp ? (dir * 1.5) : (dir * 6.5);
  const pupilY = isScared ? 1.5 : (isAngry ? -1 : 0);
  const isBlinking = (blinkTimer + (isSpeaker ? 0 : 45)) % 150 > 144;

  if (fem) {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-34, eyeY - 6); ctx.lineTo(-40, eyeY - 11); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(34, eyeY - 6); ctx.lineTo(40, eyeY - 11); ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.ellipse(-20, eyeY, 15, emotion === 'shocked' ? 18 : 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(20, eyeY, 15, emotion === 'shocked' ? 18 : 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  if (isBlinking && emotion === 'normal') {
    ctx.beginPath(); ctx.moveTo(-34, eyeY); ctx.lineTo(-6, eyeY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, eyeY); ctx.lineTo(34, eyeY); ctx.stroke();
  } else {
    ctx.fillStyle = '#0f172a';
    const pr = emotion === 'shocked' ? 4.2 : (isAngry ? 5.5 : 6.5);
    ctx.beginPath(); ctx.arc(-20 + pupilX, eyeY + pupilY, pr, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(20 + pupilX, eyeY + pupilY, pr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    const glint = emotion === "curious" ? 3.4 : 2.2;
    ctx.beginPath(); ctx.arc(-22 + pupilX, eyeY + pupilY - 2.5, glint, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(18 + pupilX, eyeY + pupilY - 2.5, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  const browLift = isSpeaker ? -talkAmt * 3.5 : 0;
  ctx.strokeStyle = pal.hair;
  ctx.lineWidth = fem ? 3.8 : 4.8;
  ctx.lineCap = 'round';
  if (emotion === 'angry') {
    ctx.beginPath(); ctx.moveTo(-36, eyeY - 23 + browLift); ctx.lineTo(-7, eyeY - 12 + browLift); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(36, eyeY - 23 + browLift); ctx.lineTo(7, eyeY - 12 + browLift); ctx.stroke();
  } else if (emotion === 'crying' || emotion === 'sweat') {
    ctx.beginPath(); ctx.moveTo(-36, eyeY - 13); ctx.lineTo(-10, eyeY - 24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(36, eyeY - 13); ctx.lineTo(10, eyeY - 24); ctx.stroke();
  } else if (emotion === 'smug') {
    ctx.beginPath(); ctx.moveTo(-34, eyeY - 22); ctx.lineTo(-8, eyeY - 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, eyeY - 23); ctx.lineTo(34, eyeY - 25); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(-34, eyeY - 19 + browLift); ctx.lineTo(-8, eyeY - 21 + browLift); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, eyeY - 21 + browLift); ctx.lineTo(34, eyeY - 19 + browLift); ctx.stroke();
  }

  const mouthY = 30;
  const isCrying = emotion === 'crying';
  const isShocked = emotion === 'shocked';
  ctx.strokeStyle = fem ? '#be123c' : '#334155';
  ctx.lineWidth = 3.2;

  if (isSpeaker && talkAmt > 0.08) {
    if (isAngry) {
      const h = 8 + talkAmt * 9;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(-14, mouthY - h * 0.5, 28, h, 5); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, mouthY); ctx.lineTo(13, mouthY); ctx.stroke();
    } else if (isCrying || isScared || isShocked) {
      const h = 7 + talkAmt * 13;
      const w = 10 + talkAmt * 5;
      ctx.fillStyle = '#881337';
      ctx.beginPath();
      ctx.moveTo(-w, mouthY + 4);
      ctx.quadraticCurveTo(0, mouthY - h * 1.15, w, mouthY + 4);
      ctx.quadraticCurveTo(0, mouthY + h * 0.55, -w, mouthY + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (talkAmt > 0.55 && emotion === 'smug') {
      ctx.fillStyle = '#881337';
      ctx.beginPath(); ctx.arc(0, mouthY - 5, 14, 0, Math.PI, false); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-9, mouthY - 5, 18, 4);
    } else {
      const h = 4 + talkAmt * 11;
      const w = 9 + (1 - talkAmt) * 5;
      ctx.fillStyle = '#881337';
      ctx.beginPath(); ctx.ellipse(0, mouthY, w, h, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  } else {
    if (isAngry) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(-13, mouthY - 4, 26, 9, 4); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-12, mouthY); ctx.lineTo(12, mouthY); ctx.stroke();
    } else if (emotion === 'smug') {
      ctx.beginPath();
      ctx.moveTo(-12, mouthY + 2);
      ctx.quadraticCurveTo(2, mouthY + 5, 14, mouthY - 6);
      ctx.stroke();
    } else if (isCrying) {
      ctx.beginPath();
      ctx.moveTo(-13, mouthY + 7);
      ctx.quadraticCurveTo(0, mouthY - 5, 13, mouthY + 7);
      ctx.stroke();
    } else if (isScared) {
      ctx.beginPath();
      ctx.moveTo(-12, mouthY + 4);
      ctx.quadraticCurveTo(-4, mouthY - 2, 0, mouthY + 4);
      ctx.quadraticCurveTo(4, mouthY + 9, 12, mouthY + 3);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-11, mouthY); ctx.lineTo(11, mouthY);
      ctx.stroke();
    }
  }

  ctx.restore(); // head
  ctx.restore(); // upper torso
  ctx.restore(); // character root
}

let currentLineDurationSec = 3.2;
function drawCleanSubtitlesAndPunch(text, char, punchText) {
  const W = canvas.width, H = canvas.height;
  const cleanPunch = sanitizePunchText(punchText);
  const elapsed = Math.max(0, (performance.now() - sceneStartTime) / 1000);

  if (cleanPunch) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 30px system-ui, -apple-system, sans-serif";
    const pw = Math.min(W - 70, ctx.measureText(cleanPunch).width + 48);
    const popScale = elapsed < 0.25 ? (0.85 + (elapsed / 0.25) * 0.15) : 1;
    ctx.translate(W * 0.5, H * 0.08 + 24);
    ctx.scale(popScale, popScale);
    ctx.fillStyle = "rgba(15, 23, 42, 0.90)";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-pw * 0.5, -24, pw, 48, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fef08a";
    ctx.fillText(cleanPunch, 0, 9);
    ctx.restore();
  }

  const clean = String(text || "")
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\bM\s+(mummy|mom|maine|main)\b/gi, 'Main $1')
    .replace(/\bgng\b/gi, 'gang')
    .trim();
  if (!clean) return;
  const speakerColors = {
    hero: "#60a5fa", bro: "#fbbf24", villain: "#f87171", mom: "#f472b6",
    bhabhi: "#c084fc", gf: "#fb7185", gf2: "#e879f9", sister: "#38bdf8", npc: "#34d399"
  };

  ctx.save();
  ctx.font = "800 28px system-ui, -apple-system, sans-serif";
  const words = clean.split(/\s+/);
  const activeWordIdx = Math.min(words.length - 1, Math.floor((elapsed / Math.max(0.8, currentLineDurationSec * 0.92)) * words.length));

  const lines = [];
  let curLine = [];
  let curW = 0;
  const maxLineW = W - 96;
  const spaceW = ctx.measureText(" ").width;

  words.forEach((w, idx) => {
    const ww = ctx.measureText(w).width;
    if (curW + ww > maxLineW && curLine.length > 0) {
      lines.push(curLine);
      curLine = [{ w, idx, ww }];
      curW = ww + spaceW;
    } else {
      curLine.push({ w, idx, ww });
      curW += ww + spaceW;
    }
  });
  if (curLine.length) lines.push(curLine);

  const lineH = 38;
  const boxH = lines.length * lineH + 26;
  const widest = Math.max(...lines.map(ln => ln.reduce((acc, item) => acc + item.ww + spaceW, -spaceW)));
  const boxW = Math.min(W - 40, widest + 52);
  const boxX = (W - boxW) * 0.5;
  const boxY = H - boxH - 36;

  ctx.fillStyle = "rgba(8, 12, 24, 0.90)";
  ctx.strokeStyle = speakerColors[char] || "#38bdf8";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(boxX, boxY, boxW, boxH, 16); ctx.fill(); ctx.stroke();

  ctx.textAlign = "left";
  lines.forEach((ln, li) => {
    const lineWidth = ln.reduce((acc, item) => acc + item.ww + spaceW, -spaceW);
    let drawX = (W - lineWidth) * 0.5;
    const drawY = boxY + 37 + li * lineH;
    ln.forEach((item) => {
      if (item.idx === activeWordIdx && isSpeakingNow) {
        ctx.fillStyle = "rgba(250, 204, 21, 0.24)";
        ctx.beginPath(); ctx.roundRect(drawX - 4, drawY - 26, item.ww + 8, 32, 7); ctx.fill();
        ctx.fillStyle = "#fde047";
      } else if (item.idx < activeWordIdx) {
        ctx.fillStyle = "#f8fafc";
      } else {
        ctx.fillStyle = "#cbd5e1";
      }
      ctx.fillText(item.w, drawX, drawY);
      drawX += item.ww + spaceW;
    });
  });
  ctx.restore();
}

function getCharEmotionForScene(scene, role, isSpeaker) {
  if (scene.reactions && scene.reactions[role]) return scene.reactions[role];
  return isSpeaker ? (scene.emotion || 'normal') : (scene.otherEmotion || 'normal');
}

function renderLoop() {
  frameTick++;
  try {
    blinkTimer++;
    const W = canvas.width, H = canvas.height, groundY = Math.round(H * 0.78);
    const elapsed = (performance.now() - sceneStartTime) / 1000;

    if (isSpeakingNow && analyser && timeDomainArray) {
      analyser.getByteTimeDomainData(timeDomainArray);
      let sqSum = 0;
      for (let i = 0; i < timeDomainArray.length; i++) {
        const v = (timeDomainArray[i] - 128) / 128;
        sqSum += v * v;
      }
      const rms = Math.sqrt(sqSum / timeDomainArray.length);
      const targetOpen = rms > 0.010 ? Math.min(1, 0.18 + (rms - 0.010) * 8.5) : 0;
      const smoothFactor = targetOpen > smoothedMouth ? 0.36 : 0.22;
      smoothedMouth += (targetOpen - smoothedMouth) * smoothFactor;
      mouthOpen = smoothedMouth;
    } else {
      smoothedMouth = 0;
      mouthOpen = 0;
    }

    const speaker = currentScene.char || 'hero';
    let castList = Array.isArray(currentScene.cast) && currentScene.cast.length >= 2
      ? currentScene.cast
      : [speaker, (currentScene.other && currentScene.other !== speaker) ? currentScene.other : (speaker === 'hero' ? 'bro' : 'hero')];
    if (!castList.includes(speaker)) castList = [speaker, ...castList.slice(0, 3)];

    const isMultiCast = castList.length >= 3;
    const shot = currentScene.shot === 'in' ? 'in' : (isMultiCast ? 'wide' : 'normal');
    const loc = currentScene.location || 'room';
    const lighting = currentScene.lighting || 'pastel';

    ctx.save();
    try {
      const speakerEm = getCharEmotionForScene(currentScene, speaker, true);
      if (speakerEm === 'angry' && elapsed < 0.45) {
        const shake = (1 - elapsed / 0.45) * 4.5;
        ctx.translate(Math.sin(frameTick * 1.7) * shake, Math.cos(frameTick * 1.9) * shake * 0.6);
      }

      const baseScale = H < 800 ? 0.84 : 1.08;
      const activeProp = currentScene.prop || 'none';
      const speakerGesture = currentScene.gesture || 'explain';

      if (shot === 'wide') {
        const t = easeOutCubic(Math.min(1, elapsed / 0.45));
        const camZoom = 1 - t * 0.12;
        ctx.translate(W * 0.5, groundY);
        ctx.scale(camZoom, camZoom);
        ctx.translate(-W * 0.5, -groundY);

        drawPastelEnvironment(loc, lighting);

        if (castList.length > 4) castList = [speaker, ...castList.filter(r => r !== speaker).slice(0, 3)];
        const isFour = castList.length >= 4;
        const slots = isFour ? [W * 0.14, W * 0.38, W * 0.62, W * 0.86] : [W * 0.19, W * 0.50, W * 0.81];
        const slotScale = isFour ? 0.80 : 0.90;
        const speakerIdx = castList.indexOf(speaker);

        // Everyone looks toward the active speaker!
        castList.forEach((role, idx) => {
          if (role === speaker) return;
          const lookDir = idx < speakerIdx ? 1 : -1;
          const roleEm = getCharEmotionForScene(currentScene, role, false);
          drawPastelCharacter(role, roleEm, "idle", 0, slots[idx], groundY, baseScale * slotScale, false, lookDir, "none", loc, false);
        });
        const spLook = speakerIdx === 0 ? 1 : (speakerIdx === slots.length - 1 ? -1 : 1);
        drawPastelCharacter(speaker, speakerEm, speakerGesture, mouthOpen, slots[speakerIdx], groundY, baseScale * (isFour ? 0.84 : 0.94), true, spLook, activeProp, loc, false);

      } else if (shot === 'in') {
        const leftSlot = castList[0] === speaker;
        const leftX = W * 0.28, rightX = W * 0.72;
        const t = easeOutCubic(Math.min(1, elapsed / 0.35));
        const zoom = 1 + t * 0.16;
        const speakerStartX = leftSlot ? leftX : rightX;
        const speakerSoloX = W * 0.50;
        const speakerX = speakerStartX + (speakerSoloX - speakerStartX) * t;

        ctx.translate(W * 0.5, groundY);
        ctx.scale(zoom, zoom);
        ctx.translate(-speakerX, -groundY);

        drawPastelEnvironment(loc, lighting);
        drawPastelCharacter(speaker, speakerEm, speakerGesture, mouthOpen, speakerX, groundY, baseScale, true, leftSlot ? 1 : -1, activeProp, loc, true);

      } else {
        // Stable Left/Right slot based on castList[0] vs castList[1] so nobody teleports!
        const leftX = W * 0.28, rightX = W * 0.72;
        const leftChar = castList[0];
        const rightChar = castList[1] || (leftChar === 'hero' ? 'bro' : 'hero');
        const leftIsSpeaker = speaker === leftChar;
        const leftEm = getCharEmotionForScene(currentScene, leftChar, leftIsSpeaker);
        const rightEm = getCharEmotionForScene(currentScene, rightChar, !leftIsSpeaker);

        drawPastelEnvironment(loc, lighting);
        if (leftIsSpeaker) {
          drawPastelCharacter(rightChar, rightEm, 'idle', 0, rightX, groundY, baseScale * 0.95, false, -1, 'none', loc, false);
          drawPastelCharacter(leftChar, leftEm, speakerGesture, mouthOpen, leftX, groundY, baseScale, true, 1, activeProp, loc, false);
        } else {
          drawPastelCharacter(leftChar, leftEm, 'idle', 0, leftX, groundY, baseScale * 0.95, false, 1, 'none', loc, false);
          drawPastelCharacter(rightChar, rightEm, speakerGesture, mouthOpen, rightX, groundY, baseScale, true, -1, activeProp, loc, false);
        }
      }
    } finally { ctx.restore(); }

    const cleanSub = String(currentScene.text || currentScene.dialogue || '').replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
    if (currentScene.sceneType === "flashback") {
      ctx.save();
      ctx.fillStyle = "rgba(245, 158, 11, 0.14)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
      ctx.beginPath(); ctx.roundRect(24, 24, 175, 36, 8); ctx.fill();
      ctx.fillStyle = "#fbbf24"; ctx.font = "900 17px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("⏪ FLASHBACK", 111, 48);
      ctx.restore();
    }
    drawWeatherEffects(loc, lighting, frameTick);
    drawCleanSubtitlesAndPunch(cleanSub, speaker, currentScene.punch || "");
  } catch (err) { console.warn('Frame render recovered:', err); }
  requestAnimationFrame(renderLoop);
}
renderLoop();

// =========================================================================
// AGENT 4: NATURAL HUMAN VOICE DIRECTOR + STRICT LIP-SYNC TRIMMER
// =========================================================================

function createRecordableFallbackBuffer(text = '', char = 'hero') {
  initAudio();
  const sr = audioCtx.sampleRate || 44100;
  const words = String(text || 'Haan bhai').trim().split(/\s+/);
  const secs = Math.max(1.5, Math.min(5.2, words.length * 0.34));
  const len = Math.floor(sr * secs);
  const buf = audioCtx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  const baseFreq = isFemaleChar(char) ? 235 : (char === 'bro' ? 165 : (char === 'villain' ? 115 : 140));
  const stepSamples = Math.max(1, Math.floor(len / Math.max(1, words.length)));

  for (let i = 0; i < len; i++) {
    const wordIdx = Math.floor(i / stepSamples);
    const posInWord = (i % stepSamples) / stepSamples;
    const env = posInWord < 0.78 ? Math.sin((posInWord / 0.78) * Math.PI) : 0;
    const pitchMod = baseFreq + ((wordIdx % 3) - 1) * 14 + Math.sin(i / sr * 18) * 6;
    const wave = Math.sin(2 * Math.PI * pitchMod * (i / sr)) * 0.55 + Math.sin(4 * Math.PI * pitchMod * (i / sr)) * 0.25;
    data[i] = wave * env * 0.22;
  }
  buf._ttsFallbackText = text;
  buf._ttsFallbackChar = char;
  return buf;
}

function trimDeadSilence(buf, isLastScene = false) {
  if (!buf || !buf.sampleRate) return buf;
  const sr = buf.sampleRate;
  const data = buf.getChannelData(0);
  // Higher threshold (0.022) cuts leading room-breath delay so voice & mouth start together!
  const threshold = 0.022;
  let start = 0, end = data.length - 1;
  while (start < end && Math.abs(data[start]) < threshold) start++;
  while (end > start && Math.abs(data[end]) < threshold) end--;
  start = Math.max(0, start - Math.floor(sr * 0.02));
  const tailPad = isLastScene ? 0.55 : 0.08;
  end = Math.min(data.length, end + Math.floor(sr * tailPad));
  const len = Math.max(200, end - start);
  const out = audioCtx.createBuffer(1, len, sr);
  const dst = out.getChannelData(0);
  for (let i = 0; i < len; i++) dst[i] = data[start + i] || 0;
  return out;
}

function prepareTextForTTS(rawText) {
  let hasCensor = false;
  let t = String(rawText || '')
    .replace(/\b(bsdk|mkc|bkl|mc|bc|bhosda|bhosdi|madarchod|behenchod|chutiya|gandu|lawde)\b/gi, () => { hasCensor = true; return '...'; })
    .replace(/\bfir\b/gi, 'phir')
    .replace(/\bkyu\b/gi, 'kyun')
    .replace(/\bnhi\b/gi, 'nahin')
    .replace(/\bpls\b/gi, 'please')
    .replace(/\btune\b/gi, 'toone')
    .replace(/\bshana\b/gi, 'shaana')
    .replace(/\bdhajjiyan\b/gi, 'dhajjiyaan');
  t = t.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+(lekin|par|magar|aur\s+tabhi|achanak)\s+/gi, ", $1 ");
  return { ttsText: t, hasCensor };
}

function playCensorBeep() {
  if (!audioCtx || !destNode) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1000, now);
  gain.gain.setValueAtTime(0.32, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  gain.connect(destNode);
  osc.start(now);
  osc.stop(now + 0.25);
}

async function fetchBackendRealisticTTS(scene, provider = 'edge', isLast = false) {
  if (provider === "neural") {
    try {
      const lCtrl = new AbortController();
      const lTimer = setTimeout(() => lCtrl.abort(), 8000);
      const lRes = await fetch("http://127.0.0.1:5050/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: lCtrl.signal,
        body: JSON.stringify({
          text: prepareTextForTTS(scene.text).ttsText,
          ttsHindi: scene.ttsText ? prepareTextForTTS(scene.ttsText).ttsText : "",
          char: scene.char,
          emotion: scene.emotion || "normal"
        })
      });
      clearTimeout(lTimer);
      if (lRes.ok) {
        const lArr = await lRes.arrayBuffer();
        if (lArr.byteLength > 600) {
          const dec = await audioCtx.decodeAudioData(lArr);
          return trimDeadSilence(dec, isLast);
        }
      }
    } catch {}
  }
  if (provider === "neural") {
    try {
      const lCtrl = new AbortController();
      const lTimer = setTimeout(() => lCtrl.abort(), 8000);
      const lRes = await fetch("http://127.0.0.1:5050/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: lCtrl.signal,
        body: JSON.stringify({
          text: prepareTextForTTS(scene.text).ttsText,
          ttsHindi: scene.ttsText ? prepareTextForTTS(scene.ttsText).ttsText : "",
          char: scene.char,
          emotion: scene.emotion || "normal"
        })
      });
      clearTimeout(lTimer);
      if (lRes.ok) {
        const lArr = await lRes.arrayBuffer();
        if (lArr.byteLength > 600) {
          const dec = await audioCtx.decodeAudioData(lArr);
          return trimDeadSilence(dec, isLast);
        }
      }
    } catch {}
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  const sKey = sarvamKeyInput ? sarvamKeyInput.value.trim() : '';
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        text: prepareTextForTTS(scene.text).ttsText,
        ttsHindi: scene.ttsText ? prepareTextForTTS(scene.ttsText).ttsText : "",
        char: scene.char,
        emotion: scene.emotion || "normal",
        provider,
        sarvamKey: sKey
      })
    });
    if (!res.ok) {
      let msg = `${provider.toUpperCase()} TTS HTTP ${res.status}`;
      try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
      throw new Error(msg);
    }
    const cType = res.headers.get('content-type') || '';
    const arr = await res.arrayBuffer();
    if (!cType.includes('audio') || arr.byteLength < 600) {
      throw new Error(`${provider.toUpperCase()} returned empty/non-audio (${arr.byteLength}B)`);
    }
    try {
      const decoded = await audioCtx.decodeAudioData(arr);
      return trimDeadSilence(decoded, isLast);
    } catch (decErr) {
      throw new Error("Audio decode failed: " + decErr.message);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBackendTTSPerScene(scenes, provider = "neural", partLabel = "") {
  const label = provider === "sarvam" ? "Sarvam AI Human Voice" : "Natural Hindi Neural";
  const buffers = new Array(scenes.length).fill(null);
  let completed = 0;
  let cursor = 0;
  const CONCURRENCY = provider === "sarvam" ? 2 : 1;

  async function worker() {
    while (cursor < scenes.length) {
      const idx = cursor++;
      const isLast = idx === scenes.length - 1;
      let audioBuf = null;
      let lastErr = "TTS failed";
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          audioBuf = await fetchBackendRealisticTTS(scenes[idx], provider, isLast);
          break;
        } catch (err) {
          lastErr = err.message;
          if (attempt < 2) await sleep(400);
        }
      }
      if (!audioBuf) throw new Error(`Line ${idx + 1} (${lastErr})`);
      buffers[idx] = audioBuf;
      completed++;
      setStatus(`⚡ [Fast Sound] ${label} ${partLabel} (${completed}/${scenes.length})...`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, scenes.length) }, () => worker()));
  return buffers;
}

function mapCharToGeminiActor(char) {
  return isFemaleChar(char) ? 'FemaleActor' : 'MaleActor';
}

async function fetchSingleLineGeminiAudio(sc, apiKey) {
  const actor = mapCharToGeminiActor(sc.char);
  const cue = sc.emotion === "angry" ? "(angry, intense) "
    : (sc.emotion === "sweat" || sc.emotion === "shocked" ? "(nervous, panicking) "
    : (sc.emotion === "crying" ? "(sad, emotional) "
    : (sc.emotion === "smug" ? "(teasing, sarcastic) " : "")));
  const lineText = `${actor}: ${cue}${prepareTextForTTS(sc.text).ttsText}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 35000);
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        action: "tts",
        geminiKey: apiKey,
        payload: {
          contents: [{ parts: [{ text: "Speak ONLY this single Indian Hinglish dialogue line naturally with authentic Hindi pronunciation and emotion:\n" + lineText }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  { speaker: "MaleActor", voiceConfig: { prebuiltVoiceConfig: { voiceName: (document.getElementById("geminiMaleVoice")?.value || "Puck") } } },
                  { speaker: "FemaleActor", voiceConfig: { prebuiltVoiceConfig: { voiceName: (document.getElementById("geminiFemaleVoice")?.value || "Aoede") } } }
                ]
              }
            }
          }
        }
      })
    });
    if (!res.ok) {
      let errDetail = `HTTP ${res.status}`;
      try { const eJson = await res.json(); if (eJson.error) errDetail = eJson.error; } catch {}
      throw new Error(errDetail);
    }
    const data = await res.json();
    const b64Audio = data.audioBase64 || data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64Audio) throw new Error(data.error || "No audio returned");
    const bin = atob(b64Audio);
    const samples = Math.floor(bin.length / 2);
    const buf = audioCtx.createBuffer(1, Math.max(100, samples), 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < samples; i++) {
      const lo = bin.charCodeAt(i * 2);
      const hi = bin.charCodeAt(i * 2 + 1);
      const val = (hi << 8) | lo;
      ch[i] = (val >= 0x8000 ? val - 0x10000 : val) / 32768;
    }
    return trimDeadSilence(buf, false);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGeminiFullScriptAudio(scenes, keysList, partLabel = "") {
  const buffers = new Array(scenes.length).fill(null);
  let completed = 0;
  let cursor = 0;
  let fatalErr = "Gemini TTS failed";
  const CONCURRENCY = Math.min(4, scenes.length);

  async function worker(workerId) {
    while (cursor < scenes.length) {
      const idx = cursor++;
      const sc = scenes[idx];
      let gotBuf = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const key = keysList[(idx + attempt + workerId) % keysList.length];
        try {
          gotBuf = await fetchSingleLineGeminiAudio(sc, key);
          break;
        } catch (err) {
          fatalErr = err.message;
          if (/429|quota|limit/i.test(err.message)) {
            setStatus(`⏳ [Sound Sync] Rate limit — waiting 12s before retry (${idx + 1}/${scenes.length})...`);
            await sleep(12000);
          } else {
            await sleep(600);
          }
        }
      }
      if (!gotBuf) throw new Error(`Line ${idx + 1} voice failed: ${fatalErr}`);
      buffers[idx] = gotBuf;
      completed++;
      setStatus(`🎯 [100% Sync Voice] Recorded ${partLabel} (${completed}/${scenes.length} exact lines)...`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, (_, w) => worker(w)));
  return buffers;
}

if (voiceEngineSelect) {
  const toggleGemVoices = () => {
    const wrap = document.getElementById("geminiVoiceWrap");
    if (wrap) wrap.style.display = voiceEngineSelect.value === "gemini" ? "grid" : "none";
  };
  voiceEngineSelect.addEventListener("change", toggleGemVoices);
  toggleGemVoices();
}

async function runSoundArtistAgent(scenes, partLabel = "") {
  setCrewState("sound", "active");
  const mode = (voiceEngineSelect?.value || "neural").toLowerCase();
  const keysList = apiKeyInput.value.split(",").map(k => k.trim()).filter(Boolean);
  const sKey = sarvamKeyInput ? sarvamKeyInput.value.trim() : "";

  // 1. Free Desi Hindi Neural Pro (100% Unlimited — NEVER falls back to Gemini 10/day quota limit!)
  if (mode === "neural") {
    const list = await fetchBackendTTSPerScene(scenes, "neural", partLabel);
    setCrewState("sound", "done");
    return list;
  }

  // 2. Sarvam AI Bulbul v3 (Auto-fallback to Free Neural if Sarvam credits run out)
  if (mode === "sarvam") {
    if (!sKey) throw new Error("Sarvam AI Key khali hai! Upar Sarvam AI Key box mein key dalo.");
    try {
      const list = await fetchBackendTTSPerScene(scenes, "sarvam", partLabel);
      setCrewState("sound", "done");
      return list;
    } catch (sarvamErr) {
      setStatus("⚠️ Sarvam credits/error (" + sarvamErr.message + "), switching to Free Neural...");
      const list = await fetchBackendTTSPerScene(scenes, "neural", partLabel);
      setCrewState("sound", "done");
      return list;
    }
  }

  // 3. Gemini 4-Actor Studio
  if (mode === "gemini") {
    if (!keysList.length) throw new Error("Gemini API Key khali hai! Upar Gemini API Key dalo.");
    const list = await fetchGeminiFullScriptAudio(scenes, keysList, partLabel);
    setCrewState("sound", "done");
    return list;
  }

  // 4. Auto Mode: Sarvam AI (if key) -> Free Desi Hindi Neural -> Gemini fallback
  if (sKey) {
    try {
      const list = await fetchBackendTTSPerScene(scenes, "sarvam", partLabel);
      setCrewState("sound", "done");
      return list;
    } catch (e) {
      setStatus("⚠️ Sarvam unavailable, switching to Free Desi Neural...");
    }
  }
  try {
    const list = await fetchBackendTTSPerScene(scenes, "neural", partLabel);
    setCrewState("sound", "done");
    return list;
  } catch (e) {
    if (keysList.length > 0) {
      setStatus("⚠️ Neural busy, switching to Gemini Studio...");
      const list = await fetchGeminiFullScriptAudio(scenes, keysList, partLabel);
      setCrewState("sound", "done");
      return list;
    }
    throw e;
  }
}

function splitAudioBufferByScenes(fullBuffer, scenes) {
  const sampleRate = fullBuffer.sampleRate;
  const channelData = fullBuffer.getChannelData(0);
  const totalSamples = channelData.length;
  const weights = scenes.map(s => Math.max(4, (s.text || "").length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const slices = [];
  let cursorSample = 0;

  for (let i = 0; i < scenes.length; i++) {
    if (i === scenes.length - 1) {
      slices.push(trimDeadSilence(extractSubBuffer(fullBuffer, cursorSample, totalSamples), true));
      break;
    }
    const idealEnd = Math.min(totalSamples - 1, cursorSample + Math.floor((weights[i] / totalWeight) * totalSamples));
    const searchRadius = Math.floor(sampleRate * 0.95);
    const minS = Math.max(cursorSample + Math.floor(sampleRate * 0.4), idealEnd - searchRadius);
    const maxS = Math.min(totalSamples - Math.floor(sampleRate * 0.4), idealEnd + searchRadius);

    // Find true quiet pause window (30ms RMS) closest to ideal split point
    let bestSample = idealEnd;
    let bestScore = Infinity;
    const win = Math.floor(sampleRate * 0.03);
    const step = Math.floor(sampleRate * 0.01);
    for (let pos = minS; pos < maxS; pos += step) {
      let sq = 0;
      for (let j = 0; j < win && pos + j < totalSamples; j++) {
        const v = channelData[pos + j];
        sq += v * v;
      }
      const rms = Math.sqrt(sq / win);
      const distPenalty = Math.abs(pos - idealEnd) / searchRadius * 0.012;
      const score = rms + distPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestSample = pos + Math.floor(win / 2);
      }
    }
    slices.push(trimDeadSilence(extractSubBuffer(fullBuffer, cursorSample, bestSample), false));
    cursorSample = bestSample;
  }
  return slices;
}

function extractSubBuffer(srcBuffer, startSample, endSample) {
  const sr = (srcBuffer && srcBuffer.sampleRate) ? srcBuffer.sampleRate : 44100;
  const len = Math.max(100, endSample - startSample);
  const sub = audioCtx.createBuffer(1, len, sr);
  const s = srcBuffer.getChannelData(0), d = sub.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = s[startSample + i] || 0;
  return sub;
}

function playAudioOnce(audioBuffer, onStartedCallback = null, charRole = (currentScene && currentScene.char) || 'hero') {
  initAudio();
  const safeBuf = (audioBuffer && audioBuffer.sampleRate) ? audioBuffer : createRecordableFallbackBuffer('Haan bhai', 'hero');
  return new Promise((resolve) => {
    // Hard-reset mouth state before new line starts
    smoothedMouth = 0;
    mouthOpen = 0;

    if (safeBuf._ttsFallbackText && typeof speechSynthesis !== 'undefined') {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(safeBuf._ttsFallbackText);
        u.lang = 'hi-IN';
        u.pitch = isFemaleChar(safeBuf._ttsFallbackChar) ? 1.25 : (safeBuf._ttsFallbackChar === 'bro' ? 1.12 : 0.95);
        u.rate = 1.04;
        speechSynthesis.speak(u);
      } catch {}
    }

    let resolved = false;
    const source = audioCtx.createBufferSource();
    source.buffer = safeBuf;
    currentLineDurationSec = safeBuf.duration || 3.0;

    // Real Multi-Band Vocal Tract Formant & Chest Filter (Converts female TTS into natural Male vs Female voices)
    const charFX = {
      hero:    { detune: -25,  rate: 1.02, chestFreq: 140, chestGain: 3.5,  formantCutFreq: 950,  formantCutGain: -1.5, clarityFreq: 2400, clarityGain: 2.5,  lpfFreq: 7500 },
      bro:     { detune: 35,   rate: 1.06, chestFreq: 175, chestGain: 1.5,  formantCutFreq: 1050, formantCutGain: 0.0,  clarityFreq: 2900, clarityGain: 3.5,  lpfFreq: 8000 },
      villain: { detune: -95,  rate: 0.97, chestFreq: 120, chestGain: 5.5,  formantCutFreq: 900,  formantCutGain: -2.5, clarityFreq: 2000, clarityGain: 2.0,  lpfFreq: 6500 },
      npc:     { detune: -45,  rate: 1.00, chestFreq: 150, chestGain: 2.5,  formantCutFreq: 980,  formantCutGain: -1.0, clarityFreq: 2500, clarityGain: 2.0,  lpfFreq: 7200 },
      gf:      { detune: 15,   rate: 1.03, chestFreq: 220, chestGain: 1.0,  formantCutFreq: 800,  formantCutGain: 0.0,  clarityFreq: 3100, clarityGain: 3.0,  lpfFreq: 8500 },
      gf2:     { detune: 45,   rate: 1.04, chestFreq: 240, chestGain: 0.0,  formantCutFreq: 800,  formantCutGain: 0.0,  clarityFreq: 3400, clarityGain: 3.5,  lpfFreq: 8500 },
      sister:  { detune: 75,   rate: 1.06, chestFreq: 250, chestGain: -1.0, formantCutFreq: 800,  formantCutGain: 0.0,  clarityFreq: 3600, clarityGain: 4.0,  lpfFreq: 9000 },
      mom:     { detune: -50,  rate: 0.98, chestFreq: 195, chestGain: 3.0,  formantCutFreq: 950,  formantCutGain: -1.0, clarityFreq: 2400, clarityGain: 1.5,  lpfFreq: 6800 },
      bhabhi:  { detune: -15,  rate: 1.01, chestFreq: 210, chestGain: 2.0,  formantCutFreq: 900,  formantCutGain: -0.5, clarityFreq: 2750, clarityGain: 2.5,  lpfFreq: 7500 }
    };
    const fx = charFX[charRole] || charFX.hero;
    source.detune.value = fx.detune;
    source.playbackRate.value = fx.rate;

    // 1. Male/Female Chest Resonance
    const chestShelf = audioCtx.createBiquadFilter();
    chestShelf.type = "lowshelf";
    chestShelf.frequency.value = fx.chestFreq;
    chestShelf.gain.value = fx.chestGain;

    // 2. Vocal Tract Formant Shift (Removes female throat resonance on male characters)
    const formantDip = audioCtx.createBiquadFilter();
    formantDip.type = "peaking";
    formantDip.frequency.value = fx.formantCutFreq;
    formantDip.Q.value = 1.6;
    formantDip.gain.value = fx.formantCutGain;

    // 3. Speech Clarity & Word Punch
    const clarityPeak = audioCtx.createBiquadFilter();
    clarityPeak.type = "peaking";
    clarityPeak.frequency.value = fx.clarityFreq;
    clarityPeak.Q.value = 1.3;
    clarityPeak.gain.value = fx.clarityGain;

    // 4. High-Frequency Breathiness Roll-off (Prevents feminine hiss on shifted male voices)
    const timbreLPF = audioCtx.createBiquadFilter();
    timbreLPF.type = "lowpass";
    timbreLPF.frequency.value = fx.lpfFreq;
    timbreLPF.Q.value = 0.7;

    // 5. Studio Broadcast Limiter / Compressor
    const voiceComp = audioCtx.createDynamicsCompressor();
    voiceComp.threshold.value = -16;
    voiceComp.knee.value = 10;
    voiceComp.ratio.value = 4.0;
    voiceComp.attack.value = 0.004;
    voiceComp.release.value = 0.11;

    const voiceBoost = audioCtx.createGain();
    voiceBoost.gain.value = 1.35;

    source.connect(chestShelf);
    chestShelf.connect(formantDip);
    formantDip.connect(clarityPeak);
    clarityPeak.connect(timbreLPF);
    timbreLPF.connect(voiceComp);
    voiceComp.connect(voiceBoost);
    voiceBoost.connect(analyser);
    analyser.connect(audioCtx.destination);
    analyser.connect(destNode);

    source.onended = () => {
      if (!resolved) {
        resolved = true;
        duckBGM(false);
        setTimeout(resolve, 220);
      }
    };

    // Start audio & switch scene at the EXACT same audioCtx timestamp so there is zero lip-sync delay!
    const startAt = audioCtx.currentTime + 0.02;
    source.start(startAt);
    setTimeout(() => {
      if (typeof onStartedCallback === 'function') onStartedCallback();
      duckBGM(true);
    }, 20);
  });
}

// =========================================================================
// AGENT 5: EDITOR & FINAL QC SUPERVISOR
// =========================================================================
async function createBulletproofRecorder() {
  const startTime = performance.now();

  if (typeof VideoEncoder !== 'undefined' && typeof Mp4Muxer !== 'undefined' && audioCtx) {
    try {
      const W = canvas.width % 2 === 0 ? canvas.width : canvas.width - 1;
      const H = canvas.height % 2 === 0 ? canvas.height : canvas.height - 1;
      const sr = audioCtx.sampleRate || 48000;
      const hasAudioEnc = typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined';

      const muxerOpts = {
        target: new Mp4Muxer.ArrayBufferTarget(),
        video: { codec: 'avc', width: W, height: H },
        fastStart: 'in-memory'
      };
      if (hasAudioEnc) muxerOpts.audio = { codec: 'aac', numberOfChannels: 1, sampleRate: sr };
      const muxer = new Mp4Muxer.Muxer(muxerOpts);

      const vEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => console.warn('VideoEncoder:', e)
      });
      vEncoder.configure({ codec: 'avc1.42001f', width: W, height: H, bitrate: 2_800_000, framerate: 30 });

      let aEncoder = null, pcmNode = null, audioTimestampUs = 0;
      if (hasAudioEnc) {
        aEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => console.warn('AudioEncoder:', e)
        });
        aEncoder.configure({ codec: 'mp4a.40.2', numberOfChannels: 1, sampleRate: sr, bitrate: 128000 });
        pcmNode = audioCtx.createScriptProcessor(4096, 1, 1);
        const silentTap = audioCtx.createGain();
        silentTap.gain.value = 0;
        if (analyser) analyser.connect(pcmNode);
        if (bgmGain) bgmGain.connect(pcmNode);
        pcmNode.connect(silentTap);
        silentTap.connect(audioCtx.destination);

        pcmNode.onaudioprocess = (ev) => {
          if (!aEncoder || aEncoder.state !== 'configured') return;
          const input = ev.inputBuffer.getChannelData(0);
          const copy = new Float32Array(input.length);
          copy.set(input);
          const ad = new AudioData({
            format: 'f32', sampleRate: sr, numberOfFrames: copy.length,
            numberOfChannels: 1, timestamp: audioTimestampUs, data: copy
          });
          aEncoder.encode(ad);
          ad.close();
          audioTimestampUs += Math.round((copy.length / sr) * 1_000_000);
        };
      }

      let frameIdx = 0;
      const fps = 30;
      const frameDurationUs = Math.round(1_000_000 / fps);
      const timer = setInterval(() => {
        if (vEncoder.state !== 'configured' || vEncoder.encodeQueueSize > 8) return;
        const vf = new VideoFrame(canvas, { timestamp: frameIdx * frameDurationUs, duration: frameDurationUs });
        vEncoder.encode(vf, { keyFrame: frameIdx % 60 === 0 });
        vf.close();
        frameIdx++;
      }, 1000 / fps);

      return {
        stop: async () => {
          clearInterval(timer);
          if (pcmNode) { try { pcmNode.disconnect(); } catch {} }
          await vEncoder.flush();
          vEncoder.close();
          if (aEncoder) { await aEncoder.flush(); aEncoder.close(); }
          muxer.finalize();
          const secs = Math.max(1, Math.round((performance.now() - startTime) / 1000));
          return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4', secs };
        }
      };
    } catch (err) {
      console.warn('MP4 encoder fallback:', err);
    }
  }

  const canvasStream = canvas.captureStream(30);
  const videoTrack = canvasStream.getVideoTracks()[0];
  const audioTracks = destNode ? destNode.stream.getAudioTracks() : [];
  const combined = new MediaStream([videoTrack, ...audioTracks]);
  const rec = new MediaRecorder(combined, { videoBitsPerSecond: 2_800_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
  rec.start(500);

  return {
    stop: () => new Promise((resolve) => {
      rec.onstop = () => {
        const secs = Math.max(1, Math.round((performance.now() - startTime) / 1000));
        resolve({ blob: new Blob(chunks, { type: 'video/webm' }), ext: 'webm', secs });
      };
      rec.stop();
    })
  };
}

function triggerAutoDownload(blob, filename) {
  if (!blob || blob.size < 5000) {
    setStatus('⚠️ Video file too small — try Preview Cut first.');
    return;
  }
  const url = URL.createObjectURL(blob);
  downloadLink.href = url;
  downloadLink.download = filename;
  downloadLink.classList.remove('hidden');
  setTimeout(() => downloadLink.click(), 120);
}

async function renderSinglePart(scenes, partNum, totalParts, recordVideo = true, autoSave = false) {
  const litScenes = runContinuityAndCostumeSupervisor(scenes, topicInput.value.trim());
  const partLabel = totalParts > 1 ? `[Part ${partNum}/${totalParts}]` : "";
  const BATCH_SIZE = 16;

  setCrewState("sound", "active");
  const allAudio = new Array(litScenes.length).fill(null);
  let reusedCount = 0;

  for (let i = 0; i < litScenes.length; i++) {
    if (activeProjectAudioBlobs[i]) {
      try {
        const arr = await activeProjectAudioBlobs[i].arrayBuffer();
        allAudio[i] = await audioCtx.decodeAudioData(arr);
        reusedCount++;
      } catch {
        activeProjectAudioBlobs[i] = null;
      }
    }
  }
  if (reusedCount > 0) {
    setStatus(`⚡ [Checkpoint Resume] ${reusedCount}/${litScenes.length} saved voices loaded! Continuing...`);
  }

  for (let start = 0; start < litScenes.length; start += BATCH_SIZE) {
    const end = Math.min(litScenes.length, start + BATCH_SIZE);
    const missingIndices = [];
    for (let idx = start; idx < end; idx++) {
      if (!allAudio[idx]) missingIndices.push(idx);
    }
    if (missingIndices.length === 0) continue;

    const subScenes = missingIndices.map(idx => litScenes[idx]);
    const batchLabel = `${partLabel} [Voice ${missingIndices[0] + 1}-${missingIndices[missingIndices.length - 1] + 1}/${litScenes.length}]`;
    const batchAudio = await runSoundArtistAgent(subScenes, batchLabel);

    missingIndices.forEach((origIdx, bIdx) => {
      allAudio[origIdx] = batchAudio[bIdx];
      try { activeProjectAudioBlobs[origIdx] = audioBufferToWavBlob(batchAudio[bIdx]); } catch {}
    });

    const doneVoices = allAudio.filter(Boolean).length;
    await saveCheckpoint({
      stage: 'sound',
      stepLabel: `Sound (${doneVoices}/${litScenes.length} voices)`,
      audioBlobs: [...activeProjectAudioBlobs],
      status: 'wip'
    });
  }
  setCrewState("sound", "done");

  setCrewState("editor", "active");
  await saveCheckpoint({ stage: 'sound', stepLabel: 'Video Exporting...', audioBlobs: [...activeProjectAudioBlobs], status: 'wip' });

  let recorderSession = recordVideo ? await createBulletproofRecorder() : null;
  startAdaptiveBGM();

  for (let i = 0; i < litScenes.length; i++) {
    const sc = litScenes[i];
    const buf = customMicBuffers[i] || allAudio[i];
    setStatus(`✂️ [Editor] Shooting ${i + 1}/${litScenes.length} [${sc.location.toUpperCase()}] ${partLabel}...`);
    await playAudioOnce(buf, () => {
      currentScene = sc;
      sceneStartTime = performance.now();
      playSFX(sc.sfx);
      if (prepareTextForTTS(sc.text).hasCensor) setTimeout(playCensorBeep, 350);
    }, sc.char);
  }

  stopAdaptiveBGM();

  if (recorderSession) {
    setStatus(`📦 [Editor] Finalizing Continuous Video ${partLabel}...`);
    const { blob, ext, secs } = await recorderSession.stop();
    setCrewState("editor", "done");
    const fname = `storytoon_${APP_VERSION}_${secs}s.${ext}`;
    await saveCheckpoint({
      stage: 'complete',
      stepLabel: `Complete (${secs}s)`,
      videoBlob: blob,
      videoExt: ext,
      videoSecs: secs,
      status: 'complete'
    });
    if (autoSave) triggerAutoDownload(blob, fname);
    else {
      downloadLink.href = URL.createObjectURL(blob);
      downloadLink.download = fname;
      downloadLink.classList.remove("hidden");
    }
    return { secs, sizeKB: Math.round(blob.size / 1024), ext };
  }
  setCrewState("editor", "done");
  return { secs: 0, sizeKB: 0, ext: "webm" };
}

document.getElementById('oneClickAutoBtn').onclick = async () => {
  if (isPlayingSequence) return;
  const rawKeys = apiKeyInput.value.split(",").map(k => k.trim()).filter(Boolean);
  const key = rawKeys[0] || "";

  if (inputMode === "custom") {
    let customScenes;
    try {
      setCrewState("reset");
      setCrewState("writer", "active");
      customScenes = parseCustomUserScript(customScriptInput.value);
      setCrewState("writer", "done");
      setCrewState("director", "done");
    } catch (err) {
      return setStatus(`Script Error: ${err.message}`);
    }
    isPlayingSequence = true;
    initAudio();
    downloadLink.classList.add("hidden");
    try {
      const prepared = runContinuityAndCostumeSupervisor(customScenes, customScriptInput.value);
      scriptEditor.value = JSON.stringify(prepared, null, 2);
      if (prepared[0]) { currentScene = prepared[0]; sceneStartTime = performance.now(); }
      renderMicControls();
      const { secs, sizeKB, ext } = await renderSinglePart(prepared, 1, 1, true, true);
      setStatus(`🎉 Custom Script Video Ready! (${secs}s • ${sizeKB} KB ${ext.toUpperCase()})`);
    } catch (err) {
      setStatus(`Production Error: ${err.message}`);
    } finally {
      isPlayingSequence = false;
    }
    return;
  }

  const topic = topicInput.value.trim();
  const sKeyCheck = sarvamKeyInput ? sarvamKeyInput.value.trim() : '';
  if (!key && !sKeyCheck) return setStatus('Enter Gemini API Key or Sarvam AI Key first!');
  if (!topic) return setStatus('Enter a Story Topic first!');

  const { totalParts, targetLines } = parseEpisodeConfig();
  if (!activeProjectId) activeProjectId = 'proj_' + Date.now();
  activeProjectAudioBlobs = [];
  isPlayingSequence = true;
  initAudio();
  downloadLink.classList.add('hidden');
  Object.keys(customMicBuffers).forEach(k => delete customMicBuffers[k]);

  let prevEnding = '';
  try {
    for (let part = 1; part <= totalParts; part++) {
      const scenes = await runPreProductionCrew(key, topic, part, totalParts, prevEnding, targetLines);
      scriptEditor.value = JSON.stringify(scenes, null, 2);
      if (scenes[0]) { currentScene = scenes[0]; sceneStartTime = performance.now(); }
      renderMicControls();
      prevEnding = scenes.slice(-2).map(s => s.text).join(' ');

      const { secs, sizeKB, ext } = await renderSinglePart(scenes, part, totalParts, true, true);
      setStatus(`✅ Part ${part}/${totalParts} Wrapped! (${secs}s • ${sizeKB} KB ${ext.toUpperCase()})`);
      if (part < totalParts) await sleep(1500);
    }
    setStatus(`🎉 IT'S A WRAP! All ${totalParts} Episode(s) produced & saved in Downloads!`);
  } catch (err) {
    setStatus(`Production Error: ${err.message}`);
  } finally {
    isPlayingSequence = false;
  }
};

document.getElementById('generateScriptBtn').onclick = async () => {
  if (isPlayingSequence) return;
  if (inputMode === "custom") {
    try {
      setCrewState("reset");
      setCrewState("writer", "done");
      setCrewState("director", "done");
      const parsed = parseCustomUserScript(customScriptInput.value);
      const prepared = runContinuityAndCostumeSupervisor(parsed, customScriptInput.value);
      scriptEditor.value = JSON.stringify(prepared, null, 2);
      if (prepared[0]) { currentScene = prepared[0]; sceneStartTime = performance.now(); }
      renderMicControls();
      setStatus(`✅ Custom Script Prepared! (${prepared.length} shots ready to shoot).`);
    } catch (err) { setStatus(`Script Error: ${err.message}`); }
    return;
  }
  const rawKeys = apiKeyInput.value.split(",").map(k => k.trim()).filter(Boolean);
  const key = rawKeys[0] || "";
  const topic = topicInput.value.trim();
  if (!key || !topic) return setStatus('Enter API Key & Topic first!');
  const { targetLines } = parseEpisodeConfig();
  try {
    const scenes = await runPreProductionCrew(key, topic, 1, 1, '', targetLines);
    scriptEditor.value = JSON.stringify(scenes, null, 2);
    if (scenes[0]) { currentScene = scenes[0]; sceneStartTime = performance.now(); }
    renderMicControls();
    setStatus(`✅ Pre-Production Done! (${scenes.length} shots ready).`);
  } catch (err) { setStatus(`Crew Error: ${err.message}`); }
};

document.getElementById('playRecordBtn').onclick = async () => {
  if (isPlayingSequence) return;
  let scenes;
  try { scenes = JSON.parse(scriptEditor.value); } catch { return setStatus('Invalid JSON script!'); }
  isPlayingSequence = true; initAudio();
  try {
    const { secs, sizeKB, ext } = await renderSinglePart(scenes, 1, 1, true, true);
    setStatus(`✅ Exported ${ext.toUpperCase()} (${secs}s • ${sizeKB} KB)!`);
  } catch (err) { setStatus(`Error: ${err.message}`); }
  finally { isPlayingSequence = false; }
};

document.getElementById('previewOnlyBtn').onclick = async () => {
  if (isPlayingSequence) return;
  let scenes;
  try { scenes = JSON.parse(scriptEditor.value); } catch { return setStatus('Invalid JSON script!'); }
  isPlayingSequence = true; initAudio();
  try { await renderSinglePart(scenes, 1, 1, false, false); setStatus('Preview Cut finished!'); }
  catch (err) { setStatus(`Error: ${err.message}`); }
  finally { isPlayingSequence = false; }
};

renderMicControls();
// =========================================================================
// INDEXEDDB PROJECT DASHBOARD & STEP-BY-STEP CHECKPOINT ENGINE
// =========================================================================
let activeProjectId = null;
let activeProjectAudioBlobs = [];
let dashboardTab = 'wip';
let studioDB = null;

function openStudioDB() {
  return new Promise((resolve, reject) => {
    if (studioDB) return resolve(studioDB);
    const req = indexedDB.open('StoryToonStudioDB', 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
    };
    req.onsuccess = (e) => { studioDB = e.target.result; resolve(studioDB); };
    req.onerror = () => reject(req.error);
  });
}

async function dbSaveProject(proj) {
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    tx.objectStore('projects').put(proj);
    tx.oncomplete = () => resolve(proj);
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGetProject(id) {
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const req = tx.objectStore('projects').get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function dbGetAllProjects() {
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const req = tx.objectStore('projects').getAll();
    req.onsuccess = () => {
      const list = (req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

async function dbDeleteProject(id) {
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    tx.objectStore('projects').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function audioBufferToWavBlob(buffer) {
  const numCh = 1;
  const sr = buffer.sampleRate || 24000;
  const samples = buffer.getChannelData(0);
  const dataLen = samples.length * 2;
  const ab = new ArrayBuffer(44 + dataLen);
  const view = new DataView(ab);
  const wr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  wr(0, 'RIFF'); view.setUint32(4, 36 + dataLen, true); wr(8, 'WAVE');
  wr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true); view.setUint32(28, sr * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  wr(36, 'data'); view.setUint32(40, dataLen, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }
  return new Blob([ab], { type: 'audio/wav' });
}

async function saveCheckpoint(updates = {}) {
  const creator = (document.getElementById('creatorNameInput')?.value || localStorage.getItem('st_creator_name') || 'Creator').trim();
  if (!activeProjectId) activeProjectId = 'proj_' + Date.now();
  const existing = (await dbGetProject(activeProjectId)) || {};
  let currentScenes = existing.scenes || [];
  try { currentScenes = JSON.parse(scriptEditor.value); } catch {}

  const proj = {
    id: activeProjectId,
    creator,
    title: (topicInput.value || existing.title || 'Untitled Story').trim().slice(0, 65),
    topic: topicInput.value.trim(),
    format: formatSelect.value,
    episodeMode: episodeModeSelect.value,
    tone: toneSelect.value,
    voiceEngine: voiceEngineSelect.value,
    scenes: currentScenes,
    stage: updates.stage || existing.stage || 'draft',
    stepLabel: updates.stepLabel || existing.stepLabel || 'Script Ready',
    audioBlobs: updates.audioBlobs !== undefined ? updates.audioBlobs : (existing.audioBlobs || []),
    videoBlob: updates.videoBlob !== undefined ? updates.videoBlob : (existing.videoBlob || null),
    videoExt: updates.videoExt || existing.videoExt || 'mp4',
    videoSecs: updates.videoSecs || existing.videoSecs || 0,
    status: updates.status || existing.status || 'wip',
    updatedAt: Date.now()
  };
  await dbSaveProject(proj);
  await refreshDashboardUI();
  return proj;
}

async function refreshDashboardUI() {
  const listBox = document.getElementById('projectListBox');
  if (!listBox) return;
  const all = await dbGetAllProjects();
  const wipList = all.filter(p => p.status !== 'complete');
  const doneList = all.filter(p => p.status === 'complete');

  const wipEl = document.getElementById('wipCount');
  const doneEl = document.getElementById('doneCount');
  if (wipEl) wipEl.textContent = wipList.length;
  if (doneEl) doneEl.textContent = doneList.length;

  const items = dashboardTab === 'complete' ? doneList : wipList;
  if (items.length === 0) {
    listBox.innerHTML = `<div style="font-size:0.75rem;color:#64748b;text-align:center;padding:12px;">${dashboardTab === 'complete' ? 'Abhi koi complete video nahi hai.' : 'Koi adhura project nahi hai. Naya topic likhkar Action dabao!'}</div>`;
    return;
  }

  listBox.innerHTML = '';
  items.forEach(p => {
    const row = document.createElement('div');
    row.className = 'proj-item';
    const savedVoices = Array.isArray(p.audioBlobs) ? p.audioBlobs.filter(Boolean).length : 0;
    const totalLines = Array.isArray(p.scenes) ? p.scenes.length : 0;
    const timeStr = new Date(p.updatedAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const meta = document.createElement('div');
    meta.className = 'proj-meta';
    meta.innerHTML = `
      <div class="proj-title">${p.title || 'Untitled Story'}</div>
      <div class="proj-sub">${timeStr} • ${totalLines} Scenes • ${savedVoices}/${totalLines} Voices Saved</div>
      <span class="proj-badge ${p.status === 'complete' ? 'done' : 'wip'}">${p.status === 'complete' ? '✅ Complete (' + (p.videoSecs || 0) + 's)' : '⏸ Atka Hua: ' + (p.stepLabel || p.stage)}</span>
    `;

    const acts = document.createElement('div');
    acts.className = 'proj-actions';

    if (p.status === 'complete' && p.videoBlob) {
      const dlBtn = document.createElement('button');
      dlBtn.className = 'btn tiny';
      dlBtn.style.cssText = 'background:#10b981;color:#fff;';
      dlBtn.textContent = '⬇ Download';
      dlBtn.onclick = () => {
        const url = URL.createObjectURL(p.videoBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `storytoon_${p.id}.${p.videoExt || 'mp4'}`;
        a.click();
        setStatus(`⬇ Downloading "${p.title}"...`);
      };
      acts.appendChild(dlBtn);
    }

    const editBtn = document.createElement('button');
    editBtn.className = 'btn tiny';
    editBtn.style.cssText = 'background:#2563eb;color:#fff;';
    editBtn.textContent = p.status === 'complete' ? '✏️ Edit' : '▶ Edit / Continue';
    editBtn.onclick = () => loadAndResumeProject(p.id);
    acts.appendChild(editBtn);

    const delBtn = document.createElement('button');
    delBtn.className = 'btn tiny';
    delBtn.style.cssText = 'background:#334155;color:#f87171;';
    delBtn.textContent = '🗑';
    delBtn.onclick = async () => { await dbDeleteProject(p.id); refreshDashboardUI(); };
    acts.appendChild(delBtn);

    row.appendChild(meta);
    row.appendChild(acts);
    listBox.appendChild(row);
  });
}

async function loadAndResumeProject(id) {
  const p = await dbGetProject(id);
  if (!p) return setStatus('Project not found!');
  activeProjectId = p.id;
  topicInput.value = p.topic || p.title || '';
  if (p.format) { formatSelect.value = p.format; applyFormat(); }
  if (p.episodeMode) episodeModeSelect.value = p.episodeMode;
  if (p.tone) toneSelect.value = p.tone;
  if (p.voiceEngine) voiceEngineSelect.value = p.voiceEngine;

  activeProjectAudioBlobs = Array.isArray(p.audioBlobs) ? [...p.audioBlobs] : [];
  if (Array.isArray(p.scenes) && p.scenes.length > 0) {
    scriptEditor.value = JSON.stringify(p.scenes, null, 2);
    currentScene = p.scenes[0];
    sceneStartTime = performance.now();
    renderMicControls();
  }

  setCrewState('reset');
  if (['writer', 'director', 'costume', 'sound', 'complete'].includes(p.stage)) setCrewState('writer', 'done');
  if (['director', 'costume', 'sound', 'complete'].includes(p.stage)) setCrewState('director', 'done');
  if (['costume', 'sound', 'complete'].includes(p.stage)) setCrewState('light', 'done');
  if (p.stage === 'complete') { setCrewState('sound', 'done'); setCrewState('editor', 'done'); }

  const savedVoices = activeProjectAudioBlobs.filter(Boolean).length;
  const totalLines = (p.scenes || []).length;

  document.querySelector('.control-card')?.scrollIntoView({ behavior: 'smooth' });

  if (totalLines > 0 && ['costume', 'sound', 'complete'].includes(p.stage)) {
    setStatus(`📂 Loaded "${p.title}"! ${savedVoices}/${totalLines} voices saved — "Shoot & Export Current" dabao wahin se continue karne ke liye!`);
  } else if (totalLines > 0 && p.stage === 'writer') {
    setStatus(`📂 Loaded "${p.title}" (Writer Done)! Ab "Shoot & Export Current" dabao aage chalane ke liye.`);
  } else {
    setStatus(`📂 Loaded "${p.title}"! Ab "Action!" dabao.`);
  }
}

const creatorInput = document.getElementById('creatorNameInput');
if (creatorInput) {
  creatorInput.value = localStorage.getItem('st_creator_name') || '';
  creatorInput.addEventListener('change', () => {
    localStorage.setItem('st_creator_name', creatorInput.value.trim());
  });
}
const tabWipBtn = document.getElementById('tabWipBtn');
const tabDoneBtn = document.getElementById('tabDoneBtn');
if (tabWipBtn && tabDoneBtn) {
  tabWipBtn.onclick = () => {
    dashboardTab = 'wip';
    tabWipBtn.classList.add('active');
    tabDoneBtn.classList.remove('active');
    refreshDashboardUI();
  };
  tabDoneBtn.onclick = () => {
    dashboardTab = 'complete';
    tabDoneBtn.classList.add('active');
    tabWipBtn.classList.remove('active');
    refreshDashboardUI();
  };
}
const newProjBtn = document.getElementById('newProjectBtn');
if (newProjBtn) {
  newProjBtn.onclick = () => {
    activeProjectId = 'proj_' + Date.now();
    activeProjectAudioBlobs = [];
    topicInput.value = '';
    setCrewState('reset');
    setStatus('🆕 Naya Project shuru! Topic likho aur Action dabao.');
  };
}

refreshDashboardUI();
