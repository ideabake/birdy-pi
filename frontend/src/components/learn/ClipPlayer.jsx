/**
 * Sound for a Learning round. One <audio> element for the whole round, kept apart from the
 * app's player bar (contexts/AudioContext): that bar shows the species' name and photo, which
 * is the answer. Reusing one element also means iOS only needs the first tap to allow sound.
 *
 * useRoundAudio() → { play(url), stop(), playing (the url playing, or null), progress 0..1 }
 * <PlayButton> is the round button that plays one clip.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { PiPlayFill, PiPauseFill } from 'react-icons/pi';
import { cn } from '../../utils/cn';

export function useRoundAudio() {
  const ref = useRef(null);
  const [playing, setPlaying] = useState(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    ref.current = audio;
    const onTime = () => setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
    const onEnd = () => { setPlaying(null); setProgress(0); };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnd);
    audio.addEventListener('error', onEnd);
    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnd);
      audio.removeEventListener('error', onEnd);
      audio.removeAttribute('src');
    };
  }, []);

  const stop = useCallback(() => {
    ref.current?.pause();
    setPlaying(null);
    setProgress(0);
  }, []);

  /** Play a clip from its start; the clip already playing stops instead. */
  const play = useCallback((url, { toggle = true } = {}) => {
    const audio = ref.current;
    if (!audio || !url) return;
    if (toggle && !audio.paused && audio.dataset.url === url) { stop(); return; }
    audio.dataset.url = url;
    audio.src = url;
    setProgress(0);
    setPlaying(url);
    // Autoplay can be refused before the first tap: the button then simply shows "play"
    audio.play().catch(() => setPlaying(null));
  }, [stop]);

  return { play, stop, playing, progress };
}

const SIZES = { md: 'w-14 h-14 text-xl', lg: 'w-20 h-20 text-3xl', xl: 'w-28 h-28 text-5xl' };

export function PlayButton({ audio, url, size = 'lg', label = 'Play the recording', className }) {
  const on = audio.playing === url;
  return (
    <button
      type="button"
      onClick={() => audio.play(url)}
      aria-label={on ? 'Stop' : label}
      className={cn(
        'relative inline-flex items-center justify-center rounded-full bg-accent text-on-accent flex-shrink-0',
        'transition-transform active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        SIZES[size], className,
      )}
    >
      {on ? <PiPauseFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" className="translate-x-[6%]" />}
      {on && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="5"
            strokeDasharray={`${audio.progress * 295.3} 295.3`} />
        </svg>
      )}
    </button>
  );
}

/**
 * The Pi's spectrogram of a clip, cropped to the plot: the full image prints the species name
 * above it and the file path below. Shows the lower 7 kHz, where garden birds sing. The numbers
 * are those of BirdNET-Pi's 944 x 611 picture (plot 800 x 514 at 58, 48).
 */
export function Spectrogram({ src, className }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return null;
  return (
    <div className={cn('relative overflow-hidden rounded-md bg-field', className)} style={{ aspectRatio: '800 / 300' }}>
      <img
        src={src} alt="Spectrogram of the recording: time runs left to right, pitch bottom to top" loading="lazy"
        onError={() => setBroken(true)}
        className="absolute max-w-none" style={{ width: '118%', left: '-7.25%', bottom: '-16.3%' }}
      />
    </div>
  );
}
