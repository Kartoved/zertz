import { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}

export default function EmptyState({ icon, children, className = '' }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center gap-2 py-6 text-center text-sm text-gray-500 dark:text-gray-400 ${className}`}>
      <span className="text-gray-400 dark:text-gray-500" aria-hidden="true">{icon}</span>
      <p>{children}</p>
    </div>
  );
}
