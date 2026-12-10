// IV tools hub.
import { h, header } from './dom.js';
import { menuItem, CLIN_PHARM_URL } from './ref.js';

export function render(root, _p, ctx) {
  const view = h('<div data-screen="iv"></div>');
  view.append(header('IV tools', ctx));
  const list = h('<div class="stack"></div>');
  list.append(
    menuItem('Creatinine clearance', 'Cockcroft-Gault with actual, ideal and adjusted weight', () => ctx.navigate('crcl')),
    menuItem('Renal dosing reference', 'Find a drug in the dosing guides', () => ctx.navigate('renal')),
    menuItem('Vancomycin', 'Trough timing and the protocol tables', () => ctx.navigate('vanc')),
    menuItem('IV prep check', 'Volume to draw, final concentration, rate', () => ctx.navigate('ivprep')),
  );
  const cp = h(`<a class="rowbtn menu" href="${CLIN_PHARM_URL}" target="_blank" rel="noopener"><span><strong>Clinical Pharmacology</strong><br><span class="muted">Opens the website (needs signal)</span></span></a>`);
  list.append(cp);
  view.append(list);
  root.append(view);
}
