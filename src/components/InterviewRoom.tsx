import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Headphones,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { authedFetch } from '../lib/api';
import {
  saveInterviewDocument,
  updateInterviewScorecard,
  type StoredInterviewDoc,
  type StoredJobDoc,
} from '../lib/collections';
import {
  AudioInitError,
  classifyMicrophoneError,
  detectHeadphones,
  VoiceAudioEngine,
} from '../lib/interviewAudio';
import {
  appendTranscriptChunk,
  checkInterviewerGender,
  computeInterviewStats,
  INTERVIEW_LIMITS,
  validateTranscriptScript,
  type InterruptSource,
  type InterviewJobContext,
  type InterviewLanguage,
  type InterviewMode,
  type InterviewPlan,
  type InterviewProfileContext,
  type InterviewStatus,
  type TranscriptEntry,
} from '../shared/interview';
import {
  compactScorecardRequestPayload,
  type ScorecardApiResponse,
  type StoredScorecard,
} from '../shared/scorecard';
import type { SafeErrorCode } from '../shared/errors';
import { ScorecardView } from './ScorecardView';

interface InterviewRoomProps {
  uid: string;
  job: StoredJobDoc | null;
  canReferenceSavedJob?: boolean;
  profile: InterviewProfileContext;
  language: InterviewLanguage;
  initialMode: InterviewMode;
  initialMicStream?: MediaStream | null;
  initialMicError?: AudioInitError | null;
  onExit: (savedInterview?: StoredInterviewDoc) => void;
  onPracticeAgain?: (savedInterview?: StoredInterviewDoc) => void;
}

type VoicePhase =
  | 'checking_mic'
  | 'mic_denied'
  | 'planning'
  | 'connecting'
  | 'active'
  | 'reconnecting'
  | 'ended_notice'
  | 'error'
  | 'saving'
  | 'scorecard';

interface RecoveryErrorState {
  title: string;
  message: string;
  code?: string | null;
  canRetryVoice: boolean;
  canSwitchToText: boolean;
}

const LANGUAGE_LABELS: Record<InterviewLanguage, string> = {
  en: 'English',
  ur: 'Urdu',
  roman_ur: 'Roman Urdu',
  mixed: 'Mixed (English + Urdu)',
};

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function toJobContext(job: StoredJobDoc | null): InterviewJobContext | null {
  if (!job) return null;
  return {
    title: job.parsed.title || job.title,
    company: job.parsed.company ?? (job.company || null),
    location: job.parsed.location ?? (job.location || null),
    seniority: job.parsed.seniority,
    requiredSkills: job.parsed.requiredSkills,
    niceToHaveSkills: job.parsed.niceToHaveSkills,
    summary: job.parsed.summary,
  };
}

