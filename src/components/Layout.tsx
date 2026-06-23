import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';

interface LayoutProps {
  currentPage: string;
  onNavigate: (page: string) => void;
  pageTitle: string;
  children: ReactNode;
}

export function Layout({ currentPage, onNavigate, pageTitle, children }: LayoutProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar currentPage={currentPage} onNavigate={onNavigate} />
      <div className="flex-1 flex flex-col min-w-0 h-screen">
        <Header title={pageTitle} />
        <main className="flex-1 p-4 sm:p-8 overflow-y-auto overflow-x-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
