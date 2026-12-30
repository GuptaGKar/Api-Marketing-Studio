import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Film,
  PauseCircle,
  Play,
  RotateCcw,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import type { PrimaryNavSection } from '../types/studio';

interface TourStep {
  id: string;
  section: PrimaryNavSection;
  targetSelector: string;
  fallbackSelector: string;
  title: string;
  titleHindi: string;
  description: string;
  tip: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'business',
    section: 'business',
    targetSelector: '[data-tour-id="tour-nav-business"]',
    fallbackSelector: '[data-tour-id="tour-nav-business"]',
    title: '1. Check your business facts',
    titleHindi: '१. अपने बिज़नेस की जानकारी जाँचें',
    description: 'Correct the phone number, address, areas and offers, then press Save. Every script and prompt is built from this page.',
    tip: 'A model can only claim what is written here, so add new offers as soon as they start.',
  },
  {
    id: 'models',
    section: 'models',
    targetSelector: '[data-tour-id="tour-nav-models"]',
    fallbackSelector: '[data-tour-id="tour-nav-models"]',
    title: '2. Choose your AI models',
    titleHindi: '२. अपने AI मॉडल चुनें',
    description: 'Pick who writes, draws, films and speaks. You can change any of them later without starting again.',
    tip: 'The free voices and Studio animation cost nothing.',
  },
  {
    id: 'connections',
    section: 'connections',
    targetSelector: '[data-tour-id="tour-nav-connections"]',
    fallbackSelector: '[data-tour-id="tour-nav-connections"]',
    title: '3. Connect your accounts',
    titleHindi: '३. अकाउंट जोड़ें',
    description: 'Add your OpenRouter key for paid models, then connect Facebook and Instagram.',
    tip: 'You can make and download everything before connecting an account.',
  },
  {
    id: 'characters',
    section: 'characters',
    targetSelector: '[data-tour-id="tour-nav-characters"]',
    fallbackSelector: '[data-tour-id="tour-nav-characters"]',
    title: '4. Meet your characters',
    titleHindi: '४. अपने किरदार चुनें',
    description: 'Change their look, personality and voice, or describe a new one in your own words.',
    tip: 'Press Hear it to check a voice before using it.',
  },
  {
    id: 'idea',
    section: 'autopilot',
    targetSelector: '#idea',
    fallbackSelector: '[data-tour-id="tour-nav-autopilot"]',
    title: '5. Describe your idea',
    titleHindi: '५. अपना आइडिया बताइए',
    description: 'Type or speak it the way you would tell a friend, choose characters and products, and press Create.',
    tip: 'Paid pictures and video always show the price first.',
  },
  {
    id: 'approve',
    section: 'autopilot',
    targetSelector: '[data-tour-id="tour-nav-autopilot"]',
    fallbackSelector: '[data-tour-id="tour-nav-autopilot"]',
    title: '6. Check, approve, publish',
    titleHindi: '६. देखिए, मंज़ूरी दीजिए, पब्लिश कीजिए',
    description: 'Open a finished piece, choose where it should go, and publish now or schedule it. Nothing goes out without your approval.',
    tip: 'Ask for a change and tick Remember. The studio follows it in every new piece.',
  },
  {
    id: 'weekly',
    section: 'autopilot',
    targetSelector: '[data-tour-id="tour-nav-autopilot"]',
    fallbackSelector: '[data-tour-id="tour-nav-autopilot"]',
    title: '7. Let it prepare drafts for you',
    titleHindi: '७. हर हफ्ते अपने आप ड्राफ्ट',
    description: 'Turn on Weekly drafts at the bottom of this page. New pieces wait for you on the days you choose.',
    tip: 'Keep this computer and the studio running on those days.',
  },
];

