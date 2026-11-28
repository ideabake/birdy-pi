/**
 * What the "Birdy version" card says, from GET /api/updates (backend/services/updates.js).
 * Pure, so the wording for every state is tested without a browser.
 */

export const SSH_COMMAND = '~/birdy/bin/birdy update';

/** "Checked 2 hours ago" */
export function checkedAgo(checkedAt, now = Date.now()) {
  const t = checkedAt ? Date.parse(checkedAt) : NaN;
  if (Number.isNaN(t)) return 'Not checked yet';
  const mins = Math.max(0, Math.round((now - t) / 60_000));
  if (mins < 2) return 'Checked just now';
  if (mins < 60) return `Checked ${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Checked ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.round(hours / 24);
  return `Checked ${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/**
 * A release's notes as plain lines: Markdown headings, the "Full Changelog" link and bullet
 * marks are dropped, so GitHub's generated notes with nothing in them come out empty.
 */
export function notesLines(notes, max = 6) {
  return String(notes ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !/full changelog/i.test(l) && !l.startsWith('<!--'))
    .map((l) => l.replace(/^[-*]\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`/g, ''))
    .slice(0, max);
}

/** True when the menu should point at Settings (not for a release that already failed to start here). */
export const wantsAttention = (s) => Boolean(s?.enabled && ((s.available && s.latest !== s.rolledBackFrom) || s.needsSsh));

/**
 * The card's state: { kind, title, body?, notes?, steps?, notice?, action?, command?, checked? }.
 * kind: hidden | installing | needsSsh | rolledBack | failed | available | current
 */
export function updateView(s, now = Date.now()) {
  if (!s?.enabled) return { kind: 'hidden' };
  const current = s.current;

  if (s.state === 'installing' || s.state === 'restarting') {
    return { kind: 'installing', title: `Updating to ${s.target ?? 'the latest version'}…`, steps: s.steps ?? [], body: 'Keep this page open. It reloads when Birdy is back.' };
  }
  if (s.needsSsh) {
    return {
      kind: 'needsSsh',
      title: `${current} needs one step on the Pi`,
      body: 'This version changes how Birdy starts, which needs the Pi\'s password. Connect to your Pi and run:',
      command: SSH_COMMAND,
    };
  }
  if (s.state === 'failed') {
    return { kind: 'failed', title: `Still on ${current}`, notice: `The update didn't finish. ${s.error ?? ''}`.trim(), action: s.available ? 'Try again' : null };
  }
  if (s.rolledBackFrom && (!s.available || s.latest === s.rolledBackFrom)) {
    return {
      kind: 'rolledBack',
      title: `Still on ${current}`,
      notice: `${s.rolledBackFrom} didn't start, so Birdy went back to ${current}. Nothing was lost.`,
      action: s.available ? 'Try again' : null,
    };
  }
  if (s.available) {
    return { kind: 'available', title: `${s.latest} is ready`, body: `You're on ${current}. Updating takes about two minutes and keeps all your data.`, notes: notesLines(s.notes), action: 'Update now' };
  }
  return { kind: 'current', title: `You're on ${current}, the latest`, checked: s.checkError ?? checkedAgo(s.checkedAt, now) };
}
