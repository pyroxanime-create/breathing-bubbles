const breathRings = document.getElementById("breathRings");
const statusLabel = document.getElementById("status");
const scoreLabel = document.getElementById("score");
const hint = document.getElementById("hint");
const pauseOverlay = document.getElementById("pauseOverlay");
const resumeBtn = document.getElementById("resumeBtn");
const exitBtn = document.getElementById("exitBtn");
const finishOverlay = document.getElementById("finishOverlay");
const restartBtn = document.getElementById("restartBtn");
const inhaleBtn = document.getElementById("inhaleBtn");
const exhaleBtn = document.getElementById("exhaleBtn");
const pauseBtn = document.getElementById("pauseBtn");

const inhaleDuration = 5.0;
const exhaleDuration = 7.0;
const popWindow = 1.0;

const state = {
  mode: "auto",
  holding: false,
  breathe: 0,
  time: 0,
  lastTime: 0,
  audioStarted: false,
  paused: false,
  score: 0,
  lastPhase: 0,
  lastBreathe: 0,
  popReady: false,
  popClaimed: false,
  completed: false,
  musicTimer: null,
};

const ease = (t) => t * t * (3 - 2 * t);

function setBreath(value) {
  const clamped = Math.max(0, Math.min(1, value));
  breathRings.style.setProperty("--breath", ease(clamped));
}

function hideHint() {
  if (hint && !hint.classList.contains("is-hidden")) {
    hint.classList.add("is-hidden");
  }
}

function updateStatus(text) {
  statusLabel.textContent = text;
}

function updateScore() {
  scoreLabel.textContent = `Score ${state.score}`;
  if (!state.completed && state.score >= 15) {
    state.completed = true;
    state.paused = true;
    finishOverlay.classList.add("is-visible");
    finishOverlay.setAttribute("aria-hidden", "false");
    setActiveButton(null);
    setPopReady(false);
  }
}

function triggerPop() {
  breathRings.classList.remove("pop");
  void breathRings.offsetWidth;
  breathRings.classList.add("pop");
}

function setPopReady(isReady) {
  state.popReady = isReady;
  breathRings.classList.toggle("ready", isReady);
}

function setActiveButton(activeButton) {
  [inhaleBtn, exhaleBtn, pauseBtn].forEach((btn) => {
    btn.classList.toggle("is-active", btn === activeButton);
  });
}

function updateBreathing(dt) {
  if (state.paused) {
    updateStatus("Paused");
    return;
  }

  if (state.mode === "manual") {
    if (state.holding) {
      state.breathe += dt / inhaleDuration;
      updateStatus("Inhale");
      setPopReady(false);
      setActiveButton(inhaleBtn);
    } else {
      state.breathe -= dt / exhaleDuration;
      updateStatus("Exhale");
      setPopReady(false);
      setActiveButton(exhaleBtn);
    }
  } else {
    const cycle = inhaleDuration + exhaleDuration;
    state.time += dt;
    const phase = state.time % cycle;
    if (phase < state.lastPhase) {
      setPopReady(false);
      state.popClaimed = false;
    }
    state.lastPhase = phase;
    if (phase <= inhaleDuration) {
      state.breathe = phase / inhaleDuration;
      updateStatus("Inhale");
      setPopReady(phase >= inhaleDuration - popWindow && !state.popClaimed);
      setActiveButton(inhaleBtn);
    } else {
      state.breathe = 1 - (phase - inhaleDuration) / exhaleDuration;
      updateStatus("Exhale");
      setPopReady(false);
      setActiveButton(exhaleBtn);
    }
  }

  state.breathe = Math.max(0, Math.min(1, state.breathe));
  setBreath(state.breathe);

  if (state.mode === "manual" && !state.holding && state.lastBreathe > 0.05 && state.breathe === 0) {
    setPopReady(false);
  }
  state.lastBreathe = state.breathe;
}

function animate(timestamp) {
  const now = timestamp / 1000;
  const dt = state.lastTime ? Math.min(0.05, now - state.lastTime) : 0;
  state.lastTime = now;

  updateBreathing(dt);
  requestAnimationFrame(animate);
}

let audioContext;
let audioGain;
let audioLfo;
let shimmerLfo;
let chordTimer;

