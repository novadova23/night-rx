// Placeholder for areas that arrive in the next phase.
import { h, esc, header } from './dom.js';

export function render(root, params, ctx) {
  const view = h('<div data-screen="soon"></div>');
  view.append(header(params.title || 'Coming soon', ctx), h(`<div class="empty">${esc(params.text || 'This area arrives in the next phase.')}</div>`));
  root.append(view);
}
