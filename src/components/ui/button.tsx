import * as React from 'react';
import { cn } from '../../lib/utils';

export type ButtonVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'default' | 'sm' | 'lg' | 'icon';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default: 'bg-[var(--jc-accent)] text-white hover:bg-[var(--jc-accent-hover)]',
  outline:
    'border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)] hover:bg-[#FFF9F5]',
  secondary: 'bg-[#57243F] text-white hover:bg-[var(--jc-accent)]',
  ghost: 'text-[#57243F] hover:bg-[#F2F0F1]',
  destructive: 'border border-[#E9A3BD] bg-[#F8DDE9] text-[#A60062] hover:bg-[#F8DDE9]/80',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: 'min-h-[42px] px-4 py-2 text-xs',
  sm: 'min-h-[36px] px-3 py-1.5 text-xs',
  lg: 'min-h-[46px] px-6 py-3 text-sm',
  icon: 'h-9 w-9 p-0',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jc-accent)] disabled:pointer-events-none disabled:opacity-45',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
