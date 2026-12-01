import React from 'react';
import {
  Bot, Ghost, Zap, Rocket, Flame, Gem, Crown, Glasses, Sparkles, Target, Cpu, Orbit, Bird, User, Volleyball, Trophy,
  type LucideIcon
} from 'lucide-react';

/* Line icons used everywhere instead of emoji — same family as the sidebar pill icons. */

const AVATARS: Record<string, LucideIcon> = {
  bot: Bot, ghost: Ghost, zap: Zap, rocket: Rocket, flame: Flame, gem: Gem,
  crown: Crown, glasses: Glasses, sparkles: Sparkles, target: Target, cpu: Cpu, orbit: Orbit, bird: Bird, user: User,
  // legacy emoji avatars still held in memory by older sessions
  '🤖': Bot, '👾': Ghost, '⚡': Zap, '🛸': Orbit, '🚀': Rocket, '🔥': Flame, '💎': Gem,
  '👑': Crown, '🕶️': Glasses, '🔮': Sparkles, '🎯': Target, '🦾': Cpu, '🐔': Bird, '👤': User
};
const POOL = [Bot, Ghost, Zap, Rocket, Flame, Gem, Crown, Glasses, Sparkles, Target, Cpu, Orbit];

const pick = (v?: string): LucideIcon => {
  if (!v) return User;
  if (AVATARS[v]) return AVATARS[v];
  let h = 0;
  for (const ch of v) h = (h * 31 + ch.codePointAt(0)!) | 0;
  return POOL[Math.abs(h) % POOL.length];
};

/** Round avatar badge with a line icon. Accepts an icon key, a legacy emoji, an image URL, or nothing. */
export const Avatar: React.FC<{ value?: string; size?: 'xs' | 'sm' | 'md'; className?: string }> = ({ value, size = 'sm', className = '' }) => {
  const box = size === 'xs' ? 'w-5 h-5' : size === 'sm' ? 'w-6 h-6' : 'w-8 h-8';
  const ico = size === 'xs' ? 'w-3 h-3' : size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  if (value?.startsWith('http')) return <img src={value} alt="" className={`${box} rounded-full shrink-0 ${className}`} />;
  const Icon = pick(value);
  return (
    <span className={`${box} rounded-full bg-ink-700 text-ink-300 grid place-items-center shrink-0 ${className}`}>
      <Icon className={ico} strokeWidth={2} />
    </span>
  );
};

/** Football glyph (lucide's ball). */
export const BallIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => <Volleyball className={className} />;

/** League glyph — line trophy, used where a flag emoji used to be. */
export const LeagueIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => <Trophy className={className} />;
