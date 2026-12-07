import { h, header } from './dom.js';

export function render(root, _params, ctx) {
  const view = h('<div data-screen="settings"></div>');
  view.append(header('Settings', ctx));
  root.append(view);
}
