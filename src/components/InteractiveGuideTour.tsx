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
    id: 'step-create-format',
    section: 'create-ad',
    targetSelector: '[data-tour-id="tour-format-grid"]',
    fallbackSelector: '[data-tour-id="tour-nav-create"]',
    title: '1. Choose Ad Format (Poster or Realistic AI Reel)',
    titleHindi: '१. विज्ञापन का प्रकार चुनें',
    description:
      'Pick Poster / Image Ad for storefront promos or Realistic AI Reel for vertical 9:16 Hindi/Hinglish commercials.',
    tip: 'Click "Realistic AI Reel" anytime you want a 15–24 second video advertisement.',
  },
  {
    id: 'step-idea-mode',
    section: 'create-ad',
    targetSelector: '[data-tour-id="tour-idea-input"]',
    fallbackSelector: '[data-tour-id="tour-format-grid"]',
    title: '2. Type Your Campaign Idea & Pick Quality Mode',
    titleHindi: '२. अपना आइडिया लिखें',
    description:
      'Simply describe what you want to promote in Hindi, Hinglish, or English. AI Creative Director automatically chooses layout, fonts, script & style.',
    tip: 'Use Balanced mode by default, or switch to Economy for minimum cost.',
  },
  {
    id: 'step-cost-check',
    section: 'create-ad',
    targetSelector: '[data-tour-id="tour-generate-btn"]',
    fallbackSelector: '[data-tour-id="tour-nav-create"]',
    title: '3. Check Estimated Generation Cost Before Paying',
    titleHindi: '३. जनरेशन से पहले खर्च देखें',
    description:
      'Clicking "Generate Advertisement" first creates a complete AI Creative Director storyboard and exact ₹ cost estimate at zero paid image/video spend.',
    tip: 'You can test 1 scene first ("Generate One Test Scene") or make a ₹0 branded layout!',
  },
  {
    id: 'step-preview-save',
    section: 'creations',
    targetSelector: '[data-tour-id="tour-creations-grid"]',
    fallbackSelector: '[data-tour-id="tour-nav-creations"]',
    title: '4. Find, Preview, Edit & Save Your Creations',
    titleHindi: '४. सभी सेव किए गए विज्ञापन देखें',
    description:
      'My Creations stores all posters, stories, carousels, reels, and drafts in one clean gallery.',
    tip: 'Click any creation card to Preview, Edit layers, Download PNG/MP4, Duplicate, or Approve.',
  },
  {
    id: 'step-search-creations',
    section: 'creations',
    targetSelector: '[data-tour-id="tour-creations-search"]',
    fallbackSelector: '[data-tour-id="tour-nav-creations"]',
    title: '5. Search Saved Ads Instantly',
    titleHindi: '५. पुराना विज्ञापन तुरंत खोजें',
    description:
      'Use search and format filters above the gallery to quickly pull up past posters, festival ads, or product shoots.',
    tip: 'Technical model info stays hidden cleanly inside "Advanced Information".',
  },
  {
    id: 'step-approve-publish',
    section: 'publish',
    targetSelector: '[data-tour-id="tour-publish-workflow"]',
    fallbackSelector: '[data-tour-id="tour-nav-publish"]',
    title: '6. Approve, Schedule & Publish to Instagram or Facebook',
    titleHindi: '६. अप्रूव करें और सोशल मीडिया पर पब्लिश करें',
    description:
      'Select any creation, verify caption and CTA, approve the exact version, and click Publish Now or Schedule Post.',
    tip: 'Nothing is ever published without explicit owner approval.',
  },
  {
    id: 'step-settings-hub',
    section: 'settings',
    targetSelector: '[data-tour-id="tour-settings-tabs"]',
    fallbackSelector: '[data-tour-id="tour-nav-settings"]',
    title: '7. Manage Store Info, Budget & Advanced Tools in Settings',
    titleHindi: '७. बिज़नेस सेटिंग्स और बजट कंट्रोल',
    description:
      'Update Balaji store contact/colors, monitor monthly budget caps, connect Meta/Supabase, or open full manual editors anytime.',
    tip: 'You can restart this guide anytime from the "How to Use" button at the top.',
  },
];

