/**
 * AudioWorkletProcessor that downsamples mono mic input from the browser's
 * native AudioContext sampleRate to 16 kHz 16-bit little-endian PCM using an
 * anti-aliased boxcar accumulator across render quanta, emitting 50 ms frames.
 */
class PerchCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._targetRate = 16000;
    this._targetChunkSamples = 800; // 50 ms at 16 kHz
    this._outBuffer = new Int16Array(this._targetChunkSamples);
    this._outIndex = 0;
    this._sumSquares = 0;
    this._accum = 0;
    this._accumWeight = 0;
  }

  process(inputs) {
    const input = inputs && inputs[0] && inputs[0][0];
    if (!input || input.length === 0) {
      return true;
    }

    const srcRate = sampleRate || 16000;
    const ratio = srcRate / this._targetRate;

    if (Math.abs(ratio - 1) < 0.001) {
      for (let i = 0; i < input.length; i += 1) {
        this._pushSample(input[i]);
      }
      return true;
    }

    for (let i = 0; i < input.length; i += 1) {
      const sample = input[i];
      let remaining = 1;

      while (remaining > 1e-6) {
        const needed = ratio - this._accumWeight;
        if (remaining >= needed - 1e-6) {
          const take = Math.min(remaining, needed);
          this._accum += sample * take;
          this._accumWeight += take;
          this._pushSample(this._accum / this._accumWeight);
          this._accum = 0;
          this._accumWeight = 0;
          remaining -= take;
        } else {
          this._accum += sample * remaining;
          this._accumWeight += remaining;
          remaining = 0;
        }
      }
    }

    return true;
  }

  _pushSample(sample) {
    const clamped = Math.max(-1, Math.min(1, sample));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    this._outBuffer[this._outIndex] = int16;
    this._sumSquares += clamped * clamped;
    this._outIndex += 1;

    if (this._outIndex >= this._targetChunkSamples) {
      const rms = Math.sqrt(this._sumSquares / this._targetChunkSamples);
      const copy = this._outBuffer.slice(0);
      this.port.postMessage(
        { pcmBuffer: copy.buffer, rms },
        [copy.buffer],
      );
      this._outIndex = 0;
      this._sumSquares = 0;
    }
  }
}

registerProcessor('perch-capture-processor', PerchCaptureProcessor);
