import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseEther,
  formatEther,
  type Address
} from 'viem';
import {
  BSC_MAINNET,
  BSC_TESTNET,
  formatBnb,
  shortenAddress,
  moonPotAbi
} from '@moonpot-bnb/shared';

const chain = import.meta.env.VITE_BSC_NETWORK === 'mainnet' ? BSC_MAINNET : BSC_TESTNET;
const contractAddress = import.meta.env.VITE_MOONPOT_CORE_ADDRESS as Address | undefined;

const publicClient = createPublicClient({
  chain,
  transport: http(import.meta.env.VITE_BSC_RPC_URL || chain.rpcUrls.default.http[0])
});

// State
const address = ref<Address | null>(null);
const providerName = ref('MetaMask');
const loading = ref(false);
const actionLoading = ref(false);
const error = ref<string | null>(null);

// Onchain Parameters (three parallel pots; selected pot drives the aliases below)
export interface PotState {
  potId: number;
  duration: number;
  roundId: bigint;
  round: any;
}
const pots = ref<PotState[]>([
  { potId: 0, duration: 600, roundId: 0n, round: null },
  { potId: 1, duration: 3600, roundId: 0n, round: null },
  { potId: 2, duration: 86400, roundId: 0n, round: null }
]);
const selectedPotId = ref<number>(1);
const currentRoundId = ref<bigint>(0n);
const round = ref<any>(null);
const contractOwner = ref<Address | null>(null);
const treasury = ref<Address | null>(null);
const treasuryBalance = ref<bigint>(0n);
const defaultTicketPrice = ref<bigint>(0n);
const roundDuration = ref<number>(3600);
const platformFeeBps = ref<number>(2000);
const paused = ref<boolean>(false);
const testMode = ref<boolean>(false);
const subscriptionId = ref<bigint>(0n);
const keyHash = ref<string>('0x');
const callbackGasLimit = ref<number>(500000);
const requestConfirmations = ref<number>(3);

// Whitelist of authorized administrator addresses
const defaultAdminWhitelist = [
  '0xC3e0c039b5684107567a2A2C21855521527c2af8'
];

const adminWhitelist = computed(() => {
  const envList = (import.meta.env.VITE_ADMIN_WHITELIST as string || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  const set = new Set([...defaultAdminWhitelist.map(a => a.toLowerCase()), ...envList]);
  if (contractOwner.value) {
    set.add(contractOwner.value.toLowerCase());
  }
  return Array.from(set);
});

const isAuthorizedAdmin = computed(() => {
  if (!address.value) return false;
  return adminWhitelist.value.includes(address.value.toLowerCase());
});

// Lists
export interface ParticipantEntry {
  account: string;
  ticketCount: number;
  amountWei: bigint;
  chancePct: number;
}

export interface DrawHistoryEntry {
  roundId: number;
  potId?: number;
  winner: string;
  winningTicket: number;
  payoutWei: bigint;
  feeWei: bigint;
  txHash: string;
  blockNumber: bigint;
  timestamp?: number;
}

export interface TreasuryWithdrawalEntry {
  recipient: string;
  amountWei: bigint;
  txHash: string;
  blockNumber: bigint;
  timestamp?: number;
}

const participants = ref<ParticipantEntry[]>([]);
// Auto Buy subscribers per pot: [rapid, hourly, daily] wallet counts.
const autoBuyBreakdown = ref<number[]>([0, 0, 0]);
const autoBuyTotal = ref<number>(0);
const drawHistory = ref<DrawHistoryEntry[]>([]);
const treasuryWithdrawals = ref<TreasuryWithdrawalEntry[]>([]);
const now = ref(Date.now());
let timerInterval: number | undefined;

type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<unknown>;
  isMetaMask?: boolean;
  isTrust?: boolean;
  providers?: Eip1193Provider[];
};

type AnnouncedProvider = {
  info: { uuid?: string; name?: string; icon?: string; rdns?: string };
  provider: Eip1193Provider;
};

function injectedProvider(): Eip1193Provider | undefined {
  return (window as any).ethereum as Eip1193Provider | undefined;
}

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

