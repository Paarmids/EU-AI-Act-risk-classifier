// Reads a JSON array of answer sets on stdin and prints the engine's tier for each.
// Used by run.py: the eval checks the tier the rules engine gives, not anything the model says.
import { classify } from '../../engine/src/engine.ts';

let input = '';
process.stdin.on('data', d => { input += d; });
process.stdin.on('end', () => {
  const sets = JSON.parse(input) as Record<string, unknown>[];
  process.stdout.write(JSON.stringify(sets.map(a => classify(a, '2028-12-31').tier)));
});
