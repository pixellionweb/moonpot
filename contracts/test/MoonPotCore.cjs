const { expect } = require('chai');
const { ethers } = require('hardhat');

const HOURLY = 1;
const RAPID = 0;
const DAILY = 2;

describe('MoonPotCore', function () {
  it('creates three live pots on deploy', async function () {
    const [owner, treasury] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(treasury.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    expect(await pot.POT_COUNT()).to.equal(3n);
    expect(await pot.currentRoundId(RAPID)).to.equal(1n);
    expect(await pot.currentRoundId(HOURLY)).to.equal(2n);
    expect(await pot.currentRoundId(DAILY)).to.equal(3n);
    expect(await pot.potDuration(RAPID)).to.equal(600n);
    expect(await pot.potDuration(HOURLY)).to.equal(3600n);
    expect(await pot.potDuration(DAILY)).to.equal(86400n);

    const rapid = await pot.getRound(1);
    const hourly = await pot.getRound(2);
    const daily = await pot.getRound(3);
    expect(rapid.potId).to.equal(RAPID);
    expect(hourly.potId).to.equal(HOURLY);
    expect(daily.potId).to.equal(DAILY);
    expect(rapid.status).to.equal(0);
    expect(hourly.status).to.equal(0);
    expect(daily.status).to.equal(0);
  });

  it('accepts deposits, tracks balance, sells tickets and withdraws', async function () {
    const [owner, treasury] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(treasury.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    await expect(pot.connect(owner).deposit({ value: ethers.parseEther('0.1') })).to.emit(pot, 'Deposited');
    expect(await pot.balances(owner.address)).to.equal(ethers.parseEther('0.1'));

    await expect(pot.connect(owner).buyTickets(2, HOURLY)).to.emit(pot, 'TicketsPurchased');
    expect(await pot.balances(owner.address)).to.equal(ethers.parseEther('0.098'));

    await expect(pot.connect(owner).withdraw(ethers.parseEther('0.02'))).to.emit(pot, 'Withdrawn');
    expect(await pot.balances(owner.address)).to.equal(ethers.parseEther('0.078'));
  });

  it('keeps prize pools isolated across parallel pots', async function () {
    const [owner, buyer] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(owner.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    await pot.connect(buyer).deposit({ value: ethers.parseEther('0.01') });
    await pot.connect(buyer).buyTickets(2, RAPID);
    await pot.connect(buyer).buyTickets(3, HOURLY);

    const rapid = await pot.getRound(1);
    const hourly = await pot.getRound(2);
    const daily = await pot.getRound(3);
    expect(rapid.totalTickets).to.equal(2n);
    expect(hourly.totalTickets).to.equal(3n);
    expect(daily.totalTickets).to.equal(0n);
    expect(rapid.prizePoolWei).to.equal(ethers.parseEther('0.002'));
    expect(hourly.prizePoolWei).to.equal(ethers.parseEther('0.003'));
    expect(await pot.balances(buyer.address)).to.equal(ethers.parseEther('0.005'));
  });

  it('allows the owner to update ticket price dynamically on the fly', async function () {
    const [owner, buyer, other] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(owner.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    await expect(pot.connect(other).setTicketPrice(ethers.parseEther('0.005'))).to.be.reverted;

    await expect(pot.connect(owner).setTicketPrice(ethers.parseEther('0.005')))
      .to.emit(pot, 'TicketPriceUpdated')
      .withArgs(ethers.parseEther('0.005'));

    expect(await pot.defaultTicketPrice()).to.equal(ethers.parseEther('0.005'));
    const round = await pot.getRound(1);
    expect(round.ticketPriceWei).to.equal(ethers.parseEther('0.005'));
    const hourly = await pot.getRound(2);
    expect(hourly.ticketPriceWei).to.equal(ethers.parseEther('0.005'));

    await pot.connect(buyer).deposit({ value: ethers.parseEther('0.01') });
    await expect(pot.connect(buyer).buyTickets(2, HOURLY)).to.emit(pot, 'TicketsPurchased');
    expect(await pot.balances(buyer.address)).to.equal(0n);
  });

  it('allows owner to update round duration per pot, fee, and treasury', async function () {
    const [owner, newTreasury] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(owner.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    await expect(pot.setRoundDuration(HOURLY, 1800)).to.emit(pot, 'RoundDurationUpdated').withArgs(HOURLY, 1800);
    expect(await pot.potDuration(HOURLY)).to.equal(1800);
    expect(await pot.potDuration(RAPID)).to.equal(600);

    await expect(pot.setPlatformFeeBps(1000)).to.emit(pot, 'PlatformFeeUpdated').withArgs(1000);
    expect(await pot.platformFeeBps()).to.equal(1000);

    await expect(pot.setPlatformFeeBps(3500)).to.be.revertedWith('fee exceeds max');

    await expect(pot.setTreasury(newTreasury.address)).to.emit(pot, 'TreasuryUpdated').withArgs(newTreasury.address);
    expect(await pot.treasury()).to.equal(newTreasury.address);
  });

  it('allows emergency cancellation of a stalled round with full participant refund', async function () {
    const [owner, buyerA, buyerB] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(owner.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    await pot.connect(buyerA).deposit({ value: ethers.parseEther('0.01') });
    await pot.connect(buyerA).buyTickets(3, HOURLY);

    await pot.connect(buyerB).deposit({ value: ethers.parseEther('0.005') });
    await pot.connect(buyerB).buyTickets(2, HOURLY);

    expect(await pot.balances(buyerA.address)).to.equal(ethers.parseEther('0.007'));
    expect(await pot.balances(buyerB.address)).to.equal(ethers.parseEther('0.003'));

    await expect(pot.connect(owner).emergencyCancelCurrentRound(HOURLY)).to.emit(pot, 'RoundCancelled');

    expect(await pot.balances(buyerA.address)).to.equal(ethers.parseEther('0.01'));
    expect(await pot.balances(buyerB.address)).to.equal(ethers.parseEther('0.005'));

    expect(await pot.currentRoundId(HOURLY)).to.equal(4n);
    expect(await pot.currentRoundId(RAPID)).to.equal(1n);
    const round4 = await pot.getRound(4);
    expect(round4.status).to.equal(0);
    expect(round4.potId).to.equal(HOURLY);
  });

  it('supports Auto Buy subscription for a single chosen pot', async function () {
    const [owner, treasury, userA, userB, userC, keeper] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(treasury.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    await expect(pot.connect(userA).setAutoBuy(true, RAPID))
      .to.emit(pot, 'AutoBuySubscriptionUpdated')
      .withArgs(userA.address, true, RAPID);
    await pot.connect(userB).setAutoBuy(true, HOURLY);

    expect(await pot.isAutoBuyEnabled(userA.address)).to.be.true;
    expect(await pot.isAutoBuyEnabled(userB.address)).to.be.true;
    expect(await pot.isAutoBuyEnabled(userC.address)).to.be.false;
    expect(await pot.getAutoBuySubscribersCount()).to.equal(2n);
    const configA = await pot.getAutoBuyConfig(userA.address);
    expect(configA.enabled).to.equal(true);
    expect(configA.potId).to.equal(RAPID);

    await pot.connect(userA).deposit({ value: ethers.parseEther('0.01') });
    await pot.connect(userC).deposit({ value: ethers.parseEther('0.01') });

    await expect(pot.connect(keeper).executeAutoBuys(RAPID))
      .to.emit(pot, 'AutoBuyExecuted')
      .withArgs(1n, userA.address, RAPID, 1, ethers.parseEther('0.001'));

    expect(await pot.userTickets(1, userA.address)).to.equal(1n);
    expect(await pot.balances(userA.address)).to.equal(ethers.parseEther('0.009'));
    expect(await pot.userTickets(1, userB.address)).to.equal(0n);
    expect(await pot.userTickets(2, userB.address)).to.equal(0n);
    expect(await pot.userTickets(1, userC.address)).to.equal(0n);

    const round1 = await pot.getRound(1);
    expect(round1.totalTickets).to.equal(1n);

    await pot.connect(keeper).executeAutoBuys(RAPID);
    expect(await pot.userTickets(1, userA.address)).to.equal(1n);
    expect(await pot.balances(userA.address)).to.equal(ethers.parseEther('0.009'));

    await pot.connect(keeper).executeAutoBuys(HOURLY);
    expect(await pot.userTickets(2, userB.address)).to.equal(0n);

    await expect(pot.connect(userA).setAutoBuy(false, RAPID))
      .to.emit(pot, 'AutoBuySubscriptionUpdated')
      .withArgs(userA.address, false, RAPID);
    expect(await pot.isAutoBuyEnabled(userA.address)).to.be.false;
    expect(await pot.getAutoBuySubscribersCount()).to.equal(1n);
  });

  it('allows owner to refund user balances directly to external wallets', async function () {
    const [owner, treasury, user] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('MoonPotCore');
    const pot = await Factory.deploy(treasury.address, ethers.parseEther('0.001'), false);
    await pot.waitForDeployment();

    await pot.connect(user).deposit({ value: ethers.parseEther('0.05') });
    expect(await pot.balances(user.address)).to.equal(ethers.parseEther('0.05'));

    const beforeBalance = await ethers.provider.getBalance(user.address);
    await expect(pot.connect(owner).adminRefundUser(user.address))
      .to.emit(pot, 'AdminUserRefunded')
      .withArgs(user.address, ethers.parseEther('0.05'));

    expect(await pot.balances(user.address)).to.equal(0n);
    const afterBalance = await ethers.provider.getBalance(user.address);
    expect(afterBalance - beforeBalance).to.equal(ethers.parseEther('0.05'));
  });
});
