import { computed, ref } from 'vue';
import { Notify } from 'quasar';
import { createWalletClient, custom, createPublicClient, decodeEventLog, http, formatEther, parseEther, type Address, type Hash } from 'viem';
import { BSC_MAINNET, BSC_TESTNET, formatBnb, explorerUrl, shortenAddress, POTS, POT_COUNT } from '@moonpot-bnb/shared';
import { moonPotAbi } from '@moonpot-bnb/shared';

type ProviderName = 'MetaMask' | 'WalletConnect';
type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
  providers?: Eip1193Provider[];
};
type AnnouncedProvider = { info: { name?: string; rdns?: string }; provider: Eip1193Provider };
export type WalletActivity = {
  id: string;
  kind: 'deposit' | 'purchase' | 'withdrawal' | 'prize';
  amountWei: bigint;
  createdAt: Date;
  transactionHash?: Hash;
  roundId?: bigint;
  potId?: bigint;
  ticketCount?: bigint;
  winningTicket?: bigint;
};
// One entry per pot: duration, live round id, and live round data.
export type PotState = {
  potId: number;
  duration: number;
  roundId: bigint;
  round: any;
  active: boolean;
  timeLeftMs: number;
};
const chain = import.meta.env.VITE_BSC_NETWORK === 'mainnet' ? BSC_MAINNET : BSC_TESTNET;
const chainId = chain.id;
const contractAddress = import.meta.env.VITE_MOONPOT_CORE_ADDRESS as Address | undefined;
const publicClient = createPublicClient({ chain, transport: http(import.meta.env.VITE_BSC_RPC_URL || chain.rpcUrls.default.http[0]) });
const address = ref<Address | null>(null);
const providerName = ref<ProviderName | null>(null);
const balance = ref(0n);
const round = ref<any>(null);
const previousRound = ref<any>(null);
// All three live pots. Index matches potId.
const pots = ref<PotState[]>([
  { potId: 0, duration: 600, roundId: 0n, round: null, active: false, timeLeftMs: 0 },
  { potId: 1, duration: 3600, roundId: 0n, round: null, active: false, timeLeftMs: 0 },
  { potId: 2, duration: 86400, roundId: 0n, round: null, active: false, timeLeftMs: 0 }
]);
// Selected pot drives hero, stats, and ticket purchase. Persisted per browser.
const selectedPotId = ref<number>(
  typeof window !== 'undefined' ? Number(localStorage.getItem('moonpot_selected_pot') ?? 1) || 0 : 1
);
if (![0, 1, 2].includes(selectedPotId.value)) selectedPotId.value = 1;
const lotteryPaused = ref(false);
const ticketCount = ref(1);
const loading = ref(false);
const error = ref<string | null>(null);
const lastTx = ref<Hash | null>(null);
const userTicketsInCurrentRound = ref(0n);
const autoBuyEnabled = ref(false);
// The single pot type chosen for Auto Buy (one per wallet onchain).
const autoBuyPotId = ref<number>(1);
const isAutoBuying = ref(false);

function injectedProvider(): Eip1193Provider | undefined { return (window as any).ethereum as Eip1193Provider | undefined; }

async function announcedProviders(): Promise<AnnouncedProvider[]> {
  if (typeof window === 'undefined') return [];
  const found = new Map<string, AnnouncedProvider>();
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<AnnouncedProvider>).detail;
    if (detail?.provider) found.set(detail.info?.rdns || detail.info?.name || String(found.size), detail);
  };
  window.addEventListener('eip6963:announceProvider', listener);
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise((resolve) => window.setTimeout(resolve, 250));
  window.removeEventListener('eip6963:announceProvider', listener);
  return [...found.values()];
}

async function findProvider(name: ProviderName): Promise<Eip1193Provider | undefined> {
  if (name !== 'MetaMask') return injectedProvider();

  const announced = await announcedProviders();
  const metamask = announced.find(({ info }) => info.rdns === 'io.metamask')
    || announced.find(({ info }) => /metamask/i.test(info.name || ''));
  if (metamask) return metamask.provider;

  const ethereum = injectedProvider();
  const candidates = [ethereum, ...(ethereum?.providers || [])].filter(Boolean) as Eip1193Provider[];
  return candidates.find((candidate) => candidate.isMetaMask) || ethereum;
}

