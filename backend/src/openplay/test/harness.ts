// Test harness: the real wallet adapter wired to an in-memory copy of the platform's lock + ledger.
import type { WalletTransaction } from '../../types.js';
import { OpenPlayDb } from '../db.js';
import { createWallet, type WalletAccount } from '../wallet.js';
import { toCents } from '../money.js';

export function makeHarness(balances: Record<string, number> = { alice: 100 }) {
  const users = new Map<string, WalletAccount>();
  for (const [id, balance] of Object.entries(balances)) users.set(id, { id, username: id, avatar: 'bot', balance, role: 'user', status: 'active' });
  const ledger: WalletTransaction[] = [];
  const locks = new Map<string, Promise<void>>();
  // identical semantics to server.ts withUserLock
  async function withUserLock<T>(userId: string, task: (u: WalletAccount) => Promise<T> | T): Promise<T> {
    const cur = locks.get(userId) || Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>(r => { release = r; });
    locks.set(userId, cur.then(() => next));
    await cur;
    try {
      const u = users.get(userId);
      if (!u) throw new Error('User not found');
      return await task(u);
    } finally { release(); }
  }
  const emits: { event: string; payload: unknown; room?: string }[] = [];
  const io = {
    to: (room: string) => ({ emit: (event: string, payload?: unknown) => emits.push({ event, payload, room }) }),
    emit: (event: string, payload?: unknown) => emits.push({ event, payload })
  };
  let maintenance = false;
  const db = new OpenPlayDb(); // no DATABASE_URL in tests -> memory only
  const wallet = createWallet({ withUserLock, ledger, io, isMaintenance: () => maintenance }, db);
  let clock = 1_000_000;
  return {
    users, ledger, wallet, db, emits, io,
    setMaintenance: (v: boolean) => { maintenance = v; },
    now: () => clock,
    advance: (ms: number) => { clock += ms; },
    cents: (id: string) => toCents(users.get(id)!.balance),
    /** sum of bet / payout+refund rows for a user, in cents */
    ledgerTotals(id: string) {
      let bets = 0, wins = 0;
      for (const t of ledger) if (t.userId === id) { if (t.type === 'bet') bets += toCents(t.amount); else if (t.type === 'payout' || t.type === 'refund') wins += toCents(t.amount); }
      return { bets, wins };
    }
  };
}

export const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };

let n = 0;
export const rid = () => `req_${Date.now().toString(36)}_${(n++).toString(36)}_test`;
