javascript
/* =====================================================
   VISIONMATE AI — CORE APPLICATION CONTROLLER
   VERSION 3.0
   ===================================================== */

"use strict";

/* =====================================================
   DOM ELEMENTS
   ===================================================== */

const $ = id => document.getElementById(id);

const video = $("viewfinder");
const canvas = $("canvas-overlay");
const ctx = canvas ? canvas.getContext("2d") : null;

const hudMsg = $("hudMessage");
const hudBanner = $("hud-banner");
const netStatus = $("netStatus");

const startButton = $("startAppBtn");
const splashOverlay = $("splash-overlay");

const objectButton = $("toggleObjBtn");
const ocrButton = $("toggleOcrBtn");
const sceneButton = $("toggleSceneBtn");
const sosButton = $("sosBtn");


/* =====================================================
   APPLICATION STATE
   ===================================================== */

let model = null;

let cameraStream = null;

let isCameraReady = false;
let isDetecting = false;
let isProcessing = false;
let isProcessingOcr = false;
let isStarting = false;

let currentMode = "detect";

let tesseractWorker = null;

let detectionTimer = null;

const DETECTION_INTERVAL = 700;
const CONFIDENCE_THRESHOLD = 0.55;
const SPEECH_COOLDOWN = 5000;

let lastSpokenText = "";
let lastSpokenTime = 0;


/* =====================================================
   VOICE ASSISTANT INTEGRATION
   ===================================================== */

function speak(text, priority = false) {

    if (!text) return;

    // Use voice.js if available
    if (
        typeof VoiceAssistant !== "undefined" &&
        typeof VoiceAssistant.speak === "function"
    ) {

        VoiceAssistant.speak(text, priority);
        return;

    }

    // Browser speech fallback
    if (!("speechSynthesis" in window)) return;

    const now = Date.now();

    if (
        !priority &&
        text === lastSpokenText &&
        now - lastSpokenTime < SPEECH_COOLDOWN
    ) {
        return;
    }

    if (priority) {
        speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);

    utterance.lang = "en-IN";
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;

    lastSpokenText = text;
    lastSpokenTime = now;

    speechSynthesis.speak(utterance);

}


function vibrate(pattern = 60) {

    if (
        typeof VoiceAssistant !== "undefined" &&
        typeof VoiceAssistant.vibrate === "function"
    ) {

        VoiceAssistant.vibrate(pattern);

    } else if ("vibrate" in navigator) {

        navigator.vibrate(pattern);

    }

}


/* =====================================================
   NETWORK STATUS
   ===================================================== */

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


/* =====================================================
   HUD UPDATE
   ===================================================== */

function updateHud(text, isAlert = false) {

    if (hudMsg) {
        hudMsg.textContent = text;
    }

    if (hudBanner) {
        hudBanner.classList.toggle("alert", isAlert);
    }

    console.log("VisionMate:", text);

}


/* =====================================================
   CAMERA INITIALIZATION
   ===================================================== */

