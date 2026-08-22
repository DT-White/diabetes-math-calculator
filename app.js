const suppliedDefaults = {
  scaling: [
    { min: 0, max: 9, multiplier: 0 },
    { min: 10, max: 19, multiplier: .25 },
    { min: 20, max: 29, multiplier: .5 },
    { min: 30, max: 39, multiplier: .67 },
    { min: 40, max: 49, multiplier: .75 },
    { min: 50, max: null, multiplier: 1 }
  ],
  timing: [
    { min: '1.0', max: '1.9', hours: 3 },
    { min: '2.0', max: '2.9', hours: 4 },
    { min: '3.0', max: '3.9', hours: 5 },
    { min: '4.0', max: '4.9', hours: 6 },
    { min: '5.0', max: '5.9', hours: 7 },
    { min: '6.0', max: null, hours: 8 }
  ],
  proteinAdjustments: [ { hours: 4, multiplier: .75 }, { hours: 5, multiplier: .6 }, { hours: 8, multiplier: .38 } ]
};

let settings = JSON.parse(JSON.stringify(suppliedDefaults));
const $ = id => document.getElementById(id);
const fmt = (value, digits = 2) => Number(value).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const readNumber = id => Math.max(0, Number($(id).value) || 0);

function renderSettings() {
  $('scaling-table').querySelector('tbody').innerHTML = settings.scaling.map((band, i) => `
    <tr><td><input aria-label="Band ${i + 1} minimum grams" class="scale-min" data-index="${i}" type="number" min="0" step="0.1" value="${band.min}"></td>
    <td><input aria-label="Band ${i + 1} maximum grams" class="scale-max" data-index="${i}" type="number" min="0" step="0.1" placeholder="No maximum" value="${band.max ?? ''}"></td>
    <td><input aria-label="Band ${i + 1} multiplier" class="scale-multiplier" data-index="${i}" type="number" min="0" step="0.01" value="${band.multiplier}"></td>
    <td><button class="remove" data-type="scale" data-index="${i}" type="button" aria-label="Remove scaling band">×</button></td></tr>`).join('');
  $('timing-table').querySelector('tbody').innerHTML = settings.timing.map((band, i) => `
    <tr><td><input aria-label="Timing band ${i + 1} minimum FPU" class="timing-min" data-index="${i}" type="number" min="0" step="0.1" value="${band.min}"></td>
    <td><input aria-label="Timing band ${i + 1} maximum FPU" class="timing-max" data-index="${i}" type="number" min="0" step="0.1" placeholder="No maximum" value="${band.max ?? ''}"></td>
    <td><input aria-label="Timing band ${i + 1} duration hours" class="timing-hours" data-index="${i}" type="number" min="0" step="0.1" value="${band.hours}"></td>
    <td><button class="remove" data-type="timing" data-index="${i}" type="button" aria-label="Remove timing band">×</button></td></tr>`).join('');
  $('protein-adjustment-table').querySelector('tbody').innerHTML = settings.proteinAdjustments.map((rule, i) => `
    <tr><td><input aria-label="Adjustment ${i + 1} protein-only duration hours" class="adjust-hours" data-index="${i}" type="number" min="0" step="0.1" value="${rule.hours}"></td>
    <td><input aria-label="Adjustment ${i + 1} multiplier" class="adjust-multiplier" data-index="${i}" type="number" min="0" step="0.01" value="${rule.multiplier}"></td>
    <td><button class="remove" data-type="adjustment" data-index="${i}" type="button" aria-label="Remove protein adjustment">×</button></td></tr>`).join('');
}

