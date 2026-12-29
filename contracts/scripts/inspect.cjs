const hre = require('hardhat');
require('dotenv/config');
async function main() {
  const address = process.env.VITE_MOONPOT_CORE_ADDRESS;
  const pot = await hre.ethers.getContractAt('MoonPotCore', address);
  const id = await pot.currentRoundId();
  const r = await pot.getRound(id);
  const code = await hre.ethers.provider.getCode(address);
  console.log(JSON.stringify({network: hre.network.name, address, hasBytecode: code !== '0x', bytecodeBytes: (code.length - 2) / 2, owner: await pot.owner(), treasury: await pot.treasury(), treasuryBalance: (await pot.treasuryBalance()).toString(), testMode: await pot.testMode(), vrfCoordinator: await pot.s_vrfCoordinator(), subscriptionId: (await pot.subscriptionId()).toString(), keyHash: await pot.keyHash(), currentRoundId: id.toString(), round: {startsAt: r.startsAt.toString(), endsAt: r.endsAt.toString(), ticketPriceWei: r.ticketPriceWei.toString(), prizePoolWei: r.prizePoolWei.toString(), totalTickets: r.totalTickets.toString(), entrantCount: r.entrantCount.toString(), status: r.status.toString()}, chainId: (await hre.ethers.provider.getNetwork()).chainId.toString()}, null, 2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
