/**
 * A tiny element builder for satori: htm tagged templates produce { type, props } trees,
 * so the templates read like JSX without a build step.
 */

import htm from 'htm';

function h(type, props, ...children) {
  const kids = children.flat(Infinity).filter((c) => c != null && c !== false && c !== '');
  return { type, props: { ...(props || {}), children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids } };
}

export const html = htm.bind(h);
