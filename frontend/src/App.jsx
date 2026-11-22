/**
 * Main App Component
 * 
 * This is the root component that renders the entire dashboard.
 * It manages the main state and handles data fetching from the API.
 */

import { useState, useEffect } from 'react';
import Dashboard from './pages/Dashboard';
import Trends from './pages/Trends';
import Species from './pages/Species';
import { AudioProvider } from './contexts/AudioContext';
import { WatchlistProvider } from './contexts/WatchlistContext';
import NowPlayingBar from './components/NowPlayingBar';
import ErrorBoundary from './components/ErrorBoundary';
import Seasons from './pages/Seasons';
import HeldBack from './pages/HeldBack';
import Watchlist from './pages/Watchlist';
import Learn from './pages/Learn';
import LearnRound from './pages/LearnRound';
import Settings from './pages/Settings';
import { useRoute, navigate, navigateUrl, goBack } from './router';
import { NOTIFICATIONS_EVENT } from './notifications/model';

function App() {
  // The page comes from the URL (src/router.js): today, trends, seasons, species
  const route = useRoute();
  const currentView = route.view;

  // Species page: the scientific name is in the URL; the common name rides in history state, or
  // is looked up when the page was opened from a link or a refresh
  const [lookedUpName, setLookedUpName] = useState(null);
  const speciesSci = route.view === 'species' ? route.scientificName : null;
  const speciesCommon = route.state?.commonName || (lookedUpName?.sci === speciesSci ? lookedUpName.com : null);
  const selectedSpecies = speciesSci && speciesCommon ? { scientificName: speciesSci, commonName: speciesCommon } : null;
  useEffect(() => {
    if (!speciesSci || route.state?.commonName) return;
    let cancelled = false;
    fetch(`/api/phenology/${encodeURIComponent(speciesSci)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => { if (!cancelled) setLookedUpName({ sci: speciesSci, com: p?.commonName || speciesSci }); })
      .catch(() => { if (!cancelled) setLookedUpName({ sci: speciesSci, com: speciesSci }); });
    return () => { cancelled = true; };
  }, [speciesSci, route.state?.commonName]);

  // State for today's detection summary
  const [summary, setSummary] = useState(null);
  
  // State for all today's detections (detailed list)
  const [detections, setDetections] = useState([]);

  // Loading and error states
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Currently selected date for viewing historical data
  const [selectedDate, setSelectedDate] = useState(null);

  // Track last refresh time
  const [lastRefresh, setLastRefresh] = useState(null);

  /**
   * Fetch all the data we need.
   * Today's summary and detection log.
   */
  async function fetchData(showLoading = true) {
    if (showLoading) setLoading(true);

    try {
      // Today's summary and detection log (the rest of the Today page comes from /api/today)
      const [summaryRes, detectionsRes] = await Promise.all([
        fetch('/api/detections/summary/today'),
        fetch('/api/detections/today'),
      ]);
      if (!summaryRes.ok || !detectionsRes.ok) {
        throw new Error('Failed to fetch data from API');
      }
      setSummary(await summaryRes.json());
      setDetections(await detectionsRes.json());
      setLastRefresh(new Date());
      setError(null);
    } catch (err) {
      // Keep the last good data on screen; the page shows a quiet "couldn't refresh" note
      console.error('Error fetching data:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Initial fetch on load
  useEffect(() => {
    fetchData();
  }, []);
  
  // A tapped notification (public/service-worker.js) opens its page in this window
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      if (event.data?.type !== 'NAVIGATE' || typeof event.data.url !== 'string') return;
      navigateUrl(event.data.url);
      window.dispatchEvent(new Event(NOTIFICATIONS_EVENT));
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  // Refresh every 60 s, only on the Today page showing today, and only while the tab is visible
  // (catches up at once when it becomes visible again). The sync brings new data every minute.
  useEffect(() => {
    if (selectedDate || currentView !== 'today') return undefined;
    let timer = null;
    const start = () => { if (!timer) timer = setInterval(() => fetchData(false), 60_000); };
    const stop = () => { clearInterval(timer); timer = null; };
    const onVisibility = () => {
      if (document.hidden) stop();
      else { fetchData(false); start(); }
    };
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [selectedDate, currentView]);

  /**
   * Fetch data for a specific date when user selects a historical date.
   */
  async function fetchDateData(date) {
    setLoading(true);
    setSelectedDate(date);
    
    try {
      const [summaryRes, detectionsRes] = await Promise.all([
        fetch(`/api/detections/summary/date/${date}`),
        fetch(`/api/detections/date/${date}`),
      ]);
      if (!summaryRes.ok || !detectionsRes.ok) throw new Error("Failed to fetch that date");
      setSummary(await summaryRes.json());
      setDetections(await detectionsRes.json());
      setError(null);
    } catch (err) {
      console.error('Error fetching date data:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  /**
   * Reset to today's data
   */
  function resetToToday() {
    setSelectedDate(null);
    // Trigger a refetch by updating state
    window.location.reload();
  }

  // Navigation goes through the URL, so Back, refresh and sharing work
  function handleNavigate(view, species = null) {
    if (view === 'species' && species) {
      navigate({ view: 'species', scientificName: species.scientificName }, { state: { commonName: species.commonName } });
    } else {
      navigate({ view });
    }
  }

  // Back from a species page: browser history, or Today when it was opened directly
  function handleBackFromSpecies() {
    goBack({ view: 'today' });
  }
  
  // Handle species selection from search bar
  function handleSelectSpecies(species) {
    handleNavigate('species', species);
  }

  // Determine which page content to render
  let pageContent;
  
  if (currentView === 'species' && selectedSpecies) {
    pageContent = (
      <Species
        species={selectedSpecies}
        onBack={handleBackFromSpecies}
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
      />
    );
  } else if (currentView === 'species') {
    // Opened from a link: wait the moment it takes to look up the common name
    pageContent = <div className="max-w-7xl mx-auto px-4 py-8"><div className="skeleton h-64 rounded-2xl" /></div>;
  } else if (currentView === 'seasons') {
    pageContent = (
      <Seasons
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
        currentView={currentView}
      />
    );
  } else if (currentView === 'watchlist') {
    pageContent = (
      <Watchlist
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
        currentView={currentView}
      />
    );
  } else if (currentView === 'learn') {
    pageContent = (
      <Learn
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
        currentView={currentView}
      />
    );
  } else if (currentView === 'learnRound') {
    pageContent = <LearnRound unit={route.unit} />;
  } else if (currentView === 'settings') {
    pageContent = (
      <Settings
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
        currentView={currentView}
      />
    );
  } else if (currentView === 'heldback') {
    pageContent = (
      <HeldBack
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
        currentView={currentView}
      />
    );
  } else if (currentView === 'trends') {
    pageContent = (
      <Trends 
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
        currentView={currentView}
      />
    );
  } else {
    pageContent = (
      <Dashboard
        summary={summary}
        detections={detections}
        loading={loading}
        error={error}
        selectedDate={selectedDate}
        onDateSelect={fetchDateData}
        onResetToday={resetToToday}
        lastRefresh={lastRefresh}
        onNavigate={handleNavigate}
        onSelectSpecies={handleSelectSpecies}
        currentView={currentView}
      />
    );
  }

  // Wrap everything in AudioProvider and WatchlistProvider
  // Include NowPlayingBar
  return (
    <AudioProvider>
      <WatchlistProvider>
        <ErrorBoundary
          key={currentView === 'species' ? `species:${selectedSpecies?.scientificName}` : currentView}
          onReset={currentView === 'today' ? undefined : () => handleNavigate('today')}
        >
          {pageContent}
        </ErrorBoundary>
        <NowPlayingBar />
      </WatchlistProvider>
    </AudioProvider>
  );
}

export default App;

