import * as React from 'react';
import { cn } from '../../lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          'flex min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 py-2 text-xs text-[#57243F] placeholder:text-[#8A6779] focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';
