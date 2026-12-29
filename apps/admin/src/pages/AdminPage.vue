<template>
  <q-layout class="admin-page">
    <!-- Admin Header (Only shown when authenticated) -->
    <q-header v-if="connected && isAuthorizedAdmin" class="admin-header text-white">
      <q-toolbar class="admin-toolbar">
        <div class="admin-brand">
          <img :src="logo" alt="MoonPot" class="brand-logo" />
          <span>MoonPot <small style="color: var(--moon-yellow); font-size: 0.85rem; font-weight: 800;">ADMIN</small></span>
        </div>

        <q-space />

        <div class="row items-center q-gutter-sm">
          <q-chip dense square class="wallet-badge" :color="isOwner ? 'amber' : 'grey-8'" text-color="dark">
            <q-icon :name="isOwner ? 'mdi-shield-crown' : 'mdi-shield-check'" size="16px" />
            {{ addressLabel }} ({{ isOwner ? 'OWNER' : 'ADMIN' }})
          </q-chip>
          <q-btn flat dense round icon="mdi-refresh" :loading="loading" @click="refresh" aria-label="Refresh onchain data" />
          <q-btn flat dense round icon="mdi-logout" @click="disconnect" aria-label="Disconnect" />
        </div>
      </q-toolbar>
    </q-header>

    <q-page-container>
      <!-- STATE 1: LOGIN PAGE (NOT CONNECTED OR ACCESS DENIED) -->
      <div v-if="!connected || !isAuthorizedAdmin" class="admin-login-page">
        <div class="admin-login-shell">
          <q-card flat class="surface access-card text-center">
            <div class="q-mb-md">
              <img :src="logo" alt="MoonPot" style="width: 80px; height: 80px;" />
            </div>
            <div class="login-intro">
              <div class="login-title">Admin Console</div>
              <p class="login-copy">Connect your MetaMask administrator wallet to manage the BNB Smart Chain MoonPot lottery parameters, rounds, and treasury.</p>
            </div>

            <div class="q-my-lg row justify-center">
              <q-btn
                class="jackpot-btn admin-login-btn"
                unelevated
                size="lg"
                icon="mdi-wallet-plus-outline"
                label="Connect Wallet"
                :loading="loading"
                @click="handleConnect"
              />
            </div>

            <div class="text-caption text-grey-5">
              Access is restricted to whitelisted administrator addresses on BNB Smart Chain.
            </div>
          </q-card>
        </div>
      </div>

      <!-- STATE 2: AUTHORIZED ADMIN DASHBOARD -->
      <q-page v-else class="admin-content">
        <!-- Combined totals across all three pots -->
        <q-card flat class="surface q-mb-lg">
          <q-card-section class="row items-center q-gutter-md">
            <q-icon name="mdi-finance" color="amber" size="1.6rem" />
            <div class="text-subtitle1 text-weight-bolder">All pots combined: <span class="text-amber">{{ totalPrizeAll }}</span></div>
            <q-separator vertical inset />
            <div class="text-grey-4">{{ totalTicketsAll }} tickets · {{ totalEntrantsAll }} entrants</div>
            <q-separator vertical inset />
            <div class="text-grey-4">Auto Buy: <strong class="text-white">{{ autoBuyTotal }}</strong> wallets
              <span class="text-caption">(Rapid {{ autoBuyBreakdown[0] }} · Hourly {{ autoBuyBreakdown[1] }} · Daily {{ autoBuyBreakdown[2] }})</span>
            </div>
          </q-card-section>
        </q-card>

        <!-- Live Pots Overview: all three parallel rounds at a glance -->
        <div class="row q-col-gutter-md q-mb-lg">
          <div v-for="pot in pots" :key="pot.potId" class="col-12 col-sm-6 col-md-4">
            <q-card
              flat
              class="surface summary-card pot-overview-card"
              :class="{ 'pot-overview-card--active': pot.potId === selectedPotId }"
              @click="selectPot(pot.potId)"
            >
              <div class="metric-label"><q-icon name="mdi-timer-outline" /> {{ POTS[pot.potId].name }} · {{ POTS[pot.potId].cadence }}</div>
              <div class="metric-value">Round #{{ pot.roundId.toString() }} · <span class="text-amber">{{ formatBnb(pot.round?.prizePoolWei ?? 0n) }}</span></div>
              <div class="text-caption text-grey-4 q-mt-xs">{{ pot.round?.totalTickets ?? 0 }} tickets · {{ pot.round?.entrantCount ?? 0 }} entrants · {{ Math.round(pot.duration / 60) }} min rounds · Auto Buy {{ autoBuyBreakdown[pot.potId] }} wallets</div>
              <div class="row items-center justify-between q-mt-sm">
                <q-chip dense :color="potStatusColor(pot)" text-color="dark" class="text-weight-bolder">{{ potStatusLabel(pot) }}</q-chip>
                <span class="text-caption text-grey-4">{{ potCountdown(pot) }}</span>
              </div>
            </q-card>
          </div>
        </div>

        <!-- Top Overview Metric Cards (selected pot detail) -->
        <div class="row q-col-gutter-md q-mb-lg">
          <!-- Round & Status -->
          <div class="col-12 col-sm-6 col-md-3">
            <q-card flat class="surface summary-card">
              <div class="metric-label"><q-icon name="mdi-ticket" /> Current Round ({{ potLabel(selectedPotId) }})</div>
              <div class="metric-value">#{{ round?.id ?? '-' }}</div>
              <div class="row items-center justify-between q-mt-sm">
                <q-chip dense :color="statusChipColor" text-color="dark" class="text-weight-bolder">{{ statusLabel }}</q-chip>
                <span class="text-caption text-grey-4">{{ formattedTimeLeft }}</span>
              </div>
            </q-card>
          </div>

          <!-- Prize Pool -->
          <div class="col-12 col-sm-6 col-md-3">
            <q-card flat class="surface summary-card">
              <div class="metric-label"><q-icon name="mdi-trophy-outline" /> Prize Pool</div>
              <div class="metric-value text-amber">{{ potDisplay }}</div>
              <div class="text-caption text-grey-4 q-mt-sm">{{ round?.totalTickets ?? 0 }} total tickets · {{ round?.entrantCount ?? 0 }} entrants</div>
            </q-card>
          </div>

          <!-- Treasury Fee Balance -->
          <div class="col-12 col-sm-6 col-md-3">
            <q-card flat class="surface summary-card">
              <div class="metric-label"><q-icon name="mdi-cash-multiple" /> Treasury Fees</div>
              <div class="metric-value text-positive">{{ treasuryBalanceDisplay }}</div>
              <div class="row items-center justify-between q-mt-sm">
                <span class="text-caption text-grey-4">Platform Fee: {{ platformFeePct }}%</span>
                <q-btn v-if="treasuryBalance > 0n && isOwner" dense flat size="sm" color="amber" label="Withdraw" @click="showWithdrawModal = true" />
              </div>
            </q-card>
          </div>

          <!-- Contract Status -->
          <div class="col-12 col-sm-6 col-md-3">
            <q-card flat class="surface summary-card">
              <div class="metric-label"><q-icon name="mdi-cube-outline" /> Contract State</div>
              <div class="metric-value">{{ paused ? 'PAUSED' : 'ACTIVE' }}</div>
              <div class="row items-center justify-between q-mt-sm">
                <span class="text-caption text-grey-4">Ticket: {{ defaultTicketPriceDisplay }}</span>
                <q-btn v-if="isOwner" dense flat size="sm" :color="paused ? 'positive' : 'warning'" :label="paused ? 'Unpause' : 'Pause'" @click="handleTogglePause" />
              </div>
            </q-card>
          </div>
        </div>

        <!-- Navigation Tabs -->
        <q-card flat class="surface q-mb-lg">
          <q-tabs v-model="tab" dense align="left" active-color="amber" indicator-color="amber" class="text-grey-4" inline-label>
            <q-tab name="parameters" icon="mdi-tune-variant" label="Live Settings" />
            <q-tab name="controls" icon="mdi-gamepad-variant-outline" label="Round Actions" />
            <q-tab name="participants" icon="mdi-account-group-outline" :label="`Entrants (${participants.length})`" />
            <q-tab name="history" icon="mdi-history" :label="`Draw History (${drawHistory.length})`" />
            <q-tab name="treasury" icon="mdi-bank-transfer" label="Treasury Log" />
          </q-tabs>
        </q-card>

        <!-- TAB 1: LIVE SETTINGS -->
        <div v-show="tab === 'parameters'">
          <div class="row q-col-gutter-lg">
            <!-- Ticket Price Card -->
            <div class="col-12 col-md-6">
              <q-card flat class="surface admin-card">
                <div class="panel-title"><q-icon name="mdi-tag-outline" /> Ticket Price Setting</div>
                <p class="text-grey-4">Set the base ticket price in BNB. If the current round has 0 tickets, the change applies immediately.</p>
                <div class="row q-col-gutter-sm items-start">
                  <div class="col-12 col-sm-8">
                    <q-input v-model="formTicketPrice" dark outlined label="Ticket Price (BNB)" hint="e.g. 0.001, 0.005, 0.01" />
                  </div>
                  <div class="col-12 col-sm-4">
                    <q-btn class="jackpot-btn full-width admin-action-btn" unelevated label="Save Price" :loading="actionLoading" :disable="!isOwner" @click="handleSaveTicketPrice" />
                  </div>
                </div>
                <div class="q-mt-sm text-caption text-amber">Current onchain price: {{ defaultTicketPriceDisplay }}</div>
              </q-card>
            </div>

            <!-- Pot Durations Card (minutes per pot type) -->
            <div class="col-12 col-md-6">
              <q-card flat class="surface admin-card">
                <div class="panel-title"><q-icon name="mdi-timer-outline" /> Pot Durations</div>
                <p class="text-grey-4">Configure each pot duration in minutes. Applied onchain in seconds. Takes effect on rounds with 0 tickets.</p>
                <div v-for="pot in POTS" :key="pot.id" class="row q-col-gutter-sm items-start q-mb-sm">
                  <div class="col-12 col-sm-7">
                    <q-input v-model.number="formDurationMinutes[pot.id]" dark outlined type="number" min="1" :label="`${pot.name} (minutes)`" :hint="`e.g. ${pot.defaultMinutes}`" />
                  </div>
                  <div class="col-12 col-sm-5">
                    <q-btn class="jackpot-btn full-width admin-action-btn" unelevated :label="`Save ${pot.name}`" :loading="actionLoading" :disable="!isOwner" @click="handleSaveDuration(pot.id)" />
                  </div>
                </div>
                <div class="q-mt-sm text-caption text-amber">Onchain durations: {{ pots.map((p) => `${POTS[p.potId].name} ${Math.round(p.duration / 60)} min`).join(' · ') }}</div>
              </q-card>
            </div>

            <!-- Platform Fee Card -->
            <div class="col-12 col-md-6">
              <q-card flat class="surface admin-card">
                <div class="panel-title"><q-icon name="mdi-percent-outline" /> Platform Fee Percentage</div>
                <p class="text-grey-4">Platform fee percentage taken from the prize pool upon round settlement (0% to 30%).</p>
                <div class="row q-col-gutter-sm items-start">
                  <div class="col-12 col-sm-8">
                    <q-input v-model.number="formFeePct" dark outlined type="number" min="0" max="30" step="0.5" label="Fee (%)" suffix="%" hint="e.g. 20 for 20%, 10 for 10%, 5 for 5%" />
                  </div>
                  <div class="col-12 col-sm-4">
                    <q-btn class="jackpot-btn full-width admin-action-btn" unelevated label="Save Fee" :loading="actionLoading" :disable="!isOwner" @click="handleSaveFee" />
                  </div>
                </div>
                <div class="q-mt-sm text-caption text-amber">Current onchain fee: {{ platformFeePct }}%</div>
              </q-card>
            </div>

            <!-- Treasury Address Card -->
            <div class="col-12 col-md-6">
              <q-card flat class="surface admin-card">
                <div class="panel-title"><q-icon name="mdi-wallet-travel" /> Treasury Recipient Wallet</div>
                <p class="text-grey-4">Destination wallet address where platform fees can be withdrawn.</p>
                <div class="row q-col-gutter-sm items-start">
                  <div class="col-12 col-sm-8">
                    <q-input v-model="formTreasury" dark outlined label="Treasury Address" hint="Destination 0x wallet address for fees" />
                  </div>
                  <div class="col-12 col-sm-4">
                    <q-btn class="jackpot-btn full-width admin-action-btn" unelevated label="Save Treasury" :loading="actionLoading" :disable="!isOwner" @click="handleSaveTreasury" />
                  </div>
                </div>
                <div class="q-mt-sm text-caption text-amber">Current onchain treasury: {{ treasury || 'Not set' }}</div>
              </q-card>
            </div>

            <!-- Autonomous Randomness Engine Card -->
            <div class="col-12">
              <q-card flat class="surface admin-card">
                <div class="panel-title"><q-icon name="mdi-shield-check" /> Autonomous Provably Fair Randomness Engine</div>
                <p class="text-grey-4">Multi-source onchain entropy combining BSC hardware validator randomness (<code>prevrandao</code>), prior blockhash, and cumulative buyer salt.</p>
                <div class="row q-col-gutter-md q-pt-sm">
                  <div class="col-12 col-sm-4">
                    <div class="text-caption text-grey-4">Randomness Engine</div>
                    <div class="text-subtitle1 text-weight-bold text-amber">Multi-Source On-Chain Entropy</div>
                  </div>
                  <div class="col-12 col-sm-4">
                    <div class="text-caption text-grey-4">Settlement Latency</div>
                    <div class="text-subtitle1 text-weight-bold text-positive">Instant (1 block · ~3s)</div>
                  </div>
                  <div class="col-12 col-sm-4">
                    <div class="text-caption text-grey-4">Third-Party Oracle Costs</div>
                    <div class="text-subtitle1 text-weight-bold text-positive">0 BNB / 0 LINK (Free)</div>
                  </div>
                </div>
              </q-card>
            </div>
          </div>
        </div>

        <!-- TAB 2: ROUND ACTIONS & EMERGENCY -->
        <div v-show="tab === 'controls'">
          <div class="row q-col-gutter-lg">
            <!-- Draw / Rollover Actions -->
            <div class="col-12 col-md-6">
              <q-card flat class="surface admin-card">
                <div class="panel-title"><q-icon name="mdi-dice-5-outline" /> Trigger Draw & Instant Settlement</div>
                <p class="text-grey-4">Pick a pot, then manually trigger the draw and settle the round at any moment, or let the autonomous keeper execute it upon timer expiration.</p>
                <div class="row q-gutter-sm q-mb-md">
                  <q-btn
                    v-for="pot in POTS"
                    :key="pot.id"
                    size="sm"
                    :unelevated="pot.id === selectedPotId"
                    :outline="pot.id !== selectedPotId"
                    color="amber"
                    :label="pot.name"
                    @click="selectPot(pot.id)"
                  />
                </div>
                <div class="q-gutter-sm">
                  <q-btn class="jackpot-btn" unelevated icon="mdi-dice-5-outline"
                    label="Draw & Settle Round Now"
                    :loading="actionLoading"
                    :disable="!isOwner || Number(round?.status) !== 0 || Number(round?.totalTickets ?? 0) === 0"
                    @click="handleDrawRound" />
                  <q-btn outline color="amber" icon="mdi-sync" label="Rollover If Empty"
                    :loading="actionLoading"
                    :disable="!isOwner || Number(round?.totalTickets ?? 0) > 0"
                    @click="handleRollover" />
                </div>
                <div class="q-mt-md text-caption text-grey-4">
                  Round Status: <strong>{{ statusLabel }}</strong> · Tickets: <strong>{{ round?.totalTickets ?? 0 }}</strong>
                  <span v-if="Number(round?.status) === 0 && Number(round?.totalTickets ?? 0) > 0" class="text-positive q-ml-sm">· ⚡ Admin Instant Draw Ready: Click to settle immediately!</span>
                  <span v-else-if="Number(round?.totalTickets ?? 0) === 0" class="text-grey-5 q-ml-sm">· (Requires at least 1 ticket to draw, or use Rollover)</span>
                </div>
              </q-card>
            </div>

            <!-- Emergency Round Cancellation -->
            <div class="col-12 col-md-6">
              <q-card flat class="surface admin-card" style="border-color: rgba(255, 100, 124, 0.45);">
                <div class="panel-title text-negative"><q-icon name="mdi-alert-octagon-outline" /> Emergency Round Refund</div>
                <p class="text-grey-4">Emergency cancel refunds 100% of tickets bought directly to user internal balances and resets the round.</p>
                <q-btn color="negative" unelevated icon="mdi-close-circle-outline" label="Emergency Cancel Round" :loading="actionLoading" :disable="!isOwner || Number(round?.status) !== 0" @click="showEmergencyModal = true" />
              </q-card>
            </div>
          </div>
        </div>

        <!-- TAB 3: CURRENT PARTICIPANTS -->
        <div v-show="tab === 'participants'">
          <q-card flat class="surface admin-card">
            <div class="panel-title"><q-icon name="mdi-account-group-outline" /> Current Round Participants ({{ potLabel(selectedPotId) }} #{{ currentRoundId }})</div>
            <p class="text-grey-4">All ticket buyers in the active {{ potLabel(selectedPotId) }} round #{{ currentRoundId }}. Winning probabilities are strictly proportional to ticket holdings.</p>
            <div class="row q-gutter-sm q-mb-md">
              <q-btn
                v-for="pot in POTS"
                :key="pot.id"
                size="sm"
                :unelevated="pot.id === selectedPotId"
                :outline="pot.id !== selectedPotId"
                color="amber"
                :label="pot.name"
                @click="selectPot(pot.id)"
              />
            </div>

            <div v-if="participants.length === 0" class="text-center q-pa-lg text-grey-5">
              <q-icon name="mdi-ticket-outline" size="3rem" class="q-mb-sm" />
              <div>No tickets have been purchased yet in this round.</div>
            </div>

            <q-markup-table v-else flat dark class="admin-table">
              <thead>
                <tr>
                  <th class="text-left">#</th>
                  <th class="text-left">Account</th>
                  <th class="text-right">Tickets</th>
                  <th class="text-right">Contributed</th>
                  <th class="text-right">Win Chance</th>
                  <th class="text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(p, index) in participants" :key="p.account" class="history-row">
                  <td>{{ index + 1 }}</td>
                  <td class="text-weight-bold font-mono">{{ p.account }}</td>
                  <td class="text-right text-weight-bolder text-amber">{{ p.ticketCount }}</td>
                  <td class="text-right text-positive">{{ formatBnb(p.amountWei) }}</td>
                  <td class="text-right text-weight-bold">{{ p.chancePct.toFixed(2) }}%</td>
                  <td class="text-center">
                    <q-btn flat dense round size="sm" icon="mdi-open-in-new" color="amber" @click="openAddress(p.account)" />
                  </td>
                </tr>
              </tbody>
            </q-markup-table>
          </q-card>
        </div>

        <!-- TAB 4: DRAW HISTORY & WINNERS -->
        <div v-show="tab === 'history'">
          <q-card flat class="surface admin-card">
            <div class="panel-title"><q-icon name="mdi-trophy-outline" /> Settled Draws & Winners History</div>
            <p class="text-grey-4">Historical record of all rounds settled onchain with provably fair multi-source entropy.</p>

            <div v-if="drawHistory.length === 0" class="text-center q-pa-lg text-grey-5">
              <q-icon name="mdi-trophy-variant-outline" size="3rem" class="q-mb-sm" />
              <div>No settled rounds found onchain yet.</div>
            </div>

            <q-markup-table v-else flat dark class="admin-table">
              <thead>
                <tr>
                  <th class="text-left">Round</th>
                  <th class="text-left">Pot</th>
                  <th class="text-left">Winner Address</th>
                  <th class="text-right">Winning Ticket</th>
                  <th class="text-right">Payout (80%)</th>
                  <th class="text-right">Fee (20%)</th>
                  <th class="text-center">BscScan</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="d in drawHistory" :key="d.roundId" class="history-row">
                  <td class="text-weight-bold text-amber">#{{ d.roundId }}</td>
                  <td class="text-grey-4">{{ d.potId !== undefined ? potLabel(d.potId) : '—' }}</td>
                  <td class="font-mono text-weight-bold" style="cursor: pointer;" title="View Winner Address on BscScan" @click="openAddress(d.winner)">
                    <span class="text-amber">{{ shortenAddress(d.winner) }}</span>
                  </td>
                  <td class="text-right text-weight-bolder">Ticket #{{ d.winningTicket }}</td>
                  <td class="text-right text-positive text-weight-bolder">{{ formatBnb(d.payoutWei) }}</td>
                  <td class="text-right text-grey-4">{{ formatBnb(d.feeWei) }}</td>
                  <td class="text-center">
                    <q-btn flat dense size="sm" icon="mdi-open-in-new" color="amber" :label="d.txHash ? 'Tx' : 'BscScan'" @click="d.txHash ? openTx(d.txHash) : openAddress(d.winner)">
                      <q-tooltip>{{ d.txHash ? 'View Settlement Transaction on BscScan' : 'View Winner Address on BscScan' }}</q-tooltip>
                    </q-btn>
                  </td>
                </tr>
              </tbody>
            </q-markup-table>
          </q-card>
        </div>

        <!-- TAB 5: TREASURY LOG -->
        <div v-show="tab === 'treasury'">
          <q-card flat class="surface admin-card">
            <div class="panel-title"><q-icon name="mdi-cash-refund" /> Protocol Treasury Withdrawals</div>
            <p class="text-grey-4">Log of all treasury fee withdrawals executed by the contract owner.</p>

            <div v-if="treasuryWithdrawals.length === 0" class="text-center q-pa-lg text-grey-5">
              <q-icon name="mdi-bank-outline" size="3rem" class="q-mb-sm" />
              <div>No treasury withdrawals have occurred yet. Current balance: <strong>{{ treasuryBalanceDisplay }}</strong></div>
            </div>

            <q-markup-table v-else flat dark class="admin-table">
              <thead>
                <tr>
                  <th class="text-left">Recipient</th>
                  <th class="text-right">Amount</th>
                  <th class="text-right">Block</th>
                  <th class="text-center">Transaction</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="w in treasuryWithdrawals" :key="w.txHash" class="history-row">
                  <td class="font-mono text-weight-bold">{{ w.recipient }}</td>
                  <td class="text-right text-positive text-weight-bolder">{{ formatBnb(w.amountWei) }}</td>
                  <td class="text-right text-grey-4">{{ w.blockNumber.toString() }}</td>
                  <td class="text-center">
                    <q-btn flat dense size="sm" icon="mdi-open-in-new" color="amber" label="View" @click="openTx(w.txHash)" />
                  </td>
                </tr>
              </tbody>
            </q-markup-table>
          </q-card>
        </div>
      </q-page>
    </q-page-container>

    <!-- Withdraw Modal -->
    <q-dialog v-model="showWithdrawModal">
      <q-card class="surface text-white" style="min-width: 24rem;">
        <q-card-section>
          <div class="text-h6 text-amber">Withdraw Treasury Fees</div>
          <p class="text-caption text-grey-4">Available fee balance: <strong>{{ treasuryBalanceDisplay }}</strong>. Funds will be sent directly to the treasury wallet: <code>{{ treasury ? shortenAddress(treasury) : '' }}</code>.</p>
          <q-input v-model="withdrawAmountBnb" dark outlined label="Amount in BNB (leave blank for all)" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Cancel" v-close-popup />
          <q-btn class="jackpot-btn" label="Withdraw" :loading="actionLoading" @click="handleWithdraw" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- Emergency Modal -->
    <q-dialog v-model="showEmergencyModal">
      <q-card class="surface text-white" style="min-width: 26rem; border: 1px solid #ff647c;">
        <q-card-section>
          <div class="text-h6 text-negative">Confirm Emergency Cancellation</div>
          <p class="text-body2 q-mt-sm">
            Are you sure you want to cancel {{ potLabel(selectedPotId) }} round #{{ currentRoundId }}? All {{ round?.totalTickets ?? 0 }} purchased tickets will be <strong>100% refunded</strong> to user internal balances, and a new live round will immediately be initialized.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Abort" v-close-popup />
          <q-btn color="negative" unelevated label="Yes, Cancel Round" :loading="actionLoading" @click="handleEmergencyCancel" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-layout>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, watch } from 'vue';
