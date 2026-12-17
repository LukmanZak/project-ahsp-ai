export function formatIDR(value: string | number): string {
  const num = typeof value === 'string' ? Number(value) : value
  if (!Number.isFinite(num)) return 'Rp 0'
  const hasFraction = Math.abs(num - Math.round(num)) > 0.004
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(num)
}

export function formatCoef(value: string | number): string {
  const num = typeof value === 'string' ? Number(value) : value
  if (!Number.isFinite(num)) return '0.000'
  return num.toFixed(num < 0.01 && num > 0 ? 4 : 3)
}
