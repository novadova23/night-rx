import { h, header } from './dom.js';

export function render(root, _params, ctx) {
  const view = h('<div data-screen="log"></div>');
  view.append(header('Log', ctx));
  root.append(view);
}