export function InterviewRoom({
  uid,
  job,
  canReferenceSavedJob = true,
  profile,
  language,
  initialMode,
  initialMicStream = null,
  initialMicError = null,
  onExit,
  onPracticeAgain,
}: InterviewRoomProps) {
  const [mode, setMode] = useState<InterviewMode>(initialMode);
  const [phase, setPhase] = useState<VoicePhase>(
    initialMode === 'voice' ? 'checking_mic' : 'planning',
  );
  const [micInitError, setMicInitError] = useState<AudioInitError | null>(initialMicError);
  const [plan, setPlan] = useState<InterviewPlan | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [liveCandidateCaption, setLiveCandidateCaption] = useState('');
  const [liveInterviewerCaption, setLiveInterviewerCaption] = useState('');
  const [questionIndex, setQuestionIndex] = useState(1);
  const [followUpsUsed, setFollowUpsUsed] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    INTERVIEW_LIMITS.MAX_DURATION_SECONDS,
  );
  const [oneMinuteWarning, setOneMinuteWarning] = useState(false);
  const [usingHeadphones, setUsingHeadphones] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [submittingTurn, setSubmittingTurn] = useState(false);
  const [recoveryError, setRecoveryError] = useState<RecoveryErrorState | null>(null);
  const [textInput, setTextInput] = useState('');
  const [sendingText, setSendingText] = useState(false);
  const [textComplete, setTextComplete] = useState(false);
  const [endedStatus, setEndedStatus] = useState<InterviewStatus>('ended_early');
  const [endedNoticeMessage, setEndedNoticeMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedInterviewDoc, setSavedInterviewDoc] = useState<StoredInterviewDoc | null>(null);
  const [scorecardStatus, setScorecardStatus] = useState<'generating' | 'ok' | 'error'>(
    'generating',
  );
  const [scorecardData, setScorecardData] = useState<StoredScorecard | null>(null);
  const [scorecardErrorMsg, setScorecardErrorMsg] = useState<string | null>(null);

  const savedInterviewRef = useRef<StoredInterviewDoc | null>(null);
  const engineRef = useRef<VoiceAudioEngine | null>(null);
  const initialStreamRef = useRef<MediaStream | null>(initialMicStream);
  const initialMicErrorRef = useRef<AudioInitError | null>(initialMicError);
  const wsRef = useRef<WebSocket | null>(null);
  const attemptSeqRef = useRef(0);
  const waitingForAiTurnRef = useRef(false);
  const aiSpeakingRef = useRef(false);
  const aiTurnCompletedRef = useRef(true);
  const aiCooldownUntilRef = useRef(0);
  const usingHeadphonesRef = useRef(false);
  const submittingTurnTimerRef = useRef<number | null>(null);
  const planRef = useRef<InterviewPlan | null>(null);
  const transcriptRef = useRef<TranscriptEntry[]>([]);
  const activeCandidateIdRef = useRef<string | null>(null);
  const activeInterviewerIdRef = useRef<string | null>(null);
  const candidateLastVoiceAtRef = useRef<number | null>(null);
  const pendingLocalInterruptRef = useRef(false);
  const sessionTokenRef = useRef<string | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const userEndedRef = useRef(false);
  const questionIndexRef = useRef(1);
  const interviewerTurnCountRef = useRef(0);
  const countdownTimerRef = useRef<number | null>(null);
  const sessionStartedAtRef = useRef<number | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement>(null);

  const jobContext = toJobContext(job);
  const displayJobTitle = job?.title ?? (profile.targetRoles[0] || 'Target Role Practice');
  const displayCompany = job?.company ?? 'General Practice';

  useEffect(() => {
    transcriptRef.current = transcript;
    if (transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight;
    }
  }, [transcript, liveCandidateCaption, liveInterviewerCaption]);

  useEffect(() => {
    planRef.current = plan;
  }, [plan]);

  useEffect(() => {
    questionIndexRef.current = questionIndex;
  }, [questionIndex]);

  const stopCountdown = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const startCountdown = useCallback(() => {
    if (!sessionStartedAtRef.current) {
      sessionStartedAtRef.current = Date.now();
    }
    if (countdownTimerRef.current !== null) return;
    countdownTimerRef.current = window.setInterval(() => {
      if (!sessionStartedAtRef.current) return;
      const elapsed = Math.floor((Date.now() - sessionStartedAtRef.current) / 1000);
      const left = Math.max(0, INTERVIEW_LIMITS.MAX_DURATION_SECONDS - elapsed);
      setRemainingSeconds(left);
      if (elapsed >= INTERVIEW_LIMITS.WARNING_AT_SECONDS) {
        setOneMinuteWarning(true);
      }
      if (left <= 0) {
        stopCountdown();
      }
    }, 1000);
  }, [stopCountdown]);

  const cleanupVoiceResources = useCallback(async () => {
    attemptSeqRef.current += 1;
    if (wsRef.current) {
      const sock = wsRef.current;
      wsRef.current = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onclose = null;
      sock.onerror = null;
      try {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(JSON.stringify({ type: 'end' }));
        }
        sock.close(1000, 'Cleanup');
      } catch {
        // Ignore close errors
      }
    }
    if (engineRef.current) {
      const eng = engineRef.current;
      engineRef.current = null;
      await eng.dispose();
    }
    if (initialStreamRef.current) {
      initialStreamRef.current.getTracks().forEach((t) => t.stop());
      initialStreamRef.current = null;
    }
    if (submittingTurnTimerRef.current !== null) {
      window.clearTimeout(submittingTurnTimerRef.current);
      submittingTurnTimerRef.current = null;
    }
    waitingForAiTurnRef.current = false;
    aiSpeakingRef.current = false;
    aiTurnCompletedRef.current = true;
    aiCooldownUntilRef.current = 0;
    setSubmittingTurn(false);
    setAiSpeaking(false);
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      userEndedRef.current = true;
      stopCountdown();
      void cleanupVoiceResources();
    };
  }, [cleanupVoiceResources, stopCountdown]);

  const fetchPlanIfNeeded = useCallback(async (): Promise<InterviewPlan> => {
    if (planRef.current) return planRef.current;

    const response = await authedFetch('/api/interview/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        job: jobContext,
        profile,
        language,
      }),
    });

    if (!response.ok) {
      const err = (await response.json().catch(() => null)) as {
        error?: string;
        errorCode?: SafeErrorCode;
      } | null;
      const e = new Error(err?.error ?? 'Unable to prepare your interview plan right now.');
      (e as Error & { code?: string }).code = err?.errorCode ?? 'AI_BUSY';
      throw e;
    }

    const data = (await response.json()) as { plan: InterviewPlan };
    planRef.current = data.plan;
    setPlan(data.plan);
    return data.plan;
  }, [jobContext, language, profile]);

  const transliterateEntryIfNeeded = useCallback(
    async (entryId: string, rawText: string) => {
      const check = validateTranscriptScript(rawText, language);
      if (!check.scriptWarning) return;
      try {
        const res = await authedFetch('/api/interview/transliterate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rawText, language }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { text?: string };
        const formatted = typeof data.text === 'string' && data.text.trim() ? data.text.trim() : '';
        if (!formatted) return;
        setTranscript((prev) =>
          prev.map((item) => (item.id === entryId ? { ...item, text: formatted } : item)),
        );
      } catch {
        // Keep rawText verbatim if transliteration request fails
      }
    },
    [language],
  );

  const finalizeInterviewerTurn = useCallback(
    (interruptSource: InterruptSource = null) => {
      const activeId = activeInterviewerIdRef.current;
      activeInterviewerIdRef.current = null;
      setLiveInterviewerCaption('');
      if (!activeId) return;

      let capturedRawText = '';
      setTranscript((prev) =>
        prev.map((entry) => {
          if (entry.id !== activeId) return entry;
          capturedRawText = entry.rawText;
          const genderWarning = checkInterviewerGender(entry.rawText, language);
          const scriptRes = validateTranscriptScript(entry.rawText, language);
          return {
            ...entry,
            interrupted: interruptSource !== null ? true : entry.interrupted,
            interruptSource: interruptSource ?? entry.interruptSource,
            genderWarning,
            scriptWarning: scriptRes.scriptWarning,
            disallowedChars:
              scriptRes.disallowedChars.length > 0
                ? scriptRes.disallowedChars.join(' ')
                : undefined,
          };
        }),
      );

      if (capturedRawText) {
        void transliterateEntryIfNeeded(activeId, capturedRawText);
      }

      if (interruptSource === null) {
        interviewerTurnCountRef.current += 1;
        // First completed turn covers Opening + Q1; subsequent full turns advance question progress up to 8
        const nextQ = Math.min(8, Math.max(questionIndexRef.current, interviewerTurnCountRef.current));
        setQuestionIndex(nextQ);
        if (nextQ >= 8) {
          setEndedStatus('completed');
        }
      }
    },
    [language, transliterateEntryIfNeeded],
  );

  const finalizeCandidateTurn = useCallback(() => {
    const activeId = activeCandidateIdRef.current;
    activeCandidateIdRef.current = null;
    setLiveCandidateCaption('');
    if (!activeId) return;

    let capturedRawText = '';
    setTranscript((prev) =>
      prev.map((entry) => {
        if (entry.id !== activeId) return entry;
        capturedRawText = entry.rawText;
        const scriptRes = validateTranscriptScript(entry.rawText, language);
        return {
          ...entry,
          scriptWarning: scriptRes.scriptWarning,
          disallowedChars:
            scriptRes.disallowedChars.length > 0
              ? scriptRes.disallowedChars.join(' ')
              : undefined,
        };
      }),
    );

    if (capturedRawText) {
      void transliterateEntryIfNeeded(activeId, capturedRawText);
    }
  }, [language, transliterateEntryIfNeeded]);

  const startVoiceSession = useCallback(
    async (isReconnect = false, replaceExisting = isReconnect) => {
      const attemptId = attemptSeqRef.current + 1;
      attemptSeqRef.current = attemptId;
      userEndedRef.current = false;
      setRecoveryError(null);
      setEndedNoticeMessage(null);
      setMicInitError(null);

      if (wsRef.current) {
        const prevWs = wsRef.current;
        wsRef.current = null;
        prevWs.onopen = null;
        prevWs.onmessage = null;
        prevWs.onclose = null;
        prevWs.onerror = null;
        try {
          if (prevWs.readyState === WebSocket.OPEN) {
            prevWs.send(JSON.stringify({ type: 'end' }));
          }
          prevWs.close(1000, 'Starting new session');
        } catch {
          // Ignore close errors
        }
      }

      try {
        if (!engineRef.current) {
          if (initialMicErrorRef.current) {
            const preErr = initialMicErrorRef.current;
            initialMicErrorRef.current = null;
            setMicInitError(preErr);
            setPhase('mic_denied');
            return;
          }

          setPhase('checking_mic');
          const engine = new VoiceAudioEngine({
            onAudioChunk: (base64Pcm, rms) => {
              if (
                waitingForAiTurnRef.current ||
                (!usingHeadphonesRef.current &&
                  (aiSpeakingRef.current || Date.now() < aiCooldownUntilRef.current))
              ) {
                setMicLevel(0);
                return;
              }
              setMicLevel(Math.min(1, rms * 12));
              if (rms >= 0.015) {
                candidateLastVoiceAtRef.current = Date.now();
              }
              if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
              }
            },
            onLocalInterrupt: () => {
              waitingForAiTurnRef.current = false;
              aiTurnCompletedRef.current = true;
              aiCooldownUntilRef.current = 0;
              if (submittingTurnTimerRef.current !== null) {
                window.clearTimeout(submittingTurnTimerRef.current);
                submittingTurnTimerRef.current = null;
              }
              setSubmittingTurn(false);
              pendingLocalInterruptRef.current = true;
              finalizeInterviewerTurn('local_threshold');
              if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({ type: 'client_interrupt' }));
              }
            },
            onPlaybackChange: (playing) => {
              aiSpeakingRef.current = playing;
              setAiSpeaking(playing);
              if (playing) {
                if (submittingTurnTimerRef.current !== null) {
                  window.clearTimeout(submittingTurnTimerRef.current);
                  submittingTurnTimerRef.current = null;
                }
                setSubmittingTurn(false);
              } else {
                if (!usingHeadphonesRef.current) {
                  aiCooldownUntilRef.current = Date.now() + 350;
                }
                if (aiTurnCompletedRef.current) {
                  waitingForAiTurnRef.current = false;
                  setSubmittingTurn(false);
                }
              }
            },
          });

          const preacquired = initialStreamRef.current;
          initialStreamRef.current = null;

          try {
            await engine.initMicrophoneAndAudio(preacquired);
          } catch (err) {
            await engine.dispose();
            if (attemptSeqRef.current !== attemptId) return;
            setMicInitError(classifyMicrophoneError(err));
            setPhase('mic_denied');
            return;
          }

          if (userEndedRef.current || attemptSeqRef.current !== attemptId) {
            await engine.dispose();
            return;
          }

          const hasPhones = await detectHeadphones();
          if (userEndedRef.current || attemptSeqRef.current !== attemptId) {
            await engine.dispose();
            return;
          }
          usingHeadphonesRef.current = hasPhones;
          setUsingHeadphones(hasPhones);
          engine.setUsingHeadphones(hasPhones);
          engine.setMuted(micMuted);
          engineRef.current = engine;
        }

        setPhase(isReconnect ? 'reconnecting' : 'planning');
        const activePlan = await fetchPlanIfNeeded();
        if (userEndedRef.current || attemptSeqRef.current !== attemptId) return;

        setPhase(isReconnect ? 'reconnecting' : 'connecting');

        const currentUser = auth.currentUser;
        if (!currentUser) {
          throw new Error('Please sign in again before starting an interview.');
        }
        const idToken = await currentUser.getIdToken();
        if (userEndedRef.current || attemptSeqRef.current !== attemptId) return;

        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/interview`);
        wsRef.current = ws;

        let openedSession = false;

        ws.onopen = () => {
          if (wsRef.current !== ws) {
            ws.close(1000, 'Stale socket');
            return;
          }
          ws.send(JSON.stringify({ type: 'auth', token: idToken, replaceExisting }));
        };

        ws.onmessage = (event) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          const type = msg.type;
          if (type === 'auth_ok') {
            ws.send(
              JSON.stringify({
                type: 'start',
                language,
                job: jobContext,
                profile,
                plan: activePlan,
                reconnectSessionId: isReconnect ? sessionTokenRef.current : undefined,
                reconnectTurns: isReconnect
                  ? transcriptRef.current
                      .slice(-INTERVIEW_LIMITS.MAX_RECONNECT_TURNS)
                      .map((t) => ({ speaker: t.speaker, text: t.text }))
                  : undefined,
              }),
            );
            return;
          }

          if (type === 'session_ready') {
            openedSession = true;
            if (typeof msg.sessionId === 'string') {
              sessionTokenRef.current = msg.sessionId;
            }
            setPhase('active');
            startCountdown();
            return;
          }

          if (type === 'audio' && typeof msg.data === 'string') {
            aiTurnCompletedRef.current = false;
            if (submittingTurnTimerRef.current !== null) {
              window.clearTimeout(submittingTurnTimerRef.current);
              submittingTurnTimerRef.current = null;
            }
            setSubmittingTurn(false);
            engineRef.current?.enqueueOutputPcmBase64(msg.data);
            return;
          }

          if (type === 'input_transcript' && typeof msg.text === 'string') {
            const chunk = msg.text;
            candidateLastVoiceAtRef.current = Date.now();
            if (!activeCandidateIdRef.current) {
              const id = `cand-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
              activeCandidateIdRef.current = id;
              setLiveCandidateCaption(chunk);
              setTranscript((prev) => [
                ...prev,
                {
                  id,
                  speaker: 'candidate',
                  rawText: chunk,
                  text: chunk,
                  timestampMs: Date.now(),
                  questionIndex: questionIndexRef.current,
                  isFollowUp: false,
                  replyLatencySeconds: null,
                  interrupted: false,
                  interruptSource: null,
                  scriptWarning: false,
                  genderWarning: false,
                },
              ]);
            } else {
              const targetId = activeCandidateIdRef.current;
              setLiveCandidateCaption((prev) => appendTranscriptChunk(prev, chunk));
              setTranscript((prev) =>
                prev.map((entry) => {
                  if (entry.id !== targetId) return entry;
                  const nextRaw = appendTranscriptChunk(entry.rawText, chunk);
                  return { ...entry, rawText: nextRaw, text: nextRaw };
                }),
              );
            }
            return;
          }

          if (type === 'output_transcript' && typeof msg.text === 'string') {
            aiTurnCompletedRef.current = false;
            if (submittingTurnTimerRef.current !== null) {
              window.clearTimeout(submittingTurnTimerRef.current);
              submittingTurnTimerRef.current = null;
            }
            setSubmittingTurn(false);
            const chunk = msg.text;
            if (activeCandidateIdRef.current) {
              finalizeCandidateTurn();
            }

            if (!activeInterviewerIdRef.current) {
              const id = `ayesha-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
              activeInterviewerIdRef.current = id;
              const latency =
                candidateLastVoiceAtRef.current !== null
                  ? Math.min(
                      120,
                      Math.round(((Date.now() - candidateLastVoiceAtRef.current) / 1000) * 100) /
                        100,
                    )
                  : null;
              candidateLastVoiceAtRef.current = null;
              setLiveInterviewerCaption(chunk);
              setTranscript((prev) => [
                ...prev,
                {
                  id,
                  speaker: 'interviewer',
                  rawText: chunk,
                  text: chunk,
                  timestampMs: Date.now(),
                  questionIndex: questionIndexRef.current,
                  isFollowUp: false,
                  replyLatencySeconds: latency,
                  interrupted: false,
                  interruptSource: null,
                  scriptWarning: false,
                  genderWarning: false,
                },
              ]);
            } else {
              const targetId = activeInterviewerIdRef.current;
              setLiveInterviewerCaption((prev) => appendTranscriptChunk(prev, chunk));
              setTranscript((prev) =>
                prev.map((entry) => {
                  if (entry.id !== targetId) return entry;
                  const nextRaw = appendTranscriptChunk(entry.rawText, chunk);
                  return { ...entry, rawText: nextRaw, text: nextRaw };
                }),
              );
            }
            return;
          }

          if (type === 'interrupted') {
            waitingForAiTurnRef.current = false;
            aiTurnCompletedRef.current = true;
            aiCooldownUntilRef.current = 0;
            setSubmittingTurn(false);
            engineRef.current?.stopAllOutputAudio();
            const source: InterruptSource = pendingLocalInterruptRef.current
              ? 'local_threshold'
              : 'server_vad';
            pendingLocalInterruptRef.current = false;
            finalizeInterviewerTurn(source);
            return;
          }

          if (type === 'turn_complete') {
            engineRef.current?.flushOutputAudio();
            aiTurnCompletedRef.current = true;
            if (!aiSpeakingRef.current && !engineRef.current?.isOutputPlaying()) {
              waitingForAiTurnRef.current = false;
              setSubmittingTurn(false);
              if (!usingHeadphonesRef.current) {
                aiCooldownUntilRef.current = Date.now() + 350;
              }
            }
            finalizeCandidateTurn();
            finalizeInterviewerTurn(null);
            return;
          }

          if (type === 'time_warning') {
            setOneMinuteWarning(true);
            return;
          }

          if (type === 'session_ended') {
            userEndedRef.current = true;
            stopCountdown();
            finalizeCandidateTurn();
            finalizeInterviewerTurn(null);
            engineRef.current?.stopAllOutputAudio();
            const reason = msg.reason;
            if (reason === 'time_limit') {
              setEndedStatus('completed');
              setEndedNoticeMessage(
                'Your 8-minute interview session is complete. Review or save your transcript below.',
              );
            } else {
              setEndedNoticeMessage(
                'Session paused after 60 seconds of quiet. You can save your transcript or continue in Text Mode.',
              );
            }
            setPhase('ended_notice');
            return;
          }

          if (type === 'upstream_closed' || type === 'error') {
            const code = typeof msg.code === 'string' ? msg.code : null;
            const message =
              typeof msg.message === 'string'
                ? msg.message
                : 'Voice connection was interrupted.';
            const canReconnect = Boolean(msg.canReconnect) || type === 'upstream_closed';

            engineRef.current?.stopAllOutputAudio();
            finalizeCandidateTurn();
            finalizeInterviewerTurn(null);

            if (code === 'CONCURRENT_SESSION') {
              userEndedRef.current = true;
              stopCountdown();
              setRecoveryError({
                title: 'Interview active in another window',
                message:
                  'A previous voice tab or connection is still open. Tap "Use this window" to continue your interview here, or switch to Text Mode.',
                code,
                canRetryVoice: true,
                canSwitchToText: true,
              });
              setPhase('error');
              return;
            }

            if (code === 'SESSION_SUPERSEDED') {
              userEndedRef.current = true;
              stopCountdown();
              setRecoveryError({
                title: 'Interview moved to another window',
                message,
                code,
                canRetryVoice: true,
                canSwitchToText: true,
              });
              setPhase('error');
              return;
            }

            if (code === 'DAILY_LIMIT') {
              userEndedRef.current = true;
              stopCountdown();
              setRecoveryError({
                title: 'Daily voice limit reached',
                message,
                code,
                canRetryVoice: false,
                canSwitchToText: true,
              });
              setPhase('error');
              return;
            }

            if (
              canReconnect &&
              openedSession &&
              reconnectAttemptsRef.current < 1 &&
              !userEndedRef.current
            ) {
              reconnectAttemptsRef.current += 1;
              wsRef.current = null;
              ws.onclose = null;
              ws.onerror = null;
              ws.close(1000, 'Reconnecting');
              window.setTimeout(() => {
                if (!userEndedRef.current) {
                  void startVoiceSession(true, true);
                }
              }, 150);
              return;
            }

            userEndedRef.current = true;
            stopCountdown();
            setRecoveryError({
              title: 'Voice connection interrupted',
              message,
              code,
              canRetryVoice: true,
              canSwitchToText: true,
            });
            setPhase('error');
          }
        };

        ws.onclose = () => {
          if (wsRef.current !== ws) return;
          wsRef.current = null;
          if (userEndedRef.current) return;

          engineRef.current?.stopAllOutputAudio();
          finalizeCandidateTurn();
          finalizeInterviewerTurn(null);

          if (openedSession && reconnectAttemptsRef.current < 1) {
            reconnectAttemptsRef.current += 1;
            window.setTimeout(() => {
              if (!userEndedRef.current) {
                void startVoiceSession(true, true);
              }
            }, 150);
            return;
          }

          stopCountdown();
          setRecoveryError({
            title: 'Voice connection dropped',
            message:
              'Your transcript so far is safe. You can retry Voice Mode, continue in Text Mode, or save and finish.',
            code: 'AI_BUSY',
            canRetryVoice: true,
            canSwitchToText: true,
          });
          setPhase('error');
        };
      } catch (err) {
        const errorObj = err as Error & { code?: string };
        setRecoveryError({
          title: 'Could not start voice interview',
          message:
            errorObj.message ||
            'Unable to connect right now. You can retry or continue in Text Mode.',
          code: errorObj.code ?? 'AI_BUSY',
          canRetryVoice: true,
          canSwitchToText: true,
        });
        setPhase('error');
      }
    },
    [
      fetchPlanIfNeeded,
      finalizeCandidateTurn,
      finalizeInterviewerTurn,
      jobContext,
      language,
      micMuted,
      profile,
      startCountdown,
      stopCountdown,
    ],
  );

  const startTextSession = useCallback(
    async (carryExistingTranscript = false) => {
      userEndedRef.current = true;
      await cleanupVoiceResources();
      setMode('text');
      setRecoveryError(null);
      setEndedNoticeMessage(null);

      try {
        setPhase('planning');
        const activePlan = await fetchPlanIfNeeded();
        setPhase('active');
        startCountdown();

        if (carryExistingTranscript && transcriptRef.current.length > 0) {
          return;
        }

        // Request Ayesha's opening greeting and Question 1
        setSendingText(true);
        const response = await authedFetch('/api/interview/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            job: jobContext,
            profile,
            language,
            plan: activePlan,
            history: [],
            message: '',
            currentQuestionIndex: 0,
            followUpsUsed: 0,
          }),
        });
        if (!response.ok) {
          const err = (await response.json().catch(() => null)) as {
            error?: string;
            errorCode?: SafeErrorCode;
          } | null;
          throw Object.assign(new Error(err?.error ?? 'Could not reach Ayesha.'), {
            code: err?.errorCode ?? 'AI_BUSY',
          });
        }
        const data = (await response.json()) as {
          reply: string;
          rawReply: string;
          questionIndex: number;
          isFollowUp: boolean;
          followUpsUsed: number;
          isComplete: boolean;
          genderWarning: boolean;
          scriptWarning: boolean;
          disallowedChars: string[];
        };

        setQuestionIndex(data.questionIndex);
        setFollowUpsUsed(data.followUpsUsed);
        setTextComplete(data.isComplete);
        setTranscript([
          {
            id: `ayesha-${Date.now()}`,
            speaker: 'interviewer',
            rawText: data.rawReply,
            text: data.reply,
            timestampMs: Date.now(),
            questionIndex: data.questionIndex,
            isFollowUp: data.isFollowUp,
            replyLatencySeconds: null,
            interrupted: false,
            interruptSource: null,
            scriptWarning: data.scriptWarning,
            disallowedChars:
              data.disallowedChars.length > 0 ? data.disallowedChars.join(' ') : undefined,
            genderWarning: data.genderWarning,
          },
        ]);
      } catch (err) {
        const errorObj = err as Error & { code?: string };
        setRecoveryError({
          title: 'Could not reach Ayesha',
          message: errorObj.message || 'Unable to load the interview right now.',
          code: errorObj.code ?? 'AI_BUSY',
          canRetryVoice: false,
          canSwitchToText: true,
        });
        setPhase('error');
      } finally {
        setSendingText(false);
      }
    },
    [cleanupVoiceResources, fetchPlanIfNeeded, jobContext, language, profile, startCountdown],
  );

  // Initialize on mount
  useEffect(() => {
    if (initialMode === 'voice') {
      void startVoiceSession(false);
    } else {
      void startTextSession(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleHeadphones = () => {
    const next = !usingHeadphones;
    usingHeadphonesRef.current = next;
    setUsingHeadphones(next);
    engineRef.current?.setUsingHeadphones(next);
  };

  const handleToggleMute = () => {
    const next = !micMuted;
    setMicMuted(next);
    engineRef.current?.setMuted(next);
    if (next && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'audio_stream_end' }));
    }
  };

  const handleFinishSpeaking = () => {
    if (phase !== 'active' || mode !== 'voice' || aiSpeaking || submittingTurn) return;
    waitingForAiTurnRef.current = true;
    aiTurnCompletedRef.current = false;
    setSubmittingTurn(true);
    setMicLevel(0);
    candidateLastVoiceAtRef.current = Date.now();

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'finish_turn' }));
    }

    if (submittingTurnTimerRef.current !== null) {
      window.clearTimeout(submittingTurnTimerRef.current);
    }
    submittingTurnTimerRef.current = window.setTimeout(() => {
      submittingTurnTimerRef.current = null;
      if (!aiSpeakingRef.current) {
        waitingForAiTurnRef.current = false;
        setSubmittingTurn(false);
      }
    }, 10_000);
  };

  const handleManualInterrupt = () => {
    if (!engineRef.current) return;
    waitingForAiTurnRef.current = false;
    aiTurnCompletedRef.current = true;
    aiCooldownUntilRef.current = 0;
    if (submittingTurnTimerRef.current !== null) {
      window.clearTimeout(submittingTurnTimerRef.current);
      submittingTurnTimerRef.current = null;
    }
    setSubmittingTurn(false);
    engineRef.current.stopAllOutputAudio();
    finalizeInterviewerTurn('button');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'client_interrupt' }));
    }
  };

  const handleSendTextReply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || sendingText || textComplete) return;

    const sentAt = Date.now();
    const candidateEntry: TranscriptEntry = {
      id: `cand-${sentAt}`,
      speaker: 'candidate',
      rawText: trimmed,
      text: trimmed,
      timestampMs: sentAt,
      questionIndex,
      isFollowUp: false,
      replyLatencySeconds: null,
      interrupted: false,
      interruptSource: null,
      ...(() => {
        const sc = validateTranscriptScript(trimmed, language);
        return {
          scriptWarning: sc.scriptWarning,
          disallowedChars: sc.disallowedChars.length > 0 ? sc.disallowedChars.join(' ') : undefined,
        };
      })(),
      genderWarning: false,
    };

    const nextTranscript = [...transcriptRef.current, candidateEntry];
    setTranscript(nextTranscript);
    setTextInput('');
    setSendingText(true);
    setRecoveryError(null);

    try {
      const history = nextTranscript
        .slice(-INTERVIEW_LIMITS.MAX_CHAT_HISTORY_TURNS)
        .map((item) => ({ speaker: item.speaker, text: item.text }));

      const response = await authedFetch('/api/interview/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job: jobContext,
          profile,
          language,
          plan: planRef.current,
          history,
          message: trimmed,
          currentQuestionIndex: questionIndex,
          followUpsUsed,
        }),
      });

      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as {
          error?: string;
          errorCode?: SafeErrorCode;
        } | null;
        throw new Error(err?.error ?? 'Unable to send your reply right now.');
      }

      const data = (await response.json()) as {
        reply: string;
        rawReply: string;
        questionIndex: number;
        isFollowUp: boolean;
        followUpsUsed: number;
        isComplete: boolean;
        genderWarning: boolean;
        scriptWarning: boolean;
        disallowedChars: string[];
      };

      const latency = Math.min(120, Math.round(((Date.now() - sentAt) / 1000) * 100) / 100);
      setQuestionIndex(data.questionIndex);
      setFollowUpsUsed(data.followUpsUsed);
      if (data.isComplete) {
        setTextComplete(true);
        setEndedStatus('completed');
      }

      const ayeshaEntry: TranscriptEntry = {
        id: `ayesha-${Date.now()}`,
        speaker: 'interviewer',
        rawText: data.rawReply,
        text: data.reply,
        timestampMs: Date.now(),
        questionIndex: data.questionIndex,
        isFollowUp: data.isFollowUp,
        replyLatencySeconds: latency,
        interrupted: false,
        interruptSource: null,
        scriptWarning: data.scriptWarning,
        disallowedChars:
          data.disallowedChars.length > 0 ? data.disallowedChars.join(' ') : undefined,
        genderWarning: data.genderWarning,
      };
      setTranscript((prev) => [...prev, ayeshaEntry]);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Could not send your message. Please try again.',
      );
    } finally {
      setSendingText(false);
    }
  };

  const generateScorecardForSaved = useCallback(
    async (saved: StoredInterviewDoc) => {
      setScorecardStatus('generating');
      setScorecardErrorMsg(null);

      try {
        const requestPayload = compactScorecardRequestPayload({
          interviewId: saved.id,
          language,
          job: jobContext,
          profile,
          transcript: saved.transcript,
        });

        const response = await authedFetch('/api/interview/scorecard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestPayload),
        });

        if (!response.ok) {
          const err = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(
            err?.error ??
              'Unable to generate your scorecard right now. Your transcript is saved—please try again.',
          );
        }

        const result = (await response.json()) as ScorecardApiResponse;

        try {
          await updateInterviewScorecard(uid, saved.id, result);
        } catch {
          // Scorecard still renders in this session even if write-once save already exists or blipped
        }

        const updatedSaved: StoredInterviewDoc = {
          ...saved,
          scorecard: result,
        };
        savedInterviewRef.current = updatedSaved;
        setSavedInterviewDoc(updatedSaved);
        setScorecardData(result);
        setScorecardStatus('ok');
      } catch (err) {
        setScorecardErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to generate your scorecard right now. Your transcript is saved—please try again.',
        );
        setScorecardStatus('error');
      }
    },
    [jobContext, language, profile, uid],
  );

  const handleFinishAndSave = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    userEndedRef.current = true;
    stopCountdown();
    finalizeCandidateTurn();
    finalizeInterviewerTurn(null);
    await cleanupVoiceResources();

    const finalTranscript = transcriptRef.current;
    if (finalTranscript.length === 0) {
      onExit();
      return;
    }

    const elapsedSeconds = sessionStartedAtRef.current
      ? Math.max(
          1,
          Math.min(
            INTERVIEW_LIMITS.MAX_DURATION_SECONDS,
            Math.round((Date.now() - sessionStartedAtRef.current) / 1000),
          ),
        )
      : Math.max(0, INTERVIEW_LIMITS.MAX_DURATION_SECONDS - remainingSeconds);

    const statusToSave: InterviewStatus =
      endedStatus === 'completed' || textComplete || questionIndexRef.current >= 8
        ? 'completed'
        : 'ended_early';

    try {
      const saved = await saveInterviewDocument(uid, {
        jobId: canReferenceSavedJob ? job?.id : undefined,
        jobTitle: displayJobTitle,
        company: displayCompany,
        language,
        mode,
        status: statusToSave,
        transcript: finalTranscript,
        durationSeconds: elapsedSeconds,
        stats: computeInterviewStats(finalTranscript),
      });
      savedInterviewRef.current = saved;
      setSavedInterviewDoc(saved);
      setSaving(false);
      setPhase('scorecard');
      void generateScorecardForSaved(saved);
    } catch {
      setSaveError('Unable to save this interview right now. Please try saving again.');
      setSaving(false);
    }
  };

  const devStats = computeInterviewStats(transcript);

  if (phase === 'scorecard') {
    return (
      <div className="space-y-6 max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onExit(savedInterviewRef.current ?? savedInterviewDoc ?? undefined)}
            className="inline-flex items-center gap-2 text-sm font-medium text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Interviews</span>
          </button>
          <span className="text-xs text-[var(--perch-ink-muted)]">
            Transcript saved · {LANGUAGE_LABELS[language]}
          </span>
        </div>

        <ScorecardView
          jobTitle={displayJobTitle}
          company={displayCompany}
          language={language}
          status={scorecardStatus}
          scorecard={scorecardData}
          errorMessage={scorecardErrorMsg}
          onRetry={() => {
            const target = savedInterviewRef.current ?? savedInterviewDoc;
            if (target) void generateScorecardForSaved(target);
          }}
          onPracticeAgain={() => {
            const target = savedInterviewRef.current ?? savedInterviewDoc ?? undefined;
            if (onPracticeAgain) {
              onPracticeAgain(target);
            } else {
              onExit(target);
            }
          }}
          onBack={() => onExit(savedInterviewRef.current ?? savedInterviewDoc ?? undefined)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Top Status & Progress Bar */}
      <div className="perch-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--perch-ink-muted)]">
            <span className="font-semibold text-[var(--perch-accent)]">
              {mode === 'voice' ? 'Voice Interview' : 'Text Mode'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{LANGUAGE_LABELS[language]}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-medium text-[var(--perch-ink)]">
              Question {questionIndex} of {INTERVIEW_LIMITS.QUESTIONS_COUNT}
            </span>
          </div>
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-[var(--perch-ink)] truncate">
            {displayJobTitle}
          </h1>
          <p className="text-xs text-[var(--perch-ink-muted)]">{displayCompany}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border text-sm font-semibold tabular-nums ${
              oneMinuteWarning || remainingSeconds <= 60
                ? 'border-[var(--perch-warn)]/50 bg-[var(--perch-warn)]/15 text-[var(--perch-warn)]'
                : 'border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)]'
            }`}
            aria-label="Remaining session time"
          >
            <Clock className="w-4 h-4" aria-hidden="true" />
            <span>{formatTimer(remainingSeconds)}</span>
          </div>

          {mode === 'voice' && phase === 'active' && (
            <button
              type="button"
              onClick={() => void startTextSession(true)}
              className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Switch to Text</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleFinishAndSave()}
            className="perch-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[var(--perch-danger)] text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <PhoneOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{transcript.length > 0 ? 'End & Save' : 'Exit'}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full rounded-full bg-[var(--perch-surface-subtle)] overflow-hidden">
        <div
          className="h-full perch-primary transition-all duration-300"
          style={{ width: `${Math.round((questionIndex / INTERVIEW_LIMITS.QUESTIONS_COUNT) * 100)}%` }}
        />
      </div>

      {oneMinuteWarning && phase === 'active' && (
        <div
          role="status"
          className="perch-card p-3.5 border-[var(--perch-warn)]/40 bg-[var(--perch-warn)]/10 flex items-center gap-2.5 text-sm text-[var(--perch-ink)]"
        >
          <Clock className="w-4 h-4 text-[var(--perch-warn)] shrink-0" aria-hidden="true" />
          <span>1 minute left in this session — wrap up your answer calmly.</span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10 text-sm text-[var(--perch-danger)]"
        >
          {saveError}
        </div>
      )}

      {/* Mic / Audio Recovery Screen */}
      {phase === 'mic_denied' && (
        <section className="perch-card p-7 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-full bg-[var(--perch-warn)]/15 text-[var(--perch-warn)] flex items-center justify-center">
            <MicOff className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="font-heading text-xl font-bold text-[var(--perch-ink)]">
              {micInitError?.code === 'permission_blocked_iframe'
                ? 'Embedded preview is blocking your microphone'
                : micInitError?.code === 'no_microphone'
                  ? 'No microphone detected'
                  : micInitError?.code === 'mic_in_use'
                    ? 'Microphone is busy in another app'
                    : micInitError?.code === 'audio_engine_error'
                      ? 'Audio setup could not start'
                      : 'Microphone access is needed for voice interviews'}
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
              {micInitError?.message ??
                "Allow microphone permission in your browser's address bar, or switch to Text Mode to practice the exact same interview with Ayesha right away."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {micInitError?.code === 'permission_blocked_iframe' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  "
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                <span>Open in a new tab</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                initialMicErrorRef.current = null;
                void startVoiceSession(false);
              }}
              className={`perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold cursor-pointer ${
                micInitError?.code === 'permission_blocked_iframe'
                  ? 'border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)]'
                  : 'perch-primary  '
              }`}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Retry microphone</span>
            </button>
            <button
              type="button"
              onClick={() => void startTextSession(false)}
              className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              <span>Switch to Text Mode</span>
            </button>
            <button
              type="button"
              onClick={() => onExit()}
              className="perch-btn inline-flex items-center gap-1.5 px-4 py-2.5 text-sm text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          </div>
        </section>
      )}

      {/* Preparing / Connecting Loading State */}
      {(phase === 'checking_mic' ||
        phase === 'planning' ||
        phase === 'connecting' ||
        phase === 'reconnecting') && (
        <section className="perch-card p-8 sm:p-10 text-center space-y-4">
          <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-[var(--perch-warn)]/20 animate-ping" />
            <div className="relative w-16 h-16 rounded-full bg-[var(--perch-warn)]/15 text-[var(--perch-warn)] flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" />
            </div>
          </div>
          <div className="space-y-1.5">
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              {phase === 'checking_mic'
                ? 'Checking microphone access...'
                : phase === 'planning'
                  ? 'Preparing your interview plan...'
                  : phase === 'reconnecting'
                    ? 'Reconnecting you to Ayesha...'
                    : 'Connecting to Ayesha...'}
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)]">
              Tailoring interview questions for {displayJobTitle}.
            </p>
          </div>
        </section>
      )}

      {/* Recovery Error Card */}
      {phase === 'error' && recoveryError && (
        <section className="perch-card p-7 sm:p-8 space-y-5 border-[var(--perch-warn)]/40">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[var(--perch-warn)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="font-heading text-lg font-bold text-[var(--perch-ink)]">
                {recoveryError.title}
              </h2>
              <p className="text-sm text-[var(--perch-ink-muted)]">{recoveryError.message}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {recoveryError.canRetryVoice && (
              <button
                type="button"
                onClick={() => {
                  reconnectAttemptsRef.current = 0;
                  const takeOver =
                    recoveryError.code === 'CONCURRENT_SESSION' ||
                    recoveryError.code === 'SESSION_SUPERSEDED';
                  void startVoiceSession(transcript.length > 0, takeOver);
                }}
                className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold perch-primary  cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>
                  {recoveryError.code === 'CONCURRENT_SESSION' ||
                  recoveryError.code === 'SESSION_SUPERSEDED'
                    ? 'Use this window'
                    : 'Retry Voice'}
                </span>
              </button>
            )}
            {recoveryError.canSwitchToText && (
              <button
                type="button"
                onClick={() => void startTextSession(transcript.length > 0)}
                className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>Continue in Text Mode</span>
              </button>
            )}
            {transcript.length > 0 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinishAndSave()}
                className="perch-btn px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save & Exit'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onExit()}
                className="perch-btn px-4 py-2.5 text-sm text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] cursor-pointer"
              >
                Back to Interviews
              </button>
            )}
          </div>
        </section>
      )}

      {/* Session Ended Notice (8:00 Limit or 60s Silence) */}
      {phase === 'ended_notice' && endedNoticeMessage && (
        <section className="perch-card p-6 sm:p-7 space-y-4 border-[var(--perch-accent)]/40">
          <h2 className="font-heading text-lg font-bold text-[var(--perch-ink)]">
            {endedStatus === 'completed' ? 'Interview complete' : 'Session paused'}
          </h2>
          <p className="text-sm text-[var(--perch-ink-muted)]">{endedNoticeMessage}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinishAndSave()}
              className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save interview to history'}
            </button>
            {endedStatus !== 'completed' && (
              <button
                type="button"
                onClick={() => void startTextSession(true)}
                className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>Continue in Text Mode</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Active Voice Interview Orb + Captions + Controls */}
      {mode === 'voice' && phase === 'active' && (
        <section className="perch-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-4">
            {/* Voice Orb */}
            <div className="relative w-32 h-32 flex items-center justify-center">
              {aiSpeaking ? (
                <>
                  <span className="absolute inset-0 rounded-full bg-[var(--perch-accent)]/25 perch-orb-speaking" />
                  <span className="absolute inset-2 rounded-full border-2 border-[var(--perch-accent)]/45 scale-105" />
                </>
              ) : (
                <span
                  className={`absolute inset-0 rounded-full transition-transform duration-200 ${
                    micMuted
                      ? 'bg-[var(--perch-surface-subtle)] scale-95'
                      : 'bg-[var(--perch-warn)]/15 border border-[var(--perch-warn)]/30 perch-orb-listening'
                  }`}
                  style={
                    !micMuted
                      ? { transform: `scale(${1 + micLevel * 0.25})` }
                      : undefined
                  }
                />
              )}
              <div
                className={`relative w-24 h-24 rounded-full flex items-center justify-center shadow-sm transition-colors ${
                  aiSpeaking
                    ? 'perch-primary '
                    : micMuted
                      ? 'bg-[var(--perch-surface-subtle)] text-[var(--perch-ink-muted)]'
                      : 'bg-[var(--perch-accent)]/12 text-[var(--perch-accent)] border-2 border-[var(--perch-accent)]/45'
                }`}
              >
                {aiSpeaking ? (
                  <Volume2 className="w-9 h-9" aria-hidden="true" />
                ) : micMuted ? (
                  <MicOff className="w-8 h-8" aria-hidden="true" />
                ) : (
                  <Mic className="w-8 h-8" aria-hidden="true" />
                )}
              </div>
            </div>

            <div className="space-y-1">
              <p className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                {aiSpeaking
                  ? 'Ayesha is speaking'
                  : submittingTurn
                    ? 'Sending your answer to Ayesha...'
                    : micMuted
                      ? 'Microphone muted'
                      : 'Listening — speak naturally'}
              </p>
              <p className="text-xs text-[var(--perch-ink-muted)]">
                {aiSpeaking
                  ? usingHeadphones
                    ? 'Headphones active — speak clearly to cut in anytime, or tap Interrupt.'
                    : 'Using speakers — tap Interrupt if you want to cut in cleanly.'
                  : 'Pause when finished, or tap Done speaking to send your answer immediately.'}
              </p>
            </div>

            {/* Live Captions */}
            {(liveInterviewerCaption || liveCandidateCaption) && (
              <div className="w-full max-w-2xl p-4 rounded-[12px] bg-[var(--perch-bg)] border border-[var(--perch-border)] text-left space-y-2">
                {liveInterviewerCaption && (
                  <div className="text-sm text-[var(--perch-ink)] leading-relaxed">
                    <span className="text-xs font-semibold text-[var(--perch-accent)] mr-2">Ayesha:</span>
                    <span dir="auto">{liveInterviewerCaption}</span>
                  </div>
                )}
                {liveCandidateCaption && (
                  <div className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                    <span className="text-xs font-semibold text-[var(--perch-ink)] mr-2">You:</span>
                    <span dir="auto">{liveCandidateCaption}</span>
                  </div>
                )}
              </div>
            )}

            {/* Voice Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={aiSpeaking || submittingTurn}
                onClick={handleFinishSpeaking}
                className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold perch-primary  disabled:opacity-45 cursor-pointer"
              >
                {submittingTurn ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{submittingTurn ? 'Sending answer...' : 'Done speaking'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                className={`perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border cursor-pointer ${
                  micMuted
                    ? 'border-[var(--perch-warn)]/50 bg-[var(--perch-warn)]/15 text-[var(--perch-warn)]'
                    : 'border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)]'
                }`}
              >
                {micMuted ? (
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4 text-[var(--perch-accent)]" aria-hidden="true" />
                )}
                <span>{micMuted ? 'Unmute mic' : 'Mute mic'}</span>
              </button>

              <button
                type="button"
                disabled={!aiSpeaking}
                onClick={handleManualInterrupt}
                className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] disabled:opacity-45 cursor-pointer"
              >
                <VolumeX className="w-4 h-4 text-[var(--perch-warn)]" aria-hidden="true" />
                <span>Interrupt Ayesha</span>
              </button>

              <button
                type="button"
                onClick={handleToggleHeadphones}
                aria-pressed={usingHeadphones}
                className={`perch-btn inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border cursor-pointer ${
                  usingHeadphones
                    ? 'border-[var(--perch-accent)]/40 bg-[var(--perch-accent)]/10 text-[var(--perch-accent)]'
                    : 'border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)]'
                }`}
              >
                <Headphones className="w-4 h-4" aria-hidden="true" />
                <span>{usingHeadphones ? 'Headphones on' : 'Using speakers'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Text Mode Composer */}
      {mode === 'text' && phase === 'active' && (
        <section className="perch-card p-5 sm:p-6 space-y-4">
          {textComplete ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-[12px] bg-[var(--perch-accent)]/10 border border-[var(--perch-accent)]/30">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--perch-ink)]">
                  Interview complete
                </p>
                <p className="text-xs text-[var(--perch-ink-muted)]">
                  Ayesha has wrapped up all 8 questions. Save this interview to your history.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinishAndSave()}
                className="perch-btn px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer shrink-0"
              >
                {saving ? 'Saving...' : 'Finish & Save'}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSendTextReply(e)} className="space-y-3">
              <label htmlFor="text-interview-reply" className="sr-only">
                Your answer to Ayesha
              </label>
              <textarea
                id="text-interview-reply"
                rows={3}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendTextReply();
                  }
                }}
                maxLength={1000}
                placeholder="Type your answer with specific examples..."
                className="w-full px-4 py-3 text-sm rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[var(--perch-ink-muted)]">
                  Press Enter to send · Shift+Enter for a new line
                </span>
                <button
                  type="submit"
                  disabled={sendingText || !textInput.trim()}
                  className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  disabled:opacity-55 cursor-pointer"
                >
                  {sendingText ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{sendingText ? 'Ayesha is replying...' : 'Send answer'}</span>
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Scrolling Transcript Card */}
      <section className="perch-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
            Live transcript ({transcript.length})
          </h2>
          {import.meta.env.DEV && (
            <span className="text-[11px] font-mono text-[var(--perch-ink-muted)]">
              DEV · genderWarnings={devStats.genderWarnings} · scriptWarnings={devStats.scriptWarnings}{' '}
              · interrupts={devStats.interruptions}
            </span>
          )}
        </div>

        {transcript.length === 0 ? (
          <p className="text-sm text-[var(--perch-ink-muted)]">
            Your conversation with Ayesha will appear here turn by turn.
          </p>
        ) : (
          <div ref={transcriptScrollRef} className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
            {transcript.map((entry) => {
              const isAyesha = entry.speaker === 'interviewer';
              return (
                <div
                  key={entry.id}
                  className={`p-4 rounded-[12px] border space-y-1.5 ${
                    isAyesha
                      ? 'bg-[var(--perch-bg)] border-[var(--perch-border)]'
                      : 'bg-[var(--perch-accent)]/8 border-[var(--perch-accent)]/25'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        isAyesha ? 'text-[var(--perch-accent)]' : 'text-[var(--perch-ink)]'
                      }`}
                    >
                      {isAyesha ? 'Ayesha' : 'You'}
                    </span>
                    <div className="flex items-center gap-2 text-[var(--perch-ink-muted)]">
                      {entry.interrupted && <span>Interrupted</span>}
                      {entry.replyLatencySeconds !== null && (
                        <span className="tabular-nums">{entry.replyLatencySeconds.toFixed(1)}s</span>
                      )}
                      {import.meta.env.DEV && (entry.genderWarning || entry.scriptWarning) && (
                        <span className="text-[var(--perch-warn)] font-mono">
                          {entry.genderWarning ? 'G' : ''}
                          {entry.scriptWarning ? 'S' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-sm text-[var(--perch-ink)] leading-relaxed">
                    <span dir="auto">{entry.text}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
