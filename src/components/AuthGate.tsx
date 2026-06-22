import React, { useState, useEffect } from 'react';
import { supabase, checkSupabaseConfigured } from '../lib/supabase';


interface AuthGateProps {
  children: React.ReactNode;
}

type AuthState = 
  | 'checkingSession' 
  | 'notConfigured' 
  | 'unauthenticated' 
  | 'checkingRole' 
  | 'authorized' 
  | 'forbidden' 
  | 'error';

export function AuthGate({ children }: AuthGateProps) {
  const [authState, setAuthState] = useState<AuthState>('checkingSession');
  const [roleFetchError, setRoleFetchError] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  useEffect(() => {
    // 1. Check if Supabase env vars are set
    const configured = checkSupabaseConfigured();
    if (!configured) {
      setAuthState('notConfigured');
      return;
    }

    // 2. Initial session check
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        checkUserRole(session.user.id);
      } else {
        setAuthState('unauthenticated');
      }
    });

    // 3. Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        checkUserRole(session.user.id);
      } else {
        setAuthState('unauthenticated');
        // Reset errors on logout
        setRoleFetchError('');
        setLoginError('');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const checkUserRole = async (userId: string) => {
    setAuthState('checkingRole');
    setRoleFetchError('');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .single();
      
      if (error) throw error;
      
      if (data?.role === 'admin') {
        setAuthState('authorized');
      } else {
        setAuthState('forbidden');
      }
    } catch (err: any) {
      console.error('Error fetching user role:', err);
      setRoleFetchError(err.message || '권한 조회 중 오류가 발생했습니다.');
      setAuthState('error');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError('');
    setRoleFetchError('');

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;
      // onAuthStateChange will trigger checkUserRole and change authState
    } catch (err: any) {
      setLoginError(err.message || '로그인에 실패했습니다.');
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  if (authState === 'notConfigured') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200 max-w-md w-full text-center">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-slate-400 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <h2 className="text-xl font-bold text-slate-800 mb-2">Supabase 설정 대기 중</h2>
          <p className="text-slate-600 mb-4 text-sm">
            .env.local 파일에 Supabase 환경변수가 설정되지 않았습니다. 관리자에게 문의하거나 초기 설정을 진행해주세요.
          </p>
        </div>
      </div>
    );
  }

  if (authState === 'checkingSession' || authState === 'checkingRole') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-4">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <p className="text-sm text-slate-500 font-medium">
          {authState === 'checkingRole' ? '관리자 권한 확인 중...' : '세션 확인 중...'}
        </p>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200 max-w-md w-full">
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-slate-800">관리자 로그인</h1>
            <p className="text-sm text-slate-500 mt-2">이메일과 비밀번호를 입력해주세요</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">이메일</label>
              <input 
                type="email" 
                required
                className="w-full p-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">비밀번호</label>
              <input 
                type="password" 
                required
                className="w-full p-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </div>

            {loginError && (
              <p className="text-sm text-red-500 bg-red-50 p-3 rounded-lg">{loginError}</p>
            )}

            <button 
              type="submit" 
              disabled={isLoggingIn}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {isLoggingIn ? '로그인 중...' : '로그인'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (authState === 'forbidden' || authState === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200 max-w-md w-full text-center">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-red-500 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <h2 className="text-xl font-bold text-slate-800 mb-2">권한 부족</h2>
          <p className="text-slate-600 mb-6 text-sm">
            {authState === 'error' 
              ? roleFetchError || '권한 조회 중 오류가 발생했습니다.'
              : '관리자 권한이 필요합니다. 접근 권한이 부여된 계정으로 다시 로그인해주세요.'}
          </p>
          <button 
            onClick={handleLogout}
            className="px-6 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors"
          >
            로그아웃
          </button>
        </div>
      </div>
    );
  }

  // State: authorized
  return <>{children}</>;
}
