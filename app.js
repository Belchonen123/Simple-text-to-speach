const synth = "speechSynthesis" in window ? window.speechSynthesis : null;

const textInput = document.querySelector("#text");
const voiceSelect = document.querySelector("#voice");
const localOnlyInput = document.querySelector("#localOnly");
const rateInput = document.querySelector("#rate");
const pitchInput = document.querySelector("#pitch");
const volumeInput = document.querySelector("#volume");
const rateValue = document.querySelector("#rateValue");
const pitchValue = document.querySelector("#pitchValue");
const volumeValue = document.querySelector("#volumeValue");
const statusText = document.querySelector("#status");
const hintText = document.querySelector("#hint");

const speakButton = document.querySelector("#speak");
const testVoiceButton = document.querySelector("#testVoice");
const testToneButton = document.querySelector("#testTone");
const refreshButton = document.querySelector("#refreshVoices");
const pauseButton = document.querySelector("#pause");
const resumeButton = document.querySelector("#resume");
const stopButton = document.querySelector("#stop");

const buttons = [
  speakButton,
  testVoiceButton,
  testToneButton,
  refreshButton,
  pauseButton,
  resumeButton,
  stopButton,
];

let voices = [];
let loadAttempts = 0;

function isMicrosoftVoice(voice) {
  const name = voice.name.toLowerCase();
  const uri = voice.voiceURI.toLowerCase();
  return name.includes("microsoft") || uri.includes("microsoft");
}

function voiceId(voice) {
  // voiceURI is not always unique/stable across browsers, so we key by name + language.
  return `${voice.name}||${voice.lang}`;
}

function setStatus(message, { hint } = {}) {
  statusText.textContent = message;
  if (typeof hintText !== "undefined" && hintText) {
    hintText.textContent = hint || "";
  }
}

function formatVoiceName(voice) {
  const localLabel = voice.localService ? "local" : "cloud";
  const vendor = isMicrosoftVoice(voice) ? "Microsoft" : "Other";
  return `${vendor}: ${voice.name} (${voice.lang}, ${localLabel})`;
}

function findVoiceById(id) {
  return voices.find((voice) => voiceId(voice) === id);
}

function filterVoices() {
  const list = localOnlyInput.checked ? voices.filter((voice) => voice.localService) : voices;
  if (list.length) {
    return list;
  }
  return voices;
}

function selectDefaultVoice(choices) {
  if (!choices.length) {
    return null;
  }

  const microsoft = choices.filter(isMicrosoftVoice);
  const pool = microsoft.length ? microsoft : choices;

  return (
    pool.find((voice) => voice.lang.toLowerCase().startsWith("en-us")) || pool[0]
  );
}

function buildVoiceList() {
  const filtered = filterVoices();
  const base = selectDefaultVoice([...filtered]);
  const sorted = [...filtered].sort((a, b) => {
    const aM = isMicrosoftVoice(a) ? 0 : 1;
    const bM = isMicrosoftVoice(b) ? 0 : 1;
    if (aM !== bM) {
      return aM - bM;
    }
    return a.name.localeCompare(b.name);
  });

  voiceSelect.innerHTML = "";
  for (const voice of sorted) {
    const option = document.createElement("option");
    option.value = voiceId(voice);
    option.textContent = formatVoiceName(voice);
    voiceSelect.append(option);
  }

  if (base) {
    const match = sorted.find((voice) => voiceId(voice) === voiceId(base));
    voiceSelect.value = match ? voiceId(match) : voiceId(sorted[0]);
  }
}

function loadVoices() {
  if (!synth) {
    return;
  }

  voices = synth.getVoices();

  if (!voices.length) {
    loadAttempts += 1;
    setStatus("No voices are available yet.", {
      hint: "In Edge: Settings and more → Settings → Cookies and site permissions → All permissions → check anything related to media/speech, then press Refresh voices. In Windows: Settings → Time and language → Speech → install an English (United States) voice pack.",
    });

    if (loadAttempts < 8) {
      window.setTimeout(() => {
        // Chromium sometimes needs a nudge; calling getVoices() again can populate the list.
        void synth.getVoices();
        loadVoices();
      }, 200);
    }
    return;
  }

  loadAttempts = 0;
  buildVoiceList();

  const filtered = filterVoices();
  const microsoftCount = filtered.filter(isMicrosoftVoice).length;
  if (localOnlyInput.checked && filtered.length === 0) {
    setStatus("No local voices are installed.", {
      hint: "Uncheck 'Prefer offline (local) voices' to try a cloud Microsoft voice (requires internet), or add an offline pack in Windows Settings → Time and language → Speech.",
    });
  } else if (microsoftCount) {
    setStatus(`Ready. Found ${microsoftCount} Microsoft voice${microsoftCount === 1 ? "" : "s"}.`, {
      hint: "If you pick a 'cloud' voice, you need internet. If you cannot hear anything, run Test speaker first, then Test voice.",
    });
  } else {
    setStatus("Ready, but no Microsoft-tagged voices were found.", {
      hint: "Open this page in Microsoft Edge on Windows for the most Microsoft natural voices, then press Refresh voices.",
    });
  }
}

