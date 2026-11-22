/**
 * SpeciesSearch Component
 * 
 * A search input with type-ahead suggestions for bird species.
 * Fetches species list from the API and filters as the user types.
 * Supports keyboard navigation (arrow keys + Enter) and mouse selection.
 */

import { useState, useEffect, useRef } from 'react';
import { cn } from '../utils/cn';
import BirdImage from './BirdImage';

function SpeciesSearch({ onSelectSpecies, className = '', placeholder = 'Search species...' }) {
  // Search input value
  const [query, setQuery] = useState('');
  
  // All available species (fetched from API)
  const [allSpecies, setAllSpecies] = useState([]);
  
  // Filtered suggestions based on query
  const [suggestions, setSuggestions] = useState([]);
  
  // Whether the dropdown is visible
  const [isOpen, setIsOpen] = useState(false);
  
  // Currently highlighted suggestion index (for keyboard nav)
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  
  // Loading state
  const [loading, setLoading] = useState(true);
  
  // Refs for click outside detection and focus management
  const containerRef = useRef(null);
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
      setIsOpen(false);
      return;
    }

    const lowerQuery = query.toLowerCase();
    
    // Filter species matching common or scientific name
    const filtered = allSpecies
      .filter(species => 
        species.commonName?.toLowerCase().includes(lowerQuery) ||
        species.scientificName?.toLowerCase().includes(lowerQuery)
      )
      .slice(0, 6); // Limit to 6 suggestions

    setSuggestions(filtered);
    setIsOpen(filtered.length > 0);
    setHighlightedIndex(-1);
  }, [query, allSpecies]);

  // Handle click outside to close dropdown
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle keyboard navigation
  function handleKeyDown(event) {
    if (!isOpen) {
      // Open dropdown on arrow down if we have a query
      if (event.key === 'ArrowDown' && query.trim()) {
        setIsOpen(suggestions.length > 0);
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setHighlightedIndex(prev => 
          prev < suggestions.length - 1 ? prev + 1 : prev
        );
        break;
        
      case 'ArrowUp':
        event.preventDefault();
        setHighlightedIndex(prev => prev > 0 ? prev - 1 : -1);
        break;
        
      case 'Enter':
        event.preventDefault();
        if (highlightedIndex >= 0 && suggestions[highlightedIndex]) {
          selectSpecies(suggestions[highlightedIndex]);
        }
        break;
        
      case 'Escape':
        setIsOpen(false);
        setHighlightedIndex(-1);
        break;
    }
  }

  // Handle species selection
  function selectSpecies(species) {
    setQuery('');
    setIsOpen(false);
    setSuggestions([]);
    setHighlightedIndex(-1);
    
    // Call the parent handler with the selected species
    onSelectSpecies(species);
  }

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      {/* Search input */}
      <div className="relative">
        {/* Search icon */}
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
          onKeyDown={handleKeyDown}
          onFocus={() => query.trim() && suggestions.length > 0 && setIsOpen(true)}
          placeholder={loading ? 'Loading...' : placeholder}
          disabled={loading}
          className={cn(
            'w-full pl-9 pr-3 py-2.5 text-sm',
            'bg-sunken border border-transparent rounded-lg',
            'text-ink-2 placeholder-ink-2',
            'focus:outline-none focus:bg-surface focus:border-accent focus:ring-1 focus:ring-accent',
            'transition-all duration-150',
            loading && 'opacity-50 cursor-not-allowed'
          )}
        />
        
        {/* Clear button - show when there's text */}
        {query && (
          <button
            onClick={() => {
              setQuery('');
              setSuggestions([]);
              setIsOpen(false);
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-3 hover:text-ink-2 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Suggestions dropdown */}
      {isOpen && suggestions.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-surface rounded-lg shadow-lg border border-line py-1 z-50 overflow-hidden">
          {suggestions.map((species, index) => (
            <button
              key={species.scientificName}
              onClick={() => selectSpecies(species)}
              onMouseEnter={() => setHighlightedIndex(index)}
              className={cn(
                'w-full text-left px-3 py-2 flex items-center gap-3 transition-colors',
                index === highlightedIndex
                  ? 'bg-sunken'
                  : 'hover:bg-sunken'
              )}
            >
              {/* Small bird image */}
              <BirdImage 
                scientificName={species.scientificName} 
                size="small"
              />
              
              {/* Species name */}
              <div className="min-w-0 flex-1">
                <div className="font-medium text-ink truncate">
                  {species.commonName}
                </div>
                <div className="text-xs text-ink-3 italic truncate">
                  {species.scientificName}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      
      {/* No results message */}
      {isOpen && query.trim() && suggestions.length === 0 && !loading && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-surface rounded-lg shadow-lg border border-line py-3 px-4 z-50">
          <p className="text-sm text-ink-3 text-center">
            No species found for "{query}"
          </p>
        </div>
      )}
    </div>
  );
}

export default SpeciesSearch;

