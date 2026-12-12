export const money = (currency: string, amount: number) =>
  `${currency} ${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

import { displayLabel, treasuryLabels } from "@/lib/pulse/labels";

export const label = (value: string) => displayLabel(value, treasuryLabels);
