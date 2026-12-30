import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  MessageCircle,
  Pause,
  Phone,
  PhoneOff,
  Play,
  RotateCcw,
  Timer,
  Video,
  X,
} from 'lucide-react';
import {
  buildCallEmbedUrl,
  buildWhatsAppCallInviteText,
  buildWhatsAppShareUrl,
  formatTimerSeconds,
  isJitsiUrl,
  isWhatsAppUrl,
  playTimerChime,
} from '../lib/callRoom';

interface MeetingCallModalProps {
  title: string;
  groupName: string;
  roomUrl: string;
  initialMode: 'video' | 'audio';
  displayName?: string;
  canEndMeeting?: boolean;
  onClose: () => void;
  onMarkCompleted?: () => Promise<void>;
}

const PRESET_MINUTES = [15, 30, 45, 60];

export function MeetingCallModal({
  title,
  groupName,
  roomUrl,
  initialMode,
  displayName,
  canEndMeeting,
  onClose,
  onMarkCompleted,
}: MeetingCallModalProps) {
  const [mode, setMode] = useState<'video' | 'audio'>(initialMode);
  const [copied, setCopied] = useState(false);
  const [ending, setEnding] = useState(false);

  // Elapsed call duration stopwatch (auto-starts when opening call room)
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Configurable countdown timer for the meeting
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [remainingSeconds, setRemainingSeconds] = useState(30 * 60);
  const [timerRunning, setTimerRunning] = useState(true);
  const [timerFinished, setTimerFinished] = useState(false);
  const [customMinutes, setCustomMinutes] = useState('30');
  const chimedRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!timerRunning || timerFinished) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setTimerFinished(true);
          if (!chimedRef.current) {
            chimedRef.current = true;
            playTimerChime();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerFinished]);

  const canEmbed = useMemo(() => isJitsiUrl(roomUrl), [roomUrl]);
  const isWhatsApp = useMemo(() => isWhatsAppUrl(roomUrl), [roomUrl]);
  const embedSrc = useMemo(
    () => (canEmbed ? buildCallEmbedUrl(roomUrl, mode === 'audio', displayName) : ''),
    [canEmbed, roomUrl, mode, displayName]
  );
  const whatsappShareHref = useMemo(
    () =>
      buildWhatsAppShareUrl(
        buildWhatsAppCallInviteText({
          title,
          groupName,
          whenLabel: 'Live Now',
          roomUrl,
        })
      ),
    [title, groupName, roomUrl]
  );

  const selectPreset = (mins: number) => {
    setDurationMinutes(mins);
    setCustomMinutes(String(mins));
    setRemainingSeconds(mins * 60);
    setTimerFinished(false);
    chimedRef.current = false;
    setTimerRunning(true);
  };

  const applyCustomMinutes = () => {
    const parsed = parseInt(customMinutes, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 240) return;
    selectPreset(parsed);
  };

  const resetTimer = () => {
    setRemainingSeconds(durationMinutes * 60);
    setTimerFinished(false);
    chimedRef.current = false;
    setTimerRunning(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(roomUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleEndAndComplete = async () => {
    if (!onMarkCompleted) {
      onClose();
      return;
    }
    setEnding(true);
    try {
      await onMarkCompleted();
    } finally {
      setEnding(false);
      onClose();
    }
  };

  const pctLeft =
    durationMinutes > 0
      ? Math.max(0, Math.min(100, (remainingSeconds / (durationMinutes * 60)) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04040d]/92 p-2 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Live call: ${title}`}
    >
      <div className="flex h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-[#0e1028] ring-1 ring-[#2ee6a8]/45 shadow-2xl">
        {/* Top Call Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e55] px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#2ee6a8]" />
              <h2 className="font-display truncate text-sm font-black tracking-[0.06em] text-white sm:text-base">
                {title}
              </h2>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#9aa3c7] tabular-nums">
              <span>{groupName}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#2ee6a8]">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Live {formatTimerSeconds(elapsedSeconds)}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Switch Video / Voice */}
            {canEmbed && (
              <div className="flex items-center rounded-full bg-[#141636] p-0.5 ring-1 ring-[#2e3266]">
                <button
                  type="button"
                  onClick={() => setMode('video')}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${
                    mode === 'video' ? 'bg-[#22d3ee]/25 text-[#5ee7ff]' : 'text-[#9aa3c7] hover:text-white'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('audio')}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${
                    mode === 'audio' ? 'bg-[#ffd94d]/25 text-[#ffd94d]' : 'text-[#9aa3c7] hover:text-white'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Voice</span>
                </button>
              </div>
            )}

            <a
              href={whatsappShareHref}
              target="_blank"
              rel="noopener noreferrer"
              title="Share live call invite on WhatsApp"
              className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#25D366]/15 px-3 text-xs font-bold text-[#4ade80] ring-1 ring-[#25D366]/50 hover:bg-[#25D366]/25"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#141636] px-3 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 hover:bg-[#22d3ee]/15"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy Link'}</span>
            </button>

            <a
              href={roomUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open call in a new browser tab"
              className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#141636] px-3 text-xs font-semibold text-[#eef0ff] ring-1 ring-[#2e3266] hover:text-[#ffd94d]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Open Tab</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close call window"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#141636] text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live Countdown Timer Bar */}
        <div className="border-b border-[#2a2e55]/80 bg-[#12142e]/90 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Timer
                className={`h-4 w-4 shrink-0 ${timerFinished ? 'text-[#fb8fa5]' : 'text-[#ffd94d]'}`}
                aria-hidden="true"
              />
              <span className="font-display tabular-nums text-lg font-black tracking-[0.06em] text-white sm:text-xl">
                {timerFinished ? 'TIME UP!' : formatTimerSeconds(remainingSeconds)}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (timerFinished) {
                      resetTimer();
                    } else {
                      setTimerRunning((r) => !r);
                    }
                  }}
                  aria-label={timerRunning ? 'Pause countdown' : 'Start countdown'}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#1b1f47] text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/15"
                >
                  {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={resetTimer}
                  aria-label="Reset countdown"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#1b1f47] text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => selectPreset(m)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                    durationMinutes === m
                      ? 'bg-[#ffd94d]/20 text-[#ffd94d] ring-1 ring-[#f5b921]/55'
                      : 'bg-[#0d0f26] text-[#9aa3c7] ring-1 ring-[#2e3266] hover:text-white'
                  }`}
                >
                  {m}m
                </button>
              ))}
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyCustomMinutes();
                  }}
                  aria-label="Custom minutes"
                  className="h-7 w-14 rounded-lg bg-[#0d0f26] px-2 text-center text-xs text-white tabular-nums ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
                />
                <button
                  type="button"
                  onClick={applyCustomMinutes}
                  className="cursor-pointer rounded-full bg-[#1a1e46] px-2.5 py-1 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 hover:bg-[#22d3ee]/15"
                >
                  Set
                </button>
              </div>
            </div>
          </div>

          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#1b1e42]">
            <div
              className={`h-full rounded-full transition-all duration-700 ${
                timerFinished ? 'bg-[#fb7185]' : 'progress-fill'
              }`}
              style={{ width: `${pctLeft}%` }}
            />
          </div>
        </div>

        {/* Embedded Video/Voice Call Area */}
        <div className="relative flex-1 bg-[#070817]">
          {canEmbed ? (
            <iframe
              key={embedSrc}
              src={embedSrc}
              title={title}
              allow="camera; microphone; fullscreen; display-capture; autoplay"
              className="h-full w-full border-0"
            />
          ) : isWhatsApp ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#25D366]/20 ring-1 ring-[#25D366]/60">
                <MessageCircle className="h-8 w-8 text-[#4ade80]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">WhatsApp Call Ready</h3>
              <p className="mt-2 max-w-md text-sm text-[#9aa3c7]">
                Tap below to jump straight into WhatsApp for your voice or video call. Your meeting
                countdown and live elapsed timer above keep running here.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <a
                  href={roomUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-display inline-flex min-h-11 items-center gap-2 rounded-full bg-[#25D366] px-6 text-xs font-black tracking-[0.1em] text-[#062412] hover:opacity-95"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  <span>OPEN WHATSAPP CALL</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href={whatsappShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#141636] px-5 text-xs font-bold text-[#4ade80] ring-1 ring-[#25D366]/50 hover:bg-[#25D366]/15"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Invite Group</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="gold-tile mb-4 flex h-16 w-16 items-center justify-center rounded-2xl">
                <Video className="h-8 w-8 text-[#3a2700]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">External Meeting Link</h3>
              <p className="mt-2 max-w-md text-sm text-[#9aa3c7]">
                This meeting uses an external call service that opens in its own tab. Your countdown
                and elapsed timer above will keep running here.
              </p>
              <a
                href={roomUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-display mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-6 text-xs font-black tracking-[0.12em] text-[#10131f]"
              >
                <Video className="h-4 w-4" aria-hidden="true" />
                <span>OPEN MEETING</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a2e55] bg-[#090a1e] px-4 py-3 sm:px-5">
          <p className="text-xs text-[#9aa3c7]">
            Tip: If your browser blocks the camera inside the frame, tap <strong className="text-[#eef0ff]">Open Tab</strong> above.
          </p>
          <div className="flex items-center gap-2">
            {canEndMeeting && onMarkCompleted && (
              <button
                type="button"
                disabled={ending}
                onClick={handleEndAndComplete}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#2ee6a8]/15 px-4 text-xs font-bold text-[#2ee6a8] ring-1 ring-[#2ee6a8]/50 hover:bg-[#2ee6a8]/25 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{ending ? 'Ending…' : 'End & Complete'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#fb7185] px-4 text-xs font-bold text-[#10131f] hover:opacity-90"
            >
              <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Leave Call</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
