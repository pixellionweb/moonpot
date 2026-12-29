<template>
  <q-layout class="moonpot-page">
    <q-header class="moon-header text-white">
      <q-toolbar class="moon-toolbar">
        <q-btn flat round icon="mdi-arrow-left" aria-label="Back to MoonPot" to="/" />
        <q-toolbar-title class="history-toolbar-title">MoonPot activity</q-toolbar-title>
        <q-chip v-if="connected" dense square class="wallet-badge"><q-icon name="mdi-check-decagram" size="17px" />{{ providerName?.toUpperCase() }}</q-chip>
      </q-toolbar>
    </q-header>

    <q-page-container><q-page class="moon-content">
      <div class="content-shell"><main class="history-column">
        <section class="history-hero-stage">
          <div class="hero-kicker">Your onchain record</div>
          <h1 class="history-title">Activity history</h1>
          <p class="history-intro">Review every MoonPot balance top up, ticket purchase, withdrawal, and prize paid to this wallet.</p>
          <div class="history-wallet-line">
            <q-chip v-if="connected" class="history-wallet-chip" icon="mdi-wallet-outline">{{ addressLabel }}</q-chip>
            <span class="history-wallet-principal">{{ connected ? 'Events are read directly from the MoonPot smart contract.' : 'Connect the wallet you used with MoonPot to load its events.' }}</span>
          </div>
          <div class="history-actions">
            <q-btn v-if="!connected" class="jackpot-btn" unelevated icon="mdi-wallet-plus-outline" label="Connect MetaMask" :loading="connecting" @click="connectWallet" />
            <q-btn v-else class="history-refresh-btn" outline icon="mdi-refresh" label="Refresh activity" :loading="loading" @click="loadActivity" />
          </div>
        </section>

        <div v-if="connected" class="history-summary">
          <div class="history-summary__item"><span>Top ups</span><strong>{{ formatBnb(totalDeposits) }}</strong></div>
          <div class="history-summary__item"><span>Ticket entries</span><strong>{{ formatBnb(totalPurchases) }}</strong></div>
          <div class="history-summary__item"><span>Prizes won</span><strong>{{ formatBnb(totalPrizes) }}</strong></div>
        </div>

        <q-card flat class="surface history-panel q-mt-lg">
          <div class="panel-heading q-mb-md">
            <q-icon name="mdi-history" />
            <div><div class="panel-title">Account activity</div><p>{{ connected ? `${activity.length} onchain event${activity.length === 1 ? '' : 's'} found${maxPages > 1 ? ` · Page ${page} of ${maxPages}` : ''}` : 'No wallet connected' }}</p></div>
          </div>
          <div v-if="!connected" class="history-empty"><div class="history-empty__inner"><q-icon name="mdi-wallet-plus-outline" size="2.5rem" class="history-empty__icon" /><strong class="history-empty__title">Connect your wallet to view activity.</strong><span class="history-empty__text">MoonPot only reads events that belong to the connected wallet.</span></div></div>
          <div v-else-if="loading" class="history-empty"><div class="history-empty__inner"><q-spinner-orbit color="amber" size="2.5rem" /><span class="history-empty__text q-mt-sm">Loading verified contract events…</span></div></div>
          <div v-else-if="loadError" class="history-empty"><div class="history-empty__inner"><q-icon name="mdi-alert-circle-outline" size="2.5rem" class="text-warning history-empty__icon" /><strong class="history-empty__title">Activity could not be loaded.</strong><span class="history-empty__text">{{ loadError }}</span><q-btn flat no-caps color="amber" class="q-mt-sm" label="Try again" @click="loadActivity" /></div></div>
          <div v-else-if="!activity.length" class="history-empty"><div class="history-empty__inner"><q-icon name="mdi-text-box-search-outline" size="2.5rem" class="history-empty__icon" /><strong class="history-empty__title">No MoonPot events found yet.</strong><span class="history-empty__text">When you top up, buy tickets, withdraw, or win a round, it will appear here.</span></div></div>
          <div v-else class="history-table history-table--payments">
            <div class="history-table__head"><span>Activity</span><span>Date</span><span>Time</span><span>Round</span><span>Amount</span><span>Transaction</span></div>
            <div v-for="item in pagedActivity" :key="item.id" role="link" tabindex="0" :class="['history-row', 'history-row--clickable', { 'history-row--win': item.kind === 'prize' }]" @click="openExplorer(item.transactionHash)" @keydown.enter="openExplorer(item.transactionHash)">
              <span class="history-table__cell history-table__date"><q-icon :name="activityIcon(item.kind)" /><strong>{{ activityTitle(item.kind) }}</strong></span>
              <span class="history-table__cell history-table__date"><q-icon name="mdi-calendar-blank-outline" /><strong>{{ dateLabel(item.createdAt) }}</strong></span>
              <span class="history-table__cell history-table__time"><q-icon name="mdi-clock-outline" /><strong>{{ timeLabel(item.createdAt) }}</strong></span>
              <span class="history-table__cell history-table__round"><q-icon v-if="item.roundId" name="mdi-ticket-confirmation-outline" /><strong>{{ item.roundId ? `#${item.roundId}` : '—' }}</strong><q-chip v-if="item.potId !== undefined" dense square class="q-ml-xs">{{ potName(item.potId) }}</q-chip></span>
              <span class="history-table__cell history-table__amount"><q-icon :name="item.kind === 'withdrawal' || item.kind === 'purchase' ? 'mdi-minus' : 'mdi-plus'" /><strong>{{ amountLabel(item) }}</strong></span>
              <span class="history-table__result"><q-chip dense :class="['history-result-chip', resultClass(item.kind)]">{{ item.transactionHash ? 'View' : 'Confirmed' }}</q-chip></span>
            </div>
          </div>
          <div v-if="maxPages > 1" class="history-pagination">
            <q-pagination
              v-model="page"
              :max="maxPages"
              :max-pages="7"
              direction-links
              boundary-links
              icon-prev="mdi-chevron-left"
              icon-next="mdi-chevron-right"
              icon-first="mdi-page-first"
              icon-last="mdi-page-last"
              color="amber"
              active-color="amber"
              active-text-color="dark"
            />
          </div>
        </q-card>
      </main></div>
    </q-page></q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { explorerUrl, potShortLabel } from '@moonpot-bnb/shared';
