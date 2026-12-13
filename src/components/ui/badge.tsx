import * as React from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant = 'default' | 'success' | 'neutral' | 'rose';

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  default: 'border-[#E9DCE2] bg-[#FFF9F5] text-[#57243F]',
  success: 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]',
  neutral: 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]',
  rose: 'border-[#E9A3BD] bg-[#F8DDE9] text-[#A60062]',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',
        BADGE_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
}
