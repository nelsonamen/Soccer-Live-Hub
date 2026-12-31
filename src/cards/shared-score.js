// Render a match score value safely. Providers normally send a scalar
// ("2"/2), but ESPN can send an object ({value, displayValue}) for in-progress
// matches; passing that straight into a template renders "[object Object]".
// Scalars pass through unchanged so existing "N/A"/"-" behaviour is preserved.
export function scoreText(v, fallback = '0') {
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'object') {
    const inner = v.displayValue ?? v.value;
    return inner === null || inner === undefined ? fallback : String(inner);
  }
  return v;
}

export function shootoutText(outcome, label) {
  if (!outcome.completed || outcome.penHome == null || outcome.penAway == null) return '';
  return `${outcome.penHome}-${outcome.penAway} ${label}`;
}

export function finalStatusText(outcome, translate, compact = false) {
  if (outcome.completed === false) return '';
  if (outcome.hasPenalties || outcome.statusCode === 'PEN') {
    return shootoutText(outcome, translate('status.pen_short')) || translate('status.pen');
  }
  if (compact) return outcome.statusCode === 'AET' ? translate('status.aet') : '';
  return translate(outcome.statusCode === 'AET' ? 'status.extra_time' : 'status.full_time');
}
