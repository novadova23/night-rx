import { h, header } from './dom.js';

export function render(root, _params, ctx) {
  const view = h('<div data-screen="result"></div>');
  view.append(header('Result', ctx));
  root.append(view);
}
