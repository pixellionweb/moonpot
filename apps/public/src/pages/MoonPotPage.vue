<template>
  <q-layout class="moonpot-page">
    <q-header class="moon-header text-white">
      <q-toolbar class="moon-toolbar">
        <q-toolbar-title class="brand-lockup"><div class="brand-mark"><img :src="moonCircle" class="brand-logo" alt="MoonPot"><span>MoonPot</span></div></q-toolbar-title>
        <div class="header-wallet-actions">
          <q-chip dense square class="wallet-badge" :class="{ 'wallet-badge--disconnected': !connected }"><q-icon :name="connected ? 'mdi-check-decagram' : 'mdi-account-circle-outline'" size="17px" />{{ walletBadgeLabel }}</q-chip>
          <q-btn v-if="!connected" class="connect-control" unelevated no-caps icon="mdi-wallet-plus-outline" label="Connect" @click="showWalletDialog = true" />
          <q-btn v-else class="balance-control" unelevated no-caps icon="mdi-wallet-outline" @click="showDeposit = true"><span class="balance-control__label">MoonPot balance</span><strong>{{ balanceDisplay }}</strong></q-btn>
          <q-btn v-if="connected" flat round dense class="wallet-disconnect" icon="mdi-link-off" aria-label="Disconnect wallet" @click="disconnect" />
        </div>
      </q-toolbar>
    </q-header>
    <q-page-container><q-page class="moon-content">
      <div class="space-field" aria-hidden="true">
        <span v-for="dot in dots" :key="dot.id" class="star" :class="dot.size" :style="dot.style" />
        <span v-for="glow in glows" :key="glow.id" class="glow" :style="glow.style" />
        <div v-for="coin in backgroundCoins" :key="coin.id" :class="['coin-shell', coin.variant]" :style="coin.style"><img :src="moonCircle" alt="" class="coin"></div>
      </div>
      <div class="content-shell"><main class="public-column">
        <section class="hero-stage">
          <div class="hero-kicker"><span class="hero-live-dot"></span> 3 live pots · BNB Smart Chain</div>
          <h1 class="jackpot-title"><span>Three pots.</span><strong>One lucky<br>ticket.</strong></h1>
          <div class="hero-split">
            <div class="hero-copy">
              <p class="hero-sub">Rapid draws every 10 minutes, plus Hourly and Daily jackpots. Top up once, enter any pot — every winner is picked by verifiable on-chain randomness.</p>
              <div class="btc-prize hero-total">
                <div class="hero-total__label">Combined jackpot · all pots</div>
                <div class="btc-prize__main">
                  <span>{{ totalJackpotDisplay }}</span>
                </div>
                <div class="btc-prize__usd">
                  <span>≈ ${{ totalJackpotUsdDisplay }} USD</span>
                </div>
              </div>
            </div>
            <div class="hero-art" aria-hidden="true">
              <div class="hero-art__glow"></div>
              <img :src="moonpotCharacter" alt="" class="hero-art__img" />
            </div>
          </div>
          <div class="entry-callout">Buy a coin <span>·</span> Entry: {{ ticketPriceDisplay }}</div>
          <div class="buy-line">Instant BNB entry <span>·</span> Verifiable On-Chain Randomness</div>
          <div class="timer-row" aria-label="Time remaining until the nearest draw"><div class="timer-box"><strong>{{ hours }}</strong><span>hours</span></div><div class="timer-separator">:</div><div class="timer-box"><strong>{{ minutes }}</strong><span>mins</span></div><div class="timer-separator">:</div><div class="timer-box"><strong>{{ seconds }}</strong><span>secs</span></div></div>
          <div class="nearest-draw">Nearest draw · {{ POTS[nearestPotId]?.name ?? '' }}</div>
        </section>
        <q-card flat class="surface stat-panel q-mb-md">
          <div class="stat-grid">
            <div><span>Current round</span><strong>#{{ round?.id ?? '-' }}</strong></div>
            <div><span>Total tickets</span><strong>{{ round?.totalTickets ?? 0 }}</strong></div>
            <div><span>Prize pool</span><strong>{{ potDisplay }}</strong></div>
            <div><span>Network</span><strong>{{ chainLabel }}</strong></div>
          </div>
          <div v-if="connected" class="stat-wallet-row">
            <q-icon name="mdi-wallet-outline" class="stat-wallet-icon" />
            <span class="stat-wallet-address font-mono">{{ address }}</span>
            <q-btn
              flat
              round
              dense
              size="xs"
              icon="mdi-content-copy"
              class="stat-wallet-copy"
              @click.stop="copyAddress"
            >
              <q-tooltip anchor="top middle" self="bottom middle">Copy address</q-tooltip>
            </q-btn>
          </div>
          <div v-else class="stat-wallet-row stat-wallet-row--disconnected" @click="showWalletDialog = true">
            <q-icon name="mdi-wallet-outline" class="stat-wallet-icon" />
            <span class="stat-wallet-placeholder">Wallet not connected — Click to connect</span>
          </div>
        </q-card>
        <q-banner v-if="showWinnerBanner" rounded inline-actions class="winner-banner q-mb-md">
          <template #avatar><q-icon name="mdi-trophy-outline" /></template>
          <div class="winner-banner__text">
            <strong>You won {{ winnerPrizeDisplay }}!</strong>
            <span>Your 80% jackpot prize was transferred directly to your connected MetaMask wallet onchain.</span>
          </div>
          <template #action>
            <q-btn flat dense no-caps no-wrap icon="mdi-check" label="I've read this" class="winner-dismiss-btn" @click="dismissWinnerBanner" />
          </template>
        </q-banner>
        <section class="pot-picker" aria-label="Pick your pot">
          <div class="pot-picker__heading">
            <h2>Pick your pot</h2>
            <p>Choose your speed. Three live draws run in parallel on BNB Smart Chain.</p>
          </div>
          <div class="pot-grid">
            <q-card
              v-for="pot in pots"
              :key="pot.potId"
              flat
              class="surface pot-card"
              :class="{ 'pot-card--active': pot.potId === selectedPotId }"
              @click="selectPot(pot.potId)"
            >
              <div class="pot-card__art"><img :src="potArt[pot.potId]" :alt="POTS[pot.potId].name" /></div>
              <div class="pot-card__name">{{ POTS[pot.potId].name }}</div>
              <div class="pot-card__cadence">{{ POTS[pot.potId].cadence }}</div>
              <div class="pot-card__draw-label">Next draw in</div>
              <div class="pot-card__timer">{{ potCountdown(pot.potId) }}</div>
              <div class="pot-card__jackpot"><strong>{{ formatHeroBnb(BigInt(pot.round?.prizePoolWei ?? 0n)) }}</strong></div>
              <div class="pot-card__players"><strong>{{ pot.round?.entrantCount ?? 0 }}</strong><span> players · Round #{{ pot.roundId?.toString() ?? '-' }}</span></div>
              <q-btn
                class="pot-card__enter full-width"
                :class="pot.potId === selectedPotId ? 'jackpot-btn' : 'pot-select-btn'"
                unelevated
                :label="pot.potId === selectedPotId ? 'Selected' : 'Select'"
                @click.stop="selectPot(pot.potId)"
              />
            </q-card>
          </div>
        </section>
        <q-card ref="ticketEntry" flat class="surface entry-panel">
          <div class="panel-heading">
            <q-icon name="mdi-ticket-confirmation-outline" />
            <div>
              <div class="panel-title">Buy tickets</div>
              <p>Top up your MoonPot balance, then enter one, two, or all three live rounds at once.</p>
            </div>
          </div>
          <div class="enter-pots-row" aria-label="Choose pots to enter">
            <span class="enter-pots-label">Enter pots:</span>
            <q-btn
              v-for="pot in POTS"
              :key="pot.id"
              dense
              no-caps
              unelevated
              size="sm"
              class="enter-pot-chip"
              :class="{ 'enter-pot-chip--active': buyPots.includes(pot.id) }"
              :label="pot.name"
              @click="toggleBuyPot(pot.id)"
            />
            <q-btn dense flat no-caps size="sm" class="enter-pot-all text-amber" label="All" @click="buyPots = [0, 1, 2]" />
          </div>
          <q-banner v-if="round && !roundActive" rounded class="round-inactive-banner q-mb-md">
            <template #avatar>
              <q-icon :name="round?.status === 1 ? 'mdi-dice-5-outline' : lotteryPaused ? 'mdi-pause-circle-outline' : 'mdi-clock-alert-outline'" />
            </template>
            {{ round?.status === 1 ? 'Selecting winner onchain… Please wait.' : lotteryPaused ? 'Lottery purchases are temporarily paused.' : 'This round is not accepting entries. Please wait for the next active round.' }}
          </q-banner>
          <div class="entry-form row q-col-gutter-sm items-end">
            <div class="col-12 col-sm-4">
              <q-input
                v-model.number="ticketCount"
                dark
                outlined
                type="number"
                min="1"
                label="Tickets"
                :disable="Boolean(round) && !roundActive"
                class="tickets-input"
              >
                <template #append>
                  <q-btn
                    flat
                    dense
                    no-caps
                    size="sm"
                    label="MAX"
                    class="max-tickets-btn text-amber text-weight-bolder"
                    :disable="Boolean(round) && !roundActive"
                    @click="setMaxTickets"
                  >
                    <q-tooltip v-if="connected && maxAffordableTickets > 0" class="bg-dark text-amber">
                      Buy max: {{ maxAffordableTickets }} {{ maxAffordableTickets === 1 ? 'ticket' : 'tickets' }} per pot × {{ buyPots.length }} ({{ maxAffordableTotalBnb }} total)
                    </q-tooltip>
                    <q-tooltip v-else-if="connected" class="bg-dark text-white">
                      Insufficient balance for 1 ticket ({{ ticketPriceDisplay }})
                    </q-tooltip>
                    <q-tooltip v-else class="bg-dark text-white">
                      Connect wallet to use balance
                    </q-tooltip>
                  </q-btn>
                </template>
              </q-input>
            </div>
            <div class="col-12 col-sm-8">
              <q-btn
                v-if="!connected"
                class="jackpot-btn full-width"
                unelevated
                icon="mdi-wallet-plus-outline"
                label="Connect wallet"
                @click="showWalletDialog = true"
              />
              <q-btn
                v-else
                class="jackpot-btn full-width"
                unelevated
                icon="mdi-ticket-confirmation-outline"
                :loading="loading"
                :disable="!hasActiveBuyTarget"
                :label="buyButtonLabel"
                @click="handleBuyTickets"
              />
            </div>
          </div>
          <div class="autobuy-panel row items-center justify-between q-mt-md">
            <div class="autobuy-control row items-center no-wrap">
              <div class="autobuy-title-block" title="Auto Buy 1 ticket every round">
                <span class="autobuy-word">AUTO BUY</span>
              </div>
              <div
                class="autobuy-switch"
                :class="{ 'is-active': autoBuyEnabled, 'is-loading': isAutoBuyLoading }"
                role="switch"
                :aria-checked="autoBuyEnabled"
                tabindex="0"
                title="Toggle Auto Buy"
                @click="!isAutoBuyLoading && handleToggleAutoBuy(!autoBuyEnabled)"
                @keydown.space.prevent="!isAutoBuyLoading && handleToggleAutoBuy(!autoBuyEnabled)"
                @keydown.enter.prevent="!isAutoBuyLoading && handleToggleAutoBuy(!autoBuyEnabled)"
              >
                <span class="autobuy-slider"></span>
              </div>
              <div class="autobuy-info-trigger cursor-pointer" tabindex="0" aria-label="Auto Buy Information">
                <q-icon name="mdi-information-outline" class="autobuy-info-icon" />
                <q-tooltip class="autobuy-tooltip" anchor="top middle" self="bottom middle" :offset="[10, 10]">
                  <div class="autobuy-tooltip-header">
                    <q-icon name="mdi-information" class="q-mr-xs text-amber" />
                    <span>How Auto Buy Works</span>
                  </div>
                  <div class="autobuy-tooltip-body">
                    <div class="autobuy-tooltip-item">
                      <span class="autobuy-bullet">•</span>
                      <span>Automatically buys <strong>1 ticket</strong> at the start of each new round.</span>
                    </div>
                    <div class="autobuy-tooltip-item">
                      <span class="autobuy-bullet">•</span>
                      <span>Deducts directly from your deposited <strong>MoonPot balance</strong> without needing to top up each round.</span>
                    </div>
                    <div class="autobuy-tooltip-item">
                      <span class="autobuy-bullet">•</span>
                      <span>Runs continuously round-after-round until your MoonPot balance is depleted or you turn Auto Buy off.</span>
                    </div>
                    <div class="autobuy-tooltip-item">
                      <span class="autobuy-bullet">•</span>
                      <span>Keeps you in every jackpot draw effortlessly!</span>
                    </div>
                  </div>
                </q-tooltip>
              </div>
            </div>
            <div class="autobuy-pot-row row items-center q-mt-sm">
              <span class="autobuy-pot-label">Select Pot for auto-buy:</span>
              <q-btn
                v-for="pot in POTS"
                :key="pot.id"
                dense
                no-caps
                unelevated
                size="sm"
                class="autobuy-pot-chip"
                :class="{ 'autobuy-pot-chip--active': autoBuyDraftPot === pot.id }"
                :label="pot.name"
                @click="autoBuyDraftPot = pot.id"
              />
            </div>
            <div v-if="autoBuyEnabled" class="autobuy-status-pill row items-center">
              <span class="autobuy-live-dot"></span>
              <span>Active · {{ autoBuyPotName }} · 1 ticket / round</span>
            </div>
            <div v-else class="autobuy-off-pill">
              <span>Auto Buy off</span>
            </div>
          </div>
          <div v-if="connected" class="entry-balance">
            <q-icon name="mdi-wallet-outline" /> Available MoonPot balance <strong>{{ balanceDisplay }}</strong>
            <q-btn flat dense no-caps label="Top up" class="q-ml-sm" @click="showDeposit = true" />
            <q-btn flat dense no-caps label="Withdraw" class="q-ml-xs text-amber" :disable="balance <= 0n" @click="openWithdrawDialog" />
          </div>
          <div v-if="error" class="text-negative q-mt-md">{{ error }}</div>
        </q-card>
        <div class="action-row"><q-btn flat icon="mdi-history" label="Purchase history" to="/history" /><q-btn flat icon="mdi-shield-check-outline" label="Transparency" to="/transparency" /></div>
      </main></div>
      <footer class="page-footer"><div class="footer-inner"><img :src="moonCircle" alt="" class="footer-coin footer-coin-left"><div class="footer-copy"><div class="footer-eyebrow">MoonPot BNB</div><div class="footer-heading">Take part in the jackpot now</div><p>Fair hourly BNB draws powered by verifiable randomness.</p></div><q-btn class="footer-buy-btn" unelevated icon="mdi-ticket-outline" label="Buy tickets" @click="scrollToTickets" /><img :src="moonCircle" alt="" class="footer-coin footer-coin-right"></div></footer>
    </q-page></q-page-container>
    <q-dialog v-model="showWalletDialog" transition-show="fade" transition-hide="fade"><q-card class="wallet-dialog surface text-white"><q-btn flat round dense icon="mdi-close" class="dialog-close-btn" v-close-popup aria-label="Close" /><q-card-section class="wallet-dialog__header"><div class="wallet-dialog__eyebrow">Wallet connection</div><div class="wallet-dialog__title">Connect your wallet</div><div class="wallet-dialog__body">Use MetaMask to connect securely to BNB Smart Chain Testnet.</div></q-card-section><q-card-section><q-btn class="jackpot-btn full-width" unelevated icon="mdi-wallet-plus-outline" :loading="loading" label="Connect MetaMask" @click="handleConnect" /><p class="wallet-dialog__hint">Trust Wallet is supported through its in-app browser. WalletConnect will be added in a later update.</p><div v-if="error" class="text-negative">{{ error }}</div></q-card-section></q-card></q-dialog>
    <q-dialog v-model="showDeposit" transition-show="fade" transition-hide="fade"><q-card class="deposit-dialog surface text-white"><q-btn flat round dense icon="mdi-close" class="dialog-close-btn" v-close-popup aria-label="Close" /><q-card-section class="wallet-dialog__header"><div class="wallet-dialog__eyebrow">MoonPot balance</div><div class="wallet-dialog__title">Top up balance</div><div class="wallet-dialog__body">Deposit native BNB from your connected wallet.</div></q-card-section><q-card-section class="deposit-dialog__body"><div class="row q-col-gutter-sm items-center"><div class="col-6"><q-input v-model="depositAmount" dark outlined type="text" inputmode="decimal" label="Amount (BNB)" @update:model-value="onBnbInput"><template #append><span class="text-caption text-weight-bold font-mono text-amber">BNB</span></template></q-input></div><div class="col-6"><q-input v-model="depositAmountUsd" dark outlined type="text" inputmode="decimal" label="Amount (USD)" @update:model-value="onUsdInput"><template #prepend><span class="text-caption text-weight-bold text-amber">$</span></template><template #append><span class="text-caption text-weight-bold font-mono text-amber">USD</span></template></q-input></div></div><div class="deposit-rate-bar row items-center justify-between q-mt-sm"><div class="deposit-rate-text"><span>1 BNB</span><span class="deposit-rate-approx">≈</span><strong>${{ bnbPriceUsd ? bnbPriceUsd.toFixed(2) : '...' }}</strong><span>USD</span></div><span class="deposit-rate-sync"><q-icon name="mdi-cached" size="0.9rem" class="q-mr-xs" />Updated</span></div><q-btn v-if="!connected" class="jackpot-btn full-width q-mt-md" unelevated label="Connect MetaMask" @click="handleConnect"/><q-btn v-else class="jackpot-btn full-width q-mt-md" unelevated :loading="loading" label="Deposit BNB" @click="handleDeposit"/><q-btn v-if="connected" flat class="full-width q-mt-sm" label="Disconnect" @click="disconnect"/></q-card-section></q-card></q-dialog>
    <q-dialog v-model="showWithdraw" transition-show="fade" transition-hide="fade">
      <q-card class="deposit-dialog surface text-white">
        <q-btn flat round dense icon="mdi-close" class="dialog-close-btn" v-close-popup aria-label="Close" />
        <q-card-section class="wallet-dialog__header">
          <div class="wallet-dialog__eyebrow">MoonPot balance</div>
          <div class="wallet-dialog__title">Withdraw balance</div>
          <div class="wallet-dialog__body">Withdraw deposited BNB back to your connected MetaMask wallet.</div>
        </q-card-section>
        <q-card-section class="deposit-dialog__body">
          <div class="row q-col-gutter-sm items-center">
            <div class="col-12">
              <q-input v-model="withdrawAmount" dark outlined type="text" inputmode="decimal" label="Amount to withdraw (BNB)">
                <template #append>
                  <q-btn flat dense no-caps size="sm" label="MAX" class="text-amber text-weight-bold q-mr-xs" @click="setMaxWithdraw" />
                  <span class="text-caption text-weight-bold font-mono text-amber">BNB</span>
                </template>
              </q-input>
            </div>
          </div>
          <div class="deposit-rate-bar row items-center justify-between q-mt-sm">
            <div class="deposit-rate-text">
              <span>Available balance:</span>
              <strong class="text-amber q-ml-xs">{{ balanceDisplay }}</strong>
            </div>
            <span class="deposit-rate-sync">≈ ${{ ((Number(withdrawAmount) || 0) * (bnbPriceUsd || 720)).toFixed(2) }} USD</span>
          </div>
          <q-btn class="jackpot-btn full-width q-mt-md" unelevated :loading="loading" :disable="!withdrawAmount || Number(withdrawAmount) <= 0" label="Withdraw to wallet" @click="handleWithdraw" />
        </q-card-section>
      </q-card>
    </q-dialog>
  </q-layout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Notify } from 'quasar';
