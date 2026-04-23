import React, { useState, useEffect, useCallback } from "react";
import { ethers } from "ethers";

const CONTRACT_ABI = [
  "function listItem(string calldata name, uint256 pricePerDay, uint256 depositWei) external returns (uint256)",
  "function rentItem(uint256 itemId) external payable",
  "function returnItem(uint256 itemId) external",
  "function confirmReturn(uint256 itemId) external",
  "function raiseDispute(uint256 itemId) external",
  "function resolveDispute(uint256 itemId, bool toRenter) external",
  "function triggerAutoRefund(uint256 itemId) external",
  "function getItem(uint256 itemId) external view returns (string, address, address, uint8, uint256, uint256, uint256)",
  "function itemCount() external view returns (uint256)",
  "event ItemListed(uint256 indexed itemId, address indexed owner, string name, uint256 pricePerDay, uint256 depositWei)",
  "event ItemRented(uint256 indexed itemId, address indexed renter, uint256 totalPaid)",
  "event ItemReturned(uint256 indexed itemId, address indexed renter)",
  "event ReturnConfirmed(uint256 indexed itemId, uint256 depositRefunded)",
  "event DisputeRaised(uint256 indexed itemId, address indexed raisedBy)",
  "event DisputeResolved(uint256 indexed itemId, bool toRenter, uint256 amount)",
];

const CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3";

const STATUS_LABELS = ["Available", "Rented", "Awaiting Confirm", "In Dispute", "Closed"];
const STATUS_COLORS = { 0: "#50fa7b", 1: "#f1fa8c", 2: "#ffb86c", 3: "#ff5555", 4: "#6272a4" };

