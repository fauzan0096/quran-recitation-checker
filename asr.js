// © 2026 F A FS — Bayyin (بيّن). All rights reserved. Copying, redistribution
// or modification without written permission is not permitted (see LICENSE).

// On-device speech recognition + audio helpers.
//
// The model is a Whisper checkpoint fine-tuned on Quran recitation, exported to
// ONNX by the community, and run in the browser by Transformers.js (ONNX
// Runtime Web, WebAssembly). No audio leaves the device: the only network call
// is the one-time download of the model weights, which the browser keeps in the
// Cache API / IndexedDB and reuses afterwards.

// The library that runs the model is served from our own Cloudflare Worker, so a
// check asks no other company for the code that does the work. The CDN copies
// stay behind it as a fallback: if the Worker is down or the asset is missing,
// the app does exactly what it did before.
const LOCAL_LIB = 'https://bayyin-push.anbiyawarsatul.workers.dev/ort/transformers.min.js';

const CANDIDATES = [
  { url: LOCAL_LIB, local: true },
  {
    url: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js',
    local: false,
  },
  { url: 'https://esm.sh/@huggingface/transformers@4', local: false },
  {
    url: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/dist/transformers.min.js',
    local: false,
  },
];

const TARGET_RATE = 16000;

// The aya's own text is given to Whisper as a prompt, so it stays inside the verse.
// It costs decoding time on every check: USE_PROMPT=false turns it off for tests,
// and PROMPT_MAX keeps it short.
const USE_PROMPT = true;
const PROMPT_MAX = 300;

export const MODELS = [
  {
    // Bundled in this repository (`models/bayyin-tiny/`), so the app never
    // depends on another person's Hugging Face repo for the model it uses.
    id: 'bayyin-tiny',
    label: 'Bayyin Tiny — app ke sath (bina internet)',
    localPath: 'models/',
    // Used only if the bundled copy cannot be read on a device.
    fallback: 'Sharjeelbaig/whisper-tiny-ar-quran-onnx',
  },
  {
    // The high-accuracy model, bundled in the same domain's user-site repo
    // (`/vendor/bayyin-base/`) by the "Bundle the Base model" workflow. It is
    // loaded from there and nowhere else — never from Hugging Face.
    id: 'bayyin-base',
    label: 'Bayyin Base — behtar accuracy (app ke sath)',
    localPath: '/vendor/',
    ownOnly: true,
  },
];

/**
 * Where a model's files sit, as the prefix Transformers.js joins with the model
 * id and file name. It fetches that relative path from this origin.
 *
 * (Handing the library a full URL does not work in 4.3.2: a URL is not a valid
 * model id, so it aborts with "local file missing … invalid model ID".)
 */
function localPathOf(modelId) {
  const entry = MODELS.find((model) => model.id === modelId);
  return (entry && entry.localPath) || 'models/';
}

/** The id to try when a model will not load; '' when it must stay on our own copy. */
function fallbackOf(modelId) {
  const entry = MODELS.find((model) => model.id === modelId);
  if (!entry || entry.ownOnly) return '';
  return entry.fallback || '';
}

let libPromise = null;
let libIsLocal = false;
let libVersion = '';

// ---------------------------------------------- the model on its own thread
// Whisper decoding is heavy. On the page's main thread it froze the whole app
// while an aya was checked; in a Web Worker the same model (and the same
// Transformers.js) runs beside the page, which keeps drawing. If a worker cannot
// be created, everything falls back to the code below, exactly as before.
let asrWorker = null;
let asrWorkerBroken = false;
let asrSeq = 0;
const asrPending = new Map();

