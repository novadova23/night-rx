// Screenshot the result screen for a fixture. Usage: node tools/shot-count.mjs fixture.png out.png
import { startServer, openPhone } from '../tests/ui/helpers.mjs';
import { fixturePath } from '../tests/helpers/load-image.mjs';
const [fixture, out] = process.argv.slice(2);
const server = await startServer(), ph = await openPhone(), p = ph.page;
await p.goto(server.url + '/index.html'); await p.waitForSelector('[data-screen="home"]');
await p.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Count', exact: true }).click();
await p.waitForSelector('[data-screen="camera"]');
await p.screenshot({ path: out.replace('.png', '-camera.png') });
await p.setInputFiles('[data-photo-input]', fixturePath(fixture));
await p.waitForSelector('[data-count-state="done"]', { timeout: 30000 });
await p.waitForTimeout(400);
await p.screenshot({ path: out });
if (ph.errors.length) console.log('errors:', ph.errors);
await ph.browser.close(); await server.close();
