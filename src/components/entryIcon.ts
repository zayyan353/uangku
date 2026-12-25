import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Bike, Bus, Clapperboard, Coffee, Gift, GraduationCap, HeartPulse, House, Landmark, Plane, ReceiptText, Repeat, Shirt, ShoppingBag, ShoppingBasket, SlidersHorizontal, Wifi, type LucideIcon } from 'lucide-react';
import type { Entry } from '../lib/finance';

/** Icons for the built-in expense categories; a renamed or personal category keeps the plain arrow. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'Makan & minum': Coffee, 'Bahan makanan': ShoppingBasket, 'Belanja': ShoppingBag, 'Belanja online': ShoppingBag,
  'Transportasi': Bus, 'Scooter': Bike, 'Perjalanan': Plane, 'Tagihan': ReceiptText, 'Internet & pulsa': Wifi,
  'Langganan': Repeat, 'Kesehatan': HeartPulse, 'Pendidikan': GraduationCap, 'Hiburan': Clapperboard,
  'Rumah & sewa': House, 'Kebutuhan rumah': House, 'Pakaian': Shirt, 'Hadiah & donasi': Gift,
  'Biaya bank': Landmark, 'Tarik tunai': Banknote,
};

/** Whether a record adds money to its wallet, so it reads with a plus. */
export function movesMoneyIn(entry: Entry): boolean {
  return entry.type === 'income' || ((entry.type === 'adjustment' || entry.type === 'unreviewed' || entry.type === 'movement') && entry.amount > 0);
}

export const categoryIcon = (category: string): LucideIcon => CATEGORY_ICONS[category] ?? ArrowUpRight;

export function entryIcon(entry: Entry): LucideIcon {
  return entry.type === 'transfer' ? ArrowLeftRight : entry.type === 'adjustment' ? SlidersHorizontal : movesMoneyIn(entry) ? ArrowDownLeft : categoryIcon(entry.category);
}
