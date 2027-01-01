import { Paperclip, Pin, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Attachment as MessageAttachment } from '../shared/protocol';
import { useT } from './i18n';
import { clipBox } from './clipBox';
import { cn } from './ui/cn';
import { isAudio, isImage, isVideo, mediaUrl } from './media';
import { PlayFailed, VoiceNote } from './VoiceNote';

/**
 * The mark on something nothing will throw away.
 *
 * Only when it IS kept, the same rule as the marks on a line: a room where
 * every photograph carried a badge saying it was ordinary would be a room with
 * a badge on every photograph.
 *
 * Over a picture or a clip, because a caption under a photograph is a row the
 * photograph was already saying; beside a voice note or a file, where there is
 * no picture to sit on and the words do it better anyway.
 */
function Kept({ over }: { over: boolean }) {
  const { t } = useT();
  return over ? (
    <span
      className="absolute top-1.5 left-1.5 grid h-6 w-6 place-items-center rounded-full bg-paper/85 text-ink"
      data-testid="kept"
    >
      <Pin size={13} aria-hidden="true" />
      <span className="sr-only">{t('line.kept')}</span>
    </span>
  ) : (
    <span className="mt-1 flex items-center gap-1 text-xs text-muted" data-testid="kept">
      <Pin size={11} aria-hidden="true" />
      {t('line.kept')}
    </span>
  );
}

type Fullscreenable = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};

/**
 * A clip: its first frame on the line, and a tap plays it on the whole screen.
 *
 * It was the browser's player in the line, which on a phone keeps every touch
 * to itself — the lift included — so Radix's long press, a timer stopped by
 * the lift, ran out under a tap on play or pause and the menu with its marks
 * opened over every clip he started (Marc, 2026-12-09 and -10). A timer of the
 * clip's own lost the same fight. So nothing in the line is the player: the
 * frame is a picture with a play button over it, held like a photo (a long
 * press is the menu, the lift swallowed by the line), and a tap hands the clip
 * to the phone's own full-screen player, the way a photo opens in the viewer.
 * Coming back pauses it and puts the button back. Where the screen cannot be
 * taken, it plays in the line with the controls, as it used to. One that does
 * not load comes back to the tile too, with a sentence under it.
 *
 * `#t=0.001` is what makes Safari paint the first frame from `metadata`
 * alone; without it the tile was a blank panel. Metadata only, so a room full
 * of clips is not a room that downloads itself on open. Capped like a photo:
 * a clip off a phone is tall, and was a whole screen of one thing.
 */
function Clip({
  src,
  width,
  height,
  label,
  play,
  kept,
}: {
  src: string;
  width?: number;
  height?: number;
  label?: string;
  play: string;
  kept: boolean;
}) {
  const video = useRef<Fullscreenable>(null);
  const [on, setOn] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Settled once the browser has given the whole screen, or refused it. */
  const asked = useRef<Promise<void>>(Promise.resolve());
  // Sized outright when its shape is known: a video's own 300×150 beat the
  // attributes, and the tile jumped when the metadata came (`clipBox.ts`).
  const box = clipBox(width, height);

  useEffect(() => {
    const el = video.current;
    if (el === null || !on) return;
    const back = () => {
      el.pause();
      setOn(false);
    };
    const changed = () => {
      if (document.fullscreenElement !== el) back();
    };
    // iPhone's player says it closed on the video; everything else on the page.
    el.addEventListener('webkitendfullscreen', back);
    document.addEventListener('fullscreenchange', changed);
    return () => {
      el.removeEventListener('webkitendfullscreen', back);
      document.removeEventListener('fullscreenchange', changed);
    };
  }, [on]);

  const start = () => {
    const el = video.current;
    if (el === null) return;
    setFailed(false);
    // One whose source failed refuses every play until it is loaded again.
    if (el.error !== null) el.load();
    asked.current = Promise.resolve();
    // In the click, synchronously: both ways to the whole screen want the tap.
    try {
      if (document.fullscreenEnabled && typeof el.requestFullscreen === 'function') {
        asked.current = el.requestFullscreen().catch(() => undefined);
      } else if (typeof el.webkitEnterFullscreen === 'function') {
        el.webkitEnterFullscreen();
      }
    } catch {
      // Not ready (an iPhone before the metadata): it plays in the line.
    }
    setOn(true);
    // A file that does not load says so through `onError`. What is left is a
    // pause that got in first, or a browser that wants another tap.
    el.play().catch(() => undefined);
  };

  /** It did not load, at the start or partway: off the whole screen, and the
   * tile back with its play button, which is the way to ask again. */
  const lost = async (el: Fullscreenable) => {
    // A failure can beat the whole screen it was asked for on, and a screen
    // that arrives after the tile is back would be a black one.
    await asked.current;
    if (document.fullscreenElement === el) document.exitFullscreen().catch(() => undefined);
    else if (el.webkitDisplayingFullscreen) el.webkitExitFullscreen?.();
    setOn(false);
    setFailed(true);
  };

  return (
    <>
      <span className="relative mt-1.5 block w-fit max-w-full">
        <video
          ref={video}
          className={cn(
            'block h-auto rounded-lg border border-line bg-panel',
            box === null ? 'max-h-64 w-auto max-w-80' : 'max-w-full',
            !on && 'pointer-events-none',
          )}
          style={box ?? undefined}
          src={`${src}#t=0.001`}
          controls={on}
          playsInline
          preload="metadata"
          width={width}
          height={height}
          aria-label={label}
          aria-hidden={on ? undefined : true}
          tabIndex={on ? undefined : -1}
          // Only for one he started: a first frame that did not come is not news.
          onError={(event) => {
            if (on) void lost(event.currentTarget);
          }}
          // Playing (in the line, or on a screen that is still the page's), a
          // press is the player's: not up to the line, whose long press would
          // open the menu behind it.
          onPointerDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.stopPropagation()}
        />
        {on ? null : (
          <button
            type="button"
            className="absolute inset-0 grid cursor-pointer place-items-center rounded-lg p-0"
            onClick={start}
            data-testid="clip"
            aria-label={play}
          >
            <span className="grid h-14 w-14 place-items-center rounded-full bg-black/60 text-white">
              <Play size={26} aria-hidden="true" className="translate-x-0.5" fill="currentColor" />
            </span>
            <span className="sr-only">{play}</span>
          </button>
        )}
        {kept ? <Kept over /> : null}
      </span>
      {failed ? <PlayFailed /> : null}
    </>
  );
}