import moonCircle from '../assets/moon-circle.svg';
import moonpotCharacter from '../assets/moonpot-character.png';
import rapidArt from '../assets/icon_1.png';
import hourlyArt from '../assets/icon_2.png';
import dailyArt from '../assets/icon_3.png';
import { useMoonpot } from '../composables/useMoonpot';

const { connected, address, chainLabel, providerName, balance, balanceDisplay, potDisplay, ticketPriceDisplay, round, pots, selectedPotId, selectPot, POTS, nearestPotId, nearestTimeLeft, lotteryPaused, ticketCount, loading, error, roundActive, winnerPrizeDisplay, showWinnerBanner, dismissWinnerBanner, timeLeft, autoBuyEnabled, autoBuyPotId, isAutoBuying, isAutoBuyLoading, toggleAutoBuy, checkAndTriggerAutoBuy, refresh, connect, disconnect, deposit, withdraw, buyTickets, drawCurrentRound, rolloverEmptyRound, formatBnb } = useMoonpot();
// Pots chosen in the buy form. One shared ticket count applies to each chosen pot.
const buyPots = ref<number[]>([selectedPotId.value]);
watch(selectedPotId, (val) => { buyPots.value = [val]; });
function toggleBuyPot(potId: number) {
  if (buyPots.value.includes(potId)) {
    if (buyPots.value.length > 1) buyPots.value = buyPots.value.filter((id) => id !== potId);
  } else {
    buyPots.value = [...buyPots.value, potId].sort();
  }
}
// At least one chosen pot must accept entries for the buy button to work.
const hasActiveBuyTarget = computed(() => buyPots.value.some((id) => pots.value[id]?.active));
const buyButtonLabel = computed(() => {
  if (!hasActiveBuyTarget.value) return 'Round unavailable';
  const n = buyPots.value.length;
  const count = Math.max(1, Number(ticketCount.value) || 1);
  const potSuffix = n > 1 ? ` × ${n} pots` : '';
  return count > 1 ? `Buy ${count} tickets${potSuffix}` : `Buy tickets${potSuffix}`;
});
// Art per pot type, aligned with project amber palette.
const potArt = [rapidArt, hourlyArt, dailyArt];
// Draft pot for the next Auto Buy subscription. Defaults to the viewed pot.
const autoBuyDraftPot = ref<number>(selectedPotId.value);
watch(selectedPotId, (val) => { if (!autoBuyEnabled.value) autoBuyDraftPot.value = val; });
watch(autoBuyPotId, (val) => { autoBuyDraftPot.value = val; }, { immediate: true });
const autoBuyPotName = computed(() => POTS[autoBuyPotId.value]?.name ?? '');
// Countdown per pot card, derived from live timeLeftMs.
function potCountdown(potId: number): string {
  const ms = pots.value[potId]?.timeLeftMs ?? 0;
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}
const showDeposit = ref(false); const showWithdraw = ref(false); const showWalletDialog = ref(false); const ticketEntry = ref<any>(null);
const depositAmount = ref('0.005');
const depositAmountUsd = ref('');
const withdrawAmount = ref('');
const bnbPriceUsd = ref<number>(720);