async function initCamera() {

    try {

        if (!video) {

            throw new Error(
                "Video element #viewfinder was not found."
            );

        }

        if (!navigator.mediaDevices?.getUserMedia) {

            throw new Error(
                "Camera requires HTTPS or localhost."
            );

        }

        updateHud("Requesting camera permission...");

        // Stop an existing stream
        stopCamera();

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

        video.muted = true;
        video.autoplay = true;
        video.playsInline = true;

        video.srcObject = cameraStream;

        // Wait for actual video data
        await new Promise((resolve, reject) => {

            let timeout;

            function cleanup() {

                clearTimeout(timeout);

                video.removeEventListener(
                    "loadeddata",
                    onLoaded
                );

                video.removeEventListener(
                    "error",
                    onError
                );

            }

            function onLoaded() {

                cleanup();
                resolve();

            }

            function onError() {

                cleanup();

                reject(
                    new Error("Camera video could not load.")
                );

            }

            if (
                video.readyState >= 2 &&
                video.videoWidth > 0
            ) {

                resolve();
                return;

            }

            video.addEventListener(
                "loadeddata",
                onLoaded,
                { once: true }
            );

            video.addEventListener(
                "error",
                onError,
                { once: true }
            );

            timeout = setTimeout(() => {

                cleanup();

                reject(
                    new Error("Camera loading timed out.")
                );

            }, 12000);

        });

        await video.play();

        if (!video.videoWidth || !video.videoHeight) {

            throw new Error("Camera returned an empty video.");

        }

        // Set canvas resolution
        if (canvas) {

            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;

        }

        isCameraReady = true;

        updateHud("Camera connected successfully.");

        console.log("Camera started:", {
            width: video.videoWidth,
            height: video.videoHeight
        });

        return true;

    }

    catch (error) {

        console.error("Camera error:", error);

        stopCamera();

        updateHud(
            "Camera failed: " + error.message,
            true
        );

        speak(
            "Camera could not start. Please check camera permissions.",
            true
        );

        return false;

    }

}


/* =====================================================
   STOP CAMERA
   ===================================================== */

function stopCamera() {

    stopDetection();

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => {
            track.stop();
        });

        cameraStream = null;

    }

    if (video) {

        video.pause();
        video.srcObject = null;

    }

    isCameraReady = false;

    if (ctx && canvas) {

        ctx.clearRect(
            0,
            0,
            canvas.width,
            canvas.height
        );

    }

}


/* =====================================================
   AI MODEL INITIALIZATION
   ===================================================== */

