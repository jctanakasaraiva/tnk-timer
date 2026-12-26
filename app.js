(() => {
  "use strict";

  const DEFAULTS = { duration: 60, alert: 15, volume: 50, sound: "continuous-beep" };
  const SETTINGS_KEY = "tempo-countdown-settings";
  const CIRCUMFERENCE = 2 * Math.PI * 136;
  const MIN_DURATION = 1;
  const MAX_DURATION = 86400;
  const INITIAL_URGENCY_INTERVAL = 0.75;
  const MIN_URGENCY_INTERVAL = 0.05;
  const NORMAL_COUNTDOWN_BEEP_DURATION = 0.12;
  const COUNTDOWN_TONE_HZ = 880;
  const ALERT_TONE_HZ = 1056;
  const FINAL_TONE_HZ = COUNTDOWN_TONE_HZ;
  const elements = {
    ring: document.querySelector("#ring-progress"),
    timerValue: document.querySelector("#timer-value"),
    timerAction: document.querySelector("#timer-action"),
    dialog: document.querySelector("#settings-dialog"),
    form: document.querySelector("#settings-form"),
    durationInput: document.querySelector("#duration-input"),
    alertInput: document.querySelector("#alert-input"),
    volumeInput: document.querySelector("#volume-input"),
    volumeValue: document.querySelector("#volume-value"),
    soundSelect: document.querySelector("#sound-select"),
    uploadArea: document.querySelector("#upload-area"),
    audioInput: document.querySelector("#audio-input"),
    uploadNote: document.querySelector("#upload-note"),
    customAudio: document.querySelector("#custom-audio"),
    settingsError: document.querySelector("#settings-error"),
    wakeStatus: document.querySelector("#wake-status"),
  };

  let settings = loadSettings();
  let running = false;
  let completed = false;
  let endAt = 0;
  let nextCountdownBeepAt = null;
  let countdownBeepTimeoutId = null;
  let remaining = settings.duration;
  let previousRemaining = settings.duration;
  let intervalId = null;
  let wakeLock = null;
  let audioContext = null;
  let customAudioUrl = null;
  let customAudioReady = false;

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      if (!saved || typeof saved !== "object") return { ...DEFAULTS };
      const savedSettingsVersion = Number(saved.settingsVersion ?? 0);
      const storedDuration = Number(saved.duration ?? DEFAULTS.duration);
      const duration = savedSettingsVersion < 3 && storedDuration === 20
        ? DEFAULTS.duration
        : storedDuration;
      const alert = Number(saved.alert);
      const volume = Number(saved.volume ?? DEFAULTS.volume);
      const sound = saved.sound === "long-beep" && savedSettingsVersion < 2
        ? DEFAULTS.sound
        : ["continuous-beep", "long-beep", "double-beep", "custom"].includes(saved.sound)
          ? saved.sound
          : DEFAULTS.sound;
      if (!Number.isInteger(duration) || duration < MIN_DURATION || duration > MAX_DURATION) {
        return { ...DEFAULTS };
      }
      if (!Number.isInteger(alert) || alert < 0 || alert > duration) {
        return { ...DEFAULTS };
      }
      if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
        return { ...DEFAULTS };
      }
      return { duration, alert, volume, sound };
    } catch (error) {
      console.warn("Não foi possível carregar as configurações salvas.", error);
      return { ...DEFAULTS };
    }
  }

  function persistSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, settingsVersion: 3 }));
    } catch (error) {
      console.warn("Não foi possível salvar as configurações.", error);
      elements.settingsError.textContent = "Não foi possível salvar neste dispositivo. Verifique o espaço disponível no navegador.";
      elements.settingsError.hidden = false;
      return false;
    }
    return true;
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hours > 0) {
      return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function formatDuration(seconds) {
    if (seconds < 60) return `${seconds} ${seconds === 1 ? "segundo" : "segundos"}`;
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (secs === 0) return `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
    return `${minutes}m ${String(secs).padStart(2, "0")}s`;
  }

  function render() {
    const ratio = Math.max(0, Math.min(1, remaining / settings.duration));
    elements.timerValue.textContent = formatTime(remaining);
    elements.ring.style.strokeDasharray = String(CIRCUMFERENCE);
    elements.ring.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - ratio));
    elements.ring.style.setProperty("--ring-color", `hsl(${Math.round(120 * ratio)} 81% 62%)`);
    const action = running ? "Reiniciar countdown" : completed ? "Iniciar novo countdown" : "Iniciar countdown";
    elements.timerAction.setAttribute("aria-label", `${action} de ${formatDuration(settings.duration)}`);
    document.body.classList.toggle("urgent", running && remaining <= 10 && remaining > 0);
    document.body.classList.toggle("finished", completed);
    document.documentElement.style.setProperty("--ring-color", `hsl(${Math.round(120 * ratio)} 81% 62%)`);
  }

  function getAudioContext() {
    if (!audioContext) {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) return null;
      audioContext = new AudioContextConstructor();
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().catch((error) => console.warn("Não foi possível ativar o áudio.", error));
    }
    return audioContext;
  }

  function prepareAudioSession() {
    if (!("audioSession" in navigator)) return;
    try {
      navigator.audioSession.type = "transient";
    } catch (error) {
      console.warn("Não foi possível ajustar a sessão de áudio.", error);
    }
  }

  function playTone(frequency, duration, volume = 0.15, delay = 0, type = "sine") {
    const context = getAudioContext();
    if (!context || volume <= 0) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startTime = context.currentTime + delay;
    const attack = Math.min(0.015, duration * 0.2);
    const release = Math.min(0.06, duration * 0.3);
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + attack);
    gain.gain.setValueAtTime(volume, Math.max(startTime + attack, startTime + duration - release));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.01);
  }

  function beepVolume() {
    return settings.volume / 100 * 0.3;
  }

  function playAlertBeeps() {
    [0, 0.22, 0.44].forEach((delay) => {
      playTone(ALERT_TONE_HZ, 0.14, beepVolume(), delay);
    });
  }

  function urgencyBeepInterval(remainingSeconds) {
    const progress = Math.max(0, Math.min(1, remainingSeconds / 10));
    return MIN_URGENCY_INTERVAL + (INITIAL_URGENCY_INTERVAL - MIN_URGENCY_INTERVAL) * progress;
  }

  function countdownBeepSettings(remainingSeconds) {
    const interval = urgencyBeepInterval(remainingSeconds);
    const duration = Math.min(NORMAL_COUNTDOWN_BEEP_DURATION, interval * 0.7);
    const volume = Math.min(
      0.9,
      beepVolume() * Math.sqrt(NORMAL_COUNTDOWN_BEEP_DURATION / duration),
    );
    return { interval, duration, volume };
  }

  function scheduleCountdownBeeps() {
    clearTimeout(countdownBeepTimeoutId);
    countdownBeepTimeoutId = null;
    nextCountdownBeepAt = endAt - Math.min(settings.duration, 10) * 1000;
    scheduleNextCountdownBeep();
  }

  function scheduleNextCountdownBeep() {
    if (!running || nextCountdownBeepAt === null) return;
    const delay = Math.max(0, nextCountdownBeepAt - Date.now());
    countdownBeepTimeoutId = window.setTimeout(playCountdownBeep, delay);
  }

  function playCountdownBeep() {
    countdownBeepTimeoutId = null;
    if (!running || nextCountdownBeepAt === null) return;
    const now = Date.now();
    const remainingSeconds = Math.max(0, (endAt - now) / 1000);
    if (remainingSeconds <= 0) return;
    const beep = countdownBeepSettings(remainingSeconds);
    playTone(COUNTDOWN_TONE_HZ, beep.duration, beep.volume, 0, "square");
    nextCountdownBeepAt = now + beep.interval * 1000;
    scheduleNextCountdownBeep();
  }

  function playGeneratedFinalSound() {
    if (settings.sound === "continuous-beep") {
      playTone(FINAL_TONE_HZ, 1.1, beepVolume());
      return;
    }
    const beep = countdownBeepSettings(0);
    const beepCount = settings.sound === "double-beep" ? 2 : Math.ceil(1.1 / beep.interval);
    for (let index = 0; index < beepCount; index += 1) {
      playTone(COUNTDOWN_TONE_HZ, beep.duration, beep.volume, index * beep.interval, "square");
    }
  }

  function playFinalSound() {
    if (settings.sound === "custom") {
      if (!customAudioReady) {
        playTone(FINAL_TONE_HZ, 1.1, beepVolume());
        return;
      }
      elements.customAudio.currentTime = 0;
      elements.customAudio.volume = settings.volume / 100;
      elements.customAudio.play().catch((error) => {
        console.warn("Não foi possível reproduzir o áudio selecionado.", error);
        playTone(FINAL_TONE_HZ, 1.1, beepVolume());
      });
      return;
    }
    playGeneratedFinalSound();
  }

  function updateCountdown() {
    if (!running) return;
    const now = Date.now();
    const nextRemaining = Math.max(0, (endAt - now) / 1000);
    if (settings.alert > 0 && previousRemaining > settings.alert && nextRemaining <= settings.alert && nextRemaining > 0) {
      playAlertBeeps();
    }
    previousRemaining = nextRemaining;
    remaining = nextRemaining;
    if (remaining <= 0) {
      remaining = 0;
      running = false;
      completed = true;
      clearTimeout(countdownBeepTimeoutId);
      countdownBeepTimeoutId = null;
      nextCountdownBeepAt = null;
      clearInterval(intervalId);
      intervalId = null;
      playFinalSound();
    }
    render();
  }

  async function requestWakeLock() {
    if (!("wakeLock" in navigator)) {
      setWakeStatus("unsupported", "Este navegador pode apagar a tela automaticamente.");
      return;
    }
    if (document.visibilityState !== "visible" || wakeLock) return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      setWakeStatus("active", "A tela será mantida ativa enquanto o app estiver aberto.");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
        setWakeStatus("", "A proteção de tela foi liberada pelo navegador.");
      }, { once: true });
    } catch (error) {
      console.warn("O navegador não permitiu manter a tela ativa.", error);
      setWakeStatus("", "Não foi possível impedir o bloqueio automático da tela.");
    }
  }

  function setWakeStatus(status, message) {
    elements.wakeStatus.classList.remove("active", "unsupported");
    if (status) elements.wakeStatus.classList.add(status);
    elements.wakeStatus.setAttribute("aria-label", message);
    elements.wakeStatus.title = message;
  }

  function releaseWakeLock() {
    if (!wakeLock) return;
    wakeLock.release().catch((error) => console.warn("Não foi possível liberar a proteção de tela.", error));
    wakeLock = null;
    setWakeStatus("", "Proteção de tela liberada.");
  }

  function startCountdown() {
    prepareAudioSession();
    getAudioContext();
    clearInterval(intervalId);
    clearTimeout(countdownBeepTimeoutId);
    remaining = settings.duration;
    previousRemaining = remaining;
    completed = false;
    running = true;
    endAt = Date.now() + remaining * 1000;
    scheduleCountdownBeeps();
    requestWakeLock();
    intervalId = window.setInterval(updateCountdown, 100);
    render();
  }

  function updateSoundFields() {
    elements.uploadArea.hidden = elements.soundSelect.value !== "custom";
  }

  function openSettings() {
    elements.durationInput.value = String(settings.duration);
    elements.alertInput.value = String(settings.alert);
    elements.volumeInput.value = String(settings.volume);
    updateSettingOutputs();
    elements.soundSelect.value = settings.sound;
    elements.settingsError.hidden = true;
    updateSoundFields();
    elements.dialog.showModal();
  }

  function handleSettingsSubmit(event) {
    event.preventDefault();
    const duration = Number(elements.durationInput.value);
    const alert = Number(elements.alertInput.value);
    const volume = Number(elements.volumeInput.value);
    if (!Number.isInteger(duration) || duration < MIN_DURATION || duration > MAX_DURATION) {
      elements.settingsError.textContent = "A duração deve ser um número inteiro entre 1 e 86400 segundos.";
      elements.settingsError.hidden = false;
      return;
    }
    if (!Number.isInteger(alert) || alert < 0 || alert > duration) {
      elements.settingsError.textContent = "O alerta deve estar entre 0 e a duração do countdown.";
      elements.settingsError.hidden = false;
      return;
    }
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
      elements.settingsError.textContent = "O volume deve estar entre 0 e 100%.";
      elements.settingsError.hidden = false;
      return;
    }
    if (elements.soundSelect.value === "custom" && !customAudioReady) {
      elements.settingsError.textContent = "Escolha um arquivo de áudio antes de salvar essa opção.";
      elements.settingsError.hidden = false;
      return;
    }
    const previousSettings = settings;
    const durationChanged = duration !== settings.duration;
    settings = { duration, alert, volume, sound: elements.soundSelect.value };
    if (!persistSettings()) {
      settings = previousSettings;
      return;
    }
    if (running && durationChanged) {
      remaining = duration;
      previousRemaining = duration;
      endAt = Date.now() + duration * 1000;
      scheduleCountdownBeeps();
      completed = false;
    } else if (!running) {
      remaining = duration;
      previousRemaining = duration;
      completed = false;
    }
    render();
    elements.dialog.close();
  }

  function updateSettingOutputs() {
    elements.volumeValue.value = `${elements.volumeInput.value}%`;
  }

  elements.timerAction.addEventListener("click", startCountdown);
  document.querySelector("#settings-open").addEventListener("click", openSettings);
  document.querySelector("#settings-close").addEventListener("click", () => elements.dialog.close());
  document.querySelector("#settings-cancel").addEventListener("click", () => elements.dialog.close());
  elements.form.addEventListener("submit", handleSettingsSubmit);
  elements.soundSelect.addEventListener("change", updateSoundFields);
  elements.volumeInput.addEventListener("input", updateSettingOutputs);
  elements.audioInput.addEventListener("change", () => {
    const [file] = elements.audioInput.files || [];
    customAudioReady = false;
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    customAudioUrl = null;
    if (!file) {
      elements.uploadNote.textContent = "MP3, WAV, OGG ou outro formato compatível com seu navegador.";
      return;
    }
    if (!file.type.startsWith("audio/")) {
      elements.audioInput.value = "";
      elements.uploadNote.textContent = "Selecione um arquivo de áudio válido.";
      return;
    }
    customAudioUrl = URL.createObjectURL(file);
    elements.customAudio.src = customAudioUrl;
    elements.customAudio.oncanplaythrough = () => {
      customAudioReady = true;
      elements.uploadNote.textContent = `${file.name} pronto para tocar.`;
    };
    elements.customAudio.onerror = () => {
      customAudioReady = false;
      elements.uploadNote.textContent = "Este arquivo não pôde ser carregado. Tente outro formato.";
    };
    elements.customAudio.load();
    elements.uploadNote.textContent = `Carregando ${file.name}…`;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") requestWakeLock();
  });
  window.addEventListener("pagehide", releaseWakeLock);

  elements.durationInput.value = String(settings.duration);
  elements.alertInput.value = String(settings.alert);
  elements.volumeInput.value = String(settings.volume);
  elements.soundSelect.value = settings.sound;
  updateSettingOutputs();
  updateSoundFields();
  render();
  requestWakeLock();
})();
