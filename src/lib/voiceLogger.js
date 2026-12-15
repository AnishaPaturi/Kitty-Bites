// Voice-based food logging with Web Speech API and graceful MediaRecorder fallback.
// Recordings are temporary and discarded immediately after transcription.

export function isWebSpeechSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isAudioRecordingSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';
}

export function startSpeechRecognition({ lang = 'en-IN', onInterim, onFinal, onError, onEnd }) {
  const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!SpeechRec) {
    onError?.('Browser speech recognition is unavailable on this device. You can type or use the audio upload fallback.');
    return () => {};
  }

  const recognition = new SpeechRec();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalText = '';
  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const t = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) finalText += `${t} `;
      else interim += t;
    }
    if (interim) onInterim?.(finalText + interim);
    if (finalText.trim()) onFinal?.(finalText.trim());
  };

  recognition.onerror = (e) => {
    const code = e?.error || 'unknown';
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      onError?.('Microphone permission was denied. Enable microphone access or type your meal manually.');
    } else if (code === 'no-speech') {
      onError?.('No speech was detected. Try speaking closer to the microphone or edit manually.');
    } else {
      onError?.(`Voice capture issue (${code}). You can type or edit the text directly.`);
    }
  };

  recognition.onend = () => {
    onEnd?.(finalText.trim());
  };

  try {
    recognition.start();
  } catch (err) {
    onError?.(err?.message || 'Unable to start speech recognition.');
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // already stopped
    }
  };
}

/**
 * Optional server-side transcription fallback recorder.
 * Immediately stops all tracks and returns temporary base64 payload (never persisted).
 */
export async function startTemporaryAudioRecorder() {
  if (!isAudioRecordingSupported()) {
    throw new Error('Audio recording is not supported in this browser.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.start();

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          try {
            const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
            if (blob.size > 5 * 1024 * 1024) {
              reject(new Error('Audio clip is too large (max 5 MB). Keep voice clips under ~45 seconds.'));
              return;
            }
            const buffer = await blob.arrayBuffer();
            const bytes = new Uint8Array(buffer);
            let binary = '';
            for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
            resolve({
              base64: btoa(binary),
              mimeType: blob.type || 'audio/webm',
              sizeBytes: blob.size
            });
          } catch (err) {
            reject(err);
          }
        };
        recorder.stop();
      }),
    cancel: () => {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
      stream.getTracks().forEach((t) => t.stop());
    }
  };
}
