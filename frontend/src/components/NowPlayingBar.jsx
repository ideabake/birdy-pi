/**
 * Now Playing Bar Component
 * 
 * A Spotify-style floating audio player bar that appears at the bottom
 * of the screen when audio is playing or paused.
 * Features a blurred bird image background similar to the hero card.
 */

import { useState, useEffect } from 'react';
import { useAudio } from '../contexts/AudioContext';
import BirdImage from './BirdImage';
import RecordingShareMenu from './share/RecordingShareMenu';
import { PiExportBold } from 'react-icons/pi';

/**
 * Format seconds to MM:SS display
 */
function formatTime(seconds) {
  if (!seconds || isNaN(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function NowPlayingBar() {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    isLive,
    currentTime,
    duration,
    togglePlayPause,
    seek,
    closePlayer
  } = useAudio();
  
  // State for background image
  const [imageUrl, setImageUrl] = useState(null);
  
  // Share menu for the current recording (closes when the track changes)
  const [isShareOpen, setIsShareOpen] = useState(false);
  useEffect(() => { setIsShareOpen(false); }, [currentTrack?.fileName, isLive]);
  
  // Fetch bird image when track changes (not for the live stream)
  useEffect(() => {
    if (!currentTrack?.scientificName || isLive) {
      setImageUrl(null);
      return;
    }
    
    async function fetchImage() {
      try {
        const response = await fetch(`/api/images/${encodeURIComponent(currentTrack.scientificName)}`);
        if (response.ok) {
          const data = await response.json();
          if (data.imageUrl) {
            // As given: Wikimedia rejects thumbnail widths outside its fixed set (400px fails)
            setImageUrl(data.imageUrl);
          }
        }
      } catch (err) {
        console.error('Error fetching image for now playing bar:', err);
      }
    }
    
    fetchImage();
  }, [currentTrack?.scientificName, isLive]);
  
  // Don't render if no track is loaded
  if (!currentTrack) {
    return null;
  }
  
  // Calculate progress percentage
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  
  // Handle progress bar click
  const handleProgressClick = (e) => {
    e.stopPropagation();
    const bar = e.currentTarget;
    const rect = bar.getBoundingClientRect();
    const clickPosition = (e.clientX - rect.left) / rect.width;
    seek(Math.max(0, Math.min(1, clickPosition)));
  };
  
  return (
      <div className="fixed bottom-4 left-0 right-0 z-50 animate-slide-up flex justify-center px-4">
      {/* Wrapper for positioning the share menu relative to the player */}
      <div className="relative w-full max-w-xl">
        {isShareOpen && !isLive && (
          <RecordingShareMenu track={currentTrack} onClose={() => setIsShareOpen(false)} />
        )}
        {/* Main player bar with overflow-hidden for blur effect */}
        <div className="relative overflow-hidden shadow-xl ring-1 ring-on-player/10 bg-player text-on-player rounded-2xl">
          {/* Blurred background image (only for recorded tracks) */}
          {imageUrl && !isLive && (
            <div 
              className="absolute inset-0 opacity-40"
              style={{
                backgroundImage: `url(${imageUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                filter: 'blur(12px)',
                transform: 'scale(1.2)'
              }}
            />
          )}
        
        {/* Progress bar - only for recorded tracks */}
        {!isLive ? (
          <div 
            className="relative h-1.5 bg-on-player/20 cursor-pointer group"
            onClick={handleProgressClick}
          >
            {/* Progress fill */}
            <div 
              className="h-full bg-on-player transition-all duration-100 group-hover:bg-on-player/80 relative z-10"
              style={{ width: `${progress}%` }}
            />
          </div>
        ) : (
          /* Live indicator bar */
          <div className="relative h-1.5 bg-live/50">
            <div className="h-full bg-live" style={{ width: '100%' }} />
          </div>
        )}
        
        {/* Main bar content */}
        <div className="relative px-4 py-3">
          <div className="flex items-center gap-4">
            {/* Bird image or Live icon */}
            <div className="flex-shrink-0">
              {isLive ? (
                /* Radio/waveform icon for live stream */
                <div className="w-12 h-12 rounded-full bg-live/20 ring-2 ring-live/50 flex items-center justify-center">
                  <svg className="w-6 h-6 text-live" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5z"/>
                    <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
                  </svg>
                </div>
              ) : (
                <BirdImage 
                  scientificName={currentTrack.scientificName}
                  size="small"
                  className="w-12 h-12 ring-2 ring-on-player/30"
                />
              )}
            </div>
            
            {/* Track info */}
            <div className="flex-1 min-w-0">
              <p className="font-medium text-on-player truncate">
                {isLive ? 'Live Stream' : currentTrack.commonName}
              </p>
              {isLive ? (
                <p className="text-sm text-on-player/70 truncate">
                  Listening to garden audio
                </p>
              ) : (
                <p className="text-sm text-on-player/70 truncate italic">
                  {currentTrack.scientificName}
                </p>
              )}
            </div>
            
            {/* Time display or LIVE badge */}
            {isLive ? (
              <div className="hidden sm:flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-live/20 text-live text-sm font-medium">
                  <span className="w-2 h-2 rounded-full bg-live animate-pulse" />
                  LIVE
                </span>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2 text-sm text-on-player/70 font-mono">
                <span>{formatTime(currentTime)}</span>
                <span className="text-on-player/50">/</span>
                <span>{formatTime(duration)}</span>
              </div>
            )}
            
            {/* Share the recording as a file (not the live stream) */}
            {!isLive && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsShareOpen(prev => !prev);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                  isShareOpen ? 'text-on-player bg-on-player/15' : 'text-on-player/60 hover:text-on-player hover:bg-on-player/10'
                }`}
                title="Share recording"
                aria-label="Share recording"
                aria-expanded={isShareOpen}
              >
                <PiExportBold className="w-[18px] h-[18px]" />
              </button>
            )}

            {/* Play/Pause button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                togglePlayPause();
              }}
              disabled={isLoading}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-all shadow-lg ${
                isPlaying 
                  ? isLive 
                    ? 'bg-live text-player hover:bg-live' 
                    : 'bg-on-player text-player hover:bg-on-player/90' 
                  : 'bg-on-player/20 text-on-player hover:bg-on-player/30'
              } ${isLoading ? 'opacity-50 cursor-wait' : ''}`}
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : isPlaying ? (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                </svg>
              ) : (
                <svg className="w-5 h-5 translate-x-[1px]" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>
            
            {/* Close button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                closePlayer();
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-player/60 hover:text-on-player hover:bg-on-player/10 transition-colors"
              title="Close player"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}

export default NowPlayingBar;