async function loadAIModel() {

    try {

        if (typeof cocoSsd === "undefined") {

            throw new Error(
                "COCO-SSD library is not loaded."
            );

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

        console.error("AI model error:", error);

        updateHud(
            "AI model failed to load. Check your internet connection.",
            true
        );

        speak("AI model failed to load.", true);

        return false;

    }

}


/* =====================================================
   OCR INITIALIZATION
   ===================================================== */

async function initOcr() {

    try {

        if (typeof Tesseract === "undefined") {

            console.warn("Tesseract.js is not available.");

            return false;

        }

        updateHud("Preparing text recognition...");

        tesseractWorker = await Tesseract.createWorker("eng");

        console.log("OCR initialized successfully.");

        return true;

    }

    catch (error) {

        console.error("OCR initialization error:", error);

        tesseractWorker = null;

        return false;

    }

}


/* =====================================================
   DETECTION DRAWING
   ===================================================== */

function drawDetection(prediction) {

    if (!ctx || !canvas) return;

    const [x, y, width, height] = prediction.bbox;

    const importantObjects = [

        "person",
        "car",
        "truck",
        "bus",
        "bicycle",
        "motorcycle"

    ];

    const className = prediction.class.toLowerCase();

    const boxColor = importantObjects.includes(className)
        ? "#ef4444"
        : "#00e5ff";

    ctx.strokeStyle = boxColor;
    ctx.lineWidth = 3;

    ctx.strokeRect(
        x,
        y,
        width,
        height
    );

    // Label background
    const label =
        `${prediction.class} ${Math.round(prediction.score * 100)}%`;

    ctx.font = "bold 16px Arial";

    const labelWidth = ctx.measureText(label).width + 12;

    const labelY = Math.max(0, y - 27);

    ctx.fillStyle = boxColor;

    ctx.fillRect(
        x,
        labelY,
        labelWidth,
        25
    );

    ctx.fillStyle = "#000000";

    ctx.fillText(
        label,
        x + 6,
        labelY + 18
    );

}


/* =====================================================
   OBJECT DETECTION
   ===================================================== */

async function runDetectionLoop() {

    if (
        !model ||
        !isCameraReady ||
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

        if (!isDetecting || currentMode !== "detect") {
            return;
        }

        if (ctx && canvas) {

            ctx.clearRect(
                0,
                0,
                canvas.width,
                canvas.height
            );

        }

        const detectedObjects = predictions.filter(
            prediction =>
                prediction.score >= CONFIDENCE_THRESHOLD
        );

        detectedObjects.forEach(drawDetection);

        if (detectedObjects.length > 0) {

            const names = [
                ...new Set(
                    detectedObjects.map(obj => obj.class)
                )
            ];

            const message =
                "Detected in camera view: " +
                names.join(", ") +
                ".";

            updateHud(message);

            const importantObjects = [
                "person",
                "car",
                "truck",
                "bus",
                "bicycle",
                "motorcycle"
            ];

            const importantDetected = detectedObjects.some(
                obj => importantObjects.includes(
                    obj.class.toLowerCase()
                )
            );

            if (importantDetected) {
                speak(message);
            }

        } else {

            updateHud(
                "No supported objects detected in the camera view."
            );

        }

    }

    catch (error) {

        console.error("Detection error:", error);

        updateHud(
            "Object detection temporarily unavailable."
        );

    }

    finally {

        isProcessing = false;

        if (
            isDetecting &&
            currentMode === "detect"
        ) {

            detectionTimer = setTimeout(
                runDetectionLoop,
                DETECTION_INTERVAL
            );

        }

    }

}


/* =====================================================
   START AND STOP DETECTION
   ===================================================== */

function startDetection() {

    if (!model || !isCameraReady) {

        updateHud("Camera or AI model is not ready.");

        return;

    }

    stopDetection();

    currentMode = "detect";
    isDetecting = true;

    updateHud("Object detection activated.");

    runDetectionLoop();

}


function stopDetection() {

    isDetecting = false;

    if (detectionTimer) {

        clearTimeout(detectionTimer);

        detectionTimer = null;

    }

}


/* =====================================================
   OCR TEXT RECOGNITION
   ===================================================== */

async function performOcr() {

    if (isProcessingOcr) return;

    if (!isCameraReady || !video.videoWidth) {

        updateHud("Camera is not ready.");

        speak("Camera is not ready.");

        return;

    }

    if (!tesseractWorker) {

        updateHud("Text recognition is unavailable.");

        speak("Text recognition is unavailable.");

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

        const result = await tesseractWorker.recognize(
            tempCanvas
        );

        const recognizedText = result.data.text
            .replace(/[\n\r]+/g, " ")
            .trim();

        if (recognizedText.length > 2) {

            const message =
                "The detected text says: " +
                recognizedText;

            updateHud(message);

            speak(message, true);

        } else {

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

        speak("AI model is not ready.");

        return;

    }

    if (!isCameraReady || !video.videoWidth) {

        updateHud("Camera is not ready.");

        return;

    }

    updateHud("Analyzing camera view...");

    speak("Analyzing surroundings.");

    try {

        const predictions = await model.detect(video);

        const filtered = predictions.filter(
            obj => obj.score >= CONFIDENCE_THRESHOLD
        );

        const detectedClasses = [
            ...new Set(
                filtered.map(obj => obj.class)
            )
        ];

        if (detectedClasses.length === 0) {

            updateHud("No recognizable objects detected.");

            speak(
                "No recognizable objects detected.",
                true
            );

        } else {

            const summary =
                "I can identify these objects: " +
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
   EMERGENCY LOCATION SHARING
   ===================================================== */

function triggerSos() {

    const message =
        "Emergency assistance requested. Retrieving your location.";

    updateHud(message, true);

    speak(message, true);

    if (!navigator.geolocation) {

        updateHud("Location services are unavailable.", true);

        speak("Location services are unavailable.");

        return;

    }

    navigator.geolocation.getCurrentPosition(

        async position => {

            const latitude = position.coords.latitude;

            const longitude = position.coords.longitude;

            const mapsUrl =
                `https://maps.google.com/?q=${latitude},${longitude}`;

            console.log("Location:", mapsUrl);

            updateHud(
                "Location retrieved. Choose whether to share it."
            );

            speak("Your location has been retrieved.");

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

            } else {

                try {

                    await navigator.clipboard.writeText(mapsUrl);

                    updateHud(
                        "Location link copied. You can share it with someone you trust."
                    );

                }

                catch (error) {

                    updateHud(
                        "Location retrieved. Sharing is unavailable on this browser."
                    );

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
   MODE SWITCHING
   ===================================================== */

function setActiveButton(buttonId) {

    document.querySelectorAll(".control-btn").forEach(button => {

        button.classList.remove("active");

    });

    const selectedButton = $(buttonId);

    if (selectedButton) {

        selectedButton.classList.add("active");

    }

}


/* =====================================================
   OBJECT DETECTION BUTTON
   ===================================================== */

if (objectButton) {

    objectButton.addEventListener("click", () => {

        if (!model || !isCameraReady) {

            speak("Camera or AI model is not ready.");

            return;

        }

        setActiveButton("toggleObjBtn");

        startDetection();

        speak("Object detection activated.");

    });

}


/* =====================================================
   OCR BUTTON
   ===================================================== */

if (ocrButton) {

    ocrButton.addEventListener("click", async () => {

        stopDetection();

        currentMode = "ocr";

        setActiveButton("toggleOcrBtn");

        if (ctx && canvas) {

            ctx.clearRect(
                0,
                0,
                canvas.width,
                canvas.height
            );

        }

        await performOcr();

    });

}


/* =====================================================
   SCENE ANALYSIS BUTTON
   ===================================================== */

if (sceneButton) {

    sceneButton.addEventListener("click", async () => {

        stopDetection();

        currentMode = "scene";

        setActiveButton("toggleSceneBtn");

        if (ctx && canvas) {

            ctx.clearRect(
                0,
                0,
                canvas.width,
                canvas.height
            );

        }

        await performSceneAnalysis();

    });

}


/* =====================================================
   SOS BUTTON
   ===================================================== */

if (sosButton) {

    sosButton.addEventListener("click", () => {

        triggerSos();

    });

}


/* =====================================================
   START APPLICATION
   ===================================================== */

if (startButton) {

    startButton.addEventListener("click", async () => {

        if (isStarting) return;

        isStarting = true;
        startButton.disabled = true;

        try {

            if (splashOverlay) {

                splashOverlay.classList.add("hidden");

            }

            updateNetworkStatus();

            speak(
                "Welcome to VisionMate AI.",
                true
            );

            // STEP 1: Start camera
            const cameraReady = await initCamera();

            if (!cameraReady) return;

            // STEP 2: Load AI model
            const modelReady = await loadAIModel();

            if (!modelReady) {

                updateHud(
                    "Camera is working, but AI detection could not load.",
                    true
                );

                return;

            }

            // STEP 3: Prepare OCR in background
            initOcr();

            // STEP 4: Start detection
            currentMode = "detect";

            setActiveButton("toggleObjBtn");

            startDetection();

            updateHud(
                "VisionMate AI is active. Object detection is running."
            );

            speak(
                "VisionMate AI is active.",
                true
            );

        }

        finally {

            isStarting = false;
            startButton.disabled = false;

        }

    });

} else {

    console.error("Start button not found.");

}


/* =====================================================
   SERVICE WORKER
   ===================================================== */

if ("serviceWorker" in navigator) {

    window.addEventListener("load", async () => {

        try {

            await navigator.serviceWorker.register("./sw.js");

            console.log(
                "VisionMate service worker registered."
            );

        }

        catch (error) {

            console.error(
                "Service worker registration failed:",
                error
            );

        }

    });

}


/* =====================================================
   APPLICATION INITIALIZATION
   ===================================================== */

updateNetworkStatus();

console.log(
    "VisionMate AI Version 3.0 initialized."
);
