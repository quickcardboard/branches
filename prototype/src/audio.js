/* ---------- audio: chimes and piano in a pentatonic key ---------- */
let AC = null, master, reverbIn, muted = false;
const BPM = 72, BEAT = 60 / BPM, BAR = BEAT * 4;
const CHORDS = [
  { pad: [50, 57, 61, 64], arp: [62, 66, 69, 73, 76], start: 0 },
  { pad: [47, 54, 57, 62], arp: [59, 62, 66, 69, 74], start: 3 },
  { pad: [43, 50, 54, 59], arp: [55, 59, 62, 66, 69], start: 1 },
  { pad: [45, 52, 57, 59], arp: [57, 59, 64, 66, 69], start: 2 },
];
const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
let chordIdx = 0, nextBarTime = 0, barCount = 0;
function initAudio() {
  AC = new (window.AudioContext || window.webkitAudioContext)();
  master = AC.createGain(); master.gain.value = muted ? 0 : 0.8;
  const comp = AC.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
  master.connect(comp); comp.connect(AC.destination);
  const conv = AC.createConvolver();
  const len = Math.floor(AC.sampleRate * 3.2), buf = AC.createBuffer(2, len, AC.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
  conv.buffer = buf;
  reverbIn = AC.createGain(); reverbIn.gain.value = 0.5;
  const wet = AC.createGain(); wet.gain.value = 0.55;
  reverbIn.connect(conv); conv.connect(wet); wet.connect(comp);
  nextBarTime = AC.currentTime + 0.15;
  setInterval(scheduler, 120);
}
function send(node, verb = 1) { node.connect(master); if (verb) { const g = AC.createGain(); g.gain.value = verb; node.connect(g); g.connect(reverbIn); } }
function tone(freq, t0, dur, gain, type = 'sine', dest = null, attack = 0.004) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); if (dest) g.connect(dest); else send(g);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function voice(name, midi, vel = 1, when = 0) {
  if (!AC || muted) return;
  const t = Math.max(AC.currentTime, when) + 0.005, f = mtof(midi), v = 0.22 * vel;
  if (name === 'bell') { tone(f, t, 3.2, v); tone(f * 2.76, t, 1.3, v * 0.35); tone(f * 5.4, t, 0.5, v * 0.15); }
  else if (name === 'celesta') { tone(f * 2, t, 1.5, v * 0.8); tone(f * 8, t, 0.25, v * 0.12); }
  else if (name === 'kalimba') { tone(f, t, 1.0, v); tone(f * 6.1, t, 0.12, v * 0.2); }
  else if (name === 'chime') { tone(f * 2, t, 2.4, v * 0.35); tone(f * 4.2, t, 0.9, v * 0.08); }
  else if (name === 'snip') { tone(f * 4, t, 0.06, v * 0.5, 'square'); tone(f * 6, t + 0.03, 0.05, v * 0.35, 'square'); }
  else if (name === 'thud') {
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; send(lp, 0.3);
    tone(f / 2, t, 0.45, v * 0.9, 'triangle', lp);
  } else {
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; send(lp, 0.8);
    tone(f, t, 1.8, v * 0.9, 'triangle', lp); tone(f * 2, t, 0.7, v * 0.25, 'sine', lp); tone(f * 3, t, 0.3, v * 0.08, 'sine', lp);
  }
}
function pad(chord, t0) {
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; send(lp, 0.9);
  for (const m of chord.pad) for (const det of [-4, 4]) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'triangle'; o.frequency.value = mtof(m); o.detune.value = det;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.018, t0 + 1.8);
    g.gain.linearRampToValueAtTime(0.0001, t0 + BAR * 2 + 1.2);
    o.connect(g); g.connect(lp); o.start(t0); o.stop(t0 + BAR * 2 + 1.4);
  }
}
function scheduler() {
  while (nextBarTime < AC.currentTime + 0.5) {
    const t = nextBarTime;
    if (barCount % 2 === 0) { chordIdx = (barCount / 2) % CHORDS.length; pad(CHORDS[chordIdx], t); }
    const ch = CHORDS[chordIdx];
    const pattern = barCount % 2 === 0 ? [0, 2, 1, 3] : [4, 2, 3, 1];
    pattern.forEach((k, i) => voice('piano', ch.arp[k], 0.28, t + i * BEAT));
    if (barCount % 4 === 3) voice('piano', ch.arp[4] + 12, 0.16, t + BEAT * 3.5);
    barCount++; nextBarTime += BAR;
  }
}
function chainNote(f, chain, extra = 0) {
  const idx = Math.min(SCALE.length - 1, CHORDS[chordIdx].start + chain.step + extra);
  voice(f.type.voice, SCALE[idx], 0.9);
}
let lastChime = 0;
function leafChime() {
  if (!AC) return; const now = performance.now(); if (now - lastChime < 140) return; lastChime = now;
  voice('chime', SCALE[4 + Math.floor(fxRand() * 6)], 0.35);
}