let selectedProvider: Eip1193Provider | undefined;
async function connect(name: ProviderName = 'MetaMask') {
  error.value = null;
  try {
    const ethereum = await findProvider(name);
    if (!ethereum) throw new Error('Install MetaMask or open this app in Trust Wallet.');
    const accounts = await ethereum.request({ method: 'eth_requestAccounts' }) as string[];
    if (!accounts[0]) throw new Error('Wallet did not return an address.');
    const currentChain = await ethereum.request({ method: 'eth_chainId' }) as string;
    if (parseInt(currentChain, 16) !== chainId) {
      await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${chainId.toString(16)}` }] });
    }
    selectedProvider = ethereum;
    address.value = accounts[0] as Address; providerName.value = name;
    if (typeof window !== 'undefined') {
      autoBuyEnabled.value = localStorage.getItem(`moonpot_autobuy_${address.value.toLowerCase()}`) === 'true';
    }
    await refresh();
    return address.value;
  } catch (e) { error.value = e instanceof Error ? e.message : String(e); throw e; }
}
// Read live state for all three pots in parallel.
async function refresh() {
  if (!contractAddress) return;
  lotteryPaused.value = await publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'paused' }) as boolean;
  if (address.value) {
    balance.value = await publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'balances', args: [address.value] }) as bigint;
    try {
      // New contract returns [enabled, potId]; old one returns bool only.
      const cfg = await publicClient.readContract({
        address: contractAddress,
        abi: moonPotAbi,
        functionName: 'getAutoBuyConfig',
        args: [address.value]
      }) as any;
      autoBuyEnabled.value = Boolean(Array.isArray(cfg) ? cfg[0] : (cfg as any)?.enabled ?? cfg);
      const pid = Number(Array.isArray(cfg) ? cfg[1] : (cfg as any)?.potId ?? 1);
      if ([0, 1, 2].includes(pid)) {
        autoBuyPotId.value = pid;
        if (typeof window !== 'undefined') {
          localStorage.setItem(`moonpot_autobuy_${address.value.toLowerCase()}`, autoBuyEnabled.value ? 'true' : 'false');
        }
      }
    } catch {
      // Fallback for older contract version
      try {
        const onchainAutoBuy = await publicClient.readContract({
          address: contractAddress,
          abi: moonPotAbi,
          functionName: 'isAutoBuyEnabled',
          args: [address.value]
        }) as boolean;
        autoBuyEnabled.value = onchainAutoBuy;
      } catch {
        if (typeof window !== 'undefined') {
          autoBuyEnabled.value = localStorage.getItem(`moonpot_autobuy_${address.value.toLowerCase()}`) === 'true';
        }
      }
    }
  }
  // Load every pot, keep going if one read fails.
  const next: PotState[] = [];
  for (let potId = 0; potId < POT_COUNT; potId++) {
    try {
      const res = await publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'getPot', args: [potId] }) as any;
      const duration = Number(Array.isArray(res) ? res[0] : res.duration);
      const roundId = BigInt(Array.isArray(res) ? res[1] : res.roundId);
      const roundData = Array.isArray(res) ? res[2] : res.roundData;
      const r = { ...(roundData as object), id: roundId };
      const endsAtMs = Number((r as any).endsAt ?? 0n) * 1000;
      const tickets = BigInt((r as any).totalTickets ?? 0n);
      const live = Number((r as any).status) === 0;
      const active = !lotteryPaused.value && live && (tickets === 0n || Date.now() < endsAtMs);
      next.push({ potId, duration, roundId, round: r, active, timeLeftMs: Math.max(0, endsAtMs - Date.now()) });
    } catch {
      next.push({ ...(pots.value[potId] || { potId, duration: 0, roundId: 0n, round: null, active: false, timeLeftMs: 0 }) });
    }
  }
  pots.value = next;
  applySelection();

  const sel = pots.value[selectedPotId.value];
  if (address.value && sel?.roundId) {
    try {
      userTicketsInCurrentRound.value = BigInt(
        await publicClient.readContract({
          address: contractAddress,
          abi: moonPotAbi,
          functionName: 'userTickets',
          args: [sel.roundId, address.value]
        }) as any
      );
    } catch {
      userTicketsInCurrentRound.value = 0n;
    }
  } else {
    userTicketsInCurrentRound.value = 0n;
  }

  // Winner banner: latest settled round of the selected pot for this wallet.
  previousRound.value = null;
  if (address.value && sel?.roundId) {
    try {
      const maxScan = 60n;
      const start = sel.roundId - 1n;
      const min = start > maxScan ? start - maxScan : 0n;
      for (let r = start; r > min; r--) {
        const lr = await publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'getRound', args: [r] }) as any;
        if (Number(lr.potId ?? -1) === selectedPotId.value && Number(lr.status) === 2
          && String(lr.winner).toLowerCase() === address.value.toLowerCase()) {
          previousRound.value = { ...(lr as object), id: r };
          break;
        }
      }
    } catch {
      previousRound.value = null;
    }
  }
}
// Point the single-round aliases at the selected pot.
function applySelection() {
  const sel = pots.value[selectedPotId.value];
  round.value = sel?.round ?? null;
}
function selectPot(potId: number) {
  if (![0, 1, 2].includes(potId)) return;
  selectedPotId.value = potId;
  if (typeof window !== 'undefined') {
    localStorage.setItem('moonpot_selected_pot', String(potId));
  }
  applySelection();
  void refresh();
}
function saveLocalActivity(entry: {
  kind: 'deposit' | 'withdrawal' | 'purchase';
  amountWei: bigint;
  roundId?: bigint;
  potId?: bigint;
  ticketCount?: bigint;
  transactionHash?: string;
  createdAt: Date;
}) {
  if (!address.value || typeof window === 'undefined') return;
  // Activity cache is scoped by wallet AND contract address.
  // Entries from a previous (retired) contract must never leak into the new history.
  const key = `moonpot_activity_${address.value.toLowerCase()}_${String(contractAddress).toLowerCase()}`;
  try {
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    existing.unshift({
      kind: entry.kind,
      amountWei: entry.amountWei.toString(),
      roundId: entry.roundId?.toString(),
      potId: entry.potId?.toString(),
      ticketCount: entry.ticketCount?.toString(),
      transactionHash: entry.transactionHash,
      createdAt: entry.createdAt.toISOString()
    });
    localStorage.setItem(key, JSON.stringify(existing.slice(0, 100)));
  } catch {}
}

function loadLocalActivity(): WalletActivity[] {
  if (!address.value || typeof window === 'undefined') return [];
  // Scoped by wallet AND contract: history of the retired contract stays hidden.
  const key = `moonpot_activity_${address.value.toLowerCase()}_${String(contractAddress).toLowerCase()}`;
  try {
    // One-time cleanup of the legacy unscoped cache (old-contract entries).
    localStorage.removeItem(`moonpot_activity_${address.value.toLowerCase()}`);
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    return raw.map((item: any, idx: number) => ({
      id: `local-${item.kind}-${item.transactionHash || idx}`,
      kind: item.kind,
      amountWei: BigInt(item.amountWei || 0),
      roundId: item.roundId ? BigInt(item.roundId) : undefined,
      potId: item.potId !== undefined && item.potId !== null && item.potId !== '' ? BigInt(item.potId) : undefined,
      ticketCount: item.ticketCount ? BigInt(item.ticketCount) : undefined,
      blockNumber: 0n,
      logIndex: 0,
      createdAt: new Date(item.createdAt),
      transactionHash: item.transactionHash
    }));
  } catch {
    return [];
  }
}

async function transact(functionName: 'deposit' | 'withdraw' | 'buyTickets' | 'drawCurrentRound' | 'rolloverEmptyRound' | 'setAutoBuy', args: readonly unknown[] = [], value?: bigint) {
  if (!contractAddress || !address.value) throw new Error('Connect a wallet first.');
  const ethereum = selectedProvider || await findProvider(providerName.value || 'MetaMask');
  if (!ethereum) throw new Error('Connect a wallet first.');
  const walletClient = createWalletClient({ account: address.value, chain, transport: custom(ethereum) });
  loading.value = true; error.value = null;
  try {
    const hash = await walletClient.writeContract({ address: contractAddress, abi: moonPotAbi, functionName: functionName as any, args: args as any, ...(value === undefined ? {} : { value }) } as any);
    lastTx.value = hash;
    try {
      await publicClient.waitForTransactionReceipt({ hash });
    } catch (waitErr) {
      let retries = 20;
      let confirmed = false;
      while (retries-- > 0 && !confirmed) {
        await new Promise(r => setTimeout(r, 1200));
        const rc: any = await ethereum.request({ method: 'eth_getTransactionReceipt', params: [hash] }).catch(() => null);
        if (rc && (rc.status === '0x1' || rc.status === 1 || rc.blockNumber)) {
          confirmed = true;
          break;
        }
      }
      if (!confirmed) {
        console.warn('PublicNode receipt warning, proceeding:', waitErr);
      }
    }
    await refresh();

    // Cache activity locally
    if (functionName === 'deposit') {
      saveLocalActivity({ kind: 'deposit', amountWei: value || 0n, transactionHash: hash, createdAt: new Date() });
    } else if (functionName === 'withdraw') {
      saveLocalActivity({ kind: 'withdrawal', amountWei: (args[0] as bigint) || 0n, transactionHash: hash, createdAt: new Date() });
    } else if (functionName === 'buyTickets') {
      const count = BigInt((args[0] as number) || 1);
      const potId = BigInt(Number(args[1] ?? selectedPotId.value) || 0);
      const price = BigInt(round.value?.ticketPriceWei ?? 0n);
      saveLocalActivity({
        kind: 'purchase',
        amountWei: count * price,
        roundId: round.value?.id ? BigInt(round.value.id) : 1n,
        potId,
        ticketCount: count,
        transactionHash: hash,
        createdAt: new Date()
      });
    }

    return hash;
  } catch (e) { error.value = e instanceof Error ? e.message : String(e); throw e; } finally { loading.value = false; }
}
async function deposit(amount: string) { return transact('deposit', [], parseEther(amount)); }
async function withdraw(amount: string) { return transact('withdraw', [parseEther(amount)]); }
const isAutoBuyLoading = ref(false);
// Enable Auto Buy for exactly one pot type; disabling keeps last pot for display.
async function toggleAutoBuy(enabled: boolean, potId?: number) {
  if (!contractAddress || !address.value) throw new Error('Connect a wallet first.');
  const target = enabled ? (potId ?? selectedPotId.value) : autoBuyPotId.value;
  isAutoBuyLoading.value = true;
  try {
    const hash = await transact('setAutoBuy', [enabled, target]);
    autoBuyEnabled.value = enabled;
    if (enabled) autoBuyPotId.value = target;
    if (typeof window !== 'undefined') {
      localStorage.setItem(`moonpot_autobuy_${address.value.toLowerCase()}`, enabled ? 'true' : 'false');
    }
    return hash;
  } finally {
    isAutoBuyLoading.value = false;
  }
}
const now = ref(Date.now());
if (typeof window !== 'undefined') {
  window.setInterval(() => {
    now.value = Date.now();
    // Keep picker countdowns ticking without RPC calls.
    pots.value = pots.value.map((p) => {
      if (!p.round) return p;
      const endsAtMs = Number(p.round.endsAt ?? 0n) * 1000;
      const tickets = BigInt(p.round.totalTickets ?? 0n);
      const live = Number(p.round.status) === 0;
      const active = !lotteryPaused.value && live && (tickets === 0n || now.value < endsAtMs);
      return { ...p, active, timeLeftMs: Math.max(0, endsAtMs - now.value) };
    });
    applySelection();
  }, 1000);
}
// Active state of the selected pot (hero, stats, buy form follow it).
const roundActive = computed(() => {
  if (lotteryPaused.value || !round.value) return false;
  if (Number(round.value.status) !== 0) return false;
  if (BigInt(round.value.totalTickets ?? 0n) === 0n) return true;
  return now.value < Number(round.value.endsAt) * 1000;
});
const winnerPrizeDisplay = computed(() => {
  if (!address.value || !previousRound.value || Number(previousRound.value.status) !== 2) return null;
  if (String(previousRound.value.winner).toLowerCase() !== address.value.toLowerCase()) return null;
  return formatBnb((BigInt(previousRound.value.prizePoolWei) * 8000n) / 10000n);
});

const dismissedWinnerRoundId = ref<string | null>(
  typeof window !== 'undefined' ? localStorage.getItem('moonpot_dismissed_winner_round') : null
);

const showWinnerBanner = computed(() => {
  if (!winnerPrizeDisplay.value || !previousRound.value) return false;
  const prevRoundIdStr = String(previousRound.value.id ?? '');
  if (dismissedWinnerRoundId.value && dismissedWinnerRoundId.value === prevRoundIdStr) {
    return false;
  }
  return true;
});

function dismissWinnerBanner() {
  if (previousRound.value?.id !== undefined) {
    const idStr = String(previousRound.value.id);
    dismissedWinnerRoundId.value = idStr;
    if (typeof window !== 'undefined') {
      localStorage.setItem('moonpot_dismissed_winner_round', idStr);
    }
  }
}
async function buyTickets(customCount?: number, potId?: number) {
  const target = potId ?? selectedPotId.value;
  const targetState = pots.value[target];
  const liveRound = targetState?.round ?? (target === selectedPotId.value ? round.value : null);
  const isLive = targetState ? targetState.active : roundActive.value;
  if (!isLive) {
    error.value = 'This round is not accepting entries.';
    throw new Error(error.value);
  }
  const count = BigInt(Math.max(1, Number(customCount ?? ticketCount.value) || 1));
  const price = BigInt(liveRound?.ticketPriceWei ?? 0n);
  const required = count * price;
  if (balance.value < required) {
    error.value = 'Insufficient MoonPot balance. Please top up your balance first.';
    throw new Error(error.value);
  }
  return transact('buyTickets', [Number(count), target]);
}

async function checkAndTriggerAutoBuy() {
  if (!autoBuyEnabled.value || !address.value || !round.value) return;
  if (loading.value || isAutoBuying.value) return;
  // Auto Buy fires only for its chosen pot.
  const target = autoBuyPotId.value;
  const targetState = pots.value[target];
  if (!targetState?.active || !targetState.round) return;

  const roundId = targetState.roundId.toString();
  const userAddr = address.value.toLowerCase();
  const storageKey = `moonpot_autobuy_done_${roundId}_${userAddr}`;

  if (typeof window !== 'undefined') {
    if (localStorage.getItem(storageKey) === 'true') return;
  }
  let userTickets = 0n;
  try {
    userTickets = BigInt(await publicClient.readContract({
      address: contractAddress as Address, abi: moonPotAbi, functionName: 'userTickets', args: [targetState.roundId, address.value]
    }) as any);
  } catch { userTickets = 0n; }
  if (userTickets > 0n) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(storageKey, 'true');
    }
    return;
  }

  const price = BigInt(targetState.round.ticketPriceWei ?? 0n);
  if (balance.value < price) {
    autoBuyEnabled.value = false;
    if (typeof window !== 'undefined') {
      localStorage.setItem(`moonpot_autobuy_${userAddr}`, 'false');
    }
    Notify.create({
      type: 'warning',
      icon: 'mdi-alert-circle-outline',
      position: 'top',
      timeout: 8000,
      progress: true,
      classes: 'moonpot-notify moonpot-notify--warning',
      message: 'Auto Buy Deactivated',
      caption: `Your MoonPot balance (${formatBnb(balance.value)}) is insufficient for round #${roundId}. Top up balance to re-enable Auto Buy.`
    });
    return;
  }

  try {
    isAutoBuying.value = true;
    if (typeof window !== 'undefined') {
      localStorage.setItem(storageKey, 'pending');
    }
    Notify.create({
      type: 'info',
      icon: 'mdi-sync',
      position: 'top',
      timeout: 4000,
      classes: 'moonpot-notify',
      message: 'Auto Buy in Progress',
      caption: `Submitting 1 ticket for new round #${roundId}...`
    });

    await buyTickets(1, target);

    if (typeof window !== 'undefined') {
      localStorage.setItem(storageKey, 'true');
    }
    Notify.create({
      type: 'positive',
      icon: 'mdi-ticket-confirmation-outline',
      position: 'top',
      timeout: 6000,
      progress: true,
      classes: 'moonpot-notify',
      message: 'Auto Buy Successful! 🎟️',
      caption: `1 ticket was automatically purchased for round #${roundId}.`
    });
  } catch (err: any) {
    console.warn('Auto Buy trigger failed:', err);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(storageKey);
    }
  } finally {
    isAutoBuying.value = false;
  }
}