async function findProvider(): Promise<Eip1193Provider | undefined> {
  const announced = await announcedProviders();
  const metamask = announced.find(({ info }) => info.rdns === 'io.metamask')
    || announced.find(({ info }) => /metamask/i.test(info.name || ''));
  if (metamask) return metamask.provider;

  const ethereum = injectedProvider();
  const candidates = [ethereum, ...(ethereum?.providers || [])].filter(Boolean) as Eip1193Provider[];
  return candidates.find((candidate) => candidate.isMetaMask) || ethereum;
}

let selectedProvider: Eip1193Provider | undefined;

async function connect() {
  const ethereum = await findProvider();
  if (!ethereum) throw new Error('MetaMask is not installed or available.');
  loading.value = true;
  error.value = null;
  try {
    const accounts = (await ethereum.request({ method: 'eth_requestAccounts' })) as string[];
    if (!accounts[0]) throw new Error('Wallet did not return an address.');

    const currentChain = (await ethereum.request({ method: 'eth_chainId' })) as string;
    if (parseInt(currentChain, 16) !== chain.id) {
      await ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${chain.id.toString(16)}` }]
      });
    }

    selectedProvider = ethereum;
    const connectedAddr = accounts[0] as Address;

    // Refresh contract state first to read owner
    await refresh();

    // Whitelist verification
    const isWhitelisted = adminWhitelist.value.includes(connectedAddr.toLowerCase())
      || (contractOwner.value && contractOwner.value.toLowerCase() === connectedAddr.toLowerCase());

    if (!isWhitelisted) {
      selectedProvider = undefined;
      address.value = null;
      throw new Error(`Access Denied: Wallet ${shortenAddress(connectedAddr)} is not on the admin whitelist.`);
    }

    address.value = connectedAddr;
    return address.value;
  } catch (e: any) {
    address.value = null;
    selectedProvider = undefined;
    error.value = e?.message || String(e);
    throw e;
  } finally {
    loading.value = false;
  }
}

async function disconnect() {
  address.value = null;
  selectedProvider = undefined;
}

async function transact(functionName: string, args: readonly unknown[] = [], value?: bigint) {
  if (!contractAddress || !address.value) throw new Error('Connect owner wallet first.');
  const ethereum = selectedProvider || (await findProvider());
  if (!ethereum) throw new Error('MetaMask is not available.');
  const walletClient = createWalletClient({
    account: address.value,
    chain,
    transport: custom(ethereum)
  });

  actionLoading.value = true;
  error.value = null;
  try {
    const hash = await (walletClient.writeContract as any)({
      address: contractAddress,
      abi: moonPotAbi,
      functionName,
      args,
      ...(value !== undefined ? { value } : {})
    });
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
    return hash;
  } catch (e: any) {
    error.value = e?.shortMessage || e?.message || String(e);
    throw e;
  } finally {
    actionLoading.value = false;
  }
}

async function fetchLogs() {
  if (!contractAddress) return;
  try {
    const curId = currentRoundId.value;

    // 1. Fetch current round participants directly from contract storage
    if (curId > 0n && round.value) {
      const entrantCount = Number(round.value.entrantCount ?? 0);
      const totalCurrentTickets = Number(round.value.totalTickets ?? 0);
      const ticketPrice = BigInt(round.value.ticketPriceWei ?? 0n);
      const partList: ParticipantEntry[] = [];

      for (let i = 0; i < entrantCount; i++) {
        try {
          const user = (await publicClient.readContract({
            address: contractAddress,
            abi: moonPotAbi,
            functionName: 'roundParticipants',
            args: [curId, BigInt(i)]
          })) as string;

          const count = Number(
            await publicClient.readContract({
              address: contractAddress,
              abi: moonPotAbi,
              functionName: 'userTickets',
              args: [curId, user as Address]
            })
          );

          if (count > 0) {
            partList.push({
              account: user.toLowerCase(),
              ticketCount: count,
              amountWei: BigInt(count) * ticketPrice,
              chancePct: totalCurrentTickets > 0 ? (count / totalCurrentTickets) * 100 : 0
            });
          }
        } catch (e) {
          console.warn(`Could not read participant at index ${i}:`, e);
        }
      }
      partList.sort((a, b) => b.ticketCount - a.ticketCount);
      participants.value = partList;
    } else {
      participants.value = [];
    }

    // 2. Fetch Settled Draws directly from contract storage (getRound)
    const history: DrawHistoryEntry[] = [];
    if (curId > 1n) {
      const startId = curId - 1n;
      const minId = startId > 50n ? startId - 50n : 1n;

      for (let id = startId; id >= minId; id--) {
        try {
          const r = (await publicClient.readContract({
            address: contractAddress,
            abi: moonPotAbi,
            functionName: 'getRound',
            args: [id]
          })) as any;

          if (Number(r.status) === 2) {
            const prizePool = BigInt(r.prizePoolWei);
            const payout = (prizePool * 8000n) / 10000n;
            const fee = (prizePool * 2000n) / 10000n;
            history.push({
              roundId: Number(id),
              potId: r.potId !== undefined ? Number(r.potId) : undefined,
              winner: String(r.winner),
              winningTicket: Number(r.winningTicket),
              payoutWei: payout,
              feeWei: fee,
              txHash: '',
              blockNumber: 0n
            });
          }
        } catch (e) {
          console.warn(`Could not read round #${id}:`, e);
        }
      }
    }

    // 3. Optional log enrichment: best-effort recent getLogs (last 1,000 blocks only) to attach txHash
    try {
      const latestBlock = await publicClient.getBlockNumber();
      const fromBlock = latestBlock > 1000n ? latestBlock - 1000n : 0n;

      const winnerLogs = await publicClient.getLogs({
        address: contractAddress,
        event: {
          type: 'event',
          name: 'WinnerSelected',
          inputs: [
            { indexed: true, name: 'roundId', type: 'uint256' },
            { indexed: true, name: 'winner', type: 'address' },
            { indexed: false, name: 'winningTicket', type: 'uint256' },
            { indexed: false, name: 'payout', type: 'uint256' },
            { indexed: false, name: 'fee', type: 'uint256' }
          ]
        },
        fromBlock
      });

      for (const log of winnerLogs) {
        const logRoundId = Number((log as any).args.roundId);
        const match = history.find((h) => h.roundId === logRoundId);
        if (match) {
          match.txHash = log.transactionHash;
          match.blockNumber = log.blockNumber;
        }
      }
    } catch {
      // Free RPCs may disallow eth_getLogs; history is already populated from contract storage
    }

    drawHistory.value = history;

    // 4. Treasury Withdrawn logs (best-effort recent 1,000 blocks)
    try {
      const latestBlock = await publicClient.getBlockNumber();
      const fromBlock = latestBlock > 1000n ? latestBlock - 1000n : 0n;
      const withdrawalLogs = await publicClient.getLogs({
        address: contractAddress,
        event: {
          type: 'event',
          name: 'TreasuryWithdrawn',
          inputs: [
            { indexed: true, name: 'to', type: 'address' },
            { indexed: false, name: 'amount', type: 'uint256' }
          ]
        },
        fromBlock
      });

      treasuryWithdrawals.value = withdrawalLogs.map((log: any) => ({
        recipient: String(log.args.to),
        amountWei: BigInt(log.args.amount),
        txHash: log.transactionHash,
        blockNumber: log.blockNumber
      })).reverse();
    } catch {
      // Best-effort
    }

  } catch (err) {
    console.error('Failed to fetch admin onchain data:', err);
  }
}

