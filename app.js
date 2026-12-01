/* =====================================================
   VISIONMATE AI — CORE APPLICATION CONTROLLER
   Updated Version 2.0
   ===================================================== */

"use strict";

/* ================= DOM ELEMENTS ================= */

const $ = id => document.getElementById(id);

const video = $("viewfinder");
const canvas = $("canvas-overlay");
const ctx = canvas ? canvas.getContext("2d") : null;

const hudMsg = $("hudMessage");
const hudBanner = $("hud-banner");
const netStatus = $("netStatus");

/* ================= APPLICATION STATE ================= */

let model = null;

let isDetecting = false;
let isProcessing = false;

let currentMode = "detect";

let lastSpokenText = "";
let lastSpokenTime = 0;

let tesseractWorker = null;
let isProcessingOcr = false;

let cameraStream = null;

const DETECTION_INTERVAL = 350;
const SPEECH_COOLDOWN = 5000;

/* ================= NETWORK STATUS ================= */

function updateNetworkStatus() {

    if (!netStatus) return;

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


/* ================= TEXT TO SPEECH ================= */

function speak(text, priority = false) {

    if (!("speechSynthesis" in window)) return;

    if (!text) return;

    const now = Date.now();

    if (
        !priority &&
        text === lastSpokenText &&
        now - lastSpokenTime < SPEECH_COOLDOWN
    ) {
        return;
    }

    if (priority) {
        window.speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);

    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    utterance.lang = "en-IN";

    lastSpokenText = text;
    lastSpokenTime = now;

    window.speechSynthesis.speak(utterance);

}


/* ================= HUD UPDATE ================= */

function updateHud(text, isAlert = false) {

    if (hudMsg) {
        hudMsg.textContent = text;
    }

    if (hudBanner) {
        hudBanner.classList.toggle("alert", isAlert);
    }

}


/* ================= CAMERA INITIALIZATION ================= */

async function initCamera() {

    try {

        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Camera API unavailable. Use HTTPS or localhost.");
        }

        cameraStream = await navigator.mediaDevices.getUserMedia({

            audio: false,

            video: {

                facingMode: {
                    ideal: "environment"
                },

                width: {
                    ideal: 1280
                },

                height: {
                    ideal: 720
                }

            }

        });

        video.srcObject = cameraStream;

        await new Promise((resolve, reject) => {

            video.onloadedmetadata = resolve;

            video.onerror = reject;

        });

        await video.play();

        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;

        updateHud("Camera connected successfully.");

        return true;

    }

    catch (error) {

        console.error("Camera error:", error);

        updateHud(
            "Camera access failed. Check camera permissions.",
            true
        );

        speak(
            "Camera access failed. Please check permissions.",
            true
        );

        return false;

    }

}


/* ================= STOP CAMERA ================= */

function stopCamera() {

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => {
            track.stop();
        });

        cameraStream = null;

    }

    if (video) {
        video.srcObject = null;
    }

    isDetecting = false;

    if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

}


/* ================= OCR INITIALIZATION ================= */

async function initOcr() {

    try {

        if (typeof Tesseract === "undefined") {
            console.warn("Tesseract.js not loaded.");
            return;
        }

        updateHud("Initializing text recognition...");

        tesseractWorker = await Tesseract.createWorker("eng");

        console.log("OCR initialized successfully.");

    }

    catch (error) {

        console.error("OCR initialization error:", error);

        tesseractWorker = null;

    }

}


/* =====================================================
   OBJECT DETECTION
   ===================================================== */