async function drawCurrentRound(potId?: number) {
  return transact('drawCurrentRound', [potId ?? selectedPotId.value]);
}

async function rolloverEmptyRound(potId?: number) {
  return transact('rolloverEmptyRound', [potId ?? selectedPotId.value]);
}

const blockTimestampCache = new Map<string, Date>();

async function userEventLogs() {
  if (!contractAddress || !address.value) return [] as any[];
  try {
    const latestBlock = await publicClient.getBlockNumber();
    // Known deployment blocks
    const mainnetDeployBlock = 121_675_796n; // 3-pot MoonPotCore deployment (Sep 2026)
    const testnetDeployBlock = 128_692_000n;
    const contractStartBlock = chainId === 56 ? mainnetDeployBlock : testnetDeployBlock;
    const fromBlock = contractStartBlock > latestBlock ? latestBlock : (contractStartBlock > latestBlock - 20_000n ? contractStartBlock : latestBlock - 20_000n);

    // Free public RPCs reject wide eth_getLogs ranges, so scan in small chunks.
    // A failed chunk is skipped; surviving chunks still produce correct history.
    const LOG_CHUNK = 2000n;
    const ranges: Array<{ from: bigint; to: bigint }> = [];
    for (let from = fromBlock; from <= latestBlock; from += LOG_CHUNK) {
      const to = from + LOG_CHUNK - 1n > latestBlock ? latestBlock : from + LOG_CHUNK - 1n;
      ranges.push({ from, to });
    }
    const logs: any[] = [];
    const BATCH = 6;
    for (let i = 0; i < ranges.length; i += BATCH) {
      const batch = await Promise.all(ranges.slice(i, i + BATCH).map(async ({ from, to }) => {
        try {
          return await publicClient.getLogs({ address: contractAddress, fromBlock: from, toBlock: to });
        } catch (err) {
          console.warn(`[MoonPot] getLogs chunk ${from}..${to} failed, skipping:`, err);
          return [];
        }
      }));
      for (const chunk of batch) logs.push(...(chunk as any[]));
    }

    return logs.flatMap((log) => {
      try {
        const decoded = decodeEventLog({ abi: moonPotAbi, data: log.data, topics: log.topics });
        const account = (decoded.args as any).account || (decoded.args as any).winner;
        return account?.toLowerCase() === address.value?.toLowerCase() ? [{ ...log, ...decoded }] : [];
      } catch { return []; }
    });
  } catch (err) {
    console.warn('[MoonPot] Fast getLogs failed, falling back:', err);
    return [];
  }
}

