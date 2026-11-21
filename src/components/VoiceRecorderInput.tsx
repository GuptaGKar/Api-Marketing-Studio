import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { LanguageOption } from '../types/studio';

export interface VoiceRecorderInputProps {
  language: LanguageOption;
  onLanguageDetected?: (lang: LanguageOption) => void;
  onTranscriptReady?: (transcript: string, detectedLang?: LanguageOption) => void;
  onConfirmTranscript?: (transcript: string, detectedLang?: LanguageOption) => void;
  confirmButtonLabel?: string;
  onToast?: (msg: string, type?: 'success' | 'error') => void;
  compact?: boolean;
  disabled?: boolean;
  label?: string;
}

type RecorderPhase = 'idle' | 'recording' | 'review' | 'transcribing' | 'transcript_ready';

interface RecordedAudioClip {
  blob: Blob;
  url: string;
  base64: string;
  mimeType: string;
  durationSec: number;
  sizeKb: number;
}

const MAX_RECORDING_SECONDS = 180;
const WARN_RECORDING_SECONDS = 150;
const MAX_AUDIO_BYTES = 7.5 * 1024 * 1024;
const DEFAULT_LEVELS = [0.12, 0.14, 0.16, 0.14, 0.18, 0.16, 0.14, 0.16, 0.14, 0.12];

export function selectSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // ignore unsupported query
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const b64 = result.split(',')[1] || '';
      if (!b64) {
        reject(new Error('Could not encode captured audio clip.'));
      } else {
        resolve(b64);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read captured audio clip.'));
    reader.readAsDataURL(blob);
  });
}