function getScaling(value) {
  const matches = settings.scaling.filter(b => value >= b.min && (b.max === null || value <= b.max));
  return matches.length === 1 ? matches[0] : null;
}
function getTiming(fpu) {
  const timingFpu = roundTimingFpu(fpu);
  const boundaryTolerance = 1e-9;
  const matches = settings.timing.filter(band =>
    timingFpu + boundaryTolerance >= Number(band.min) &&
    (band.max === null || timingFpu - boundaryTolerance <= Number(band.max))
  );
  return matches.length === 1 ? matches[0] : null;
}
function decimalPlaces(value) {
  const text = String(value);
  return text.includes('.') ? text.split('.')[1].length : 0;
}
function timingPrecision() {
  return Math.max(0, ...settings.timing.flatMap(band => [band.min, band.max].filter(value => value !== null).map(decimalPlaces)));
}
function roundTimingFpu(fpu) {
  const precision = timingPrecision();
  const factor = 10 ** precision;
  return Math.round((fpu + Number.EPSILON) * factor) / factor;
}
function formatTimingFpu(fpu) {
  const precision = timingPrecision();
  return fpu.toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision });
}
function calculate() {
  const protein = readNumber('protein'), fat = readNumber('fat');
  const proteinBand = getScaling(protein), fatBand = getScaling(fat);
  const message = $('result-message');
  if (!proteinBand || !fatBand) {
    message.hidden = false; message.textContent = 'Each entered amount must match exactly one scaling range. Review the scaling bands in Settings.';
    ['total-equivalent','total-fpu','upfront-equivalent','upfront-percent','extended-equivalent','extended-percent','duration'].forEach(id => $(id).textContent = '—');
    $('math-lines').innerHTML = ''; return;
  }
  message.hidden = true;
  const scaledProtein = protein * proteinBand.multiplier, scaledFat = fat * fatBand.multiplier;
  const proteinCalories = scaledProtein * 4, fatCalories = scaledFat * 9;
  const totalCalories = proteinCalories + fatCalories, totalEquivalent = totalCalories / 10, fpu = totalCalories / 100;
  // The provisional up-front convention requested by the user: protein-only equivalent / total equivalent.
  const proteinOnlyEquivalent = proteinCalories / 10;
  const proteinOnlyFpu = proteinCalories / 100;
  const proteinTimingFpu = roundTimingFpu(proteinOnlyFpu);
  const totalTimingFpu = roundTimingFpu(fpu);
  const proteinTiming = getTiming(proteinOnlyFpu);
  const adjustment = proteinTiming ? settings.proteinAdjustments.find(rule => rule.hours === proteinTiming.hours) : null;
  const adjustmentMultiplier = adjustment ? adjustment.multiplier : 1;
  const adjustedProteinEquivalent = proteinOnlyEquivalent * adjustmentMultiplier;
  const upfrontPercent = totalEquivalent === 0 ? 0 : adjustedProteinEquivalent / totalEquivalent * 100;
  const extendedPercent = 100 - upfrontPercent;
  const timing = getTiming(fpu);
  $('total-equivalent').textContent = fmt(totalEquivalent); $('total-fpu').textContent = `${fmt(fpu)} FPU`;
  $('upfront-percent').textContent = `${fmt(upfrontPercent, 1)}%`; $('upfront-equivalent').textContent = `${fmt(adjustedProteinEquivalent)}g equivalent`;
  $('extended-percent').textContent = `${fmt(extendedPercent, 1)}%`; $('extended-equivalent').textContent = `${fmt(totalEquivalent - adjustedProteinEquivalent)}g equivalent`;
  $('duration').textContent = timing ? `${fmt(timing.hours, 1)} hours` : 'No timing band configured';
  const range = band => `${fmt(band.min)}–${band.max === null ? '∞' : fmt(band.max)}g × ${fmt(band.multiplier)}`;
  $('math-lines').innerHTML = [
    [`Protein scaling`, `${fmt(protein)}g in ${range(proteinBand)} = <strong>${fmt(scaledProtein)}g scaled protein</strong>`],
    [`Fat scaling`, `${fmt(fat)}g in ${range(fatBand)} = <strong>${fmt(scaledFat)}g scaled fat</strong>`],
    [`Protein calories`, `${fmt(scaledProtein)}g × 4 kcal/g = <strong>${fmt(proteinCalories)} kcal</strong>`],
    [`Fat calories`, `${fmt(scaledFat)}g × 9 kcal/g = <strong>${fmt(fatCalories)} kcal</strong>`],
    [`Total carb equivalent`, `(${fmt(proteinCalories)} + ${fmt(fatCalories)}) kcal ÷ 10 = <strong>${fmt(totalEquivalent)}g</strong>`],
    [`Fat-protein units`, `${fmt(totalCalories)} kcal ÷ 100 = <strong>${fmt(fpu)} FPU</strong>`],
    [`Protein-only Warsaw result`, `${fmt(proteinCalories)} kcal ÷ 10 = ${fmt(proteinOnlyEquivalent)}g; ${fmt(proteinCalories)} kcal ÷ 100 = ${fmt(proteinOnlyFpu)} FPU (timing uses ${formatTimingFpu(proteinTimingFpu)} FPU, rounded to ${timingPrecision()} decimal place${timingPrecision() === 1 ? '' : 's'}) → <strong>${proteinTiming ? fmt(proteinTiming.hours,1) + ' hours' : 'no timing band'}</strong>`],
    [`Protein-only adjustment`, `${fmt(proteinOnlyEquivalent)}g × ${fmt(adjustmentMultiplier)}${adjustment ? ` (configured for ${fmt(proteinTiming.hours,1)} hours)` : ' (no matching adjustment; default)'} = <strong>${fmt(adjustedProteinEquivalent)}g</strong>`],
    [`Give up front (provisional)`, `${fmt(adjustedProteinEquivalent)}g ÷ ${fmt(totalEquivalent)}g × 100 = <strong>${fmt(upfrontPercent,1)}%</strong>`],
    [`Extended portion`, `${fmt(totalEquivalent)}g − ${fmt(adjustedProteinEquivalent)}g = <strong>${fmt(totalEquivalent - adjustedProteinEquivalent)}g (${fmt(extendedPercent,1)}%)</strong>; total ${fmt(fpu)} FPU is classified as ${formatTimingFpu(totalTimingFpu)} FPU for timing`]
  ].map(([label, body], i) => `<div class="math-line ${i > 5 ? 'full' : ''}"><span class="formula">${label}</span>${body}</div>`).join('');
}

