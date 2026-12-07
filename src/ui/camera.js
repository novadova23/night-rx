import { h, header } from './dom.js';

export function render(root, _params, ctx) {
  const view = h('<div data-screen="camera"></div>');
  view.append(header('Camera', ctx));
  root.append(view);
}