const potUsdDisplay = computed(() => {
  if (!bnbPriceUsd.value) return '0.00';
  const wei = round.value?.prizePoolWei ?? 0n;
  const bnbFloat = Number(wei) / 1e18;
  const usd = bnbFloat * bnbPriceUsd.value;
  return usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
});

// Combined jackpot across all three live pots for the hero column.
// Zero shows as "0.000"; nonzero values are truncated to 4 decimals max.
function formatHeroBnb(wei: bigint): string {
  if (wei === 0n) return '0.000 BNB';
  const str = wei.toString().padStart(19, '0');
  const int = str.slice(0, -18) || '0';
  const dec = str.slice(-18, -14).replace(/0+$/, '');
  return dec ? `${int}.${dec} BNB` : `${int} BNB`;
}
const totalJackpotWei = computed(() => pots.value.reduce((sum, p) => sum + BigInt(p.round?.prizePoolWei ?? 0n), 0n));
const totalJackpotDisplay = computed(() => formatHeroBnb(totalJackpotWei.value));
const totalJackpotUsdDisplay = computed(() => {
  if (!bnbPriceUsd.value) return '0.00';
  const usd = (Number(totalJackpotWei.value) / 1e18) * bnbPriceUsd.value;
  return usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
});

const maxAffordableTickets = computed(() => {
  const price = BigInt(round.value?.ticketPriceWei ?? 0n);
  const n = buyPots.value.length || 1;
  if (!price || price === 0n || balance.value <= 0n) return 0;
  // Same ticket count goes into each chosen pot, so split balance across them.
  return Number(balance.value / (price * BigInt(n)));
});

