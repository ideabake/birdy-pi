/**
 * Hero Detection Component
 * 
 * A prominent card showing the most recent bird detection.
 * Displayed at the top of the dashboard.
 */

import { useState, useEffect } from 'react';
import { useAudio } from '../contexts/AudioContext';
import { LikelihoodBars } from './ui/LikelihoodChip';
import { BANDS, bandOf, likelihoodTitle } from '../likelihood/model';
import SpottedButton from './SpottedButton';

/**
 * Large audio player button for the hero card
 * Uses the global audio context for playback
 */
function HeroAudioPlayer({ fileName, commonName, scientificName }) {
  const { playTrack, currentTrack, isPlaying } = useAudio();
  
  // Check if this track is currently playing
  const isThisPlaying = currentTrack?.fileName === fileName && isPlaying;
  
  const handleClick = () => {
    if (!fileName) return;
    playTrack(fileName, commonName, scientificName);
  };

  return (
    <button
      onClick={handleClick}
      className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center transition-all shadow-lg ${
        isThisPlaying 
          ? 'bg-surface text-ink' 
          : 'bg-accent hover:bg-accent-strong text-on-accent'
      }`}
      title={isThisPlaying ? 'Playing' : 'Play bird call'}
    >
      {isThisPlaying ? (
        <svg className="w-10 h-10 sm:w-12 sm:h-12" fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
        </svg>
      ) : (
        <svg className="w-10 h-10 sm:w-12 sm:h-12 translate-x-[1px]" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
      )}
    </button>
  );
}

function HeroDetection({ recentDetections, onSpeciesClick, latest = null, isToday = true, date = null }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [imageError, setImageError] = useState(false);
  
  // Get the first detection (most recent)
  const detection = recentDetections?.[0];

  useEffect(() => {
    if (!detection?.scientificName) return;

    setImageUrl(null);
    setImageError(false);

    async function fetchImage() {
      try {
        const response = await fetch(`/api/images/${encodeURIComponent(detection.scientificName)}`);
        if (response.ok) {
          const data = await response.json();
          if (data.imageUrl) {
            setImageUrl(data.imageUrl);
          }
        }
      } catch (err) {
        console.error('Error fetching hero image:', err);
      }
    }

    fetchImage();
  }, [detection?.scientificName, detection?.fileName]);

  // Don't render if no detection
  if (!detection) {
    return null;
  }

  // Format the time nicely
  const timeStr = formatTime(detection.time);
  const ago = latest && latest.fileName === detection.fileName ? latest.minutesAgo : null;
  const eyebrow = !isToday ? "Last heard that day" : ago != null && ago <= 30 ? "Just heard" : "Last heard";
  const agoText = ago == null ? null : ago < 1 ? "just now" : ago < 60 ? `${ago} min ago` : null;
  const notable = latest && latest.fileName === detection.fileName ? latest.notable : null;
  const confidence = Math.round((detection.confidence || 0) * 100);
  const isLatest = latest && latest.fileName === detection.fileName;
  const likelihood = isLatest && latest.likelihood != null
    ? { score: latest.likelihood, band: latest.likelihoodBand ?? bandOf(latest.likelihood) }
    : null;

  return (
    <div className="relative overflow-hidden rounded-2xl field-bg text-white mb-8 shadow-sm">
      {/* Background image with overlay */}
      {imageUrl && !imageError && (
        <div 
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage: `url(${imageUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: 'blur(8px)',
            transform: 'scale(1.1)'
          }}
        />
      )}
      
      {/* Content */}
      <div className="relative p-6 sm:p-8 lg:p-10 flex flex-col sm:flex-row items-center gap-6 lg:gap-8">
        {/* Bird image */}
        <div className="flex-shrink-0">
          {imageUrl && !imageError ? (
            <img 
              src={imageUrl} 
              alt={detection.commonName}
              onError={() => setImageError(true)}
              className="w-28 h-28 sm:w-36 sm:h-36 lg:w-44 lg:h-44 rounded-2xl object-cover border-4 border-white shadow-lg"
            />
          ) : (
            <div className="w-28 h-28 sm:w-36 sm:h-36 lg:w-44 lg:h-44 rounded-2xl bg-white/10 flex items-center justify-center border-4 border-white/20">
              <svg className="w-16 h-16 lg:w-20 lg:h-20 text-white/60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </div>
          )}
        </div>
        
        {/* Text content */}
        <div className="flex-1 text-center sm:text-left">
          <p className="inline-flex items-center gap-2 bg-surface text-accent t-eyebrow px-3 py-1 rounded-full mb-2">
            <span className="w-2 h-2 rounded-full bg-accent" />
            {eyebrow}
          </p>
          <button 
            onClick={() => onSpeciesClick && onSpeciesClick({ commonName: detection.commonName, scientificName: detection.scientificName })}
            className="block mx-auto sm:mx-0 text-center sm:text-left group rounded-sm"
          >
            <h2 className="font-display text-3xl sm:text-5xl font-semibold mb-1 group-hover:text-white/80 transition-colors">
              {detection.commonName}
            </h2>
            <p className="text-white/70 italic mb-4 group-hover:text-white/80 transition-colors text-center sm:text-left">
              {detection.scientificName}
            </p>
          </button>
          
          <div className="flex flex-wrap justify-center sm:justify-start items-center gap-2 text-sm">
            {/* Saw it with your own eyes? Logs a sighting (now, or at the detection's time on a past day) */}
            <SpottedButton
              scientificName={detection.scientificName}
              commonName={detection.commonName}
              date={isToday ? undefined : date ?? undefined}
              time={isToday ? undefined : detection.time}
            />
            <span className="flex items-center gap-2 bg-white/15 font-semibold px-3 py-1.5 rounded-full">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {timeStr}{agoText && <span className="font-normal opacity-80">&nbsp;· {agoText}</span>}
            </span>
            {/* BirdNET's confidence and the likelihood score in one chip */}
            <span
              className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-full"
              title={[`BirdNET confidence ${confidence}%`, likelihood && likelihoodTitle(likelihood.score, likelihood.band)].filter(Boolean).join(' · ')}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {confidence}%
              {likelihood && (
                <>
                  <span className="opacity-60" aria-hidden="true">·</span>
                  <LikelihoodBars band={likelihood.band} tone="field" />
                  {BANDS[likelihood.band]?.label}
                </>
              )}
            </span>
            {notable && (
              <span className="flex items-center gap-2 bg-white text-field font-semibold px-3 py-1.5 rounded-full">{notable}</span>
            )}
          </div>
                </div>
        
        {/* Large play button on the right */}
        {detection.fileName && (
          <div className="flex-shrink-0">
            <HeroAudioPlayer 
              fileName={detection.fileName}
              commonName={detection.commonName}
              scientificName={detection.scientificName}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Format a time string (HH:MM:SS) to 12-hour format
 */
/** 24-hour "HH:MM" (DESIGN_SYSTEM.md: one time format) */
function formatTime(timeStr) {
  if (!timeStr || typeof timeStr !== "string" || !timeStr.includes(":")) return "";
  return timeStr.slice(0, 5);
}

export default HeroDetection;
