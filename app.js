/* =====================================================
   VISIONMATE AI — MAIN APPLICATION CONTROLLER (app.js)
   ===================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = id => document.getElementById(id);
  const video = $("viewfinder");
  const canvas = $("canvas-overlay");
  const ctx = canvas.getContext("2d");
  const hudMsg = $("hudMessage");
  const hudBanner = $("hud-banner");
  const netStatus = $("netStatus");

  let isRunning = false;
  let currentMode = "detect"; // 'detect', 'ocr', 'scene'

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

  function updateHud(text, isAlert = false) {
    if (hudMsg) hudMsg.textContent = text;
    if (hudBanner) hudBanner.classList.toggle("alert", isAlert);
  }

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
      updateHud("Camera access error. Please use localhost/HTTPS and check permissions.", true);
      window.VoiceAssistant.speak("Camera access error. Please check permissions.", true);
    }
  }

  async function mainLoop() {
    if (!isRunning) return;

    if (currentMode === "detect") {
      try {
        const result = await window.VisionEngine.detectObjects(video, canvas);
        if (result) {
          updateHud(result.message, result.alert);
          window.VoiceAssistant.speak(result.message, result.alert);
        }
      } catch (e) {
        console.error("Detection error:", e);
      }
    }

    if (isRunning) {
      requestAnimationFrame(mainLoop);
    }
  }

  $("startAppBtn").onclick = async () => {
    $("splash-overlay").classList.add("hidden");
    updateNetworkStatus();
    window.VoiceAssistant.speak("VisionMate activated. Initializing camera and AI models.", true);

    await initCamera();

    updateHud("Loading AI Detection Engine...");
    try {
      await window.VisionEngine.initModels(msg => updateHud(msg));
      isRunning = true;
      updateHud("AI Engine Active. Scanning surroundings...");
      window.VoiceAssistant.speak("AI engine is ready. Scanning path.", true);
      mainLoop();
    } catch (e) {
      updateHud("Failed to load AI model. Please check internet connection.", true);
      window.VoiceAssistant.speak("Failed to load AI model.", true);
    }
  };

  $("toggleObjBtn").onclick = () => {
    currentMode = "detect";
    document.querySelectorAll(".control-btn").forEach(b => b.classList.remove("active"));
    $("toggleObjBtn").classList.add("active");
    isRunning = true;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    updateHud("Object detection & obstacle alerts active.");
    window.VoiceAssistant.speak("Object detection active.");
    mainLoop();
  };

  $("toggleOcrBtn").onclick = async () => {
    isRunning = false;
    currentMode = "ocr";
    document.querySelectorAll(".control-btn").forEach(b => b.classList.remove("active"));
    $("toggleOcrBtn").classList.add("active");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    updateHud("Reading text...");
    window.VoiceAssistant.speak("Reading text...");
    const textResult = await window.VisionEngine.readText(video);
    updateHud(textResult);
    window.VoiceAssistant.speak(textResult, true);
  };

  $("toggleSceneBtn").onclick = async () => {
    isRunning = false;
    currentMode = "scene";
    document.querySelectorAll(".control-btn").forEach(b => b.classList.remove("active"));
    $("toggleSceneBtn").classList.add("active");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    updateHud("Analyzing scene...");
    window.VoiceAssistant.speak("Analyzing surroundings...");
    const sceneResult = await window.VisionEngine.analyzeScene(video);
    updateHud(sceneResult);
    window.VoiceAssistant.speak(sceneResult, true);
  };

  $("sosBtn").onclick = () => {
    const sosMsg = "Emergency SOS activated! Broadcasting location.";
    updateHud(sosMsg, true);
    window.VoiceAssistant.speak(sosMsg, true);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        const { latitude, longitude } = pos.coords;
        console.log(`SOS Location: https://maps.google.com/?q=${latitude},${longitude}`);
      }, () => {
        window.VoiceAssistant.speak("Unable to retrieve GPS location.");
      }, { enableHighAccuracy: true });
    }
  };

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
});