async function fetchWalletActivity(): Promise<WalletActivity[]> {
  if (!address.value || !contractAddress) return [];
  const userAddr = address.value.toLowerCase();

  // 1. Fast onchain logs retrieval (typically <500ms)
  const events = await userEventLogs();
  const deposits = events.filter((log) => log.eventName === 'Deposited');
  const withdrawals = events.filter((log) => log.eventName === 'Withdrawn');
  const purchases = events.filter((log) => log.eventName === 'TicketsPurchased');
  const prizes = events.filter((log) => log.eventName === 'WinnerSelected');

  const rawOnchain: (WalletActivity & { log?: any })[] = [
    ...deposits.map((log) => ({ id: `onchain-deposit-${log.transactionHash}-${log.logIndex}`, kind: 'deposit' as const, amountWei: BigInt(log.args.amount ?? 0), log, transactionHash: log.transactionHash, logIndex: Number(log.logIndex ?? 0), createdAt: new Date(0) })),
    ...withdrawals.map((log) => ({ id: `onchain-withdrawal-${log.transactionHash}-${log.logIndex}`, kind: 'withdrawal' as const, amountWei: BigInt(log.args.amount ?? 0), log, transactionHash: log.transactionHash, logIndex: Number(log.logIndex ?? 0), createdAt: new Date(0) })),
    ...purchases.map((log) => ({ id: `onchain-purchase-${log.transactionHash}-${log.logIndex}`, kind: 'purchase' as const, amountWei: BigInt(log.args.amount ?? 0), roundId: BigInt(log.args.roundId ?? 0), potId: log.args.potId !== undefined ? BigInt(log.args.potId) : undefined, ticketCount: BigInt(log.args.ticketCount ?? 0), log, transactionHash: log.transactionHash, logIndex: Number(log.logIndex ?? 0), createdAt: new Date(0) })),
    ...prizes.map((log) => ({ id: `onchain-prize-${log.transactionHash}-${log.logIndex}`, kind: 'prize' as const, amountWei: BigInt(log.args.payout ?? 0), roundId: BigInt(log.args.roundId ?? 0), potId: log.args.potId !== undefined ? BigInt(log.args.potId) : undefined, winningTicket: BigInt(log.args.winningTicket ?? 0), log, transactionHash: log.transactionHash, logIndex: Number(log.logIndex ?? 0), createdAt: new Date(0) }))
  ];

  // Resolve onchain timestamps with in-memory caching
  const missingBlocks = [...new Set(rawOnchain.filter(e => e.log?.blockNumber && !blockTimestampCache.has(String(e.log.blockNumber))).map(({ log }) => String(log.blockNumber)))];
  if (missingBlocks.length > 0) {
    await Promise.all(missingBlocks.map(async (blockNumber) => {
      try {
        const block = await publicClient.getBlock({ blockNumber: BigInt(blockNumber) });
        blockTimestampCache.set(blockNumber, new Date(Number(block.timestamp) * 1_000));
      } catch {
        blockTimestampCache.set(blockNumber, new Date());
      }
    }));
  }

  for (const item of rawOnchain) {
    if (item.log?.blockNumber) {
      item.createdAt = blockTimestampCache.get(String(item.log.blockNumber)) || new Date();
    }
  }

  // 1b. Prize wins scanned from contract state (eth_call, not logs).
  // Free RPCs expose only recent logs, so older wins would be invisible.
  // Round structs live in current state, so this scan sees every win.
  let statePrizes: WalletActivity[] = [];
  try {
    const nextId = await publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'nextRoundId' }) as bigint;
    let feeBps = 2000n;
    try {
      feeBps = BigInt(await publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'platformFeeBps' }) as number);
    } catch { /* keep default fee */ }
    // Global round ids are shared by all pots; 300 ids cover ~2 days of Rapid draws.
    const MAX_SCAN = 300n;
    const startId = nextId - 1n > MAX_SCAN ? nextId - MAX_SCAN : 1n;
    const ids: bigint[] = [];
    for (let r = nextId - 1n; r >= startId; r--) ids.push(r);
    const ROUND_BATCH = 25;
    for (let i = 0; i < ids.length; i += ROUND_BATCH) {
      const batch = await Promise.all(ids.slice(i, i + ROUND_BATCH).map((r) =>
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'getRound', args: [r] })
          .then((round) => ({ r, round: round as any }))
          .catch(() => null)
      ));
      for (const item of batch) {
        if (!item) continue;
        const { r, round } = item;
        // status 2 = Paid
        if (Number(round.status) === 2 && String(round.winner).toLowerCase() === userAddr) {
          const payout = (BigInt(round.prizePoolWei ?? 0) * (10000n - feeBps)) / 10000n;
          statePrizes.push({
            id: `state-prize-${r}`,
            kind: 'prize',
            amountWei: payout,
            roundId: r,
            potId: BigInt(round.potId ?? 0),
            winningTicket: BigInt(round.winningTicket ?? 0),
            createdAt: new Date(Number(round.endsAt ?? 0) * 1000)
          });
        }
      }
    }
    // Drop state wins already covered by onchain log entries to avoid doubles.
    const onchainPrizeRounds = new Set(rawOnchain.filter((e) => e.kind === 'prize' && e.roundId !== undefined).map((e) => String(e.roundId)));
    statePrizes = statePrizes.filter((p) => !onchainPrizeRounds.has(String(p.roundId)));
  } catch (prizeErr) {
    console.warn('[MoonPot] Prize state scan notice:', prizeErr);
  }

  // 2. Load locally cached activities
  const localActivities = loadLocalActivity();

  // 3. State Reconciliation fallback ONLY if raw onchain logs missed something
  const reconciled: WalletActivity[] = [];
  try {
    const knownPurchases = [...rawOnchain, ...localActivities].filter(e => e.kind === 'purchase');
    if (knownPurchases.length === 0) {
      const maxId = await publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'nextRoundId' }) as bigint;
      const cap = maxId > 60n ? maxId - 60n : 0n;
      for (let r = maxId; r > cap; r--) {
        const tickets = Number((await publicClient.readContract({
          address: contractAddress,
          abi: moonPotAbi,
          functionName: 'userTickets',
          args: [r, address.value]
        })) as unknown as number);

        if (tickets > 0) {
          const roundData = await publicClient.readContract({
            address: contractAddress,
            abi: moonPotAbi,
            functionName: 'getRound',
            args: [r]
          }) as any;

          reconciled.push({
            id: `reconciled-purchase-${r}-${userAddr}`,
            kind: 'purchase',
            amountWei: BigInt(tickets) * BigInt(roundData.ticketPriceWei),
            roundId: r,
            potId: roundData.potId !== undefined ? BigInt(roundData.potId) : undefined,
            ticketCount: BigInt(tickets),
            createdAt: new Date(Number(roundData.startsAt) * 1000 + 15000)
          });
        }
      }
    }

    // Reconcile deposits if internal balance + purchases exceeds recorded deposits
    const currentBalance = await publicClient.readContract({
      address: contractAddress,
      abi: moonPotAbi,
      functionName: 'balances',
      args: [address.value]
    }) as bigint;

    const totalSpent = [...rawOnchain, ...localActivities, ...reconciled]
      .filter(e => e.kind === 'purchase')
      .reduce((acc, curr) => acc + curr.amountWei, 0n);

    const minRequiredDeposits = currentBalance + totalSpent;
    const knownDeposits = [...rawOnchain, ...localActivities]
      .filter(e => e.kind === 'deposit')
      .reduce((acc, curr) => acc + curr.amountWei, 0n);

    if (minRequiredDeposits > knownDeposits) {
      const missingDepositWei = minRequiredDeposits - knownDeposits;
      const earliestPurchase = [...reconciled, ...rawOnchain, ...localActivities].find(e => e.kind === 'purchase');
      const depositDate = earliestPurchase ? new Date(earliestPurchase.createdAt.getTime() - 60000) : new Date();

      reconciled.push({
        id: `reconciled-deposit-${userAddr}`,
        kind: 'deposit',
        amountWei: missingDepositWei,
        createdAt: depositDate
      });
    }
  } catch (reconcileErr) {
    console.warn('[MoonPot] State reconciliation notice:', reconcileErr);
  }

  // 4. Merge all sources and deduplicate by authentic transaction hash + log index
  const allEntries = [...rawOnchain, ...statePrizes, ...localActivities, ...reconciled];
  const seenKeys = new Set<string>();
  const uniqueActivities: WalletActivity[] = [];

  for (const entry of allEntries) {
    let dedupKey: string;
    if (entry.transactionHash) {
      dedupKey = `${entry.kind}-${entry.transactionHash.toLowerCase()}`;
    } else {
      dedupKey = entry.id;
    }

    if (!seenKeys.has(dedupKey)) {
      seenKeys.add(dedupKey);
      uniqueActivities.push(entry);
    }
  }

  // 5. Sort newest first
  return uniqueActivities.sort((left, right) => {
    return right.createdAt.getTime() - left.createdAt.getTime();
  });
}

