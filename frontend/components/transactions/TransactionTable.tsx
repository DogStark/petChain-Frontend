import React from 'react';

export interface Transaction {
  id: string;
  type: string;
  amount: number | string;
  status?: string;
  date?: string;
  hash?: string;
  asset?: string;
  [key: string]: unknown;
}

interface TransactionTableProps {
  transactions: Transaction[];
  onRowClick?: (transaction: Transaction) => void;
  emptyMessage?: string;
}

const formatAmount = (amount: number | string): string => {
  const value = typeof amount === 'number' ? amount : Number(amount);
  if (Number.isNaN(value)) return String(amount);
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 7,
  });
};

const TransactionTable: React.FC<TransactionTableProps> = ({
  transactions,
  onRowClick,
  emptyMessage = 'No transactions found',
}) => {
  if (!transactions || transactions.length === 0) {
    return (
      <div className="w-full rounded-lg border border-gray-200 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="w-full">
      {/* Mobile: card-based layout */}
      <ul className="flex flex-col gap-3 md:hidden" data-testid="transaction-cards">
        {transactions.map((tx) => (
          <li key={tx.id}>
            <button
              type="button"
              onClick={() => onRowClick?.(tx)}
              disabled={!onRowClick}
              className="flex min-h-[44px] w-full flex-col gap-2 rounded-lg border border-gray-200 bg-white p-4 text-left transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-default dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold capitalize text-gray-900 dark:text-gray-100">
                  {tx.type}
                </span>
                <span className="shrink-0 text-sm font-medium text-gray-900 dark:text-gray-100">
                  {formatAmount(tx.amount)}
                  {tx.asset ? ` ${tx.asset}` : ''}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                {tx.status && (
                  <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 capitalize dark:bg-gray-700">
                    {tx.status}
                  </span>
                )}
                {tx.date && <span className="truncate">{tx.date}</span>}
              </div>
              {tx.hash && (
                <span className="truncate font-mono text-xs text-gray-400 dark:text-gray-500">
                  {tx.hash}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {/* Desktop: table layout */}
      <div className="hidden w-full overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500 dark:border-gray-700 dark:text-gray-400">
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Hash</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr
                key={tx.id}
                onClick={() => onRowClick?.(tx)}
                className={`border-b border-gray-100 dark:border-gray-800 ${
                  onRowClick ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700' : ''
                }`}
              >
                <td className="px-4 py-3 capitalize text-gray-900 dark:text-gray-100">{tx.type}</td>
                <td className="px-4 py-3 text-gray-900 dark:text-gray-100">
                  {formatAmount(tx.amount)}
                  {tx.asset ? ` ${tx.asset}` : ''}
                </td>
                <td className="px-4 py-3">
                  {tx.status ? (
                    <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs capitalize text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                      {tx.status}
                    </span>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-gray-600 dark:text-gray-300">
                  {tx.date ?? '—'}
                </td>
                <td className="max-w-[160px] truncate px-4 py-3 font-mono text-xs text-gray-500 dark:text-gray-400">
                  {tx.hash ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default TransactionTable;
