const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Day99 = require('../src/engine.js');

test('Mulberry32 repeats a seeded stream', () => {
  const a = Day99.mulberry32(42); const b = Day99.mulberry32(42);
  assert.deepEqual(Array.from({ length: 8 }, a), Array.from({ length: 8 }, b));
});

test('engine also exposes Day99 in a browser-like global context', () => {
  const context = { globalThis: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/engine.js'), 'utf8'), context);
  assert.equal(typeof context.globalThis.Day99.generateSyntheticCohort, 'function');
});

test('Mulberry32 values are in [0, 1)', () => {
  const random = Day99.mulberry32(2);
  for (let i = 0; i < 100; i += 1) assert.ok(random() >= 0 && random() < 1);
});

test('Gaussian sampler is deterministic from a seeded stream', () => {
  const a = Day99.mulberry32(9); const b = Day99.mulberry32(9);
  assert.deepEqual(Array.from({ length: 4 }, () => Day99.gaussian(a)), Array.from({ length: 4 }, () => Day99.gaussian(b)));
});

test('synthetic cohorts are deterministic and labelled', () => {
  assert.deepEqual(Day99.generateSyntheticCohort({ seed: 4, n: 8 }), Day99.generateSyntheticCohort({ seed: 4, n: 8 }));
  assert.equal(Day99.generateSyntheticCohort({ seed: 4, n: 1 }).provenance, 'synthetic');
});

test('synthetic cohort exposes baseline survival and truth fields', () => {
  const cohort = Day99.generateSyntheticCohort({ seed: 7, n: 12 });
  assert.equal(cohort.patients.length, 12);
  assert.ok(cohort.patients.every((patient) => patient.id && patient.time > 0 && [0, 1].includes(patient.event)));
  assert.deepEqual(Object.keys(cohort.groundTruth).includes('ecog_slope'), true);
});

test('synthetic longitudinal signals use the requested names and stop by day 180', () => {
  const cohort = Day99.generateSyntheticCohort({ seed: 3, n: 20 });
  assert.deepEqual(new Set(cohort.records.map((record) => record.signal)), new Set(['ecog', 'systolic', 'qs_pain', 'qs_fatigue']));
  assert.ok(cohort.records.every((record) => record.day <= 180));
});

test('landmark builder reports dropped post-landmark records', () => {
  const cohort = Day99.generateSyntheticCohort({ seed: 7, n: 60 });
  const result = Day99.buildLandmarkFeatures(cohort, { landmarkDay: 99, riskSet: false });
  assert.ok(result.droppedRecords > 0);
});

test('post-landmark measurements cannot affect landmark features', () => {
  const cohort = Day99.generateSyntheticCohort({ seed: 7, n: 60 });
  const baseline = Day99.buildLandmarkFeatures(cohort, { landmarkDay: 99, riskSet: false });
  const changed = { ...cohort, records: cohort.records.map((record) => record.day > 99 ? { ...record, value: 1e9 } : record) };
  const guarded = Day99.buildLandmarkFeatures(changed, { landmarkDay: 99, riskSet: false });
  assert.deepEqual(guarded.rows, baseline.rows);
  assert.equal(guarded.droppedRecords, baseline.droppedRecords);
});

test('landmark feature rows contain summaries and baseline fields', () => {
  const cohort = Day99.generateSyntheticCohort({ seed: 2, n: 12 });
  const row = Day99.buildLandmarkFeatures(cohort, { riskSet: false }).rows[0];
  for (const name of ['age', 'ecog', 'prior_lines', 'tumour_burden', 'biomarker', 'ecog_last', 'ecog_slope', 'ecog_mean', 'ecog_sd', 'ecog_count', 'ecog_missing']) {
    assert.ok(name in row.features, name);
  }
});

test('risk-set option excludes event and censor times at or before landmark', () => {
  const cohort = Day99.generateSyntheticCohort({ seed: 10, n: 200 });
  const all = Day99.buildLandmarkFeatures(cohort, { landmarkDay: 99, riskSet: false });
  const risk = Day99.buildLandmarkFeatures(cohort, { landmarkDay: 99, riskSet: true });
  assert.equal(risk.excludedPatients, cohort.patients.filter((patient) => patient.time <= 99).length);
  assert.equal(risk.rows.length + risk.excludedPatients, all.rows.length);
  assert.ok(risk.rows.every((row) => row.time > 99));
});

test('Harrell concordance is one for perfect ordering', () => {
  const rows = [{ time: 1, event: 1 }, { time: 2, event: 1 }, { time: 3, event: 0 }];
  assert.equal(Day99.concordance(rows, [3, 2, 1]), 1);
});

test('Harrell concordance is zero for reversed ordering', () => {
  const rows = [{ time: 1, event: 1 }, { time: 2, event: 1 }, { time: 3, event: 0 }];
  assert.equal(Day99.concordance(rows, [1, 2, 3]), 0);
});

test('score ties receive half credit', () => {
  assert.equal(Day99.concordance([{ time: 1, event: 1 }, { time: 2, event: 1 }], [4, 4]), 0.5);
});

test('Harrell concordance ignores incomparable censored pairs', () => {
  assert.ok(Number.isNaN(Day99.concordance([{ time: 1, event: 0 }, { time: 2, event: 0 }], [2, 1])));
});

test('Cox ridge fit converges and recovers the strongest positive synthetic effect sign', () => {
  const cohort = Day99.generateSyntheticCohort({ seed: 7, n: 600 });
  const built = Day99.buildLandmarkFeatures(cohort, { landmarkDay: 99, riskSet: true });
  const model = Day99.fitCox(built.rows, built.featureNames, { lambda: 1 });
  assert.equal(model.converged, true);
  assert.ok(model.coefficients.ecog_slope > 0);
  assert.ok(Number.isFinite(model.logLik));
  assert.ok(model.gradientNorm < 1e-5);
});

test('Cox prediction returns a numeric linear predictor', () => {
  const rows = [
    { id: 'a', time: 1, event: 1, features: { x: 0 } },
    { id: 'b', time: 2, event: 1, features: { x: 1 } },
    { id: 'c', time: 3, event: 0, features: { x: 2 } }
  ];
  const model = Day99.fitCox(rows, ['x'], { lambda: 0.1 });
  assert.ok(Number.isFinite(Day99.predictRisk(model, rows[2])));
  assert.deepEqual(Object.keys(model.coefficients), ['x']);
});

test('cross-validation is deterministic and exceeds 0.60 on the locked synthetic case', () => {
  const built = Day99.buildLandmarkFeatures(Day99.generateSyntheticCohort({ seed: 7, n: 600 }), { landmarkDay: 99, riskSet: true });
  const one = Day99.crossValidate(built.rows, built.featureNames, { folds: 5, seed: 7, lambda: 1 });
  const two = Day99.crossValidate(built.rows, built.featureNames, { folds: 5, seed: 7, lambda: 1 });
  assert.deepEqual(one, two);
  assert.ok(one.mean > 0.60, `observed ${one.mean}`);
});

test('Kaplan-Meier starts at one and steps down at observed events', () => {
  const curve = Day99.kaplanMeier([{ time: 1, event: 1 }, { time: 2, event: 1 }, { time: 3, event: 0 }]);
  assert.equal(curve[0].survival, 1);
  assert.ok(Math.abs(curve.at(-1).survival - 1 / 3) < 1e-12);
  assert.ok(curve.every((point, index) => index === 0 || point.survival <= curve[index - 1].survival));
});

test('quintile calibration has five ordered groups and higher observed risk in Q5', () => {
  const built = Day99.buildLandmarkFeatures(Day99.generateSyntheticCohort({ seed: 7, n: 600 }), { landmarkDay: 99, riskSet: true });
  const model = Day99.fitCox(built.rows, built.featureNames, { lambda: 1 });
  const scores = built.rows.map((row) => Day99.predictRisk(model, row));
  const calibration = Day99.calibrationByQuintile(built.rows, scores, model, 180);
  assert.equal(calibration.length, 5);
  assert.ok(calibration[4].observedRisk > calibration[0].observedRisk);
});

test('CSV parser preserves quoted commas and numerically coerces values', () => {
  assert.deepEqual(Day99.parseCSV('id,time,event,note\n"A,1",12,1,"pain, fatigue"\n'), [
    { id: 'A,1', time: 12, event: 1, note: 'pain, fatigue' }
  ]);
});

test('CSV parser accepts a UTF-8 BOM before the first header', () => {
  assert.deepEqual(Day99.parseCSV('\uFEFFid,time,event,age\na,12,1,52\n'), [{ id: 'a', time: 12, event: 1, age: 52 }]);
});

test('CSV object conversion requires outcomes and retains numeric features', () => {
  const rows = Day99.rowsFromCSV(Day99.parseCSV('id,time,event,age,label\na,12,1,52,x\n'));
  assert.deepEqual(rows, [{ id: 'a', time: 12, event: 1, features: { age: 52 } }]);
  assert.throws(() => Day99.rowsFromCSV([{ id: 'a', time: 'bad', event: 1 }]), /requires a non-empty id/);
});

test('submission CSV round-trips, has required header, and sorts descending', () => {
  const csv = Day99.toSubmissionCSV([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [0.2, 0.9, 0.5]);
  assert.ok(csv.startsWith('id,prediction\n'));
  assert.deepEqual(Day99.parseCSV(csv).map((row) => row.id), ['b', 'c', 'a']);
  assert.deepEqual(Day99.parseCSV(csv).map((row) => row.prediction), [0.9, 0.5, 0.2]);
});

test('model card is JSON-able and records provenance', () => {
  const card = Day99.modelCard({ provenance: 'uploaded', landmarkDay: 99, coefficients: { age: 0.1 } });
  assert.equal(JSON.parse(JSON.stringify(card)).provenance, 'uploaded');
  assert.equal(card.landmarkDay, 99);
});
