/**
 * Audio Player Component
 * 
 * A simple play button that triggers playback in the global NowPlayingBar.
 * Requires species info to be passed so the bar can display it.
 */

import { useAudio } from '../contexts/AudioContext';

function AudioPlayer({ fileName, commonName, scientificName, size = 'small' }) {
  const { playTrack, currentTrack, isPlaying } = useAudio();
  
  // Size variants
  const sizes = {
    small: 'w-8 h-8',
    medium: 'w-10 h-10'
  };
  
  // Check if this track is currently playing
  const isThisPlaying = currentTrack?.fileName === fileName && isPlaying;
  
  const handleClick = () => {
    if (!fileName) return;
    playTrack(fileName, commonName || 'Unknown Species', scientificName || 'Unknown');
  };

  // Don't render if no filename
  if (!fileName) {
    return null;
  }

  return (
    <button
      onClick={handleClick}
      className={`${sizes[size]} rounded-full flex items-center justify-center transition-all ${
        isThisPlaying 
          ? 'bg-accent text-on-accent shadow-md' 
          : 'bg-sunken text-ink-2 hover:bg-accent-soft'
      }`}
      title={isThisPlaying ? 'Playing' : 'Play recording'}
    >
      {isThisPlaying ? (
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
        </svg>
      ) : (
        <svg className="w-4 h-4 translate-x-[1px]" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
      )}
    </button>
  );
}

export default AudioPlayer;