function worker() {
  if (asrWorker) return asrWorker;
  if (asrWorkerBroken || typeof Worker === 'undefined') return null;
  try {
    asrWorker = new Worker('asr-worker.js', { type: 'module' });
  } catch (error) {
    asrWorkerBroken = true;
    asrWorker = null;
    return null;
  }
  asrWorker.onmessage = (event) => {
    const msg = event.data || {};
    const entry = asrPending.get(msg.id);
    if (!entry) return;
    if (msg.type === 'progress') {
      if (entry.onProgress) {
        try {
          entry.onProgress(msg.data || {});
        } catch (error) {
          /* a broken progress line must not stop the model */
        }
      }
      return;
    }
    asrPending.delete(msg.id);
    if (msg.type === 'failed') entry.reject(new Error(msg.message || 'Model worker error'));
    else {
      if (msg.type === 'loaded' && msg.version) libVersion = String(msg.version);
      entry.resolve(msg.text !== undefined ? msg.text : true);
    }
  };
  asrWorker.onerror = (event) => {
    asrWorkerBroken = true;
    asrWorker = null;
    const error = new Error('Model worker fail ho gaya');
    for (const [, entry] of asrPending) entry.reject(error);
    asrPending.clear();
    console.warn('asr worker failed', event && event.message ? event.message : event);
  };
  return asrWorker;
}

function askWorker(message, timeoutMs, onProgress, transfer) {
  const target = worker();
  if (!target) return Promise.reject(new Error('no worker'));
  const id = (asrSeq += 1);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      asrPending.delete(id);
      reject(new Error('Model worker ne jawab nahi diya'));
    }, timeoutMs || 180000);
    asrPending.set(id, {
      onProgress,
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    try {
      target.postMessage({ ...message, id }, transfer || []);
    } catch (error) {
      asrPending.delete(id);
      clearTimeout(timer);
      reject(error);
    }
  });
}

async function loadLibrary(options = {}) {
  const remoteOnly = Boolean(options.remoteOnly);
  if (!libPromise) {
    libPromise = (async () => {
      const errors = [];
      for (const candidate of CANDIDATES) {
        if (remoteOnly && candidate.local) continue;
        try {
          const lib = await import(/* webpackIgnore: true */ candidate.url);
          if (lib && typeof lib.pipeline === 'function') {
            libIsLocal = candidate.local;
            if (lib.env) {
              // The model files are served by this app's own origin: the library
              // joins env.localModelPath + model id and fetches that path.
              lib.env.allowLocalModels = true;
              lib.env.allowRemoteModels = true;
              lib.env.localModelPath = 'models/';
              lib.env.useBrowserCache = true;
              // Use the phone's cores: on Android the default single thread is
              // what makes the first check feel so slow.
              try {
                const cores = Math.min(4, Math.max(1, navigator.hardwareConcurrency || 2));
                if (lib.env.backends && lib.env.backends.onnx && lib.env.backends.onnx.wasm) {
                  lib.env.backends.onnx.wasm.numThreads = cores;
                }
              } catch (error) {
                /* older build without the setting */
              }
            }
            libVersion = (lib.env && lib.env.version) || '';
            return lib;
          }
          errors.push(`${candidate.url}: pipeline export nahi mila`);
        } catch (error) {
          errors.push(`${candidate.url}: ${error && error.message ? error.message : error}`);
        }
      }
      throw new Error(`Speech library load nahi hui. ${errors.join(' | ')}`);
    })().catch((error) => {
      libPromise = null; // next try must retry, not replay the old failure
      throw error;
    });
  }
  return libPromise;
}

/** Version of the loaded Transformers.js, for the status line. */
export function libraryVersion() {
  return libVersion;
}

/**
 * Create the ASR pipeline.
 * @param {string} modelId Hugging Face repo id of the ONNX Quran model.
 * @param {(progress: object) => void} onProgress Transformers.js progress event.
 */
