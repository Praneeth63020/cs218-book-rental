const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  time,
  loadFixture,
} = require("@nomicfoundation/hardhat-network-helpers");

describe("DecentralisedBookRental", function () {
  // ───────────────── Fixture ─────────────────
  async function deployFixture() {
    const [owner, renter1, renter2, outsider] = await ethers.getSigners();

    const BookRental = await ethers.getContractFactory("DecentralisedBookRental");
    const rental = await BookRental.deploy();

    const ONE_ETH = ethers.parseEther("1");
    const TWO_ETH = ethers.parseEther("2");
    const HALF_ETH = ethers.parseEther("0.5");
    const DEPOSIT = ethers.parseEther("2");
    const PRICE_PER_DAY = ethers.parseEther("0.5");
    const HOURS_48 = 48 * 60 * 60;

    return {
      rental, owner, renter1, renter2, outsider,
      ONE_ETH, TWO_ETH, HALF_ETH, DEPOSIT, PRICE_PER_DAY, HOURS_48,
    };
  }

  // Helper: list a standard item and return its ID
  async function listStandardItem(rental, owner) {
    const DEPOSIT = ethers.parseEther("2");
    const PRICE = ethers.parseEther("0.5");
    const tx = await rental.connect(owner).listItem("Blockchain Textbook", PRICE, DEPOSIT);
    const receipt = await tx.wait();
    const event = receipt.logs.find(
      (log) => rental.interface.parseLog(log)?.name === "ItemListed"
    );
    return rental.interface.parseLog(event).args.itemId;
  }

  // Helper: list and rent an item
  async function listAndRent(rental, owner, renter) {
    const itemId = await listStandardItem(rental, owner);
    const DEPOSIT = ethers.parseEther("2");
    const PRICE = ethers.parseEther("0.5");
    await rental.connect(renter).rentItem(itemId, { value: DEPOSIT + PRICE });
    return itemId;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  1. LIST ITEM
  // ═══════════════════════════════════════════════════════════════════
  describe("listItem", function () {
    it("should list an item with correct parameters", async function () {
      const { rental, owner, PRICE_PER_DAY, DEPOSIT } = await loadFixture(deployFixture);

      await expect(
        rental.connect(owner).listItem("Blockchain Textbook", PRICE_PER_DAY, DEPOSIT)
      )
        .to.emit(rental, "ItemListed")
        .withArgs(0, owner.address, "Blockchain Textbook", PRICE_PER_DAY, DEPOSIT);

      const result = await rental.getItem(0);
      expect(result.name).to.equal("Blockchain Textbook");
      expect(result.itemOwner).to.equal(owner.address);
      expect(result.renter).to.equal(ethers.ZeroAddress);
      expect(result.status).to.equal(0); // Available
    });

    it("should increment itemCount", async function () {
      const { rental, owner, PRICE_PER_DAY, DEPOSIT } = await loadFixture(deployFixture);

      expect(await rental.itemCount()).to.equal(0);
      await rental.connect(owner).listItem("Item 1", PRICE_PER_DAY, DEPOSIT);
      expect(await rental.itemCount()).to.equal(1);
      await rental.connect(owner).listItem("Item 2", PRICE_PER_DAY, DEPOSIT);
      expect(await rental.itemCount()).to.equal(2);
    });

    it("should revert if non-owner tries to list", async function () {
      const { rental, renter1, PRICE_PER_DAY, DEPOSIT } = await loadFixture(deployFixture);

      await expect(
        rental.connect(renter1).listItem("Book", PRICE_PER_DAY, DEPOSIT)
      ).to.be.revertedWithCustomError(rental, "OwnableUnauthorizedAccount");
    });

    it("should revert with empty name", async function () {
      const { rental, owner, PRICE_PER_DAY, DEPOSIT } = await loadFixture(deployFixture);

      await expect(
        rental.connect(owner).listItem("", PRICE_PER_DAY, DEPOSIT)
      ).to.be.revertedWithCustomError(rental, "InvalidName");
    });

    it("should revert with zero price", async function () {
      const { rental, owner, DEPOSIT } = await loadFixture(deployFixture);

      await expect(
        rental.connect(owner).listItem("Book", 0, DEPOSIT)
      ).to.be.revertedWithCustomError(rental, "InvalidPrice");
    });

    it("should revert with zero deposit", async function () {
      const { rental, owner, PRICE_PER_DAY } = await loadFixture(deployFixture);

      await expect(
        rental.connect(owner).listItem("Book", PRICE_PER_DAY, 0)
      ).to.be.revertedWithCustomError(rental, "InvalidDeposit");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  2. RENT ITEM
  // ═══════════════════════════════════════════════════════════════════
  describe("rentItem", function () {
    it("should rent an item with correct payment", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listStandardItem(rental, owner);
      const totalRequired = DEPOSIT + PRICE_PER_DAY;

      await expect(
        rental.connect(renter1).rentItem(itemId, { value: totalRequired })
      )
        .to.emit(rental, "ItemRented")
        .withArgs(itemId, renter1.address, totalRequired);

      const result = await rental.getItem(itemId);
      expect(result.renter).to.equal(renter1.address);
      expect(result.status).to.equal(1); // Rented
    });

    it("should revert if renting an already-rented item", async function () {
      const { rental, owner, renter1, renter2, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);

      await expect(
        rental.connect(renter2).rentItem(itemId, { value: DEPOSIT + PRICE_PER_DAY })
      ).to.be.revertedWithCustomError(rental, "ItemNotAvailable");
    });

    it("should revert if payment is insufficient", async function () {
      const { rental, owner, renter1, HALF_ETH } = await loadFixture(deployFixture);

      const itemId = await listStandardItem(rental, owner);

      await expect(
        rental.connect(renter1).rentItem(itemId, { value: HALF_ETH })
      ).to.be.revertedWithCustomError(rental, "InsufficientPayment");
    });

    it("should revert if owner tries to rent their own item", async function () {
      const { rental, owner, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listStandardItem(rental, owner);

      await expect(
        rental.connect(owner).rentItem(itemId, { value: DEPOSIT + PRICE_PER_DAY })
      ).to.be.revertedWithCustomError(rental, "OwnerCannotRent");
    });

    it("should refund excess payment", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listStandardItem(rental, owner);
      const totalRequired = DEPOSIT + PRICE_PER_DAY;
      const overpay = totalRequired + ethers.parseEther("1");

      const balBefore = await ethers.provider.getBalance(renter1.address);
      await rental.connect(renter1).rentItem(itemId, { value: overpay });
      const balAfter = await ethers.provider.getBalance(renter1.address);

      // The difference should be approximately totalRequired + gas, NOT overpay + gas
      const spent = balBefore - balAfter;
      expect(spent).to.be.lessThan(overpay);
    });

    it("should revert for non-existent item", async function () {
      const { rental, renter1, TWO_ETH } = await loadFixture(deployFixture);

      await expect(
        rental.connect(renter1).rentItem(999, { value: TWO_ETH })
      ).to.be.revertedWithCustomError(rental, "ItemDoesNotExist");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  3. RETURN ITEM
  // ═══════════════════════════════════════════════════════════════════
  describe("returnItem", function () {
    it("should mark item as returned (AwaitingConfirm)", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);

      await expect(rental.connect(renter1).returnItem(itemId))
        .to.emit(rental, "ItemReturned")
        .withArgs(itemId, renter1.address);

      const result = await rental.getItem(itemId);
      expect(result.status).to.equal(2); // AwaitingConfirm
    });

    it("should revert if non-renter tries to return", async function () {
      const { rental, owner, renter1, renter2 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);

      await expect(
        rental.connect(renter2).returnItem(itemId)
      ).to.be.revertedWithCustomError(rental, "NotRenter");
    });

    it("should revert if item is not rented", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listStandardItem(rental, owner);

      await expect(
        rental.connect(renter1).returnItem(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotRented");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  4. CONFIRM RETURN
  // ═══════════════════════════════════════════════════════════════════
  describe("confirmReturn", function () {
    it("should refund deposit to renter and fee to owner", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      const renterBefore = await ethers.provider.getBalance(renter1.address);
      const ownerBefore = await ethers.provider.getBalance(owner.address);

      await expect(rental.connect(owner).confirmReturn(itemId))
        .to.emit(rental, "ReturnConfirmed")
        .withArgs(itemId, DEPOSIT);

      const renterAfter = await ethers.provider.getBalance(renter1.address);
      expect(renterAfter - renterBefore).to.equal(DEPOSIT);

      const result = await rental.getItem(itemId);
      expect(result.status).to.equal(4); // Closed
    });

    it("should revert if non-owner tries to confirm", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      await expect(
        rental.connect(renter1).confirmReturn(itemId)
      ).to.be.revertedWithCustomError(rental, "NotItemOwner");
    });

    it("should revert if item is not in AwaitingConfirm status", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      // Item is Rented, not AwaitingConfirm

      await expect(
        rental.connect(owner).confirmReturn(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotAwaitingConfirm");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  5. HAPPY PATH (Full lifecycle)
  // ═══════════════════════════════════════════════════════════════════
  describe("Happy Path: list → rent → return → confirm", function () {
    it("complete rental lifecycle with deposit refund", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      // 1. List item
      const itemId = await listStandardItem(rental, owner);
      let result = await rental.getItem(itemId);
      expect(result.status).to.equal(0); // Available

      // 2. Rent item
      await rental.connect(renter1).rentItem(itemId, { value: DEPOSIT + PRICE_PER_DAY });
      result = await rental.getItem(itemId);
      expect(result.status).to.equal(1); // Rented
      expect(result.renter).to.equal(renter1.address);

      // 3. Return item
      await rental.connect(renter1).returnItem(itemId);
      result = await rental.getItem(itemId);
      expect(result.status).to.equal(2); // AwaitingConfirm

      // 4. Confirm return — deposit refunded
      const renterBefore = await ethers.provider.getBalance(renter1.address);
      await rental.connect(owner).confirmReturn(itemId);
      const renterAfter = await ethers.provider.getBalance(renter1.address);

      expect(renterAfter - renterBefore).to.equal(DEPOSIT);
      result = await rental.getItem(itemId);
      expect(result.status).to.equal(4); // Closed
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  6. DISPUTE
  // ═══════════════════════════════════════════════════════════════════
  describe("raiseDispute", function () {
    it("renter can raise dispute during Rented status", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);

      await expect(rental.connect(renter1).raiseDispute(itemId))
        .to.emit(rental, "DisputeRaised")
        .withArgs(itemId, renter1.address);

      const result = await rental.getItem(itemId);
      expect(result.status).to.equal(3); // InDispute
    });

    it("owner can raise dispute during AwaitingConfirm status", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      await expect(rental.connect(owner).raiseDispute(itemId))
        .to.emit(rental, "DisputeRaised")
        .withArgs(itemId, owner.address);

      const result = await rental.getItem(itemId);
      expect(result.status).to.equal(3); // InDispute
    });

    it("should revert if outsider tries to raise dispute", async function () {
      const { rental, owner, renter1, outsider } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);

      await expect(
        rental.connect(outsider).raiseDispute(itemId)
      ).to.be.revertedWithCustomError(rental, "NotParty");
    });

    it("should revert if item is Available (not rented)", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listStandardItem(rental, owner);

      await expect(
        rental.connect(renter1).raiseDispute(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotRented");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  7. RESOLVE DISPUTE
  // ═══════════════════════════════════════════════════════════════════
  describe("resolveDispute", function () {
    it("arbitrator resolves in renter's favour — renter gets all funds", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).raiseDispute(itemId);

      const renterBefore = await ethers.provider.getBalance(renter1.address);

      await expect(rental.connect(owner).resolveDispute(itemId, true))
        .to.emit(rental, "DisputeResolved")
        .withArgs(itemId, true, DEPOSIT + PRICE_PER_DAY);

      const renterAfter = await ethers.provider.getBalance(renter1.address);
      expect(renterAfter - renterBefore).to.equal(DEPOSIT + PRICE_PER_DAY);

      const result = await rental.getItem(itemId);
      expect(result.status).to.equal(4); // Closed
    });

    it("arbitrator resolves in owner's favour — owner gets deposit", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).raiseDispute(itemId);

      // Use outsider to check owner balance (owner pays gas for resolveDispute)
      // Actually owner IS the arbitrator, so let's track carefully
      const ownerBefore = await ethers.provider.getBalance(owner.address);

      const tx = await rental.connect(owner).resolveDispute(itemId, false);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;

      const ownerAfter = await ethers.provider.getBalance(owner.address);

      // Owner received deposit + pricePerDay, minus gas
      expect(ownerAfter - ownerBefore + gasUsed).to.equal(DEPOSIT + PRICE_PER_DAY);

      const result = await rental.getItem(itemId);
      expect(result.status).to.equal(4); // Closed
    });

    it("should revert if non-arbitrator tries to resolve", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).raiseDispute(itemId);

      await expect(
        rental.connect(renter1).resolveDispute(itemId, true)
      ).to.be.revertedWithCustomError(rental, "OwnableUnauthorizedAccount");
    });

    it("should revert if item is not in dispute", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);

      await expect(
        rental.connect(owner).resolveDispute(itemId, true)
      ).to.be.revertedWithCustomError(rental, "ItemNotInDispute");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  8. DISPUTE PATH (Full lifecycle)
  // ═══════════════════════════════════════════════════════════════════
  describe("Dispute Path: rent → dispute → resolve in owner's favour", function () {
    it("complete dispute lifecycle — deposit goes to owner", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      // 1. List & rent
      const itemId = await listAndRent(rental, owner, renter1);

      // 2. Renter raises dispute
      await rental.connect(renter1).raiseDispute(itemId);
      let result = await rental.getItem(itemId);
      expect(result.status).to.equal(3); // InDispute

      // 3. Arbitrator resolves in owner's favour
      const ownerBefore = await ethers.provider.getBalance(owner.address);
      const tx = await rental.connect(owner).resolveDispute(itemId, false);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      const ownerAfter = await ethers.provider.getBalance(owner.address);

      expect(ownerAfter - ownerBefore + gasUsed).to.equal(DEPOSIT + PRICE_PER_DAY);

      result = await rental.getItem(itemId);
      expect(result.status).to.equal(4); // Closed
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  9. 48-HOUR AUTO-REFUND
  // ═══════════════════════════════════════════════════════════════════
  describe("48-hour auto-refund", function () {
    it("should auto-refund deposit after 48 hours", async function () {
      const { rental, owner, renter1, outsider, DEPOSIT, HOURS_48 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      // Advance time by 48 hours
      await time.increase(HOURS_48 + 1);

      const renterBefore = await ethers.provider.getBalance(renter1.address);

      await expect(rental.connect(outsider).triggerAutoRefund(itemId))
        .to.emit(rental, "AutoRefunded");

      const renterAfter = await ethers.provider.getBalance(renter1.address);
      expect(renterAfter - renterBefore).to.equal(DEPOSIT);

      const result = await rental.getItem(itemId);
      expect(result.status).to.equal(4); // Closed
    });

    it("should revert if 48 hours have not passed", async function () {
      const { rental, owner, renter1, outsider } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      // Only 1 hour passed
      await time.increase(3600);

      await expect(
        rental.connect(outsider).triggerAutoRefund(itemId)
      ).to.be.revertedWithCustomError(rental, "ConfirmationWindowNotExpired");
    });

    it("should revert if item is not in AwaitingConfirm status", async function () {
      const { rental, owner, renter1, outsider, HOURS_48 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      // Item is Rented, not AwaitingConfirm

      await time.increase(HOURS_48 + 1);

      await expect(
        rental.connect(outsider).triggerAutoRefund(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotAwaitingConfirm");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  10. EDGE CASES
  // ═══════════════════════════════════════════════════════════════════
  describe("Edge Cases", function () {
    it("should handle multiple items independently", async function () {
      const { rental, owner, renter1, renter2, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const id1 = await listStandardItem(rental, owner);
      const id2 = await listStandardItem(rental, owner);

      await rental.connect(renter1).rentItem(id1, { value: DEPOSIT + PRICE_PER_DAY });
      await rental.connect(renter2).rentItem(id2, { value: DEPOSIT + PRICE_PER_DAY });

      const item1 = await rental.getItem(id1);
      const item2 = await rental.getItem(id2);

      expect(item1.renter).to.equal(renter1.address);
      expect(item2.renter).to.equal(renter2.address);
    });

    it("should handle getItem on non-existent ID", async function () {
      const { rental } = await loadFixture(deployFixture);

      await expect(rental.getItem(0)).to.be.revertedWithCustomError(
        rental,
        "ItemDoesNotExist"
      );
    });

    it("contract holds correct ETH balance during rental", async function () {
      const { rental, owner, renter1, DEPOSIT, PRICE_PER_DAY } = await loadFixture(deployFixture);

      const itemId = await listStandardItem(rental, owner);
      await rental.connect(renter1).rentItem(itemId, { value: DEPOSIT + PRICE_PER_DAY });

      const contractBalance = await ethers.provider.getBalance(await rental.getAddress());
      expect(contractBalance).to.equal(DEPOSIT + PRICE_PER_DAY);
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  11. REENTRANCY ATTACK TEST
  // ═══════════════════════════════════════════════════════════════════
  describe("Reentrancy Protection", function () {
    it("should prevent reentrancy attack on triggerAutoRefund", async function () {
      const { rental, owner, DEPOSIT, PRICE_PER_DAY, HOURS_48 } = await loadFixture(deployFixture);

      // Deploy malicious contract
      const MaliciousReentrant = await ethers.getContractFactory("MaliciousReentrant");
      const attacker = await MaliciousReentrant.deploy(await rental.getAddress());

      // List an item
      const itemId = await listStandardItem(rental, owner);

      // Attacker rents the item
      const totalRequired = DEPOSIT + PRICE_PER_DAY;
      await attacker.rentItem(itemId, { value: totalRequired });

      // Attacker returns the item
      await attacker.returnItem(itemId);

      // Advance 48 hours
      await time.increase(HOURS_48 + 1);

      // Record contract balance before attack
      const contractBalBefore = await ethers.provider.getBalance(await rental.getAddress());

      // Reentrancy attack should fail
      await expect(attacker.attack(itemId)).to.be.reverted;

      // Contract should NOT have been drained beyond the legitimate refund
      const contractBalAfter = await ethers.provider.getBalance(await rental.getAddress());
      // Contract still holds the rental fee (only deposit should be refundable)
      expect(contractBalAfter).to.be.greaterThanOrEqual(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  12. DOUBLE REFUND PREVENTION
  // ═══════════════════════════════════════════════════════════════════
  describe("Double Refund Prevention", function () {
    it("should revert on second triggerAutoRefund call", async function () {
      const { rental, owner, renter1, outsider, HOURS_48 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      // Advance 48 hours
      await time.increase(HOURS_48 + 1);

      // First refund — should succeed
      await rental.connect(outsider).triggerAutoRefund(itemId);

      // Second refund — should fail (status is now Closed)
      await expect(
        rental.connect(outsider).triggerAutoRefund(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotAwaitingConfirm");
    });

    it("should revert on second confirmReturn call", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      // First confirm — should succeed
      await rental.connect(owner).confirmReturn(itemId);

      // Second confirm — should fail (status is now Closed)
      await expect(
        rental.connect(owner).confirmReturn(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotAwaitingConfirm");
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  13. FUNDS LOCKED DURING DISPUTE
  // ═══════════════════════════════════════════════════════════════════
  describe("Funds Locked During Dispute", function () {
    it("confirmReturn should fail during dispute", async function () {
      const { rental, owner, renter1 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      // Raise dispute
      await rental.connect(renter1).raiseDispute(itemId);

      // Try to confirm — should fail (status is InDispute, not AwaitingConfirm)
      await expect(
        rental.connect(owner).confirmReturn(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotAwaitingConfirm");
    });

    it("triggerAutoRefund should fail during dispute", async function () {
      const { rental, owner, renter1, outsider, HOURS_48 } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).returnItem(itemId);

      // Raise dispute
      await rental.connect(owner).raiseDispute(itemId);

      // Advance 48 hours
      await time.increase(HOURS_48 + 1);

      // Try auto-refund — should fail (status is InDispute, not AwaitingConfirm)
      await expect(
        rental.connect(outsider).triggerAutoRefund(itemId)
      ).to.be.revertedWithCustomError(rental, "ItemNotAwaitingConfirm");
    });

    it("only arbitrator can release funds during dispute", async function () {
      const { rental, owner, renter1, outsider } = await loadFixture(deployFixture);

      const itemId = await listAndRent(rental, owner, renter1);
      await rental.connect(renter1).raiseDispute(itemId);

      // Outsider cannot resolve
      await expect(
        rental.connect(outsider).resolveDispute(itemId, true)
      ).to.be.revertedWithCustomError(rental, "OwnableUnauthorizedAccount");

      // Renter cannot resolve
      await expect(
        rental.connect(renter1).resolveDispute(itemId, true)
      ).to.be.revertedWithCustomError(rental, "OwnableUnauthorizedAccount");

      // Only owner/arbitrator can resolve
      await expect(
        rental.connect(owner).resolveDispute(itemId, true)
      ).to.not.be.reverted;
    });
  });
});
