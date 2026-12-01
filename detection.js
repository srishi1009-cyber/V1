/* =====================================================
   VISIONMATE AI — VISION & DETECTION ENGINE (detection.js)
   ===================================================== */

"use strict";

const VisionEngine = (() => {
  let cocoModel = null;
  let ocrWorker = null;

  // High-priority hazards for immediate spoken alerts
  const HAZARDS = new Set([
    "person", "car", "truck", "bus", "motorcycle", "bicycle",
    "chair", "couch", "bed", "dining table", "dog", "cat", "fire hydrant", "stop sign"
  ]);

  async function initModels(onStatus) {
    if (onStatus) onStatus("Loading AI Object Detection...");
    cocoModel = await cocoSsd.load({ base: "lite_mobilenet_v2" });

    if (onStatus) onStatus("Initializing OCR Text Reader...");
    try {
      ocrWorker = await Tesseract.createWorker("eng");
    } catch (e) {
      console.warn("OCR worker delayed:", e);
    }
  }

  function getDirection(bbox, frameWidth) {
    const [x, , w] = bbox;
    const centerX = x + w / 2;
    const ratio = centerX / frameWidth;
    if (ratio < 0.35) return "on your left";
    if (ratio > 0.65) return "on your right";
    return "ahead";
  }

  async function detectObjects(videoEl, canvasEl) {
    if (!cocoModel || videoEl.readyState < 2) return null;

    const predictions = await cocoModel.detect(videoEl);
    const ctx = canvasEl.getContext("2d");
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    let topHazard = null;
    let maxRatio = 0;

    predictions.forEach(pred => {
      if (pred.score < 0.55) return;
      const [x, y, w, h] = pred.bbox;
      const label = pred.class.toLowerCase();
      const isHazard = HAZARDS.has(label);

      // Draw bounding box
      ctx.strokeStyle = isHazard ? "#ef4444" : "#00f2fe";
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "bold 15px system-ui";
      ctx.fillText(
        `${pred.class} ${Math.round(pred.score * 100)}%`,
        x + 6,
        y > 24 ? y - 8 : y + 20
      );

      const areaRatio = (w * h) / (canvasEl.width * canvasEl.height);
      if (isHazard && areaRatio > maxRatio) {
        maxRatio = areaRatio;
        topHazard = {
          name: pred.class,
          ratio: areaRatio,
          direction: getDirection(pred.bbox, canvasEl.width)
        };
      }
    });

    if (!topHazard) {
      return { alert: false, message: "Path looks clear. Walk carefully." };
    }

    if (topHazard.ratio > 0.25) {
      return {
        alert: true,
        message: `Warning! ${topHazard.name} very close ${topHazard.direction}. Stop and check.`
      };
    }
    if (topHazard.ratio > 0.09) {
      return {
        alert: true,
        message: `Caution. ${topHazard.name} detected ${topHazard.direction}.`
      };
    }
    return {
      alert: false,
      message: `${topHazard.name} detected ${topHazard.direction}.`
    };
  }

  async function analyzeScene(videoEl) {
    if (!cocoModel || videoEl.readyState < 2) return "Camera not ready.";
    const predictions = await cocoModel.detect(videoEl);
    const valid = predictions.filter(p => p.score >= 0.5);

    if (!valid.length) return "Open space around you. No major objects detected.";

    const counts = {};
    valid.forEach(p => {
      counts[p.class] = (counts[p.class] || 0) + 1;
    });

    const summary = Object.entries(counts)
      .map(([name, count]) => `${count} ${name}${count > 1 ? "s" : ""}`)
      .join(", ");

    const hasVehicles = valid.some(p => ["car", "bus", "truck", "motorcycle"].includes(p.class));
    const hasFurniture = valid.some(p => ["chair", "couch", "bed", "dining table", "tv"].includes(p.class));

    let context = "You are in an open area";
    if (hasVehicles) context = "You appear to be near a road or parking area";
    else if (hasFurniture) context = "You appear to be indoors";

    return `${context}. I see ${summary}.`;
  }

  async function readText(videoEl) {
    if (!ocrWorker) return "Text reader is still loading. Please try again.";
    const temp = document.createElement("canvas");
    temp.width = videoEl.videoWidth;
    temp.height = videoEl.videoHeight;
    temp.getContext("2d").drawImage(videoEl, 0, 0, temp.width, temp.height);

    const { data: { text } } = await ocrWorker.recognize(temp);
    const cleaned = text.replace(/\s+/g, " ").trim();
    return cleaned.length > 2
      ? `The text reads: ${cleaned}`
      : "No readable text found. Hold the camera steady closer to the sign.";
  }

  return { initModels, detectObjects, analyzeScene, readText };
})();