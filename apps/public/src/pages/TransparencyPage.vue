<template>
  <q-layout class="moonpot-page">
    <q-header class="moon-header text-white">
      <q-toolbar class="moon-toolbar">
        <q-btn flat round icon="mdi-arrow-left" aria-label="Back to MoonPot" to="/" />
        <q-toolbar-title class="history-toolbar-title">Transparency & Fairness</q-toolbar-title>
        <q-chip v-if="connected" dense square class="wallet-badge"><q-icon name="mdi-check-decagram" size="17px" />{{ providerName?.toUpperCase() }}</q-chip>
      </q-toolbar>
    </q-header>

    <q-page-container><q-page class="moon-content">
      <div class="content-shell"><main class="history-column">
        <section class="history-hero-stage">
          <div class="hero-kicker">100% Onchain & Provably Fair</div>
          <h1 class="history-title">Transparency</h1>
          <p class="history-intro">MoonPot operates entirely on open, immutable smart contracts on BNB Smart Chain. No hidden algorithms, no admin interventions in draws.</p>
          <div class="history-actions">
            <q-btn class="jackpot-btn" unelevated icon="mdi-ticket-confirmation-outline" label="Play Now" to="/" />
            <q-btn class="history-refresh-btn" outline icon="mdi-open-in-new" label="BscScan Contract" @click="openContractExplorer" />
          </div>
        </section>

        <!-- Core Fairness Pillars -->
        <div class="transparency-grid q-mt-lg">
          <q-card flat class="surface transparency-card">
            <div class="transparency-card__icon"><q-icon name="mdi-shield-lock-outline" size="2rem" /></div>
            <div class="transparency-card__title">Non-Custodial Vault</div>
            <p class="transparency-card__desc">Your deposited BNB is held directly in the MoonPotCore smart contract. You can deposit, purchase round tickets, or withdraw available funds at any time with zero gatekeeping.</p>
          </q-card>

          <q-card flat class="surface transparency-card">
            <div class="transparency-card__icon"><q-icon name="mdi-dice-5-outline" size="2rem" /></div>
            <div class="transparency-card__title">Multi-Source On-Chain Entropy</div>
            <p class="transparency-card__desc">Winning tickets are drawn using cryptographic onchain entropy combining BSC hardware validator randomness (<code>prevrandao</code>), prior blockhash, and cumulative buyer salt.</p>
          </q-card>

          <q-card flat class="surface transparency-card">
            <div class="transparency-card__icon"><q-icon name="mdi-trophy-variant-outline" size="2rem" /></div>
            <div class="transparency-card__title">Automatic 80% Payout</div>
            <p class="transparency-card__desc">80% of every round's total prize pool is transferred directly in native BNB to the winner in the fulfillment transaction. 20% is credited to the protocol treasury.</p>
          </q-card>

          <q-card flat class="surface transparency-card">
            <div class="transparency-card__icon"><q-icon name="mdi-code-braces" size="2rem" /></div>
            <div class="transparency-card__title">Zero Stored Secrets</div>
            <p class="transparency-card__desc">There are no private backends or central servers deciding outcomes. Anyone can query any round, verify participants, or trigger drawings when time expires.</p>
          </q-card>
        </div>

        <!-- Verified Onchain Architecture Parameters -->
        <q-card flat class="surface history-panel q-mt-lg">
          <div class="panel-heading q-mb-md">
            <q-icon name="mdi-cube-outline" />
            <div>
              <div class="panel-title">Onchain Architecture & Verified Contracts</div>
              <p>Live parameters directly queried from {{ chainLabel }}</p>
            </div>
          </div>

          <div class="contract-specs-list">
            <div class="contract-spec-item">
              <div class="contract-spec-item__meta">
                <span class="spec-label">Smart Contract (MoonPotCore)</span>
                <span class="spec-value">{{ contractAddress }}</span>
              </div>
              <div class="contract-spec-item__actions">
                <q-btn flat dense icon="mdi-content-copy" color="amber" label="Copy" @click="copyText(contractAddress)" />
                <q-btn flat dense icon="mdi-open-in-new" color="amber" label="Explorer" @click="openContractExplorer" />
              </div>
            </div>

            <div class="contract-spec-item">
              <div class="contract-spec-item__meta">
                <span class="spec-label">Randomness Engine</span>
                <span class="spec-value">Provably Fair Multi-Source On-Chain Entropy (prevrandao + blockhash + cumulative buyer salt)</span>
              </div>
            </div>

            <div class="contract-spec-item">
              <div class="contract-spec-item__meta">
                <span class="spec-label">Settlement Latency</span>
                <span class="spec-value">1 Block (~3 Seconds) · Atomic Single-Transaction Settlement</span>
              </div>
            </div>

            <div class="contract-spec-item">
              <div class="contract-spec-item__meta">
                <span class="spec-label">Network / Chain ID</span>
                <span class="spec-value">{{ chainLabel }} (ID: {{ chainId }})</span>
              </div>
            </div>

            <div class="contract-spec-item">
              <div class="contract-spec-item__meta">
                <span class="spec-label">Prize Distribution Policy</span>
                <span class="spec-value">80% Winner Prize Pool / 20% Platform Protocol Fee</span>
              </div>
            </div>
          </div>
        </q-card>

        <!-- How Winner Selection Works Step-by-Step -->
        <q-card flat class="surface history-panel q-mt-lg q-mb-xl">
          <div class="panel-heading q-mb-md">
            <q-icon name="mdi-sync" />
            <div>
              <div class="panel-title">How a Round is Drawn (Step-by-Step)</div>
              <p>Cryptographic lifecycle of every MoonPot lottery round</p>
            </div>
          </div>

          <div class="flow-steps">
            <div class="flow-step">
              <div class="flow-step__number">1</div>
              <div class="flow-step__content">
                <strong>Ticket Allocation & Entropy Accumulation</strong>
                <p>When you buy tickets in an active round, your wallet is assigned sequential ticket ranges. In addition, each purchase mixes buyer address, timestamp, and block randomness into the unforgeable round entropy seed.</p>
              </div>
            </div>

            <div class="flow-step">
              <div class="flow-step__number">2</div>
              <div class="flow-step__content">
                <strong>Timer Expiry & Instant Draw</strong>
                <p>When the round duration expires, anyone or the autonomous keeper daemon triggers <code>drawCurrentRound()</code>. The smart contract calculates the winning ticket in the exact same transaction in 3 seconds.</p>
              </div>
            </div>

            <div class="flow-step">
              <div class="flow-step__number">3</div>
              <div class="flow-step__content">
                <strong>Provably Fair Cryptographic Resolution</strong>
                <p>The contract computes <code>keccak256(prevrandao, blockhash, timestamp, totalTickets, roundEntropy)</code> to select the winning ticket number proportionally across all entries.</p>
              </div>
            </div>

            <div class="flow-step">
              <div class="flow-step__number">4</div>
              <div class="flow-step__content">
                <strong>Direct Payout & Immediate Next Round</strong>
                <p>80% of the prize pool is transferred directly in native BNB to the winner's wallet. The round is finalized, and the next round is initialized immediately onchain.</p>
              </div>
            </div>
          </div>
        </q-card>
      </main></div>
    </q-page></q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Notify } from 'quasar';
