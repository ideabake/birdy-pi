/**
 * Settings: the same choices as the setup wizard, changeable later, plus the background jobs.
 * People save at once. The garden and eBird are read by the server as it starts, so saving
 * those restarts Birdy (a few seconds; the page waits for it).
 */

import { useEffect, useState } from 'react';
import Card from '../components/Card';
import { PageLayout } from '../components/layout';
import { GardenFields, PeopleFields, EbirdFields } from '../components/setup/fields';
import UpdateCard from '../components/settings/UpdateCard';
import { useSite } from '../site';

const JOB_STATE = { waiting: 'Waiting', running: 'Running', done: 'Done', failed: 'Stopped early' };

export default function Settings({ onNavigate, onSelectSpecies, currentView }) {
  const site = useSite();
  const [data, setData] = useState(null);
  const [garden, setGarden] = useState(null);
  const [people, setPeople] = useState([]);
  const [ebird, setEbird] = useState(null);
  const [note, setNote] = useState({});
  const [busy, setBusy] = useState(null);

  const load = async () => {
    try {
      const r = await fetch('/api/settings');
      if (!r.ok) return;
      const d = await r.json();
      setData(d);
      setGarden((g) => g ?? { siteName: d.settings.siteName ?? '', lat: String(d.settings.lat ?? ''), lng: String(d.settings.lng ?? '') });
      setPeople((p) => (p.length ? p : d.settings.spotters ?? []));
      setEbird((e) => e ?? d.settings.ebird);
    } catch { /* keep what is on screen */ }
  };
  useEffect(() => { load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, []);

  const savePeople = async () => {
    setBusy('people');
    try {
      const r = await fetch('/api/settings/spotters', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spotters: people }) });
      const d = await r.json();
      if (!r.ok) { setNote({ people: d.error }); return; }
      setPeople(d.spotters);
      setNote({ people: 'Saved.' });
      site.reload();
    } catch { setNote({ people: 'Could not save. Try again.' }); } finally { setBusy(null); }
  };

  const saveGarden = async () => {
    setBusy('garden');
    try {
      const r = await fetch('/api/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteName: garden.siteName, lat: Number.parseFloat(garden.lat), lng: Number.parseFloat(garden.lng), ebird: ebird === null ? null : ebird }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setNote({ garden: d.error || 'Could not save.' }); setBusy(null); return; }
      setNote({ garden: 'Saved. Birdy is restarting.' });
      setTimeout(() => window.location.reload(), 4000);
    } catch { setNote({ garden: 'Could not save. Try again.' }); setBusy(null); }
  };

  return (
    <PageLayout currentView={currentView} onNavigate={onNavigate} onSelectSpecies={onSelectSpecies}>
      <div className="max-w-2xl mx-auto px-4 py-6 flex flex-col gap-4">
        {!data || !garden ? <div className="skeleton h-64 rounded-2xl" /> : (
          <>
            <Card>
              <Card.Eyebrow>Who's watching</Card.Eyebrow>
              <PeopleFields value={people} onChange={(p) => { setPeople(p); setNote({}); }} />
              <div className="flex items-center gap-3 mt-4">
                <button type="button" className="trail-btn trail-btn-primary" disabled={busy !== null || people.some((p) => !p.name.trim())} onClick={savePeople}>Save people</button>
                {note.people && <span className="t-small text-ink-2" role="status">{note.people}</span>}
              </div>
            </Card>

            <Card>
              <Card.Eyebrow>The garden</Card.Eyebrow>
              <div className="mt-2"><GardenFields value={garden} onChange={(g) => { setGarden(g); setNote({}); }} /></div>
              <h3 className="t-small font-semibold text-ink mt-6 mb-2">eBird</h3>
              <EbirdFields value={ebird} onChange={setEbird} lat={garden.lat} lng={garden.lng} testUrl="/api/settings/ebird-test" />
              <div className="flex items-center gap-3 mt-5">
                <button type="button" className="trail-btn trail-btn-primary" disabled={busy !== null} onClick={saveGarden}>Save and restart</button>
                {note.garden && <span className="t-small text-ink-2" role="status">{note.garden}</span>}
              </div>
            </Card>

            {data.jobs.length > 0 && (
              <Card>
                <Card.Eyebrow info="These run once, in the background, after setup. Both can be stopped and carry on where they left off the next time Birdy starts.">Background work</Card.Eyebrow>
                <ul className="mt-2 divide-y divide-line">
                  {data.jobs.map((j) => (
                    <li key={j.name} className="py-2.5">
                      <p className="t-small text-ink"><b>{j.label}</b> · {JOB_STATE[j.state] ?? j.state}</p>
                      {j.line && <p className="t-caption text-ink-3 mt-0.5 break-words">{j.line}</p>}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <UpdateCard />

            <Card>
              <Card.Eyebrow>Where things are</Card.Eyebrow>
              <dl className="t-small text-ink-2 mt-2 space-y-1.5 break-words">
                <div><dt className="inline text-ink font-semibold">BirdNET-Pi database: </dt><dd className="inline">{data.settings.dbPath}</dd></div>
                <div><dt className="inline text-ink font-semibold">Recordings: </dt><dd className="inline">{data.settings.audioBase}</dd></div>
              </dl>
              <p className="t-caption text-ink-3 mt-3">Birdy only reads these.</p>
            </Card>
          </>
        )}
      </div>
    </PageLayout>
  );
}
