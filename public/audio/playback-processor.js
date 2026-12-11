/**
 * AudioWorkletProcessor that plays streamed 24 kHz mono Float32 PCM audio
 * through a circular jitter buffer with continuous linear resampling to the
 * hardware AudioContext sampleRate and click-free start/underrun envelopes.
 */
class PerchPlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._inputRate = 24000;
    this._capacity = this._inputRate * 30; // 30 seconds max queued audio
    this._ring = new Float32Array(this._capacity);
    this._writePos = 0;
    this._readPos = 0;
    this._available = 0;
    this._fracPos = 0;
    this._playing = false;
    this._flushed = false;
    this._prebufferSamples = Math.round(this._inputRate * 0.12); // 120 ms jitter buffer
    this._lastSample = 0;
    this._fadeInLeft = 0;
    this._step = this._inputRate / (sampleRate || 24000);

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'samples' && data.samples instanceof Float32Array) {
        const samples = data.samples;
        const len = samples.length;
        // If buffer is near full, drop oldest samples safely to prevent overwrite
        if (this._available + len > this._capacity) {
          const overflow = this._available + len - this._capacity;
          this._readPos = (this._readPos + overflow) % this._capacity;
          this._available = Math.max(0, this._available - overflow);
        }
        for (let i = 0; i < len; i += 1) {
          this._ring[this._writePos] = samples[i];
          this._writePos = (this._writePos + 1) % this._capacity;
        }
        this._available += len;
        this._flushed = false;
      } else if (data.type === 'flush') {
        this._flushed = true;
      } else if (data.type === 'clear') {
        this._writePos = 0;
        this._readPos = 0;
        this._available = 0;
        this._fracPos = 0;
        this._flushed = false;
        this._fadeInLeft = 0;
        this._lastSample = 0;
        if (this._playing) {
          this._playing = false;
          this.port.postMessage({ type: 'playing', playing: false });
        }
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs && outputs[0] && outputs[0][0];
    if (!output) return true;

    if (!this._playing) {
      if (
        this._available >= this._prebufferSamples ||
        (this._flushed && this._available > 0)
      ) {
        this._playing = true;
        this._fadeInLeft = 48;
        this.port.postMessage({ type: 'playing', playing: true });
      } else {
        // Decay residual sample smoothly to silence while idle
        let tail = this._lastSample;
        for (let i = 0; i < output.length; i += 1) {
          tail *= 0.85;
          output[i] = Math.abs(tail) < 1e-5 ? 0 : tail;
        }
        this._lastSample = tail;
        return true;
      }
    }

    for (let i = 0; i < output.length; i += 1) {
      while (this._fracPos >= 1 && this._available > 0) {
        this._readPos = (this._readPos + 1) % this._capacity;
        this._available -= 1;
        this._fracPos -= 1;
      }

      if (this._available <= 0) {
        this._playing = false;
        this._flushed = false;
        this._fracPos = 0;
        let tail = this._lastSample;
        for (let j = i; j < output.length; j += 1) {
          tail *= 0.85;
          output[j] = Math.abs(tail) < 1e-5 ? 0 : tail;
        }
        this._lastSample = tail;
        this.port.postMessage({ type: 'playing', playing: false });
        return true;
      }

      const s0 = this._ring[this._readPos];
      const nextIdx = (this._readPos + 1) % this._capacity;
      const s1 = this._available > 1 ? this._ring[nextIdx] : s0;
      let sample = s0 + (s1 - s0) * this._fracPos;

      if (this._fadeInLeft > 0) {
        const gain = (48 - this._fadeInLeft) / 48;
        sample *= gain;
        this._fadeInLeft -= 1;
      }

      output[i] = sample;
      this._lastSample = sample;
      this._fracPos += this._step;
    }

    return true;
  }
}

registerProcessor('perch-playback-processor', PerchPlaybackProcessor);
