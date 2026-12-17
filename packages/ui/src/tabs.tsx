import type { ComponentProps } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from './cn';

/** Radix Tabs in the JBJ segmented style. Arrow keys and roving focus come from Radix. */

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn('inline-flex items-center gap-1 rounded-full border border-jbj-charcoal/10 bg-jbj-emerald/6 p-1', className)}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'cursor-pointer rounded-full px-3.5 py-1.5 text-[12.5px] font-bold text-jbj-muted transition',
        'hover:text-jbj-emerald focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none',
        'data-[state=active]:bg-jbj-surface data-[state=active]:text-jbj-emerald data-[state=active]:shadow-[0_4px_12px_rgba(37,40,32,0.10)]',
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn('animate-fade-in focus-visible:outline-none', className)}
      {...props}
    />
  );
}