const maxAffordableCostBnb = computed(() => {
  const price = BigInt(round.value?.ticketPriceWei ?? 0n);
  const count = BigInt(maxAffordableTickets.value);
  return formatBnb(count * price);
});

const maxAffordableTotalBnb = computed(() => {
  const price = BigInt(round.value?.ticketPriceWei ?? 0n);
  const count = BigInt(maxAffordableTickets.value);
  const n = BigInt(buyPots.value.length || 1);
  return formatBnb(count * price * n);
});

function setMaxTickets() {
  if (!connected.value) {
    showWalletDialog.value = true;
    return;
  }
  if (maxAffordableTickets.value > 0) {
    ticketCount.value = maxAffordableTickets.value;
  } else {
    Notify.create({
      type: 'warning',
      icon: 'mdi-alert-circle-outline',
      position: 'top',
      timeout: 5000,
      classes: 'moonpot-notify moonpot-notify--warning',
      message: 'Insufficient MoonPot balance',
      caption: `You do not have enough MoonPot balance to buy 1 ticket (${ticketPriceDisplay.value}). Top up your balance first.`,
      actions: [
        {
          label: 'Top up',
          color: 'secondary',
          noCaps: true,
          handler: () => { showDeposit.value = true; }
        }
      ]
    });
  }
}

