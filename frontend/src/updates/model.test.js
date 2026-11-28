import { describe, it, expect } from 'vitest';
import { checkedAgo, notesLines, updateView, wantsAttention } from './model';

const base = { enabled: true, current: 'v0.2.0', latest: 'v0.2.0', available: false, state: 'idle', steps: [], notes: null, checkedAt: null, checkError: null, rolledBackFrom: null, needsSsh: false, target: null, error: null };
const NOW = Date.parse('2026-11-28T12:00:00Z');

describe('checkedAgo', () => {
  it('reads as a plain phrase', () => {
    expect(checkedAgo(null, NOW)).toBe('Not checked yet');
    expect(checkedAgo('2026-11-28T11:59:30Z', NOW)).toBe('Checked just now');
    expect(checkedAgo('2026-11-28T11:40:00Z', NOW)).toBe('Checked 20 minutes ago');
    expect(checkedAgo('2026-11-28T11:00:00Z', NOW)).toBe('Checked 1 hour ago');
    expect(checkedAgo('2026-11-28T06:00:00Z', NOW)).toBe('Checked 6 hours ago');
    expect(checkedAgo('2026-11-25T12:00:00Z', NOW)).toBe('Checked 3 days ago');
  });
});

describe('notesLines', () => {
  it('keeps the sentences and drops the Markdown', () => {
    expect(notesLines("## What's new\n- Share cards draw **faster**\n* The `garden year` fits small phones\n\n**Full Changelog**: https://example.test/compare"))
      .toEqual(['Share cards draw faster', 'The garden year fits small phones']);
  });
  it('is empty for generated notes with nothing in them', () => {
    expect(notesLines('**Full Changelog**: https://example.test/compare/v0.1.0...v0.1.1')).toEqual([]);
    expect(notesLines(null)).toEqual([]);
  });
});

describe('updateView', () => {
  it('is hidden where updates are off (a development build) or not loaded', () => {
    expect(updateView(null).kind).toBe('hidden');
    expect(updateView({ ...base, enabled: false }).kind).toBe('hidden');
  });

  it('up to date: says so, with when it last looked', () => {
    const v = updateView({ ...base, checkedAt: '2026-11-28T10:00:00Z' }, NOW);
    expect(v).toMatchObject({ kind: 'current', title: "You're on v0.2.0, the latest", checked: 'Checked 2 hours ago' });
    expect(v.action).toBeUndefined();
  });

  it('up to date but GitHub out of reach: says that instead', () => {
    expect(updateView({ ...base, checkError: 'Could not reach GitHub to look for updates' }, NOW).checked).toMatch(/GitHub/);
  });

  it('an update: leads with the new version and offers it', () => {
    const v = updateView({ ...base, latest: 'v0.2.1', available: true, notes: '- Faster cards' });
    expect(v).toMatchObject({ kind: 'available', title: 'v0.2.1 is ready', action: 'Update now', notes: ['Faster cards'] });
    expect(v.body).toContain("You're on v0.2.0");
  });

  it('installing and restarting: the steps, no button', () => {
    for (const state of ['installing', 'restarting']) {
      const v = updateView({ ...base, latest: 'v0.2.1', available: true, state, target: 'v0.2.1', steps: ['Checking this machine', 'Installing'] });
      expect(v).toMatchObject({ kind: 'installing', title: 'Updating to v0.2.1…', steps: ['Checking this machine', 'Installing'] });
      expect(v.action).toBeUndefined();
    }
  });

  it('a failed install: the installer\'s reason and another go', () => {
    const v = updateView({ ...base, latest: 'v0.2.1', available: true, state: 'failed', error: 'The download failed. Run the install again.' });
    expect(v).toMatchObject({ kind: 'failed', title: 'Still on v0.2.0', action: 'Try again' });
    expect(v.notice).toBe("The update didn't finish. The download failed. Run the install again.");
  });

  it('a version that would not start: says Birdy went back, and offers it again', () => {
    const v = updateView({ ...base, latest: 'v0.2.1', available: true, rolledBackFrom: 'v0.2.1' });
    expect(v).toMatchObject({ kind: 'rolledBack', title: 'Still on v0.2.0', action: 'Try again' });
    expect(v.notice).toBe("v0.2.1 didn't start, so Birdy went back to v0.2.0. Nothing was lost.");
  });

  it('a newer release than the one that failed is simply offered', () => {
    expect(updateView({ ...base, latest: 'v0.2.2', available: true, rolledBackFrom: 'v0.2.1' }).kind).toBe('available');
  });

  it('a changed service file: the command to run on the Pi', () => {
    const v = updateView({ ...base, needsSsh: true });
    expect(v).toMatchObject({ kind: 'needsSsh', command: '~/birdy/bin/birdy update' });
    expect(v.action).toBeUndefined();
  });
});

describe('wantsAttention', () => {
  it('only for an update or a step on the Pi', () => {
    expect(wantsAttention(base)).toBe(false);
    expect(wantsAttention(null)).toBe(false);
    expect(wantsAttention({ ...base, available: true })).toBe(true);
    expect(wantsAttention({ ...base, needsSsh: true })).toBe(true);
    expect(wantsAttention({ ...base, enabled: false, available: true })).toBe(false);
    expect(wantsAttention({ ...base, latest: 'v0.2.1', available: true, rolledBackFrom: 'v0.2.1' })).toBe(false);
  });
});