const s = {
  app: { fontFamily: "'Segoe UI', system-ui, sans-serif", maxWidth: 900, margin: "0 auto", padding: 20, background: "#0a0a0f", minHeight: "100vh", color: "#e0e0e0" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 0", borderBottom: "1px solid #1e1e2e", marginBottom: 24 },
  title: { fontSize: 22, fontWeight: 700, color: "#7c5cfc" },
  btn: { padding: "10px 20px", background: "#7c5cfc", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: 600, fontSize: 13 },
  btnSmall: { padding: "6px 14px", fontSize: 11, border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 600, marginRight: 6 },
  section: { background: "#12121a", borderRadius: 12, padding: 20, marginBottom: 20, border: "1px solid #1e1e2e" },
  input: { width: "100%", padding: 10, background: "#1a1a2e", border: "1px solid #2a2a3e", borderRadius: 8, color: "#e0e0e0", fontSize: 14, marginBottom: 10, boxSizing: "border-box" },
  card: { background: "#1a1a2e", borderRadius: 10, padding: 16, marginBottom: 12, border: "1px solid #2a2a3e" },
  status: { padding: 12, borderRadius: 8, marginBottom: 16, fontSize: 14 },
};

function App() {
  const [provider, setProvider] = useState(null);
  const [contract, setContract] = useState(null);
  const [account, setAccount] = useState("");
  const [balance, setBalance] = useState("");
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState({ text: "", type: "" });
  const [itemName, setItemName] = useState("");
  const [pricePerDay, setPricePerDay] = useState("");
  const [deposit, setDeposit] = useState("");
  const [rentId, setRentId] = useState("");

  const connectWallet = async () => {
    if (!window.ethereum) { setMsg({ text: "Install MetaMask or Rabby!", type: "err" }); return; }
    try {
      try { await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x7A69" }] }); }
      catch (e) { await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{ chainId: "0x7A69", chainName: "Hardhat", rpcUrls: ["http://127.0.0.1:8545"], nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 } }] }); }
      const prov = new ethers.BrowserProvider(window.ethereum);
      const accounts = await prov.send("eth_requestAccounts", []);
      const sign = await prov.getSigner();
      const bal = await prov.getBalance(accounts[0]);
      const cont = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, sign);
      setProvider(prov); setContract(cont); setAccount(accounts[0]); setBalance(ethers.formatEther(bal));
      setMsg({ text: `Connected: ${accounts[0].slice(0, 6)}...${accounts[0].slice(-4)}`, type: "ok" });
      fetchItems(cont, accounts[0]);
    } catch (err) { setMsg({ text: `Failed: ${err.message}`, type: "err" }); }
  };

  const fetchItems = useCallback(async (c, acct) => {
    const ct = c || contract; if (!ct) return;
    try {
      const count = await ct.itemCount(); const list = [];
      for (let i = 0; i < Number(count); i++) {
        const [name, owner, renter, status, depositHeld, ppd, rentedAt] = await ct.getItem(i);
        list.push({ id: i, name, owner, renter, status: Number(status), depositHeld, ppd, rentedAt: Number(rentedAt) });
      }
      setItems(list);
    } catch (err) { console.error(err); }
  }, [contract]);

  const doTx = async (label, fn) => {
    try {
      setMsg({ text: `${label}... confirm in wallet`, type: "pending" });
      const tx = await fn(); await tx.wait();
      setMsg({ text: `${label} — success!`, type: "ok" });
      fetchItems(); if (provider) { const b = await provider.getBalance(account); setBalance(ethers.formatEther(b)); }
    } catch (err) { setMsg({ text: `${label} failed: ${err.reason || err.message}`, type: "err" }); }
  };

  const handleList = (e) => { e.preventDefault(); doTx("Listing item", () => contract.listItem(itemName, ethers.parseEther(pricePerDay), ethers.parseEther(deposit))); };
  const handleRent = (e) => { e.preventDefault(); const item = items[parseInt(rentId)]; if (!item) return; doTx("Renting item", () => contract.rentItem(parseInt(rentId), { value: item.depositHeld + item.ppd })); };

  const msgStyle = { ...s.status, background: msg.type === "ok" ? "#1a3a2a" : msg.type === "err" ? "#3a1a1a" : "#2a2a1a", color: msg.type === "ok" ? "#50fa7b" : msg.type === "err" ? "#ff5555" : "#f1fa8c", border: `1px solid ${msg.type === "ok" ? "#2a4a3a" : msg.type === "err" ? "#4a2a2a" : "#3a3a2a"}` };

  return (
    <div style={s.app}>
      <div style={s.header}>
        <div style={s.title}>📚 CS218 Book Rental DApp</div>
        {!account ? <button style={s.btn} onClick={connectWallet}>Connect Wallet</button> :
          <div style={{ textAlign: "right", fontSize: 13, color: "#888" }}>
            <div style={{ fontFamily: "monospace", color: "#7c5cfc" }}>{account.slice(0, 6)}...{account.slice(-4)}</div>
            <div style={{ color: "#50fa7b", fontWeight: 600 }}>{parseFloat(balance).toFixed(4)} ETH</div>
          </div>}
      </div>

      {msg.text && <div style={msgStyle}>{msg.text}</div>}

      {!account ? <div style={{ textAlign: "center", padding: 60, color: "#888" }}><div style={{ fontSize: 48 }}>🔗</div><div>Connect wallet to get started</div></div> : <>
        <div style={s.section}>
          <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>📦 List Item</div>
          <input style={s.input} placeholder="Item name" value={itemName} onChange={e => setItemName(e.target.value)} />
          <div style={{ display: "flex", gap: 10 }}>
            <input style={{ ...s.input, flex: 1 }} placeholder="Price per day (ETH)" value={pricePerDay} onChange={e => setPricePerDay(e.target.value)} />
            <input style={{ ...s.input, flex: 1 }} placeholder="Deposit (ETH)" value={deposit} onChange={e => setDeposit(e.target.value)} />
          </div>
          <button style={s.btn} onClick={handleList}>List Item</button>
        </div>

        <div style={s.section}>
          <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>🔑 Rent Item</div>
          <input style={s.input} placeholder="Item ID" value={rentId} onChange={e => setRentId(e.target.value)} />
          <button style={s.btn} onClick={handleRent}>Rent Item</button>
        </div>

        <div style={s.section}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <div style={{ fontSize: 18, fontWeight: 600 }}>📋 Items ({items.length})</div>
            <button style={{ ...s.btn, padding: "6px 14px", fontSize: 12 }} onClick={() => fetchItems()}>Refresh</button>
          </div>
          {items.length === 0 ? <div style={{ textAlign: "center", padding: 30, color: "#666" }}>No items listed yet.</div> :
            items.map(item => (
              <div key={item.id} style={s.card}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                  <div style={{ fontSize: 16, fontWeight: 600 }}>#{item.id} — {item.name}</div>
                  <span style={{ padding: "3px 10px", borderRadius: 4, fontSize: 11, fontWeight: 600, background: STATUS_COLORS[item.status] + "22", color: STATUS_COLORS[item.status] }}>{STATUS_LABELS[item.status]}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12, color: "#888", marginBottom: 10 }}>
                  <div>Owner: <span style={{ fontFamily: "monospace" }}>{item.owner.slice(0, 8)}...</span></div>
                  <div>Deposit: {ethers.formatEther(item.depositHeld)} ETH</div>
                  <div>Renter: {item.renter === ethers.ZeroAddress ? "None" : <span style={{ fontFamily: "monospace" }}>{item.renter.slice(0, 8)}...</span>}</div>
                  <div>Price/Day: {ethers.formatEther(item.ppd)} ETH</div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {item.status === 1 && item.renter.toLowerCase() === account.toLowerCase() && <button style={{ ...s.btnSmall, background: "#ffb86c", color: "#000" }} onClick={() => doTx("Returning", () => contract.returnItem(item.id))}>Return Item</button>}
                  {item.status === 2 && item.owner.toLowerCase() === account.toLowerCase() && <button style={{ ...s.btnSmall, background: "#50fa7b", color: "#000" }} onClick={() => doTx("Confirming", () => contract.confirmReturn(item.id))}>Confirm Return</button>}
                  {(item.status === 1 || item.status === 2) && (item.owner.toLowerCase() === account.toLowerCase() || item.renter.toLowerCase() === account.toLowerCase()) && <button style={{ ...s.btnSmall, background: "#ff5555", color: "#fff" }} onClick={() => doTx("Disputing", () => contract.raiseDispute(item.id))}>Raise Dispute</button>}
                  {item.status === 3 && <><button style={{ ...s.btnSmall, background: "#50fa7b", color: "#000" }} onClick={() => doTx("Resolving", () => contract.resolveDispute(item.id, true))}>Resolve → Renter</button><button style={{ ...s.btnSmall, background: "#ff5555", color: "#fff" }} onClick={() => doTx("Resolving", () => contract.resolveDispute(item.id, false))}>Resolve → Owner</button></>}
                </div>
              </div>
            ))}
        </div>
      </>}
      <div style={{ textAlign: "center", padding: 16, fontSize: 12, color: "#444" }}>CS218 — Programmable & Interoperable Blockchain · Decentralised Book Rental</div>
    </div>
  );
}

export default App;
