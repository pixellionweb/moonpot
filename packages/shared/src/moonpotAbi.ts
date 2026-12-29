export const POT_COUNT = 3;

export const POTS = [
  { id: 0, key: 'rapid', name: 'Rapid Pot', cadence: 'Every 10 minutes', defaultMinutes: 10 },
  { id: 1, key: 'hourly', name: 'Hourly Pot', cadence: 'Every 1 hour', defaultMinutes: 60 },
  { id: 2, key: 'daily', name: 'Daily Pot', cadence: 'Every 1 day', defaultMinutes: 1440 }
] as const;

export function potLabel(potId: number | bigint | undefined): string {
  const id = Number(potId ?? -1);
  return POTS[id]?.name ?? `Pot ${id}`;
}

// Short pot name for tight table cells: 'Rapid' instead of 'Rapid Pot'.
export function potShortLabel(potId: number | bigint | undefined): string {
  const id = Number(potId ?? -1);
  return POTS[id]?.name.replace(' Pot', '') ?? `P${id}`;
}

const roundTuple = [
  { name: 'startsAt', type: 'uint40' },
  { name: 'endsAt', type: 'uint40' },
  { name: 'ticketPriceWei', type: 'uint128' },
  { name: 'prizePoolWei', type: 'uint128' },
  { name: 'totalTickets', type: 'uint64' },
  { name: 'entrantCount', type: 'uint32' },
  { name: 'status', type: 'uint8' },
  { name: 'winner', type: 'address' },
  { name: 'winningTicket', type: 'uint64' },
  { name: 'potId', type: 'uint8' }
] as const;

