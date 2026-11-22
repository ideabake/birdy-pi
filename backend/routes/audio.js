/**
 * Audio API Routes
 * 
 * Serves bird call recordings from BirdNetPi's audio storage.
 * Audio files are read from AUDIO_BASE/{date}/{species}/{filename} (on the Mac Mini this is the
 * local mirror of the Pi's ~/BirdSongs/Extracted/By_Date, kept fresh by backend/sync).
 * 
 * Also provides a proxy to the live audio stream from BirdNetPi.
 */

import express from 'express';
import { existsSync, createReadStream, statSync } from 'fs';
import { resolve, sep } from 'path';
import http from 'http';
import dotenv from 'dotenv';

dotenv.config();

const router = express.Router();

// BirdNetPi live stream URL
const LIVE_STREAM_URL = process.env.BIRDNET_STREAM_URL || 'http://localhost/stream';

// BirdNetPi audio layout (mirrored as-is): AUDIO_BASE/YYYY-MM-DD/Species_Name/filename.mp3
const AUDIO_BASE = process.env.AUDIO_BASE;

/**
 * Parse a BirdNetPi filename to extract the date and species.
 * Filename format: Species_Name-confidence-YYYY-MM-DD-birdnet-HH:MM:SS.mp3
 * Example: European_Goldfinch-79-2025-12-29-birdnet-09:15:46.mp3
 */
function parseFilename(filename) {
  // Match pattern: (species)-(confidence)-(date)-birdnet-(time).mp3
  const match = filename.match(/^(.+?)-(\d+)-(\d{4}-\d{2}-\d{2})-birdnet-(.+)\.mp3$/);
  
  if (!match) {
    return null;
  }
  
  return {
    species: match[1],  // e.g., "European_Goldfinch"
    confidence: match[2],
    date: match[3],     // e.g., "2025-12-29"
    time: match[4]
  };
}

/**
 * GET /api/audio/live
 * 
 * Proxies the live audio stream from BirdNetPi.
 * This avoids CORS issues when the frontend tries to access the stream directly.
 * The stream is typically in MP3 or FLAC format from FFmpeg.
 */
router.get('/live', (req, res) => {
  console.log('Starting live audio stream proxy...');
  
  // Parse the stream URL
  const streamUrl = new URL(LIVE_STREAM_URL);
  
  const options = {
    hostname: streamUrl.hostname,
    port: streamUrl.port || 80,
    path: streamUrl.pathname,
    method: 'GET',
    // Own connection, not the global agent: its sockets time out after 5 s idle (Node 19+), and
    // the Pi takes ~5 s to send the first byte, so the stream failed whenever the Pi was slow
    agent: false,
    headers: {
      'Accept': '*/*',
      'User-Agent': 'BirdNet-Dashboard/1.0'
    }
  };
  
  const proxyReq = http.request(options, (proxyRes) => {
    console.log(`Live stream connected, status: ${proxyRes.statusCode}`);
    
    // Forward the content type from the source stream
    const contentType = proxyRes.headers['content-type'] || 'audio/mpeg';
    
    res.set({
      'Content-Type': contentType,
      'Transfer-Encoding': 'chunked',
      'Cache-Control': 'no-cache, no-store',
      'Connection': 'keep-alive',
      // Allow cross-origin access for Web Audio API
      'Access-Control-Allow-Origin': '*'
    });
    
    // Pipe the audio stream to the response
    proxyRes.pipe(res);
    
    proxyRes.on('error', (err) => {
      console.error('Live stream error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Stream error' });
      }
    });
    
    proxyRes.on('end', () => {
      console.log('Live stream ended');
    });
  });
  
  proxyReq.on('error', (err) => {
    console.error('Failed to connect to live stream:', err);
    if (!res.headersSent) {
      res.status(502).json({ 
        error: 'Failed to connect to BirdNetPi stream',
        details: err.message 
      });
    }
  });
  
  // Give up if the Pi sends nothing for 20 s: covers a dead connect and a stalled stream, but
  // not a long healthy one (an idle timeout, not a total one; the first byte takes ~5 s)
  proxyReq.setTimeout(20_000, () => {
    console.error('Live stream timed out (no data for 20 s)');
    proxyReq.destroy(new Error('Live stream timed out'));
    if (res.headersSent) res.end();
  });

  // Handle client disconnect
  req.on('close', () => {
    console.log('Client disconnected from live stream');
    proxyReq.destroy();
  });

  proxyReq.end();
});

/**
 * GET /api/audio/:filename
 * 
 * Streams an audio file for playback.
 * The filename comes from the File_Name field in the detections table.
 */
router.get('/*', (req, res) => {
  try {
    let filename = req.params[0];

    if (!filename) {
      return res.status(400).json({ error: 'No filename provided' });
    }

    try {
      filename = decodeURIComponent(filename);
    } catch {
      return res.status(400).json({ error: 'Invalid filename encoding' });
    }

    const parsed = parseFilename(filename);

    if (!parsed) {
      console.error(`Could not parse filename: ${filename}`);
      return res.status(400).json({ error: 'Invalid filename format' });
    }

    // The filename and the species folder are single path segments: no separators, no "..".
    if (/[\\/]/.test(filename) || filename.includes('..')) {
      return res.status(400).json({ error: 'Invalid filename format' });
    }

    const base = resolve(AUDIO_BASE);
    const fullPath = resolve(base, parsed.date, parsed.species, filename);

    if (!fullPath.startsWith(base + sep)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!existsSync(fullPath)) {
      console.error(`Audio file not found: ${fullPath}`);
      return res.status(404).json({ error: 'Audio file not found' });
    }

    const stat = statSync(fullPath);
    const range = req.headers.range;

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        return res.status(416).set('Content-Range', `bytes */${stat.size}`).end();
      }

      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;

      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
        return res.status(416).set('Content-Range', `bytes */${stat.size}`).end();
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.set({
        'Content-Type': 'audio/mpeg',
        'Content-Length': chunkSize,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
      });

      createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=86400',
    });

    const stream = createReadStream(fullPath);
    stream.pipe(res);

    stream.on('error', (err) => {
      console.error('Error streaming audio:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Error streaming audio' });
      }
    });
  } catch (error) {
    console.error('Error serving audio:', error);
    res.status(500).json({ error: 'Failed to serve audio' });
  }
});

export default router;

