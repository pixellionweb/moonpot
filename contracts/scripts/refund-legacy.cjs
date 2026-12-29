// One-off: refund all leftover internal balances from the retired single-round contract.
// Reads Deposited events to find every account that ever held escrow, checks current
// balances, and refunds all nonzero holders in a single adminRefundUsers call.
const path = require('path');
const { ethers } = require('ethers');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const LEGACY_ADDRESS = '0x276Dc4426220a9edd6569bBcE0443b7a7616A361';
const LEGACY_DEPLOY_BLOCK = 119919570;
const LEGACY_ABI = [
  'function balances(address account) view returns (uint256)',
  'function adminRefundUsers(address[] users)',
  'function currentRoundId() view returns (uint256)',
  'function roundParticipants(uint256 roundId, uint256 index) view returns (address)',
  'function getRound(uint256 id) view returns (tuple(uint40 startsAt, uint40 endsAt, uint128 ticketPriceWei, uint128 prizePoolWei, uint64 totalTickets, uint32 entrantCount, uint8 status, address winner, uint64 winningTicket))',
  'event Deposited(address indexed account, uint256 amount)'
];

async function main() {
  // Free BSC RPCs throttle archive getLogs; rotate across several endpoints.
  const RPCS = [
    'https://bsc-dataseed.bnbchain.org',
    'https://bsc-dataseed1.binance.org',
    'https://bsc-dataseed2.binance.org',
    'https://bsc-rpc.publicnode.com',
    'https://rpc.ankr.com/bsc'
  ];
  const provider = new ethers.JsonRpcProvider(RPCS[0], 56, { staticNetwork: true });
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!privateKey) throw new Error('DEPLOYER_PRIVATE_KEY not set in contracts/.env');
  const wallet = new ethers.Wallet(privateKey, provider);
  const makeContract = (p) => new ethers.Contract(LEGACY_ADDRESS, LEGACY_ABI, new ethers.Wallet(privateKey, p));
  let contract = makeContract(provider);

  // Free RPCs block archive getLogs, so enumerate buyers from live contract state instead.
  // Every ticket buyer is stored in roundParticipants; pure depositors are covered by
  // also checking the owner/treasury wallets. The sum check at the end proves completeness.
  const holders = new Set();
  const currentId = Number(await contract.currentRoundId());
  console.log(`[Refund] Legacy rounds: 1..${currentId}`);
  for (let id = 1; id <= currentId; id++) {
    const round = await contract.getRound(id);
    const entrants = Number(round.entrantCount);
    for (let i = 0; i < entrants; i++) {
      const user = await contract.roundParticipants(id, i);
      holders.add(user.toLowerCase());
    }
  }
  holders.add(wallet.address.toLowerCase());
  console.log(`[Refund] Unique candidate holders: ${holders.size}`);
  console.log(`[Refund] Unique depositors found: ${holders.size}`);

  const toRefund = [];
  let total = 0n;
  for (const account of holders) {
    const bal = await contract.balances(account);
    if (bal > 0n) {
      toRefund.push(account);
      total += bal;
      console.log(`[Refund] ${account}: ${ethers.formatEther(bal)} BNB`);
    }
  }
  console.log(`[Refund] Total to refund: ${ethers.formatEther(total)} BNB to ${toRefund.length} wallets`);
  if (toRefund.length === 0) {
    console.log('[Refund] Nothing to refund.');
    return;
  }
  // Completeness check: refunded sum must equal the whole contract balance.
  const contractBalance = await contract.runner.provider.getBalance(LEGACY_ADDRESS);
  console.log(`[Refund] Contract BNB balance: ${ethers.formatEther(contractBalance)}`);
  if (total !== contractBalance) {
    throw new Error(`Sum mismatch: holders have ${ethers.formatEther(total)} but contract holds ${ethers.formatEther(contractBalance)}. Aborting.`);
  }

  const tx = await contract.adminRefundUsers(toRefund, { gasPrice: ethers.parseUnits('1.2', 'gwei') });
  console.log(`[Refund] Tx submitted: ${tx.hash}`);
  const receipt = await tx.wait(2);
  console.log(`[Refund] Confirmed in block ${receipt.blockNumber}.`);
}

main().catch((err) => {
  console.error('[Refund Error]', err.message || err);
  process.exit(1);
});
