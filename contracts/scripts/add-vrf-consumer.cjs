const hre = require('hardhat');
require('dotenv/config');

async function main() {
  const consumer = process.env.VITE_MOONPOT_CORE_ADDRESS;
  const coordinator = process.env.VRF_COORDINATOR_ADDRESS;
  const subscriptionId = process.env.VRF_SUBSCRIPTION_ID;
  if (!consumer || !coordinator || !subscriptionId) throw new Error('Set VITE_MOONPOT_CORE_ADDRESS, VRF_COORDINATOR_ADDRESS, and VRF_SUBSCRIPTION_ID.');

  const [owner] = await hre.ethers.getSigners();
  const vrfCoordinator = new hre.ethers.Contract(coordinator, ['function addConsumer(uint256 subId, address consumer) external'], owner);
  const tx = await vrfCoordinator.addConsumer(subscriptionId, consumer);
  const receipt = await tx.wait();
  console.log(JSON.stringify({ network: hre.network.name, subscriptionId, consumer, txHash: tx.hash, blockNumber: receipt.blockNumber.toString() }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