function copyAddress() {
  if (!address.value) return;
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(address.value);
    Notify.create({
      type: 'positive',
      icon: 'mdi-check',
      message: 'Address copied to clipboard',
      position: 'top',
      timeout: 2000,
      classes: 'moonpot-notify'
    });
  }
}

const PRICE_CACHE_KEY = 'moonpot_bnb_usd_price';
const PRICE_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

async function fetchBnbUsdPrice(): Promise<number> {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(PRICE_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Date.now() - parsed.timestamp < PRICE_CACHE_TTL && parsed.price > 0) {
          return parsed.price;
        }
      }
    } catch {}
  }

  try {
    const res = await fetch('https://api.binance.com/api/v3/ticker/price?symbol=BNBUSDT');
    if (res.ok) {
      const data = await res.json();
      const p = parseFloat(data.price);
      if (p > 0) {
        if (typeof window !== 'undefined') {
          localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify({ price: p, timestamp: Date.now() }));
        }
        return p;
      }
    }
  } catch (err) {
    console.warn('Binance price fetch error:', err);
  }

  try {
    const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=binancecoin&vs_currencies=usd');
    if (res.ok) {
      const data = await res.json();
      const p = parseFloat(data?.binancecoin?.usd);
      if (p > 0) {
        if (typeof window !== 'undefined') {
          localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify({ price: p, timestamp: Date.now() }));
        }
        return p;
      }
    }
  } catch (err) {
    console.warn('CoinGecko price fetch error:', err);
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(PRICE_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.price > 0) return parsed.price;
      }
    } catch {}
  }

  return 720;
}