function currentVoice() {
  return findVoiceById(voiceSelect.value) || null;
}

function playTestTone() {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = 440;
  gain.gain.value = 0.04;

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  window.setTimeout(() => {
    oscillator.stop();
    context.close();
  }, 200);
}

function applyUtteranceOptions(utterance) {
  const voice = currentVoice();
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = "en-US";
  }
  utterance.rate = Number(rateInput.value);
  utterance.pitch = Number(pitchInput.value);
  utterance.volume = Number(volumeInput.value);
}

function speakText(text) {
  if (!synth) {
    setStatus("Your browser does not support text to speech.");
    return;
  }

  const cleaned = (text || "").trim();
  if (!cleaned) {
    setStatus("No text to speak.");
    return;
  }

  synth.cancel();
  if (synth.paused) {
    synth.resume();
  }

  const utterance = new SpeechSynthesisUtterance(cleaned);
  applyUtteranceOptions(utterance);

  utterance.onstart = () => {
    setStatus("Speaking...");
  };

  utterance.onend = () => {
    setStatus("Finished.");
  };

  utterance.onerror = (event) => {
    const voice = currentVoice();
    const cloud = voice && !voice.localService;
    const extra = cloud
      ? " If this is a cloud voice, make sure you are online and that Edge is not blocking network access for speech."
      : "";
    setStatus(`Speech error: ${event.error}.`, { hint: extra });
  };

  synth.speak(utterance);
  // Some Windows/Chromium builds get stuck in a "paused" state until explicitly resumed.
  window.setTimeout(() => {
    if (synth && synth.speaking && synth.paused) {
      synth.resume();
    }
  }, 0);
}

function updateRangeLabels() {
  rateValue.textContent = Number(rateInput.value).toFixed(1);
  pitchValue.textContent = Number(pitchInput.value).toFixed(1);
  volumeValue.textContent = Math.round(Number(volumeInput.value) * 100);
}

speakButton.addEventListener("click", () => {
  speakText(textInput.value);
});

testVoiceButton.addEventListener("click", () => {
  const voice = currentVoice();
  if (voice && !voice.localService) {
    setStatus("Cloud voice test starting...", {
      hint: "Cloud voices use Microsoft servers and require a working network connection in Edge.",
    });
  } else {
    setStatus("Local voice test starting...");
  }
  speakText("This is a voice test. If you can hear the test tone but not this, try another voice, or uncheck 'Prefer offline (local) voices'.");
});

testToneButton.addEventListener("click", () => {
  try {
    playTestTone();
    setStatus("Playing a test tone (440 Hz).", {
      hint: "If you do not hear the tone, check Windows volume, output device, and that Edge is not muted in the system mixer.",
    });
  } catch (error) {
    setStatus("Could not play a test tone in this browser.");
  }
});

refreshButton.addEventListener("click", () => {
  loadVoices();
});

localOnlyInput.addEventListener("change", () => {
  loadVoices();
});

if (synth) {
  synth.onvoiceschanged = loadVoices;
}

for (const input of [rateInput, pitchInput, volumeInput]) {
  input.addEventListener("input", updateRangeLabels);
}

pauseButton.addEventListener("click", () => {
  if (synth) {
    synth.pause();
  }
  setStatus("Paused.");
});

resumeButton.addEventListener("click", () => {
  if (synth) {
    synth.resume();
  }
  setStatus("Speaking...");
});

stopButton.addEventListener("click", () => {
  if (synth) {
    synth.cancel();
  }
  setStatus("Stopped.");
});

if (!synth) {
  setStatus("Your browser does not support text to speech.");
  for (const button of buttons) {
    button.disabled = true;
  }
} else {
  setStatus("Loading voices...");
  loadVoices();
}

updateRangeLabels();