function startAudio() {
  if (state.audioStarted) {
    return;
  }
  state.audioStarted = true;
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  audioGain = audioContext.createGain();
  audioGain.gain.value = 0.08;
  const masterFilter = audioContext.createBiquadFilter();
  masterFilter.type = "lowpass";
  masterFilter.frequency.value = 1600;
  masterFilter.Q.value = 0.7;
  audioGain.connect(masterFilter).connect(audioContext.destination);

  const pad = audioContext.createOscillator();
  pad.type = "sine";
  pad.frequency.value = 110;

  const warmth = audioContext.createOscillator();
  warmth.type = "sine";
  warmth.frequency.value = 165;

  const shimmer = audioContext.createOscillator();
  shimmer.type = "triangle";
  shimmer.frequency.value = 220;

  const padGain = audioContext.createGain();
  padGain.gain.value = 0.6;
  const warmthGain = audioContext.createGain();
  warmthGain.gain.value = 0.35;
  const shimmerGain = audioContext.createGain();
  shimmerGain.gain.value = 0.18;

  const noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate * 2, audioContext.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i += 1) {
    noiseData[i] = (Math.random() * 2 - 1) * 0.08;
  }
  const noiseSource = audioContext.createBufferSource();
  noiseSource.buffer = noiseBuffer;
  noiseSource.loop = true;
  const noiseFilter = audioContext.createBiquadFilter();
  noiseFilter.type = "lowpass";
  noiseFilter.frequency.value = 420;
  const noiseGain = audioContext.createGain();
  noiseGain.gain.value = 0.08;

  audioLfo = audioContext.createOscillator();
  audioLfo.type = "sine";
  audioLfo.frequency.value = 0.04;
  const lfoGain = audioContext.createGain();
  lfoGain.gain.value = 0.22;

  shimmerLfo = audioContext.createOscillator();
  shimmerLfo.type = "sine";
  shimmerLfo.frequency.value = 0.08;
  const shimmerLfoGain = audioContext.createGain();
  shimmerLfoGain.gain.value = 6;

  audioLfo.connect(lfoGain);
  lfoGain.connect(audioGain.gain);
  shimmerLfo.connect(shimmerLfoGain);
  shimmerLfoGain.connect(shimmer.frequency);

  pad.connect(padGain).connect(audioGain);
  warmth.connect(warmthGain).connect(audioGain);
  shimmer.connect(shimmerGain).connect(audioGain);
  noiseSource.connect(noiseFilter).connect(noiseGain).connect(audioGain);

  pad.start();
  warmth.start();
  shimmer.start();
  noiseSource.start();
  audioLfo.start();
  shimmerLfo.start();

  const chordProgression = [
    [261.63, 329.63, 392.0],
    [220.0, 277.18, 329.63],
    [196.0, 246.94, 293.66],
    [233.08, 293.66, 349.23],
  ];
  let chordIndex = 0;
  let noteIndex = 0;

  const playNote = (freq, duration = 2.6) => {
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const now = audioContext.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.4);
    gain.gain.linearRampToValueAtTime(0.0, now + duration);
    osc.connect(gain).connect(audioGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  };

  chordTimer = window.setInterval(() => {
    if (audioContext.state !== "running") {
      return;
    }
    const chord = chordProgression[chordIndex];
    playNote(chord[noteIndex], 2.8);
    noteIndex += 1;
    if (noteIndex >= chord.length) {
      noteIndex = 0;
      chordIndex = (chordIndex + 1) % chordProgression.length;
    }
  }, 1800);
}

function resumeAudio() {
  if (audioContext && audioContext.state === "suspended") {
    audioContext.resume();
  }
}

function handlePauseClick() {
  state.paused = !state.paused;
  if (state.paused) {
    setActiveButton(pauseBtn);
    pauseOverlay.classList.add("is-visible");
    pauseOverlay.setAttribute("aria-hidden", "false");
  } else {
    setActiveButton(null);
    pauseOverlay.classList.remove("is-visible");
    pauseOverlay.setAttribute("aria-hidden", "true");
  }
  hideHint();
  startAudio();
  resumeAudio();
}

function handleResumeClick() {
  if (!state.paused) {
    return;
  }
  state.paused = false;
  pauseOverlay.classList.remove("is-visible");
  pauseOverlay.setAttribute("aria-hidden", "true");
  setActiveButton(null);
  hideHint();
  startAudio();
  resumeAudio();
}

pauseBtn.addEventListener("click", handlePauseClick);
resumeBtn.addEventListener("click", handleResumeClick);
pauseOverlay.addEventListener("click", handleResumeClick);
exitBtn.addEventListener("click", () => {
  state.paused = false;
  pauseOverlay.classList.remove("is-visible");
  pauseOverlay.setAttribute("aria-hidden", "true");
  state.mode = "auto";
  state.time = 0;
  state.breathe = 0;
  state.popClaimed = false;
  setPopReady(false);
  setActiveButton(null);
  state.score = 0;
  updateScore();
  updateStatus("Inhale");
});
restartBtn.addEventListener("click", () => {
  finishOverlay.classList.remove("is-visible");
  finishOverlay.setAttribute("aria-hidden", "true");
  state.completed = false;
  state.paused = false;
  state.score = 0;
  state.time = 0;
  state.breathe = 0;
  state.popClaimed = false;
  setPopReady(false);
  updateScore();
  updateStatus("Inhale");
});

breathRings.addEventListener("click", () => {
  if (!state.popReady || state.paused || state.mode !== "auto" || state.popClaimed) {
    return;
  }
  state.score += 1;
  updateScore();
  triggerPop();
  state.popClaimed = true;
  setPopReady(false);
  state.time = Math.floor(state.time / (inhaleDuration + exhaleDuration)) * (inhaleDuration + exhaleDuration) + inhaleDuration + 0.01;
  hideHint();
  startAudio();
  resumeAudio();
});

breathRings.addEventListener("pointerdown", (event) => {
  if (state.mode === "auto" && state.popReady) {
    event.stopPropagation();
  }
});

setTimeout(() => {
  hideHint();
}, 8000);

setBreath(0.1);
updateScore();
requestAnimationFrame(animate);