const HINDI_TUTORIAL_SCENES = [
  {
    time: '1',
    title: 'बिज़नेस की जानकारी',
    uiAction: 'My Business खोलें, जानकारी जाँचें और Save दबाएँ',
    zoomNote: 'Phone number, address, areas and offers.',
    script: 'सबसे पहले My Business में अपना सही नंबर, पता, डिलीवरी एरिया और ऑफ़र लिखिए। हर स्क्रिप्ट और हर प्रॉम्प्ट इसी जानकारी से बनता है।',
  },
  {
    time: '2',
    title: 'मॉडल और अकाउंट',
    uiAction: 'AI Models में मॉडल चुनें, Connections में key और Facebook/Instagram जोड़ें',
    zoomNote: 'Price is shown next to every model.',
    script: 'AI Models में चुनिए कि स्क्रिप्ट, तस्वीर, वीडियो और आवाज़ कौन सा मॉडल बनाएगा। फिर Connections में अपने अकाउंट जोड़िए।',
  },
  {
    time: '3',
    title: 'आइडिया से पूरा कंटेंट',
    uiAction: 'Autopilot में आइडिया लिखें या बोलें, किरदार चुनें और Create दबाएँ',
    zoomNote: 'Paid steps always show the cost first.',
    script: 'Autopilot में अपना आइडिया लिखिए या बोलिए, किरदार और सामान चुनिए। रील, पोस्ट, स्टोरी और WhatsApp मैसेज एक साथ तैयार हो जाते हैं। खर्च पहले दिखता है।',
  },
  {
    time: '4',
    title: 'मंज़ूरी और पब्लिश',
    uiAction: 'तैयार पीस खोलें, जगह चुनें, फिर Approve and publish या Schedule दबाएँ',
    zoomNote: 'Nothing is published without approval.',
    script: 'तैयार चीज़ देखिए, ज़रूरत हो तो बदलाव माँगिए, फिर मंज़ूरी दीजिए। आपकी मंज़ूरी के बिना कुछ भी पब्लिश नहीं होता।',
  },
];

const FULL_HINDI_SCRIPT = HINDI_TUTORIAL_SCENES.map((s) => s.script).join(' ');

interface InteractiveGuideTourProps {
  openGuideHub: boolean;
  onCloseGuideHub: () => void;
  onNavigate: (section: PrimaryNavSection) => void;
  onOpenLegacyMp4Guide: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export function InteractiveGuideTour({
  openGuideHub,
  onCloseGuideHub,
  onNavigate,
  onOpenLegacyMp4Guide,
  onToast,
}: InteractiveGuideTourProps) {
  const [hubTab, setHubTab] = useState<'overview' | 'hindi-tutorial'>('overview');
  const [tourActive, setTourActive] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  // Real browser screen recording state (optional live capture for user)
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recorderRef, setRecorderRef] = useState<MediaRecorder | null>(null);

  const currentStep = TOUR_STEPS[stepIdx];

  useEffect(() => {
    if (!tourActive || !currentStep) return;
    onNavigate(currentStep.section);

    const locate = () => {
      const el =
        document.querySelector(currentStep.targetSelector) ||
        document.querySelector(currentStep.fallbackSelector);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => {
          setTargetRect(el.getBoundingClientRect());
        }, 180);
      } else {
        setTargetRect(null);
      }
    };

