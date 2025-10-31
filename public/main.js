// State management
let isActive = false;
let audioContext = null;
let analyser = null;
let microphone = null;
let audioElement = null;
let isPlaying = false;
let animationFrameId = null;
let playbackTimeoutId = null;
let pollingIntervalId = null;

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

// Helper function to reset playing state
function resetPlayingState() {
  console.log("[RESET] Resetting playing state");
  isPlaying = false;

  // Clear any pending timeout
  if (playbackTimeoutId) {
    console.log("[RESET] Clearing timeout");
    clearTimeout(playbackTimeoutId);
    playbackTimeoutId = null;
  }

  // Clear any polling interval
  if (pollingIntervalId) {
    console.log("[RESET] Clearing polling interval");
    clearInterval(pollingIntervalId);
    pollingIntervalId = null;
  }

  if (isActive) {
    statusEl.textContent = "Listening...";
  }
}

// Initialize audio element
function initAudio() {
  if (!audioElement) {
    audioElement = new Audio("noise.mp3");
    audioElement.preload = "auto";

    // Multiple event listeners for better iOS 15.8.5 compatibility
    // The 'ended' event sometimes doesn't fire on older iOS
    audioElement.addEventListener("ended", () => {
      console.log("Audio ended event fired");
      resetPlayingState();
    });

    // Backup listener - catches when audio is paused
    audioElement.addEventListener("pause", () => {
      // Only reset if we're at the end or near the end
      if (audioElement.currentTime >= audioElement.duration - 0.1 || audioElement.ended) {
        console.log("Audio pause event at end");
        resetPlayingState();
      }
    });

    // Error handling
    audioElement.addEventListener("error", (e) => {
      console.error("Audio load error:", e);
      statusEl.textContent = "Error loading audio file";
      resetPlayingState();
    });

    // Additional event for when playback is aborted
    audioElement.addEventListener("abort", () => {
      console.log("Audio playback aborted");
      resetPlayingState();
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

  console.log("[PLAYBACK] Starting playback");
  isPlaying = true;
  statusEl.textContent = "Playing response...";

  // Clear any existing timeout
  if (playbackTimeoutId) {
    clearTimeout(playbackTimeoutId);
    playbackTimeoutId = null;
  }

  try {
    // Reset audio to beginning
    audioElement.currentTime = 0;

    // Start playback
    const playPromise = audioElement.play();

    if (playPromise !== undefined) {
      await playPromise;
      console.log("[PLAYBACK] Audio.play() promise resolved");
    }

    // Get duration after play starts (important for iOS)
    const duration = audioElement.duration;
    console.log(`[PLAYBACK] Audio duration: ${duration}s, isNaN: ${isNaN(duration)}`);

    // CRITICAL FIX for iOS 15.8.5:
    // Use FIXED 15 second timeout instead of relying on duration
    // because duration may be NaN or unreliable on old iOS
    const FIXED_TIMEOUT = 15000; // 15 seconds - covers most audio files

    playbackTimeoutId = setTimeout(() => {
      console.log("[TIMEOUT] 15s timeout fired - forcing reset");
      if (isPlaying) {
        console.log("[TIMEOUT] isPlaying was still true, resetting now");
        resetPlayingState();
      }
    }, FIXED_TIMEOUT);

    console.log(`[PLAYBACK] Timeout set for ${FIXED_TIMEOUT}ms`);

    // ADDITIONAL FIX: Poll the audio element to detect when it finishes
    // This catches cases where no events fire at all on iOS 15.8.5
    let pollCount = 0;

    // Clear any existing poll
    if (pollingIntervalId) {
      clearInterval(pollingIntervalId);
    }

    pollingIntervalId = setInterval(() => {
      pollCount++;

      if (!isPlaying) {
        console.log("[POLL] isPlaying is false, stopping poll");
        clearInterval(pollingIntervalId);
        pollingIntervalId = null;
        return;
      }

      const currentTime = audioElement.currentTime;
      const duration = audioElement.duration;
      const paused = audioElement.paused;
      const ended = audioElement.ended;

      console.log(`[POLL #${pollCount}] time: ${currentTime.toFixed(1)}/${duration.toFixed(1)}, paused: ${paused}, ended: ${ended}`);

      // If audio has ended or is paused near the end, reset
      if (ended || (paused && currentTime > 0 && currentTime >= duration - 0.5)) {
        console.log("[POLL] Detected audio finished, resetting");
        clearInterval(pollingIntervalId);
        pollingIntervalId = null;
        resetPlayingState();
      }

      // Safety: stop polling after 20 seconds
      if (pollCount > 40) { // 40 * 500ms = 20 seconds
        console.log("[POLL] Max polls reached, stopping");
        clearInterval(pollingIntervalId);
        pollingIntervalId = null;
      }
    }, 500); // Poll every 500ms

  } catch (error) {
    console.error("[ERROR] Error playing audio:", error);
    statusEl.textContent = "Error playing audio";
    resetPlayingState();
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

  // Clear playback timeout
  if (playbackTimeoutId) {
    clearTimeout(playbackTimeoutId);
    playbackTimeoutId = null;
  }

  // Clear polling interval
  if (pollingIntervalId) {
    clearInterval(pollingIntervalId);
    pollingIntervalId = null;
  }

  // Stop audio if playing
  if (audioElement && !audioElement.paused) {
    audioElement.pause();
    audioElement.currentTime = 0;
  }

  isPlaying = false;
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