function selectPot(potId: number) {
  if (![0, 1, 2].includes(potId)) return;
  selectedPotId.value = potId;
  const sel = pots.value[potId];
  currentRoundId.value = sel?.roundId ?? 0n;
  round.value = sel?.round ?? null;
  void fetchLogs();
}

// Best-effort tally of Auto Buy wallets per pot type.
async function fetchAutoBuyStats() {
  try {
    if (!contractAddress) return;
    const count = Number(await publicClient.readContract({
      address: contractAddress,
      abi: moonPotAbi,
      functionName: 'getAutoBuySubscribersCount'
    }) as bigint);
    autoBuyTotal.value = count;
    const tally = [0, 0, 0];
    // Cap reads to avoid RPC storms on huge subscriber lists.
    const limit = Math.min(count, 500);
    for (let i = 0; i < limit; i++) {
      try {
        const user = await publicClient.readContract({
          address: contractAddress,
          abi: moonPotAbi,
          functionName: 'autoBuyUserList',
          args: [BigInt(i)]
        }) as Address;
        const cfg = await publicClient.readContract({
          address: contractAddress,
          abi: moonPotAbi,
          functionName: 'getAutoBuyConfig',
          args: [user]
        }) as any;
        const enabled = Boolean(Array.isArray(cfg) ? cfg[0] : cfg?.enabled);
        const pid = Number(Array.isArray(cfg) ? cfg[1] : cfg?.potId ?? -1);
        if (enabled && pid >= 0 && pid < 3) tally[pid]++;
      } catch {
        // Skip unreadable entries, keep tally going.
      }
    }
    autoBuyBreakdown.value = tally;
  } catch (err) {
    console.warn('Could not read Auto Buy stats:', err);
  }
}

