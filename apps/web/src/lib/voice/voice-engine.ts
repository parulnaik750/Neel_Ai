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
  private currentObjectUrl: string | null = null;
  private rafId: number | null = null;
  private abortController: AbortController | null = null;
  private recognition: SpeechRecognitionInstance | null = null;
  private fallbackTimer: number | null = null;
  private warnedFallback = false;

  // Always-on hands-free state
  private transcriptCallback: ((text: string) => void) | null = null;
  private wantAlwaysListening = false;
  private restartTimer: number | null = null;
  private pausedForSpeech = false;

  private async ensureAudioContext(): Promise<AudioContext> {
    if (!this.audioContext) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioContext = new AudioCtx();
    }
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
    return this.audioContext;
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
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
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

    // Pause active mic while speaking to prevent echo/self-triggering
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

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      this.currentObjectUrl = objectUrl;

      const audio = new Audio(objectUrl);
      audio.volume = store.voiceSettings.volume;
      audio.playbackRate = store.voiceSettings.speed;
      audio.crossOrigin = 'anonymous';
      this.currentAudio = audio;

      const ctx = await this.ensureAudioContext();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);
      analyser.connect(ctx.destination);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const pumpLipSync = () => {
        if (!this.currentAudio || this.currentAudio.paused || this.currentAudio.ended) {
          return;
        }
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        const binEnd = Math.min(36, dataArray.length);
        for (let i = 2; i < binEnd; i += 1) {
          sum += dataArray[i];
        }
        const avg = sum / Math.max(1, binEnd - 2);
        const normalized = Math.min(1, Math.max(0, (avg - 14) / 105));
        useNovaStore.getState().setMouthOpenness(normalized);
        useNovaStore.getState().setAudioEnergy(Math.min(1, avg / 140));
        this.rafId = requestAnimationFrame(pumpLipSync);
      };

      await new Promise<void>((resolve) => {
        audio.onplay = () => {
          this.rafId = requestAnimationFrame(pumpLipSync);
        };
        audio.onended = () => {
          this.stopSpeaking();
          resolve();
        };
        audio.onerror = () => {
          this.stopSpeaking();
          resolve();
        };
        void audio.play().catch(() => {
          this.stopSpeaking();
          resolve();
        });
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      await this.speakWithBrowserSynthesis(cleanText);
    }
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
          /male|daniel|david|ryan|google|microsoft/i.test(v.name)
      ) ?? voices.find((v) => v.lang.startsWith(store.voiceSettings.language.slice(0, 2)));
    if (preferred) utterance.voice = preferred;

    await new Promise<void>((resolve) => {
      let tick = 0;
      this.fallbackTimer = window.setInterval(() => {
        tick += 0.35;
        const envelope = Math.abs(Math.sin(tick * 2.4)) * 0.65 + Math.abs(Math.cos(tick * 4.1)) * 0.25;
        useNovaStore.getState().setMouthOpenness(Math.min(0.9, envelope));
        useNovaStore.getState().setAudioEnergy(0.5);
      }, 60);

      utterance.onend = () => {
        this.stopSpeaking();
        resolve();
      };
      utterance.onerror = () => {
        this.stopSpeaking();
        resolve();
      };
      window.speechSynthesis.speak(utterance);
    });
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private pauseRecognitionOnly(): void {
    this.clearRestartTimer();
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

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      return {
        supported: false,
        error: 'Speech recognition is not supported in this browser. Try Chrome or Edge.',
      };
    }

    this.wantAlwaysListening = true;
    this.pausedForSpeech = false;
    this.clearRestartTimer();

    // Barge-in if NOVA is speaking
    if (useNovaStore.getState().isSpeaking) {
      this.stopSpeaking();
    }

    // Already listening cleanly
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
      useNovaStore.getState().setLiveTranscript(interim || finalChunk);
      if (finalChunk.trim() && this.transcriptCallback) {
        useNovaStore.getState().setLiveTranscript('');
        this.transcriptCallback(finalChunk.trim());
      }
    };

    recognition.onerror = (ev) => {
      const code = ev.error;
      // Normal silent timeouts should auto-restart seamlessly without stopping always-on mic
      if (code === 'no-speech' || code === 'aborted' || code === 'network') {
        return;
      }

      if (code === 'not-allowed' || code === 'service-not-allowed') {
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
      // Keep always-on mic alive automatically when enabled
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