import { Notify } from 'quasar';
import logo from '../assets/moon-circle.svg';
import { POTS, potLabel } from '@moonpot-bnb/shared';
import { useAdmin } from '../composables/useAdmin';

const {
  address,
  connected,
  addressLabel,
  isOwner,
  isAuthorizedAdmin,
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
  treasuryBalanceDisplay,
  defaultTicketPriceDisplay,
  defaultTicketPriceBnb,
  roundDuration,
  platformFeeBps,
  platformFeePct,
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
  potDisplay,
  timeLeft,
  now,
  connect,
  disconnect,
  refresh,
  updateTicketPrice,
  updateRoundDuration,
  updatePlatformFeeBps,
  updateTreasury,
  togglePause,
  withdrawTreasury,
  drawRound,
  rolloverEmpty,
  emergencyCancel,
  formatBnb,
  shortenAddress
} = useAdmin();

const tab = ref('parameters');
const showWithdrawModal = ref(false);
const showEmergencyModal = ref(false);
const withdrawAmountBnb = ref('');

// Form states (durations edited in minutes, sent onchain as seconds).
const formTicketPrice = ref('0.001');
const formDurationMinutes = ref<number[]>([10, 60, 1440]);
const formFeePct = ref(20);
const formTreasury = ref('');

watch(defaultTicketPriceBnb, (val) => { if (val) formTicketPrice.value = val; }, { immediate: true });
watch(pots, (list) => {
  if (!list?.length) return;
  formDurationMinutes.value = list.map((p) => Math.max(1, Math.round(p.duration / 60)));
}, { immediate: true, deep: true });
watch(platformFeePct, (val) => { if (val) formFeePct.value = Number(val); }, { immediate: true });
watch(treasury, (val) => { if (val) formTreasury.value = val; }, { immediate: true });

