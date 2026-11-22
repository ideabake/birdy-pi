/**
 * Species Detail Page
 * 
 * Shows detailed statistics, trends, and audio recordings for a specific bird species.
 */

import { useState, useEffect } from 'react';
import BirdImage from '../components/BirdImage';
import AudioPlayer from '../components/AudioPlayer';
import LikelihoodChip from '../components/ui/LikelihoodChip';
import PeriodSelector from '../components/PeriodSelector';
import StatCard from '../components/StatCard';
import Card from '../components/Card';
import { AppHeader, AppFooter } from '../components/layout';
import SeasonProfile from '../components/seasons/SeasonProfile';
import SightingsLog from '../components/species/SightingsLog';
import SpottedButton from '../components/SpottedButton';
import { useWatchlist } from '../contexts/WatchlistContext';

function Species({ species, onBack, onNavigate, onSelectSpecies }) {
  // Period selector (in days)
  const [periodDays, setPeriodDays] = useState(30);
  
  // Data states
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Species info from iNaturalist
  const [speciesInfo, setSpeciesInfo] = useState(null);
  const [speciesInfoLoading, setSpeciesInfoLoading] = useState(true);
  
  // Watchlist state
  const { isInWatchlist, toggleWatchlist } = useWatchlist();
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const inWatchlist = isInWatchlist(species.scientificName);

  const periodOptions = [
    { value: 7, label: 'Last 7 days' },
    { value: 14, label: 'Last 14 days' },
    { value: 30, label: 'Last 30 days' },
    { value: 90, label: 'Last 3 months' },
    { value: 0, label: 'All Time' }
  ];

  // Fetch species data
  useEffect(() => {
    async function fetchSpeciesData() {
      setLoading(true);
      setError(null);
      
      try {
        const response = await fetch(
          `/api/detections/species/${encodeURIComponent(species.scientificName)}/stats?days=${periodDays}`
        );
        
        if (!response.ok) {
          throw new Error('Failed to fetch species data');
        }
        
        const data = await response.json();
        setStats(data);
      } catch (err) {
        console.error('Error fetching species data:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    
    fetchSpeciesData();
  }, [species.scientificName, periodDays]);

  // Fetch species info from iNaturalist (only once per species)
  useEffect(() => {
    async function fetchSpeciesInfo() {
      setSpeciesInfoLoading(true);
      console.log('[Species] Fetching info for:', species.scientificName);
      
      try {
        const response = await fetch(
          `/api/species/${encodeURIComponent(species.scientificName)}/info`
        );
        
        console.log('[Species] API response status:', response.status);
        
        if (response.ok) {
          const data = await response.json();
          console.log('[Species] API response data:', data);
          setSpeciesInfo(data);
        } else {
          console.log('[Species] API response not ok:', response.statusText);
        }
      } catch (err) {
        console.error('[Species] Error fetching species info:', err);
        // Non-critical - we just won't show the about section
      } finally {
        setSpeciesInfoLoading(false);
      }
    }
    
    fetchSpeciesInfo();
  }, [species.scientificName]);

  // Format date for display
  const formatDate = (dateStr) => {
    if (!dateStr) return 'Unknown';
    const date = new Date(dateStr + 'T12:00:00');
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // Format time for display
  const formatTime = (timeStr) => {
    if (!timeStr) return '';
    const [hours, minutes] = timeStr.split(':');
    const hour = parseInt(hours);
    return `${String(hour).padStart(2, "0")}:${minutes}`; // 24-hour
  };

  // Format datetime for display
  const formatDateTime = (dateStr, timeStr) => {
    const date = formatDate(dateStr);
    const time = formatTime(timeStr);
    return time ? `${date} at ${time}` : date;
  };
  
  // Handle watchlist toggle
  const handleWatchlistToggle = async () => {
    setWatchlistLoading(true);
    await toggleWatchlist(species.scientificName, species.commonName);
    setWatchlistLoading(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-accent border-t-transparent mb-4"></div>
          <p className="text-ink-2 font-medium">Loading {species.commonName}...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card variant="default" padding="lg" className="max-w-md text-center shadow-xl">
          <h2 className="font-display text-2xl text-ink mb-2">Error</h2>
          <p className="text-ink-2 mb-4">{error}</p>
          <button 
            onClick={onBack}
            className="bg-accent text-on-accent px-6 py-2 rounded-lg hover:bg-accent-strong transition-colors"
          >
            Go Back
          </button>
        </Card>
      </div>
    );
  }

  // Header right content - period selector
  const headerRightContent = (
    <PeriodSelector
      value={periodDays}
      onChange={setPeriodDays}
      options={periodOptions}
    />
  );

  return (
    <div className="min-h-screen">
      {/* Header with back button */}
      <AppHeader
        showBackButton={true}
        onBack={onBack}
        onSelectSpecies={onSelectSpecies}
        rightContent={headerRightContent}
      />

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Hero Section - Dark gradient with blurred background like Dashboard hero */}
        <SpeciesHero 
          species={species}
          stats={stats}
          periodDays={periodDays}
          inWatchlist={inWatchlist}
          watchlistLoading={watchlistLoading}
          onWatchlistToggle={handleWatchlistToggle}
          formatDate={formatDate}
          formatDateTime={formatDateTime}
        />

        {/* Seen with our own eyes: sightings logged with the Spotted button */}
        <SightingsLog scientificName={species.scientificName} commonName={stats?.commonName || species.commonName} />

        {/* Seasonal profile: arrival, main season, peak, departure, isolated records, time of day */}
        <div className="mb-8">
          <SeasonProfile scientificName={species.scientificName} />
        </div>

        {/* About: description, voice, taxonomy and conservation status (Wikipedia and iNaturalist) */}
        <AboutCard info={speciesInfo} loading={speciesInfoLoading} />

        {/* When to expect it (the season, month and hour strips and the history line were replaced
            by the seasonal profile above) */}
        <Card variant="default" className="mb-8">
          <PredictionInsight
            scientificName={species.scientificName}
            commonName={species.commonName}
          />
        </Card>

        {/* Recent Recordings */}
        <RecentRecordings 
          recordings={stats?.recentDetections || []} 
          speciesName={species.commonName}
          scientificName={species.scientificName}
        />
      </main>

      {/* Footer */}
      <AppFooter />
    </div>
  );
}

/**
 * Species Hero Component
 * Dark gradient card with blurred background image, matching Dashboard hero style
 */
function SpeciesHero({ 
  species, 
  stats, 
  periodDays, 
  inWatchlist, 
  watchlistLoading, 
  onWatchlistToggle,
  formatDate,
  formatDateTime 
}) {
  const [imageUrl, setImageUrl] = useState(null);
  const [imageError, setImageError] = useState(false);
  
  // Fetch bird image for background
  useEffect(() => {
    async function fetchImage() {
      setImageError(false);
      try {
        const response = await fetch(`/api/images/${encodeURIComponent(species.scientificName)}`);
        if (response.ok) {
          const data = await response.json();
          if (data.imageUrl) {
            // Use the thumbnail as given: Wikimedia only serves a few fixed widths, and a rewritten
            // one (e.g. 400px) fails with HTTP 400
            setImageUrl(data.imageUrl);
          }
        }
      } catch (err) {
        console.error('Error fetching hero image:', err);
      }
    }
    fetchImage();
  }, [species.scientificName]);

  return (
    <div className="relative overflow-hidden rounded-2xl field-bg text-white mb-8 shadow-sm">
      {/* Blurred background image */}
      {imageUrl && (
        <div 
          className="absolute inset-0 opacity-30"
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
      <div className="relative p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col sm:flex-row gap-6">
          {/* Large Bird Image */}
          <div className="flex-shrink-0 mx-auto sm:mx-0">
            {imageUrl && !imageError ? (
              <img 
                src={imageUrl} 
                alt={species.commonName}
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
          
          {/* Species Info */}
          <div className="flex-1 text-center sm:text-left">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="flex-1">
                <h2 className="font-display text-3xl sm:text-4xl font-semibold">
                  {stats?.commonName || species.commonName}
                </h2>
                <p className="text-white/70 italic text-lg mt-1">
                  {stats?.scientificName || species.scientificName}
                </p>
                <SpottedButton
                  scientificName={species.scientificName}
                  commonName={stats?.commonName || species.commonName}
                  className="mt-3 justify-center sm:justify-start"
                />
              </div>
              
              {/* Watchlist button */}
              <button
                onClick={onWatchlistToggle}
                disabled={watchlistLoading}
                className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
                  inWatchlist
                    ? 'bg-surface text-ink hover:bg-sunken'
                    : 'bg-white/20 text-white hover:bg-white/30'
                } ${watchlistLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
                title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
              >
                {watchlistLoading ? (
                  <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg 
                    className="w-5 h-5" 
                    fill={inWatchlist ? 'currentColor' : 'none'} 
                    stroke="currentColor" 
                    strokeWidth={inWatchlist ? 0 : 2}
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                  </svg>
                )}
                <span className="hidden sm:inline">
                  {inWatchlist ? 'On Watchlist' : 'Add to Watchlist'}
                </span>
              </button>
            </div>
            
            {/* Stats Grid - styled for dark background */}
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white/10 rounded-xl p-3 text-center backdrop-blur-sm">
                <span className="text-xs font-medium uppercase tracking-wide text-white/70 block mb-1">Detections</span>
                <span className="font-sans tabular text-2xl font-semibold">{(stats?.totalDetections || 0).toLocaleString('en-GB')}</span>
                <span className="text-xs text-white/60 block">{periodDays === 0 ? 'All time' : `Last ${periodDays} days`}</span>
              </div>
              <div className="bg-white/10 rounded-xl p-3 text-center backdrop-blur-sm">
                <span className="text-xs font-medium uppercase tracking-wide text-white/70 block mb-1">All Time</span>
                <span className="font-sans tabular text-2xl font-semibold">{(stats?.allTimeDetections || 0).toLocaleString('en-GB')}</span>
                <span className="text-xs text-white/60 block">Total</span>
              </div>
              <div className="bg-white/10 rounded-xl p-3 text-center backdrop-blur-sm">
                <span className="text-xs font-medium uppercase tracking-wide text-white/70 block mb-1">First Seen</span>
                <span className="font-sans tabular text-sm font-semibold">{formatDate(stats?.firstEverSeen)}</span>
              </div>
              <div className="bg-white/10 rounded-xl p-3 text-center backdrop-blur-sm">
                <span className="text-xs font-medium uppercase tracking-wide text-white/70 block mb-1">Last Seen</span>
                <span className="font-sans tabular text-sm font-semibold">
                  {stats?.lastDetection ? formatDateTime(stats.lastDetection.date, stats.lastDetection.time) : 'Unknown'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * About Card Component
 * Species information from /api/species/:sci/info: Wikipedia's description and voice sections
 * (or iNaturalist's Wikipedia summary when there is no description), with taxonomy and
 * conservation status from iNaturalist. Renders nothing when none of it is available.
 */
function AboutCard({ info, loading }) {
  // Show loading state
  if (loading) {
    return (
      <Card variant="default" padding="lg" className="mb-8">
        <h3 className="font-display text-lg font-semibold text-ink mb-4">About</h3>
        <div className="flex items-center gap-2 text-ink-3">
          <div className="w-4 h-4 border-2 border-line border-t-accent rounded-full animate-spin" />
          <span className="text-sm">Loading species information...</span>
        </div>
      </Card>
    );
  }

  // The summary comes from iNaturalist with HTML tags in it; show it as plain text
  const summary = info?.summary ? info.summary.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim() : null;
  const description = info?.description || summary;
  const hasTags = !!(info?.taxonomy?.order || info?.taxonomy?.family || info?.conservationStatus);
  const hasText = !!(description || info?.vocalization);

  // Don't render if there is nothing to show
  if (!hasText && !hasTags) {
    return null;
  }

  // Conservation status colour coding
  const getStatusColour = (code) => {
    switch (code) {
      case 'LC': return 'bg-sunken text-ink-2';
      case 'NT': return 'bg-sunken text-ink-2';
      case 'VU': return 'bg-sunken text-below-3';
      case 'EN': return 'bg-sunken text-below-3';
      case 'CR': return 'bg-live/10 text-live';
      case 'EW':
      case 'EX': return 'bg-sunken text-ink';
      default: return 'bg-sunken text-ink';
    }
  };

  const Section = ({ title, content, icon }) => {
    if (!content) return null;
    return (
      <div className="mb-4 last:mb-0">
        <h4 className="text-sm font-semibold text-ink uppercase tracking-wide mb-1 flex items-center gap-2">
          {icon}
          {title}
        </h4>
        <p className="text-ink-2 leading-relaxed pl-6">{content}</p>
      </div>
    );
  };

  return (
    <Card variant="default" padding="lg" className="mb-8">
      <h3 className="font-display text-xl font-semibold text-ink mb-5">About</h3>

      {hasText && (
        <div className="space-y-4">
          <Section
            title="Description"
            content={description}
            icon={<svg className="w-4 h-4 text-ink-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>}
          />

          <Section
            title="Songs & Calls"
            content={info.vocalization}
            icon={<svg className="w-4 h-4 text-ink-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
            </svg>}
          />

          <p className="t-caption text-ink-3 pl-6">Text from Wikipedia.</p>
        </div>
      )}

      {/* Taxonomy and conservation status from iNaturalist */}
      {hasTags && (
        <div className={`flex flex-wrap items-center gap-2 ${hasText ? 'mt-5 pt-4 border-t border-line' : ''}`}>
          {info.taxonomy?.order && (
            <span className="inline-flex items-center gap-1.5 bg-sunken px-2.5 py-1 rounded-full text-xs text-ink-2">
              <span className="text-ink-3 uppercase tracking-wide">Order</span>
              {info.taxonomy.order}
            </span>
          )}
          {info.taxonomy?.family && (
            <span className="inline-flex items-center gap-1.5 bg-sunken px-2.5 py-1 rounded-full text-xs text-ink-2">
              <span className="text-ink-3 uppercase tracking-wide">Family</span>
              {info.taxonomy.family}
            </span>
          )}
          {info.conservationStatus && (
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${getStatusColour(info.conservationStatus.code)}`}>
              {info.conservationStatus.label}
            </span>
          )}
        </div>
      )}
    </Card>
  );
}

/**
 * Prediction Insight Component
 * Displays predictive insights about when a species is likely to be detected
 */
function PredictionInsight({ scientificName, commonName }) {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  useEffect(() => {
    async function fetchPrediction() {
      setLoading(true);
      setError(null);
      
      try {
        // A sentence built from the garden's own records
        const response = await fetch(
          `/api/species/${encodeURIComponent(scientificName)}/prediction`
        );
        
        if (!response.ok) {
          throw new Error('Failed to fetch prediction');
        }
        
        const data = await response.json();
        setInsights(data);
      } catch (err) {
        console.error('Error fetching species prediction:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    
    fetchPrediction();
  }, [scientificName]);
  
  // Show loading state with lightbulb icon
  if (loading) {
    return (
      <Card variant="default" padding="lg">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-sunken rounded-full flex items-center justify-center">
            <svg className="w-5 h-5 text-below-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
            </svg>
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 text-ink-3">
              <div className="w-4 h-4 border-2 border-line border-t-accent rounded-full animate-spin" />
              <span className="text-sm">Loading...</span>
            </div>
          </div>
        </div>
      </Card>
    );
  }
  
  // Don't render if no prediction available
  if (error || !insights || !insights.prediction) {
    return null;
  }
  
  return (
    <Card variant="default" padding="lg" className="bg-sunken">
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 bg-sunken rounded-full flex items-center justify-center flex-shrink-0">
          <svg className="w-5 h-5 text-ink-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
        </div>
        
        <div className="flex-1">
          <h3 className="font-display text-lg font-semibold text-ink mb-2">
            When to Expect {commonName}
          </h3>
          
          <p className="text-ink-2 leading-relaxed">
            {insights.prediction}
          </p>
          
          {/* Pattern badges */}
          <div className="flex flex-wrap gap-2 mt-4">
            {insights.peakSeason && (
              <span className="inline-flex items-center gap-1.5 bg-sunken px-3 py-1.5 rounded-full text-sm text-ink-2">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                {insights.peakSeason.season}
              </span>
            )}
            
            {insights.peakTimeOfDay && (
              <span className="inline-flex items-center gap-1.5 bg-sunken px-3 py-1.5 rounded-full text-sm text-ink-2">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {insights.peakTimeOfDay.label}
              </span>
            )}
            
            {insights.visitFrequency && (
              <span className="inline-flex items-center gap-1.5 bg-sunken px-3 py-1.5 rounded-full text-sm text-ink-2">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                {insights.visitFrequency.pattern}
              </span>
            )}
            
            {insights.weatherPreference && (
              <span className="inline-flex items-center gap-1.5 bg-sunken px-3 py-1.5 rounded-full text-sm text-ink-2">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
                </svg>
                {insights.weatherPreference.description}
              </span>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

/**
 * Recent Recordings Component
 * Styled to match the Detection Timeline on the Today page
 */
function RecentRecordings({ recordings, speciesName, scientificName }) {
  // The stats endpoint sends the 10 most recent; "Show more" fetches up to 50
  const MORE_COUNT = 50;
  const [more, setMore] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const displayedRecordings = more ?? recordings;
  const hasMore = !more && recordings.length >= 10;
  async function loadMore() {
    setLoadingMore(true);
    try {
      const r = await fetch(`/api/detections/species/${encodeURIComponent(scientificName)}?limit=${MORE_COUNT}`);
      if (r.ok) setMore(await r.json());
    } finally {
      setLoadingMore(false);
    }
  }

  if (!recordings || recordings.length === 0) {
    return (
      <Card variant="default" padding="lg">
        <h3 className="font-display text-lg font-semibold text-ink mb-4">
          Recent Recordings
        </h3>
        <div className="text-center text-ink-3 py-4">
          No recordings available
        </div>
      </Card>
    );
  }

  // Format time to 12-hour format
  const formatTime = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) {
      return '';
    }
    
    const parts = timeStr.split(':');
    if (parts.length < 2) return '';
    
    const [hours, minutes] = parts;
    const hourNum = parseInt(hours);
    
    if (isNaN(hourNum)) return '';
    
    return `${String(hourNum).padStart(2, "0")}:${minutes}`; // 24-hour
  };

  // Format date
  const formatDate = (dateStr) => {
    const date = new Date(dateStr + 'T12:00:00');
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };

  return (
    <div className="trail-card overflow-hidden">
      {/* Title inside card */}
      <div className="p-4 pb-0">
        <h3 className="font-display text-lg font-semibold text-ink">
          Recent Recordings
          <span className="text-ink-3 text-base font-normal ml-2">(latest {displayedRecordings.length}, newest first)</span>
        </h3>
      </div>
      
      {/* Timeline list */}
      <ul className="divide-y divide-grid">
          {displayedRecordings.map((recording, index) => {
            const confidence = Math.round(recording.confidence * 100);
            
            return (
              <li 
                key={index}
                className="flex items-center gap-3 p-4 hover:bg-sunken transition-colors"
              >
                {/* Date */}
                <div className="flex-shrink-0 w-16 text-sm text-ink-3">
                  {formatDate(recording.date)}
                </div>
                
                {/* Time */}
                <div className="flex-shrink-0 w-16 text-sm font-medium text-ink-2">
                  {formatTime(recording.time)}
                </div>
                
                {/* Bird image */}
                <BirdImage scientificName={scientificName} size="small" />
                
                {/* Spacer */}
                <div className="flex-1" />
                
                {/* Play button */}
                <AudioPlayer 
                  fileName={recording.fileName} 
                  commonName={speciesName}
                  scientificName={scientificName}
                  size="small"
                />
                
                {/* Likelihood that day, then BirdNET's confidence */}
                <div className="flex-shrink-0 flex items-center gap-1.5">
                  <LikelihoodChip score={recording.likelihood} band={recording.likelihoodBand} compact className="hidden min-[420px]:inline-flex" />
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
          })}
        </ul>
        
        {/* Show more/less button */}
        {hasMore && (
          <div className="p-4 border-t border-line bg-sunken">
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="w-full text-center text-ink-2 hover:text-ink font-medium transition-colors disabled:opacity-60"
            >
              {loadingMore ? 'Loading…' : `Show the last ${MORE_COUNT} recordings`}
            </button>
          </div>
        )}
    </div>
  );
}

export default Species;