document.addEventListener('input', event => {
  const target = event.target, index = Number(target.dataset.index);
  if (target.matches('.scale-min')) settings.scaling[index].min = Number(target.value);
  if (target.matches('.scale-max')) settings.scaling[index].max = target.value === '' ? null : Number(target.value);
  if (target.matches('.scale-multiplier')) settings.scaling[index].multiplier = Number(target.value);
  if (target.matches('.timing-min')) settings.timing[index].min = target.value;
  if (target.matches('.timing-max')) settings.timing[index].max = target.value === '' ? null : target.value;
  if (target.matches('.timing-hours')) settings.timing[index].hours = Number(target.value);
  if (target.matches('.adjust-hours')) settings.proteinAdjustments[index].hours = Number(target.value);
  if (target.matches('.adjust-multiplier')) settings.proteinAdjustments[index].multiplier = Number(target.value);
  calculate();
});
document.addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button) return;
  if (button.id === 'add-band') { settings.scaling.push({ min: 0, max: null, multiplier: 1 }); renderSettings(); }
  if (button.id === 'add-timing') { settings.timing.push({ min: '0', max: null, hours: 0 }); renderSettings(); }
  if (button.id === 'add-adjustment') { settings.proteinAdjustments.push({ hours: 0, multiplier: 1 }); renderSettings(); }
  if (button.dataset.type === 'scale') { settings.scaling.splice(Number(button.dataset.index), 1); renderSettings(); }
  if (button.dataset.type === 'timing') { settings.timing.splice(Number(button.dataset.index), 1); renderSettings(); }
  if (button.dataset.type === 'adjustment') { settings.proteinAdjustments.splice(Number(button.dataset.index), 1); renderSettings(); }
  if (button.id === 'reset') { settings = JSON.parse(JSON.stringify(suppliedDefaults)); renderSettings(); }
  calculate();
});
['protein','fat'].forEach(id => $(id).addEventListener('input', calculate));
renderSettings(); calculate();
