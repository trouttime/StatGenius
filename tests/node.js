import { readFile } from 'node:fs/promises';
import { runSuite } from './suite.js';
import { runAskSuite } from './ask-suite.js';
import { runCustomSuite } from './custom-suite.js';
import { run as runLlmSuite } from './llm-suite.js';
import { run as runPlayModel } from './playmodel-suite.js';
import { run as runRemote, runEngine, runSmart } from './remote-suite.js';
import { runAnalyst } from './analyst-suite.js';
import { run as runOdds } from './odds-suite.js';
import { run as runLiveMerge } from './livemerge-suite.js';

import { run as runCoach } from './coach-suite.js';
import { run as runOnside } from './onside-suite.js';

const load = async (f) => JSON.parse(await readFile(new URL(f, import.meta.url)));
let failed = 0;
for (const [name, run] of [['Plays and stats', runSuite], ['Questions', runAskSuite], ['Made-up stats', runCustomSuite], ['Model rewrites', runLlmSuite], ['Remote model', runRemote], ['Remote in engine', runEngine], ['Smart plans', runSmart], ['Injury impact', runAnalyst], ['Field positions', runPlayModel], ['Win probability', runOdds], ['Fast live plays', runLiveMerge], ['Coach salaries', runCoach], ['Onside kicks', runOnside]]) {
  const { count, failures } = await run(load);
  for (const f of failures) console.log(`FAIL ${f}`);
  console.log(`${name}: ${count - failures.length}/${count} passed`);
  failed += failures.length;
}
process.exit(failed ? 1 : 0);