const HINDI_TUTORIAL_SCENES = [
  {
    time: '0:00 – 0:15',
    title: 'परिचय — 4 आसान सेक्शन',
    uiAction: 'Side bar में Create Ad, My Creations, Publish और Settings दिखाएं',
    zoomNote: 'Zoom gently on the 4-item navigation menu.',
    script:
      'नमस्ते! Balaji AI Marketing Studio में आपका स्वागत है। अब पूरा स्टूडियो सिर्फ 4 आसान सेक्शन में है — Create Ad, My Creations, Publish और Settings।',
  },
  {
    time: '0:15 – 0:45',
    title: 'विज्ञापन और रील बनाना',
    uiAction: 'Create Ad में Poster या Realistic AI Reel चुनें, हिंदी आइडिया टाइप करें और Generate Advertisement दबाएं',
    zoomNote: 'Highlight campaign idea box & Balanced mode selector.',
    script:
      'नया पोस्टर या 20 सेकंड की हिंदी रील बनाने के लिए बस Create Ad पर जाएं, अपना आइडिया लिखें और Generate Advertisement पर क्लिक करें। AI खुद ही स्क्रिप्ट, डिज़ाइन स्टाइल, फ़ॉन्ट और ब्रांडिंग तैयार कर देता है।',
  },
  {
    time: '0:45 – 1:10',
    title: 'खर्च नियंत्रण और टेस्ट सीन',
    uiAction: 'Cost Estimate बॉक्स, Generate One Test Scene और Preview/Edit बटन दिखाएं',
    zoomNote: 'Zoom onto "Estimated generation cost: ₹XX" & consent checkbox.',
    script:
      'किसी भी पेड AI इमेज या वीडियो से पहले आपको साफ अनुमानित खर्च दिखता है। आप चाहें तो पहले सिर्फ एक टेस्ट सीन बनाकर देख सकते हैं या ₹0 में इंस्टेंट ब्रांडेड लेआउट बना सकते हैं।',
  },
  {
    time: '1:10 – 1:35',
    title: 'सेव, एडिट और पब्लिश वर्कफ़्लो',
    uiAction: 'My Creations खोलें, एक क्रिएशन चुनकर Approve & Publish पेज पर शेड्यूल करें',
    zoomNote: 'Highlight Approve Exact Version & Schedule button.',
    script:
      'आपके सभी पोस्टर और वीडियो My Creations में सेव रहते हैं। यहाँ से आप प्रीव्यू, एडिट, डाउनलोड या डुप्लीकेट कर सकते हैं। पब्लिश करने से पहले ओनर अप्रूवल ज़रूरी है — फिर एक क्लिक में Instagram या Facebook पर शेड्यूल करें।',
  },
];

const FULL_HINDI_SCRIPT =
  'नमस्ते! Balaji AI Marketing Studio में आपका स्वागत है। अब मार्केटिंग करना बेहद आसान है — पूरे ऐप में सिर्फ 4 मुख्य हिस्से हैं: Create Ad, My Creations, Publish और Settings। ' +
  'सबसे पहले Create Ad में जाएं। यहाँ आप Poster, Realistic AI Reel, Product Ad, Story या Carousel चुन सकते हैं। बस अपना आइडिया लिखें — जैसे "बालाजी किराना होम डिलीवरी के लिए 20 सेकंड का हिंदी विज्ञापन"। ' +
  'Generate Advertisement दबाते ही हमारा AI Creative Director पूरी स्क्रिप्ट, स्टाइल और सीन प्लान तैयार करता है और पहले ही अनुमानित खर्च (₹) दिखाता है। आपकी मंज़ूरी के बिना कोई पेड चार्ज नहीं कटता — आप एक टेस्ट सीन भी आज़मा सकते हैं। ' +
  'तैयार होने के बाद आप एड को Preview, Edit, Save या Approve कर सकते हैं। आपके सारे प्रोजेक्ट My Creations में सुरक्षित रहते हैं। ' +
  'आखिर में Publish टैब में जाकर क्रिएशन चुनें, कैप्शन जांचें, और Instagram या Facebook पर तुरंत पब्लिश या शेड्यूल करें। धन्यवाद!';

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
