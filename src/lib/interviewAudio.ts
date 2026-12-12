const HEADPHONE_LABEL_REGEX = /headphone|headset|earbud|airpod|buds|earphone|bluetooth/i;
const SUSTAINED_SPEECH_RMS_THRESHOLD = 0.032;
const SUSTAINED_SPEECH_MS_REQUIRED = 400;
const CHUNK_DURATION_MS = 50;

export type AudioInitErrorCode =
  | 'permission_blocked_iframe'
  | 'permission_denied'
  | 'no_microphone'
  | 'mic_in_use'
  | 'audio_engine_error'
  | 'unsupported_browser';

export class AudioInitError extends Error {
  readonly code: AudioInitErrorCode;
  readonly detailName: string;

  constructor(code: AudioInitErrorCode, message: string, detailName = '') {
    super(message);
    this.code = code;
    this.detailName = detailName;
  }
}

export function isEmbeddedInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function isMicrophoneFeatureAllowedByPolicy(): boolean {
  if (typeof document === 'undefined') return true;
  const docWithPolicy = document as Document & {
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
  };
  try {
    if (typeof docWithPolicy.permissionsPolicy?.allowsFeature === 'function') {
      return docWithPolicy.permissionsPolicy.allowsFeature('microphone');
    }
    if (typeof docWithPolicy.featurePolicy?.allowsFeature === 'function') {
      return docWithPolicy.featurePolicy.allowsFeature('microphone');
    }
  } catch {
    // Ignore featurePolicy read errors
  }
  return true;
}

export function classifyMicrophoneError(err: unknown): AudioInitError {
  if (err instanceof AudioInitError) {
    return err;
  }

  const errObj = err as { name?: unknown; message?: unknown } | null;
  const name = typeof errObj?.name === 'string' ? errObj.name : '';

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return new AudioInitError(
      'no_microphone',
      'No working microphone was found on this device. Connect a microphone and try again, or switch to Text Mode.',
      name,
    );
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return new AudioInitError(
      'mic_in_use',
      'Your microphone is busy or unavailable in another app or tab. Close the other audio app and retry, or switch to Text Mode.',
      name,
    );
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    const embedded = isEmbeddedInIframe();
    const policyAllowed = isMicrophoneFeatureAllowedByPolicy();
    if (embedded || !policyAllowed) {
      return new AudioInitError(
        'permission_blocked_iframe',
        'Your browser allowed microphone access on the main site, but this embedded preview frame is blocking microphone access. Open Perch in a new tab for Voice Mode, or switch to Text Mode here.',
        name,
      );
    }
    return new AudioInitError(
      'permission_denied',
      'Microphone access is blocked for this site. Allow the microphone in your browser settings and retry, or switch to Text Mode.',
      name,
    );
  }

  return new AudioInitError(
    'audio_engine_error',
    'Your microphone is enabled, but the browser audio stream could not start here. Retry or switch to Text Mode.',
    name || 'Error',
  );
}

export async function acquireMicrophoneStream(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new AudioInitError(
      'unsupported_browser',
      'Voice capture is not supported in this browser. Please use Text Mode.',
      'Unsupported',
    );
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: { ideal: 1 },
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true },
      },
      video: false,
    });
  } catch (firstErr) {
    const firstName = typeof (firstErr as { name?: unknown })?.name === 'string'
      ? String((firstErr as { name?: string }).name)
      : '';
    // Only retry plain { audio: true } if the failure could be constraint-related
    if (firstName === 'OverconstrainedError' || firstName === 'ConstraintNotSatisfiedError' || firstName === 'TypeError') {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch (fallbackErr) {
        throw classifyMicrophoneError(fallbackErr);
      }
    }
    throw classifyMicrophoneError(firstErr);
  }
}