/**
 * A photo or file on a line.
 *
 * An image reserves its real shape before the bytes arrive, so a conversation
 * does not jump around as photos load — which on a phone means the thing you
 * were reading stays where you were reading it.
 */
export function Attachment({
  media,
  from,
  onOpen,
}: {
  media: MessageAttachment;
  /**
   * Who sent it, for its name: "A photo from Sam". The file's own name was
   * the alt text, and a screen reader read "IMG underscore 1234 dot jpg" for
   * every picture in the room. A search result passes it too (2026-11-02).
   * Absent, the file name stays.
   */
  from?: string;
  /** Opens the picture full-screen. Images only; everything else plays or
   * downloads where it sits. */
  onOpen?: () => void;
}) {
  const { t } = useT();
  const href = mediaUrl(media.id);
  const named = from === undefined ? media.name : t('view.title', { name: from });

  if (isVideo(media.contentType)) {
    return (
      <Clip
        src={href}
        width={media.width ?? undefined}
        height={media.height ?? undefined}
        label={from === undefined ? undefined : t('line.video_from', { name: from })}
        play={from === undefined ? t('line.play_video') : t('line.play_video_from', { name: from })}
        kept={Boolean(media.kept)}
      />
    );
  }

  if (isAudio(media.contentType)) {
    // Ours, not the browser's: its player kept every touch to itself, so a
    // long press on a voice note never reached the line's menu.
    return (
      <span className="block">
        <VoiceNote src={href} from={from} />
        {media.kept ? <Kept over={false} /> : null}
      </span>
    );
  }

  if (!isImage(media.contentType)) {
    return (
      <span className="block">
        <a
          className="mt-1.5 inline-flex items-center gap-2 rounded-app border border-edge px-2.5 py-1.5 text-sm no-underline hover:border-accent"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Paperclip size={14} aria-hidden="true" className="text-muted" />
          {media.name}
        </a>
        {media.kept ? <Kept over={false} /> : null}
      </span>
    );
  }

  // Nowhere to open it: a picture on a search result, which may be older than
  // every line the viewer holds. A button that does nothing is still a button
  // to a screen reader and to a thumb, so it is not one.
  if (onOpen === undefined) {
    return (
      <span className="relative mt-1.5 block w-fit max-w-full">
        <img
          src={href}
          alt={named}
          width={media.width ?? undefined}
          height={media.height ?? undefined}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="block h-auto max-h-64 w-auto max-w-80 rounded-lg border border-line"
        />
        {media.kept ? <Kept over /> : null}
      </span>
    );
  }

  // A button, not a link to the raw file. From the app on a home screen that
  // link threw a dad out into a browser, on the one thing in here nobody
  // would expect to be hard to look at.
  return (
    <span className="relative mt-1.5 block w-fit max-w-full">
      <button
        type="button"
        className="block w-full cursor-pointer overflow-hidden rounded-lg border border-line p-0"
        onClick={onOpen}
        data-testid="photo"
        aria-label={named}
      >
        <img
          src={href}
          alt={named}
          width={media.width ?? undefined}
          height={media.height ?? undefined}
          loading="lazy"
          decoding="async"
          draggable={false}
          // Capped at a hand's height as well as a width: a tall photo off a
          // phone was a whole screen of one thing, and the line after it
          // was a scroll away. Tap for the real one.
          className="block h-auto max-h-64 w-auto max-w-80"
        />
      </button>
      {media.kept ? <Kept over /> : null}
    </span>
  );
}
