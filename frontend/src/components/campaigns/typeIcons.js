import { HandCoins, HeartHandshake, Package, Users } from 'lucide-react';
import { DRIVE } from '@/utils/needs';

/**
 * The sign of each campaign type. The one for fundraising stands for money
 * everywhere. The markers on the map have copies of these.
 */
export const TYPE_ICONS = {
  fundraising: HandCoins,
  participation: Users,
  'goods-donation': Package,
  [DRIVE]: HeartHandshake,
};
