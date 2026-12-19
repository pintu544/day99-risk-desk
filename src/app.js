(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const controls = $('#controls');
  const status = $('#status');
  const downloadCsv = $('#download-csv');
  const downloadCard = $('#download-card');
  let uploadedRows = null;
  let provenance = 'synthetic';
  let latest = null;

  const number = (value, digits = 3) => Number.isFinite(value) ? value.toFixed(digits) : '—';
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = error ? 'true' : 'false';
  };

  function renderCalibration(items) {
    $('#calibration-body').innerHTML = items.map((item) => `
      <tr><th scope="row"><span class="risk-tag q${item.quintile}">Q${item.quintile}</span></th>
      <td>${item.n}</td><td>${number(item.predictedRisk * 100, 1)}%</td><td>${number(item.observedRisk * 100, 1)}%</td></tr>`).join('');
  }

  function renderCoefficients(model, groundTruth) {
    const entries = Object.entries(model.coefficients).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const max = Math.max(...entries.map(([, value]) => Math.abs(value)), 1e-9);
    $('#truth-heading').textContent = groundTruth ? 'Truth β' : 'Truth';
    $('#coeff-body').innerHTML = entries.map(([name, value]) => {
      const truth = groundTruth ? number(groundTruth[name] ?? 0, 2) : '—';
      const width = Math.max(1, Math.round(Math.abs(value) / max * 100));
      const direction = value >= 0 ? 'beta-positive' : 'beta-negative';
      return `<tr><th scope="row" class="coefficient-table-feature">${escapeHtml(name)}</th><td class="${direction}">${number(value, 3)}</td><td>${truth}</td><td class="beta-bar-cell"><span class="beta-track" aria-label="${width}% relative magnitude"><span class="beta-bar" style="inline-size:${width}%"></span></span></td></tr>`;
    }).join('');
    $('#convergence-label').textContent = model.converged ? `Converged · ${model.iterations} iterations` : `Not converged · ${model.iterations} iterations`;
  }

  function renderRanking(rows, scores) {
    const ranked = rows.map((row, index) => ({ row, score: scores[index] }))
      .sort((a, b) => b.score - a.score);
    const ascending = [...ranked].reverse();
    const quintiles = new Map(ascending.map((item, index) => [item.row.id, Math.min(5, Math.floor(index / Math.max(1, ascending.length) * 5) + 1)]));
    $('#risk-body').innerHTML = ranked.slice(0, 15).map(({ row, score }, index) => `
      <tr><td>${index + 1}</td><th scope="row">${escapeHtml(row.id)}</th><td>${number(score, 4)}</td>
      <td><span class="risk-tag q${quintiles.get(row.id)}">Q${quintiles.get(row.id)}</span></td><td>${Math.round(row.time)}</td><td>${row.event ? 'Event' : 'Censored'}</td></tr>`).join('');
    return ranked;
  }

  function updateResults(result) {
    const { rows, model, scores, calibration, crossValidation, droppedRecords, excludedPatients, groundTruth, landmarkDay, horizon } = result;
    $('#kpi-patients').textContent = rows.length.toLocaleString();
    $('#kpi-events').textContent = rows.filter((row) => row.event === 1).length.toLocaleString();
    $('#kpi-cv').textContent = number(crossValidation.mean, 3);
    $('#kpi-apparent').textContent = number(Day99.concordance(rows, scores), 3);
    $('#kpi-dropped').textContent = droppedRecords.toLocaleString();
    $('#kpi-excluded').textContent = excludedPatients.toLocaleString();
    $('#run-meta').textContent = `${provenance.toUpperCase()} · DAY ${landmarkDay}`;
    $('#source-badge').textContent = provenance === 'synthetic' ? 'SYNTHETIC COHORT' : 'UPLOADED CSV';
    $('#source-badge').classList.toggle('uploaded-badge', provenance !== 'synthetic');
    $('#horizon-label').textContent = `${horizon}-day horizon`;
    renderCalibration(calibration);
    renderCoefficients(model, groundTruth);
    const ranked = renderRanking(rows, scores);
    latest = { ...result, ranked };
    downloadCsv.disabled = false;
    downloadCard.disabled = false;
  }

  function runModel() {
    const landmarkDay = Number($('#landmark').value);
    const horizon = Number($('#horizon').value);
    const lambda = Number($('#lambda').value);
    const riskSet = $('#risk-set').checked;
    let rows; let featureNames; let droppedRecords = 0; let excludedPatients = 0; let groundTruth = null;
    if (uploadedRows) {
      rows = uploadedRows;
      featureNames = Object.keys(rows[0]?.features || {});
      if (!rows.length || !featureNames.length) throw new Error('The uploaded CSV needs at least one numeric feature column.');
    } else {
      const cohort = Day99.generateSyntheticCohort({ seed: Number($('#seed').value), n: Number($('#n').value) });
      const built = Day99.buildLandmarkFeatures(cohort, { landmarkDay, riskSet });
      ({ rows, featureNames, droppedRecords, excludedPatients } = built);
      groundTruth = cohort.groundTruth;
    }
    if (rows.length < 10) throw new Error('At least 10 patients are required to fit and evaluate this model.');
    const model = Day99.fitCox(rows, featureNames, { lambda });
    const scores = rows.map((row) => Day99.predictRisk(model, row));
    const crossValidation = Day99.crossValidate(rows, featureNames, { folds: 5, seed: Number($('#seed').value) || 7, lambda });
    const calibration = Day99.calibrationByQuintile(rows, scores, model, horizon);
    updateResults({ rows, model, scores, calibration, crossValidation, droppedRecords, excludedPatients, groundTruth, landmarkDay, horizon, riskSet, featureNames });
    setStatus(`${rows.length.toLocaleString()} patients fitted · ${model.converged ? 'Cox fit converged' : 'Cox fit did not converge'} · ${droppedRecords} post-landmark records withheld.`);
  }

  controls.addEventListener('submit', (event) => {
    event.preventDefault();
    setStatus('Fitting ridge Cox model and 5-fold validation…');
    downloadCsv.disabled = true;
    downloadCard.disabled = true;
    requestAnimationFrame(() => {
      try { runModel(); }
      catch (error) { setStatus(error.message || 'Model could not be fitted.', true); }
    });
  });

  $('#csv-file').addEventListener('change', async (event) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    setStatus(`Reading ${file.name}…`);
    try {
      const objects = Day99.parseCSV(await file.text());
      uploadedRows = Day99.rowsFromCSV(objects);
      if (!uploadedRows.length) throw new Error('No patient rows were found in this CSV.');
      provenance = 'uploaded';
      setStatus(`Loaded ${uploadedRows.length.toLocaleString()} patient rows from ${file.name}. Run the model to update results.`);
      controls.requestSubmit();
    } catch (error) {
      uploadedRows = null;
      provenance = 'synthetic';
      setStatus(error.message || 'Could not read that CSV. Check its header and numeric columns.', true);
    } finally {
      event.currentTarget.value = '';
    }
  });

  function download(filename, contents, type) {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  downloadCsv.addEventListener('click', () => {
    if (!latest) return;
    download('day99-ranked-risk.csv', Day99.toSubmissionCSV(latest.rows, latest.scores), 'text/csv;charset=utf-8');
  });
  downloadCard.addEventListener('click', () => {
    if (!latest) return;
    const card = Day99.modelCard({
      provenance, landmarkDay: latest.landmarkDay, riskSet: latest.riskSet, featureNames: latest.featureNames,
      coefficients: latest.model.coefficients, lambda: latest.model.lambda,
      concordance: Day99.concordance(latest.rows, latest.scores),
      crossValidationConcordance: latest.crossValidation.mean, horizon: latest.horizon
    });
    download('day99-model-card.json', `${JSON.stringify(card, null, 2)}\n`, 'application/json');
  });

  try { runModel(); }
  catch (error) { setStatus(error.message || 'The default synthetic run failed.', true); }
})();