export async function loadModel(modelId, onProgress = () => {}) {
  const alt = fallbackOf(modelId);
  const localPath = localPathOf(modelId);

  // Prefer the worker: the model and the decoding stay off the page's thread.
  if (worker()) {
    try {
      await askWorker({ type: 'load', modelId, localPath }, 360000, onProgress);
      return { worker: true };
    } catch (error) {
      console.warn('worker could not load the model', error);
      if (alt) {
        try {
          await askWorker({ type: 'load', modelId: alt }, 360000, onProgress);
          return { worker: true };
        } catch (inner) {
          console.warn('fallback model failed too', inner);
        }
      }
    }
  }

  let lib = await loadLibrary();
  const applyModel = () => {
    if (lib.env) lib.env.localModelPath = localPath;
  };
  applyModel();
  const options = {
    device: 'wasm',
    progress_callback: (progress) => {
      try {
        onProgress(progress || {});
      } catch (error) {
        console.warn('progress callback failed', error);
      }
    },
  };
  // v3/v4 pick the quantised ONNX files with `dtype`; v2 used `quantized`.
  if (lib.env && lib.env.backends) options.dtype = 'q8';
  else options.quantized = true;

  // A stalled load must end with a message, not an endless "load ho raha hai".
  // Each attempt gets its own timer, so a failed first try cannot make the
  // second one reject at once.
  const build = (id) => {
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(
              'Model 6 minute me tayyar nahi hua — internet slow hai ya model is phone ke liye bara hai.'
            )
          ),
        360000
      );
    });
    return Promise.race([lib.pipeline('automatic-speech-recognition', id, options), timeout]).finally(
      () => {
        if (timer) clearTimeout(timer);
      }
    );
  };

  const attempt = async () => {
    try {
      return await build(modelId);
    } catch (error) {
      if (!alt) throw error;
      return build(alt);
    }
  };

  try {
    return await attempt();
  } catch (error) {
    // Our own copy of the library would not start. Go back to the CDN — the way
    // the app worked before — rather than leave the person with a model that
    // cannot load at all.
    if (!libIsLocal) throw error;
    libPromise = null;
    libIsLocal = false;
    lib = await loadLibrary({ remoteOnly: true });
    applyModel();
    return attempt();
  }
}

/** Drop leading/trailing silence so the model does not decode it. */
function trimSilence(samples, threshold = 0.006, padSeconds = 0.12) {
  const pad = Math.round(padSeconds * TARGET_RATE);
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]) < threshold) start += 1;
  if (start >= samples.length - 1) return samples; // all quiet: leave it to the caller

  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) < threshold) end -= 1;

  start = Math.max(0, start - pad);
  end = Math.min(samples.length - 1, end + pad);
  return samples.subarray(start, end + 1);
}

/**
 * Transcribe 16 kHz mono Float32 audio and return plain text.
 * @param {object} [options] { fast?: boolean } — fast is greedy decoding (default).
 */
export async function transcribe(instance, audioFloat32, options = {}) {
  if (!instance) throw new Error('Model load nahi hua');

  const fast = options.fast !== false;
  const audio = normalizeLevel(trimSilence(audioFloat32 || new Float32Array(0)));
  const seconds = audio.length / TARGET_RATE;

  // Fast mode is greedy (one beam): several times quicker than beam search and
  // plenty for a short aya. Accurate mode uses three beams: on a phone this is
  // close to five beams in accuracy, and about a third quicker.
  const args = {
    language: 'ar',
    task: 'transcribe',
    return_timestamps: false,
    temperature: 0,
    condition_on_previous_text: false,
    num_beams: fast ? 1 : 3,
    do_sample: false,
    max_new_tokens: Math.max(96, Math.min(448, Math.round(seconds * 8) + 64)),
  };

  // Knowing the aya makes Whisper far more accurate: it stops inventing words
  // and stays inside the verses being recited.
  const prompt = String(options.prompt || '').trim();
  if (USE_PROMPT && prompt) args.initial_prompt = prompt.slice(0, PROMPT_MAX);
  // Chunking only helps long audio; on a short aya it just adds overlap work.
  if (seconds > 30) {
    args.chunk_length_s = 30;
    args.stride_length_s = 5;
  }

  // The model loaded into the worker: hand it the samples and wait. The page
  // stays responsive while Whisper decodes. A long passage (a whole surah) is
  // many 30-second chunks, so the wait follows the length of the sound instead
  // of failing after a fixed three minutes.
  const waitMs = Math.max(180000, Number(options.timeoutMs) || 0);
  if (instance && instance.worker) {
    const copy = new Float32Array(audio);
    try {
      const text = await askWorker({ type: 'transcribe', audio: copy, args }, waitMs, null, [
        copy.buffer,
      ]);
      return collapseRunaways(String(text || ''));
    } catch (error) {
      // The worker died (phone memory, tab suspended): say so plainly instead of
      // failing with a JavaScript error nobody can act on.
      if (!worker()) {
        throw new Error('Model band ho gaya — Settings me "Model load karein" dabaein.');
      }
      throw error;
    }
  }

  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Transcribe 3 minute me mukammal nahi hua — dobara koshish karein.')),
      waitMs
    );
  });
  try {
    const output = await Promise.race([instance(audio, args), timeout]);
    const text = Array.isArray(output)
      ? output.map((part) => (part && part.text) || '').join(' ')
      : (output && output.text) || '';
    return collapseRunaways(text);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Decode any audio blob or file the browser understands into 16 kHz mono. */
export async function decodeToMono16k(input) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) throw new Error('Is browser me audio decode support nahi hai');

  const data = input instanceof ArrayBuffer ? input.slice(0) : await input.arrayBuffer();
  const context = new AudioCtx();
  let decoded;
  try {
    decoded = await new Promise((resolve, reject) => {
      // decodeAudioData detaches the buffer, so hand it a copy.
      const maybePromise = context.decodeAudioData(data.slice(0), resolve, reject);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(reject);
      }
    });
  } finally {
    if (typeof context.close === 'function') {
      try {
        const closing = context.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      } catch (error) {
        console.warn('audio context close failed', error);
      }
    }
  }

  return toMono16k(decoded);
}

