import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BOOK_CHARACTERS,
  getCrimeAndPunishmentBook,
  toArabicNumerals,
  type BookPage,
} from '../../data/crimeAndPunishmentAr';

interface BookReaderModalProps {
  onClose: () => void;
}

const BOOKMARK_STORAGE_KEY = 'motohorizon_crime_punishment_page_v1';

/** Synthesizes a gentle realistic paper-turn whisper using Web Audio filtered noise */
function playPaperTurnSound(audioCtxRef: React.MutableRefObject<AudioContext | null>): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const duration = 0.24;
    const sampleRate = ctx.sampleRate;
    const frameCount = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < frameCount; i++) {
      const t = i / frameCount;
      // Soft rustle envelope: gentle attack, paper swoosh peak, crisp settle
      const env = Math.sin(Math.PI * t) * Math.pow(1 - t * 0.45, 1.3);
      data[i] = (Math.random() * 2 - 1) * env * 0.35;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2600, ctx.currentTime + duration * 0.55);
    filter.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + duration);
    filter.Q.value = 1.25;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  } catch {
    // Ignore audio errors when device restricts Web Audio
  }
}

interface PageSurfaceProps {
  page: BookPage | null;
  side: 'right' | 'left' | 'single';
  nightPaper: boolean;
  fontSizeStep: number;
  totalPages: number;
}

