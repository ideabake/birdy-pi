/**
 * Today: a nudge to Learning for whoever last learned on this device: the streak if a round
 * today would keep it, else what is due or next. With nobody chosen yet it invites a first
 * round. Data: /api/learning/overview (src/learn/model.js).
 */

import { PiFireFill } from 'react-icons/pi';
import Card from '../Card';
import { usePolledJson } from '../../hooks/usePolledJson';
import { navigate } from '../../router';
import { loadLearner, overviewUrl, practiseTitle, streakLine } from '../../learn/model';

export default function PractiseCard() {
  const learner = loadLearner();
  const { data, error } = usePolledJson(overviewUrl(learner));
  // An unknown learner (a spotter since removed) or a failed load: the plain invitation
  const o = error ? null : data;
  if (learner && !o && !error) return null;

  return (
    <Card>
      <Card.Eyebrow info={<p>Learning teaches the garden's birds by ear and by eye in rounds of about three minutes. This card follows whoever last played on this device.</p>}>
        Learning
      </Card.Eyebrow>
      <Card.Takeaway>{practiseTitle(o)}</Card.Takeaway>
      {o?.streak.days > 0 && (
        <Card.Note className="inline-flex items-center gap-1.5">
          <PiFireFill aria-hidden="true" className="text-sun" /> {o.person.name}: {streakLine(o.streak)}
        </Card.Note>
      )}
      <div className="mt-4">
        <button type="button" className="trail-btn trail-btn-primary px-8" onClick={() => navigate({ view: 'learn' })}>
          {o ? 'Practise' : 'Start learning'}
        </button>
      </div>
    </Card>
  );
}
