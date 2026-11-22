/**
 * Watchlist Context
 * 
 * Provides global watchlist state management.
 * Manages the list of species in the user's watchlist and provides
 * functions to add, remove, and check watchlist status.
 */

import { createContext, useContext, useState, useEffect, useCallback } from 'react';

// Create the context
const WatchlistContext = createContext(null);

/**
 * Watchlist Provider Component
 * Wrap your app with this to enable watchlist functionality
 */
export function WatchlistProvider({ children }) {
  // Watchlist state - array of species objects
  const [watchlist, setWatchlist] = useState([]);
  
  // Loading and error states
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  /**
   * Fetch the watchlist from the API
   */
  const fetchWatchlist = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch('/api/watchlist');
      
      if (!response.ok) {
        throw new Error('Failed to fetch watchlist');
      }
      
      const data = await response.json();
      setWatchlist(data.species || []);
    } catch (err) {
      console.error('Error fetching watchlist:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);
  
  /**
   * Add a species to the watchlist
   */
  const addToWatchlist = useCallback(async (scientificName, commonName) => {
    try {
      const response = await fetch('/api/watchlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ scientificName, commonName })
      });
      
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to add to watchlist');
      }
      
      // Refetch watchlist to update state
      await fetchWatchlist();
      
      return { success: true };
    } catch (err) {
      console.error('Error adding to watchlist:', err);
      return { success: false, error: err.message };
    }
  }, [fetchWatchlist]);
  
  /**
   * Remove a species from the watchlist
   */
  const removeFromWatchlist = useCallback(async (scientificName) => {
    try {
      const response = await fetch(`/api/watchlist/${encodeURIComponent(scientificName)}`, {
        method: 'DELETE'
      });
      
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to remove from watchlist');
      }
      
      // Refetch watchlist to update state
      await fetchWatchlist();
      
      return { success: true };
    } catch (err) {
      console.error('Error removing from watchlist:', err);
      return { success: false, error: err.message };
    }
  }, [fetchWatchlist]);
  
  /**
   * Turn notifications for one watched species on or off (optimistic, refetched after)
   */
  const setNotify = useCallback(async (scientificName, notify) => {
    setWatchlist((list) => list.map((s) => (s.scientificName === scientificName ? { ...s, notify } : s)));
    try {
      const response = await fetch(`/api/watchlist/${encodeURIComponent(scientificName)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notify }),
      });
      if (!response.ok) throw new Error('Failed to update watchlist');
      return { success: true };
    } catch (err) {
      await fetchWatchlist();
      return { success: false, error: err.message };
    }
  }, [fetchWatchlist]);

  /**
   * Check if a species is in the watchlist
   */
  const isInWatchlist = useCallback((scientificName) => {
    return watchlist.some(
      species => species.scientificName.toLowerCase() === scientificName.toLowerCase()
    );
  }, [watchlist]);
  
  /**
   * Toggle a species in/out of the watchlist
   */
  const toggleWatchlist = useCallback(async (scientificName, commonName) => {
    if (isInWatchlist(scientificName)) {
      return await removeFromWatchlist(scientificName);
    } else {
      return await addToWatchlist(scientificName, commonName);
    }
  }, [isInWatchlist, addToWatchlist, removeFromWatchlist]);
  
  // Initial fetch on mount
  useEffect(() => {
    fetchWatchlist();
  }, [fetchWatchlist]);
  
  // Context value
  const value = {
    // State
    watchlist,
    loading,
    error,
    
    // Computed
    count: watchlist.length,
    
    // Actions
    addToWatchlist,
    removeFromWatchlist,
    isInWatchlist,
    toggleWatchlist,
    setNotify,
    refetch: fetchWatchlist
  };
  
  return (
    <WatchlistContext.Provider value={value}>
      {children}
    </WatchlistContext.Provider>
  );
}

/**
 * Hook to access the watchlist context
 */
export function useWatchlist() {
  const context = useContext(WatchlistContext);
  if (!context) {
    throw new Error('useWatchlist must be used within a WatchlistProvider');
  }
  return context;
}

export default WatchlistContext;