async function updateBnbPrice() {
  const p = await fetchBnbUsdPrice();
  if (p > 0) {
    bnbPriceUsd.value = p;
    if (depositAmount.value && !depositAmountUsd.value) {
      onBnbInput(depositAmount.value);
    }
  }
}

function formatDecimals(val: string, maxDecimals = 5): string {
  if (!val) return '';
  const clean = val.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const parts = clean.split('.');
  if (parts.length > 2) {
    return `${parts[0]}.${parts.slice(1).join('')}`.slice(0, parts[0].length + 1 + maxDecimals);
  }
  if (parts.length === 2) {
    return `${parts[0]}.${parts[1].slice(0, maxDecimals)}`;
  }
  return clean;
}

function onBnbInput(val: string | number | null) {
  const raw = val === null || val === undefined ? '' : String(val);
  const formatted = formatDecimals(raw, 5);
  depositAmount.value = formatted;

  if (!formatted || formatted === '.' || isNaN(Number(formatted)) || Number(formatted) <= 0) {
    depositAmountUsd.value = '';
    return;
  }

  if (bnbPriceUsd.value > 0) {
    const usd = Number(formatted) * bnbPriceUsd.value;
    const roundedUsd = usd >= 1 ? usd.toFixed(2) : parseFloat(usd.toFixed(5)).toString();
    depositAmountUsd.value = formatDecimals(roundedUsd, 5);
  }
}

