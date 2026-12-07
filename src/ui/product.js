import { h, header } from './dom.js';

export function render(root, _params, ctx) {
  const view = h('<div data-screen="product"></div>');
  view.append(header('Product', ctx));
  root.append(view);
}