const statusLabel = computed(() => {
  if (!round.value) return 'Unknown';
  if (paused.value) return 'PAUSED';
  const s = Number(round.value.status);
  if (s === 1) return 'VRF REQUESTED';
  if (s === 2) return 'SETTLED';
  if (s === 3) return 'CANCELLED';
  if (timeLeft.value === 0) return 'EXPIRED';
  return 'LIVE';
});

const statusChipColor = computed(() => {
  if (paused.value) return 'grey-6';
  const s = Number(round.value?.status ?? 0);
  if (s === 1) return 'info';
  if (s === 2) return 'positive';
  if (s === 3) return 'negative';
  if (timeLeft.value === 0) return 'warning';
  return 'positive';
});

const formattedTimeLeft = computed(() => {
  if (timeLeft.value <= 0) return 'Round ended';
  const hrs = Math.floor(timeLeft.value / 3600000);
  const mins = Math.floor((timeLeft.value % 3600000) / 60000);
  const secs = Math.floor((timeLeft.value % 60000) / 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} left`;
});

// Combined totals across all pots for the summary strip.
const totalPrizeAll = computed(() => formatBnb(pots.value.reduce((sum, p) => sum + BigInt(p.round?.prizePoolWei ?? 0n), 0n)));
const totalTicketsAll = computed(() => pots.value.reduce((sum, p) => sum + Number(p.round?.totalTickets ?? 0), 0));
const totalEntrantsAll = computed(() => pots.value.reduce((sum, p) => sum + Number(p.round?.entrantCount ?? 0), 0));

// Per-pot status and countdown for the overview row (selected-pot aliases stay below).
function potTimeLeftMs(pot: any): number {
  if (!pot?.round) return 0;
  return Math.max(0, Number(pot.round.endsAt ?? 0n) * 1000 - now.value);
}
function potStatusLabel(pot: any): string {
  if (!pot?.round) return 'Unknown';
  if (paused.value) return 'PAUSED';
  const s = Number(pot.round.status);
  if (s === 1) return 'VRF REQUESTED';
  if (s === 2) return 'SETTLED';
  if (s === 3) return 'CANCELLED';
  if (potTimeLeftMs(pot) === 0) return 'EXPIRED';
  return 'LIVE';
}
function potStatusColor(pot: any): string {
  if (paused.value) return 'grey-6';
  const s = Number(pot?.round?.status ?? 0);
  if (s === 1) return 'info';
  if (s === 2) return 'positive';
  if (s === 3) return 'negative';
  if (potTimeLeftMs(pot) === 0) return 'warning';
  return 'positive';
}
function potCountdown(pot: any): string {
  const ms = potTimeLeftMs(pot);
  if (ms <= 0) return 'Round ended';
  const hrs = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} left`;
}

async function handleConnect() {
  try {
    await connect();
    Notify.create({
      type: 'positive',
      icon: 'mdi-shield-check',
      position: 'top',
      timeout: 4000,
      classes: 'moonpot-notify',
      message: 'Admin wallet connected successfully!'
    });
  } catch (err: any) {
    Notify.create({
      type: 'warning',
      icon: 'mdi-alert-circle-outline',
      position: 'top',
      timeout: 6000,
      classes: 'moonpot-notify moonpot-notify--warning',
      message: 'Access Denied',
      caption: err?.message || 'Your wallet is not in the administrator whitelist.'
    });
  }
}

async function handleSaveTicketPrice() {
  try {
    await updateTicketPrice(formTicketPrice.value);
    Notify.create({ type: 'positive', message: 'Ticket price updated successfully onchain!' });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to update ticket price' });
  }
}

async function handleSaveDuration(potId: number) {
  try {
    const minutes = Number(formDurationMinutes.value[potId]);
    if (!minutes || minutes < 1) throw new Error('Duration must be at least 1 minute.');
    await updateRoundDuration(potId, Math.round(minutes * 60));
    Notify.create({ type: 'positive', message: `${potLabel(potId)} duration updated to ${minutes} min onchain!` });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to update round duration' });
  }
}

async function handleSaveFee() {
  try {
    const bps = Math.round(Number(formFeePct.value) * 100);
    if (bps < 0 || bps > 3000) throw new Error('Fee must be between 0% and 30%.');
    await updatePlatformFeeBps(bps);
    Notify.create({ type: 'positive', message: `Platform fee updated to ${formFeePct.value}% onchain!` });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to update platform fee' });
  }
}

async function handleSaveTreasury() {
  try {
    await updateTreasury(formTreasury.value);
    Notify.create({ type: 'positive', message: 'Treasury address updated successfully onchain!' });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to update treasury address' });
  }
}

async function handleTogglePause() {
  try {
    await togglePause(!paused.value);
    Notify.create({ type: 'positive', message: `Lottery contract ${!paused.value ? 'paused' : 'unpaused'} successfully!` });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to update pause state' });
  }
}

async function handleWithdraw() {
  try {
    await withdrawTreasury(withdrawAmountBnb.value.trim() || undefined);
    showWithdrawModal.value = false;
    withdrawAmountBnb.value = '';
    Notify.create({ type: 'positive', message: 'Treasury fees withdrawn successfully!' });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to withdraw treasury fees' });
  }
}

async function handleDrawRound() {
  try {
    await drawRound();
    Notify.create({ type: 'positive', message: 'Round settled onchain! Winner paid instantly.' });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to trigger draw' });
  }
}

async function handleRollover() {
  try {
    await rolloverEmpty();
    Notify.create({ type: 'positive', message: 'Empty round rolled over successfully!' });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to rollover round' });
  }
}

async function handleEmergencyCancel() {
  try {
    await emergencyCancel();
    showEmergencyModal.value = false;
    Notify.create({ type: 'warning', message: 'Round cancelled and participant balances refunded!' });
  } catch (err: any) {
    Notify.create({ type: 'negative', message: err?.message || 'Failed to emergency cancel round' });
  }
}

const isTestnet = (import.meta.env.VITE_BSC_NETWORK as string || '').toLowerCase() === 'testnet';
const explorerBase = isTestnet ? 'https://testnet.bscscan.com' : 'https://bscscan.com';

function openAddress(addr: string) {
  window.open(`${explorerBase}/address/${addr}`, '_blank', 'noopener,noreferrer');
}

function openTx(tx: string) {
  window.open(`${explorerBase}/tx/${tx}`, '_blank', 'noopener,noreferrer');
}

onMounted(() => {
  void refresh();
});
</script>