export async function detectHeadphones(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return false;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some(
      (d) =>
        (d.kind === 'audiooutput' || d.kind === 'audioinput') &&
        typeof d.label === 'string' &&
        HEADPHONE_LABEL_REGEX.test(d.label),
    );
  } catch {
    return false;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    samples[i] = view.getInt16(i * 2, true);
  }
  return samples;
}

async function safeResumeAudioContext(ctx: AudioContext): Promise<void> {
  if (ctx.state !== 'suspended') return;
  await Promise.race([
    ctx.resume().catch(() => undefined),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, 1200);
    }),
  ]);
}

function createOutputAudioContext(): AudioContext {
  try {
    return new AudioContext({ sampleRate: 24000 });
  } catch {
    // Web Audio automatically resamples 24 kHz AudioBuffers when hardware requires native rate
    return new AudioContext();
  }
}

export interface VoiceAudioEngineCallbacks {
  onAudioChunk: (base64Pcm: string, rms: number) => void;
  onLocalInterrupt: () => void;
  onPlaybackChange: (playing: boolean) => void;
}

export class VoiceAudioEngine {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private playbackWorkletNode: AudioWorkletNode | null = null;
  private silentGainNode: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private playbackPlaying = false;
  private hasQueuedPlayback = false;
  private nextStartTime = 0;
  private usingHeadphones = false;
  private muted = false;
  private sustainedSpeechMs = 0;
  private disposed = false;
  private readonly callbacks: VoiceAudioEngineCallbacks;

  constructor(callbacks: VoiceAudioEngineCallbacks) {
    this.callbacks = callbacks;
  }