function onUsdInput(val: string | number | null) {
  const raw = val === null || val === undefined ? '' : String(val);
  const formatted = formatDecimals(raw, 5);
  depositAmountUsd.value = formatted;

  if (!formatted || formatted === '.' || isNaN(Number(formatted)) || Number(formatted) <= 0) {
    depositAmount.value = '';
    return;
  }

  if (bnbPriceUsd.value > 0) {
    const bnb = Number(formatted) / bnbPriceUsd.value;
    const bnbStr = parseFloat(bnb.toFixed(5)).toString();
    depositAmount.value = formatDecimals(bnbStr, 5);
  }
}

watch(showDeposit, (isOpen) => {
  if (isOpen) {
    void updateBnbPrice();
    if (!depositAmount.value) {
      depositAmount.value = '0.005';
    }
    onBnbInput(depositAmount.value);
  }
});

const dots = Array.from({ length: 40 }, (_, index) => ({ id: `star-${index}`, size: ['star-small', 'star-medium', 'star-large'][index % 3], style: { top: `${(index * 37) % 94}%`, left: `${(index * 61) % 98}%` } }));
const glows = [{ id: 'glow-a', style: { top: '12%', left: '9%', width: '15rem', height: '15rem' } }, { id: 'glow-b', style: { top: '31%', right: '2%', width: '19rem', height: '19rem', animationDelay: '-5s' } }];
const backgroundCoins = [{ id: 'coin-a', variant: 'coin-a', style: { '--coin-rotate': '18deg', '--coin-delay': '-1s' } }, { id: 'coin-b', variant: 'coin-b', style: { '--coin-rotate': '-20deg', '--coin-delay': '-4s' } }, { id: 'coin-c', variant: 'coin-c', style: { '--coin-rotate': '132deg', '--coin-delay': '-2s' } }, { id: 'coin-d', variant: 'coin-d', style: { '--coin-rotate': '208deg', '--coin-delay': '-6s' } }];
const walletBadgeLabel = computed(() => connected.value ? providerName.value?.toUpperCase() || 'CONNECTED' : 'No wallet');
const hours = computed(() => String(Math.floor(nearestTimeLeft.value / 3600000)).padStart(2, '0'));
const minutes = computed(() => String(Math.floor((nearestTimeLeft.value % 3600000) / 60000)).padStart(2, '0'));
const seconds = computed(() => String(Math.floor((nearestTimeLeft.value % 60000) / 1000)).padStart(2, '0'));
async function handleConnect() { try { await connect('MetaMask'); showWalletDialog.value = false; } catch { /* The composable exposes the wallet error. */ } }
async function handleToggleAutoBuy(val: boolean) {
  if (!connected.value) {
    showWalletDialog.value = true;
    return;
  }
  try {
    await toggleAutoBuy(val, autoBuyDraftPot.value);
    if (val) {
      const ticketPrice = BigInt(round.value?.ticketPriceWei ?? 0n);
      if (balance.value < ticketPrice) {
        Notify.create({
          type: 'warning',
          icon: 'mdi-alert-circle-outline',
          position: 'top',
          timeout: 7000,
          progress: true,
          classes: 'moonpot-notify moonpot-notify--warning',
          message: 'Auto Buy Activated (Low Balance)',
          caption: `Auto Buy is active onchain, but your MoonPot balance is ${balanceDisplay.value}. Please top up before the round ends so your ticket can be bought!`,
          actions: [{ label: 'Top up', color: 'secondary', noCaps: true, handler: () => { showDeposit.value = true; } }]
        });
      } else {
        Notify.create({
          type: 'positive',
          icon: 'mdi-check-decagram',
          position: 'top',
          timeout: 6000,
          progress: true,
          classes: 'moonpot-notify',
          message: 'Auto Buy Activated (100% Offline)',
          caption: `Your subscription for ${autoBuyPotName.value} is registered onchain. The Keeper daemon will automatically buy 1 ticket each round while your balance lasts — even when you are offline!`
        });
      }
    } else {
      Notify.create({
        type: 'info',
        icon: 'mdi-close-circle-outline',
        position: 'top',
        timeout: 3000,
        classes: 'moonpot-notify',
        message: 'Auto Buy Deactivated'
      });
    }
  } catch (err: any) {
    Notify.create({
      type: 'negative',
      icon: 'mdi-alert-circle',
      position: 'top',
      timeout: 5000,
      classes: 'moonpot-notify',
      message: 'Failed to update Auto Buy',
      caption: err?.shortMessage || err?.message || 'Transaction was rejected or cancelled.'
    });
  }
}
async function handleDeposit() {
  const amount = depositAmount.value.trim();
  if (!amount || Number(amount) <= 0) return;
  try {
    await deposit(amount);
    showDeposit.value = false;
    depositAmount.value = '';
    depositAmountUsd.value = '';
    Notify.create({
      type: 'positive',
      icon: 'mdi-check-decagram',
      position: 'top',
      timeout: 8000,
      progress: true,
      classes: 'moonpot-notify moonpot-notify--success-deposit',
      message: 'Balance Topped Up Successfully! 🎉',
      caption: `+${amount} BNB has been credited. You now have ${balanceDisplay.value} available to buy tickets and enter the jackpot!`,
      actions: [
        {
          label: 'Buy tickets now',
          noCaps: true,
          handler: () => {
            scrollToTickets();
          }
        }
      ]
    });
  } catch {
    /* The composable keeps the dialog open and exposes the wallet error. */
  }
}

