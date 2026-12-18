'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

interface Transaction {
  id: string;
  type: 'deposit' | 'withdrawal' | 'transfer';
  amount: number;
  asset: string;
  status: 'completed' | 'pending' | 'failed';
  date: string;
  counterparty?: string;
}

interface WalletBalance {
  asset: string;
  balance: number;
  usdValue: number;
}

const statusStyles: Record<Transaction['status'], string> = {
  completed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};

const typeLabels: Record<Transaction['type'], string> = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  transfer: 'Transfer',
};

export default function WalletPage() {
  const [balances, setBalances] = useState<WalletBalance[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [balancesRes, txRes] = await Promise.all([
          fetch('/api/wallet/balances'),
          fetch('/api/wallet/transactions'),
        ]);
        const balancesData = balancesRes.ok ? await balancesRes.json() : [];
        const txData = txRes.ok ? await txRes.json() : [];
        if (!cancelled) {
          setBalances(Array.isArray(balancesData) ? balancesData : []);
          setTransactions(Array.isArray(txData) ? txData : []);
        }
      } catch {
        if (!cancelled) {
          setBalances([]);
          setTransactions([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const totalUsd = balances.reduce((sum, b) => sum + b.usdValue, 0);

  return (
    <main className="mx-auto w-full max-w-5xl overflow-x-hidden px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Wallet</h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Manage your balances and recent transactions.
          </p>
        </div>
        <Link
          href="/transactions"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
        >
          View all transactions
        </Link>
      </header>

      <section aria-label="Wallet balances" className="mb-8">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Total balance</p>
          <p className="mt-1 break-words text-3xl font-bold text-gray-900 dark:text-white">
            ${totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>

          {loading ? (
            <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">Loading balances…</p>
          ) : balances.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">No balances available.</p>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {balances.map((balance) => (
                <li
                  key={balance.asset}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-gray-100 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-900/40"
                >
                  <span className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                    {balance.asset}
                  </span>
                  <span className="shrink-0 text-right text-sm text-gray-700 dark:text-gray-300">
                    <span className="block font-medium">{balance.balance}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      ${balance.usdValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-label="Recent transactions">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Recent transactions</h2>
        </div>

        {loading ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Loading transactions…</p>
        ) : transactions.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">No transactions yet.</p>
        ) : (
          <>
            {/* Card-based layout for mobile screens */}
            <ul className="space-y-3 md:hidden">
              {transactions.map((tx) => (
                <li
                  key={tx.id}
                  className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                        {typeLabels[tx.type]}
                        {tx.counterparty ? ` · ${tx.counterparty}` : ''}
                      </p>
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{tx.date}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${statusStyles[tx.status]}`}
                    >
                      {tx.status}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-gray-100 pt-3 dark:border-gray-700">
                    <span className="text-xs text-gray-500 dark:text-gray-400">{tx.asset}</span>
                    <span className="text-sm font-semibold text-gray-900 dark:text-white">
                      {tx.type === 'withdrawal' ? '-' : '+'}
                      {tx.amount} {tx.asset}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            {/* Table layout for tablet and desktop */}
            <div className="hidden overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800 md:block">
              <table className="w-full table-fixed text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-400">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Type</th>
                    <th scope="col" className="px-4 py-3 font-medium">Asset</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Amount</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status</th>
                    <th scope="col" className="px-4 py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="truncate px-4 py-3 text-gray-900 dark:text-white">
                        {typeLabels[tx.type]}
                        {tx.counterparty ? ` · ${tx.counterparty}` : ''}
                      </td>
                      <td className="truncate px-4 py-3 text-gray-600 dark:text-gray-300">{tx.asset}</td>
                      <td className="truncate px-4 py-3 text-right font-medium text-gray-900 dark:text-white">
                        {tx.type === 'withdrawal' ? '-' : '+'}
                        {tx.amount} {tx.asset}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${statusStyles[tx.status]}`}
                        >
                          {tx.status}
                        </span>
                      </td>
                      <td className="truncate px-4 py-3 text-gray-600 dark:text-gray-300">{tx.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