function toMono16k(audioBuffer) {
  const channelCount = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  if (!length || !channelCount) return new Float32Array(0);
  const mono = new Float32Array(length);
  for (let channel = 0; channel < channelCount; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) mono[i] += samples[i] / channelCount;
  }
  return resampleMono(mono, audioBuffer.sampleRate);
}

function resampleMono(mono, sourceRate) {
  const length = mono.length;
  if (!length) return new Float32Array(0);
  if (sourceRate === TARGET_RATE) return mono;
  const ratio = sourceRate / TARGET_RATE;
  const outLength = Math.max(1, Math.floor(length / ratio));
  const out = new Float32Array(outLength);
  if (ratio > 1) {
    // Downsampling (44.1/48 kHz -> 16 kHz): average the source samples under each
    // output sample. Picking single samples folds high frequencies back into the
    // voice band (aliasing) and blurs the consonants the model relies on.
    for (let i = 0; i < outLength; i += 1) {
      const from = i * ratio;
      const to = Math.min(length, from + ratio);
      let a = Math.floor(from);
      let sum = 0;
      let weight = 0;
      while (a < to) {
        const lo = Math.max(a, from);
        const hi = Math.min(a + 1, to);
        const w = hi - lo;
        sum += mono[a] * w;
        weight += w;
        a += 1;
      }
      out[i] = weight ? sum / weight : 0;
    }
    return out;
  }
  for (let i = 0; i < outLength; i += 1) {
    const position = i * ratio;
    const index = Math.floor(position);
    const next = Math.min(index + 1, length - 1);
    const fraction = position - index;
    out[i] = mono[index] * (1 - fraction) + mono[next] * fraction;
  }
  return out;
}

/**
 * Bring a quiet recording up to a steady level (and drop the DC offset some
 * phone mics add). Gain is capped, so background noise is never blown up, and a
 * recording that is already loud is left alone.
 */
export function normalizeLevel(samples, targetPeak = 0.9, maxGain = 8) {
  const length = samples.length;
  if (!length) return samples;
  let mean = 0;
  for (let i = 0; i < length; i += 1) mean += samples[i];
  mean /= length;
  let peak = 0;
  for (let i = 0; i < length; i += 1) {
    const v = Math.abs(samples[i] - mean);
    if (v > peak) peak = v;
  }
  if (peak < 0.003) return samples; // silence: nothing to lift
  const gain = Math.min(maxGain, targetPeak / peak);
  if (gain <= 1.05 && Math.abs(mean) < 0.002) return samples;
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) out[i] = (samples[i] - mean) * Math.max(1, gain);
  return out;
}

/**
 * Whisper sometimes loops on one word or phrase. Keep at most three copies of
 * anything repeated back to back four or more times; a real recitation never
 * says the same word four times in a row without a gap.
 */
export function collapseRunaways(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  let changed = true;
  let current = words;
  while (changed) {
    changed = false;
    for (let size = 1; size <= 4 && !changed; size += 1) {
      for (let i = 0; i + size * 4 <= current.length; i += 1) {
        const unit = current.slice(i, i + size).join(' ');
        let copies = 1;
        while (current.slice(i + copies * size, i + (copies + 1) * size).join(' ') === unit) copies += 1;
        if (copies >= 4) {
          current = [...current.slice(0, i + size * 3), ...current.slice(i + copies * size)];
          changed = true;
          break;
        }
      }
    }
  }
  return current.join(' ');
}

