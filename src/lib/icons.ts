import {
  Briefcase,
  Calculator,
  Cpu,
  Crown,
  Flag,
  Globe,
  HeartPulse,
  Scale,
  ShieldAlert,
  Target,
  TrendingUp,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { PostIcon } from '../types';

export const ICON_MAP: Record<PostIcon, LucideIcon> = {
  scale: Scale,
  briefcase: Briefcase,
  calculator: Calculator,
  shield: ShieldAlert,
  wrench: Wrench,
  trending: TrendingUp,
  heart: HeartPulse,
  crown: Crown,
  flag: Flag,
  target: Target,
  cpu: Cpu,
  globe: Globe,
};

export const ICON_LABELS: Record<PostIcon, string> = {
  scale: 'Scale (Law)',
  briefcase: 'Briefcase (Business)',
  calculator: 'Calculator (Finance)',
  shield: 'Shield (Security)',
  wrench: 'Wrench (Hardware)',
  trending: 'Trending (Trading)',
  heart: 'Heart (Medical)',
  crown: 'Crown (Leader)',
  flag: 'Flag (Milestone)',
  target: 'Target (Strategy)',
  cpu: 'CPU (AI/Tech)',
  globe: 'Globe (Global)',
};
