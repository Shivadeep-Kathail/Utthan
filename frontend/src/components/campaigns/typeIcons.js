import { Heart, HeartHandshake, Package, Users } from 'lucide-react';
import { DRIVE } from '@/utils/needs';

/** The sign of each campaign type. The markers on the map have the same ones. */
export const TYPE_ICONS = {
  fundraising: Heart,
  participation: Users,
  'goods-donation': Package,
  [DRIVE]: HeartHandshake,
};
