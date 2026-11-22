import { describe, it, expect } from 'vitest';
import { describeRecording, recordingUrl } from './recording';

describe('describeRecording', () => {
  it('names a BirdNET clip by species, date and time', () => {
    const r = describeRecording({ fileName: 'European_Robin-81-2026-11-22-birdnet-07:40:56.mp3', commonName: 'European Robin' });
    expect(r).toEqual({
      filename: 'European Robin, 22 Nov 2026, 07.40.mp3',
      title: 'European Robin in the garden, 22 Nov 2026 at 07:40',
    });
  });

  it('copes with hyphens in the species and a call-type label in commonName', () => {
    const r = describeRecording({ fileName: 'Black-headed_Gull-77-2026-03-05-birdnet-16:02:11.mp3', commonName: 'Black-headed Gull · flight' });
    expect(r.filename).toBe('Black-headed Gull, 5 Mar 2026, 16.02.mp3');
  });

  it('reads an encoded clip path', () => {
    const r = describeRecording({ fileName: '/api/audio/Eurasian_Wren-90-2026-11-01-birdnet-08%3A15%3A00.mp3' });
    expect(r.filename).toBe('Eurasian Wren, 1 Nov 2026, 08.15.mp3');
  });

  it('falls back to the track name, without characters file systems dislike', () => {
    expect(describeRecording({ fileName: '/api/audio/archive/abc', commonName: 'Robin: song?' }))
      .toEqual({ filename: 'Robin song.mp3', title: 'Robin: song?' });
  });

  it('refuses the live stream and empty tracks', () => {
    expect(describeRecording(null)).toBeNull();
    expect(describeRecording({ fileName: '/api/audio/live', isLive: true })).toBeNull();
  });
});

describe('recordingUrl', () => {
  it('matches the player', () => {
    expect(recordingUrl({ fileName: 'a-1-2026-01-01-birdnet-00:00:00.mp3' })).toBe('/api/audio/a-1-2026-01-01-birdnet-00:00:00.mp3');
    expect(recordingUrl({ fileName: '/api/audio/archive/abc' })).toBe('/api/audio/archive/abc');
    expect(recordingUrl({ commonName: 'no file' })).toBeNull();
  });
});
