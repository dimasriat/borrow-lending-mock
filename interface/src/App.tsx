import { useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
  useAccount,
  useBalance,
} from "wagmi";
import { formatEther } from "viem";
import { counterAbi } from "./abi/Counter";
import "./App.css";

const CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3" as const;

function App() {
  const [newNumber, setNewNumber] = useState("");
  const { isConnected, address } = useAccount();
  const { data: balance } = useBalance({ address });

  const { data: currentNumber, refetch } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: counterAbi,
    functionName: "number",
  });

  const {
    writeContract: increment,
    data: incrementHash,
    isPending: isIncrementing,
  } = useWriteContract();

  const {
    writeContract: setNumber,
    data: setNumberHash,
    isPending: isSettingNumber,
  } = useWriteContract();

  const { isLoading: isIncrementConfirming } = useWaitForTransactionReceipt({
    hash: incrementHash,
    onReplaced: () => refetch(),
  });

  const { isLoading: isSetNumberConfirming } = useWaitForTransactionReceipt({
    hash: setNumberHash,
    onReplaced: () => refetch(),
  });

  // Refetch when transactions confirm
  const waitIncrement = useWaitForTransactionReceipt({ hash: incrementHash });
  const waitSetNumber = useWaitForTransactionReceipt({ hash: setNumberHash });

  if (waitIncrement.isSuccess || waitSetNumber.isSuccess) {
    refetch();
  }

  const handleIncrement = () => {
    increment({
      address: CONTRACT_ADDRESS,
      abi: counterAbi,
      functionName: "increment",
    });
  };

  const handleSetNumber = () => {
    if (!newNumber) return;
    setNumber({
      address: CONTRACT_ADDRESS,
      abi: counterAbi,
      functionName: "setNumber",
      args: [BigInt(newNumber)],
    });
  };

  return (
    <div className="container">
      <div className="header">
        <h1>Counter DApp</h1>
        <ConnectButton showBalance={false} />
      </div>

      {isConnected && balance && (
        <div className="balance">
          Balance: {parseFloat(formatEther(balance.value)).toFixed(4)} {balance.symbol}
        </div>
      )}

      <div className="card">
        <h2>
          Current Number:{" "}
          <span className="number">
            {currentNumber !== undefined ? currentNumber.toString() : "—"}
          </span>
        </h2>

        {isConnected && (
          <div className="actions">
            <button
              onClick={handleIncrement}
              disabled={isIncrementing || isIncrementConfirming}
            >
              {isIncrementing
                ? "Confirming..."
                : isIncrementConfirming
                  ? "Waiting..."
                  : "Increment"}
            </button>

            <div className="set-number">
              <input
                type="number"
                placeholder="Enter number"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
              />
              <button
                onClick={handleSetNumber}
                disabled={isSettingNumber || isSetNumberConfirming || !newNumber}
              >
                {isSettingNumber
                  ? "Confirming..."
                  : isSetNumberConfirming
                    ? "Waiting..."
                    : "Set Number"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