async function refresh() {
  if (!contractAddress) return;
  loading.value = true;
  try {
    // Load all three live pots; keep old values if a read fails.
    const next: PotState[] = [];
    for (let potId = 0; potId < 3; potId++) {
      try {
        const res = await publicClient.readContract({
          address: contractAddress,
          abi: moonPotAbi,
          functionName: 'getPot',
          args: [potId]
        }) as any;
        const duration = Number(Array.isArray(res) ? res[0] : res.duration);
        const roundId = BigInt(Array.isArray(res) ? res[1] : res.roundId);
        const roundData = Array.isArray(res) ? res[2] : res.roundData;
        next.push({ potId, duration, roundId, round: { ...(roundData as object), id: roundId } });
      } catch {
        next.push({ ...(pots.value[potId] || { potId, duration: 0, roundId: 0n, round: null }) });
      }
    }
    pots.value = next;
    const sel = pots.value[selectedPotId.value] ?? pots.value[1];
    currentRoundId.value = sel.roundId;
    round.value = sel.round;
    // Duration alias follows the selected pot (seconds, as onchain).
    roundDuration.value = sel.duration;

    // Read additional contract state
    try {
      const [
        ownerRes,
        treasuryRes,
        treasuryBalRes,
        defaultPriceRes,
        feeRes,
        pausedRes,
        subIdRes,
        keyHashRes,
        gasLimitRes,
        confirmationsRes,
        testModeRes
      ] = await Promise.all([
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'owner' as any }).catch(() => null),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'treasury' as any }).catch(() => null),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'treasuryBalance' as any }).catch(() => 0n),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'defaultTicketPrice' as any }).catch(() => 0n),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'platformFeeBps' as any }).catch(() => 2000),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'paused' }).catch(() => false),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'subscriptionId' as any }).catch(() => 0n),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'keyHash' as any }).catch(() => '0x'),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'callbackGasLimit' as any }).catch(() => 500000),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'requestConfirmations' as any }).catch(() => 3),
        publicClient.readContract({ address: contractAddress, abi: moonPotAbi, functionName: 'testMode' as any }).catch(() => false)
      ]);

      if (ownerRes) contractOwner.value = ownerRes as unknown as Address;
      if (treasuryRes) treasury.value = treasuryRes as unknown as Address;
      treasuryBalance.value = BigInt(treasuryBalRes || 0n);
      defaultTicketPrice.value = BigInt(defaultPriceRes || round.value?.ticketPriceWei || 0n);
      platformFeeBps.value = Number(feeRes || 2000);
      paused.value = Boolean(pausedRes);
      subscriptionId.value = BigInt(subIdRes || 0n);
      keyHash.value = String(keyHashRes || '0x');
      callbackGasLimit.value = Number(gasLimitRes || 500000);
      requestConfirmations.value = Number(confirmationsRes || 3);
      testMode.value = Boolean(testModeRes);
    } catch (e) {
      console.warn('Could not read extended contract variables:', e);
    }

    await fetchLogs();
    await fetchAutoBuyStats();
  } catch (err: any) {
    error.value = err?.message || String(err);
  } finally {
    loading.value = false;
  }
}

