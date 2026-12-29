const hre = require('hardhat');
require('dotenv/config');

async function main() {
  const address = process.env.VITE_MOONPOT_CORE_ADDRESS;
  if (!address) throw new Error('Set VITE_MOONPOT_CORE_ADDRESS in contracts/.env.');

  const pot = await hre.ethers.getContractAt('MoonPotCore', address);
  const [owner] = await hre.ethers.getSigners();
  const potId = Number(process.env.POT_ID || 1);
  const roundId = await pot.currentRoundId(potId);
  const round = await pot.getRound(roundId);

  if (owner.address.toLowerCase() !== (await pot.owner()).toLowerCase()) throw new Error('DEPLOYER_PRIVATE_KEY is not the MoonPotCore owner.');
  if (!(await pot.testMode())) throw new Error('This deployment has test mode disabled. Deploy a test-mode contract first.');
  if (round.status !== 0n) throw new Error('The current round is not active.');
  if (round.totalTickets === 0n) throw new Error('The current round has no tickets. Buy at least one ticket before requesting a draw.');

  const tx = await pot.drawCurrentRoundForTesting(potId);
  const receipt = await tx.wait();
  console.log(JSON.stringify({ network: hre.network.name, contractAddress: address, potId, roundId: roundId.toString(), txHash: tx.hash, blockNumber: receipt.blockNumber.toString() }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
