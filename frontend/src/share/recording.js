/**
 * What to call a recording when it leaves Birdy as a file: friends get "European Robin, 22 Nov 2026,
 * 07.40.mp3" rather than BirdNET's "European_Robin-81-2026-11-22-birdnet-07:40:56.mp3". (Colons
 * aren't allowed in Mac and Windows filenames, so the time uses a dot.)
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** The URL the player streams the track from (the same rule as AudioContext) */
export function recordingUrl(track) {
  const f = track?.fileName;
  if (!f) return null;
  return f.startsWith('/api/') ? f : `/api/audio/${f}`;
}

/**
 * { filename, title } for a track from AudioContext, or null for one that can't be shared
 * (the live stream, or no file).
 */
export function describeRecording(track) {
  if (!track || track.isLive || !recordingUrl(track)) return null;
  let path = track.fileName || '';
  try { path = decodeURIComponent(path); } catch { /* use it as given */ }

  const clip = path.match(/(?:^|\/)([^/]+?)-\d+-(\d{4}-\d{2}-\d{2})-birdnet-(\d{2}):(\d{2})/);
  if (clip) {
    const species = clip[1].replace(/_/g, ' ');
    const date = shortDate(clip[2]);
    return {
      filename: `${species}, ${date}, ${clip[3]}.${clip[4]}.mp3`,
      title: `${species} in the garden, ${date} at ${clip[3]}:${clip[4]}`,
    };
  }

  const name = track.commonName || 'Birdy recording';
  return { filename: `${safe(name)}.mp3`, title: name };
}

/** Strip what file systems and share targets dislike */
function safe(name) {
  return name.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim() || 'Birdy recording';
}
