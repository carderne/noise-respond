// State management
let isActive = false;
let audioContext = null;
let analyser = null;
let microphone = null;
let audioElement = null;
let isPlaying = false;
let animationFrameId = null;

// Expose state for testing
if (typeof window !== "undefined") {
  window.getAppState = () => ({
    isActive,
    audioContext,
    audioElement,
    isPlaying,
  });
}

// Configuration
const NOISE_THRESHOLD = 0.1; // Adjust this value between 0 and 1
const SMOOTHING = 0.8;

// DOM elements
const toggleBtn = document.getElementById("toggleBtn");
const statusEl = document.getElementById("status");
const levelBar = document.getElementById("levelBar");

// Initialize audio element
function initAudio() {
  if (!audioElement) {
    audioElement = new Audio("noise.mp3");
    audioElement.preload = "auto";

    audioElement.addEventListener("ended", () => {
      isPlaying = false;
      if (isActive) {
        statusEl.textContent = "Listening...";
      }
    });

    audioElement.addEventListener("error", (e) => {
      console.error("Audio load error:", e);
      statusEl.textContent = "Error loading audio file";
    });
  }
}

// Request microphone access and set up audio context
async function setupAudioContext() {
  try {
    // Request microphone permission
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    // Create audio context (must be created on user interaction for iOS)
    audioContext = new (window.AudioContext || window.webkitAudioContext)();

    // Create analyser
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = SMOOTHING;

    // Connect microphone to analyser
    microphone = audioContext.createMediaStreamSource(stream);
    microphone.connect(analyser);

    return true;
  } catch (error) {
    console.error("Error accessing microphone:", error);
    statusEl.textContent = "Microphone access denied";
    return false;
  }
}

// Calculate audio level from analyser
function getAudioLevel() {
  if (!analyser) return 0;

  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  analyser.getByteTimeDomainData(dataArray);

  let sum = 0;
  for (let i = 0; i < bufferLength; i++) {
    const normalized = (dataArray[i] - 128) / 128;
    sum += normalized * normalized;
  }

  const rms = Math.sqrt(sum / bufferLength);
  return rms;
}

// Monitor audio levels and trigger playback
function monitorAudio() {
  if (!isActive) return;

  const level = getAudioLevel();

  // Update level meter
  levelBar.style.width = level * 100 + "%";

  // Check if noise threshold is exceeded and we're not already playing
  if (level > NOISE_THRESHOLD && !isPlaying) {
    triggerNoisePlayback();
  }

  // Continue monitoring
  animationFrameId = requestAnimationFrame(monitorAudio);
}

// Play the noise.mp3 file
async function triggerNoisePlayback() {
  if (isPlaying || !audioElement) return;

  isPlaying = true;
  statusEl.textContent = "Playing response...";

  try {
    audioElement.currentTime = 0;
    await audioElement.play();
  } catch (error) {
    console.error("Error playing audio:", error);
    statusEl.textContent = "Error playing audio";
    isPlaying = false;
  }
}

// Start the noise detection
async function activate() {
  if (isActive) return;

  // Initialize audio element first
  initAudio();

  // Setup audio context if not already done
  if (!audioContext) {
    const success = await setupAudioContext();
    if (!success) {
      toggleBtn.textContent = "Activate";
      return;
    }
  }

  // Resume audio context (required for iOS)
  if (audioContext.state === "suspended") {
    await audioContext.resume();
  }

  isActive = true;
  toggleBtn.textContent = "Deactivate";
  toggleBtn.classList.add("active");
  statusEl.textContent = "Listening...";

  // Start monitoring
  monitorAudio();
}

// Stop the noise detection
function deactivate() {
  if (!isActive) return;

  isActive = false;
  toggleBtn.textContent = "Activate";
  toggleBtn.classList.remove("active");
  statusEl.textContent = "";
  levelBar.style.width = "0%";

  // Stop monitoring
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  // Stop audio if playing
  if (audioElement && !audioElement.paused) {
    audioElement.pause();
    audioElement.currentTime = 0;
    isPlaying = false;
  }
}

// Toggle button event listener
toggleBtn.addEventListener("click", async () => {
  if (isActive) {
    deactivate();
  } else {
    await activate();
  }
});

// Cleanup on page unload
window.addEventListener("beforeunload", () => {
  deactivate();
  if (audioContext) {
    audioContext.close();
  }
});
