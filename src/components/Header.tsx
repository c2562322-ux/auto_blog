import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

interface HeaderProps {
  title: string;
}

export function Header({ title }: HeaderProps) {
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserEmail(session?.user?.email || null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email || null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  return (
    <header className="shrink-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-8 py-4 flex items-center justify-between">
      <h2 className="text-xl font-semibold text-slate-800">{title}</h2>
      <div className="flex items-center gap-4">
        {userEmail ? (
          <>
            <span className="text-sm font-medium text-slate-600 hidden sm:inline-block">
              {userEmail}
            </span>
            <button 
              onClick={handleLogout}
              className="text-sm font-medium text-slate-500 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded transition-colors"
            >
              로그아웃
            </button>
          </>
        ) : (
          <div className="text-sm font-medium text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
            MVP Local Mode
          </div>
        )}
      </div>
    </header>
  );
}
