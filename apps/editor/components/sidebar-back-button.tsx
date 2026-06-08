'use client'

import { cn } from '@/lib/utils'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'

export function SidebarBackButton({ className }: { className?: string }) {
  return (
    <Link
      className={cn(
        'group flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2 text-muted-foreground transition-all duration-200',
        'hover:bg-accent/50 hover:text-foreground',
        className,
      )}
      href="/projects"
      title="Back to projects"
    >
      <span className="flex h-5 w-5 items-center justify-center transition-transform duration-200 group-hover:-translate-x-0.5">
        <ArrowLeft aria-hidden className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <span className="font-medium text-[10px] leading-tight tracking-tight">Back</span>
    </Link>
  )
}
