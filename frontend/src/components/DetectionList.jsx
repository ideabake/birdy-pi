/**
 * Detection List Component
 * 
 * Displays a chronological list of all bird detections,
 * showing the time and species for each detection.
 */

import { useState } from 'react';
import BirdImage from './BirdImage';
import AudioPlayer from './AudioPlayer';
import LikelihoodChip from './ui/LikelihoodChip';
import Card from './Card';

function DetectionList({ detections, onSpeciesClick }) {
  // State for showing more/less detections
  const [showAll, setShowAll] = useState(false);
  
  // Initially show only the first 10 detections
  const INITIAL_COUNT = 10;
  const displayedDetections = showAll ? detections : detections.slice(0, INITIAL_COUNT);
  const hasMore = detections.length > INITIAL_COUNT;

  if (!detections || detections.length === 0) {
    return (
      <section>
        <h2 className="font-display text-2xl text-ink font-semibold tracking-tight mb-4">
          Detection Timeline
        </h2>
        <Card variant="compact" padding="lg" className="text-center">
          <p className="text-ink-2">No detections to display.</p>
        </Card>
      </section>
    );
  }

  return (
    <section>
      <h2 className="font-display text-2xl text-ink font-semibold tracking-tight mb-4">
        Detection Timeline
        <span className="text-ink-3 text-lg ml-2">({detections.length} total)</span>
      </h2>
      
      <div className="trail-card overflow-hidden">
        {/* Timeline list */}
        <ul className="divide-y divide-grid">
          {displayedDetections.map((detection, index) => (
            <DetectionItem 
              key={`${detection.time}-${detection.commonName}-${index}`}
              detection={detection}
              onSpeciesClick={onSpeciesClick}
            />
          ))}
        </ul>
        
        {/* Show more/less button */}
        {hasMore && (
          <div className="p-4 border-t border-line bg-sunken">
            <button
              onClick={() => setShowAll(!showAll)}
              className="w-full text-center text-ink-2 hover:text-ink font-medium transition-colors"
            >
              {showAll 
                ? 'Show less' 
                : `Show all ${detections.length} detections`
              }
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Individual Detection Item
 */
function DetectionItem({ detection, onSpeciesClick }) {
  // Format confidence as a percentage
  const confidence = Math.round(detection.confidence * 100);
  
  // Determine confidence indicator color
  let confidenceColor = 'bg-accent'; // High confidence (>70%)
  if (confidence < 50) {
    confidenceColor = 'bg-ink-3'; // Low confidence
  } else if (confidence < 70) {
    confidenceColor = 'bg-accent/50'; // Medium confidence
  }

  const handleSpeciesClick = () => {
    if (onSpeciesClick) {
      onSpeciesClick({ commonName: detection.commonName, scientificName: detection.scientificName });
    }
  };

  return (
    <li className="flex items-center gap-3 p-4 hover:bg-sunken transition-colors">
      {/* Time */}
      <div className="flex-shrink-0 w-16 text-sm font-medium text-ink-2">
        {formatTime(detection.time)}
      </div>
      
      {/* Bird image - clickable */}
      <button onClick={handleSpeciesClick} className="focus:outline-none">
        <BirdImage scientificName={detection.scientificName} size="small" className="hover:ring-2 hover:ring-accent transition-all" />
      </button>
      
      {/* Bird name - clickable */}
      <button onClick={handleSpeciesClick} className="flex-1 min-w-0 text-left focus:outline-none group">
        <p className="font-medium text-ink truncate group-hover:text-ink-2 transition-colors">
          {detection.commonName}
        </p>
        <p className="text-sm text-ink-3 italic truncate">
          {detection.scientificName}
        </p>
      </button>
      
      {/* Play button */}
      <AudioPlayer 
        fileName={detection.fileName} 
        commonName={detection.commonName}
        scientificName={detection.scientificName}
        size="small" 
      />
      
      {/* Likelihood (is this bird expected here now?) and confidence (is BirdNET sure of the sound?) */}
      <div className="flex-shrink-0 flex items-center gap-1.5">
        <LikelihoodChip score={detection.likelihood} band={detection.likelihoodBand} compact className="hidden min-[420px]:inline-flex" />
        <span className={`inline-block px-2 py-1 text-xs font-medium rounded-full ${
          confidence >= 70 
            ? 'bg-sunken text-ink-2'
            : confidence >= 50
            ? 'bg-sunken text-ink-2'
            : 'bg-sunken text-ink-2'
        }`}>
          {confidence}%
        </span>
      </div>
    </li>
  );
}

/**
 * Format a time string (HH:MM:SS) to 12-hour format
 */
function formatTime(timeStr) {
  // Check if timeStr exists and is a valid string with colons
  if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) {
    return '';
  }
  
  const parts = timeStr.split(':');
  if (parts.length < 2) return '';
  
  const [hours, minutes] = parts;
  const hourNum = parseInt(hours);
  
  if (isNaN(hourNum)) return '';
  
  return `${String(hourNum).padStart(2, "0")}:${minutes}`; // 24-hour, one format everywhere
}

export default DetectionList;

