'use client';

import { useEffect, useState } from 'react';

interface Transaction {
  id: string;
  type: 'send' | 'receive' | 'swap';
  amount: string;
  asset: string;
  status: 'completed' | 'pending' | 'failed';
  date: string;
  counterparty: string;
}

const STATUS_STYLES: Record<Transaction['status'], string> = {
  completed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/transactions');
        if (!res.ok) throw new Error('Failed to load transactions');
        const data = await res.json();
        if (!cancelled) setTransactions(Array.isArray(data) ? data : data.transactions ?? []);
      } catch {
        if (!cancelled) setTransactions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto w-full max-w-5xl overflow-x-hidden px-4 py-6 sm:px-6">
      <h1 className="mb-4 text-xl font-semibold sm:text-2xl">Transactions</h1>

      {loading ? (
        <p className="text-sm text-gray-500">Loading transactions…</p>
      ) : transactions.length === 0 ? (
        <p className="text-sm text-gray-500">No transactions found.</p>
      ) : (
        <>
          {/* Card-based layout on mobile (< 640px) */}
          <ul className="space-y-3 sm:hidden" aria-label="Transactions">
            {transactions.map((tx) => (
              <li
                key={tx.id}
                className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium capitalize">
                      {tx.type} {tx.asset}
                    </p>
                    <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                      {tx.counterparty}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[tx.status]}`}
                  >
                    {tx.status}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{tx.amount}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{tx.date}</span>
                </div>
              </li>
            ))}
          </ul>

          {/* Table layout on larger screens (>= 640px) */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Asset</th>
                  <th className="px-3 py-2 font-medium">Counterparty</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Date</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="border-b border-gray-100 dark:border-gray-800"
                  >
                    <td className="px-3 py-2 capitalize">{tx.type}</td>
                    <td className="px-3 py-2 font-semibold">{tx.amount}</td>
                    <td className="px-3 py-2">{tx.asset}</td>
                    <td className="px-3 py-2">{tx.counterparty}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[tx.status]}`}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-500 dark:text-gray-400">{tx.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