const PageSurface: React.FC<PageSurfaceProps> = ({
  page,
  side,
  nightPaper,
  fontSizeStep,
  totalPages,
}) => {
  const proseSizeClass =
    fontSizeStep === 0
      ? 'text-[14px] sm:text-[15.5px] leading-[1.92]'
      : fontSizeStep === 1
        ? 'text-[15.5px] sm:text-[17.5px] leading-[1.95]'
        : 'text-[17px] sm:text-[19.5px] leading-[1.98]';

  const inkPrimary = nightPaper ? 'text-[#ebe0cc]' : 'text-[#1c1917]';
  const inkSecondary = nightPaper ? 'text-[#b8a992]' : 'text-[#57534e]';
  const inkMuted = nightPaper ? 'text-[#8c7e6a]' : 'text-[#78716c]';
  const accentCrimson = nightPaper ? 'text-[#e05a5a]' : 'text-[#9b1b26]';
  const hairline = nightPaper ? 'border-[#3a3228]' : 'border-[#d6c9b2]';

  // Spine inner shadow creates deep physical curvature toward the center crease
  const spineShadowStyle: React.CSSProperties =
    side === 'right'
      ? {
          boxShadow: nightPaper
            ? 'inset 26px 0 36px -14px rgba(0,0,0,0.68)'
            : 'inset 26px 0 34px -16px rgba(58,38,16,0.28)',
        }
      : side === 'left'
        ? {
            boxShadow: nightPaper
              ? 'inset -26px 0 36px -14px rgba(0,0,0,0.68)'
              : 'inset -26px 0 34px -16px rgba(58,38,16,0.28)',
          }
        : {
            boxShadow: nightPaper
              ? 'inset -22px 0 28px -14px rgba(0,0,0,0.65)'
              : 'inset -22px 0 28px -16px rgba(58,38,16,0.25)',
          };

  return (
    <div
      dir="rtl"
      style={spineShadowStyle}
      className={`relative w-full h-full flex flex-col justify-between px-5 sm:px-8 md:px-10 py-4 sm:py-6 overflow-hidden select-text font-arabic-book ${
        nightPaper ? 'paper-grain-night' : 'paper-grain-light'
      } ${inkPrimary}`}
    >
      {/* Subtle archival decorative border frame on title & part opener pages */}
      {page && (page.kind === 'title' || page.kind === 'part_opener' || page.kind === 'colophon') && (
        <div
          className={`pointer-events-none absolute inset-3.5 sm:inset-5 border ${hairline} opacity-75`}
        />
      )}

      {/* Running Header (Book Title on Right Page, Part/Chapter on Left Page) */}
      <div
        className={`flex items-center justify-between text-[11px] sm:text-xs ${inkMuted} border-b ${hairline} pb-1.5 shrink-0`}
      >
        <span className="truncate">
          {page
            ? side === 'right'
              ? 'الجريمة والعِقاب — فيودور دوستويفسكي'
              : page.partLabel
            : ''}
        </span>
        <span className="truncate opacity-80">
          {page?.chapterLabel ?? (page ? page.partLabel : '')}
        </span>
      </div>

      {/* Main Page Content */}
      <div className="flex-1 flex flex-col justify-center overflow-y-auto py-2 sm:py-3 scrollbar-none">
        {!page && (
          <div className={`text-center text-sm italic ${inkMuted}`}>— نهاية الكتاب —</div>
        )}

        {page?.kind === 'title' && (
          <div className="flex flex-col items-center justify-center text-center px-2 py-2">
            <p className={`text-[11px] tracking-[0.28em] uppercase font-sans ${inkMuted}`}>
              CRIME AND PUNISHMENT · 1866
            </p>
            <div className={`w-16 h-px my-3 ${nightPaper ? 'bg-[#5a4a38]' : 'bg-[#c5b393]'}`} />
            <h1 className={`text-3xl sm:text-4xl md:text-5xl font-bold leading-snug ${accentCrimson}`}>
              الجريمة والعِقاب
            </h1>
            <p className={`text-lg sm:text-2xl font-bold mt-2 ${inkPrimary}`}>
              فيودور ميخايلوفيتش دوستويفسكي
            </p>
            <p className={`text-xs sm:text-sm mt-1 ${inkSecondary}`}>
              رواية في ستّة أجزاء وخاتمة
            </p>
            <div className={`my-4 text-base ${accentCrimson}`}>✦ &nbsp; ❦ &nbsp; ✦</div>
            <div className={`space-y-2.5 max-w-md ${proseSizeClass} ${inkSecondary}`}>
              {page.paragraphs.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
          </div>
        )}

        {page?.kind === 'characters' && (
          <div className="flex flex-col justify-start h-full">
            <div className="text-center mb-2.5">
              <h2 className={`text-xl sm:text-2xl font-bold ${accentCrimson}`}>شخصيات الرواية</h2>
              <div className={`w-20 h-px mx-auto mt-1.5 ${nightPaper ? 'bg-[#4a3e30]' : 'bg-[#cbbba0]'}`} />
            </div>
            <dl className="space-y-1.5 sm:space-y-2 text-[12.5px] sm:text-[13.5px] leading-[1.6]">
              {BOOK_CHARACTERS.map((char) => (
                <div key={char.name} className={`pb-1.5 border-b ${hairline} last:border-b-0`}>
                  <dt className={`font-bold ${inkPrimary}`}>{char.name}</dt>
                  <dd className={`${inkSecondary} text-[12px] sm:text-[13px]`}>{char.role}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {page?.kind === 'part_opener' && (
          <div className="flex flex-col items-center justify-center text-center px-3 py-4">
            <span className={`text-xs tracking-widest ${inkMuted}`}>فيودور دوستويفسكي</span>
            <div className={`my-3 text-lg ${accentCrimson}`}>❦</div>
            <h2 className={`text-3xl sm:text-4xl font-bold ${accentCrimson}`}>{page.partLabel}</h2>
            {page.partSubtitle && (
              <p className={`text-lg sm:text-xl font-bold mt-2.5 ${inkPrimary}`}>
                {page.partSubtitle}
              </p>
            )}
            <div className={`w-24 h-px my-5 ${nightPaper ? 'bg-[#5a4a38]' : 'bg-[#c5b393]'}`} />
            {page.epigraph && (
              <blockquote
                className={`max-w-sm text-base sm:text-lg italic leading-[1.9] ${inkSecondary}`}
              >
                {page.epigraph}
              </blockquote>
            )}
          </div>
        )}

        {page?.kind === 'content' && (
          <div className="flex flex-col justify-start h-full">
            {page.isChapterStart && (
              <div className="text-center mb-3 sm:mb-4">
                <span className={`text-xs sm:text-sm font-bold tracking-wide ${accentCrimson}`}>
                  {page.chapterLabel}
                </span>
                {page.chapterTitle && (
                  <h3 className={`text-lg sm:text-xl md:text-2xl font-bold mt-0.5 ${inkPrimary}`}>
                    {page.chapterTitle}
                  </h3>
                )}
                <div className="flex items-center justify-center gap-2 mt-1.5 opacity-60">
                  <span className={`w-10 h-px ${nightPaper ? 'bg-[#6b5a45]' : 'bg-[#b7a282]'}`} />
                  <span className={`text-[11px] ${accentCrimson}`}>❖</span>
                  <span className={`w-10 h-px ${nightPaper ? 'bg-[#6b5a45]' : 'bg-[#b7a282]'}`} />
                </div>
              </div>
            )}

            <div className={`space-y-3 sm:space-y-3.5 text-justify ${proseSizeClass}`}>
              {page.paragraphs.map((para, idx) => (
                <p key={idx} className="indent-5 sm:indent-6">
                  {para}
                </p>
              ))}
            </div>
          </div>
        )}

        {page?.kind === 'colophon' && (
          <div className="flex flex-col items-center justify-center text-center px-3 py-4">
            <div className={`text-2xl mb-3 ${accentCrimson}`}>✦</div>
            <h2 className={`text-2xl sm:text-3xl font-bold ${accentCrimson}`}>تمّت الرواية</h2>
            <div className={`w-20 h-px my-4 ${nightPaper ? 'bg-[#5a4a38]' : 'bg-[#c5b393]'}`} />
            <div className={`space-y-3 max-w-md ${proseSizeClass} ${inkSecondary}`}>
              {page.paragraphs.map((para, idx) => (
                <p key={idx} className={idx === 0 ? 'italic font-bold' : ''}>
                  {para}
                </p>
              ))}
            </div>
            <p className={`mt-6 text-xs ${inkMuted}`}>
              بطرسبرغ — سيبيريا · ١٨٦٦م
            </p>
          </div>
        )}
      </div>

      {/* Running Footer with Eastern Arabic Page Number */}
      <div
        className={`flex items-center justify-between text-[11px] sm:text-xs ${inkMuted} pt-1.5 border-t ${hairline} shrink-0`}
      >
        <span className="opacity-70">{page ? toArabicNumerals(page.printedNumber) : ''}</span>
        <span className="text-[10px] opacity-55">
          {page
            ? `${toArabicNumerals(page.printedNumber)} / ${toArabicNumerals(totalPages)}`
            : ''}
        </span>
      </div>
    </div>
  );
};

export const BookReaderModal: React.FC<BookReaderModalProps> = ({ onClose }) => {
  const book = useMemo(() => getCrimeAndPunishmentBook(), []);
  const totalPages = book.pages.length;

  const [isSinglePage, setIsSinglePage] = useState<boolean>(() => window.innerWidth < 740);
  const [viewStage, setViewStage] = useState<'cover' | 'opening' | 'open'>('cover');
  const [pageIndex, setPageIndex] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem(BOOKMARK_STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= 0 && saved < book.pages.length) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 0;
  });

  const [turningDir, setTurningDir] = useState<'forward' | 'backward' | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const [nightPaper, setNightPaper] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [fontSizeStep, setFontSizeStep] = useState<number>(1); // 0 = sm, 1 = md, 2 = lg

  const audioCtxRef = useRef<AudioContext | null>(null);
  const turnTimerRef = useRef<number>(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Keep layout synced on phone rotation / window resize
  useEffect(() => {
    const handleResize = () => {
      const nextSingle = window.innerWidth < 740;
      setIsSinglePage(nextSingle);
      if (!nextSingle) {
        setPageIndex((prev) => (prev % 2 === 1 ? prev - 1 : prev));
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Align spread index to even page on desktop two-page view
  const activeIndex = isSinglePage ? pageIndex : pageIndex - (pageIndex % 2);

  // Persist reading bookmark automatically
  useEffect(() => {
    try {
      window.localStorage.setItem(BOOKMARK_STORAGE_KEY, String(activeIndex));
    } catch {
      // ignore storage quota errors
    }
  }, [activeIndex]);

  useEffect(() => {
    return () => {
      window.clearTimeout(turnTimerRef.current);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  const stepSize = isSinglePage ? 1 : 2;
  const canGoNext = activeIndex + stepSize < totalPages;
  const canGoPrev = activeIndex > 0;

  const triggerOpenCover = useCallback(
    (startFromBeginning = false) => {
      if (viewStage !== 'cover') return;
      if (startFromBeginning) {
        setPageIndex(0);
      }
      if (soundEnabled) playPaperTurnSound(audioCtxRef);
      setViewStage('opening');
      window.clearTimeout(turnTimerRef.current);
      turnTimerRef.current = window.setTimeout(() => {
        setViewStage('open');
      }, 740);
    },
    [viewStage, soundEnabled],
  );

  const turnNext = useCallback(() => {
    if (viewStage === 'cover') {
      triggerOpenCover(false);
      return;
    }
    if (viewStage !== 'open' || turningDir || !canGoNext) return;
    if (soundEnabled) playPaperTurnSound(audioCtxRef);
    setTurningDir('forward');
    window.clearTimeout(turnTimerRef.current);
    turnTimerRef.current = window.setTimeout(() => {
      setPageIndex((prev) => {
        const base = isSinglePage ? prev : prev - (prev % 2);
        return Math.min(totalPages - 1, base + stepSize);
      });
      setTurningDir(null);
    }, isSinglePage ? 560 : 660);
  }, [viewStage, turningDir, canGoNext, soundEnabled, isSinglePage, totalPages, stepSize, triggerOpenCover]);

  const turnPrev = useCallback(() => {
    if (viewStage !== 'open' || turningDir) return;
    if (!canGoPrev) {
      // Flip back to the closed hardcover when pressing previous on page 1
      if (soundEnabled) playPaperTurnSound(audioCtxRef);
      setViewStage('cover');
      return;
    }
    if (soundEnabled) playPaperTurnSound(audioCtxRef);
    setTurningDir('backward');
    window.clearTimeout(turnTimerRef.current);
    turnTimerRef.current = window.setTimeout(() => {
      setPageIndex((prev) => {
        const base = isSinglePage ? prev : prev - (prev % 2);
        return Math.max(0, base - stepSize);
      });
      setTurningDir(null);
    }, isSinglePage ? 560 : 660);
  }, [viewStage, turningDir, canGoPrev, soundEnabled, isSinglePage, stepSize]);

  const jumpToPage = useCallback(
    (targetIdx: number) => {
      window.clearTimeout(turnTimerRef.current);
      setTurningDir(null);
      const clamped = Math.max(0, Math.min(totalPages - 1, targetIdx));
      setPageIndex(isSinglePage ? clamped : clamped - (clamped % 2));
      setViewStage('open');
      setTocOpen(false);
      if (soundEnabled) playPaperTurnSound(audioCtxRef);
    },
    [isSinglePage, totalPages, soundEnabled],
  );

  // Keyboard navigation (RTL natural: ArrowLeft = Next page, ArrowRight = Previous page)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tocOpen) {
          setTocOpen(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft' || e.key === ' ') {
        e.preventDefault();
        turnNext();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        turnPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tocOpen, onClose, turnNext, turnPrev]);

  // Touch swipe support for effortless natural page turning on phones
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    // In Arabic RTL book: dragging finger left-to-right flips left page over to right (Next Page)
    if (dx > 0) {
      turnNext();
    } else {
      turnPrev();
    }
  };

  const currentRightPage = book.pages[activeIndex] ?? null;
  const currentLeftPage = !isSinglePage ? book.pages[activeIndex + 1] ?? null : null;

  // Pages revealed underneath & on back of turning leaf during 3D spread flip
  const nextRightPage = book.pages[activeIndex + 2] ?? null;
  const nextLeftPage = book.pages[activeIndex + 3] ?? null;
  const prevRightPage = activeIndex >= 2 ? book.pages[activeIndex - 2] ?? null : null;
  const prevLeftPage = activeIndex >= 2 ? book.pages[activeIndex - 1] ?? null : null;

  // Single-page mobile flip target
  const singleUnderlyingPage =
    turningDir === 'forward'
      ? book.pages[activeIndex + 1] ?? null
      : turningDir === 'backward'
        ? book.pages[Math.max(0, activeIndex - 1)] ?? null
        : currentRightPage;

  const progressRatio = Math.min(1, (activeIndex + (isSinglePage ? 1 : 2)) / totalPages);
  const currentPartLabel = currentRightPage?.partLabel ?? 'الجريمة والعِقاب';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#080605]/86 backdrop-blur-md select-none overflow-hidden"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Clean Minimal Editorial Toolbar */}
      <header
        dir="rtl"
        className="relative z-30 flex items-center justify-between gap-2 px-3 sm:px-6 py-2.5 sm:py-3 border-b border-white/10 bg-[#0d0a09]/90 pt-[max(0.6rem,env(safe-area-inset-top))]"
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-amber-100 text-xs sm:text-sm font-arabic-book transition-colors cursor-pointer shrink-0"
          >
            <List className="w-4 h-4 text-amber-300" />
            <span>الفهرس</span>
          </button>

          {viewStage === 'open' && (
            <button
              type="button"
              onClick={() => setViewStage('cover')}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-stone-200 text-xs font-arabic-book transition-colors cursor-pointer shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5 text-red-400" />
              <span>الغلاف</span>
            </button>
          )}

          <div className="hidden md:flex items-center gap-2 min-w-0 text-xs text-stone-300 font-arabic-book">
            <span className="text-red-400 font-bold">الجريمة والعِقاب</span>
            <span className="text-stone-600">·</span>
            <span className="truncate text-stone-300">{currentPartLabel}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Font size adjuster */}
          <div className="flex items-center rounded-lg bg-white/6 border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setFontSizeStep((s) => Math.max(0, s - 1))}
              disabled={fontSizeStep === 0}
              title="تصغير الخط"
              className="px-2 py-1 text-xs text-stone-200 hover:bg-white/10 disabled:opacity-35 font-arabic-book cursor-pointer"
            >
              أ-
            </button>
            <span className="w-px h-3.5 bg-white/12" />
            <button
              type="button"
              onClick={() => setFontSizeStep((s) => Math.min(2, s + 1))}
              disabled={fontSizeStep === 2}
              title="تكبير الخط"
              className="px-2 py-1 text-xs text-stone-200 hover:bg-white/10 disabled:opacity-35 font-arabic-book cursor-pointer"
            >
              أ+
            </button>
          </div>

          {/* Warm Parchment / Night Reading Toggle */}
          <button
            type="button"
            onClick={() => setNightPaper((n) => !n)}
            title={nightPaper ? 'وضع الورق الكلاسيكي' : 'وضع القراءة الليلية'}
            className="h-8 w-8 rounded-lg bg-white/6 hover:bg-white/14 border border-white/10 text-amber-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            {nightPaper ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Paper Sound Toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'كتم صوت تقليب الصفحات' : 'تفعيل صوت تقليب الصفحات'}
            className="h-8 w-8 rounded-lg bg-white/6 hover:bg-white/14 border border-white/10 text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Return to Mostaganem */}
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-red-900/75 hover:bg-red-800/85 border border-red-400/35 text-white text-xs sm:text-sm font-arabic-book transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">إغلاق الكتاب</span>
          </button>
        </div>
      </header>

      {/* Main Physical 3D Book Stage */}
      <div
        className="relative flex-1 flex items-center justify-center p-3 sm:p-6 md:p-8 overflow-hidden book-scene"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* ================= STAGE 1 & 2: CLOSED HARDCOVER + 3D OPENING SWING ================= */}
        {(viewStage === 'cover' || viewStage === 'opening') && (
          <div className="relative flex flex-col items-center justify-center gap-4">
            <div
              onClick={() => triggerOpenCover(false)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') triggerOpenCover(false);
              }}
              className="relative book-3d-stage cursor-pointer group"
              style={{
                width: 'min(340px, 76vw, calc(66dvh * 0.69))',
                height: 'min(490px, 66dvh, calc(76vw / 0.69))',
              }}
            >
              {/* Stacked paper thickness peeking along the left open edge of the closed Arabic book */}
              <div
                className="absolute inset-y-[5px] -left-[12px] w-[14px] rounded-l-[3px] border-y border-l border-[#bfa983]"
                style={{
                  background:
                    'repeating-linear-gradient(90deg, #ede2cb 0px, #ede2cb 1px, #d7c7a8 1px, #d7c7a8 2.5px)',
                  boxShadow: '-6px 10px 26px rgba(0,0,0,0.65)',
                }}
              />

              {/* Back Hardcover Board + Revealed First Title Page underneath the swinging cover */}
              <div className="absolute inset-0 rounded-l-[5px] rounded-r-[10px] overflow-hidden shadow-[0_28px_70px_rgba(0,0,0,0.8)] border border-[#2a221d]">
                <PageSurface
                  page={book.pages[activeIndex] ?? book.pages[0]}
                  side="single"
                  nightPaper={nightPaper}
                  fontSizeStep={fontSizeStep}
                  totalPages={totalPages}
                />
              </div>

              {/* Crimson Silk Bookmark Ribbon peeking below the closed book */}
              <div
                className="pointer-events-none absolute -bottom-6 left-1/3 w-4 h-8 bg-gradient-to-b from-[#8f1822] to-[#5e0e15] shadow-md"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)' }}
              />

              {/* Swinging Front Hardcover Jacket (hinged on RIGHT spine like a genuine Arabic hardcover) */}
              <div
                className={`absolute inset-0 book-leaf rounded-l-[5px] rounded-r-[10px] ${
                  viewStage === 'opening' ? 'animate-rtl-cover-open' : ''
                }`}
                style={{
                  transformOrigin: 'right center',
                }}
              >
                {/* Front Face: User's Exact Dostoevsky Cover Image */}
                <div className="book-leaf-face absolute inset-0 rounded-l-[5px] rounded-r-[10px] overflow-hidden bg-[#101012] border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.75)] transition-transform duration-300 group-hover:scale-[1.015]">
                  <img
                    src="/assets/aistudio/image_bee59f14.png"
                    alt="الجريمة والعقاب — دوستويفسكي"
                    className="w-full h-full object-cover"
                  />
                  {/* Realistic hardcover right-spine crease & specular paper sheen */}
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(270deg, rgba(0,0,0,0.62) 0%, rgba(255,255,255,0.12) 4%, rgba(0,0,0,0.28) 6.5%, transparent 12%, transparent 94%, rgba(255,255,255,0.06) 100%)',
                    }}
                  />
                </div>

                {/* Inner Endpaper Back Face of the Hardcover */}
                <div
                  className="book-leaf-back absolute inset-0 rounded-r-[5px] rounded-l-[10px] border border-[#352a22]"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 30%, #2a221c, #181310 85%)',
                  }}
                />
              </div>
            </div>

            {/* Clean Opening Action Strip */}
            <div dir="rtl" className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => triggerOpenCover(false)}
                className="px-6 py-2.5 rounded-lg bg-[#9b1b26] hover:bg-[#b5222f] border border-red-300/30 text-amber-50 text-sm sm:text-base font-bold font-arabic-book shadow-xl transition-colors cursor-pointer"
              >
                {activeIndex > 0
                  ? `متابعة القراءة (صفحة ${toArabicNumerals(activeIndex + 1)})`
                  : 'افتح الكتاب وابدأ القراءة'}
              </button>
              {activeIndex > 0 && (
                <button
                  type="button"
                  onClick={() => triggerOpenCover(true)}
                  className="px-4 py-2.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-stone-200 text-xs sm:text-sm font-arabic-book transition-colors cursor-pointer"
                >
                  من الصفحة الأولى
                </button>
              )}
            </div>
          </div>
        )}

        {/* ================= STAGE 3: OPEN PHYSICAL BOOK WITH 3D PAGE TURNS ================= */}
        {viewStage === 'open' && !isSinglePage && (
          <div
            className="relative book-3d-stage"
            style={{
              width: 'min(980px, 92vw)',
              height: 'min(640px, 76dvh)',
            }}
          >
            {/* Outer Hardcover Leather Backing Boards framing the open pages */}
            <div
              className="absolute -inset-x-3 -inset-y-2.5 rounded-[12px] shadow-[0_32px_90px_rgba(0,0,0,0.85)] border border-[#3a2d24]"
              style={{
                background:
                  'linear-gradient(90deg, #171210 0%, #241c17 48%, #0d0908 50%, #241c17 52%, #171210 100%)',
              }}
            />

            {/* Left Page-Block Thickness Stack (unread pages remaining in Arabic RTL book) */}
            <div
              className="pointer-events-none absolute top-[3px] bottom-[3px] -left-[9px] w-[10px] rounded-l-[2px]"
              style={{
                background: nightPaper
                  ? 'repeating-linear-gradient(90deg, #2d2620 0px, #2d2620 1px, #1d1814 1px, #1d1814 2.5px)'
                  : 'repeating-linear-gradient(90deg, #efe4ce 0px, #efe4ce 1px, #d4c3a3 1px, #d4c3a3 2.5px)',
              }}
            />

            {/* Right Page-Block Thickness Stack (pages already read in Arabic RTL book) */}
            <div
              className="pointer-events-none absolute top-[3px] bottom-[3px] -right-[9px] w-[10px] rounded-r-[2px]"
              style={{
                background: nightPaper
                  ? 'repeating-linear-gradient(90deg, #2d2620 0px, #2d2620 1px, #1d1814 1px, #1d1814 2.5px)'
                  : 'repeating-linear-gradient(90deg, #efe4ce 0px, #efe4ce 1px, #d4c3a3 1px, #d4c3a3 2.5px)',
              }}
            />

            {/* Static Base Two-Page Spread (Left half = even page, Right half = odd page) */}
            <div className="relative w-full h-full grid grid-cols-2 rounded-[4px] overflow-hidden">
              {/* LEFT PAGE SLOT (Next page in Arabic RTL; reveals nextLeftPage underneath while turning forward!) */}
              <div
                onClick={turnNext}
                title={canGoNext ? 'الصفحة التالية' : undefined}
                className={`relative w-full h-full ${canGoNext ? 'cursor-pointer' : ''}`}
              >
                <PageSurface
                  page={turningDir === 'forward' ? nextLeftPage : currentLeftPage}
                  side="left"
                  nightPaper={nightPaper}
                  fontSizeStep={fontSizeStep}
                  totalPages={totalPages}
                />
                {/* Subtle outer-corner dog-ear hover hint for forward turn */}
                {canGoNext && !turningDir && (
                  <div className="pointer-events-none absolute bottom-0 left-0 w-10 h-10 bg-gradient-to-tr from-black/10 to-transparent opacity-60" />
                )}
              </div>

              {/* RIGHT PAGE SLOT (Current odd page in Arabic RTL; reveals prevRightPage underneath while turning backward!) */}
              <div
                onClick={turnPrev}
                title="الصفحة السابقة"
                className="relative w-full h-full cursor-pointer"
              >
                <PageSurface
                  page={turningDir === 'backward' ? prevRightPage : currentRightPage}
                  side="right"
                  nightPaper={nightPaper}
                  fontSizeStep={fontSizeStep}
                  totalPages={totalPages}
                />
                {!turningDir && (
                  <div className="pointer-events-none absolute bottom-0 right-0 w-10 h-10 bg-gradient-to-tl from-black/10 to-transparent opacity-60" />
                )}
              </div>
            </div>

            {/* Center Spine Gutter Line + Crimson Bookmark Ribbon */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[3px] bg-black/35 z-10" />
            <div
              className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 w-3.5 h-16 z-20 bg-gradient-to-b from-[#a81c28] via-[#8e1721] to-[#690f17] shadow-md"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)' }}
            />

            {/* 3D ANIMATED TURNING LEAF — FORWARD (Left page lifts & swings clockwise over to Right) */}
            {turningDir === 'forward' && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 left-0 w-1/2 z-30 book-leaf animate-rtl-turn-forward"
                style={{ transformOrigin: 'right center' }}
              >
                {/* Front Face: Current Left Page being turned */}
                <div className="book-leaf-face absolute inset-0 overflow-hidden shadow-[-12px_0_32px_rgba(0,0,0,0.28)]">
                  <PageSurface
                    page={currentLeftPage}
                    side="left"
                    nightPaper={nightPaper}
                    fontSizeStep={fontSizeStep}
                    totalPages={totalPages}
                  />
                  {/* Moving page-curl sheen */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(90deg, rgba(255,255,255,0.14) 0%, transparent 32%, rgba(0,0,0,0.12) 100%)',
                    }}
                  />
                </div>
                {/* Back Face: Next Right Page landing softly on the right side */}
                <div className="book-leaf-back absolute inset-0 overflow-hidden shadow-[12px_0_32px_rgba(0,0,0,0.28)]">
                  <PageSurface
                    page={nextRightPage}
                    side="right"
                    nightPaper={nightPaper}
                    fontSizeStep={fontSizeStep}
                    totalPages={totalPages}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(270deg, rgba(255,255,255,0.12) 0%, transparent 34%, rgba(0,0,0,0.1) 100%)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* 3D ANIMATED TURNING LEAF — BACKWARD (Right page lifts & swings counter-clockwise back to Left) */}
            {turningDir === 'backward' && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 right-0 w-1/2 z-30 book-leaf animate-rtl-turn-backward"
                style={{ transformOrigin: 'left center' }}
              >
                {/* Front Face: Current Right Page lifting */}
                <div className="book-leaf-face absolute inset-0 overflow-hidden shadow-[12px_0_32px_rgba(0,0,0,0.28)]">
                  <PageSurface
                    page={currentRightPage}
                    side="right"
                    nightPaper={nightPaper}
                    fontSizeStep={fontSizeStep}
                    totalPages={totalPages}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(270deg, rgba(255,255,255,0.14) 0%, transparent 32%, rgba(0,0,0,0.12) 100%)',
                    }}
                  />
                </div>
                {/* Back Face: Previous Left Page landing on the left side */}
                <div className="book-leaf-back absolute inset-0 overflow-hidden shadow-[-12px_0_32px_rgba(0,0,0,0.28)]">
                  <PageSurface
                    page={prevLeftPage}
                    side="left"
                    nightPaper={nightPaper}
                    fontSizeStep={fontSizeStep}
                    totalPages={totalPages}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(90deg, rgba(255,255,255,0.12) 0%, transparent 34%, rgba(0,0,0,0.1) 100%)',
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STAGE 3 (MOBILE PORTRAIT): SINGLE-PAGE 3D FLIP BOOK ================= */}
        {viewStage === 'open' && isSinglePage && (
          <div
            className="relative book-3d-stage"
            style={{
              width: 'min(440px, 92vw)',
              height: 'min(620px, 74dvh)',
            }}
          >
            {/* Hardcover Backing Frame */}
            <div className="absolute -inset-2 rounded-l-[6px] rounded-r-[10px] bg-[#1a1411] border border-[#3a2d24] shadow-[0_24px_65px_rgba(0,0,0,0.82)]" />

            {/* Left Page-Edge Stack */}
            <div
              className="pointer-events-none absolute top-[2px] bottom-[2px] -left-[7px] w-[8px] rounded-l-[2px]"
              style={{
                background: nightPaper
                  ? 'repeating-linear-gradient(90deg, #2d2620 0px, #2d2620 1px, #1d1814 1px, #1d1814 2px)'
                  : 'repeating-linear-gradient(90deg, #efe4ce 0px, #efe4ce 1px, #d4c3a3 1px, #d4c3a3 2px)',
              }}
            />

            {/* Base Underneath Page */}
            <div className="relative w-full h-full rounded-[4px] overflow-hidden">
              <PageSurface
                page={turningDir === 'forward' ? singleUnderlyingPage : currentRightPage}
                side="single"
                nightPaper={nightPaper}
                fontSizeStep={fontSizeStep}
                totalPages={totalPages}
              />

              {/* Subtle invisible tap zones on left/right thirds for effortless one-hand phone reading */}
              <button
                type="button"
                aria-label="الصفحة التالية"
                onClick={turnNext}
                className="absolute inset-y-0 left-0 w-1/3 z-10 cursor-pointer bg-transparent"
              />
              <button
                type="button"
                aria-label="الصفحة السابقة"
                onClick={turnPrev}
                className="absolute inset-y-0 right-0 w-1/3 z-10 cursor-pointer bg-transparent"
              />
            </div>

            {/* 3D Animated Turning Sheet (Right-Spined Arabic Flip) */}
            {turningDir === 'forward' && (
              <div
                className="pointer-events-none absolute inset-0 z-30 rounded-[4px] overflow-hidden book-leaf animate-rtl-single-forward shadow-[-16px_0_34px_rgba(0,0,0,0.35)]"
                style={{ transformOrigin: 'right center' }}
              >
                <PageSurface
                  page={currentRightPage}
                  side="single"
                  nightPaper={nightPaper}
                  fontSizeStep={fontSizeStep}
                  totalPages={totalPages}
                />
              </div>
            )}

            {turningDir === 'backward' && (
              <div
                className="pointer-events-none absolute inset-0 z-30 rounded-[4px] overflow-hidden book-leaf animate-rtl-single-backward shadow-[-16px_0_34px_rgba(0,0,0,0.35)]"
                style={{ transformOrigin: 'right center' }}
              >
                <PageSurface
                  page={singleUnderlyingPage}
                  side="single"
                  nightPaper={nightPaper}
                  fontSizeStep={fontSizeStep}
                  totalPages={totalPages}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Reading Navigation & Progress Hairline */}
      <footer
        dir="rtl"
        className="relative z-30 border-t border-white/10 bg-[#0d0a09]/92 px-4 sm:px-6 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))]"
      >
        {/* Thin Editorial Reading Progress Line */}
        <div className="max-w-3xl mx-auto mb-2 h-[2px] bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#b52a35] transition-all duration-500"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>

        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          {/* Previous Page (Right side in RTL) */}
          <button
            type="button"
            onClick={turnPrev}
            disabled={viewStage !== 'open' || turningDir !== null}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/7 hover:bg-white/14 disabled:opacity-35 border border-white/10 text-stone-100 text-xs sm:text-sm font-arabic-book transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
            <span>{canGoPrev ? 'السابقة' : 'الغلاف'}</span>
          </button>

          {/* Page Indicator */}
          <div className="text-center font-arabic-book text-xs sm:text-sm text-stone-300">
            {viewStage === 'open' ? (
              isSinglePage ? (
                <span>
                  صفحة <strong className="text-amber-100">{toArabicNumerals(activeIndex + 1)}</strong>{' '}
                  من {toArabicNumerals(totalPages)}
                </span>
              ) : (
                <span>
                  الصفحتان{' '}
                  <strong className="text-amber-100">
                    {toArabicNumerals(activeIndex + 1)}
                    {currentLeftPage ? ` – ${toArabicNumerals(activeIndex + 2)}` : ''}
                  </strong>{' '}
                  من {toArabicNumerals(totalPages)}
                </span>
              )
            ) : (
              <span className="text-stone-400">انقر على الغلاف لفتح الكتاب</span>
            )}
          </div>

          {/* Next Page (Left side in RTL) */}
          <button
            type="button"
            onClick={turnNext}
            disabled={(viewStage === 'open' && !canGoNext) || turningDir !== null}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/7 hover:bg-white/14 disabled:opacity-35 border border-white/10 text-stone-100 text-xs sm:text-sm font-arabic-book transition-colors cursor-pointer"
          >
            <span>{viewStage === 'cover' ? 'افتح' : 'التالية'}</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </footer>

      {/* ================= SLIDE-OVER ARABIC TABLE OF CONTENTS (الفهرس) ================= */}
      {tocOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/65"
          onClick={() => setTocOpen(false)}
        >
          <aside
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm h-full bg-[#120e0c] border-l border-white/12 flex flex-col shadow-2xl font-arabic-book"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <h2 className="text-lg font-bold text-amber-100">فهرس الجريمة والعِقاب</h2>
                <p className="text-xs text-stone-400">ستّة أجزاء وخاتمة — ٤١ فصلاً كاملاً</p>
              </div>
              <button
                type="button"
                onClick={() => setTocOpen(false)}
                className="h-8 w-8 rounded-lg bg-white/8 hover:bg-white/15 text-stone-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              {/* Front matter shortcuts */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => jumpToPage(0)}
                  className="px-3 py-2 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-xs text-amber-100 text-right cursor-pointer"
                >
                  بطاقة الكتاب
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPage(1)}
                  className="px-3 py-2 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-xs text-amber-100 text-right cursor-pointer"
                >
                  شخصيات الرواية
                </button>
              </div>

              {book.toc.map((part) => (
                <div key={part.partId} className="border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => jumpToPage(part.pageIndex)}
                    className="w-full flex items-baseline justify-between text-right py-1 hover:text-amber-200 transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="text-sm font-bold text-red-400">{part.partLabel}</span>
                      <span className="text-xs text-stone-400 mr-2">{part.subtitle}</span>
                    </div>
                    <span className="text-xs text-stone-500">
                      {toArabicNumerals(part.pageIndex + 1)}
                    </span>
                  </button>

                  <div className="mt-1.5 space-y-1 pr-2 border-r border-white/10">
                    {part.chapters.map((ch) => {
                      const isCurrent =
                        activeIndex <= ch.pageIndex && ch.pageIndex <= activeIndex + (isSinglePage ? 0 : 1);
                      return (
                        <button
                          key={`${part.partId}-${ch.chapterLabel}`}
                          type="button"
                          onClick={() => jumpToPage(ch.pageIndex)}
                          className={`w-full flex items-baseline justify-between gap-2 text-right px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-red-900/45 text-amber-100 border border-red-400/30'
                              : 'text-stone-300 hover:bg-white/7 hover:text-white'
                          }`}
                        >
                          <span className="truncate">
                            <span className="text-stone-400">{ch.chapterLabel}: </span>
                            {ch.chapterTitle}
                          </span>
                          <span className="text-[11px] text-stone-500 shrink-0">
                            {toArabicNumerals(ch.pageIndex + 1)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
