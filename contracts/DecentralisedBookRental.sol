// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title DecentralisedBookRental
/// @author CS218 Team — Decentralised Book Rental System
/// @notice A peer-to-peer platform where owners list physical items for rent,
///         renters pay a deposit plus rental fee held in the contract, and the
///         deposit is refunded or withheld based on the condition reported at return.
///         A lightweight on-chain dispute mechanism prevents either party from
///         blocking resolution unilaterally.
/// @dev Uses OpenZeppelin Ownable for item listing control and ReentrancyGuard
///      on rentItem and resolveDispute. The contract owner acts as the arbitrator.
contract DecentralisedBookRental is Ownable, ReentrancyGuard {
    // ───────────────────────────── Types ─────────────────────────────

    /// @notice Item rental status
    enum Status {
        Available,
        Rented,
        AwaitingConfirm,
        InDispute,
        Closed
    }

    /// @notice Represents a listed rental item
    struct Item {
        string name;
        address owner;
        address renter;
        uint256 pricePerDay;
        uint256 deposit;
        uint256 rentedAt;
        uint256 returnedAt;
        Status status;
    }

    // ───────────────────────────── State ─────────────────────────────

    /// @notice Total number of items listed
    uint256 public itemCount;

    /// @notice Mapping from item ID to Item struct
    mapping(uint256 => Item) public items;

    /// @notice 48-hour confirmation window (in seconds)
    uint256 public constant CONFIRMATION_WINDOW = 48 hours;

    // ───────────────────────────── Events ────────────────────────────

    /// @notice Emitted when a new item is listed
    /// @param itemId The ID of the listed item
    /// @param owner The address of the item owner
    /// @param name The name of the item
    /// @param pricePerDay The rental price per day in wei
    /// @param depositWei The required deposit in wei
    event ItemListed(
        uint256 indexed itemId,
        address indexed owner,
        string name,
        uint256 pricePerDay,
        uint256 depositWei
    );

    /// @notice Emitted when an item is rented
    /// @param itemId The ID of the rented item
    /// @param renter The address of the renter
    /// @param totalPaid The total amount paid (deposit + first day fee)
    event ItemRented(
        uint256 indexed itemId,
        address indexed renter,
        uint256 totalPaid
    );

    /// @notice Emitted when a renter marks an item as returned
    /// @param itemId The ID of the returned item
    /// @param renter The address of the renter
    event ItemReturned(uint256 indexed itemId, address indexed renter);

    /// @notice Emitted when the owner confirms return in good condition
    /// @param itemId The ID of the item
    /// @param depositRefunded The deposit amount refunded to renter
    event ReturnConfirmed(uint256 indexed itemId, uint256 depositRefunded);

    /// @notice Emitted when a dispute is raised
    /// @param itemId The ID of the disputed item
    /// @param raisedBy The address that raised the dispute
    event DisputeRaised(uint256 indexed itemId, address indexed raisedBy);

    /// @notice Emitted when a dispute is resolved by the arbitrator
    /// @param itemId The ID of the item
    /// @param toRenter Whether funds were returned to the renter
    /// @param amount The amount transferred
    event DisputeResolved(
        uint256 indexed itemId,
        bool toRenter,
        uint256 amount
    );

    /// @notice Emitted when 48-hour window expires and auto-refund triggers
    /// @param itemId The ID of the item
    /// @param renter The renter who received the auto-refund
    /// @param amount The refunded deposit amount
    event AutoRefunded(
        uint256 indexed itemId,
        address indexed renter,
        uint256 amount
    );

    // ───────────────────────────── Errors ────────────────────────────

    error InvalidName();
    error InvalidPrice();
    error InvalidDeposit();
    error ItemDoesNotExist();
    error ItemNotAvailable();
    error ItemNotRented();
    error ItemNotAwaitingConfirm();
    error ItemNotInDispute();
    error InsufficientPayment(uint256 required, uint256 sent);
    error NotItemOwner();
    error NotRenter();
    error NotParty();
    error OwnerCannotRent();
    error ConfirmationWindowNotExpired();
    error TransferFailed();

    // ──────────────────────── Modifiers ──────────────────────────────

    /// @dev Ensures the item exists
    modifier itemExists(uint256 itemId) {
        if (itemId >= itemCount) revert ItemDoesNotExist();
        _;
    }

    // ──────────────────── External Functions ─────────────────────────

    /// @notice Constructor sets the deployer as owner and arbitrator
    constructor() Ownable(msg.sender) {}

    /// @notice Lists a new item for rent. Only the contract owner can list items.
    /// @param name The name of the item
    /// @param pricePerDay The rental price per day in wei
    /// @param depositWei The required deposit in wei
    /// @return itemId The ID of the newly listed item
    function listItem(
        string calldata name,
        uint256 pricePerDay,
        uint256 depositWei
    ) external onlyOwner returns (uint256 itemId) {
        if (bytes(name).length == 0) revert InvalidName();
        if (pricePerDay == 0) revert InvalidPrice();
        if (depositWei == 0) revert InvalidDeposit();

        itemId = itemCount;

        items[itemId] = Item({
            name: name,
            owner: msg.sender,
            renter: address(0),
            pricePerDay: pricePerDay,
            deposit: depositWei,
            rentedAt: 0,
            returnedAt: 0,
            status: Status.Available
        });

        unchecked {
            ++itemCount;
        }

        emit ItemListed(itemId, msg.sender, name, pricePerDay, depositWei);
    }

    /// @notice Rents an available item. The renter must send deposit + first-day fee.
    ///         Protected by ReentrancyGuard.
    /// @param itemId The ID of the item to rent
    function rentItem(uint256 itemId)
        external
        payable
        nonReentrant
        itemExists(itemId)
    {
        Item storage item = items[itemId];

        if (item.status != Status.Available) revert ItemNotAvailable();
        if (msg.sender == item.owner) revert OwnerCannotRent();

        uint256 required = item.deposit + item.pricePerDay;
        if (msg.value < required) {
            revert InsufficientPayment(required, msg.value);
        }

        item.renter = msg.sender;
        item.rentedAt = block.timestamp;
        item.status = Status.Rented;

        // Refund any excess payment
        uint256 excess = msg.value - required;
        if (excess > 0) {
            (bool success, ) = payable(msg.sender).call{value: excess}("");
            if (!success) revert TransferFailed();
        }

        emit ItemRented(itemId, msg.sender, required);
    }

    /// @notice Renter marks the item as returned. Owner has 48 hours to confirm.
    /// @param itemId The ID of the item to return
    function returnItem(uint256 itemId) external itemExists(itemId) {
        Item storage item = items[itemId];

        if (item.status != Status.Rented) revert ItemNotRented();
        if (msg.sender != item.renter) revert NotRenter();

        item.returnedAt = block.timestamp;
        item.status = Status.AwaitingConfirm;

        emit ItemReturned(itemId, msg.sender);
    }

    /// @notice Owner confirms the item was returned in good condition.
    ///         The deposit is refunded to the renter and rental fee goes to the owner.
    /// @param itemId The ID of the item
    function confirmReturn(uint256 itemId)
        external
        nonReentrant
        itemExists(itemId)
    {
        Item storage item = items[itemId];

        if (item.status != Status.AwaitingConfirm) revert ItemNotAwaitingConfirm();
        if (msg.sender != item.owner) revert NotItemOwner();

        uint256 depositAmount = item.deposit;
        uint256 rentalFee = item.pricePerDay;
        address renter = item.renter;

        // Close the rental
        item.status = Status.Closed;

        // Refund deposit to renter
        (bool success1, ) = payable(renter).call{value: depositAmount}("");
        if (!success1) revert TransferFailed();

        // Send rental fee to owner
        (bool success2, ) = payable(item.owner).call{value: rentalFee}("");
        if (!success2) revert TransferFailed();

        emit ReturnConfirmed(itemId, depositAmount);
    }

    /// @notice Either party can raise a dispute. Funds are frozen until arbitrator resolves.
    /// @param itemId The ID of the disputed item
    function raiseDispute(uint256 itemId) external itemExists(itemId) {
        Item storage item = items[itemId];

        // Can dispute during Rented or AwaitingConfirm status
        if (item.status != Status.Rented && item.status != Status.AwaitingConfirm) {
            revert ItemNotRented();
        }
        if (msg.sender != item.owner && msg.sender != item.renter) {
            revert NotParty();
        }

        item.status = Status.InDispute;

        emit DisputeRaised(itemId, msg.sender);
    }

    /// @notice Arbitrator (contract owner) resolves the dispute.
    ///         If toRenter is true, deposit goes to renter. Otherwise, to the owner.
    ///         Protected by ReentrancyGuard.
    /// @param itemId The ID of the item
    /// @param toRenter True to refund deposit to renter, false to send to item owner
    function resolveDispute(uint256 itemId, bool toRenter)
        external
        onlyOwner
        nonReentrant
        itemExists(itemId)
    {
        Item storage item = items[itemId];

        if (item.status != Status.InDispute) revert ItemNotInDispute();

        uint256 totalFunds = item.deposit + item.pricePerDay;

        item.status = Status.Closed;

        if (toRenter) {
            // Refund everything to renter
            (bool success, ) = payable(item.renter).call{value: totalFunds}("");
            if (!success) revert TransferFailed();
        } else {
            // Send everything to item owner
            (bool success, ) = payable(item.owner).call{value: totalFunds}("");
            if (!success) revert TransferFailed();
        }

        emit DisputeResolved(itemId, toRenter, totalFunds);
    }

    /// @notice Anyone can trigger auto-refund if the 48-hour confirmation window has expired
    ///         and the owner has not confirmed the return.
    /// @param itemId The ID of the item
    function triggerAutoRefund(uint256 itemId)
        external
        nonReentrant
        itemExists(itemId)
    {
        Item storage item = items[itemId];

        if (item.status != Status.AwaitingConfirm) revert ItemNotAwaitingConfirm();
        if (block.timestamp < item.returnedAt + CONFIRMATION_WINDOW) {
            revert ConfirmationWindowNotExpired();
        }

        uint256 depositAmount = item.deposit;
        uint256 rentalFee = item.pricePerDay;
        address renter = item.renter;

        item.status = Status.Closed;

        // Auto-refund deposit to renter
        (bool success1, ) = payable(renter).call{value: depositAmount}("");
        if (!success1) revert TransferFailed();

        // Send rental fee to owner
        (bool success2, ) = payable(item.owner).call{value: rentalFee}("");
        if (!success2) revert TransferFailed();

        emit AutoRefunded(itemId, renter, depositAmount);
    }

    // ───────────────────── View Functions ────────────────────────────

    /// @notice Returns full details of a listed item
    /// @param itemId The ID of the item to query
    /// @return name The item name
    /// @return itemOwner The owner's address
    /// @return renter The renter's address (or zero if not rented)
    /// @return status The current rental status
    /// @return depositHeld The deposit amount held in the contract
    /// @return pricePerDay The rental price per day
    /// @return rentedAt The timestamp when the item was rented
    function getItem(uint256 itemId)
        external
        view
        itemExists(itemId)
        returns (
            string memory name,
            address itemOwner,
            address renter,
            Status status,
            uint256 depositHeld,
            uint256 pricePerDay,
            uint256 rentedAt
        )
    {
        Item storage i = items[itemId];
        return (
            i.name,
            i.owner,
            i.renter,
            i.status,
            i.deposit,
            i.pricePerDay,
            i.rentedAt
        );
    }
}
