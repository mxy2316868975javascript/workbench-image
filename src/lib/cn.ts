import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** 合并条件类名，并让后出现的 Tailwind 工具类覆盖前者。 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
