/**
 * Checks a share-card request. Everything on the card comes from the client, so each field is
 * typed, length-capped and array-capped here; anything else is a ShareInputError (400).
 */

import { isScientificName, isIsoDate } from '../../utils/validate.js';

export class ShareInputError extends Error {}

export const KINDS = ['fact', 'gardenYear', 'today'];
export const SHAPE_NAMES = ['portrait', 'story'];
export const LOOKS = ['field', 'paper'];

const fail = (msg) => { throw new ShareInputError(msg); };

function str(v, max, name, { required = false } = {}) {
  if (v == null || v === '') return required ? fail(`${name} is required`) : undefined;
  if (typeof v !== 'string') fail(`${name} must be a string`);
  const s = v.replace(/[\u0000-\u001f]/g, ' ').trim();
  if (s.length > max) fail(`${name} is longer than ${max} characters`);
  return s;
}

function num(v, name, { nullable = false } = {}) {
  if (v == null && nullable) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e9) fail(`${name} must be a number`);
  return v;
}

function arr(v, max, name, { min = 0 } = {}) {
  if (!Array.isArray(v)) fail(`${name} must be an array`);
  if (v.length > max) fail(`${name} has more than ${max} items`);
  if (v.length < min) fail(`${name} needs at least ${min} items`);
  return v;
}

function obj(v, name) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(`${name} must be an object`);
  return v;
}

function sci(v, name) {
  if (!isScientificName(v)) fail(`${name} is not a scientific name`);
  return v;
}

const common = (d) => ({ eyebrow: str(d.eyebrow, 80, 'eyebrow'), footerRight: str(d.footerRight, 60, 'footerRight') });

const DATA = {
  fact(d) {
    return {
      ...common(d),
      big: str(d.big, 12, 'big'),
      unit: str(d.unit, 30, 'unit'),
      headline: str(d.headline, 200, 'headline', { required: true }),
      detail: str(d.detail, 400, 'detail'),
      support: str(d.support, 300, 'support'),
      scientificName: d.scientificName == null ? undefined : sci(d.scientificName, 'scientificName'),
    };
  },
  gardenYear(d) {
    const weeks = arr(d.weeks, 60, 'weeks', { min: 1 });
    if (!weeks.every(isIsoDate)) fail('weeks must be dates');
    return {
      ...common(d),
      title: str(d.title, 220, 'title', { required: true }),
      subtitle: str(d.subtitle, 300, 'subtitle'),
      weeks,
      rows: arr(d.rows, 40, 'rows', { min: 1 }).map((r, i) => {
        obj(r, `rows[${i}]`);
        const steps = arr(r.steps, weeks.length, `rows[${i}].steps`, { min: weeks.length });
        if (!steps.every((s) => Number.isInteger(s) && s >= -1 && s <= 7)) fail(`rows[${i}].steps must be -1 to 7`);
        return { name: str(r.name, 40, `rows[${i}].name`, { required: true }), status: str(r.status, 30, `rows[${i}].status`), steps };
      }),
    };
  },
  today(d) {
    return {
      ...common(d),
      title: str(d.title, 220, 'title', { required: true }),
      isToday: d.isToday === true,
      stats: arr(d.stats ?? [], 3, 'stats').map((st, i) => (obj(st, `stats[${i}]`), {
        label: str(st.label, 40, `stats[${i}].label`, { required: true }),
        value: str(String(st.value ?? ''), 20, `stats[${i}].value`, { required: true }),
        note: str(st.note, 60, `stats[${i}].note`),
      })),
      hours: arr(d.hours, 24, 'hours', { min: 24 }).map((h, i) => (obj(h, `hours[${i}]`), {
        hour: i, today: num(h.today, `hours[${i}].today`, { nullable: true }), median: num(h.median ?? 0, `hours[${i}].median`),
      })),
      top: arr(d.top ?? [], 5, 'top').map((b, i) => (obj(b, `top[${i}]`), {
        scientificName: sci(b.scientificName, `top[${i}].scientificName`),
        name: str(b.name, 40, `top[${i}].name`, { required: true }),
        count: num(b.count, `top[${i}].count`),
      })),
    };
  },
};

export function validateShareRequest(body) {
  obj(body, 'body');
  if (!KINDS.includes(body.kind)) fail(`kind must be one of ${KINDS.join(', ')}`);
  if (!SHAPE_NAMES.includes(body.shape)) fail(`shape must be one of ${SHAPE_NAMES.join(', ')}`);
  if (!LOOKS.includes(body.look)) fail(`look must be one of ${LOOKS.join(', ')}`);
  return { kind: body.kind, shape: body.shape, look: body.look, data: DATA[body.kind](obj(body.data, 'data')) };
}
