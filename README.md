# CS218 — Decentralised Book Rental

**Course:** CS 218 — Programmable & Interoperable Blockchain  
**Project:** Project 1 — Decentralised Book Rental  
**Toolchain:** Hardhat · Solidity ^0.8.24 · OpenZeppelin Contracts v5

## Team Members

| Name | Roll Number |
|------|-------------|
| Bothumanchi Praneeth | 240008009 |
| Mahidhar | 240001030 |
| Ashok | 240001050 |
| Shiv Pratap | 240001069 |
| Santhosh | 240004013 |
| Charan | 240001057 |

## Overview

A peer-to-peer platform where owners list physical items for rent, renters pay a deposit plus rental fee held in the contract, and the deposit is refunded or withheld based on the condition reported at return. A lightweight on-chain dispute mechanism prevents either party from blocking resolution unilaterally.

### Key Features

- **Escrow pattern** — deposit + rental fee held by the contract until return is confirmed
- **48-hour confirmation window** — if owner doesn't confirm, auto-refund triggers
- **Dispute mechanism** — either party can escalate; arbitrator resolves
- **ReentrancyGuard** — on rentItem, confirmReturn, resolveDispute, triggerAutoRefund
- **Ownable** — contract owner acts as arbitrator and controls item listing
- **NatSpec documented** — all public functions have `@notice` and `@param`

## Setup Instructions

### Prerequisites

- Node.js v18+ ([download](https://nodejs.org))
- MetaMask or Rabby wallet extension

### 1. Install Dependencies

```bash
npm install
```

### 2. Compile Contracts

```bash
npx hardhat compile
```

### 3. Run Tests

```bash
npx hardhat test
```

### 4. Run Tests with Gas Report

```bash
REPORT_GAS=true npx hardhat test
```

### 5. Generate Coverage Report

```bash
npx hardhat coverage
```

### 6. Start Local Blockchain & Deploy

```bash
# Terminal 1
npx hardhat node

# Terminal 2
npx hardhat run scripts/deploy.js --network localhost
```

### 7. Start Frontend

```bash
cd frontend
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) and connect MetaMask/Rabby to Hardhat (Chain ID: 31337, RPC: http://127.0.0.1:8545).

## Contract Architecture

```
DecentralisedBookRental.sol (inherits Ownable + ReentrancyGuard)
├── listItem()         — Owner registers an item for rent
├── rentItem()         — Renter pays deposit + first-day fee (escrow)
├── returnItem()       — Renter marks item as returned
├── confirmReturn()    — Owner confirms good condition; deposit refunded
├── raiseDispute()     — Either party escalates; funds frozen
├── resolveDispute()   — Arbitrator releases funds to winner
├── triggerAutoRefund() — Anyone triggers after 48h if owner didn't confirm
└── getItem()          — View item details
```

## Status Flow

```
Available → Rented → AwaitingConfirm → Closed (confirmed)
                 ↘                  ↘
              InDispute → Closed (resolved)
                                    ↘
                              Closed (auto-refund after 48h)
```

## Security Analysis

| Attack | Prevention |
|--------|-----------|
| Reentrancy | ReentrancyGuard on all ETH-sending functions |
| DoS | Contract holds funds; no push pattern |
| Unauthorized listing | onlyOwner modifier |
| Self-rental | OwnerCannotRent check |
| Stalled return | 48-hour auto-refund window |
| Integer overflow | Solidity 0.8+ built-in protection |

## License

MIT
