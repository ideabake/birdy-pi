/**
 * Notifications on this device (Web Push, backend/services/push.js). Turn on asks the browser's
 * permission from the tap itself (iOS insists), subscribes with the server's VAPID key and
 * registers the subscription with a device name (one of the family, or typed). Then: which kinds
 * this device gets, quiet hours, a test, and turn off. Each device has its own settings; the
 * bell's read/unread state is shared.
 *
 * iPhone: push works only in Birdy opened from the Home Screen (iOS 16.4+), and only from the
 * HTTPS address it was added from.
 */

import { useEffect, useRef, useState } from 'react';
import Card from '../Card';
import { loadSpotters } from '../../sightings/model';
import { keyToBytes, pushSupport, KIND_OPTIONS } from '../../notifications/model';
import { cn } from '../../utils/cn';

const NAME_KEY = 'birdy-device-name';

async function api(method, path, body) {
  const r = await fetch(`/api/notifications${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(json.error || `${r.status}`), { status: r.status });
  return json;
}

function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={cn('flex items-start justify-between gap-4 py-2.5', disabled && 'opacity-50')}>
      <span className="min-w-0">
        <span className="block t-small font-medium text-ink">{label}</span>
        {hint && <span className="block t-caption text-ink-3">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 w-10 h-6 flex-shrink-0 appearance-none rounded-full bg-sunken border border-line relative cursor-pointer transition-colors checked:bg-accent checked:border-accent before:content-[''] before:absolute before:top-0.5 before:left-0.5 before:w-[18px] before:h-[18px] before:rounded-full before:bg-surface before:shadow-card before:transition-transform checked:before:translate-x-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      />
    </label>
  );
}

function DeviceName({ value, onChange, spotters }) {
  const known = spotters.some((s) => s.name === value);
  const [custom, setCustom] = useState(false);
  const typed = custom || (!!value && spotters.length > 0 && !known);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {spotters.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={value === s.name}
          onClick={() => { setCustom(false); onChange(s.name); }}
          className={cn('trail-btn', value === s.name && !custom ? 'trail-btn-primary' : 'trail-btn-outline')}
        >
          {s.name}
        </button>
      ))}
      {typed ? (
        <input
          type="text"
          maxLength={40}
          defaultValue={known ? '' : value}
          placeholder="Device name"
          onBlur={(e) => { const v = e.target.value.trim(); if (v) onChange(v); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className="px-3 py-2 t-small bg-sunken border border-transparent rounded-lg text-ink focus:outline-none focus:bg-surface focus:border-accent w-40"
          autoFocus={custom}
        />
      ) : (
        <button type="button" onClick={() => setCustom(true)} className="trail-btn trail-btn-outline">Other…</button>
      )}
    </div>
  );
}

export default function DeviceNotifications() {
  const support = pushSupport();
  const [state, setState] = useState('loading'); // loading | no-server | off | on | denied
  const [device, setDevice] = useState(null);
  const [spotters, setSpotters] = useState([]);
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } });
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const ctx = useRef({ reg: null, sub: null, key: null });
  const cardRef = useRef(null);

  // Opened from the bell's "Notification settings" (/watchlist#notifications)
  useEffect(() => {
    if (window.location.hash === '#notifications') cardRef.current?.scrollIntoView({ block: 'start' });
  }, []);

  useEffect(() => { loadSpotters().then(setSpotters).catch(() => {}); }, []);

  useEffect(() => {
    if (support !== 'ok') return undefined;
    let alive = true;
    (async () => {
      try {
        const [{ key }, reg] = await Promise.all([api('GET', '/vapid-key'), navigator.serviceWorker.ready]);
        if (!alive) return;
        ctx.current.reg = reg;
        ctx.current.key = key;
        if (!key) { setState('no-server'); return; }
        if (Notification.permission === 'denied') { setState('denied'); return; }
        const sub = await reg.pushManager.getSubscription();
        ctx.current.sub = sub;
        if (!sub) { setState('off'); return; }
        try {
          const { device: d } = await api('POST', '/subscriptions/lookup', { endpoint: sub.endpoint });
          if (alive) { setDevice(d); setState('on'); }
        } catch (e) {
          if (e.status !== 404) throw e;
          // The browser still has it but the server doesn't (e.g. app.db restored): register again
          const { device: d } = await api('POST', '/subscriptions', { subscription: sub.toJSON(), deviceName: name || null });
          if (alive) { setDevice(d); setState('on'); }
        }
      } catch (e) {
        if (alive) { setStatus(`Couldn't check notifications (${e.message})`); setState('off'); }
      }
    })();
    return () => { alive = false; };
  }, [support]); // eslint-disable-line react-hooks/exhaustive-deps

  const rememberName = (n) => {
    setName(n);
    try { localStorage.setItem(NAME_KEY, n); } catch { /* not remembered */ }
  };

  // Straight from the tap: iOS only shows the permission prompt for a user gesture
  const turnOn = async () => {
    setStatus(null);
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        return;
      }
      const { reg, key } = ctx.current;
      const sub = (await reg.pushManager.getSubscription())
        || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) }));
      ctx.current.sub = sub;
      const { device: d } = await api('POST', '/subscriptions', { subscription: sub.toJSON(), deviceName: name || null });
      setDevice(d);
      setState('on');
      setStatus('Notifications are on for this device.');
    } catch (e) {
      setStatus(`Couldn't turn notifications on (${e.message})`);
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    setStatus(null);
    const sub = ctx.current.sub;
    try {
      if (sub) {
        await api('DELETE', '/subscriptions', { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
      ctx.current.sub = null;
      setDevice(null);
      setState('off');
      setStatus('Notifications are off for this device.');
    } catch (e) {
      setStatus(`Couldn't turn notifications off (${e.message})`);
    } finally {
      setBusy(false);
    }
  };

  const save = async (patch) => {
    const sub = ctx.current.sub;
    if (!sub || !device) return;
    const next = { ...device, ...patch, prefs: { ...device.prefs, ...(patch.prefs || {}) } };
    setDevice(next);
    try {
      const { device: d } = await api('PATCH', '/subscriptions', { endpoint: sub.endpoint, prefs: next.prefs, deviceName: patch.deviceName ?? null });
      setDevice(d);
    } catch (e) {
      setStatus(`Couldn't save that (${e.message})`);
    }
  };

  const test = async () => {
    setStatus(null);
    try {
      await api('POST', '/test', { endpoint: ctx.current.sub.endpoint });
      setStatus('Sent. It should arrive in a few seconds.');
    } catch (e) {
      setStatus(`The test didn't go (${e.message})`);
    }
  };

  const changeName = (n) => {
    rememberName(n);
    if (state === 'on' && n) save({ deviceName: n });
  };

  const quiet = device?.prefs.quiet;
  return (
    <div id="notifications" ref={cardRef} className="scroll-mt-24">
      <Card>
        <Card.Eyebrow info="Each phone or computer chooses its own notifications. Quiet hours hold them back overnight; you get one summary when they end. Everything also appears under the bell at the top, which everyone shares. On an iPhone, notifications only work in Birdy opened from the Home Screen.">
          Notifications on this device
        </Card.Eyebrow>

        {support === 'ios-browser' && (
          <>
            <Card.Takeaway>Add Birdy to your Home Screen first</Card.Takeaway>
            <p className="t-small text-ink-2 mt-2 max-w-prose">
              On iPhone, notifications only work in the installed app. In Safari, tap Share, then Add to Home Screen. Open Birdy from
              the new icon and come back here to turn notifications on.
            </p>
          </>
        )}
        {support === 'insecure' && (
          <p className="t-small text-ink-2 mt-1 max-w-prose">
            Notifications need a secure (HTTPS) address, and this one is plain http. Birdy's README explains how to give it one with Tailscale.
          </p>
        )}
        {support === 'unsupported' && (
          <p className="t-small text-ink-2 mt-1">This browser can't receive notifications.</p>
        )}

        {support === 'ok' && state === 'loading' && <div className="skeleton h-16 rounded-xl mt-2" />}
        {support === 'ok' && state === 'no-server' && (
          <p className="t-small text-ink-2 mt-1">Notifications aren't set up on the server yet.</p>
        )}
        {support === 'ok' && state === 'denied' && (
          <>
            <Card.Takeaway>Notifications are blocked</Card.Takeaway>
            <p className="t-small text-ink-2 mt-2 max-w-prose">
              This browser was told not to allow them for Birdy. Allow them in its settings (on iPhone: Settings, Notifications, Birdy),
              then come back.
            </p>
          </>
        )}

        {support === 'ok' && state === 'off' && (
          <>
            <Card.Takeaway>Off on this device</Card.Takeaway>
            <p className="t-small text-ink-2 mt-3 mb-2">Whose is it?</p>
            <DeviceName value={name} onChange={rememberName} spotters={spotters} />
            <button type="button" onClick={turnOn} disabled={busy} className="trail-btn trail-btn-primary mt-4">
              Turn on notifications
            </button>
          </>
        )}

        {support === 'ok' && state === 'on' && device && (
          <>
            <Card.Takeaway>{`On for ${device.deviceName || 'this device'}`}</Card.Takeaway>
            <div className="mt-3 mb-1">
              <p className="t-small text-ink-2 mb-2">Whose is it?</p>
              <DeviceName value={device.deviceName || ''} onChange={changeName} spotters={spotters} />
            </div>
            <div className="divide-y divide-line mt-3 border-t border-line">
              {KIND_OPTIONS.map((k) => (
                <Toggle
                  key={k.key}
                  label={k.label}
                  hint={k.hint}
                  checked={!!device.prefs.kinds[k.key]}
                  onChange={(v) => save({ prefs: { kinds: { ...device.prefs.kinds, [k.key]: v } } })}
                />
              ))}
              <Toggle
                label="Quiet hours"
                hint={quiet.on ? `Nothing between ${quiet.from} and ${quiet.to}; a summary after` : 'Notifications at any hour'}
                checked={quiet.on}
                onChange={(v) => save({ prefs: { quiet: { ...quiet, on: v } } })}
              />
              {quiet.on && (
                <div className="flex items-center gap-2 py-2.5 t-small text-ink-2">
                  <span>From</span>
                  <input
                    type="time"
                    value={quiet.from}
                    onChange={(e) => e.target.value && save({ prefs: { quiet: { ...quiet, from: e.target.value } } })}
                    className="px-2 py-1 bg-sunken rounded-md text-ink tabular"
                  />
                  <span>to</span>
                  <input
                    type="time"
                    value={quiet.to}
                    onChange={(e) => e.target.value && save({ prefs: { quiet: { ...quiet, to: e.target.value } } })}
                    className="px-2 py-1 bg-sunken rounded-md text-ink tabular"
                  />
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              <button type="button" onClick={test} disabled={busy} className="trail-btn trail-btn-outline">Send a test</button>
              <button type="button" onClick={turnOff} disabled={busy} className="trail-btn trail-btn-outline">Turn off on this device</button>
            </div>
          </>
        )}

        {status && <p className="t-caption text-ink-2 mt-3" role="status">{status}</p>}
      </Card>
    </div>
  );
}
