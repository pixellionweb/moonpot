const { expect } = require('chai');
const { ethers } = require('hardhat');

const HOURLY = 1;

describe('MoonPot Lifecycle & Automated Settlement', function () {
  it('simulates full lifecycle: deposit, tickets, expiry, upkeep check, draw, 80/20 payout, and round N+1 auto-creation with AutoBuy', async function () {
    const [owner, treasury, playerA, playerB] = await ethers.getSigners();

    const ticketPrice = ethers.parseEther('0.001');
    const Factory = await ethers.getContractFactory('MoonPotCore');

    const pot = await Factory.deploy(
      treasury.address,
      ticketPrice,
      false
    );
    await pot.waitForDeployment();

    expect(await pot.currentRoundId(HOURLY)).to.equal(2n);
    let roundHourly = await pot.getRound(2);
    expect(roundHourly.status).to.equal(0);
    expect(roundHourly.totalTickets).to.equal(0n);
    expect(roundHourly.prizePoolWei).to.equal(0n);

    await pot.connect(playerA).deposit({ value: ethers.parseEther('0.01') });
    await pot.connect(playerA).buyTickets(3, HOURLY);

    await pot.connect(playerB).deposit({ value: ethers.parseEther('0.01') });
    await pot.connect(playerB).setAutoBuy(true, HOURLY);
    await pot.connect(playerB).buyTickets(1, HOURLY);

    roundHourly = await pot.getRound(2);
    expect(roundHourly.totalTickets).to.equal(4n);
    expect(roundHourly.prizePoolWei).to.equal(ethers.parseEther('0.004'));
    expect(roundHourly.entrantCount).to.equal(2);

    await expect(pot.connect(playerA).drawCurrentRound(HOURLY)).to.be.revertedWith('not due');

    await ethers.provider.send('evm_increaseTime', [3601]);
    await ethers.provider.send('evm_mine');

    const balanceBeforeA = await ethers.provider.getBalance(playerA.address);
    const balanceBeforeB = await ethers.provider.getBalance(playerB.address);
    const treasuryBalanceBefore = await pot.treasuryBalance();

    const drawTx = await pot.drawCurrentRound(HOURLY);
    const drawReceipt = await drawTx.wait();

    const winnerEvent = drawReceipt.logs.find(log => {
      try {
        return pot.interface.parseLog(log)?.name === 'WinnerSelected';
      } catch {
        return false;
      }
    });
    expect(winnerEvent).to.not.be.undefined;
    const parsedWinner = pot.interface.parseLog(winnerEvent);

    expect(parsedWinner.args.roundId).to.equal(2n);
    expect(parsedWinner.args.potId).to.equal(HOURLY);
    const winner = parsedWinner.args.winner;
    expect([playerA.address, playerB.address]).to.include(winner);

    const expectedPayout = ethers.parseEther('0.0032');
    const expectedFee = ethers.parseEther('0.0008');
    expect(parsedWinner.args.payout).to.equal(expectedPayout);
    expect(parsedWinner.args.fee).to.equal(expectedFee);

    if (winner === playerA.address) {
      const balanceAfterA = await ethers.provider.getBalance(playerA.address);
      expect(balanceAfterA - balanceBeforeA).to.equal(expectedPayout);
    } else {
      const balanceAfterB = await ethers.provider.getBalance(playerB.address);
      expect(balanceAfterB - balanceBeforeB).to.equal(expectedPayout);
    }

    const treasuryBalanceAfter = await pot.treasuryBalance();
    expect(treasuryBalanceAfter - treasuryBalanceBefore).to.equal(expectedFee);

    roundHourly = await pot.getRound(2);
    expect(roundHourly.status).to.equal(2);
    expect(roundHourly.winner).to.equal(winner);

    expect(await pot.currentRoundId(HOURLY)).to.equal(4n);
    let roundNext = await pot.getRound(4);
    expect(roundNext.status).to.equal(0);
    expect(roundNext.totalTickets).to.equal(0n);
    expect(roundNext.prizePoolWei).to.equal(0n);
    expect(roundNext.ticketPriceWei).to.equal(ticketPrice);
    expect(roundNext.potId).to.equal(HOURLY);

    const autoBuyTx = await pot.executeAutoBuys(HOURLY);
    await expect(autoBuyTx)
      .to.emit(pot, 'AutoBuyExecuted')
      .withArgs(4n, playerB.address, HOURLY, 1, ticketPrice);

    roundNext = await pot.getRound(4);
    expect(roundNext.totalTickets).to.equal(1n);
    expect(roundNext.prizePoolWei).to.equal(ticketPrice);
    expect(await pot.userTickets(4, playerB.address)).to.equal(1n);
  });
});