function openWithdrawDialog() {
  const bnbFloat = Number(balance.value) / 1e18;
  withdrawAmount.value = bnbFloat > 0 ? parseFloat(bnbFloat.toFixed(5)).toString() : '';
  showWithdraw.value = true;
}

function setMaxWithdraw() {
  const bnbFloat = Number(balance.value) / 1e18;
  withdrawAmount.value = bnbFloat > 0 ? parseFloat(bnbFloat.toFixed(5)).toString() : '0';
}

async function handleWithdraw() {
  const amount = withdrawAmount.value.trim();
  if (!amount || Number(amount) <= 0) return;
  try {
    await withdraw(amount);
    showWithdraw.value = false;
    withdrawAmount.value = '';
    Notify.create({
      type: 'positive',
      icon: 'mdi-check-decagram',
      position: 'top',
      timeout: 8000,
      progress: true,
      classes: 'moonpot-notify moonpot-notify--success-deposit',
      message: 'Withdrawal Successful! 🎉',
      caption: `${amount} BNB has been transferred back to your connected MetaMask wallet.`
    });
  } catch {
    /* The composable keeps dialog open and exposes wallet error */
  }
}
async function handleBuyTickets() {
  if (!connected.value) { showWalletDialog.value = true; return; }
  // Only pots that are still accepting entries take part in this purchase.
  const targets = buyPots.value.filter((id) => pots.value[id]?.active);
  if (targets.length === 0) {
    Notify.create({
      type: 'warning',
      icon: 'mdi-clock-alert-outline',
      position: 'top',
      timeout: 5000,
      classes: 'moonpot-notify moonpot-notify--warning',
      message: 'Rounds not accepting entries',
      caption: 'The chosen pots are not accepting entries right now. Please wait for the next rounds.'
    });
    return;
  }
  const count = Math.max(1, Number(ticketCount.value) || 1);
  const price = BigInt(round.value?.ticketPriceWei ?? 0n);
  const required = BigInt(count) * price * BigInt(targets.length);
  if (balance.value < required) {
    Notify.create({
      type: 'warning',
      icon: 'mdi-alert-circle-outline',
      position: 'top',
      timeout: 6000,
      progress: true,
      classes: 'moonpot-notify moonpot-notify--warning',
      message: 'Insufficient MoonPot balance',
      caption: `You need ${formatBnb(required)} to buy ${count} ticket${count > 1 ? 's' : ''} in ${targets.length} pot${targets.length > 1 ? 's' : ''}. Current balance: ${balanceDisplay.value}.`,
      actions: [
        {
          label: 'Top up',
          color: 'secondary',
          noCaps: true,
          handler: () => { showDeposit.value = true; }
        }
      ]
    });
    return;
  }
  try {
    // One onchain transaction per pot, executed in order.
    for (const potId of targets) {
      await buyTickets(count, potId);
    }
    const names = targets.map((id) => POTS[id]?.name ?? '').join(', ');
    Notify.create({
      type: 'positive',
      icon: 'mdi-ticket-confirmation-outline',
      position: 'top',
      timeout: 5000,
      progress: true,
      classes: 'moonpot-notify',
      message: 'Tickets purchased successfully!',
      caption: `You bought ${count} ticket${count > 1 ? 's' : ''} in ${names}.`
    });
  } catch {
    /* The composable exposes the error */
  }
}
function scrollToTickets() {
  if (!connected.value) { showWalletDialog.value = true; return; }
  ticketEntry.value?.$el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
}
let refreshTimer: number | undefined;
let priceTimer: number | undefined;
onMounted(() => {
  void refresh();
  void updateBnbPrice();
  refreshTimer = window.setInterval(() => void refresh(), 15000);
  priceTimer = window.setInterval(() => void updateBnbPrice(), PRICE_CACHE_TTL);
});
onBeforeUnmount(() => {
  if (refreshTimer) window.clearInterval(refreshTimer);
  if (priceTimer) window.clearInterval(priceTimer);
});
</script>