    const timer = setTimeout(locate, 140);
    window.addEventListener('resize', locate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', locate);
    };
  }, [tourActive, stepIdx, currentStep, onNavigate]);

  const startTour = () => {
    onCloseGuideHub();
    setStepIdx(0);
    setTourActive(true);
  };

  const handleToggleScreenRecord = async () => {
    if (isRecording && recorderRef) {
      recorderRef.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      onToast('Screen capture API is not available in this browser context.', 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: false,
      });
      const chunks: BlobPart[] = [];
      const mr = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm',
      });
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        setIsRecording(false);
        onToast('Tutorial screen capture ready to download (.webm)!');
      };
      mr.start();
      setRecorderRef(mr);
      setIsRecording(true);
      onToast('Recording active — walk through the app and press Stop Recording when done.');
    } catch {
      onToast('Screen capture permission declined or blocked in preview frame.', 'error');
    }
  };

  // Live Interactive DOM Spotlight Overlay
  if (tourActive && currentStep) {
    const pad = 8;
    const tooltipTop = targetRect
      ? targetRect.bottom + 14 + 210 < window.innerHeight
        ? targetRect.bottom + 14
        : Math.max(16, targetRect.top - 220)
      : 100;
    const tooltipLeft = targetRect
      ? Math.max(16, Math.min(window.innerWidth - 360, targetRect.left))
      : Math.max(16, window.innerWidth / 2 - 170);

    return (
      <div className="fixed inset-0 z-[70]">
        {/* Backdrop */}
        <div className="fixed inset-0 bg-black/55" onClick={() => setTourActive(false)} />

        {/* Real Highlight Box */}
        {targetRect && (
          <div
            className="pointer-events-none fixed rounded-xl border-2 border-[#F97316] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] transition-all duration-200"
            style={{
              top: targetRect.top - pad,
              left: targetRect.left - pad,
              width: targetRect.width + pad * 2,
              height: targetRect.height + pad * 2,
            }}
          />
        )}

        {/* Interactive Tooltip Card */}
        <div
          className="fixed z-10 w-[340px] max-w-[calc(100vw-32px)] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/15 dark:bg-[#15171C]"
          style={{ top: tooltipTop, left: tooltipLeft }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-[11px] font-bold text-[#F97316]">
              STEP {stepIdx + 1} OF {TOUR_STEPS.length}
            </span>
            <button
              type="button"
              onClick={() => setTourActive(false)}
              className="text-xs font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              Skip
            </button>
          </div>

          <h4 className="font-display mt-1 text-sm font-bold text-slate-900 dark:text-white">
            {currentStep.title}
          </h4>
          <p className="text-[11px] font-medium text-[#F97316]">{currentStep.titleHindi}</p>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {currentStep.description}
          </p>
          <p className="mt-2 rounded-lg bg-[#F8FAFC] p-2 text-[11px] text-slate-500 dark:bg-[#101114] dark:text-slate-400">
            {currentStep.tip}
          </p>

          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 disabled:opacity-40 dark:border-white/15 dark:text-slate-300"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
              <button
                type="button"
                onClick={() => setStepIdx(0)}
                title="Restart guide"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 dark:border-white/15"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {stepIdx < TOUR_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => i + 1)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#F97316] px-3.5 text-xs font-bold text-white hover:bg-orange-600"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTourActive(false)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Finish Guide
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!openGuideHub) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/15 dark:bg-[#15171C]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F97316] text-white">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                How to Use Balaji Marketing Studio
              </h2>
              <p className="text-xs text-slate-500">
                Interactive live tour, 1–2 min Hindi tutorial script & full walkthrough MP4
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseGuideHub}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sub Tabs */}
        <div className="flex gap-2 border-b border-slate-200 px-5 py-2.5 dark:border-white/10">
          <button
            type="button"
            onClick={() => setHubTab('overview')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              hubTab === 'overview'
                ? 'bg-[#F97316] text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
            }`}
          >
            Interactive Walkthrough
          </button>
          <button
            type="button"
            onClick={() => setHubTab('hindi-tutorial')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              hubTab === 'hindi-tutorial'
                ? 'bg-[#F97316] text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
            }`}
          >
            1–2 Min Hindi Tutorial Support
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {hubTab === 'overview' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-orange-200 bg-orange-50/70 p-4 dark:border-orange-500/30 dark:bg-orange-500/10">
                <div className="max-w-md space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Start Interactive Spotlight Tour
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Walks you step-by-step across the real live buttons for creating posters, reels, checking costs, saving, approving & publishing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startTour}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#F97316] px-4 text-xs font-bold text-white shadow-sm hover:bg-orange-600"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Start Live Tour (7 Steps)
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {TOUR_STEPS.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onCloseGuideHub();
                      setStepIdx(idx);
                      setTourActive(true);
                    }}
                    className="rounded-xl border border-slate-200 p-3.5 text-left hover:border-[#F97316] dark:border-white/10"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{st.title}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{st.description}</p>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <Film className="h-5 w-5 text-[#F97316]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Full 12-Chapter HD MP4 Video Guide
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Complete narrated deep-dive video explaining every specialist feature.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onCloseGuideHub();
                    onOpenLegacyMp4Guide();
                  }}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                >
                  Open MP4 Guide
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              {/* Screen Capture Helper for Real Clean Live Footage */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/10 dark:bg-[#101114]">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Live Screen Tutorial Recorder (.webm)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Record genuine live footage of your Balaji Studio walkthrough while reading the Hindi script below.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleScreenRecord}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold text-white ${
                      isRecording ? 'bg-red-600 hover:bg-red-700' : 'bg-[#F97316] hover:bg-orange-600'
                    }`}
                  >
                    {isRecording ? <PauseCircle className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                    {isRecording ? 'Stop Recording' : 'Record Screen'}
                  </button>
                  {recordedUrl && (
                    <a
                      href={recordedUrl}
                      download="balaji-hindi-tutorial-capture.webm"
                      className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                    >
                      Download Video
                    </a>
                  )}
                </div>
              </div>

              {/* Concise 90–120s Hindi Narration Script */}
              <div className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Complete Hindi Narration Script (~1 min 40 sec)
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(FULL_HINDI_SCRIPT);
                      onToast('Hindi script copied to clipboard.');
                    }}
                    className="text-xs font-semibold text-[#F97316] hover:underline"
                  >
                    Copy Hindi Script
                  </button>
                </div>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {FULL_HINDI_SCRIPT}
                </p>
              </div>

              {/* Timed Storyboard + Suggested Zooms */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                  Scene-by-Scene Video Production Checklist
                </p>
                {HINDI_TUTORIAL_SCENES.map((sc, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-white/10"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{sc.title}</span>
                      <span className="font-mono text-[11px] font-semibold text-[#F97316]">{sc.time}</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{sc.script}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      <strong>UI Click:</strong> {sc.uiAction} · <strong>Zoom:</strong> {sc.zoomNote}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