/** 16-bit mono WAV: plays everywhere and decodes everywhere (unlike webm on iOS). */
export function encodeWav(samples, rate = TARGET_RATE) {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const text = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

/** Loudest sample of a Float32Array (0..1) — used to spot a silent recording. */
export function peakOf(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.abs(samples[i]);
    if (v > peak) peak = v;
  }
  return peak;
}

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

/** What this browser can do about the microphone, without asking permission. */
export function micSupport() {
  const secure = Boolean(typeof window !== 'undefined' && window.isSecureContext);
  const hasApi = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const hasRecorder = typeof MediaRecorder !== 'undefined';
  return { secure, hasApi, hasRecorder, mimeType: pickMimeType() };
}

/** 'granted' | 'denied' | 'prompt' | 'unknown' */
export async function micPermissionState() {
  try {
    if (navigator.permissions && navigator.permissions.query) {
      const status = await navigator.permissions.query({ name: 'microphone' });
      return status.state || 'unknown';
    }
  } catch (error) {
    return 'unknown';
  }
  return 'unknown';
}

function micErrorMessage(error) {
  const name = error && error.name ? error.name : 'Error';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Mic ki ijazat nahi mili. Browser/app me microphone Allow karein, phir dobara Record dabaein (ya neeche "audio file" se upload karein).';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Koi microphone nahi mila.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone kisi aur app ne le rakha hai — usay band kar ke dobara koshish karein.';
  }
  if (name === 'OverconstrainedError') {
    return 'Microphone ne maangi hui setting support nahi ki.';
  }
  return `Microphone error: ${error && error.message ? error.message : name}`;
}

async function openMicStream() {
  const md = navigator.mediaDevices;
  try {
    return await md.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        // A quiet reciter (a whisper beside a sleeping child) is raised to a fair
        // level. Without it the model heard nothing and marked ayaat as missing.
        autoGainControl: true,
      },
    });
  } catch (error) {
    // Some phones/WebViews reject the extra settings: retry with the plain request.
    if (error && (error.name === 'OverconstrainedError' || error.name === 'TypeError')) {
      return md.getUserMedia({ audio: true });
    }
    throw error;
  }
}

function stopStream(stream) {
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch (error) {
      console.warn('track stop failed', error);
    }
  });
}

/**
 * Start recording from the microphone.
 *
 * Main path: Web Audio (raw samples -> WAV). It does not depend on MediaRecorder,
 * so it works on iOS Safari, Android WebView and PWAs where MediaRecorder stops
 * by itself right after start. Fallback: MediaRecorder.
 *
 * Returned object: stop() always resolves with a Blob (empty if nothing came),
 * getState() is 'recording' | 'inactive', getPeak() is the loudest level heard
 * so far (0..1, or -1 when unknown).
 *
 * @returns {Promise<{stop: () => Promise<Blob>, cancel: () => void, getState: () => string, getPeak: () => number, kind: string}>}
 */
export async function startRecording(options = {}) {
  const maxSeconds = options.maxSeconds || 120;

  if (!window.isSecureContext) {
    throw new Error('Microphone ke liye secure page (https) chahiye.');
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Is browser me microphone API nahi hai — "audio file" se upload karein.');
  }

  // iOS/Safari only lets an AudioContext start inside the tap itself, so create
  // it now, before the first await.
  let context = null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (AudioCtx) {
    try {
      context = new AudioCtx();
      if (context.state === 'suspended' && context.resume) context.resume().catch(() => {});
    } catch (error) {
      context = null;
    }
  }
  const closeContext = () => {
    if (context && typeof context.close === 'function') {
      try {
        const closing = context.close();
        if (closing && closing.catch) closing.catch(() => {});
      } catch (error) {
        console.warn('audio context close failed', error);
      }
    }
  };

  let stream;
  try {
    stream = await openMicStream();
  } catch (error) {
    closeContext();
    throw new Error(micErrorMessage(error));
  }

  if (context && typeof context.createScriptProcessor === 'function' && context.createMediaStreamSource) {
    try {
      return startPcmCapture(context, stream, maxSeconds);
    } catch (error) {
      console.warn('Web Audio capture shuru nahi hua, MediaRecorder try ho raha hai', error);
    }
  }
  closeContext();
  return startMediaRecorderCapture(stream, maxSeconds);
}

