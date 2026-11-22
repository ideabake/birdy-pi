/**
 * Audio Context
 * 
 * Provides global audio playback state management.
 * Any component can trigger playback, and the NowPlayingBar displays the current track.
 * Supports both recorded audio files and live streaming.
 */

import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';

// Create the context
const AudioContext = createContext(null);

// API base URL for live stream
const API_BASE = import.meta.env.VITE_API_URL || '';

/**
 * Audio Provider Component
 * Wrap your app with this to enable global audio playback
 */
export function AudioProvider({ children }) {
  // Current track info
  const [currentTrack, setCurrentTrack] = useState(null);
  
  // Playlist/queue state
  const [playlist, setPlaylist] = useState([]);
  const [playlistIndex, setPlaylistIndex] = useState(0);
  const [playlistName, setPlaylistName] = useState(null);
  
  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  
  // Live streaming flag
  const [isLive, setIsLive] = useState(false);
  
  // Progress state
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  
  // Audio element ref
  const audioRef = useRef(null);
  
  // Cleanup audio element
  const cleanupAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
  }, []);
  
  // Ref to track playlist state for the ended callback
  const playlistRef = useRef({ playlist: [], index: 0 });
  
  // Keep ref in sync with state
  useEffect(() => {
    playlistRef.current = { playlist, index: playlistIndex };
  }, [playlist, playlistIndex]);
  
  // Internal function to play a track (used by playlist auto-advance)
  const playTrackInternal = useCallback(async (fileName, commonName, scientificName) => {
    cleanupAudio();
    setError(null);
    setIsLoading(true);
    setCurrentTime(0);
    setDuration(0);
    setIsLive(false);
    
    setCurrentTrack({
      fileName,
      commonName,
      scientificName
    });
    
    // If fileName already starts with /api/, use it directly; otherwise prepend /api/audio/
    const audioUrl = fileName.startsWith('/api/') ? fileName : `/api/audio/${fileName}`;
    const audio = new Audio(audioUrl);
    audioRef.current = audio;
    
    audio.addEventListener('loadedmetadata', () => {
      setDuration(audio.duration);
    });
    
    audio.addEventListener('canplay', () => {
      setIsLoading(false);
    });
    
    audio.addEventListener('timeupdate', () => {
      setCurrentTime(audio.currentTime);
    });
    
    audio.addEventListener('ended', () => {
      const { playlist: pl, index: idx } = playlistRef.current;
      if (pl.length > 0 && idx < pl.length - 1) {
        const nextIndex = idx + 1;
        const nextTrack = pl[nextIndex];
        setPlaylistIndex(nextIndex);
        playTrackInternal(nextTrack.fileName, nextTrack.commonName, nextTrack.scientificName);
      } else {
        setIsPlaying(false);
        setCurrentTime(0);
        if (pl.length > 0) {
          setPlaylist([]);
          setPlaylistIndex(0);
          setPlaylistName(null);
        }
      }
    });
    
    audio.addEventListener('error', () => {
      setError('Failed to load audio');
      setIsLoading(false);
      setIsPlaying(false);
    });
    
    try {
      await audio.play();
      setIsPlaying(true);
    } catch (err) {
      console.error('Error playing audio:', err);
      setError('Failed to play audio');
      setIsLoading(false);
    }
  }, [cleanupAudio]);
  
  // Play a single track (clears any existing playlist)
  const playTrack = useCallback(async (fileName, commonName, scientificName) => {
    // If same track, just toggle play/pause
    if (currentTrack?.fileName === fileName) {
      if (isPlaying) {
        audioRef.current?.pause();
        setIsPlaying(false);
      } else {
        try {
          await audioRef.current?.play();
          setIsPlaying(true);
        } catch (err) {
          console.error('Error resuming audio:', err);
          setError('Failed to play audio');
        }
      }
      return;
    }
    
    // Clear any existing playlist when playing a single track
    setPlaylist([]);
    setPlaylistIndex(0);
    setPlaylistName(null);
    
    await playTrackInternal(fileName, commonName, scientificName);
  }, [currentTrack, isPlaying, playTrackInternal]);
  
  // Play a playlist of tracks
  const playPlaylist = useCallback(async (tracks, name = null) => {
    if (!tracks || tracks.length === 0) return;
    
    // Set the playlist
    setPlaylist(tracks);
    setPlaylistIndex(0);
    setPlaylistName(name);
    
    // Start playing the first track
    const firstTrack = tracks[0];
    await playTrackInternal(firstTrack.fileName, firstTrack.commonName, firstTrack.scientificName);
  }, [playTrackInternal]);
  
  // Skip to next track in playlist
  const playNext = useCallback(() => {
    if (playlist.length === 0 || playlistIndex >= playlist.length - 1) return;
    
    const nextIndex = playlistIndex + 1;
    const nextTrack = playlist[nextIndex];
    setPlaylistIndex(nextIndex);
    playTrackInternal(nextTrack.fileName, nextTrack.commonName, nextTrack.scientificName);
  }, [playlist, playlistIndex, playTrackInternal]);
  
  // Skip to previous track in playlist
  const playPrevious = useCallback(() => {
    if (playlist.length === 0 || playlistIndex <= 0) return;
    
    const prevIndex = playlistIndex - 1;
    const prevTrack = playlist[prevIndex];
    setPlaylistIndex(prevIndex);
    playTrackInternal(prevTrack.fileName, prevTrack.commonName, prevTrack.scientificName);
  }, [playlist, playlistIndex, playTrackInternal]);
  
  // Toggle play/pause
  const togglePlayPause = useCallback(() => {
    if (!audioRef.current) return;
    
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play()
        .then(() => setIsPlaying(true))
        .catch(err => {
          console.error('Error playing audio:', err);
          setError('Failed to play audio');
        });
    }
  }, [isPlaying]);
  
  // Seek to position (0-1)
  const seek = useCallback((position) => {
    if (!audioRef.current || !duration) return;
    audioRef.current.currentTime = position * duration;
    setCurrentTime(position * duration);
  }, [duration]);
  
  // Play live stream
  const playLiveStream = useCallback(async () => {
    // If already playing live, toggle play/pause
    if (isLive && currentTrack?.isLive) {
      if (isPlaying) {
        audioRef.current?.pause();
        setIsPlaying(false);
      } else {
        try {
          await audioRef.current?.play();
          setIsPlaying(true);
        } catch (err) {
          console.error('Error resuming live stream:', err);
          setError('Failed to resume stream');
        }
      }
      return;
    }
    
    // Clean up any existing audio
    cleanupAudio();
    setError(null);
    setIsLoading(true);
    setCurrentTime(0);
    setDuration(0);
    setIsLive(true);
    
    // Set track info for live stream
    setCurrentTrack({
      isLive: true,
      commonName: 'Live Stream',
      scientificName: null
    });
    
    // Create new audio element for live stream
    const audio = new Audio(`${API_BASE}/api/audio/live`);
    audio.crossOrigin = 'anonymous';
    audioRef.current = audio;
    
    // Event listeners for live stream
    audio.addEventListener('canplay', () => {
      setIsLoading(false);
    });
    
    audio.addEventListener('playing', () => {
      setIsLoading(false);
      setIsPlaying(true);
    });
    
    audio.addEventListener('waiting', () => {
      setIsLoading(true);
    });
    
    audio.addEventListener('error', () => {
      setError('Stream connection lost');
      setIsLoading(false);
      setIsPlaying(false);
    });
    
    audio.addEventListener('stalled', () => {
      console.warn('Live stream stalled');
    });
    
    // Start playing
    try {
      await audio.play();
      setIsPlaying(true);
      setIsLoading(false);
    } catch (err) {
      console.error('Error playing live stream:', err);
      setError('Failed to connect to stream');
      setIsLoading(false);
    }
  }, [isLive, currentTrack, isPlaying, cleanupAudio]);
  
  // Close/dismiss the player
  const closePlayer = useCallback(() => {
    cleanupAudio();
    setCurrentTrack(null);
    setPlaylist([]);
    setPlaylistIndex(0);
    setPlaylistName(null);
    setIsPlaying(false);
    setIsLive(false);
    setCurrentTime(0);
    setDuration(0);
    setError(null);
  }, [cleanupAudio]);
  
  // Cleanup on unmount
  useEffect(() => {
    return () => cleanupAudio();
  }, [cleanupAudio]);
  
  // Context value
  const value = {
    // Track info
    currentTrack,
    
    // Playlist info
    playlist,
    playlistIndex,
    playlistName,
    
    // State
    isPlaying,
    isLoading,
    isLive,
    error,
    currentTime,
    duration,
    
    // Actions
    playTrack,
    playPlaylist,
    playNext,
    playPrevious,
    playLiveStream,
    togglePlayPause,
    seek,
    closePlayer
  };
  
  return (
    <AudioContext.Provider value={value}>
      {children}
    </AudioContext.Provider>
  );
}

/**
 * Hook to access the audio context
 */
export function useAudio() {
  const context = useContext(AudioContext);
  if (!context) {
    throw new Error('useAudio must be used within an AudioProvider');
  }
  return context;
}

export default AudioContext;