// Admin Action Methods
async function updateTicketPrice(newPriceBnb: string) {
  const priceWei = parseEther(newPriceBnb);
  return transact('setTicketPrice', [priceWei]);
}

// Duration is configured per pot; callers pass seconds (minutes * 60).
async function updateRoundDuration(potId: number, durationSeconds: number) {
  return transact('setRoundDuration', [potId, durationSeconds]);
}

async function updatePlatformFeeBps(feeBps: number) {
  return transact('setPlatformFeeBps', [feeBps]);
}

async function updateTreasury(newTreasuryAddress: string) {
  return transact('setTreasury', [newTreasuryAddress as Address]);
}

async function updateVrfConfig(subIdStr: string, newKeyHash: string, gasLimit: number, confirmations: number) {
  return transact('setVrfConfig', [BigInt(subIdStr), newKeyHash, gasLimit, confirmations]);
}

async function togglePause(shouldPause: boolean) {
  return transact('setPaused', [shouldPause]);
}

async function withdrawTreasury(amountBnb?: string) {
  const amountWei = amountBnb ? parseEther(amountBnb) : treasuryBalance.value;
  return transact('withdrawTreasury', [amountWei]);
}

async function drawRound(potId?: number) {
  return transact('adminDrawCurrentRound', [potId ?? selectedPotId.value]);
}

async function rolloverEmpty(potId?: number) {
  return transact('rolloverEmptyRound', [potId ?? selectedPotId.value]);
}

async function emergencyCancel(potId?: number) {
  return transact('emergencyCancelCurrentRound', [potId ?? selectedPotId.value]);
}

export function useAdmin() {
  onMounted(() => {
    if (!timerInterval) {
      timerInterval = window.setInterval(() => {
        now.value = Date.now();
      }, 1000);
    }
  });

  onBeforeUnmount(() => {
    if (timerInterval) {
      window.clearInterval(timerInterval);
      timerInterval = undefined;
    }
  });

  const isOwner = computed(() => {
    if (!address.value || !contractOwner.value) return false;
    return address.value.toLowerCase() === contractOwner.value.toLowerCase();
  });

  const timeLeft = computed(() => {
    if (!round.value) return 0;
    const endsAtMs = Number(round.value.endsAt ?? 0n) * 1000;
    return Math.max(0, endsAtMs - now.value);
  });

  return {
    contractAddress,
    now,
    address,
    providerName,
    connected: computed(() => Boolean(address.value)),
    addressLabel: computed(() => (address.value ? shortenAddress(address.value) : 'No wallet')),
    isOwner,
    isAuthorizedAdmin,
    adminWhitelist,
    loading,
    actionLoading,
    error,
    currentRoundId,
    round,
    pots,
    selectedPotId,
    selectPot,
    contractOwner,
    treasury,
    treasuryBalance,
    treasuryBalanceDisplay: computed(() => formatBnb(treasuryBalance.value)),
    defaultTicketPrice,
    defaultTicketPriceDisplay: computed(() => formatBnb(defaultTicketPrice.value)),
    defaultTicketPriceBnb: computed(() => formatEther(defaultTicketPrice.value || 0n)),
    roundDuration,
    platformFeeBps,
    platformFeePct: computed(() => (platformFeeBps.value / 100).toFixed(1)),
    paused,
    testMode,
    subscriptionId,
    keyHash,
    callbackGasLimit,
    requestConfirmations,
    participants,
    autoBuyBreakdown,
    autoBuyTotal,
    drawHistory,
    treasuryWithdrawals,
    potDisplay: computed(() => formatBnb(round.value?.prizePoolWei ?? 0n)),
    timeLeft,
    connect,
    disconnect,
    refresh,
    updateTicketPrice,
    updateRoundDuration,
    updatePlatformFeeBps,
    updateTreasury,
    updateVrfConfig,
    togglePause,
    withdrawTreasury,
    drawRound,
    rolloverEmpty,
    emergencyCancel,
    formatBnb,
    shortenAddress
  };
}
