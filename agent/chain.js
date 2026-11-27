import { keccak256, stringToHex } from "viem";

const PAY_ABI = [
  {
    type: "function",
    name: "pay",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payee", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "invoiceId", type: "bytes32" },
    ],
    outputs: [
      { name: "day", type: "uint256" },
      { name: "spent", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "kill",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "killed",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "spentToday",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
];

export function invoiceIdToBytes32(id) {
  return keccak256(stringToHex(id));
}

export function configuredForChain(cfg) {
  return Boolean(cfg.paydayGuardAddress && cfg.agentPrivateKey && cfg.chainRpcUrl);
}

async function clients(cfg) {
  const { createPublicClient, createWalletClient, http, defineChain } = await import("viem");
  const { privateKeyToAccount } = await import("viem/accounts");
  const key = cfg.agentPrivateKey.startsWith("0x") ? cfg.agentPrivateKey : `0x${cfg.agentPrivateKey}`;
  const account = privateKeyToAccount(key);
  const chain = defineChain({
    id: cfg.chainId,
    name: `chain-${cfg.chainId}`,
    nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [cfg.chainRpcUrl] } },
  });
  const transport = http(cfg.chainRpcUrl);
  return {
    account,
    publicClient: createPublicClient({ chain, transport }),
    walletClient: createWalletClient({ account, chain, transport }),
  };
}

export async function payOnChain(cfg, decision) {
  const { publicClient, walletClient, account } = await clients(cfg);
  const invoiceId = invoiceIdToBytes32(decision.invoiceId);
  const hash = await walletClient.writeContract({
    account,
    address: cfg.paydayGuardAddress,
    abi: PAY_ABI,
    functionName: "pay",
    args: [decision.payee, BigInt(decision.amount), invoiceId],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return {
    mode: "chain",
    hash,
    blockNumber: receipt.blockNumber ? Number(receipt.blockNumber) : null,
    status: receipt.status,
  };
}

export async function killOnChain(cfg) {
  if (!configuredForChain(cfg)) return { mode: "local" };
  const { publicClient, walletClient, account } = await clients(cfg);
  const hash = await walletClient.writeContract({
    account,
    address: cfg.paydayGuardAddress,
    abi: PAY_ABI,
    functionName: "kill",
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { mode: "chain", hash, status: receipt.status };
}

export async function readChainStatus(cfg) {
  if (!configuredForChain(cfg)) return null;
  try {
    const { publicClient } = await clients(cfg);
    const [killed, spentToday] = await Promise.all([
      publicClient.readContract({ address: cfg.paydayGuardAddress, abi: PAY_ABI, functionName: "killed" }),
      publicClient.readContract({ address: cfg.paydayGuardAddress, abi: PAY_ABI, functionName: "spentToday" }),
    ]);
    return { killed, spentToday: Number(spentToday) };
  } catch {
    return { error: "chain-unreachable" };
  }
}
