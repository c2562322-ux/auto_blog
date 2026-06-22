import { useState } from 'react';
import { Layout } from './components/Layout';
import { AuthGate } from './components/AuthGate';

import { GeneratorPage } from './pages/GeneratorPage';
import { HospitalsPage } from './pages/HospitalsPage';
import { ExamplesPage } from './pages/ExamplesPage';
import { PromptsPage } from './pages/PromptsPage';
import { HistoryPage } from './pages/HistoryPage';
import { PublishPage } from './pages/PublishPage';
import { DashboardPage } from './pages/DashboardPage';

const PAGE_TITLES: Record<string, string> = {
  dashboard: '대시보드',
  generator: '글 생성',
  hospitals: '병원 관리',
  prompts: '프롬프트 관리',
  topics: '주제 관리',
  examples: '학습 글',
  history: '히스토리',
  publish: '발행 관리',
  backup: '데이터 백업',
};

function App() {
  const [currentPage, setCurrentPage] = useState('dashboard');

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'generator':
        return <GeneratorPage />;
      case 'hospitals':
        return <HospitalsPage />;
      case 'examples':
        return <ExamplesPage />;
      case 'prompts':
        return <PromptsPage />;
      case 'history':
        return <HistoryPage />;
      case 'publish':
        return <PublishPage />;
      default:
        // 선택된 페이지의 Placeholder 렌더링
        return (
          <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm min-h-[400px] flex flex-col items-center justify-center text-center">
            <h3 className="text-xl font-semibold text-slate-700 mb-2">
              {PAGE_TITLES[currentPage]}
            </h3>
            <p className="text-slate-500">
              기능 구현을 위한 빈 페이지(Placeholder)입니다.
            </p>
          </div>
        );
    }
  };

  return (
    <AuthGate>
      <Layout
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        pageTitle={PAGE_TITLES[currentPage] || '페이지'}
      >
        {renderPage()}
      </Layout>
    </AuthGate>
  );
}

export default App;