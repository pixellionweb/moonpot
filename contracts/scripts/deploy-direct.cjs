const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const rpcUrl = 'https://bsc-dataseed1.binance.org';
  const provider = new ethers.JsonRpcProvider(rpcUrl, 56, { staticNetwork: true });
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!privateKey) throw new Error('DEPLOYER_PRIVATE_KEY not set in contracts/.env');

  const wallet = new ethers.Wallet(privateKey, provider);
  const balance = await provider.getBalance(wallet.address);
  console.log(`[MoonPot Deploy] Deployer: ${wallet.address}`);
  console.log(`[MoonPot Deploy] Balance: ${ethers.formatEther(balance)} BNB`);

  const treasury = process.env.TREASURY_ADDRESS || wallet.address;
  const initialTicketPrice = process.env.INITIAL_TICKET_PRICE_WEI || ethers.parseEther('0.001');
  const testMode = process.env.ENABLE_TEST_MODE === 'true';

  console.log(`[MoonPot Deploy] Treasury: ${treasury}`);
  console.log(`[MoonPot Deploy] Initial Ticket Price: ${ethers.formatEther(initialTicketPrice)} BNB`);
  console.log(`[MoonPot Deploy] Test Mode: ${testMode}`);

  const artifactPath = path.resolve(__dirname, '../artifacts/contracts/MoonPotCore.sol/MoonPotCore.json');
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));

  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);
  console.log('[MoonPot Deploy] Broadcasting deployment transaction...');

  const contract = await factory.deploy(treasury, initialTicketPrice, testMode, {
    // 3-pot contract is larger than the legacy single-round build; keep margin above ~2.6M.
    gasLimit: 4_500_000,
    gasPrice: ethers.parseUnits('1.2', 'gwei')
  });

  const txHash = contract.deploymentTransaction().hash;
  console.log(`[MoonPot Deploy] Transaction submitted: ${txHash}`);
  console.log('[MoonPot Deploy] Waiting for confirmation...');

  const receipt = await contract.deploymentTransaction().wait(2);
  const contractAddress = await contract.getAddress();

  console.log('\n======================================================');
  console.log('🎉 MOONPOT CORE DEPLOYED SUCCESSFULLY TO BSC MAINNET!');
  console.log('======================================================');
  console.log(`Contract Address: ${contractAddress}`);
  console.log(`Block Number:     ${receipt.blockNumber}`);
  console.log(`Gas Used:         ${receipt.gasUsed.toString()}`);
  console.log(`Transaction Hash: ${receipt.hash}`);
  console.log('======================================================\n');

  // Save to .env and json output
  const result = {
    contractAddress,
    network: 'bsc',
    chainId: 56,
    deployer: wallet.address,
    treasury,
    testMode,
    blockNumber: receipt.blockNumber,
    txHash: receipt.hash
  };

  fs.writeFileSync(
    path.resolve(__dirname, '../deployed-mainnet.json'),
    JSON.stringify(result, null, 2)
  );
}

main().catch((err) => {
  console.error('[MoonPot Deploy Error]', err);
  process.exit(1);
});
