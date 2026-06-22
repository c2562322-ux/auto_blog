import { useState, useEffect } from 'react';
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
  examples: '학습 글',
  history: '히스토리',
  publish: '발행 관리',
};

function App() {
  const [currentPage, setCurrentPage] = useState('dashboard');

  useEffect(() => {
    if (!PAGE_TITLES[currentPage]) {
      setCurrentPage('dashboard');
    }
  }, [currentPage]);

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
        return <DashboardPage />;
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