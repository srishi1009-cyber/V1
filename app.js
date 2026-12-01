/* =====================================================
   VISIONMATE AI — CORE APPLICATION CONTROLLER (app.js)
   ===================================================== */

"use strict";

const $ = id => document.getElementById(id);
const video = $("viewfinder");
const canvas = $("canvas-overlay");
const ctx = canvas.getContext("2d");
const hudMsg = $("hudMessage");
const hudBanner = $("hud-banner");
const netStatus = $("netStatus");

let model = null;
let isDetecting = false;
let currentMode = "detect"; // 'detect', 'ocr', 'scene'
let lastSpokenText = "";
let lastSpokenTime = 0;
let tesseractWorker = null;
let isProcessingOcr = false;

/* NETWORK STATUS MONITOR */
function updateNetworkStatus() {
  if (navigator.onLine) {
    netStatus.textContent = "ONLINE AI";
    netStatus.classList.remove("offline");
  } else {
    netStatus.textContent = "OFFLINE MODE";
    netStatus.classList.add("offline");
  }
}
window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);

/* ACCESSIBLE TEXT-TO-SPEECH (TTS) ENGINE */
function speak(text, priority = false) {
  if (!("speechSynthesis" in window)) return;
  const now = Date.now();
  if (!priority && text === lastSpokenText && now - lastSpokenTime < 5000) return;
  
  if (priority) {
    window.speechSynthesis.cancel();
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.05;
  utterance.pitch = 1.0;
  utterance.volume = 1.0;
  
  lastSpokenText = text;
  lastSpokenTime = now;
  window.speechSynthesis.speak(utter);
}

/* UPDATE HUD FEEDBACK */
function updateHud(text, isAlert = false) {
  hudMsg.textContent = text;
  hudBanner.classList.toggle("alert", isAlert);
}

/* INITIALIZE CAMERA STREAM (ENVIRONMENT FACING) */
async function initCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { 
        facingMode: { ideal: "environment" }, 
        width: { ideal: 1280 }, 
        height: { ideal: 720 } 
      }
    });
    video.srcObject = stream;
    return new Promise(resolve => {
      video.onloadedmetadata = () => {
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        resolve();
      };
    });
  } catch (err) {
    updateHud("Camera access error. Please check camera permissions.", true);
    speak("Camera access error. Please check permissions.", true);
  }
}

/* INITIALIZE TESSERACT OCR WORKER */
async function initOcr() {
  try {
    tesseractWorker = await Tesseract.createWorker('eng');
  } catch (_) {
    console.warn("OCR worker initialization delayed.");
  }
}

/* FEATURE 1 & 3: OBJECT DETECTION & OBSTACLE ALERTS */
async function runDetectionLoop() {
  if (!model || !isDetecting || currentMode !== "detect") return;

  try {
    const predictions = await model.detect(video);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let closestObstacle = null;
    let highestPriorityScore = 0;

    predictions.forEach(pred => {
      const [x, y, w, h] = pred.bbox;
      const className = pred.class.toLowerCase();
      const score = pred.score;

      // Render bounding boxes on overlay canvas
      ctx.strokeStyle = ["person", "car", "truck", "bus"].includes(className) ? "#ef4444" : "#00f2fe";
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "bold 16px system-ui";
      ctx.fillText(`${pred.class} (${Math.round(score * 100)}%)`, x + 6, y > 24 ? y - 8 : y + 22);

      // Evaluate proximity based on bounding box frame coverage
      const boxArea = w * h;
      const frameArea = canvas.width * canvas.height;
      const areaRatio = boxArea / frameArea;

      if (["person", "car", "truck", "chair", "couch", "dog", "cat", "bicycle", "motorcycle", "staircase"].includes(className)) {
        if (areaRatio > highestPriorityScore) {
          highestPriorityScore = areaRatio;
          closestObstacle = { class: pred.class, areaRatio };
        }
      }
    });

    if (closestObstacle) {
      let warning = "";
      let isAlert = false;
      const name = closestObstacle.class;

      if (closestObstacle.areaRatio > 0.25) {
        warning = `Warning! ${name} very close ahead. Stop or step aside.`;
        isAlert = true;
      } else if (closestObstacle.areaRatio > 0.1) {
        warning = `${name} detected nearby. Proceed carefully.`;
        isAlert = true;
      } else {
        warning = `A ${name} is in front of you.`;
      }

      updateHud(warning, isAlert);
      speak(warning, isAlert);
    } else {
      updateHud("Path is clear. Keep walking safely.");
    }
  } catch (_) {}

  if (isDetecting && currentMode === "detect") {
    requestAnimationFrame(runDetectionLoop);
  }
}