import { useMoonpot, type WalletActivity } from '../composables/useMoonpot';

const { connected, providerName, addressLabel, chainId, connect, fetchWalletActivity, formatBnb } = useMoonpot();
const activity = ref<WalletActivity[]>([]);
const loading = ref(false);
const connecting = ref(false);
const loadError = ref<string | null>(null);
const pageSize = 30;
const page = ref(1);
const maxPages = computed(() => Math.max(1, Math.ceil(activity.value.length / pageSize)));
const pagedActivity = computed(() => {
  const start = (page.value - 1) * pageSize;
  return activity.value.slice(start, start + pageSize);
});
const totalDeposits = computed(() => activity.value.filter((item) => item.kind === 'deposit').reduce((total, item) => total + item.amountWei, 0n));
const totalPurchases = computed(() => activity.value.filter((item) => item.kind === 'purchase').reduce((total, item) => total + item.amountWei, 0n));
const totalPrizes = computed(() => activity.value.filter((item) => item.kind === 'prize').reduce((total, item) => total + item.amountWei, 0n));

async function loadActivity() {
  if (!connected.value) return;
  loading.value = true; loadError.value = null;
  try {
    activity.value = await fetchWalletActivity();
    if (page.value > maxPages.value) page.value = 1;
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : 'Unable to read MoonPot events.';
  } finally {
    loading.value = false;
  }
}
async function connectWallet() {
  connecting.value = true;
  try { await connect('MetaMask'); await loadActivity(); } catch (error) { loadError.value = error instanceof Error ? error.message : 'Wallet connection was not completed.'; } finally { connecting.value = false; }
}
function dateLabel(value: Date) { return new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' }).format(value); }
function timeLabel(value: Date) { return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(value); }
function activityIcon(kind: WalletActivity['kind']) { return ({ deposit: 'mdi-arrow-down-circle-outline', purchase: 'mdi-ticket-confirmation-outline', withdrawal: 'mdi-arrow-up-circle-outline', prize: 'mdi-trophy-outline' })[kind]; }
function activityTitle(kind: WalletActivity['kind']) { return ({ deposit: 'Top up', purchase: 'Tickets', withdrawal: 'Withdrawal', prize: 'Prize' })[kind]; }
function resultClass(kind: WalletActivity['kind']) { return `history-result-chip-${kind === 'prize' ? 'positive' : kind === 'deposit' ? 'info' : kind === 'purchase' ? 'warning' : 'neutral'}`; }
function amountLabel(item: WalletActivity) { const sign = item.kind === 'purchase' || item.kind === 'withdrawal' ? '−' : '+'; const suffix = item.kind === 'purchase' && item.ticketCount ? ` x${item.ticketCount}` : ''; return `${sign}${formatBnb(item.amountWei)}${suffix}`; }
function openExplorer(hash?: string) { if (hash) window.open(explorerUrl(chainId, hash), '_blank', 'noopener,noreferrer'); }
function potName(potId: bigint) { return potShortLabel(potId); }
onMounted(() => { void loadActivity(); });
</script>
