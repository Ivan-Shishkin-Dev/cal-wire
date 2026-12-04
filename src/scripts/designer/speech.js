// The microphone button: the browser's own speech recognition, where it has
// one. The site never records or stores audio. On some browsers the browser
// maker's speech service does the recognizing.

export function createSpeech({ onInterim, onFinal, onState }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return { supported: false, start() {}, stop() {} };

  let recognition = null;

  function start() {
    if (recognition) return;
    recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = event => {
      const result = event.results[event.results.length - 1];
      const text = result[0].transcript.trim();
      if (result.isFinal) onFinal(text);
      else onInterim(text);
    };
    recognition.onerror = event => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") onState("denied");
      // Staying quiet or pressing the button again isn't a failure.
      else if (event.error !== "no-speech" && event.error !== "aborted") onState("error");
    };
    recognition.onend = () => {
      recognition = null;
      onState("idle");
    };
    try {
      recognition.start();
      onState("listening");
    } catch {
      recognition = null;
      onState("error");
    }
  }

  return { supported: true, start, stop: () => recognition?.stop() };
}
