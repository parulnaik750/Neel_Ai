'use client';

import { useNovaStore } from '@/store/nova-store';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: {
    resultIndex: number;
    results: ArrayLike<{
      isFinal: boolean;
      0: { transcript: string };
    }>;
  }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

class NovaVoiceEngine {
  private audioContext: AudioContext | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private currentBufferSource: AudioBufferSourceNode | null = null;
  private currentObjectUrl: string | null = null;
  private rafId: number | null = null;
  private abortController: AbortController | null = null;
  private recognition: SpeechRecognitionInstance | null = null;
  private fallbackTimer: number | null = null;
  private safetyTimeout: number | null = null;
  private warnedFallback = false;

  // Always-on hands-free state
  private transcriptCallback: ((text: string) => void) | null = null;
  private wantAlwaysListening = false;
  private restartTimer: number | null = null;
  private pausedForSpeech = false;
  private interimFlushTimer: number | null = null;
  private pendingInterim = '';

  // MediaRecorder + VAD fallback (for browsers/webviews where Web Speech API fails or errors with 'network')
  private useMediaRecorderMode = false;
  private mediaStream: MediaStream | null = null;
  private vadCtx: AudioContext | null = null;
  private vadInterval: number | null = null;
  private activeRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private isCapturingSpeech = false;
  private speechStartedAt = 0;
  private lastVoiceAt = 0;
  private uploadingClip = false;

