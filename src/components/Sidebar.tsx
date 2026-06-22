interface SidebarProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

const MENU_ITEMS = [
  { id: 'dashboard', label: '대시보드' },
  { id: 'generator', label: '글 생성' },
  { id: 'hospitals', label: '병원 관리' },
  { id: 'prompts', label: '프롬프트 관리' },
  { id: 'examples', label: '학습 글' },
  { id: 'history', label: '히스토리' },
  { id: 'publish', label: '발행 관리' },
];

export function Sidebar({ currentPage, onNavigate }: SidebarProps) {
  return (
    <aside className="w-48 sm:w-64 shrink-0 bg-slate-900 text-white flex flex-col h-screen overflow-y-auto">
      <div className="p-6 border-b border-slate-800 shrink-0">
        <h1 className="text-xl font-bold text-blue-400">Auto Blog Writer</h1>
      </div>
      <nav className="flex-1 py-4">
        <ul className="space-y-1">
          {MENU_ITEMS.map((item) => (
            <li key={item.id}>
              <button
                onClick={() => onNavigate(item.id)}
                className={`w-full text-left px-6 py-3 transition-colors ${
                  currentPage === item.id
                    ? 'bg-blue-600 text-white border-r-4 border-blue-600'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
