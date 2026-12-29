export const BSC_MAINNET_CHAIN_ID = 56;
export const BSC_TESTNET_CHAIN_ID = 97;
export const BSC_MAINNET = {
  id: BSC_MAINNET_CHAIN_ID, name: 'BNB Smart Chain', nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
  rpcUrls: { default: { http: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org'] } },
  blockExplorers: { default: { name: 'BscScan', url: 'https://bscscan.com' } }
} as const;
export const BSC_TESTNET = {
  id: BSC_TESTNET_CHAIN_ID, name: 'BNB Smart Chain Testnet', nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: { default: { http: ['https://bsc-testnet-rpc.publicnode.com'] } },
  blockExplorers: { default: { name: 'BscScan Testnet', url: 'https://testnet.bscscan.com' } }
} as const;
export type MoonPotRoundStatus = 'Live' | 'RandomnessRequested' | 'Paid' | 'Cancelled';
export interface MoonPotRound { id: bigint; startsAt: bigint; endsAt: bigint; ticketPriceWei: bigint; prizePoolWei: bigint; totalTickets: bigint; entrantCount: bigint; status: MoonPotRoundStatus; winner?: `0x${string}`; winningTicket?: bigint; potId?: number; }
export interface WalletActivity {
  id: string;
  kind: 'deposit' | 'purchase' | 'withdrawal' | 'prize';
  amountWei: bigint;
  status?: string;
  createdAt: Date;
  transactionHash?: string;
  detail?: string;
  roundId?: bigint;
  ticketCount?: bigint;
  winningTicket?: bigint;
  logIndex?: number;
}
export function formatBnb(value: bigint, maximumFractionDigits = 4): string {
  const whole = value / 10n ** 18n;
  const fraction = (value % 10n ** 18n).toString().padStart(18, '0').slice(0, maximumFractionDigits).replace(/0+$/, '');
  return `${whole}${fraction ? `.${fraction}` : ''} BNB`;
}
export function shortenAddress(value?: string | null): string { return !value ? 'No wallet' : `${value.slice(0, 6)}...${value.slice(-4)}`; }
export function explorerTxUrl(chainId: number, hash: string): string { return `${chainId === BSC_MAINNET_CHAIN_ID ? 'https://bscscan.com' : 'https://testnet.bscscan.com'}/tx/${hash}`; }
export function explorerAddressUrl(chainId: number, address: string): string { return `${chainId === BSC_MAINNET_CHAIN_ID ? 'https://bscscan.com' : 'https://testnet.bscscan.com'}/address/${address}`; }
export const explorerUrl = explorerTxUrl;

export { moonPotAbi, POTS, POT_COUNT, potLabel, potShortLabel } from './moonpotAbi';