  private async tryResumeAudioContext(): Promise<AudioContext | null> {
    try {
      if (!this.audioContext) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioContext = new AudioCtx();
      }
      if (this.audioContext.state === 'suspended') {
        await Promise.race([
          this.audioContext.resume(),
          new Promise<void>((resolve) => setTimeout(resolve, 250)),
        ]);
      }
      return this.audioContext.state === 'running' ? this.audioContext : null;
    } catch {
      return null;
    }
  }

  public unlockAudio(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.audioContext) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioContext = new AudioCtx();
      }
      if (this.audioContext.state === 'suspended') {
        void this.audioContext.resume();
      }
    } catch {
      // ignore unlock errors
    }
  }

  public setTranscriptHandler(cb: (text: string) => void): void {
    this.transcriptCallback = cb;
  }

  public isSpeechSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(
      w.SpeechRecognition ||
        w.webkitSpeechRecognition ||
        (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function')
    );
  }

  public stopSpeaking(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.fallbackTimer !== null) {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.safetyTimeout !== null) {
      window.clearTimeout(this.safetyTimeout);
      this.safetyTimeout = null;
    }
    if (this.currentBufferSource) {
      try {
        this.currentBufferSource.stop();
        this.currentBufferSource.disconnect();
      } catch {
        // ignore
      }
      this.currentBufferSource = null;
    }
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.src = '';
      this.currentAudio = null;
    }
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    const store = useNovaStore.getState();
    store.setIsSpeaking(false);
    store.setMouthOpenness(0);
    store.setAudioEnergy(0);
    if (store.avatarState === 'speaking') {
      store.setAvatarState(store.isListening ? 'listening' : 'idle');
    }

    // Resume always-on mic right after NOVA finishes speaking
    if (
      this.pausedForSpeech &&
      store.voiceSettings.autoListen &&
      !store.emergencyStopped &&
      this.transcriptCallback
    ) {
      this.pausedForSpeech = false;
      this.scheduleRestart(250);
    } else {
      this.pausedForSpeech = false;
    }
  }

  public async speak(text: string): Promise<void> {
    const store = useNovaStore.getState();
    if (store.voiceSettings.muted || store.emergencyStopped) {
      return;
    }

    const wasListening = this.wantAlwaysListening || store.isListening;
    this.stopSpeaking();
    if (wasListening && store.voiceSettings.autoListen) {
      this.pausedForSpeech = true;
      this.pauseRecognitionOnly();
    }

    const cleanText = text.replace(/```[\s\S]*?```/g, 'Code block generated on screen.').trim();
    if (!cleanText) {
      this.pausedForSpeech = false;
      return;
    }

    store.setIsSpeaking(true);
    store.setAvatarState('speaking');

    if (store.voiceSettings.provider === 'browser') {
      await this.speakWithBrowserSynthesis(cleanText);
      return;
    }

    try {
      this.abortController = new AbortController();
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText.slice(0, 2200),
          voiceId: store.voiceSettings.voiceId,
          speed: store.voiceSettings.speed,
          language: store.voiceSettings.language,
        }),
        signal: this.abortController.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`TTS HTTP ${res.status}: ${errBody.slice(0, 140)}`);
      }

      const fallbackWarn = res.headers.get('X-Nova-Voice-Warning');
      if (fallbackWarn && !this.warnedFallback) {
        this.warnedFallback = true;
        store.pushNotification({
          title: 'ElevenLabs Voice Fallback Active',
          message: fallbackWarn,
          severity: 'warning',
        });
      }

      const arrayBuf = await res.arrayBuffer();
      const ctx = await this.tryResumeAudioContext();

      if (ctx) {
        try {
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
          const source = ctx.createBufferSource();
          source.buffer = decoded;
          source.playbackRate.value = store.voiceSettings.speed;

          const gain = ctx.createGain();
          gain.gain.value = store.voiceSettings.volume;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.65;

          source.connect(analyser);
          analyser.connect(gain);
          gain.connect(ctx.destination);
          this.currentBufferSource = source;

          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const pumpLipSync = () => {
            if (!this.currentBufferSource) return;
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            const binEnd = Math.min(36, dataArray.length);
            for (let i = 2; i < binEnd; i += 1) sum += dataArray[i];
            const avg = sum / Math.max(1, binEnd - 2);
            useNovaStore.getState().setMouthOpenness(Math.min(1, Math.max(0, (avg - 14) / 105)));
            useNovaStore.getState().setAudioEnergy(Math.min(1, avg / 140));
            this.rafId = requestAnimationFrame(pumpLipSync);
          };

          await new Promise<void>((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              this.stopSpeaking();
              resolve();
            };
            this.safetyTimeout = window.setTimeout(finish, 35_000);
            source.onended = finish;
            source.start(0);
            this.rafId = requestAnimationFrame(pumpLipSync);
          });
          return;
        } catch {
          // Fall through to HTMLAudioElement playback
        }
      }

      const blob = new Blob([arrayBuf], { type: 'audio/mpeg' });
      const objectUrl = URL.createObjectURL(blob);
      this.currentObjectUrl = objectUrl;

      const audio = new Audio(objectUrl);
      audio.volume = store.voiceSettings.volume;
      audio.playbackRate = store.voiceSettings.speed;
      this.currentAudio = audio;

      let tick = 0;
      await this.playAudioElement(audio, () => {
        this.fallbackTimer = window.setInterval(() => {
          tick += 0.35;
          const env = Math.abs(Math.sin(tick * 2.4)) * 0.65 + 0.2;
          useNovaStore.getState().setMouthOpenness(env);
          useNovaStore.getState().setAudioEnergy(0.55);
        }, 60);
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      await this.speakWithBrowserSynthesis(cleanText);
    }
  }

  private playAudioElement(audio: HTMLAudioElement, onStarted: () => void): Promise<void> {
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.stopSpeaking();
        resolve();
      };

      this.safetyTimeout = window.setTimeout(finish, 35_000);
      audio.onplay = onStarted;
      audio.onended = finish;
      audio.onerror = finish;
      void audio.play().catch(finish);
    });
  }

  private async speakWithBrowserSynthesis(text: string): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.stopSpeaking();
      return;
    }

    const store = useNovaStore.getState();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = store.voiceSettings.language;
    utterance.rate = store.voiceSettings.speed;
    utterance.volume = store.voiceSettings.volume;

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find(
        (v) =>
          v.lang.startsWith(store.voiceSettings.language.slice(0, 2)) &&
          /male|hemant|daniel|david|ryan|google|microsoft/i.test(v.name)
      ) ?? voices.find((v) => v.lang.startsWith(store.voiceSettings.language.slice(0, 2)));
    if (preferred) utterance.voice = preferred;

    await new Promise<void>((resolve) => {
      let tick = 0;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.stopSpeaking();
        resolve();
      };

      this.safetyTimeout = window.setTimeout(finish, 25_000);
      this.fallbackTimer = window.setInterval(() => {
        tick += 0.35;
        const envelope = Math.abs(Math.sin(tick * 2.4)) * 0.65 + Math.abs(Math.cos(tick * 4.1)) * 0.25;
        useNovaStore.getState().setMouthOpenness(Math.min(0.9, envelope));
        useNovaStore.getState().setAudioEnergy(0.5);
      }, 60);

      utterance.onend = finish;
      utterance.onerror = finish;
      window.speechSynthesis.speak(utterance);
    });
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.interimFlushTimer !== null) {
      window.clearTimeout(this.interimFlushTimer);
      this.interimFlushTimer = null;
    }
  }

  private stopMediaRecorderPipeline(): void {
    if (this.vadInterval !== null) {
      window.clearInterval(this.vadInterval);
      this.vadInterval = null;
    }
    if (this.activeRecorder && this.activeRecorder.state !== 'inactive') {
      try {
        this.activeRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.activeRecorder = null;
    this.isCapturingSpeech = false;
    this.recordedChunks = [];
    if (this.vadCtx) {
      void this.vadCtx.close().catch(() => {});
      this.vadCtx = null;
    }
    if (this.mediaStream) {
      for (const t of this.mediaStream.getTracks()) t.stop();
      this.mediaStream = null;
    }
  }

  private pauseRecognitionOnly(): void {
    this.clearRestartTimer();
    this.pendingInterim = '';
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // ignore stop errors
      }
    }
    this.stopMediaRecorderPipeline();
    const store = useNovaStore.getState();
    store.setIsListening(false);
    store.setLiveTranscript('');
  }

  private scheduleRestart(delayMs = 300): void {
    this.clearRestartTimer();
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      const store = useNovaStore.getState();
      if (
        this.wantAlwaysListening &&
        !this.pausedForSpeech &&
        !store.isSpeaking &&
        !store.emergencyStopped &&
        this.transcriptCallback
      ) {
        this.startListening(this.transcriptCallback);
      }
    }, delayMs);
  }

  private async startMediaRecorderListening(): Promise<void> {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return;
    }
    if (this.mediaStream) return;

    const store = useNovaStore.getState();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!this.wantAlwaysListening || this.pausedForSpeech) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      this.mediaStream = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.vadCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const timeData = new Uint8Array(analyser.fftSize);
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      store.setIsListening(true);
      store.setAvatarState('listening');

      const beginUtteranceCapture = () => {
        if (!this.mediaStream || this.activeRecorder || this.uploadingClip) return;
        const recorder = mimeType
          ? new MediaRecorder(this.mediaStream, { mimeType })
          : new MediaRecorder(this.mediaStream);
        this.recordedChunks = [];
        this.isCapturingSpeech = true;
        this.speechStartedAt = Date.now();
        this.lastVoiceAt = Date.now();

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) this.recordedChunks.push(ev.data);
        };

        recorder.onstop = async () => {
          const chunks = this.recordedChunks;
          this.recordedChunks = [];
          this.activeRecorder = null;
          this.isCapturingSpeech = false;

          if (!chunks.length || !this.wantAlwaysListening || this.pausedForSpeech) {
            useNovaStore.getState().setLiveTranscript('');
            return;
          }

          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size < 1800) {
            useNovaStore.getState().setLiveTranscript('');
            return;
          }

          this.uploadingClip = true;
          useNovaStore.getState().setLiveTranscript('Processing speech...');
          try {
            const fd = new FormData();
            fd.append('audio', blob, 'speech.webm');
            fd.append('language', useNovaStore.getState().voiceSettings.language);
            const res = await fetch('/api/voice/stt', { method: 'POST', body: fd });
            const data = (await res.json()) as { transcript?: string };
            const text = (data.transcript ?? '').trim();
            useNovaStore.getState().setLiveTranscript('');
            if (text && this.transcriptCallback && this.wantAlwaysListening) {
              this.transcriptCallback(text);
            }
          } catch {
            useNovaStore.getState().setLiveTranscript('');
          } finally {
            this.uploadingClip = false;
          }
        };

        this.activeRecorder = recorder;
        recorder.start(250);
        useNovaStore.getState().setLiveTranscript('Listening...');
      };

      this.vadInterval = window.setInterval(() => {
        if (!this.wantAlwaysListening || this.pausedForSpeech || useNovaStore.getState().isSpeaking) {
          return;
        }
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          const v = (timeData[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        useNovaStore.getState().setAudioEnergy(Math.min(1, rms * 8));

        const now = Date.now();
        const speakingThreshold = 0.025;
        if (rms > speakingThreshold) {
          this.lastVoiceAt = now;
          if (!this.isCapturingSpeech && !this.uploadingClip) {
            beginUtteranceCapture();
          }
        } else if (this.isCapturingSpeech && this.activeRecorder) {
          const silentMs = now - this.lastVoiceAt;
          const totalMs = now - this.speechStartedAt;
          if ((silentMs > 1050 && totalMs > 650) || totalMs > 10_000) {
            if (this.activeRecorder.state !== 'inactive') {
              this.activeRecorder.stop();
            }
          }
        }
      }, 60);
    } catch {
      this.stopMediaRecorderPipeline();
      useNovaStore.getState().setIsListening(false);
      useNovaStore.getState().pushNotification({
        title: 'Microphone Permission Needed',
        message: 'Allow microphone access in your browser so NOVA can hear your voice.',
        severity: 'warning',
      });
    }
  }

  public startListening(onFinalTranscript?: (text: string) => void): {
    supported: boolean;
    started?: boolean;
    error?: string;
  } {
    if (typeof window === 'undefined') {
      return { supported: false, error: 'Browser environment required.' };
    }

    if (onFinalTranscript) {
      this.transcriptCallback = onFinalTranscript;
    }

    this.wantAlwaysListening = true;
    this.pausedForSpeech = false;
    this.clearRestartTimer();

    if (useNovaStore.getState().isSpeaking) {
      this.stopSpeaking();
    }

    if (this.useMediaRecorderMode) {
      void this.startMediaRecorderListening();
      return { supported: true, started: true };
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      this.useMediaRecorderMode = true;
      void this.startMediaRecorderListening();
      return { supported: true, started: true };
    }

    if (this.recognition) {
      return { supported: true, started: true };
    }

    const store = useNovaStore.getState();
    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = store.voiceSettings.language;

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }

      if (this.interimFlushTimer !== null) {
        window.clearTimeout(this.interimFlushTimer);
        this.interimFlushTimer = null;
      }

      if (finalChunk.trim() && this.transcriptCallback) {
        this.pendingInterim = '';
        useNovaStore.getState().setLiveTranscript('');
        this.transcriptCallback(finalChunk.trim());
        return;
      }

      if (interim.trim()) {
        this.pendingInterim = interim.trim();
        useNovaStore.getState().setLiveTranscript(this.pendingInterim);
        // Auto-commit interim speech after 1.1s pause so NOVA responds fast
        this.interimFlushTimer = window.setTimeout(() => {
          const text = this.pendingInterim.trim();
          this.pendingInterim = '';
          if (text && this.transcriptCallback && this.wantAlwaysListening && !this.pausedForSpeech) {
            useNovaStore.getState().setLiveTranscript('');
            this.transcriptCallback(text);
          }
        }, 1100);
      }
    };

    recognition.onerror = (ev) => {
      const code = ev.error;
      if (code === 'no-speech' || code === 'aborted') {
        return;
      }

      // If Web Speech API fails with 'network' or 'service-not-allowed' (common in embedded browsers),
      // switch automatically to MediaRecorder + Gemini Audio STT!
      if (code === 'network' || code === 'service-not-allowed' || code === 'language-not-supported') {
        this.useMediaRecorderMode = true;
        this.pauseRecognitionOnly();
        void this.startMediaRecorderListening();
        return;
      }

      if (code === 'not-allowed') {
        this.wantAlwaysListening = false;
        this.pauseRecognitionOnly();
        useNovaStore.getState().pushNotification({
          title: 'Microphone Permission Needed',
          message: 'Allow microphone access in your browser bar so NOVA can stay always listening.',
          severity: 'warning',
        });
        return;
      }

      useNovaStore.getState().pushNotification({
        title: 'Microphone Notice',
        message: `Voice recognition status: ${code}`,
        severity: 'warning',
      });
    };

    recognition.onend = () => {
      this.recognition = null;
      const st = useNovaStore.getState();
      st.setIsListening(false);
      if (st.avatarState === 'listening') {
        st.setAvatarState(st.isSpeaking ? 'speaking' : 'idle');
      }
      if (
        this.wantAlwaysListening &&
        st.voiceSettings.autoListen &&
        !this.pausedForSpeech &&
        !st.isSpeaking &&
        !st.emergencyStopped
      ) {
        this.scheduleRestart(300);
      }
    };

    try {
      this.recognition = recognition;
      recognition.start();
      store.setIsListening(true);
      store.setAvatarState('listening');
      return { supported: true, started: true };
    } catch (err) {
      this.recognition = null;
      store.setIsListening(false);
      return {
        supported: true,
        started: false,
        error: err instanceof Error ? err.message : 'Waiting for user gesture to start microphone.',
      };
    }
  }

  public stopListening(): void {
    this.wantAlwaysListening = false;
    this.pausedForSpeech = false;
    this.pauseRecognitionOnly();
    const store = useNovaStore.getState();
    if (store.avatarState === 'listening') {
      store.setAvatarState('idle');
    }
  }
}

export const voiceEngine = new NovaVoiceEngine();
