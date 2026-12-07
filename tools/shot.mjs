// Screenshot a screen of the app at phone size. Usage: node tools/shot.mjs out.png [hash-or-script]
import { startServer, openPhone } from '../tests/ui/helpers.mjs';
const [out, script] = process.argv.slice(2);
const server = await startServer(), ph = await openPhone();
await ph.page.goto(server.url + '/index.html');
await ph.page.waitForSelector('[data-screen="home"]');
if (script) await ph.page.evaluate(script);
await ph.page.waitForTimeout(600);
await ph.page.screenshot({ path: out });
if (ph.errors.length) console.log('errors:', ph.errors);
await ph.browser.close(); await server.close();
