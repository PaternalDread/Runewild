export function formatCompactNumber(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs < 1_000) {
    return `${sign}${Math.floor(abs)}`;
  }
  if (abs < 1_000_000) {
    const scaled = abs / 1_000;
    const formatted = scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '');
    return `${sign}${formatted}K`;
  }
  if (abs < 1_000_000_000) {
    const scaled = abs / 1_000_000;
    const formatted = scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '');
    return `${sign}${formatted}M`;
  }
  const scaled = abs / 1_000_000_000;
  const formatted = scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '');
  return `${sign}${formatted}B`;
}

export function formatExactNumber(value: number): string {
  return Math.floor(value).toLocaleString('en-US');
}
