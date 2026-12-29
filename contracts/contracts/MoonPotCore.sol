// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title MoonPotCore
 * @notice Provably fair, autonomous on-chain lottery on BNB Smart Chain.
 * @dev Three parallel pots share one escrow balance and one ticket price.
 *      Each pot has its own duration, live round, prize pool, and draw timer.
 *      Randomness uses prevrandao, prior blockhash, timestamp, and buyer salt.
 */
contract MoonPotCore is Ownable, ReentrancyGuard {
    enum RoundStatus { Live, RandomnessRequested, Paid, Cancelled }

    uint8 public constant POT_COUNT = 3;
    uint8 public constant POT_RAPID = 0;
    uint8 public constant POT_HOURLY = 1;
    uint8 public constant POT_DAILY = 2;

    struct Round {
        uint40 startsAt;
        uint40 endsAt;
        uint128 ticketPriceWei;
        uint128 prizePoolWei;
        uint64 totalTickets;
        uint32 entrantCount;
        RoundStatus status;
        address winner;
        uint64 winningTicket;
        uint8 potId;
    }

    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_PLATFORM_FEE_BPS = 3_000; // max 30%
    uint40 public constant MIN_ROUND_DURATION = 1 minutes;
    uint40 public constant MAX_ROUND_DURATION = 30 days;

    // Seconds per pot. Index is potId: Rapid, Hourly, Daily.
    uint40[3] public potDuration;
    // Latest live round id for each pot.
    uint256[3] public currentRoundId;
    // Global incrementing round id across all pots.
    uint256 public nextRoundId;

    uint16 public platformFeeBps = 2_000; // 20%
    uint128 public defaultTicketPrice;
    address payable public treasury;
    bool public immutable testMode;

    uint256 public treasuryBalance;
    bool public paused;

    mapping(address => uint256) public balances;
    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => uint64)) public userTickets;
    mapping(uint256 => address[]) public roundParticipants;
    mapping(uint256 => bytes32) public roundEntropy;

    // --- Auto Buy Registry (one pot type per wallet) ---
    mapping(address => bool) public autoBuySubscribers;
    mapping(address => uint8) public autoBuyPotId;
    address[] public autoBuyUserList;
    mapping(address => uint256) private _autoBuyUserIndex;
    mapping(uint256 => mapping(address => bool)) public roundAutoBuyExecuted;

    event Deposited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);
    event TicketsPurchased(address indexed account, uint256 indexed roundId, uint8 indexed potId, uint32 ticketCount, uint256 amount);
    event RoundCreated(uint256 indexed roundId, uint8 indexed potId, uint256 startsAt, uint256 endsAt, uint256 ticketPriceWei);
    event RoundExtended(uint256 indexed roundId, uint8 indexed potId, uint256 startsAt, uint256 endsAt);
    event WinnerSelected(uint256 indexed roundId, address indexed winner, uint8 indexed potId, uint256 winningTicket, uint256 payout, uint256 fee);
    event TreasuryWithdrawn(address indexed to, uint256 amount);
    event Paused(bool paused);
    event TicketPriceUpdated(uint128 newPriceWei);
    event RoundDurationUpdated(uint8 indexed potId, uint40 newDuration);
    event PlatformFeeUpdated(uint16 newFeeBps);
    event TreasuryUpdated(address indexed newTreasury);
    event RoundCancelled(uint256 indexed roundId, uint8 indexed potId, uint256 refundedPrizePool);
    event AutoBuySubscriptionUpdated(address indexed user, bool enabled, uint8 potId);
    event AutoBuyExecuted(uint256 indexed roundId, address indexed user, uint8 indexed potId, uint32 ticketCount, uint256 amount);
    event AdminUserRefunded(address indexed user, uint256 amount);

    modifier whenNotPaused() {
        require(!paused, "paused");
        _;
    }

    modifier validPot(uint8 potId) {
        require(potId < POT_COUNT, "bad pot");
        _;
    }

    constructor(
        address payable feeTreasury,
        uint128 initialTicketPrice,
        bool enableTestMode
    ) Ownable(msg.sender) {
        require(feeTreasury != address(0), "zero treasury");
        require(initialTicketPrice > 0, "zero ticket price");
        treasury = feeTreasury;
        defaultTicketPrice = initialTicketPrice;
        testMode = enableTestMode;
        potDuration[POT_RAPID] = 10 minutes;
        potDuration[POT_HOURLY] = 1 hours;
        potDuration[POT_DAILY] = 1 days;
        _createRound(POT_RAPID, initialTicketPrice);
        _createRound(POT_HOURLY, initialTicketPrice);
        _createRound(POT_DAILY, initialTicketPrice);
    }

    receive() external payable {
        deposit();
    }

    function deposit() public payable whenNotPaused nonReentrant {
        require(msg.value > 0, "zero deposit");
        balances[msg.sender] += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external whenNotPaused nonReentrant {
        require(amount > 0 && balances[msg.sender] >= amount, "insufficient balance");
        balances[msg.sender] -= amount;
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok, "transfer failed");
        emit Withdrawn(msg.sender, amount);
    }

    function buyTickets(uint32 count, uint8 potId) external whenNotPaused nonReentrant validPot(potId) {
        require(count > 0, "zero count");
        uint256 id = currentRoundId[potId];
        Round storage r = rounds[id];
        require(r.status == RoundStatus.Live, "round inactive");
        require(block.timestamp < r.endsAt, "round ended");

        uint256 amount = uint256(count) * uint256(r.ticketPriceWei);
        require(balances[msg.sender] >= amount, "insufficient balance");
        balances[msg.sender] -= amount;
        r.prizePoolWei += uint128(amount);

        if (userTickets[id][msg.sender] == 0) {
            r.entrantCount++;
            roundParticipants[id].push(msg.sender);
        }
        userTickets[id][msg.sender] += uint64(count);
        r.totalTickets += uint64(count);

        // Mix buyer salt into this round's entropy.
        roundEntropy[id] = keccak256(
            abi.encodePacked(
                roundEntropy[id],
                msg.sender,
                block.timestamp,
                block.prevrandao,
                count,
                r.totalTickets,
                potId
            )
        );

        emit TicketsPurchased(msg.sender, id, potId, count, amount);
    }

    // --- Auto Buy Execution ---

    function setAutoBuy(bool enabled, uint8 potId) external whenNotPaused {
        if (enabled) {
            require(potId < POT_COUNT, "bad pot");
            autoBuyPotId[msg.sender] = potId;
            if (!autoBuySubscribers[msg.sender]) {
                autoBuySubscribers[msg.sender] = true;
                autoBuyUserList.push(msg.sender);
                _autoBuyUserIndex[msg.sender] = autoBuyUserList.length;
            }
            emit AutoBuySubscriptionUpdated(msg.sender, true, potId);
            return;
        }

        if (autoBuySubscribers[msg.sender]) {
            uint8 previousPot = autoBuyPotId[msg.sender];
            autoBuySubscribers[msg.sender] = false;
            uint256 index = _autoBuyUserIndex[msg.sender];
            if (index > 0) {
                uint256 lastIdx = autoBuyUserList.length;
                if (index != lastIdx) {
                    address lastUser = autoBuyUserList[lastIdx - 1];
                    autoBuyUserList[index - 1] = lastUser;
                    _autoBuyUserIndex[lastUser] = index;
                }
                autoBuyUserList.pop();
                delete _autoBuyUserIndex[msg.sender];
            }
            emit AutoBuySubscriptionUpdated(msg.sender, false, previousPot);
        }
    }

    function isAutoBuyEnabled(address user) external view returns (bool) {
        return autoBuySubscribers[user];
    }

    function getAutoBuyConfig(address user) external view returns (bool enabled, uint8 potId) {
        return (autoBuySubscribers[user], autoBuyPotId[user]);
    }

    function getAutoBuySubscribersCount() external view returns (uint256) {
        return autoBuyUserList.length;
    }

    function executeAutoBuys(uint8 potId) external whenNotPaused nonReentrant validPot(potId) {
        uint256 id = currentRoundId[potId];
        Round storage r = rounds[id];
        require(r.status == RoundStatus.Live, "round inactive");
        require(block.timestamp < r.endsAt, "round ended");

        uint256 price = uint256(r.ticketPriceWei);
        uint256 len = autoBuyUserList.length;
        if (len == 0) return;

        for (uint256 i = 0; i < len; i++) {
            address user = autoBuyUserList[i];
            if (autoBuyPotId[user] != potId) continue;
            if (balances[user] >= price && !roundAutoBuyExecuted[id][user]) {
                roundAutoBuyExecuted[id][user] = true;
                balances[user] -= price;
                r.prizePoolWei += uint128(price);

                if (userTickets[id][user] == 0) {
                    r.entrantCount++;
                    roundParticipants[id].push(user);
                }
                userTickets[id][user] += 1;
                r.totalTickets += 1;

                roundEntropy[id] = keccak256(
                    abi.encodePacked(
                        roundEntropy[id],
                        user,
                        block.timestamp,
                        block.prevrandao,
                        uint32(1),
                        r.totalTickets,
                        potId
                    )
                );

                emit TicketsPurchased(user, id, potId, 1, price);
                emit AutoBuyExecuted(id, user, potId, 1, price);
            }
        }
    }

    function drawCurrentRound(uint8 potId) external whenNotPaused validPot(potId) returns (address winner, uint64 winningTicket, uint256 payout) {
        bool allowEarly = (msg.sender == owner());
        return _drawCurrentRound(potId, allowEarly);
    }

    function adminDrawCurrentRound(uint8 potId) external whenNotPaused onlyOwner validPot(potId) returns (address winner, uint64 winningTicket, uint256 payout) {
        return _drawCurrentRound(potId, true);
    }

    function drawCurrentRoundForTesting(uint8 potId) external whenNotPaused onlyOwner validPot(potId) returns (address winner, uint64 winningTicket, uint256 payout) {
        return _drawCurrentRound(potId, true);
    }

    function _drawCurrentRound(uint8 potId, bool allowEarly) internal nonReentrant returns (address winner, uint64 winningTicket, uint256 payout) {
        uint256 id = currentRoundId[potId];
        Round storage r = rounds[id];
        require(r.status == RoundStatus.Live, "round inactive");
        require(r.totalTickets > 0, "no tickets");
        require(allowEarly || msg.sender == owner() || block.timestamp >= r.endsAt, "not due");

        bytes32 randomness = keccak256(
            abi.encodePacked(
                block.prevrandao,
                blockhash(block.number - 1),
                block.timestamp,
                id,
                potId,
                r.totalTickets,
                r.prizePoolWei,
                roundEntropy[id],
                msg.sender
            )
        );

        uint256 winTicket = (uint256(randomness) % r.totalTickets) + 1;
        winningTicket = uint64(winTicket);
        winner = _findWinner(id, winTicket);

        uint256 fee = (uint256(r.prizePoolWei) * platformFeeBps) / BPS;
        payout = uint256(r.prizePoolWei) - fee;

        r.status = RoundStatus.Paid;
        r.winner = winner;
        r.winningTicket = winningTicket;
        treasuryBalance += fee;

        (bool payoutOk,) = payable(winner).call{value: payout}("");
        if (!payoutOk) {
            balances[winner] += payout;
        }

        emit WinnerSelected(id, winner, potId, winTicket, payout, fee);
        _createRound(potId, defaultTicketPrice);
    }

    function _findWinner(uint256 id, uint256 winningTicket) internal view returns (address) {
        uint256 cursor;
        address[] storage participants = roundParticipants[id];
        for (uint256 i; i < participants.length; i++) {
            cursor += userTickets[id][participants[i]];
            if (winningTicket <= cursor) return participants[i];
        }
        revert("winner not found");
    }

    function rolloverEmptyRound(uint8 potId) external whenNotPaused validPot(potId) {
        uint256 id = currentRoundId[potId];
        Round storage r = rounds[id];
        require(r.status == RoundStatus.Live, "round inactive");
        require(r.totalTickets == 0, "tickets exist");
        require(msg.sender == owner() || block.timestamp >= r.endsAt, "not due");
        r.startsAt = uint40(block.timestamp);
        r.endsAt = uint40(block.timestamp + potDuration[potId]);
        emit RoundExtended(id, potId, r.startsAt, r.endsAt);
    }

    function _createRound(uint8 potId, uint128 price) internal {
        nextRoundId++;
        uint256 id = nextRoundId;
        currentRoundId[potId] = id;
        uint40 duration = potDuration[potId];
        rounds[id] = Round({
            startsAt: uint40(block.timestamp),
            endsAt: uint40(block.timestamp + duration),
            ticketPriceWei: price,
            prizePoolWei: 0,
            totalTickets: 0,
            entrantCount: 0,
            status: RoundStatus.Live,
            winner: address(0),
            winningTicket: 0,
            potId: potId
        });
        roundEntropy[id] = keccak256(abi.encodePacked(block.timestamp, block.prevrandao, id, potId));
        emit RoundCreated(id, potId, block.timestamp, block.timestamp + duration, price);
    }

    // --- Administrative Functions ---

    function setTicketPrice(uint128 newPriceWei) external onlyOwner {
        require(newPriceWei > 0, "zero price");
        defaultTicketPrice = newPriceWei;
        for (uint8 i = 0; i < POT_COUNT; i++) {
            Round storage r = rounds[currentRoundId[i]];
            if (r.status == RoundStatus.Live && r.totalTickets == 0) {
                r.ticketPriceWei = newPriceWei;
            }
        }
        emit TicketPriceUpdated(newPriceWei);
    }

    function setRoundDuration(uint8 potId, uint40 newDuration) external onlyOwner validPot(potId) {
        require(newDuration >= MIN_ROUND_DURATION && newDuration <= MAX_ROUND_DURATION, "invalid duration");
        potDuration[potId] = newDuration;
        Round storage r = rounds[currentRoundId[potId]];
        if (r.status == RoundStatus.Live && r.totalTickets == 0) {
            r.endsAt = r.startsAt + newDuration;
        }
        emit RoundDurationUpdated(potId, newDuration);
    }

    function setPlatformFeeBps(uint16 newFeeBps) external onlyOwner {
        require(newFeeBps <= MAX_PLATFORM_FEE_BPS, "fee exceeds max");
        platformFeeBps = newFeeBps;
        emit PlatformFeeUpdated(newFeeBps);
    }

    function setTreasury(address payable newTreasury) external onlyOwner {
        require(newTreasury != address(0), "zero treasury");
        treasury = newTreasury;
        emit TreasuryUpdated(newTreasury);
    }

    function emergencyCancelCurrentRound(uint8 potId) external onlyOwner nonReentrant validPot(potId) {
        uint256 id = currentRoundId[potId];
        Round storage r = rounds[id];
        require(r.status == RoundStatus.Live, "cannot cancel");
        r.status = RoundStatus.Cancelled;
        uint256 totalRefunded = 0;
        address[] storage participants = roundParticipants[id];
        for (uint256 i = 0; i < participants.length; i++) {
            address user = participants[i];
            uint64 count = userTickets[id][user];
            if (count > 0) {
                uint256 refundAmount = uint256(count) * uint256(r.ticketPriceWei);
                balances[user] += refundAmount;
                totalRefunded += refundAmount;
            }
        }
        emit RoundCancelled(id, potId, totalRefunded);
        _createRound(potId, defaultTicketPrice);
    }

    function setPaused(bool value) external onlyOwner {
        paused = value;
        emit Paused(value);
    }

    function withdrawTreasury(uint256 amount) external onlyOwner nonReentrant {
        require(amount <= treasuryBalance, "insufficient treasury");
        treasuryBalance -= amount;
        (bool ok,) = treasury.call{value: amount}("");
        require(ok, "transfer failed");
        emit TreasuryWithdrawn(treasury, amount);
    }

    function adminRefundUser(address payable user) external onlyOwner nonReentrant {
        uint256 amount = balances[user];
        require(amount > 0, "no balance");
        balances[user] = 0;
        (bool ok,) = user.call{value: amount}("");
        require(ok, "refund failed");
        emit AdminUserRefunded(user, amount);
    }

    function adminRefundUsers(address payable[] calldata users) external onlyOwner nonReentrant {
        for (uint256 i = 0; i < users.length; i++) {
            address payable user = users[i];
            uint256 amount = balances[user];
            if (amount > 0) {
                balances[user] = 0;
                (bool ok,) = user.call{value: amount}("");
                require(ok, "refund failed");
                emit AdminUserRefunded(user, amount);
            }
        }
    }

    function getRound(uint256 id) external view returns (Round memory) {
        return rounds[id];
    }

    function getPot(uint8 potId) external view validPot(potId) returns (uint40 duration, uint256 roundId, Round memory roundData) {
        duration = potDuration[potId];
        roundId = currentRoundId[potId];
        roundData = rounds[roundId];
    }
}
