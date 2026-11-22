/**
 * MobileSpeciesSearch Component
 * 
 * A full-screen search overlay for mobile devices.
 * Opens from a search icon button and provides species search functionality.
 */

import { useState, useEffect, useRef } from 'react';
import { cn } from '../utils/cn';
import BirdImage from './BirdImage';

function MobileSpeciesSearch({ onSelectSpecies }) {
  // Whether the overlay is open
  const [isOverlayOpen, setIsOverlayOpen] = useState(false);
  
  // Search input value
  const [query, setQuery] = useState('');
  
  // All available species (fetched from API)
  const [allSpecies, setAllSpecies] = useState([]);
  
  // Filtered suggestions based on query
  const [suggestions, setSuggestions] = useState([]);
  
  // Loading state
  const [loading, setLoading] = useState(true);
  
  // Ref for input focus
  const inputRef = useRef(null);

  // Fetch species list on mount
  useEffect(() => {
    async function fetchSpecies() {
      try {
        const response = await fetch('/api/likelihood/species');
        if (response.ok) {
          const data = await response.json();
          setAllSpecies(data.species || []);
        }
      } catch (error) {
        console.error('Failed to fetch species list:', error);
      } finally {
        setLoading(false);
      }
    }
    
    fetchSpecies();
  }, []);

  // Filter suggestions when query changes
  useEffect(() => {
    if (!query.trim()) {
      setSuggestions([]);
      return;
    }

    const lowerQuery = query.toLowerCase();
    
    // Filter species matching common or scientific name
    const filtered = allSpecies
      .filter(species => 
        species.commonName?.toLowerCase().includes(lowerQuery) ||
        species.scientificName?.toLowerCase().includes(lowerQuery)
      )
      .slice(0, 8); // Show more on mobile

    setSuggestions(filtered);
  }, [query, allSpecies]);


  // Handle species selection
  function selectSpecies(species) {
    setQuery('');
    setSuggestions([]);
    setIsOverlayOpen(false);
    onSelectSpecies(species);
  }

  // Close overlay
  function closeOverlay() {
    setIsOverlayOpen(false);
    setQuery('');
    setSuggestions([]);
  }

  return (
    <>
      {/* Search icon button - visible on mobile only */}
      <button
        onClick={() => setIsOverlayOpen(true)}
        className="lg:hidden p-2.5 bg-sunken hover:bg-accent-soft text-ink-2 rounded-full transition-colors"
        aria-label="Search species"
      >
        <svg 
          className="w-5 h-5"
          fill="none" 
          stroke="currentColor" 
          viewBox="0 0 24 24"
        >
          <path 
            strokeLinecap="round" 
            strokeLinejoin="round" 
            strokeWidth={2} 
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" 
          />
        </svg>
      </button>

      {/* Full-screen overlay */}
      {isOverlayOpen && (
        <div className="fixed inset-0 z-[100] bg-surface lg:hidden">
          {/* Header with search input and close button */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-line bg-surface">
            {/* Back/close button */}
            <button
              onClick={closeOverlay}
              className="p-2 -ml-2 text-ink-2 hover:text-ink transition-colors"
              aria-label="Close search"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            
            {/* Search input */}
            <div className="flex-1 relative">
              <svg 
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-2 pointer-events-none"
                fill="none" 
                stroke="currentColor" 
                viewBox="0 0 24 24"
              >
                <path 
                  strokeLinecap="round" 
                  strokeLinejoin="round" 
                  strokeWidth={2} 
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" 
                />
              </svg>
              
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={loading ? 'Loading...' : 'Search species...'}
                disabled={loading}
                autoFocus
                className={cn(
                  'w-full pl-10 pr-10 py-2.5 text-base',
                  'bg-sunken border border-line rounded-lg',
                  'text-ink-2 placeholder-ink-2',
                  'focus:outline-none focus:bg-surface focus:border-accent focus:ring-1 focus:ring-accent',
                  loading && 'opacity-50'
                )}
              />
              
              {/* Clear button */}
              {query && (
                <button
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-ink-3 hover:text-ink-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>
          
          {/* Search results */}
          <div className="overflow-y-auto bg-surface" style={{ height: 'calc(100vh - 65px)' }}>
            {/* Show suggestions */}
            {suggestions.length > 0 && (
              <div className="py-2">
                {suggestions.map((species) => (
                  <button
                    key={species.scientificName}
                    onClick={() => selectSpecies(species)}
                    className="w-full text-left px-4 py-3 flex items-center gap-4 hover:bg-sunken active:bg-sunken transition-colors"
                  >
                    {/* Bird image */}
                    <BirdImage 
                      scientificName={species.scientificName} 
                      size="large"
                    />
                    
                    {/* Species name */}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-ink text-base">
                        {species.commonName}
                      </div>
                      <div className="text-sm text-ink-3 italic">
                        {species.scientificName}
                      </div>
                    </div>
                    
                    {/* Arrow indicator */}
                    <svg className="w-5 h-5 text-ink-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                ))}
              </div>
            )}
            
            {/* No results */}
            {query.trim() && suggestions.length === 0 && !loading && (
              <div className="px-4 py-8 text-center">
                <svg className="w-12 h-12 mx-auto text-accent mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <p className="text-ink-2 font-medium">No species found</p>
                <p className="text-ink-3 text-sm mt-1">Try a different search term</p>
              </div>
            )}
            
            {/* Empty state - prompt to search */}
            {!query.trim() && !loading && (
              <div className="px-4 py-8 text-center">
                <svg className="w-12 h-12 mx-auto text-accent mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <p className="text-ink-2 font-medium">Search for a species</p>
                <p className="text-ink-3 text-sm mt-1">Type a bird name to find it</p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default MobileSpeciesSearch;

