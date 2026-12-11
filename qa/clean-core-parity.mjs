import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const [baseline,candidate]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,"utf8")));
assert.equal(Object.keys(baseline.snapshots).length,7);
assert.deepEqual(candidate.snapshots,baseline.snapshots,"Pixel hashes differ on selected UI regions");
console.log("Seven selected UI regions match pixel-for-pixel.");
// Navigation timings are diagnostic: one noisy CI measurement is not a benchmark.
console.log(JSON.stringify({baseline:baseline.timings,candidate:candidate.timings}));
