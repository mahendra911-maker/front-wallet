import type { AssetConfig, AssetSymbol, NetworkConfig, NetworkId } from './types';

export const ASSET_CONFIGS: Record<AssetSymbol, AssetConfig> = {
  USDT: {
    symbol: 'USDT',
    name: 'Tether USD',
    decimals: 6,
    displayDecimals: 2,
    highValueThresholdMinor: '5000000000', // 5,000 USDT
    networks: [
      {
        id: 'ERC20',
        label: 'ETH / ERC-20',
        shortLabel: 'ERC-20',
        addressFamily: 'EVM',
        feeMinor: '5000000', // 5.00 USDT
        minWithdrawMinor: '10000000', // 10 USDT
        estimatedTime: '~2–5 mins',
        confirmationsRequired: 12,
      },
      {
        id: 'BEP20',
        label: 'BSC / BEP-20',
        shortLabel: 'BEP-20',
        addressFamily: 'EVM',
        feeMinor: '1000000', // 1.00 USDT
        minWithdrawMinor: '5000000', // 5 USDT
        estimatedTime: '~1 min',
        confirmationsRequired: 15,
      },
      {
        id: 'TRC20',
        label: 'TRC20',
        shortLabel: 'TRC20',
        addressFamily: 'TRON',
        feeMinor: '1500000', // 1.50 USDT
        minWithdrawMinor: '5000000', // 5 USDT
        estimatedTime: '~1 min',
        requiresMemo: true,
        memoLabel: 'Destination Tag / Memo (optional for personal, required for exchange)',
        confirmationsRequired: 19,
      },
    ],
  },
  ETH: {
    symbol: 'ETH',
    name: 'Ethereum',
    decimals: 18,
    displayDecimals: 6,
    highValueThresholdMinor: '2000000000000000000', // 2 ETH
    networks: [
      {
        id: 'ERC20',
        label: 'ETH / ERC-20',
        shortLabel: 'ERC-20',
        addressFamily: 'EVM',
        feeMinor: '1200000000000000', // 0.0012 ETH
        minWithdrawMinor: '5000000000000000', // 0.005 ETH
        estimatedTime: '~2–5 mins',
        confirmationsRequired: 12,
      },
      {
        id: 'BEP20',
        label: 'BSC / BEP-20',
        shortLabel: 'BEP-20',
        addressFamily: 'EVM',
        feeMinor: '200000000000000', // 0.0002 ETH
        minWithdrawMinor: '1000000000000000', // 0.001 ETH
        estimatedTime: '~1 min',
        confirmationsRequired: 15,
      },
    ],
  },
  BTC: {
    symbol: 'BTC',
    name: 'Bitcoin',
    decimals: 8,
    displayDecimals: 8,
    highValueThresholdMinor: '10000000', // 0.1 BTC
    networks: [
      {
        id: 'BTC',
        label: 'BTC',
        shortLabel: 'Bitcoin',
        addressFamily: 'BTC',
        feeMinor: '15000', // 0.00015 BTC
        minWithdrawMinor: '50000', // 0.0005 BTC
        estimatedTime: '~10–30 mins',
        confirmationsRequired: 3,
      },
    ],
  },
};

export const ASSET_LIST: AssetSymbol[] = ['USDT', 'ETH', 'BTC'];

export function getAssetDecimals(asset: AssetSymbol): number {
  return ASSET_CONFIGS[asset].decimals;
}

export function getNetworkConfig(asset: AssetSymbol, network: NetworkId): NetworkConfig {
  const found = ASSET_CONFIGS[asset].networks.find((n) => n.id === network);
  if (!found) {
    return ASSET_CONFIGS[asset].networks[0];
  }
  return found;
}

export function pow10BigInt(decimals: number): bigint {
  let result = 1n;
  for (let i = 0; i < decimals; i += 1) {
    result *= 10n;
  }
  return result;
}

export function parseBigIntSafe(value: string | bigint | null | undefined): bigint {
  if (typeof value === 'bigint') return value;
  if (!value) return 0n;
  const cleaned = value.trim();
  if (!/^-?\d+$/.test(cleaned)) return 0n;
  return BigInt(cleaned);
}

/**
 * Strictly parses a major-unit decimal string (e.g. "123.45") into minor-unit BigInt string.
 * Returns null if invalid syntax or exceeds asset decimals.
 */
export function parseMajorToMinor(input: string, asset: AssetSymbol): string | null {
  const trimmed = input.trim().replace(/,/g, '');
  if (!trimmed) return null;
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;

  const decimals = getAssetDecimals(asset);
  const [wholePart, fracPart = ''] = trimmed.split('.');
  if (fracPart.length > decimals) return null;

  const paddedFrac = fracPart.padEnd(decimals, '0');
  const scale = pow10BigInt(decimals);
  const whole = BigInt(wholePart);
  const frac = paddedFrac ? BigInt(paddedFrac) : 0n;
  return (whole * scale + frac).toString();
}

/**
 * Formats minor units (integer string or bigint) into exact human-readable major units using BigInt only.
 */
export function formatMinor(
  minor: string | bigint,
  asset: AssetSymbol,
  options?: { trimTrailingZeros?: boolean; maxFractionDigits?: number; showSign?: boolean }
): string {
  const decimals = getAssetDecimals(asset);
  const value = parseBigIntSafe(minor);
  const isNegative = value < 0n;
  const abs = isNegative ? -value : value;

  const scale = pow10BigInt(decimals);
  const whole = abs / scale;
  const frac = abs % scale;

  const wholeStr = formatThousands(whole.toString());
  let fracStr = frac.toString().padStart(decimals, '0');

  if (options?.maxFractionDigits !== undefined && options.maxFractionDigits < fracStr.length) {
    fracStr = fracStr.slice(0, options.maxFractionDigits);
  }

  if (options?.trimTrailingZeros !== false) {
    fracStr = fracStr.replace(/0+$/, '');
  }

  const sign = isNegative ? '-' : options?.showSign && value > 0n ? '+' : '';
  return fracStr ? `${sign}${wholeStr}.${fracStr}` : `${sign}${wholeStr}`;
}

export function formatMinorPlain(minor: string | bigint, asset: AssetSymbol): string {
  const decimals = getAssetDecimals(asset);
  const value = parseBigIntSafe(minor);
  const isNegative = value < 0n;
  const abs = isNegative ? -value : value;

  const scale = pow10BigInt(decimals);
  const whole = abs / scale;
  const frac = (abs % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  const sign = isNegative ? '-' : '';
  return frac ? `${sign}${whole.toString()}.${frac}` : `${sign}${whole.toString()}`;
}

export function formatMinorInteger(value: string | bigint, showSign = false): string {
  const bi = parseBigIntSafe(value);
  const isNegative = bi < 0n;
  const abs = isNegative ? -bi : bi;
  const sign = isNegative ? '-' : showSign && bi > 0n ? '+' : '';
  return `${sign}${formatThousands(abs.toString())}`;
}

function formatThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function addMinor(a: string | bigint, b: string | bigint): string {
  return (parseBigIntSafe(a) + parseBigIntSafe(b)).toString();
}

export function subMinor(a: string | bigint, b: string | bigint): string {
  return (parseBigIntSafe(a) - parseBigIntSafe(b)).toString();
}

export function compareMinor(a: string | bigint, b: string | bigint): -1 | 0 | 1 {
  const ba = parseBigIntSafe(a);
  const bb = parseBigIntSafe(b);
  if (ba < bb) return -1;
  if (ba > bb) return 1;
  return 0;
}

export function isMinorPositive(a: string | bigint): boolean {
  return parseBigIntSafe(a) > 0n;
}
