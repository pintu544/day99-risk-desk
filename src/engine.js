(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Day99 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function mulberry32(seed) {
    let state = Number(seed) >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gaussian(random) {
    let u = 0;
    while (u === 0) u = random();
    const v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  const TRUTH = Object.freeze({
    age: 0.12, ecog: 0.64, prior_lines: 0.22, tumour_burden: 0.46, biomarker: -0.30,
    ecog_slope: 1.5, systolic_slope: -0.42, qs_pain_slope: 0.72, qs_fatigue_slope: 0.67
  });
  const SIGNALS = ['ecog', 'systolic', 'qs_pain', 'qs_fatigue'];

  function generateSyntheticCohort({ seed = 7, n = 600 } = {}) {
    const random = mulberry32(seed);
    const patients = [];
    const records = [];
    for (let i = 0; i < n; i += 1) {
      const id = `S${String(i + 1).padStart(4, '0')}`;
      const baseline = {
        age: 42 + Math.round(random() * 38),
        ecog: Math.min(3, Math.max(0, Math.round(random() * 2.2))),
        prior_lines: Math.floor(random() * 5),
        tumour_burden: Math.max(0.2, 1.4 + gaussian(random) * 0.65),
        biomarker: random() < 0.38 ? 1 : 0
      };
      const slopes = {
        ecog: 0.0015 + 0.006 * gaussian(random) + 0.003 * baseline.ecog,
        systolic: -0.008 + 0.075 * gaussian(random),
        qs_pain: 0.002 + 0.012 * gaussian(random),
        qs_fatigue: 0.001 + 0.011 * gaussian(random)
      };
      const eta = TRUTH.age * ((baseline.age - 60) / 10) + TRUTH.ecog * baseline.ecog +
        TRUTH.prior_lines * baseline.prior_lines + TRUTH.tumour_burden * baseline.tumour_burden +
        TRUTH.biomarker * baseline.biomarker + TRUTH.ecog_slope * (slopes.ecog * 100) +
        TRUTH.systolic_slope * (slopes.systolic * 10) + TRUTH.qs_pain_slope * (slopes.qs_pain * 10) +
        TRUTH.qs_fatigue_slope * (slopes.qs_fatigue * 10);
      const u = Math.max(random(), 1e-12);
      const eventTime = 700 * Math.pow(-Math.log(u) / Math.exp(eta * 0.5), 1 / 1.35);
      const censorTime = 420 + random() * 480;
      const event = eventTime <= censorTime ? 1 : 0;
      const time = Math.max(1, Math.round(Math.min(eventTime, censorTime)));
      patients.push({ id, time, event, baseline });
      const endDay = Math.min(180, time);
      for (let day = 0; day <= endDay; day += 14) {
        const values = {
          ecog: Math.min(4, Math.max(0, baseline.ecog + slopes.ecog * day + gaussian(random) * 0.18)),
          systolic: 124 - 0.12 * baseline.age + slopes.systolic * day + gaussian(random) * 7,
          qs_pain: Math.min(10, Math.max(0, 3.2 + slopes.qs_pain * day + gaussian(random) * 1.1)),
          qs_fatigue: Math.min(10, Math.max(0, 3.6 + slopes.qs_fatigue * day + gaussian(random) * 1.1))
        };
        for (const signal of SIGNALS) records.push({ id, day, signal, value: Number(values[signal].toFixed(4)) });
      }
    }
    return { patients, records, groundTruth: { ...TRUTH }, provenance: 'synthetic' };
  }

  function buildLandmarkFeatures(cohort, { landmarkDay = 99, riskSet = true } = {}) {
    const cutoff = Number(landmarkDay);
    if (!Number.isFinite(cutoff) || cutoff < 0) throw new Error('Landmark day must be a non-negative number.');
    const droppedRecords = cohort.records.filter((record) => Number(record.day) > cutoff).length;
    const available = cohort.records.filter((record) => Number(record.day) <= cutoff);
    const byId = new Map();
    for (const record of available) {
      if (!byId.has(record.id)) byId.set(record.id, new Map());
      const bySignal = byId.get(record.id);
      if (!bySignal.has(record.signal)) bySignal.set(record.signal, []);
      bySignal.get(record.signal).push(record);
    }
    const rows = [];
    let excludedPatients = 0;
    const featureNames = Object.keys(cohort.patients[0]?.baseline || {});
    for (const signal of SIGNALS) featureNames.push(`${signal}_last`, `${signal}_slope`, `${signal}_mean`, `${signal}_sd`, `${signal}_count`, `${signal}_missing`);
    for (const patient of cohort.patients) {
      if (riskSet && Number(patient.time) <= cutoff) { excludedPatients += 1; continue; }
      const features = { ...patient.baseline };
      const patientSignals = byId.get(patient.id) || new Map();
      for (const signal of SIGNALS) {
        const values = (patientSignals.get(signal) || []).slice().sort((a, b) => Number(a.day) - Number(b.day));
        const ys = values.map((item) => Number(item.value));
        const xs = values.map((item) => Number(item.day));
        const mean = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
        const xMean = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
        const numerator = ys.reduce((sum, y, i) => sum + (xs[i] - xMean) * (y - mean), 0);
        const denominator = xs.reduce((sum, x) => sum + (x - xMean) ** 2, 0);
        features[`${signal}_last`] = ys.at(-1) ?? 0;
        features[`${signal}_slope`] = denominator ? numerator / denominator : 0;
        features[`${signal}_mean`] = mean;
        features[`${signal}_sd`] = ys.length ? Math.sqrt(ys.reduce((sum, y) => sum + (y - mean) ** 2, 0) / ys.length) : 0;
        features[`${signal}_count`] = ys.length;
        features[`${signal}_missing`] = ys.length ? 0 : 1;
      }
      // Centering age at 60 keeps the generated ground-truth coefficient interpretable.
      if ('age' in features) features.age = (features.age - 60) / 10;
      if ('tumour_burden' in features) features.tumour_burden = (features.tumour_burden);
      // Hazard uses slopes expressed per 100 days for ECOG and per 10 days for other signals.
      features.ecog_slope *= 100;
      features.systolic_slope *= 10;
      features.qs_pain_slope *= 10;
      features.qs_fatigue_slope *= 10;
      rows.push({ id: patient.id, time: Number(patient.time), event: Number(patient.event), features });
    }
    return { rows, featureNames, droppedRecords, excludedPatients };
  }

  function solveLinear(matrix, vector) {
    const n = vector.length;
    const a = matrix.map((row, i) => [...row, vector[i]]);
    for (let col = 0; col < n; col += 1) {
      let pivot = col;
      for (let row = col + 1; row < n; row += 1) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
      if (Math.abs(a[pivot][col]) < 1e-12) a[pivot][col] += 1e-8;
      [a[col], a[pivot]] = [a[pivot], a[col]];
      const divisor = a[col][col];
      for (let j = col; j <= n; j += 1) a[col][j] /= divisor;
      for (let row = 0; row < n; row += 1) {
        if (row === col) continue;
        const factor = a[row][col];
        for (let j = col; j <= n; j += 1) a[row][j] -= factor * a[col][j];
      }
    }
    return a.map((row) => row[n]);
  }

  function fitCox(rows, featureNames, { lambda = 1 } = {}) {
    if (!rows.length || !featureNames.length) throw new Error('Cox fitting requires rows and features.');
    if (!Number.isFinite(lambda) || lambda < 0) throw new Error('Ridge lambda must be a non-negative number.');
    if (rows.some((row) => !Number.isFinite(Number(row.time)) || Number(row.time) <= 0 || ![0, 1].includes(Number(row.event)))) {
      throw new Error('Cox rows require positive finite times and binary event values.');
    }
    if (!rows.some((row) => Number(row.event) === 1)) throw new Error('Cox fitting requires at least one observed event.');
    const p = featureNames.length;
    const means = featureNames.map((name) => rows.reduce((sum, row) => sum + Number(row.features[name] || 0), 0) / rows.length);
    const sds = featureNames.map((name, j) => Math.sqrt(rows.reduce((sum, row) => sum + (Number(row.features[name] || 0) - means[j]) ** 2, 0) / rows.length) || 1);
    const x = rows.map((row) => featureNames.map((name, j) => (Number(row.features[name] || 0) - means[j]) / sds[j]));
    const times = [...new Set(rows.filter((row) => Number(row.event) === 1).map((row) => Number(row.time)))].sort((a, b) => a - b);
    const timesDescending = [...times].reverse();
    const riskOrder = rows.map((_, i) => i).sort((a, b) => Number(rows[b].time) - Number(rows[a].time));
    const deathsAt = new Map(times.map((time) => [time, rows.map((r, i) => Number(r.event) === 1 && Number(r.time) === time ? i : -1).filter((i) => i >= 0)]));
    let beta = Array(p).fill(0);
    let converged = false;
    let iterations = 0;
    let gradientNorm = Infinity;
    const penalized = (b) => {
      let ll = 0;
      const weights = x.map((vector) => Math.exp(Math.max(-30, Math.min(30, dot(vector, b)))));
      let pointer = 0;
      let s0 = 0;
      for (const t of timesDescending) {
        while (pointer < riskOrder.length && Number(rows[riskOrder[pointer]].time) >= t) s0 += weights[riskOrder[pointer++]];
        const deaths = deathsAt.get(t);
        ll += deaths.reduce((sum, i) => sum + dot(x[i], b), 0) - deaths.length * Math.log(Math.max(s0, 1e-300));
      }
      return ll - 0.5 * lambda * dot(b, b);
    };
    let current = penalized(beta);
    for (; iterations < 80; iterations += 1) {
      const gradient = Array(p).fill(0);
      const info = Array.from({ length: p }, () => Array(p).fill(0));
      for (let j = 0; j < p; j += 1) gradient[j] -= lambda * beta[j];
      const weights = x.map((vector) => Math.exp(Math.max(-30, Math.min(30, dot(vector, beta)))));
      let pointer = 0;
      let s0 = 0;
      const s1 = Array(p).fill(0);
      const s2 = Array.from({ length: p }, () => Array(p).fill(0));
      for (const t of timesDescending) {
        // As event time moves earlier, add only newly at-risk observations.
        while (pointer < riskOrder.length && Number(rows[riskOrder[pointer]].time) >= t) {
          const i = riskOrder[pointer++];
          const w = weights[i];
          s0 += w;
          for (let a = 0; a < p; a += 1) {
            s1[a] += w * x[i][a];
            for (let b = 0; b < p; b += 1) s2[a][b] += w * x[i][a] * x[i][b];
          }
        }
        const deaths = deathsAt.get(t);
        for (const i of deaths) for (let a = 0; a < p; a += 1) gradient[a] += x[i][a];
        const d = deaths.length;
        for (let a = 0; a < p; a += 1) {
          gradient[a] -= d * s1[a] / s0;
          for (let b = 0; b < p; b += 1) info[a][b] += d * (s2[a][b] / s0 - (s1[a] / s0) * (s1[b] / s0));
        }
      }
      gradientNorm = Math.sqrt(dot(gradient, gradient));
      if (gradientNorm < 1e-6) { converged = true; break; }
      for (let j = 0; j < p; j += 1) info[j][j] += lambda + 1e-8;
      const step = solveLinear(info, gradient);
      let scale = 1;
      let candidate = beta.map((value, j) => value + scale * step[j]);
      while (scale > 1 / 1024 && penalized(candidate) < current) {
        scale /= 2;
        candidate = beta.map((value, j) => value + scale * step[j]);
      }
      if (Math.max(...step.map(Math.abs)) * scale < 1e-7) { beta = candidate; converged = true; iterations += 1; break; }
      beta = candidate;
      current = penalized(beta);
    }
    const rawBeta = beta.map((value, j) => value / sds[j]);
    const coefficients = Object.fromEntries(featureNames.map((name, j) => [name, rawBeta[j]]));
    const lp = rows.map((row) => featureNames.reduce((sum, name) => sum + coefficients[name] * Number(row.features[name] || 0), 0));
    let logLik = 0;
    const baselineHazard = [];
    for (const t of times) {
      const deaths = rows.filter((r) => Number(r.event) === 1 && Number(r.time) === t).length;
      const denom = rows.reduce((sum, row, i) => Number(row.time) >= t ? sum + Math.exp(Math.max(-30, Math.min(30, lp[i]))) : sum, 0);
      logLik -= deaths * Math.log(Math.max(denom, 1e-300));
      for (let i = 0; i < rows.length; i += 1) if (Number(rows[i].event) === 1 && Number(rows[i].time) === t) logLik += lp[i];
      const prev = baselineHazard.at(-1)?.cumHaz || 0;
      baselineHazard.push({ time: t, cumHaz: prev + deaths / Math.max(denom, 1e-300) });
    }
    return { beta: rawBeta, coefficients, logLik, iterations, converged, gradientNorm, means: Object.fromEntries(featureNames.map((name, j) => [name, means[j]])), sds: Object.fromEntries(featureNames.map((name, j) => [name, sds[j]])), baselineHazard, featureNames: [...featureNames], lambda };
  }

  function dot(a, b) { return a.reduce((sum, value, i) => sum + value * b[i], 0); }

  function predictRisk(model, row) {
    return model.featureNames.reduce((sum, name) => sum + model.coefficients[name] * Number(row.features[name] || 0), 0);
  }

  function concordance(rows, scores) {
    let concordant = 0;
    let comparable = 0;
    for (let i = 0; i < rows.length; i += 1) for (let j = i + 1; j < rows.length; j += 1) {
      const a = rows[i]; const b = rows[j];
      if (Number(a.time) === Number(b.time)) {
        if (Number(a.event) !== Number(b.event)) {
          const eventIndex = Number(a.event) === 1 ? i : j;
          const otherIndex = eventIndex === i ? j : i;
          comparable += 1;
          if (scores[eventIndex] > scores[otherIndex]) concordant += 1;
          else if (scores[eventIndex] === scores[otherIndex]) concordant += 0.5;
        }
      } else {
        const early = Number(a.time) < Number(b.time) ? i : j;
        const late = early === i ? j : i;
        if (Number(rows[early].event) !== 1) continue;
        comparable += 1;
        if (scores[early] > scores[late]) concordant += 1;
        else if (scores[early] === scores[late]) concordant += 0.5;
      }
    }
    return comparable ? concordant / comparable : NaN;
  }

  function kaplanMeier(rows) {
    const times = [...new Set(rows.map((row) => Number(row.time)))].sort((a, b) => a - b);
    let survival = 1;
    const curve = [{ time: 0, survival, atRisk: rows.length, events: 0 }];
    for (const time of times) {
      const atRisk = rows.filter((row) => Number(row.time) >= time).length;
      const events = rows.filter((row) => Number(row.time) === time && Number(row.event) === 1).length;
      if (events) survival *= 1 - events / atRisk;
      curve.push({ time, survival, atRisk, events });
    }
    return curve;
  }

  function calibrationByQuintile(rows, scores, model, horizon) {
    const ordered = rows.map((row, i) => ({ row, score: scores[i] })).sort((a, b) => a.score - b.score);
    const curve = model ? model.baselineHazard : [];
    const H0 = [...curve].filter((point) => point.time <= horizon).at(-1)?.cumHaz || 0;
    return Array.from({ length: 5 }, (_, q) => {
      const start = Math.floor(q * ordered.length / 5);
      const end = Math.floor((q + 1) * ordered.length / 5);
      const group = ordered.slice(start, end);
      const predicted = group.length ? group.reduce((sum, item) => sum + 1 - Math.exp(-H0 * Math.exp(Math.max(-30, Math.min(30, item.score)))), 0) / group.length : NaN;
      const horizonRows = group.map(({ row }) => ({ time: Math.min(Number(row.time), horizon), event: Number(row.time) <= horizon ? Number(row.event) : 0 }));
      const km = kaplanMeier(horizonRows);
      const observed = km.filter((point) => point.time <= horizon).at(-1)?.survival ?? 1;
      return { quintile: q + 1, n: group.length, predictedRisk: predicted, observedRisk: 1 - observed };
    });
  }

  function crossValidate(rows, featureNames, { folds = 5, seed = 7, lambda = 1 } = {}) {
    const random = mulberry32(seed);
    const indexes = rows.map((_, i) => i);
    for (let i = indexes.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
    }
    const buckets = Array.from({ length: Math.max(2, folds) }, () => []);
    indexes.forEach((index, i) => buckets[i % buckets.length].push(index));
    const scoresByFold = [];
    for (const testIndexes of buckets) {
      const testSet = new Set(testIndexes);
      const train = rows.filter((_, i) => !testSet.has(i));
      const test = rows.filter((_, i) => testSet.has(i));
      if (!test.length || !train.length) continue;
      let model;
      try { model = fitCox(train, featureNames, { lambda }); }
      catch (error) { if (/at least one observed event/.test(error.message)) continue; throw error; }
      scoresByFold.push(concordance(test, test.map((row) => predictRisk(model, row))));
    }
    const valid = scoresByFold.filter(Number.isFinite);
    return { mean: valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : NaN, folds: scoresByFold };
  }

  function parseCSV(text) {
    const matrix = [];
    let row = []; let cell = ''; let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];
      if (quoted && char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = !quoted;
      else if (char === ',' && !quoted) { row.push(cell); cell = ''; }
      else if ((char === '\n' || char === '\r') && !quoted) {
        if (char === '\r' && text[i + 1] === '\n') i += 1;
        row.push(cell); matrix.push(row); row = []; cell = '';
      } else cell += char;
    }
    if (cell.length || row.length) { row.push(cell); matrix.push(row); }
    const headers = (matrix.shift() || []).map((header, index) => (index === 0 ? header.replace(/^\uFEFF/, '') : header).trim());
    return matrix.filter((cells) => cells.some((value) => value !== '')).map((cells) => Object.fromEntries(headers.map((header, i) => {
      const value = (cells[i] ?? '').trim();
      if (value === '') return [header, ''];
      const number = Number(value);
      return [header, Number.isFinite(number) ? number : value];
    })));
  }

  function rowsFromCSV(objects) {
    return objects.map((object) => {
      const id = object.id;
      const time = Number(object.time);
      const event = Number(object.event);
      if (id === undefined || String(id).trim() === '' || object.time === '' || object.event === '' ||
          !Number.isFinite(time) || time <= 0 || ![0, 1].includes(event)) {
        throw new Error('CSV requires a non-empty id, positive numeric time, and binary numeric event column.');
      }
      const features = {};
      for (const [key, value] of Object.entries(object)) if (!['id', 'time', 'event'].includes(key) && typeof value === 'number' && Number.isFinite(value)) features[key] = value;
      return { id: String(id), time, event: event ? 1 : 0, features };
    });
  }

  function toSubmissionCSV(rows, scores) {
    const lines = ['id,prediction'];
    rows.map((row, i) => ({ id: String(row.id).replaceAll('"', '""'), score: Number(scores[i]) }))
      .sort((a, b) => b.score - a.score).forEach((item) => lines.push(`"${item.id}",${item.score}`));
    return `${lines.join('\n')}\n`;
  }

  function modelCard(details = {}) {
    return {
      title: 'Day99 Risk Desk', provenance: details.provenance || 'synthetic',
      landmarkDay: details.landmarkDay ?? 99, riskSet: details.riskSet ?? true,
      featureNames: details.featureNames || [], coefficients: details.coefficients || {},
      lambda: details.lambda ?? 1, concordance: details.concordance ?? null,
      crossValidationConcordance: details.crossValidationConcordance ?? null,
      horizon: details.horizon ?? null, createdAt: details.createdAt || new Date().toISOString(),
      disclaimer: 'Synthetic demonstration only; not a clinical model or Kaggle submission.'
    };
  }

  return { mulberry32, gaussian, generateSyntheticCohort, buildLandmarkFeatures, fitCox, predictRisk, concordance, kaplanMeier, calibrationByQuintile, crossValidate, parseCSV, rowsFromCSV, toSubmissionCSV, modelCard };
});