async function runDetectionLoop() {

    if (
        !model ||
        !isDetecting ||
        currentMode !== "detect" ||
        isProcessing
    ) {
        return;
    }

    isProcessing = true;

    try {

        if (
            video.readyState < 2 ||
            video.videoWidth === 0
        ) {
            return;
        }

        const predictions = await model.detect(video);

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        let detectedObjects = [];

        predictions.forEach(pred => {

            if (pred.score < 0.55) return;

            const [x, y, w, h] = pred.bbox;

            const className = pred.class.toLowerCase();

            /* DRAW DETECTION BOX */

            const importantObjects = [
                "person",
                "car",
                "truck",
                "bus",
                "bicycle",
                "motorcycle"
            ];

            ctx.strokeStyle = importantObjects.includes(className)
                ? "#ef4444"
                : "#00f2fe";

            ctx.lineWidth = 3;

            ctx.strokeRect(x, y, w, h);

            /* DRAW LABEL */

            ctx.fillStyle = ctx.strokeStyle;

            ctx.font = "bold 16px system-ui";

            ctx.fillText(
                `${pred.class} ${Math.round(pred.score * 100)}%`,
                x + 5,
                y > 25 ? y - 8 : y + 22
            );

            detectedObjects.push(pred);

        });


        /* FIND IMPORTANT OBJECTS */

        const importantClasses = [
            "person",
            "car",
            "truck",
            "bus",
            "chair",
            "couch",
            "dog",
            "cat",
            "bicycle",
            "motorcycle"
        ];

        const importantDetected = detectedObjects.filter(obj =>
            importantClasses.includes(obj.class.toLowerCase())
        );


        /* VOICE ANNOUNCEMENT */

        if (importantDetected.length > 0) {

            const names = [
                ...new Set(
                    importantDetected.map(obj => obj.class)
                )
            ];

            const message =
                "Detected in the camera view: " +
                names.join(", ") +
                ".";

            updateHud(message);

            speak(message);

        }

        else if (detectedObjects.length > 0) {

            const names = [
                ...new Set(
                    detectedObjects.map(obj => obj.class)
                )
            ];

            const message =
                "Objects detected: " + names.join(", ") + ".";

            updateHud(message);

        }

        else {

            updateHud(
                "No supported objects detected in the camera view."
            );

        }

    }

    catch (error) {

        console.error("Detection error:", error);

        updateHud("Object detection temporarily unavailable.");

    }

    finally {

        isProcessing = false;

        if (isDetecting && currentMode === "detect") {

            setTimeout(
                runDetectionLoop,
                DETECTION_INTERVAL
            );

        }

    }

}


/* =====================================================
   OCR TEXT RECOGNITION
   ===================================================== */

async function performOcr() {

    if (isProcessingOcr) return;

    if (!tesseractWorker) {

        updateHud("Text recognition is unavailable.");

        speak("Text recognition is unavailable.");

        return;

    }

    if (!video.videoWidth) {

        updateHud("Camera is not ready.");

        return;

    }

    isProcessingOcr = true;

    updateHud("Scanning text...");

    speak("Scanning text.");

    try {

        const tempCanvas = document.createElement("canvas");

        tempCanvas.width = video.videoWidth;
        tempCanvas.height = video.videoHeight;

        const tempCtx = tempCanvas.getContext("2d");

        tempCtx.drawImage(
            video,
            0,
            0,
            tempCanvas.width,
            tempCanvas.height
        );

        const result = await tesseractWorker.recognize(tempCanvas);

        const recognizedText = result.data.text
            .replace(/[\n\r]+/g, " ")
            .trim();

        if (recognizedText.length > 2) {

            const message =
                "The detected text says: " + recognizedText;

            updateHud(message);

            speak(message, true);

        }

        else {

            updateHud("No readable text detected.");

            speak("No readable text detected.");

        }

    }

    catch (error) {

        console.error("OCR error:", error);

        updateHud("Text recognition failed.");

        speak("Text recognition failed.");

    }

    finally {

        isProcessingOcr = false;

    }

}


/* =====================================================
   SCENE UNDERSTANDING
   ===================================================== */

async function performSceneAnalysis() {

    if (!model) {

        updateHud("AI model is not ready.");

        return;

    }

    updateHud("Analyzing surroundings...");

    speak("Analyzing surroundings.");

    try {

        const predictions = await model.detect(video);

        const filtered = predictions.filter(
            obj => obj.score >= 0.55
        );

        const detectedClasses = [
            ...new Set(filtered.map(obj => obj.class))
        ];

        if (detectedClasses.length === 0) {

            updateHud(
                "No recognizable objects detected."
            );

            speak(
                "No recognizable objects detected.",
                true
            );

        }

        else {

            const summary =
                "I can identify the following objects: " +
                detectedClasses.join(", ") +
                ".";

            updateHud(summary);

            speak(summary, true);

        }

    }

    catch (error) {

        console.error("Scene analysis error:", error);

        updateHud("Scene analysis unavailable.");

        speak("Scene analysis unavailable.");

    }

}


/* =====================================================
   EMERGENCY ASSISTANCE
   ===================================================== */

