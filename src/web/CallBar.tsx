import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  PictureInPicture2,
  SwitchCamera,
  Video,
  VideoOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pickPip, YOU } from './callAway';
import { useT } from './i18n';
import { floatPicture, pipAvailable, usePictureInPicture } from './mediaSession';
import { Button } from './ui/Button';
import type { CameraError, Facing, Peer } from './useCall';

/** A finger, not a mouse: a phone, where the back camera is the point. */
const coarse = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;

/**
 * The call, along the top of the room — and only while there is one.
 *
 * Sound is the point and pictures are optional, so a dad with his camera off
 * is a name and nothing else — no empty black rectangle taking up a phone
 * screen. Tiles only appear for the dads actually showing something.
 *
 * Joining lives in the header (see `JoinCall`): the resting room is the
 * conversation and nothing else.
 */
export function CallBar({
  state,
  dropped,
  peers,
  muted,
  camera,
  cameraError,
  facing,
  cameras,
  swaps,
  speakingYou,
  localStream,
  onLeave,
  onRejoin,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onWho,
}: {
  state: 'out' | 'joining' | 'in' | 'denied' | 'failed';
  /** Back in the app with nothing connected: the call row says so. */
  dropped: boolean;
  peers: Peer[];
  muted: boolean;
  camera: boolean;
  /** The last press on the camera gave no picture, and why. */
  cameraError: CameraError | null;
  /** Which way his camera looks, for the mirror and for the tests. */
  facing: Facing;
  /** How many cameras the device has, once one is on. */
  cameras: number;
  /** Bumped each time a switch swapped the track inside his stream. */
  swaps: number;
  speakingYou: boolean;
  localStream: MediaStream | null;
  onLeave: () => void;
  onRejoin: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  /** Opens who's here, which is where the names and the mute marks live. */
  onWho: () => void;
}) {
  const { t } = useT();
  /** The one tile a dad has asked to actually look at. */
  const [big, setBig] = useState<string | null>(null);

  const showing = peers.filter((p) => p.hasVideo);
  // A tile that has gone away cannot stay enlarged.
  const enlarged =
    big !== null && (big === YOU ? camera : showing.some((p) => p.memberId === big)) ? big : null;

  // The picture that floats over other apps when he leaves this one with the
  // call on (2026-11-02): never his own, none when nobody is showing one.
  const pip = pickPip(peers, enlarged);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const pick = useCallback(() => (pip === null ? null : videos.current.get(pip)), [pip]);
  usePictureInPicture(state === 'in', pick);

  // Out of a call there is nothing to show: the way in is a button in the
  // header, because a whole row saying "no call is happening" is a row of
  // conversation nobody can see.
  if (state === 'out' || state === 'joining') return null;

  // Only where there is another camera to switch to. A phone always gets it:
  // some browsers on a phone list one camera however many it has.
  const canSwitch = camera && (cameras > 1 || coarse());

  return (
    <div
      className="call"
      data-testid="call"
      data-big={enlarged === null ? undefined : 'yes'}
      data-facing={facing}
    >
      {/* After a long sleep the call can be "on" with nobody connected. Said
          here, on the call's own row, with the way back in under the thumb —
          never a call that looks on and is silent. */}
      {dropped ? (
        <Button
          size="md"
          className="justify-start border-danger whitespace-normal text-danger"
          onClick={onRejoin}
          data-testid="call-dropped"
        >
          <Phone size={18} aria-hidden="true" />
          {t('call.dropped')}
        </Button>
      ) : null}
      <div className="call-actions">
        <Button
          size="md"
          aria-pressed={muted}
          onClick={onToggleMute}
          className={muted ? 'border-danger text-danger' : ''}
        >
          {muted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
          <span className="max-[26rem]:sr-only">{muted ? t('call.unmute') : t('call.mute')}</span>
        </Button>
        <Button
          size="md"
          aria-pressed={camera}
          onClick={onToggleCamera}
          className={camera ? 'border-accent text-accent' : ''}
        >
          {camera ? (
            <VideoOff size={18} aria-hidden="true" />
          ) : (
            <Video size={18} aria-hidden="true" />
          )}
          <span className="max-[26rem]:sr-only">
            {camera ? t('call.camera_off') : t('call.camera_on')}
          </span>
        </Button>
        {canSwitch ? (
          <Button size="md" onClick={onSwitchCamera} data-testid="call-switch">
            <SwitchCamera size={18} aria-hidden="true" />
            <span className="max-[26rem]:sr-only">{t('call.switch_camera')}</span>
          </Button>
        ) : null}
        {/* Hanging up is red and filled, the way a phone's own end-call button
            is (2026-11-01, Marc asked): the one control here that ends
            something. A circle on a phone, where it is the icon alone. */}
        <Button
          size="md"
          look="dangerFilled"
          className="rounded-full! max-[26rem]:w-11 max-[26rem]:px-0"
          onClick={onLeave}
          aria-label={t('call.leave')}
        >
          <PhoneOff size={18} aria-hidden="true" />
          <span className="max-[26rem]:sr-only">{t('call.leave')}</span>
        </Button>
        {/* The count is the way to the names. It used to be a row of names
            under the buttons, with the muted ones faded: a row of conversation
            spent on something the sheet says better. */}
        <button
          type="button"
          className="count-in ml-auto shrink truncate text-base text-muted"
          onClick={onWho}
          data-testid="call-count"
        >
          {peers.length === 0 ? t('call.alone') : t('call.count', { n: peers.length + 1 })}
        </button>
      </div>

      {cameraError !== null ? (
        <p className="error m-0 text-sm" role="alert" data-testid="call-camera-error">
          {t(cameraError === 'denied' ? 'call.camera_denied' : 'call.camera_failed')}
        </p>
      ) : null}

      {showing.length > 0 || camera ? (
        <div className="call-tiles">
          {camera && localStream !== null ? (
            <Tile
              stream={localStream}
              name={t('call.you')}
              speaking={speakingYou && !muted}
              muted
              // His own face mirrored, the way every front camera shows it; what
              // the back camera sees, the right way round. Never anybody else's.
              mirrored={facing === 'user'}
              // A switch swaps the track inside the same stream. The element is
              // handed the stream again rather than trusted to follow the swap
              // on its own, which is not something every engine promises.
              source={swaps}
              big={enlarged === YOU}
              onToggleBig={() => setBig(enlarged === YOU ? null : YOU)}
            />
          ) : null}
          {/* Silent: every dad's sound comes from the <audio> elements
              below, so a camera going on or off never interrupts what you can
              hear — and nobody is played twice. */}
          {showing.map((p) => (
            <Tile
              key={p.memberId}
              stream={p.stream}
              name={p.name}
              speaking={p.speaking}
              quiet={p.muted}
              muted
              big={enlarged === p.memberId}
              onToggleBig={() => setBig(enlarged === p.memberId ? null : p.memberId)}
              onVideo={(el) => {
                if (el === null) videos.current.delete(p.memberId);
                else videos.current.set(p.memberId, el);
              }}
              // One button, on the picture that would float anyway, so the
              // button and the switch away agree on which.
              onFloat={
                pip === p.memberId && pipAvailable()
                  ? () => floatPicture(videos.current.get(p.memberId))
                  : undefined
              }
            />
          ))}
        </div>
      ) : null}

      {/* Sound for everyone, whether or not they are on screen. One list,
          keyed by the dad alone: it used to be two, split by who was showing
          a picture, so a camera going on or off remounted his <audio> and
          cut him off mid-word (2026-11-02). The stage is hidden on home, not
          unmounted, so these play on wherever he is in the app. */}
      {peers.map((p) => (
        <Audio key={p.memberId} stream={p.stream} />
      ))}
    </div>
  );
}

/**
 * The way into the call, for the conversation's header.
 *
 * Also where the microphone's refusals are said, because that is where the
 * dad just pressed something and is owed an answer. A plain 44px square with
 * the words for a screen reader only: the bar it sits in is one slim row.
 */
export function JoinCall({
  state,
  onJoin,
}: {
  state: 'out' | 'joining' | 'in' | 'denied' | 'failed';
  onJoin: () => void;
}) {
  const { t } = useT();
  if (state === 'in') return null;

  if (state === 'denied' || state === 'failed') {
    return (
      <Button
        look="danger"
        size="icon"
        onClick={onJoin}
        title={t(`call.${state}`)}
        aria-label={t('call.retry')}
      >
        <MicOff size={22} aria-hidden="true" />
        <span className="sr-only">
          {t('call.retry')} — {t(`call.${state}`)}
        </span>
      </Button>
    );
  }

  return (
    <Button
      size="icon"
      look="quiet"
      className="rounded-full!"
      onClick={onJoin}
      disabled={state === 'joining'}
      aria-label={t('call.join')}
    >
      <Phone size={22} aria-hidden="true" />
      <span className="sr-only">{state === 'joining' ? t('call.opening') : t('call.join')}</span>
    </Button>
  );
}

/**
 * One dad's picture.
 *
 * The whole tile is the button: on a phone there is no room for a control
 * beside it, and "tap the man to see the man" needs no explaining. Enlarged,
 * it is still in the same place in the same list — it just stops being a
 * thumbnail.
 */
function Tile({
  stream,
  name,
  speaking,
  quiet = false,
  muted,
  mirrored = false,
  source,
  big,
  onToggleBig,
  onVideo,
  onFloat,
}: {
  stream: MediaStream;
  name: string;
  speaking: boolean;
  quiet?: boolean;
  muted: boolean;
  mirrored?: boolean;
  /** Changes when the stream's picture was swapped for another inside it. */
  source?: number;
  big: boolean;
  onToggleBig: () => void;
  /** Hands the bar this tile's <video>, which is what floats. */
  onVideo?: (el: HTMLVideoElement | null) => void;
  /** Floats this picture over other apps; absent where it cannot. */
  onFloat?: () => void;
}) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current !== null) video.current.srcObject = stream;
  }, [stream, source]);
  // Its own effect, so a new function from the parent each render does not
  // hand the stream to the element again.
  const handOver = useRef(onVideo);
  useEffect(() => {
    handOver.current = onVideo;
  }, [onVideo]);
  useEffect(() => {
    const el = video.current;
    handOver.current?.(el);
    return () => handOver.current?.(null);
  }, []);

  return (
    <figure
      className={`call-tile${speaking ? ' is-speaking' : ''}`}
      data-testid="call-tile"
      data-big={big ? 'yes' : undefined}
    >
      <button
        type="button"
        onClick={onToggleBig}
        aria-pressed={big}
        className="block w-full cursor-pointer border-0 bg-transparent p-0"
      >
        {/* Always silent — your own because hearing yourself is unusable,
            everyone else's because their sound comes from an <audio>. */}
        <video
          ref={video}
          autoPlay
          playsInline
          muted={muted}
          className={mirrored ? 'scale-x-[-1]' : undefined}
        />
        <span className="sr-only">{big ? t('call.shrink') : t('call.enlarge')}</span>
      </button>
      {/* His picture in a window of its own over whatever else he opens: the
          same thing Chrome does by itself on a switch away, for the browsers
          and the moments it does not. */}
      {onFloat !== undefined ? (
        <button
          type="button"
          className="call-pip"
          onClick={onFloat}
          aria-label={t('call.pip')}
          data-testid="call-pip"
        >
          <PictureInPicture2 size={16} aria-hidden="true" />
          <span className="sr-only">{t('call.pip')}</span>
        </button>
      ) : null}
      <figcaption>
        {name}
        {/* The glyph and its words, not a bare ✕ named only by a `title` — a
            screen reader may never announce one and a phone never shows it.
            currentColor on purpose: the ground behind this is a moving
            picture, and the caption's own pair is the only audited one. */}
        {quiet ? (
          <span className="ml-1 inline-flex items-center align-[-0.1em]">
            <MicOff size={12} aria-hidden="true" />
            <span className="sr-only"> — {t('call.is_muted')}</span>
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}

/**
 * A dad's sound, with no picture. An <audio> element rather than the video
 * tile's own track, so turning a camera on and off never interrupts what you
 * can hear.
 */
function Audio({ stream }: { stream: MediaStream }) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (audio.current !== null) audio.current.srcObject = stream;
  }, [stream]);
  return <audio ref={audio} autoPlay />;
}