export function VoiceRecorderInput({
  language,
  onLanguageDetected,
  onTranscriptReady,
  onConfirmTranscript,
  confirmButtonLabel = 'Confirm & Send to AI Director',
  onToast,
  compact = false,
  disabled = false,
  label = 'Tap to Record',
}: VoiceRecorderInputProps) {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [languageHint, setLanguageHint] = useState<'auto' | LanguageOption>('auto');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(DEFAULT_LEVELS);
  const [recordedClip, setRecordedClip] = useState<RecordedAudioClip | null>(null);
  const [editableTranscript, setEditableTranscript] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState<LanguageOption>(language);
  const [modelUsed, setModelUsed] = useState<string>('gemini-3.5-transcribe');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [interruptionNotice, setInterruptionNotice] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const totalBytesRef = useRef(0);
  const startTimeRef = useRef(0);
  const stopIntentRef = useRef<'none' | 'manual_stop' | 'cancel' | 'interrupted' | 'safety_limit'>('none');
  const inFlightTranscribeRef = useRef(false);
  const clipUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setDetectedLanguage(language);
  }, [language]);

  const stopMeterAndTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // ignore AudioContext close error
      }
      audioCtxRef.current = null;
    }
    setAudioLevels(DEFAULT_LEVELS);
  };

  const stopStreamTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
  };

  const revokeClipUrl = () => {
    if (clipUrlRef.current) {
      try {
        URL.revokeObjectURL(clipUrlRef.current);
      } catch {
        // ignore
      }
      clipUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopIntentRef.current = 'cancel';
      stopMeterAndTimer();
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      stopStreamTracks();
      revokeClipUrl();
    };
  }, []);

  const clearRecordingData = () => {
    revokeClipUrl();
    setRecordedClip(null);
    setEditableTranscript('');
    setInterruptionNotice(null);
    setErrorMsg(null);
    setPhase('idle');
  };

  const startLiveMeter = (stream: MediaStream) => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;

      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!audioCtxRef.current) return;
        analyser.getByteFrequencyData(bins);
        const sampled: number[] = [];
        for (let i = 0; i < 10; i++) {
          const val = bins[Math.min(bins.length - 1, i * 2)] || 0;
          sampled.push(Math.max(0.12, Math.min(1, val / 190)));
        }
        setAudioLevels(sampled);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Visual meter unavailable; MediaRecorder still works continuously
    }
  };

  const handleStartRecording = async () => {
    if (disabled || phase === 'recording' || phase === 'transcribing') return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg(
        'Audio recording is unavailable in this browser. Please type your video description in the box.'
      );
      return;
    }

    setErrorMsg(null);
    setInterruptionNotice(null);
    revokeClipUrl();
    setRecordedClip(null);
    setEditableTranscript('');
    chunksRef.current = [];
    totalBytesRef.current = 0;
    stopIntentRef.current = 'none';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = selectSupportedAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          // OS/hardware mic disconnect while actively recording — keep chunks already captured!
          if (stopIntentRef.current === 'none' && mediaRecorderRef.current?.state === 'recording') {
            stopIntentRef.current = 'interrupted';
            setInterruptionNotice(
              'Microphone connection ended unexpectedly. Any audio captured before interruption has been preserved below.'
            );
            try {
              mediaRecorderRef.current.stop();
            } catch {
              // ignore
            }
          }
        };
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          totalBytesRef.current += ev.data.size;
          if (
            totalBytesRef.current >= MAX_AUDIO_BYTES &&
            stopIntentRef.current === 'none' &&
            recorder.state === 'recording'
          ) {
            stopIntentRef.current = 'safety_limit';
            setInterruptionNotice(
              'Reached maximum 7.5 MB upload safety limit. Captured audio preserved below.'
            );
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
        }
      };

      recorder.onerror = () => {
        if (stopIntentRef.current === 'none') {
          stopIntentRef.current = 'interrupted';
          setInterruptionNotice(
            'A browser recording error interrupted capture. Any captured audio has been preserved.'
          );
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {
            // ignore
          }
        }
      };

      recorder.onstop = async () => {
        stopMeterAndTimer();
        stopStreamTracks();
        mediaRecorderRef.current = null;

        const intent = stopIntentRef.current;
        const capturedChunks = chunksRef.current;
        chunksRef.current = [];

        if (intent === 'cancel' || capturedChunks.length === 0) {
          setPhase('idle');
          if (intent !== 'cancel') {
            setErrorMsg('No audio was captured. Please check microphone input and try again.');
          }
          return;
        }

        const resolvedMime = (recorder.mimeType || preferredMime || 'audio/webm').split(';')[0] || 'audio/webm';
        const blob = new Blob(capturedChunks, { type: resolvedMime });
        if (blob.size < 256) {
          setPhase('idle');
          setErrorMsg('Recorded audio was too short or empty. Please record again.');
          return;
        }

        const capturedDurationSec = Math.max(
          1,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        );
        try {
          const base64 = await blobToBase64(blob);
          revokeClipUrl();
          const url = URL.createObjectURL(blob);
          clipUrlRef.current = url;
          setRecordedClip({
            blob,
            url,
            base64,
            mimeType: resolvedMime,
            durationSec: capturedDurationSec,
            sizeKb: Math.max(1, Math.round(blob.size / 1024)),
          });
          setPhase('review');
        } catch (encErr) {
          setPhase('idle');
          setErrorMsg(
            encErr instanceof Error ? encErr.message : 'Unable to prepare captured audio.'
          );
        }
      };

      // Continuous capture with timeslice — NO silence detection or auto-stop timers
      startTimeRef.current = Date.now();
      setElapsedSec(0);
      setPhase('recording');
      recorder.start(500);
      startLiveMeter(stream);

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setElapsedSec(secs);
        if (
          secs >= MAX_RECORDING_SECONDS &&
          stopIntentRef.current === 'none' &&
          mediaRecorderRef.current?.state === 'recording'
        ) {
          stopIntentRef.current = 'safety_limit';
          setInterruptionNotice(
            `Stopped at the ${MAX_RECORDING_SECONDS}-second recording limit to keep transcription fast. Audio preserved below.`
          );
          try {
            mediaRecorderRef.current.stop();
          } catch {
            // ignore
          }
        }
      }, 400);
    } catch (err) {
      stopMeterAndTimer();
      stopStreamTracks();
      setPhase('idle');
      const name = (err as { name?: string })?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg(
          'Microphone permission was denied. Please allow mic access in your browser site settings or type your description below.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('No microphone detected on this device. You can type your description directly.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setErrorMsg('Your microphone appears busy in another app. Close the other app or type below.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start microphone recording.');
      }
    }
  };

  const handleStopRecording = () => {
    if (phase !== 'recording' || !mediaRecorderRef.current) return;
    stopIntentRef.current = 'manual_stop';
    try {
      if (mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to stop recording cleanly.');
      setPhase('idle');
    }
  };

  const handleCancelRecording = () => {
    stopIntentRef.current = 'cancel';
    stopMeterAndTimer();
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    stopStreamTracks();
    chunksRef.current = [];
    setPhase('idle');
  };

  const handleTranscribeWithGemini = async () => {
    if (!recordedClip || inFlightTranscribeRef.current) return;
    inFlightTranscribeRef.current = true;
    setPhase('transcribing');
    setErrorMsg(null);
    try {
      const hintToSend = languageHint === 'auto' ? language : languageHint;
      const res = await apiFetch<{
        transcript: string;
        detectedLanguage: LanguageOption;
        modelUsed: string;
      }>('/api/ai/director/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          audioBase64: recordedClip.base64,
          mimeType: recordedClip.mimeType,
          languageHint: hintToSend,
          consentToUpload: true,
        }),
      });
      const text = (res.transcript || '').trim();
      setEditableTranscript(text);
      setDetectedLanguage(res.detectedLanguage || language);
      setModelUsed(res.modelUsed || 'gemini-3.5-transcribe');
      setPhase('transcript_ready');
      onLanguageDetected?.(res.detectedLanguage);
      onToast?.(`Stage A transcript ready (${res.detectedLanguage}) via ${res.modelUsed}. Review before sending.`);
    } catch (err) {
      setPhase('review');
      setErrorMsg(err instanceof Error ? err.message : 'Gemini transcription failed. Audio preserved.');
    } finally {
      inFlightTranscribeRef.current = false;
    }
  };

  const handleConfirmSend = () => {
    const cleaned = editableTranscript.trim();
    if (!cleaned) {
      setErrorMsg('Transcript is empty. Edit it, retry transcription, or record again.');
      return;
    }
    onLanguageDetected?.(detectedLanguage);
    if (onConfirmTranscript) {
      onConfirmTranscript(cleaned, detectedLanguage);
    } else if (onTranscriptReady) {
      onTranscriptReady(cleaned, detectedLanguage);
    }
    clearRecordingData();
  };

  const handleInsertToBriefOnly = () => {
    const cleaned = editableTranscript.trim();
    if (!cleaned) return;
    onLanguageDetected?.(detectedLanguage);
    onTranscriptReady?.(cleaned, detectedLanguage);
    clearRecordingData();
    onToast?.('Transcript added to editor. You can review or generate anytime.');
  };

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="space-y-2.5">
      {/* Phase: Idle or Recording Trigger Row */}
      {phase === 'idle' && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => void handleStartRecording()}
            data-voice-action="start-recording"
            className={`inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800 transition-colors hover:border-[#F97316] hover:text-[#F97316] disabled:opacity-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-100 ${
              compact ? 'h-10 px-3 text-xs' : 'h-10 px-3.5 text-xs'
            }`}
          >
            <Mic className="h-4 w-4 text-[#F97316]" />
            {label}
          </button>

          {!compact && (
            <select
              aria-label="Preferred spoken language hint"
              value={languageHint}
              onChange={(e) => setLanguageHint(e.target.value as 'auto' | LanguageOption)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-200"
            >
              <option value="auto">Lang: Auto (Hindi / Hinglish / English)</option>
              <option value="Hindi">Lang: Hindi</option>
              <option value="Hinglish">Lang: Hinglish (Mixed)</option>
              <option value="English">Lang: English</option>
            </select>
          )}
        </div>
      )}

      {/* Phase: Active Manual Recording (Silence NEVER stops recording) */}
      {phase === 'recording' && (
        <div className="space-y-2 rounded-xl border border-rose-300 bg-rose-50/90 p-3 text-xs dark:border-rose-500/40 dark:bg-rose-500/10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-rose-600" />
              </span>
              <span className="font-bold text-rose-800 dark:text-rose-200">
                Recording · <span className="font-mono tabular-nums">{mm}:{ss}</span>
              </span>

              {/* Live Audio Level Bars */}
              <div className="flex h-5 items-end gap-0.5" aria-hidden="true">
                {audioLevels.map((lvl, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-rose-500 transition-all duration-75"
                    style={{ height: `${Math.round(lvl * 18)}px` }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStopRecording}
                data-voice-action="stop-recording"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-700"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
              <button
                type="button"
                onClick={handleCancelRecording}
                data-voice-action="cancel-recording"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-transparent dark:text-rose-200"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            </div>
          </div>

          <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
            Recording — pauses are allowed. Think freely and tap Stop when finished.
            {elapsedSec >= WARN_RECORDING_SECONDS && (
              <span className="ml-1 font-bold">
                (Safety cap in {Math.max(0, MAX_RECORDING_SECONDS - elapsedSec)}s)
              </span>
            )}
          </p>
        </div>
      )}

      {/* Phase: After Recording / Transcribing Review */}
      {(phase === 'review' || phase === 'transcribing') && recordedClip && (
        <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              Captured {recordedClip.durationSec}s audio ({recordedClip.sizeKb} KB). Replay or send to Gemini for Hindi / Hinglish / English transcription.
            </span>
            <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
              No background audio auto-upload
            </span>
          </div>

          <audio
            controls
            src={recordedClip.url}
            className="h-9 w-full"
            aria-label="Recorded audio playback"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={phase === 'transcribing'}
              onClick={() => void handleTranscribeWithGemini()}
              data-voice-action="transcribe-gemini"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#F97316] px-3 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-60"
            >
              {phase === 'transcribing' ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {phase === 'transcribing' ? 'Transcribing with Gemini...' : 'Transcribe with Gemini'}
            </button>

            <button
              type="button"
              disabled={phase === 'transcribing'}
              onClick={() => void handleStartRecording()}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:bg-transparent dark:text-amber-200"
            >
              <Mic className="h-3.5 w-3.5" />
              Record Again
            </button>

            <button
              type="button"
              disabled={phase === 'transcribing'}
              onClick={clearRecordingData}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:text-rose-600 disabled:opacity-50 dark:border-white/15 dark:bg-transparent dark:text-slate-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Recording
            </button>
          </div>
        </div>
      )}

      {/* Phase: Stage A Verbatim Transcript Confirmation (Before Stage B AI Director) */}
      {phase === 'transcript_ready' && recordedClip && (
        <div className="space-y-2.5 rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5 text-xs text-slate-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Stage A Transcript Ready ({detectedLanguage})
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {modelUsed} · Edit before sending
            </span>
          </div>

          <textarea
            rows={compact ? 2 : 3}
            value={editableTranscript}
            onChange={(e) => setEditableTranscript(e.target.value)}
            aria-label="Editable Gemini transcript"
            className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-[#F97316] focus:outline-none dark:border-emerald-500/30 dark:bg-[#101114] dark:text-white"
          />

          <audio
            controls
            src={recordedClip.url}
            className="h-8 w-full"
            aria-label="Replay original audio"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmSend}
                data-voice-action="confirm-send-director"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-bold text-white hover:bg-orange-600"
              >
                <Send className="h-3.5 w-3.5" />
                {confirmButtonLabel}
              </button>

              {!compact && onTranscriptReady && onConfirmTranscript && (
                <button
                  type="button"
                  onClick={handleInsertToBriefOnly}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-200"
                >
                  Insert into Brief Only
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTranscribeWithGemini()}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-300"
              >
                <RefreshCw className="h-3 w-3" />
                Retry Transcription
              </button>
              <button
                type="button"
                onClick={clearRecordingData}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:text-rose-600 dark:border-white/15 dark:bg-transparent dark:text-slate-300"
              >
                <Trash2 className="h-3 w-3" />
                Delete Recording
              </button>
            </div>
          </div>
        </div>
      )}

      {interruptionNotice && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{interruptionNotice}</span>
        </div>
      )}

      {errorMsg && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
      )}
    </div>
  );
}