  setUsingHeadphones(value: boolean): void {
    this.usingHeadphones = value;
    if (!value) {
      this.sustainedSpeechMs = 0;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isOutputPlaying(): boolean {
    return this.playbackPlaying || this.hasQueuedPlayback || this.activeSources.size > 0;
  }

  async initMicrophoneAndAudio(preacquiredStream?: MediaStream | null): Promise<MediaStream> {
    const stream = preacquiredStream ?? (await acquireMicrophoneStream());

    if (this.disposed) {
      stream.getTracks().forEach((t) => t.stop());
      throw new AudioInitError('audio_engine_error', 'Audio engine disposed.');
    }

    this.mediaStream = stream;

    try {
      const inputCtx = new AudioContext();
      await safeResumeAudioContext(inputCtx);
      await inputCtx.audioWorklet.addModule('/audio/capture-processor.js');

      const outputCtx = createOutputAudioContext();
      await safeResumeAudioContext(outputCtx);

      let playbackNode: AudioWorkletNode | null = null;
      if (outputCtx.audioWorklet) {
        try {
          await outputCtx.audioWorklet.addModule('/audio/playback-processor.js');
          playbackNode = new AudioWorkletNode(outputCtx, 'perch-playback-processor');
          playbackNode.port.onmessage = (event: MessageEvent<{ type?: string; playing?: boolean }>) => {
            if (this.disposed) return;
            if (event.data?.type === 'playing') {
              const nextPlaying = Boolean(event.data.playing);
              if (!nextPlaying) {
                this.hasQueuedPlayback = false;
              }
              if (this.playbackPlaying !== nextPlaying) {
                this.playbackPlaying = nextPlaying;
                this.callbacks.onPlaybackChange(nextPlaying);
              }
            }
          };
          playbackNode.connect(outputCtx.destination);
        } catch {
          playbackNode = null;
        }
      }

      if (this.disposed) {
        if (playbackNode) {
          playbackNode.port.onmessage = null;
          playbackNode.disconnect();
        }
        await inputCtx.close().catch(() => undefined);
        await outputCtx.close().catch(() => undefined);
        stream.getTracks().forEach((t) => t.stop());
        throw new AudioInitError('audio_engine_error', 'Audio engine disposed.');
      }

      this.inputCtx = inputCtx;
      this.outputCtx = outputCtx;
      this.playbackWorkletNode = playbackNode;

      const source = inputCtx.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(inputCtx, 'perch-capture-processor');
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;

      worklet.port.onmessage = (event: MessageEvent<{ pcmBuffer?: ArrayBuffer; rms?: number }>) => {
        if (this.disposed) return;
        const pcmBuffer = event.data?.pcmBuffer;
        const rms = typeof event.data?.rms === 'number' ? event.data.rms : 0;
        if (!pcmBuffer) return;

        if (!this.muted) {
          const base64 = arrayBufferToBase64(pcmBuffer);
          this.callbacks.onAudioChunk(base64, rms);
        }

        if (this.usingHeadphones && this.isOutputPlaying() && !this.muted) {
          if (rms >= SUSTAINED_SPEECH_RMS_THRESHOLD) {
            this.sustainedSpeechMs += CHUNK_DURATION_MS;
            if (this.sustainedSpeechMs >= SUSTAINED_SPEECH_MS_REQUIRED) {
              this.sustainedSpeechMs = 0;
              this.stopAllOutputAudio();
              this.callbacks.onLocalInterrupt();
            }
          } else if (rms < SUSTAINED_SPEECH_RMS_THRESHOLD * 0.75) {
            this.sustainedSpeechMs = 0;
          }
        } else {
          this.sustainedSpeechMs = 0;
        }
      };

      source.connect(worklet);
      worklet.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      this.sourceNode = source;
      this.workletNode = worklet;
      this.silentGainNode = silentGain;

      return stream;
    } catch (err) {
      if (err instanceof AudioInitError) {
        throw err;
      }
      const errObj = err as { name?: unknown } | null;
      const detailName = typeof errObj?.name === 'string' ? errObj.name : 'AudioWorkletError';
      throw new AudioInitError(
        'audio_engine_error',
        'Your microphone is enabled, but the browser audio processor could not start here. Retry or switch to Text Mode.',
        detailName,
      );
    }
  }

  enqueueOutputPcmBase64(base64Pcm: string): void {
    if (this.disposed || !this.outputCtx) return;

    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }

    const int16 = base64ToInt16Array(base64Pcm);
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i += 1) {
      float32[i] = int16[i] / 32768;
    }

    if (this.playbackWorkletNode) {
      this.hasQueuedPlayback = true;
      this.playbackWorkletNode.port.postMessage(
        { type: 'samples', samples: float32 },
        [float32.buffer],
      );
      return;
    }

    // Fallback scheduled buffer playback if playback AudioWorklet is unavailable
    const buffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.08, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    const wasPlaying = this.activeSources.size > 0;
    this.activeSources.add(source);
    if (!wasPlaying) {
      this.callbacks.onPlaybackChange(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.callbacks.onPlaybackChange(false);
      }
    };

    source.start(startAt);
  }

  flushOutputAudio(): void {
    if (this.disposed) return;
    if (this.playbackWorkletNode) {
      this.playbackWorkletNode.port.postMessage({ type: 'flush' });
    }
  }

  stopAllOutputAudio(): void {
    this.hasQueuedPlayback = false;
    if (this.playbackWorkletNode) {
      this.playbackWorkletNode.port.postMessage({ type: 'clear' });
    }
    if (this.playbackPlaying) {
      this.playbackPlaying = false;
      this.callbacks.onPlaybackChange(false);
    }

    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }

    const hadSources = this.activeSources.size > 0;
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped source errors
      }
    }
    this.activeSources.clear();
    if (hadSources) {
      this.callbacks.onPlaybackChange(false);
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAllOutputAudio();

    if (this.playbackWorkletNode) {
      this.playbackWorkletNode.port.onmessage = null;
      try {
        this.playbackWorkletNode.disconnect();
      } catch {
        // ignore
      }
      this.playbackWorkletNode = null;
    }
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // ignore
      }
      this.silentGainNode = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      await this.inputCtx.close().catch(() => undefined);
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      await this.outputCtx.close().catch(() => undefined);
      this.outputCtx = null;
    }
  }
}