import { explorerAddressUrl } from '@moonpot-bnb/shared';
import { useMoonpot } from '../composables/useMoonpot';

const { connected, providerName, chainId, chainLabel } = useMoonpot();
const contractAddress = (import.meta.env.VITE_MOONPOT_CORE_ADDRESS as string) || '0x1ba0aDe55e03dff9A5ACe10Be014Aa7Cda6e833B';

const isMainnet = computed(() => chainId === 56);
const vrfCoordinatorAddress = computed(() => isMainnet.value ? '0xd691f04bc0c9a24edb78af9e005cf85768f694c9' : '0xDA3b641D438362C440Ac5458c57e00a712b66700');
const vrfSubscriptionId = computed(() => isMainnet.value ? '100392187828671455824845431563616165072247690055143513680433095271659352893309' : '89001630100781921758823919609287566195570051919607384991120959884702990860771');

function copyText(text?: string) {
  if (!text) return;
  navigator.clipboard?.writeText(text);
  Notify.create({
    type: 'positive',
    icon: 'mdi-check-circle-outline',
    position: 'top',
    timeout: 3000,
    classes: 'moonpot-notify',
    message: 'Address copied to clipboard!'
  });
}

function openContractExplorer() {
  openAddress(contractAddress);
}

function openAddress(address: string) {
  window.open(explorerAddressUrl(chainId, address), '_blank', 'noopener,noreferrer');
}

function openVrfDashboard() {
  const url = isMainnet.value ? 'https://vrf.chain.link/bsc' : 'https://vrf.chain.link/bnb-chain-testnet';
  window.open(url, '_blank', 'noopener,noreferrer');
}
</script>
