// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./DecentralisedBookRental.sol";

/// @title MaliciousReentrant
/// @notice A contract that attempts a reentrancy attack on triggerAutoRefund.
///         Used in test suite to verify that ReentrancyGuard prevents the drain.
contract MaliciousReentrant {
    DecentralisedBookRental public rental;
    uint256 public targetItemId;
    uint256 public attackCount;

    constructor(address _rental) {
        rental = DecentralisedBookRental(_rental);
    }

    /// @notice Rents an item on behalf of this contract
    function rentItem(uint256 itemId) external payable {
        targetItemId = itemId;
        rental.rentItem{value: msg.value}(itemId);
    }

    /// @notice Marks item as returned
    function returnItem(uint256 itemId) external {
        rental.returnItem(itemId);
    }

    /// @notice Initiates the reentrancy attack by calling triggerAutoRefund
    function attack(uint256 itemId) external {
        targetItemId = itemId;
        attackCount = 0;
        rental.triggerAutoRefund(itemId);
    }

    /// @notice Re-enters triggerAutoRefund when ETH is received
    receive() external payable {
        attackCount++;
        if (attackCount < 3) {
            rental.triggerAutoRefund(targetItemId);
        }
    }
}