function triggerSos() {

    const message =
        "Emergency assistance requested. Retrieving your location.";

    updateHud(message, true);

    speak(message, true);

    if (!navigator.geolocation) {

        speak("Location services are unavailable.");

        return;

    }

    navigator.geolocation.getCurrentPosition(

        async position => {

            const latitude = position.coords.latitude;

            const longitude = position.coords.longitude;

            const mapsUrl =
                `https://maps.google.com/?q=${latitude},${longitude}`;

            console.log("Current location:", mapsUrl);

            updateHud(
                "Location retrieved. Emergency contact sharing is not configured."
            );

            speak(
                "Your location has been retrieved.",
                true
            );

            if (navigator.share) {

                try {

                    await navigator.share({

                        title: "VisionMate Emergency Location",

                        text: "I need assistance. My current location:",

                        url: mapsUrl

                    });

                }

                catch (error) {

                    console.log("Location sharing cancelled.");

                }

            }

        },

        error => {

            console.error("GPS error:", error);

            updateHud("Unable to retrieve location.", true);

            speak("Unable to retrieve your location.");

        },

        {

            enableHighAccuracy: true,

            timeout: 10000,

            maximumAge: 0

        }

    );

}


/* =====================================================
   MODEL INITIALIZATION
   ===================================================== */

async function loadAIModel() {

    try {

        if (typeof cocoSsd === "undefined") {

            throw new Error("COCO-SSD library not loaded.");

        }

        updateHud("Loading AI object detection model...");

        model = await cocoSsd.load({

            base: "lite_mobilenet_v2"

        });

        console.log("AI model loaded successfully.");

        updateHud("AI model ready.");

        return true;

    }

    catch (error) {

        console.error("Model loading error:", error);

        updateHud(
            "AI model failed to load. Check your internet connection.",
            true
        );

        speak(
            "AI model failed to load.",
            true
        );

        return false;

    }

}


/* =====================================================
   START APPLICATION
   ===================================================== */

$("startAppBtn").onclick = async () => {

    $("splash-overlay").classList.add("hidden");

    updateNetworkStatus();

    speak(
        "Welcome to VisionMate AI.",
        true
    );

    const cameraReady = await initCamera();

    if (!cameraReady) return;

    const modelReady = await loadAIModel();

    if (!modelReady) return;

    /* OCR LOADS IN BACKGROUND */

    initOcr();

    currentMode = "detect";

    isDetecting = true;

    updateHud("VisionMate AI is active.");

    speak(
        "Object detection is now active.",
        true
    );

    runDetectionLoop();

};


/* =====================================================
   MODE SWITCHING
   ===================================================== */

function setActiveButton(buttonId) {

    document.querySelectorAll(".control-btn").forEach(button => {

        button.classList.remove("active");

    });

    $(buttonId).classList.add("active");

}


/* OBJECT DETECTION BUTTON */

$("toggleObjBtn").onclick = () => {

    if (!model) {

        speak("AI model is not ready.");

        return;

    }

    currentMode = "detect";

    isDetecting = true;

    setActiveButton("toggleObjBtn");

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    updateHud("Object detection activated.");

    speak("Object detection activated.");

    runDetectionLoop();

};


/* OCR BUTTON */

$("toggleOcrBtn").onclick = () => {

    isDetecting = false;

    currentMode = "ocr";

    setActiveButton("toggleOcrBtn");

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    performOcr();

};


/* SCENE ANALYSIS BUTTON */

$("toggleSceneBtn").onclick = () => {

    isDetecting = false;

    currentMode = "scene";

    setActiveButton("toggleSceneBtn");

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    performSceneAnalysis();

};


/* SOS BUTTON */

$("sosBtn").onclick = () => {

    triggerSos();

};


/* =====================================================
   PWA SERVICE WORKER
   ===================================================== */

if ("serviceWorker" in navigator) {

    window.addEventListener("load", () => {

        navigator.serviceWorker.register("./sw.js")

            .then(() => {

                console.log("VisionMate Service Worker registered.");

            })

            .catch(error => {

                console.error(
                    "Service Worker registration failed:",
                    error
                );

            });

    });

}


/* =====================================================
   INITIALIZATION
   ===================================================== */

updateNetworkStatus();

console.log("VisionMate AI initialized successfully.");