export const moonPotAbi = [
  { type: 'function', name: 'deposit', stateMutability: 'payable', inputs: [], outputs: [] },
  { type: 'function', name: 'withdraw', stateMutability: 'nonpayable', inputs: [{ name: 'amount', type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'buyTickets', stateMutability: 'nonpayable', inputs: [{ name: 'count', type: 'uint32' }, { name: 'potId', type: 'uint8' }], outputs: [] },
  { type: 'function', name: 'balances', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'userTickets', stateMutability: 'view', inputs: [{ name: 'roundId', type: 'uint256' }, { name: 'user', type: 'address' }], outputs: [{ type: 'uint64' }] },
  { type: 'function', name: 'roundParticipants', stateMutability: 'view', inputs: [{ name: 'roundId', type: 'uint256' }, { name: 'index', type: 'uint256' }], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'paused', stateMutability: 'view', inputs: [], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'POT_COUNT', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'nextRoundId', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'currentRoundId', stateMutability: 'view', inputs: [{ name: 'potId', type: 'uint256' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'potDuration', stateMutability: 'view', inputs: [{ name: 'potId', type: 'uint256' }], outputs: [{ type: 'uint40' }] },
  { type: 'function', name: 'owner', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'treasury', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'testMode', stateMutability: 'view', inputs: [], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'defaultTicketPrice', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint128' }] },
  { type: 'function', name: 'platformFeeBps', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint16' }] },
  { type: 'function', name: 'treasuryBalance', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'roundEntropy', stateMutability: 'view', inputs: [{ name: 'roundId', type: 'uint256' }], outputs: [{ type: 'bytes32' }] },
  { type: 'function', name: 'getRound', stateMutability: 'view', inputs: [{ name: 'roundId', type: 'uint256' }], outputs: [{ type: 'tuple', components: roundTuple }] },
  {
    type: 'function',
    name: 'getPot',
    stateMutability: 'view',
    inputs: [{ name: 'potId', type: 'uint8' }],
    outputs: [
      { name: 'duration', type: 'uint40' },
      { name: 'roundId', type: 'uint256' },
      { name: 'roundData', type: 'tuple', components: roundTuple }
    ]
  },
  { type: 'function', name: 'getAutoBuyConfig', stateMutability: 'view', inputs: [{ name: 'user', type: 'address' }], outputs: [{ name: 'enabled', type: 'bool' }, { name: 'potId', type: 'uint8' }] },
  { type: 'function', name: 'rolloverEmptyRound', stateMutability: 'nonpayable', inputs: [{ name: 'potId', type: 'uint8' }], outputs: [] },
  { type: 'function', name: 'drawCurrentRound', stateMutability: 'nonpayable', inputs: [{ name: 'potId', type: 'uint8' }], outputs: [{ name: 'winner', type: 'address' }, { name: 'winningTicket', type: 'uint64' }, { name: 'payout', type: 'uint256' }] },
  { type: 'function', name: 'adminDrawCurrentRound', stateMutability: 'nonpayable', inputs: [{ name: 'potId', type: 'uint8' }], outputs: [{ name: 'winner', type: 'address' }, { name: 'winningTicket', type: 'uint64' }, { name: 'payout', type: 'uint256' }] },
  { type: 'function', name: 'drawCurrentRoundForTesting', stateMutability: 'nonpayable', inputs: [{ name: 'potId', type: 'uint8' }], outputs: [{ name: 'winner', type: 'address' }, { name: 'winningTicket', type: 'uint64' }, { name: 'payout', type: 'uint256' }] },
  { type: 'function', name: 'setTicketPrice', stateMutability: 'nonpayable', inputs: [{ name: 'newPriceWei', type: 'uint128' }], outputs: [] },
  { type: 'function', name: 'setRoundDuration', stateMutability: 'nonpayable', inputs: [{ name: 'potId', type: 'uint8' }, { name: 'newDuration', type: 'uint40' }], outputs: [] },
  { type: 'function', name: 'setPlatformFeeBps', stateMutability: 'nonpayable', inputs: [{ name: 'newFeeBps', type: 'uint16' }], outputs: [] },
  { type: 'function', name: 'setTreasury', stateMutability: 'nonpayable', inputs: [{ name: 'newTreasury', type: 'address' }], outputs: [] },
  { type: 'function', name: 'emergencyCancelCurrentRound', stateMutability: 'nonpayable', inputs: [{ name: 'potId', type: 'uint8' }], outputs: [] },
  { type: 'function', name: 'setPaused', stateMutability: 'nonpayable', inputs: [{ name: 'value', type: 'bool' }], outputs: [] },
  { type: 'function', name: 'withdrawTreasury', stateMutability: 'nonpayable', inputs: [{ name: 'amount', type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'setAutoBuy', stateMutability: 'nonpayable', inputs: [{ name: 'enabled', type: 'bool' }, { name: 'potId', type: 'uint8' }], outputs: [] },
  { type: 'function', name: 'executeAutoBuys', stateMutability: 'nonpayable', inputs: [{ name: 'potId', type: 'uint8' }], outputs: [] },
  { type: 'function', name: 'isAutoBuyEnabled', stateMutability: 'view', inputs: [{ name: 'user', type: 'address' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'getAutoBuySubscribersCount', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'autoBuySubscribers', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'autoBuyUserList', stateMutability: 'view', inputs: [{ name: 'index', type: 'uint256' }], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'autoBuyPotId', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'roundAutoBuyExecuted', stateMutability: 'view', inputs: [{ name: 'roundId', type: 'uint256' }, { name: 'account', type: 'address' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'adminRefundUser', stateMutability: 'nonpayable', inputs: [{ name: 'user', type: 'address' }], outputs: [] },
  { type: 'function', name: 'adminRefundUsers', stateMutability: 'nonpayable', inputs: [{ name: 'users', type: 'address[]' }], outputs: [] },
  { type: 'event', name: 'Deposited', inputs: [{ indexed: true, name: 'account', type: 'address' }, { indexed: false, name: 'amount', type: 'uint256' }] },
  { type: 'event', name: 'Withdrawn', inputs: [{ indexed: true, name: 'account', type: 'address' }, { indexed: false, name: 'amount', type: 'uint256' }] },
  { type: 'event', name: 'TicketsPurchased', inputs: [{ indexed: true, name: 'account', type: 'address' }, { indexed: true, name: 'roundId', type: 'uint256' }, { indexed: true, name: 'potId', type: 'uint8' }, { indexed: false, name: 'ticketCount', type: 'uint32' }, { indexed: false, name: 'amount', type: 'uint256' }] },
  { type: 'event', name: 'RoundCreated', inputs: [{ indexed: true, name: 'roundId', type: 'uint256' }, { indexed: true, name: 'potId', type: 'uint8' }, { indexed: false, name: 'startsAt', type: 'uint256' }, { indexed: false, name: 'endsAt', type: 'uint256' }, { indexed: false, name: 'ticketPriceWei', type: 'uint256' }] },
  { type: 'event', name: 'RoundExtended', inputs: [{ indexed: true, name: 'roundId', type: 'uint256' }, { indexed: true, name: 'potId', type: 'uint8' }, { indexed: false, name: 'startsAt', type: 'uint256' }, { indexed: false, name: 'endsAt', type: 'uint256' }] },
  { type: 'event', name: 'WinnerSelected', inputs: [{ indexed: true, name: 'roundId', type: 'uint256' }, { indexed: true, name: 'winner', type: 'address' }, { indexed: true, name: 'potId', type: 'uint8' }, { indexed: false, name: 'winningTicket', type: 'uint256' }, { indexed: false, name: 'payout', type: 'uint256' }, { indexed: false, name: 'fee', type: 'uint256' }] },
  { type: 'event', name: 'TicketPriceUpdated', inputs: [{ indexed: false, name: 'newPriceWei', type: 'uint128' }] },
  { type: 'event', name: 'RoundDurationUpdated', inputs: [{ indexed: true, name: 'potId', type: 'uint8' }, { indexed: false, name: 'newDuration', type: 'uint40' }] },
  { type: 'event', name: 'PlatformFeeUpdated', inputs: [{ indexed: false, name: 'newFeeBps', type: 'uint16' }] },
  { type: 'event', name: 'TreasuryUpdated', inputs: [{ indexed: true, name: 'newTreasury', type: 'address' }] },
  { type: 'event', name: 'AutoBuySubscriptionUpdated', inputs: [{ indexed: true, name: 'user', type: 'address' }, { indexed: false, name: 'enabled', type: 'bool' }, { indexed: false, name: 'potId', type: 'uint8' }] },
  { type: 'event', name: 'AutoBuyExecuted', inputs: [{ indexed: true, name: 'roundId', type: 'uint256' }, { indexed: true, name: 'user', type: 'address' }, { indexed: true, name: 'potId', type: 'uint8' }, { indexed: false, name: 'ticketCount', type: 'uint32' }, { indexed: false, name: 'amount', type: 'uint256' }] },
  { type: 'event', name: 'AdminUserRefunded', inputs: [{ indexed: true, name: 'user', type: 'address' }, { indexed: false, name: 'amount', type: 'uint256' }] },
  { type: 'event', name: 'RoundCancelled', inputs: [{ indexed: true, name: 'roundId', type: 'uint256' }, { indexed: true, name: 'potId', type: 'uint8' }, { indexed: false, name: 'refundedPrizePool', type: 'uint256' }] }
] as const;
