const hre = require('hardhat');
require('dotenv/config');

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const treasury = process.env.TREASURY_ADDRESS || deployer.address;
  const initialTicketPrice = process.env.INITIAL_TICKET_PRICE_WEI || hre.ethers.parseEther('0.001');
  const testMode = process.env.ENABLE_TEST_MODE === 'true';

  console.log(`[MoonPot Deploy] Deploying to ${hre.network.name}...`);
  console.log(`[MoonPot Deploy] Deployer: ${deployer.address}`);
  console.log(`[MoonPot Deploy] Treasury: ${treasury}`);
  console.log(`[MoonPot Deploy] Initial Ticket Price: ${hre.ethers.formatEther(initialTicketPrice)} BNB`);
  console.log(`[MoonPot Deploy] Test Mode: ${testMode}`);

  const feeData = await hre.ethers.provider.getFeeData();
  const gasPrice = feeData.gasPrice || hre.ethers.parseUnits('0.1', 'gwei');
  console.log(`[MoonPot Deploy] Gas Price: ${hre.ethers.formatUnits(gasPrice, 'gwei')} gwei`);

  const Factory = await hre.ethers.getContractFactory('MoonPotCore');
  const pot = await Factory.deploy(treasury, initialTicketPrice, testMode, { gasPrice });
  await pot.waitForDeployment();
  const address = await pot.getAddress();
  const deploymentTx = pot.deploymentTransaction();
  const receipt = await deploymentTx.wait(1);

  const result = {
    network: hre.network.name,
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    contractAddress: address,
    deployer: deployer.address,
    treasury,
    testMode,
    blockNumber: receipt.blockNumber,
    txHash: receipt.hash
  };

  console.log('\n✅ [MoonPot Deploy] MoonPotCore deployed successfully!');
  console.log(JSON.stringify(result, null, 2));

  if (hre.network.name === 'bsc') {
    const fs = require('fs');
    const path = require('path');
    fs.writeFileSync(
      path.join(__dirname, '../deployed-mainnet.json'),
      JSON.stringify(result, null, 2)
    );
    console.log('\nSaved deployment to contracts/deployed-mainnet.json');
  }

  console.log(`\nSet VITE_MOONPOT_CORE_ADDRESS=${address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
