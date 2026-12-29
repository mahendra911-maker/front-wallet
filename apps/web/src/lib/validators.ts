import type { AssetSymbol, NetworkId, WhitelistedAddress } from './types';
import { getNetworkConfig } from './money';

export interface AddressValidationResult {
  valid: boolean;
  message?: string;
}

export const WHITELISTED_ADDRESSES: WhitelistedAddress[] = [
  {
    id: 'wl_01',
    label: 'Cold Treasury Vault (EVM)',
    asset: 'USDT',
    network: 'ERC20',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    verifiedAt: '2026-11-12T08:15:00Z',
  },
  {
    id: 'wl_02',
    label: 'Market Maker Desk (BSC)',
    asset: 'USDT',
    network: 'BEP20',
    address: '0x28C6c06298d514Db089934071355E5743bf21d60',
    verifiedAt: '2026-11-18T14:40:00Z',
  },
  {
    id: 'wl_03',
    label: 'Binance Hot Deposit (TRC20)',
    asset: 'USDT',
    network: 'TRC20',
    address: 'TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL',
    memo: '88412093',
    verifiedAt: '2026-12-01T11:20:00Z',
  },
  {
    id: 'wl_04',
    label: 'ETH Staking Custodian',
    asset: 'ETH',
    network: 'ERC20',
    address: '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B',
    verifiedAt: '2026-10-05T19:00:00Z',
  },
  {
    id: 'wl_05',
    label: 'BTC Cold Multi-Sig (Bech32)',
    asset: 'BTC',
    network: 'BTC',
    address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    verifiedAt: '2026-12-10T09:10:00Z',
  },
];

export function validateAddress(
  asset: AssetSymbol,
  network: NetworkId,
  rawAddress: string
): AddressValidationResult {
  const address = rawAddress.trim();
  if (!address) {
    return { valid: false, message: 'Destination address is required' };
  }

  const config = getNetworkConfig(asset, network);

  if (config.addressFamily === 'EVM') {
    if (!address.startsWith('0x')) {
      return { valid: false, message: 'EVM address must start with 0x' };
    }
    if (address.length !== 42) {
      return { valid: false, message: `EVM address must be 42 characters (got ${address.length})` };
    }
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
      return { valid: false, message: 'EVM address contains invalid hexadecimal characters' };
    }
    return { valid: true };
  }

  if (config.addressFamily === 'TRON') {
    if (!address.startsWith('T')) {
      return { valid: false, message: 'TRC20 address must start with T' };
    }
    if (address.length !== 34) {
      return { valid: false, message: `TRC20 address must be 34 characters (got ${address.length})` };
    }
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) {
      return { valid: false, message: 'TRC20 address must be valid Base58Check format' };
    }
    return { valid: true };
  }

  // BTC: support Bech32 (bc1...), P2PKH (1...), P2SH (3...)
  if (/^bc1[0-9a-z]{25,62}$/.test(address) || /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(address)) {
    return { valid: true };
  }
  return {
    valid: false,
    message: 'Invalid BTC address format (expected bc1..., 1..., or 3...)',
  };
}

export function truncateMiddle(value: string, start = 6, end = 6): string {
  if (value.length <= start + end + 3) return value;
  return `${value.slice(0, start)}...${value.slice(-end)}`;
}