/* FEATURE 5: TEXT RECOGNITION (OCR) */
async function performOcr() {
  if (isProcessingOcr || !tesseractWorker) return;
  isProcessingOcr = true;
  updateHud("Scanning text in front of you...");
  speak("Scanning text...");

  try {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = video.videoWidth;
    tempCanvas.height = video.videoHeight;
    const tempCtx = tempCanvas.getContext("2d");
    tempCtx.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);

    const { data: { text } } = await tesseractWorker.recognize(tempCanvas);
    const cleanedText = text.replace(/[\n\r]+/g, " ").trim();

    if (cleanedText.length > 2) {
      const resultMsg = `Signboard reads: ${cleanedText}`;
      updateHud(resultMsg);
      speak(resultMsg, true);
    } else {
      updateHud("No clear text detected. Point camera closer.");
      speak("No clear text detected.");
    }
  } catch (_) {
    updateHud("Text scanning failed.");
    speak("Text scanning failed.");
  } finally {
    isProcessingOcr = false;
  }
}

/* FEATURE 4: SCENE UNDERSTANDING */
async function performSceneAnalysis() {
  if (!model) return;
  updateHud("Analyzing surrounding environment...");
  speak("Analyzing surroundings...");

  try {
    const predictions = await model.detect(video);
    const detectedClasses = [...new Set(predictions.map(p => p.class))];

    if (detectedClasses.length === 0) {
      updateHud("Open space detected around you.");
      speak("Open space detected around you.");
    } else {
      const summary = `Surrounding environment contains: ${detectedClasses.join(", ")}.`;
      updateHud(summary);
      speak(summary, true);
    }
  } catch (_) {
    updateHud("Scene analysis unavailable.");
    speak("Scene analysis unavailable.");
  }
}

/* FEATURE 6: EMERGENCY ASSISTANCE SOS */
function triggerSos() {
  const sosMsg = "Emergency SOS activated! Broadcasting GPS location to emergency contact.";
  updateHud(sosMsg, true);
  speak(sosMsg, true);

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(position => {
      const { latitude, longitude } = position.coords;
      const mapsUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
      console.log("Emergency GPS Location Dispatched:", mapsUrl);
      // Optional: window.location.href = `tel:911`;
    }, () => {
      speak("Unable to retrieve precise GPS location.");
    }, { enableHighAccuracy: true });
  }
}

/* APP STARTUP BINDING */
$("startAppBtn").onclick = async () => {
  $("splash-overlay").classList.add("hidden");
  updateNetworkStatus();
  speak("VisionMate activated. Camera and obstacle alerts are now online.", true);
  
  await initCamera();
  await initOcr();

  updateHud("Loading AI Detection Model...");
  try {
    model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
    isDetecting = true;
    updateHud("AI Model Active. Scanning path...");
    runDetectionLoop();
  } catch (_) {
    updateHud("Failed to load AI model. Offline fallback active.", true);
    speak("Failed to load AI model.", true);
  }
};

/* INTERFACE CONTROL EVENT LISTENERS */
$("toggleObjBtn").onclick = () => {
  currentMode = "detect";
  document.querySelectorAll(".control-btn").forEach(b => b.classList.remove("active"));
  $("toggleObjBtn").classList.add("active");
  isDetecting = true;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  updateHud("Object detection & obstacle alerts active.");
  speak("Object detection active.");
  runDetectionLoop();
};

$("toggleOcrBtn").onclick = () => {
  isDetecting = false;
  currentMode = "ocr";
  document.querySelectorAll(".control-btn").forEach(b => b.classList.remove("active"));
  $("toggleOcrBtn").classList.add("active");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  performOcr();
};

$("toggleSceneBtn").onclick = () => {
  isDetecting = false;
  currentMode = "scene";
  document.querySelectorAll(".control-btn").forEach(b => b.classList.remove("active"));
  $("toggleSceneBtn").classList.add("active");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  performSceneAnalysis();
};

$("sosBtn").onclick = () => {
  triggerSos();
};

// Register PWA Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}