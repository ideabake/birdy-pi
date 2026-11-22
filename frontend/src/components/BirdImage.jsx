/**
 * Bird Image Component
 * 
 * Fetches and displays a bird image from Wikipedia.
 * Shows a placeholder while loading and if no image is found.
 */

import { useState, useEffect } from 'react';

// Cache images in memory to avoid repeated API calls during the session
const imageCache = new Map();

function BirdImage({ scientificName, size = 'medium', className = '', square = false }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Size presets
  const sizes = {
    small: 'w-8 h-8',
    medium: 'w-12 h-12',
    large: 'w-16 h-16',
    fill: 'w-full h-full'
  };
  
  // Shape class - circular by default, square when specified
  const shapeClass = square ? '' : 'rounded-full';

  useEffect(() => {
    // Skip if no scientific name provided
    if (!scientificName) {
      setLoading(false);
      return;
    }

    // Check local cache first
    if (imageCache.has(scientificName)) {
      setImageUrl(imageCache.get(scientificName));
      setLoading(false);
      return;
    }

    // Fetch from our backend (which caches Wikipedia results)
    async function fetchImage() {
      try {
        const response = await fetch(`/api/images/${encodeURIComponent(scientificName)}`);
        
        if (!response.ok) {
          throw new Error('Failed to fetch image');
        }
        
        const data = await response.json();
        
        // Cache the result
        imageCache.set(scientificName, data.imageUrl);
        setImageUrl(data.imageUrl);
      } catch (err) {
        console.error(`Error fetching image for ${scientificName}:`, err);
        setError(true);
        imageCache.set(scientificName, null);
      } finally {
        setLoading(false);
      }
    }

    fetchImage();
  }, [scientificName]);

  const sizeClass = sizes[size] || sizes.medium;

  // Loading state - show a subtle placeholder
  if (loading) {
    return (
      <div 
        className={`${sizeClass} ${shapeClass} skeleton flex-shrink-0 ${className}`}
      />
    );
  }

  // No image found - show a bird icon placeholder
  if (!imageUrl || error) {
    return (
      <div 
        className={`${sizeClass} ${shapeClass} bg-sunken flex items-center justify-center flex-shrink-0 ${className}`}
      >
        <svg 
          className="w-1/2 h-1/2 text-ink-3" 
          fill="currentColor" 
          viewBox="0 0 24 24"
        >
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
        </svg>
      </div>
    );
  }

  // Show the actual image
  return (
    <img
      src={imageUrl}
      alt={scientificName}
      className={`${sizeClass} ${shapeClass} object-cover flex-shrink-0 bg-sunken ${className}`}
      onError={() => {
        setError(true);
        setImageUrl(null);
      }}
    />
  );
}

export default BirdImage;

