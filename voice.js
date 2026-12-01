/* =====================================================
   VISIONMATE AI — VOICE ASSISTANT & HAPTICS (voice.js)
   ===================================================== */

"use strict";

const VoiceAssistant = (() => {
  let lastSpoken = "";
  let lastTime = 0;
  let recognition = null;

  function speak(text, priority = false) {
    if (!("speechSynthesis" in window) || !text) return;
    const now = Date.now();

    // Prevent repeating the exact same non-urgent message within 5 seconds
    if (!priority && text === lastSpoken && now - lastTime < 5000) return;

    if (priority) {
      window.speechSynthesis.cancel();
      if (navigator.vibrate) navigator.vibrate([150, 80, 150]);
    }

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = 1.05;
    utter.pitch = 1.0;
    utter.volume = 1.0;

    lastSpoken = text;
    lastTime = now;
    window.speechSynthesis.speak(utter);
  }

  function startListening(onCommand) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      speak("Voice commands are not supported on this browser.", true);
      return;
    }

    if (recognition) {
      try { recognition.abort(); } catch (_) {}
    }

    recognition = new SpeechRec();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      if (navigator.vibrate) navigator.vibrate(60);
    };

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript.toLowerCase().trim();
      if (onCommand) onCommand(transcript);
    };

    recognition.onerror = () => {
      speak("I didn't catch that. Tap the screen and speak again.");
    };

    recognition.start();
  }

  return { speak, startListening };
})();