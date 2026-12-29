const hre = require('hardhat');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const POLL_INTERVAL_MS = 10_000;
const POT_COUNT = 3;
const POT_NAMES = ['Rapid', 'Hourly', 'Daily'];

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  const address = process.env.VITE_MOONPOT_CORE_ADDRESS;
  if (!address) throw new Error('Set VITE_MOONPOT_CORE_ADDRESS in contracts/.env.');

  console.log(`[MoonPot Keeper] Starting autonomous keeper daemon on ${hre.network.name}...`);
  console.log(`[MoonPot Keeper] Contract: ${address}`);

  const pot = await hre.ethers.getContractAt('MoonPotCore', address);
  const [signer] = await hre.ethers.getSigners();
  console.log(`[MoonPot Keeper] Keeper Wallet: ${signer.address}`);

  const drawing = [false, false, false];
  const lastTrackedRoundId = [null, null, null];
  const lastAutoBuyRoundId = [null, null, null];

  while (true) {
    try {
      const isPaused = await pot.paused();
      const currentBlock = await hre.ethers.provider.getBlock('latest');
      const currentTimestamp = currentBlock.timestamp;

      for (let potId = 0; potId < POT_COUNT; potId++) {
        if (drawing[potId]) continue;

        const roundId = await pot.currentRoundId(potId);
        const round = await pot.getRound(roundId);
        const endsAt = Number(round.endsAt);
        const totalTickets = Number(round.totalTickets);
        const status = Number(round.status);
        const label = POT_NAMES[potId];

        if (lastTrackedRoundId[potId] === null) {
          lastTrackedRoundId[potId] = Number(roundId);
          console.log(`[Keeper] ${label} connected. Round #${roundId}. Status: ${status === 0 ? 'Live' : 'Closed'}. Ends in: ${Math.max(0, endsAt - currentTimestamp)}s. Tickets: ${totalTickets}`);
        } else if (Number(roundId) > lastTrackedRoundId[potId]) {
          const prevRound = await pot.getRound(lastTrackedRoundId[potId]);
          console.log(`\n[Winner Selected] ${label} round #${lastTrackedRoundId[potId]} settled!`);
          console.log(`   Winner: ${prevRound.winner}`);
          console.log(`   Winning Ticket: #${prevRound.winningTicket}`);
          console.log(`   Prize Pool: ${hre.ethers.formatEther(prevRound.prizePoolWei)} BNB`);
          console.log(`[Round Created] ${label} round #${roundId} is now LIVE!\n`);
          lastTrackedRoundId[potId] = Number(roundId);
        }

        if (isPaused) continue;
        if (status !== 0) continue;

        if (lastAutoBuyRoundId[potId] !== Number(roundId)) {
          try {
            const subCount = await pot.getAutoBuySubscribersCount();
            if (Number(subCount) > 0) {
              console.log(`[Keeper] Executing Auto Buys for ${label} round #${roundId}...`);
              const autoTx = await pot.executeAutoBuys(potId);
              const rc = await autoTx.wait(1);
              console.log(`[Keeper] Auto Buys executed for ${label} round #${roundId} in block ${rc.blockNumber}. Tx: ${autoTx.hash}`);
            }
          } catch (autoErr) {
            const autoMsg = autoErr?.message || String(autoErr);
            if (!autoMsg.includes('round ended') && !autoMsg.includes('inactive')) {
              console.warn(`[Keeper] Auto buy execution notice (${label}):`, autoMsg);
            }
          }
          lastAutoBuyRoundId[potId] = Number(roundId);
        }

        const remainingSecs = endsAt - currentTimestamp;
        if (remainingSecs > 0) continue;

        drawing[potId] = true;
        try {
          if (totalTickets > 0) {
            console.log(`\n[Keeper] ${label} round #${roundId} EXPIRED with ${totalTickets} tickets.`);
            const tx = await pot.drawCurrentRound(potId);
            console.log(`[Keeper] Draw tx submitted: ${tx.hash}`);
            const receipt = await tx.wait(1);
            console.log(`[Keeper] ${label} round #${roundId} settled in block ${receipt.blockNumber}!\n`);
          } else {
            console.log(`[Keeper] ${label} round #${roundId} expired with 0 tickets. Rolling over...`);
            const tx = await pot.rolloverEmptyRound(potId);
            await tx.wait(1);
            console.log(`[Keeper] ${label} round #${roundId} extended successfully.`);
          }
        } finally {
          drawing[potId] = false;
        }
      }
    } catch (err) {
      drawing[0] = drawing[1] = drawing[2] = false;
      const msg = err?.message || String(err);
      if (!msg.includes('network') && !msg.includes('timeout')) {
        console.error(`[Keeper] Loop notice:`, msg);
      }
    }

    await sleep(POLL_INTERVAL_MS);
  }
}

main().catch(error => {
  console.error('[Keeper Fatal Error]', error);
  process.exit(1);
});