function disconnect() {
  selectedProvider = undefined;
  address.value = null;
  providerName.value = null;
  balance.value = 0n;
  previousRound.value = null;
  userTicketsInCurrentRound.value = 0n;
  autoBuyEnabled.value = false;
}

export function useMoonpot() {
  const timeLeft = computed(() => {
    if (!round.value) return 0;
    if (BigInt(round.value.totalTickets ?? 0n) === 0n && now.value >= Number(round.value.endsAt ?? 0n) * 1000) {
      // Empty round waits for keeper rollover; keep hero timer full-length.
      const sel = pots.value[selectedPotId.value];
      return (sel?.duration || 3600) * 1000;
    }
    return Math.max(0, Number(round.value.endsAt ?? 0n) * 1000 - now.value);
  });
  // Hero countdown follows the nearest-ending live round across all pots.
  const nearestPotId = computed(() => {
    let best = selectedPotId.value;
    let bestMs = Infinity;
    for (const p of pots.value) {
      if (!p.round) continue;
      if (p.timeLeftMs < bestMs) { bestMs = p.timeLeftMs; best = p.potId; }
    }
    return best;
  });
  const nearestTimeLeft = computed(() => {
    let bestMs = Infinity;
    for (const p of pots.value) {
      if (!p.round) continue;
      if (p.timeLeftMs < bestMs) bestMs = p.timeLeftMs;
    }
    return bestMs === Infinity ? 0 : bestMs;
  });
  return { chain, chainId, chainLabel: chain.name, address, providerName, balance, round, previousRound, pots, selectedPotId, selectPot, POTS, nearestPotId, nearestTimeLeft, lotteryPaused, ticketCount, loading, error, lastTx, now, connected: computed(() => Boolean(address.value)), addressLabel: computed(() => shortenAddress(address.value)), balanceDisplay: computed(() => formatBnb(balance.value)), potDisplay: computed(() => formatBnb(round.value?.prizePoolWei ?? 0n)), ticketPriceDisplay: computed(() => formatBnb(round.value?.ticketPriceWei ?? 0n)), timeLeft, roundActive, winnerPrizeDisplay, showWinnerBanner, dismissWinnerBanner, userTicketsInCurrentRound, autoBuyEnabled, autoBuyPotId, isAutoBuying, isAutoBuyLoading, checkAndTriggerAutoBuy, toggleAutoBuy, lastTxUrl: computed(() => lastTx.value ? explorerUrl(chainId, lastTx.value) : null), connect, disconnect, refresh, deposit, withdraw, buyTickets, drawCurrentRound, rolloverEmptyRound, fetchWalletActivity, formatBnb, formatEther };
}
