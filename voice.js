```javascript
/* =====================================================
   VISIONMATE AI — VOICE ASSISTANT & HAPTICS
   File: voice.js
   ===================================================== */

"use strict";

const VoiceAssistant = (() => {

  let lastSpoken = "";
  let lastTime = 0;
  let recognition = null;
  let isListening = false;

  let currentLanguage = "en-IN";

  // --------------------------------
  // SPEECH OUTPUT
  // --------------------------------

  function speak(text, priority = false) {

    if (!("speechSynthesis" in window) || !text) return;

    const now = Date.now();

    // Prevent duplicate announcements
    if (
      !priority &&
      text === lastSpoken &&
      now - lastTime < 5000
    ) {
      return;
    }

    // Stop previous speech for urgent messages
    if (priority) {
      window.speechSynthesis.cancel();
      vibrate([150, 80, 150]);
    }

    const utterance = new SpeechSynthesisUtterance(text);

    utterance.lang = currentLanguage;
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    lastSpoken = text;
    lastTime = now;

    window.speechSynthesis.speak(utterance);
  }

  // --------------------------------
  // VIBRATION
  // --------------------------------

  function vibrate(pattern = 60) {

    if ("vibrate" in navigator) {
      navigator.vibrate(pattern);
    }

  }

  // --------------------------------
  // CHANGE LANGUAGE
  // --------------------------------

  function setLanguage(language) {

    if (language === "ta" || language === "ta-IN") {
      currentLanguage = "ta-IN";
    } else {
      currentLanguage = "en-IN";
    }

  }

  // --------------------------------
  // START VOICE RECOGNITION
  // --------------------------------

  function startListening(onCommand) {

    const SpeechRec =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRec) {

      speak(
        "Voice commands are not supported in this browser.",
        true
      );

      return;
    }

    // Avoid multiple microphone sessions
    if (isListening) {
      stopListening();
    }

    if (recognition) {
      try {
        recognition.abort();
      } catch (_) {}
    }

    recognition = new SpeechRec();

    recognition.lang = currentLanguage;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {

      isListening = true;
      vibrate(60);

    };

    recognition.onresult = (event) => {

      const transcript =
        event.results[0][0].transcript
          .toLowerCase()
          .trim();

      console.log("Voice command:", transcript);

      if (typeof onCommand === "function") {
        onCommand(transcript);
      }

    };

    recognition.onerror = (event) => {

      isListening = false;

      console.warn(
        "Voice recognition error:",
        event.error
      );

      if (event.error === "not-allowed") {

        speak(
          "Please allow microphone permission.",
          true
        );

      } else if (event.error !== "aborted") {

        speak(
          "I couldn't understand. Please try again."
        );

      }

    };

    recognition.onend = () => {

      isListening = false;

    };

    try {

      recognition.start();

    } catch (error) {

      isListening = false;

      console.error(
        "Could not start voice recognition:",
        error
      );

    }

  }

  // --------------------------------
  // STOP LISTENING
  // --------------------------------

  function stopListening() {

    if (recognition) {

      try {
        recognition.abort();
      } catch (_) {}

    }

    isListening = false;

  }

  // --------------------------------
  // STOP SPEAKING
  // --------------------------------

  function stopSpeaking() {

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

  }

  // --------------------------------
  // PUBLIC FUNCTIONS
  // --------------------------------

  return {

    speak,
    startListening,
    stopListening,
    stopSpeaking,
    setLanguage,
    vibrate

  };

})();
```
