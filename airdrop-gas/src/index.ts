import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import {
  createWalletClient,
  createPublicClient,
  http,
  parseEther,
  parseUnits,
  formatEther,
  isAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

dotenv.config();

// MockUSD ABI (only mint)
const mockUSDAbi = [
  {
    type: "function",
    name: "mint",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;

// Types
interface TransactionReport {
  address: string;
  bnbAmount: string;
  musdAmount: string;
  status: "success" | "partial" | "failed";
  bnbTxHash?: string;
  musdTxHash?: string;
  error?: string;
  timestamp: string;
}

interface Report {
  startTime: string;
  endTime?: string;
  totalAddresses: number;
  successCount: number;
  partialCount: number;
  failedCount: number;
  totalBnbSent: string;
  totalMusdMinted: string;
  transactions: TransactionReport[];
}

// Configuration
const PRIVATE_KEY = process.env.PRIVATE_KEY;
const RPC_URL =
  process.env.RPC_URL || "https://data-seed-prebsc-1-s3.bnbchain.org:8545";
const AMOUNT_PER_ADDRESS = process.env.AMOUNT_PER_ADDRESS || "0.001";
const MUSD_AMOUNT = process.env.MUSD_AMOUNT || "1000";
const MUSD_CONTRACT = process.env.MUSD_CONTRACT as `0x${string}`;
const DELAY_MS = parseInt(process.env.DELAY_MS || "1500", 10);
const ADDRESSES_FILE = path.join(__dirname, "../addresses.txt");
const REPORT_FILE = path.join(__dirname, "../report.json");

if (!PRIVATE_KEY) {
  console.error("Error: PRIVATE_KEY not found in .env");
  process.exit(1);
}
if (!MUSD_CONTRACT || !isAddress(MUSD_CONTRACT)) {
  console.error("Error: MUSD_CONTRACT not set or invalid in .env");
  process.exit(1);
}

const account = privateKeyToAccount(`0x${PRIVATE_KEY.replace("0x", "")}`);

const walletClient = createWalletClient({
  account,
  chain: bscTestnet,
  transport: http(RPC_URL),
});

const publicClient = createPublicClient({
  chain: bscTestnet,
  transport: http(RPC_URL),
});

function readAddresses(filePath: string): string[] {
  try {
    const content = fs.readFileSync(filePath, "utf-8");
    return content
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .filter((address) => isAddress(address));
  } catch (error) {
    console.error(`Error reading ${filePath}:`, error);
    return [];
  }
}

function loadExistingReport(): Report | null {
  try {
    if (fs.existsSync(REPORT_FILE)) {
      const content = fs.readFileSync(REPORT_FILE, "utf-8");
      return JSON.parse(content) as Report;
    }
    return null;
  } catch {
    return null;
  }
}

function getProcessedAddresses(report: Report | null): Set<string> {
  if (!report) return new Set();
  return new Set(
    report.transactions
      .filter((tx) => tx.status === "success")
      .map((tx) => tx.address.toLowerCase())
  );
}

function initializeReport(totalAddresses: number): Report {
  return {
    startTime: new Date().toISOString(),
    totalAddresses,
    successCount: 0,
    partialCount: 0,
    failedCount: 0,
    totalBnbSent: "0",
    totalMusdMinted: "0",
    transactions: [],
  };
}

function updateReport(report: Report) {
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), "utf-8");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function airdropToAddress(
  toAddress: string,
  bnbAmount: string,
  musdAmount: string,
  index: number,
  total: number
): Promise<TransactionReport> {
  const timestamp = new Date().toISOString();
  let bnbTxHash: string | undefined;
  let musdTxHash: string | undefined;
  let bnbOk = false;
  let musdOk = false;

  console.log(`\n[${index + 1}/${total}] ${toAddress}`);

  // 1. Send BNB
  try {
    console.log(`  Sending ${bnbAmount} tBNB...`);
    const hash = await walletClient.sendTransaction({
      to: toAddress as `0x${string}`,
      value: parseEther(bnbAmount),
    });
    bnbTxHash = hash;
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    bnbOk = receipt.status === "success";
    console.log(bnbOk ? `  BNB OK: ${hash}` : `  BNB reverted`);
  } catch (error: any) {
    console.log(`  BNB failed: ${error.message?.slice(0, 100)}`);
  }

  // 2. Mint mUSD
  try {
    console.log(`  Minting ${musdAmount} mUSD...`);
    const hash = await walletClient.writeContract({
      address: MUSD_CONTRACT,
      abi: mockUSDAbi,
      functionName: "mint",
      args: [toAddress as `0x${string}`, parseUnits(musdAmount, 18)],
    });
    musdTxHash = hash;
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    musdOk = receipt.status === "success";
    console.log(musdOk ? `  mUSD OK: ${hash}` : `  mUSD reverted`);
  } catch (error: any) {
    console.log(`  mUSD failed: ${error.message?.slice(0, 100)}`);
  }

  const status =
    bnbOk && musdOk ? "success" : bnbOk || musdOk ? "partial" : "failed";
  console.log(`  Result: ${status}`);

  return {
    address: toAddress,
    bnbAmount,
    musdAmount,
    status,
    bnbTxHash,
    musdTxHash,
    error: !bnbOk && !musdOk ? "Both transactions failed" : undefined,
    timestamp,
  };
}

async function main() {
  console.log("Airdrop tBNB + mUSD (BSC Testnet)\n");
  console.log("Config:");
  console.log(`  Network: BSC Testnet (${bscTestnet.id})`);
  console.log(`  Wallet: ${account.address}`);
  console.log(`  BNB per address: ${AMOUNT_PER_ADDRESS}`);
  console.log(`  mUSD per address: ${MUSD_AMOUNT}`);
  console.log(`  mUSD contract: ${MUSD_CONTRACT}`);
  console.log(`  Delay: ${DELAY_MS}ms\n`);

  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`  Balance: ${formatEther(balance)} tBNB\n`);

  const allAddresses = readAddresses(ADDRESSES_FILE);
  if (allAddresses.length === 0) {
    console.error("No valid addresses found in addresses.txt");
    process.exit(1);
  }
  console.log(`Found ${allAddresses.length} addresses\n`);

  // Checkpoint
  const existingReport = loadExistingReport();
  const processedAddresses = getProcessedAddresses(existingReport);

  let report: Report;
  let addressesToProcess: string[];

  if (existingReport && processedAddresses.size > 0) {
    console.log(`Checkpoint: ${processedAddresses.size} already processed`);
    addressesToProcess = allAddresses.filter(
      (a) => !processedAddresses.has(a.toLowerCase())
    );
    report = existingReport;
    report.endTime = undefined;
  } else {
    addressesToProcess = allAddresses;
    report = initializeReport(allAddresses.length);
  }

  if (addressesToProcess.length === 0) {
    console.log("All addresses already processed!");
    return;
  }

  const totalRequired =
    parseFloat(AMOUNT_PER_ADDRESS) * addressesToProcess.length + 0.01;
  if (parseFloat(formatEther(balance)) < totalRequired) {
    console.error(
      `Insufficient balance! Need ~${totalRequired} tBNB (including gas)`
    );
    process.exit(1);
  }

  console.log(`Processing ${addressesToProcess.length} addresses...\n`);
  console.log("=".repeat(70));

  for (let i = 0; i < addressesToProcess.length; i++) {
    const txReport = await airdropToAddress(
      addressesToProcess[i],
      AMOUNT_PER_ADDRESS,
      MUSD_AMOUNT,
      i,
      addressesToProcess.length
    );

    report.transactions.push(txReport);
    if (txReport.status === "success") {
      report.successCount++;
      report.totalBnbSent = (
        parseFloat(report.totalBnbSent) + parseFloat(AMOUNT_PER_ADDRESS)
      ).toString();
      report.totalMusdMinted = (
        parseFloat(report.totalMusdMinted) + parseFloat(MUSD_AMOUNT)
      ).toString();
    } else if (txReport.status === "partial") {
      report.partialCount++;
    } else {
      report.failedCount++;
    }

    report.totalAddresses = Math.max(
      new Set(report.transactions.map((tx) => tx.address.toLowerCase())).size,
      allAddresses.length
    );
    updateReport(report);

    if (i < addressesToProcess.length - 1) {
      await delay(DELAY_MS);
    }
    console.log("=".repeat(70));
  }

  report.endTime = new Date().toISOString();
  updateReport(report);

  console.log("\n\nAirdrop complete!\n");
  console.log(`  Success: ${report.successCount}`);
  console.log(`  Partial: ${report.partialCount}`);
  console.log(`  Failed: ${report.failedCount}`);
  console.log(`  Total BNB sent: ${report.totalBnbSent}`);
  console.log(`  Total mUSD minted: ${report.totalMusdMinted}`);
  console.log(`\nReport: ${REPORT_FILE}`);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
