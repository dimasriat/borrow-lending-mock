import { useState, useEffect, useRef } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
  useAccount,
  useBalance,
} from "wagmi";
import { formatEther, parseEther } from "viem";
import { lendingPoolAbi } from "./abi/LendingPool";
import { mockUSDAbi } from "./abi/MockUSD";
import "./App.css";

const POOL_ADDRESS = "0xdcD0b86B7950e45c4280cD541714a7ed7f1AbEc7" as const;
const MUSD_ADDRESS = "0x8f5B45376e5Ed3d8AE55Ad0F18d33406A967A798" as const;

function fmt(val: bigint | undefined, decimals = 4): string {
  if (val === undefined || val === 0n) return "0";
  return parseFloat(formatEther(val)).toFixed(decimals);
}

function fmtTick(val: bigint | undefined): string {
  if (val === undefined || val === 0n) return "0";
  return parseFloat(formatEther(val)).toFixed(10);
}

function fmtUSD(val: bigint | undefined): string {
  if (val === undefined || val === 0n) return "$0.00";
  return "$" + (parseFloat(formatEther(val)) * 600).toFixed(2);
}

type ModalType = "supply" | "withdraw" | "borrow" | "repay" | null;

function App() {
  const { isConnected, address } = useAccount();
  const { data: bnbBalance } = useBalance({ address });

  const { data: position, refetch: refetchPosition } = useReadContract({
    address: POOL_ADDRESS, abi: lendingPoolAbi, functionName: "getUserPosition",
    args: address ? [address] : undefined, query: { enabled: !!address },
  });
  const { refetch: refetchHF } = useReadContract({
    address: POOL_ADDRESS, abi: lendingPoolAbi, functionName: "healthFactor",
    args: address ? [address] : undefined, query: { enabled: !!address },
  });
  const { refetch: refetchMaxBorrow } = useReadContract({
    address: POOL_ADDRESS, abi: lendingPoolAbi, functionName: "getMaxBorrowAmount",
    args: address ? [address] : undefined, query: { enabled: !!address },
  });
  const { data: musdBalance, refetch: refetchMusd } = useReadContract({
    address: MUSD_ADDRESS, abi: mockUSDAbi, functionName: "balanceOf",
    args: address ? [address] : undefined, query: { enabled: !!address },
  });
  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: MUSD_ADDRESS, abi: mockUSDAbi, functionName: "allowance",
    args: address ? [address, POOL_ADDRESS] : undefined, query: { enabled: !!address },
  });

  const refetchAll = () => {
    refetchPosition(); refetchHF(); refetchMaxBorrow(); refetchMusd(); refetchAllowance();
  };

  // Modal state
  const [modal, setModal] = useState<ModalType>(null);
  const [modalAmt, setModalAmt] = useState("");

  const openModal = (type: ModalType) => { setModal(type); setModalAmt(""); };
  const closeModal = () => { setModal(null); setModalAmt(""); };
  const setAmtSafe = (val: string) => setModalAmt(val.replace(",", "."));

  // Write hooks
  const { writeContract: doDeposit, data: depositHash, isPending: depositPending, error: depositError } = useWriteContract();
  const { writeContract: doWithdraw, data: withdrawHash, isPending: withdrawPending, error: withdrawError } = useWriteContract();
  const { writeContract: doBorrow, data: borrowHash, isPending: borrowPending, error: borrowError } = useWriteContract();
  const { writeContract: doRepay, data: repayHash, isPending: repayPending, error: repayError } = useWriteContract();
  const { writeContract: doApprove, data: approveHash, isPending: approvePending, error: approveError } = useWriteContract();

  const depositReceipt = useWaitForTransactionReceipt({ hash: depositHash });
  const withdrawReceipt = useWaitForTransactionReceipt({ hash: withdrawHash });
  const borrowReceipt = useWaitForTransactionReceipt({ hash: borrowHash });
  const repayReceipt = useWaitForTransactionReceipt({ hash: repayHash });
  const approveReceipt = useWaitForTransactionReceipt({ hash: approveHash });

  // Close modal & refetch on tx success
  useEffect(() => {
    if (depositReceipt.isSuccess || withdrawReceipt.isSuccess || borrowReceipt.isSuccess || repayReceipt.isSuccess || approveReceipt.isSuccess) {
      refetchAll();
      // Close modal on non-approve success
      if (depositReceipt.isSuccess || withdrawReceipt.isSuccess || borrowReceipt.isSuccess || repayReceipt.isSuccess) {
        closeModal();
      }
    }
  }, [depositReceipt.isSuccess, withdrawReceipt.isSuccess, borrowReceipt.isSuccess, repayReceipt.isSuccess, approveReceipt.isSuccess]);

  // Ticking logic
  const baseCollateral = position ? (position as [bigint, bigint, bigint])[0] : 0n;
  const baseBorrowed = position ? (position as [bigint, bigint, bigint])[1] : 0n;

  const DEPOSIT_RATE_BPS = 300n;
  const BORROW_RATE_BPS = 500n;
  const BPS = 10000n;
  const SECONDS_PER_YEAR = 365n * 24n * 60n * 60n;

  const fetchTimeRef = useRef(Date.now());
  const [tick, setTick] = useState(0);

  useEffect(() => { fetchTimeRef.current = Date.now(); }, [baseCollateral, baseBorrowed]);
  useEffect(() => {
    if (baseCollateral === 0n && baseBorrowed === 0n) return;
    const interval = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(interval);
  }, [baseCollateral, baseBorrowed]);

  const elapsedSec = BigInt(Math.floor((Date.now() - fetchTimeRef.current) / 1000));
  const collateral = baseCollateral > 0n
    ? baseCollateral + (baseCollateral * DEPOSIT_RATE_BPS * elapsedSec) / (BPS * SECONDS_PER_YEAR) : 0n;
  const borrowed = baseBorrowed > 0n
    ? baseBorrowed + (baseBorrowed * BORROW_RATE_BPS * elapsedSec) / (BPS * SECONDS_PER_YEAR) : 0n;

  const hfLive = borrowed === 0n ? undefined : (collateral * 600n * 100n) / borrowed;
  const hfValue = borrowed === 0n ? (baseCollateral > 0n ? 99999n : undefined) : hfLive;
  const hfDisplay = hfValue === undefined ? "--" : hfValue > 10000n ? "Safe" : (Number(hfValue) / 100).toFixed(2);
  const hfClass = hfValue === undefined || hfValue > 10000n ? "hf-safe" : hfValue >= 150n ? "hf-ok" : hfValue >= 120n ? "hf-warn" : "hf-danger";
  void tick;

  // Approve check for repay
  const repayAmtParsed = modal === "repay" && modalAmt ? parseEther(modalAmt) : 0n;
  const needsApprove = allowance !== undefined && repayAmtParsed > 0n && repayAmtParsed > (allowance as bigint);

  // Handlers
  const handleSubmit = () => {
    if (!modalAmt) return;
    const amt = parseEther(modalAmt);
    if (modal === "supply") {
      doDeposit({ address: POOL_ADDRESS, abi: lendingPoolAbi, functionName: "depositCollateral", value: amt });
    } else if (modal === "withdraw") {
      doWithdraw({ address: POOL_ADDRESS, abi: lendingPoolAbi, functionName: "withdrawCollateral", args: [amt] });
    } else if (modal === "borrow") {
      doBorrow({ address: POOL_ADDRESS, abi: lendingPoolAbi, functionName: "borrow", args: [amt] });
    } else if (modal === "repay") {
      if (needsApprove) {
        doApprove({ address: MUSD_ADDRESS, abi: mockUSDAbi, functionName: "approve", args: [POOL_ADDRESS, amt] });
      } else {
        doRepay({ address: POOL_ADDRESS, abi: lendingPoolAbi, functionName: "repay", args: [amt] });
      }
    }
  };

  const activeTxHash = modal === "supply" ? depositHash
    : modal === "withdraw" ? withdrawHash
    : modal === "borrow" ? borrowHash
    : modal === "repay" ? (needsApprove ? approveHash : repayHash)
    : undefined;

  // Write errors (simulation/wallet reject) + receipt errors (on-chain revert)
  const activeWriteError = modal === "supply" ? depositError
    : modal === "withdraw" ? withdrawError
    : modal === "borrow" ? borrowError
    : modal === "repay" ? (needsApprove ? approveError : repayError)
    : null;

  const activeReceiptError = modal === "supply" ? depositReceipt.error
    : modal === "withdraw" ? withdrawReceipt.error
    : modal === "borrow" ? borrowReceipt.error
    : modal === "repay" ? (needsApprove ? approveReceipt.error : repayReceipt.error)
    : null;

  const activeError = activeWriteError || activeReceiptError;

  const isPending = modal === "supply" ? depositPending : modal === "withdraw" ? withdrawPending : modal === "borrow" ? borrowPending : modal === "repay" ? (needsApprove ? approvePending : repayPending) : false;
  const isConfirming = modal === "supply" ? depositReceipt.isLoading : modal === "withdraw" ? withdrawReceipt.isLoading : modal === "borrow" ? borrowReceipt.isLoading : modal === "repay" ? (needsApprove ? approveReceipt.isLoading : repayReceipt.isLoading) : false;

  // All MAX values use ticking values so they match what the user sees
  const musdBal = musdBalance as bigint | undefined;

  // Repay MAX: min(wallet mUSD balance, ticking debt)
  const repayMax = musdBal !== undefined && borrowed > 0n
    ? (musdBal < borrowed ? musdBal : borrowed)
    : 0n;

  // Withdraw MAX: must keep enough collateral to back debt at 150% ratio
  // Contract check: remaining * 600 * 100 >= borrowed * 150
  // => remaining >= borrowed * 150 / 60000
  const requiredCollateral = borrowed > 0n
    ? (borrowed * 150n) / 60000n + 1n  // +1 wei rounding safety
    : 0n;
  const maxWithdraw = collateral > requiredCollateral
    ? collateral - requiredCollateral
    : 0n;

  // Borrow MAX: (collateral * 600 * 100 / 150) - debt, using ticking values
  const maxBorrowLive = collateral > 0n
    ? (() => {
        const maxDebt = (collateral * 600n * 100n) / 150n;
        return maxDebt > borrowed ? maxDebt - borrowed : 0n;
      })()
    : 0n;

  const modalConfig: Record<string, { title: string; unit: string; placeholder: string; btnLabel: string; btnClass: string; info?: string; max: string }> = {
    supply: { title: "Supply BNB", unit: "BNB", placeholder: "0.00", btnLabel: "Supply", btnClass: "", info: `Wallet: ${bnbBalance ? parseFloat(formatEther(bnbBalance.value)).toFixed(4) : "0"} tBNB`, max: bnbBalance ? formatEther(bnbBalance.value) : "0" },
    withdraw: { title: "Withdraw BNB", unit: "BNB", placeholder: "0.00", btnLabel: "Withdraw", btnClass: "btn-secondary", info: borrowed > 0n && maxWithdraw === 0n ? `Repay your debt first to unlock collateral` : `Deposited: ${fmt(collateral)} BNB${borrowed > 0n ? ` (${fmt(requiredCollateral)} locked as collateral)` : ""}`, max: maxWithdraw > 0n ? formatEther(maxWithdraw) : "0" },
    borrow: { title: "Borrow mUSD", unit: "mUSD", placeholder: "0", btnLabel: "Borrow", btnClass: "", info: `Available: ${fmt(maxBorrowLive)} mUSD`, max: maxBorrowLive > 0n ? formatEther(maxBorrowLive) : "0" },
    repay: { title: "Repay mUSD", unit: "mUSD", placeholder: "0", btnLabel: needsApprove ? "Approve" : "Repay", btnClass: needsApprove ? "btn-approve" : "btn-secondary", info: `Wallet: ${fmt(musdBal)} mUSD | Debt: ${fmt(borrowed)} mUSD`, max: repayMax > 0n ? formatEther(repayMax) : "0" },
  };

  const cfg = modal ? modalConfig[modal] : null;

  return (
    <div className="container">
      <div className="header">
        <h1>Lending Protocol</h1>
        <ConnectButton showBalance={false} />
      </div>

      {isConnected && (
        <>
          <div className="wallet-banner">
            <span>Wallet:</span>
            <span className="wallet-bal">{bnbBalance ? parseFloat(formatEther(bnbBalance.value)).toFixed(4) : "0"} tBNB</span>
            <span className="wallet-sep">|</span>
            <span className="wallet-bal">{fmt(musdBalance as bigint | undefined)} mUSD</span>
          </div>

          {/* Dashboard */}
          <div className="dashboard">
            <div className="dash-item">
              <span className="dash-label">Net Worth</span>
              <span className="dash-value">{fmtUSD(collateral)}</span>
            </div>
            <div className="dash-item">
              <span className="dash-label">Health Factor</span>
              <span className={`dash-value ${hfClass}`}>{hfDisplay}</span>
            </div>
            <div className="dash-item">
              <span className="dash-label">Collateral</span>
              <span className="dash-value tick-value">{fmtTick(collateral)} BNB</span>
              <span className="dash-sub">{fmtUSD(collateral)}</span>
            </div>
            <div className="dash-item">
              <span className="dash-label">Debt</span>
              <span className="dash-value tick-value">{fmtTick(borrowed)} mUSD</span>
              <span className="dash-sub">Max borrow: {fmt(maxBorrowLive)} mUSD</span>
            </div>
          </div>

          {/* Supply / Borrow panels */}
          <div className="panels">
            <div className="panel">
              <div className="panel-header">
                <h3 className="panel-title">Supply</h3>
                <span className="panel-apy">APY 3%</span>
              </div>
              <div className="panel-body">
                <div className="panel-row">
                  <span className="panel-row-label">Your collateral</span>
                  <span className="panel-row-value tick-value">{fmtTick(collateral)} BNB</span>
                </div>
                <div className="panel-row">
                  <span className="panel-row-label">USD value</span>
                  <span className="panel-row-value">{fmtUSD(collateral)}</span>
                </div>
                <hr className="panel-divider" />
                <div className="panel-buttons">
                  <button className="btn-action btn-panel" onClick={() => openModal("supply")}>Supply</button>
                  <button className="btn-action btn-panel btn-secondary" onClick={() => openModal("withdraw")}>Withdraw</button>
                </div>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <h3 className="panel-title">Borrow</h3>
                <span className="panel-apy" style={{ color: "#e6a817" }}>APY 5%</span>
              </div>
              <div className="panel-body">
                <div className="panel-row">
                  <span className="panel-row-label">Your debt</span>
                  <span className="panel-row-value tick-value">{fmtTick(borrowed)} mUSD</span>
                </div>
                <div className="panel-row">
                  <span className="panel-row-label">Available to borrow</span>
                  <span className="panel-row-value">{fmt(maxBorrowLive)} mUSD</span>
                </div>
                <hr className="panel-divider" />
                <div className="panel-buttons">
                  <button className="btn-action btn-panel" onClick={() => openModal("borrow")}>Borrow</button>
                  <button className="btn-action btn-panel btn-secondary" onClick={() => openModal("repay")}>Repay</button>
                </div>
              </div>
            </div>
          </div>

          {/* Info bar */}
          <div className="info-bar">
            <div className="info-item"><span>BNB Price</span> <span>$600</span></div>
            <div className="info-item"><span>Collateral Ratio</span> <span>150%</span></div>
            <div className="info-item"><span>Deposit APY</span> <span>3%</span></div>
            <div className="info-item"><span>Borrow APY</span> <span>5%</span></div>
          </div>
        </>
      )}

      {/* How it works */}
      <div className="how-section">
        <h2>How It Works</h2>
        <div className="flow-steps">
          <div className="flow-step"><div className="step-number">1</div><div className="step-content"><h4>Connect Wallet</h4><p>Connect MetaMask to BSC Testnet</p></div></div>
          <div className="flow-step"><div className="step-number">2</div><div className="step-content"><h4>Supply BNB</h4><p>Deposit tBNB as collateral — earns 3% APY</p></div></div>
          <div className="flow-step"><div className="step-number">3</div><div className="step-content"><h4>Borrow mUSD</h4><p>Borrow up to 66% of collateral value</p></div></div>
          <div className="flow-step"><div className="step-number">4</div><div className="step-content"><h4>Repay & Withdraw</h4><p>Approve + Repay debt, then withdraw BNB</p></div></div>
        </div>
        <div className="how-details">
          <div className="how-detail"><span className="how-detail-label">Collateral Ratio</span><span>150% — deposit $1.50 of BNB per $1 borrowed</span></div>
          <div className="how-detail"><span className="how-detail-label">Supply APY</span><span>3% — your BNB collateral grows over time</span></div>
          <div className="how-detail"><span className="how-detail-label">Borrow APY</span><span>5% — interest accrues on your mUSD debt</span></div>
          <div className="how-detail"><span className="how-detail-label">Repay Flow</span><span>2 txs: Approve mUSD spending, then Repay</span></div>
          <div className="how-detail"><span className="how-detail-label">Health Factor</span><span><span className="hf-safe">Safe (&gt;1.5)</span> / <span className="hf-warn">Warning (1.2–1.5)</span> / <span className="hf-danger">Danger (&lt;1.2)</span></span></div>
        </div>
      </div>

      {!isConnected && (
        <div className="connect-prompt">
          <p>Connect your wallet to start using the lending protocol.</p>
        </div>
      )}

      {/* Modal */}
      {modal && cfg && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{cfg.title}</h3>
              <button className="modal-close" onClick={closeModal}>&times;</button>
            </div>
            <div className="modal-body">
              {cfg.info && <p className="modal-info">{cfg.info}</p>}
              <div className="modal-input-wrapper">
                <input
                  type="number"
                  placeholder={cfg.placeholder}
                  value={modalAmt}
                  onChange={(e) => setAmtSafe(e.target.value)}
                  step={cfg.unit === "BNB" ? "0.01" : "1"}
                  autoFocus
                />
                <button className="btn-max" onClick={() => setModalAmt(cfg.max)}>MAX</button>
                <span className="modal-input-unit">{cfg.unit}</span>
              </div>
              <button
                className={`btn-action btn-modal ${cfg.btnClass}`}
                onClick={handleSubmit}
                disabled={isPending || isConfirming || !modalAmt}
              >
                {isPending ? "Confirming..." : isConfirming ? "Waiting..." : cfg.btnLabel}
              </button>
              {activeTxHash && (
                <div className="modal-tx">
                  <span>Tx: </span>
                  <a href={`https://testnet.bscscan.com/tx/${activeTxHash}`} target="_blank" rel="noopener noreferrer">
                    {activeTxHash.slice(0, 10)}...{activeTxHash.slice(-8)}
                  </a>
                </div>
              )}
              {activeError && (
                <div className="modal-error">
                  {activeError.message?.includes("User rejected") || activeError.message?.includes("User denied")
                    ? "Transaction rejected by user"
                    : activeError.message?.includes("gas limit too high") || activeError.message?.includes("execution reverted")
                      ? "Transaction would fail. Check your amount — you may be trying to withdraw/borrow more than allowed."
                      : activeError.message?.match(/reason: (.+?)(?:\n|$)/)?.[1]
                        || activeError.message?.slice(0, 150)
                        || "Transaction failed"}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
