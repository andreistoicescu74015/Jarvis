// CI runs this inside the image, because the tests run outside it and do not notice a file or a package that is
// missing there. It loads everything but the programs themselves, which would start.
import { globSync } from 'node:fs';

const programs = ['cli.js', 'whatsapp-main.js', 'health-check.js'];
const files = globSync('src/**/*.js', { cwd: '/app' }).filter((file) => !programs.some((name) => file === `src/${name}`));
if (!files.length) throw new Error('there is no code in the image');
await Promise.all([...files.map((file) => import(`/app/${file}`)), import('@microsoft/copilot-sdk')]);
console.log(`loaded ${files.length} files`);
process.exit(0);