function startPcmCapture(context, stream, maxSeconds) {
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const silent = context.createGain();
  silent.gain.value = 0; // keeps the graph running without echoing the mic to the speaker

  const rate = context.sampleRate || 48000;
  const maxSamples = Math.max(1, maxSeconds) * rate;
  const chunks = [];
  let total = 0;
  let peak = 0;
  let settled = false;
  let maxTimer = null;
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  function finish() {
    if (settled) return;
    settled = true;
    if (maxTimer) window.clearTimeout(maxTimer);
    try {
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      silent.disconnect();
    } catch (error) {
      console.warn('audio graph disconnect failed', error);
    }
    stopStream(stream);
    try {
      const closing = context.close();
      if (closing && closing.catch) closing.catch(() => {});
    } catch (error) {
      console.warn('audio context close failed', error);
    }
    if (!total) {
      resolveDone(new Blob([], { type: 'audio/wav' }));
      return;
    }
    const all = new Float32Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      all.set(chunk, offset);
      offset += chunk.length;
    }
    chunks.length = 0;
    resolveDone(encodeWav(resampleMono(all, rate), TARGET_RATE));
  }

  processor.onaudioprocess = (event) => {
    if (settled) return;
    const input = event.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));
    total += input.length;
    const level = peakOf(input);
    if (level > peak) peak = level;
    if (total >= maxSamples) finish();
  };

  source.connect(processor);
  processor.connect(silent);
  silent.connect(context.destination);
  if (context.state === 'suspended' && context.resume) context.resume().catch(() => {});

  maxTimer = window.setTimeout(finish, maxSeconds * 1000 + 500);
  // The OS took the mic away (call, another app): keep what we have.
  stream.getTracks().forEach((track) => track.addEventListener('ended', finish));

  return {
    kind: 'webaudio',
    getState: () => (settled ? 'inactive' : 'recording'),
    getPeak: () => peak,
    stop() {
      finish();
      return done;
    },
    cancel() {
      chunks.length = 0;
      total = 0;
      finish();
    },
  };
}

function startMediaRecorderCapture(stream, maxSeconds) {
  if (typeof MediaRecorder === 'undefined') {
    stopStream(stream);
    throw new Error('Is browser me recording support nahi hai — "audio file" se upload karein.');
  }

  const mimeType = pickMimeType();
  let recorder;
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch (error) {
    stopStream(stream);
    throw new Error(`Recorder ban nahi paya: ${error.message}`);
  }

  const chunks = [];
  let settled = false;
  let maxTimer = null;
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  function finish() {
    if (settled) return;
    settled = true;
    if (maxTimer) window.clearTimeout(maxTimer);
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch (error) {
        console.warn('recorder stop failed', error);
      }
    }
    stopStream(stream);
    resolveDone(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }));
  }

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size) chunks.push(event.data);
  };
  // Stop and WAIT for onstop: the last chunk arrives just before it.
  function requestStop() {
    if (!settled && recorder.state !== 'inactive') {
      try {
        recorder.stop();
        return;
      } catch (error) {
        console.warn('recorder stop failed', error);
      }
    }
    finish();
  }
  recorder.onstop = () => finish();
  recorder.onerror = (event) => {
    console.warn('MediaRecorder error', event && event.error ? event.error : event);
    finish();
  };
  stream.getTracks().forEach((track) => track.addEventListener('ended', requestStop));

  try {
    recorder.start(500);
  } catch (error) {
    try {
      recorder.start();
    } catch (inner) {
      stopStream(stream);
      throw new Error(`Recording shuru nahi hui: ${inner && inner.message ? inner.message : inner}`);
    }
  }
  maxTimer = window.setTimeout(requestStop, maxSeconds * 1000);

  return {
    kind: 'mediarecorder',
    getState: () => (settled ? 'inactive' : recorder.state),
    getPeak: () => -1,
    stop() {
      requestStop();
      return done;
    },
    cancel() {
      chunks.length = 0;
      finish();
    },
  };
}
