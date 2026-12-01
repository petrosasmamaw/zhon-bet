import React, { useEffect } from 'react';
import { History, Plane, Bird, Volleyball, Wallet, Dices, TrendingUp, Coins, Disc3, CircleDot, Triangle, LayoutGrid, Bomb, Castle, Spade } from 'lucide-react';
import { useWallet } from '../context/WalletContext.js';
import { Modal } from './ui/Modal.js';

const GameIcon: React.FC<{ game?: string }> = ({ game }) => {
  const Icon = ({ jetx: Plane, chicken: Bird, sports: Volleyball, dice: Dices, limbo: TrendingUp, coinflip: Coins, wheel: Disc3, roulette: CircleDot, plinko: Triangle, keno: LayoutGrid, mines: Bomb, tower: Castle, hilo: Spade } as Record<string, typeof Wallet>)[game ?? ''] ?? Wallet;
  return (
    <span className="w-7 h-7 rounded-full bg-ink-700 text-ink-300 grid place-items-center shrink-0">
      <Icon className="w-3.5 h-3.5" />
    </span>
  );
};

export const LedgerModal: React.FC = () => {
  const { isLedgerOpen, setIsLedgerOpen, transactions, refreshLedger } = useWallet();

  useEffect(() => {
    if (isLedgerOpen) {
      refreshLedger();
    }
  }, [isLedgerOpen, refreshLedger]);

  if (!isLedgerOpen) return null;

  return (
    <Modal
      icon={History}
      title="Transactions"
      subtitle="Every bet, payout and deposit, recorded by the server"
      width="max-w-3xl"
      onClose={() => setIsLedgerOpen(false)}
      footer={<span className="text-xs text-ink-400">Showing latest {transactions.length} entries</span>}
    >
      {transactions.length === 0 ? (
        <div className="py-12 flex flex-col items-center gap-3 text-center">
          <span className="w-12 h-12 rounded-full bg-ink-700 text-ink-400 grid place-items-center"><History className="w-5 h-5" /></span>
          <p className="text-sm text-ink-400">No transactions yet. Place a bet to see it here.</p>
        </div>
      ) : (
        <div className="-mx-5 -my-5">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-ink-800 z-10">
              <tr className="text-[11px] uppercase tracking-wider text-ink-400 border-b border-ink-700">
                <th className="py-2.5 pl-5 pr-3 font-semibold">Game</th>
                <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Time</th>
                <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                <th className="py-2.5 px-3 font-semibold text-right hidden sm:table-cell">Multiplier</th>
                <th className="py-2.5 px-3 font-semibold text-right">Profit</th>
                <th className="py-2.5 pl-3 pr-5 font-semibold text-right hidden md:table-cell">Balance</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx, i) => {
                const dateStr = new Date(tx.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                const profit = tx.profit !== undefined ? tx.profit : tx.amount;
                return (
                  <tr key={tx.id} className={i % 2 ? 'bg-ink-850/60' : ''}>
                    <td className="py-2.5 pl-5 pr-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GameIcon game={tx.game} />
                        <span className="font-semibold text-white truncate">{tx.details || tx.type}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-ink-400 tabular-nums hidden sm:table-cell">{dateStr}</td>
                    <td className="py-2.5 px-3 text-right font-semibold text-white tabular-nums">${tx.amount.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums hidden sm:table-cell">
                      {tx.multiplier ? <span className="text-ink-300">{tx.multiplier.toFixed(2)}x</span> : <span className="text-ink-500">—</span>}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-bold tabular-nums ${profit >= 0 ? 'text-win' : 'text-red-400'}`}>
                      {profit >= 0 ? `+$${profit.toFixed(2)}` : `-$${Math.abs(profit).toFixed(2)}`}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right text-ink-300 tabular-nums hidden md:table-cell">${tx.balanceAfter.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
};
