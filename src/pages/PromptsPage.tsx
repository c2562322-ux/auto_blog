import { useState, useEffect, useMemo } from 'react';
import { storage } from '../lib/storage';
import type { PromptTemplate } from '../types';

type CategoryFilter = 'all' | 'common' | 'hospital' | 'pattern' | 'style';

const INITIAL_FORM_STATE: Omit<PromptTemplate, 'id' | 'createdAt' | 'updatedAt'> = {
  name: '',
  description: '',
  category: 'common',
  content: '',
  isDefault: false,
};

export function PromptsPage() {
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadPrompts();
  }, []);

  const loadPrompts = () => {
    setPrompts(storage.getPromptTemplates());
  };

  const handleSelect = (prompt: PromptTemplate) => {
    setSelectedId(prompt.id);
    setFormData({
      name: prompt.name,
      description: prompt.description || '',
      category: prompt.category,
      content: prompt.content,
      isDefault: prompt.isDefault || false,
    });
  };

  const handleCreateNew = () => {
    setSelectedId(null);
    setFormData(INITIAL_FORM_STATE);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const target = e.target;
    const value = target.type === 'checkbox' ? (target as HTMLInputElement).checked : target.value;
    setFormData({ ...formData, [target.name]: value });
  };

  const handleSave = () => {
    if (!formData.name.trim() || !formData.content.trim() || !formData.category) {
      alert('필수 항목을 모두 입력해주세요.\n(프롬프트명, 카테고리, 내용)');
      return;
    }

    const now = new Date().toISOString();
    let updatedList = [...prompts];

    if (selectedId) {
      const index = updatedList.findIndex(p => p.id === selectedId);
      if (index >= 0) {
        updatedList[index] = {
          ...updatedList[index],
          ...formData,
          updatedAt: now,
        };
      }
    } else {
      const newPrompt: PromptTemplate = {
        id: 'p_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
        ...formData,
        createdAt: now,
        updatedAt: now,
      };
      updatedList.push(newPrompt);
      setSelectedId(newPrompt.id);
    }

    storage.setPromptTemplates(updatedList);
    setPrompts(updatedList);
    alert('저장되었습니다.');
  };

  const handleDelete = (id: string, isDefault: boolean) => {
    if (isDefault) {
      if (!confirm('이 항목은 기본 프롬프트입니다. 정말 삭제하시겠습니까?\n(글 생성 과정에 영향을 줄 수 있습니다)')) return;
    } else {
      if (!confirm('정말로 이 프롬프트를 삭제하시겠습니까?')) return;
    }

    const updatedList = prompts.filter(p => p.id !== id);
    storage.setPromptTemplates(updatedList);
    setPrompts(updatedList);
    
    if (selectedId === id) {
      handleCreateNew();
    }
  };

  const filteredPrompts = useMemo(() => {
    return prompts.filter(p => {
      // Category Filter
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;

      // Search Query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesName = p.name.toLowerCase().includes(query);
        const matchesDesc = (p.description || '').toLowerCase().includes(query);
        const matchesContent = p.content.toLowerCase().includes(query);
        if (!matchesName && !matchesDesc && !matchesContent) return false;
      }
      return true;
    }).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [prompts, categoryFilter, searchQuery]);

  return (
    <div className="flex flex-col lg:flex-row gap-6 animate-fade-in">
      {/* Left Column: List */}
      <div className="w-full lg:w-1/3 flex flex-col gap-4">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col h-[800px]">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-slate-800">프롬프트 목록</h2>
            <button 
              onClick={handleCreateNew}
              className="px-3 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium text-sm rounded transition-colors"
            >
              + 새 프롬프트
            </button>
          </div>

          <div className="space-y-3 mb-4">
            <input 
              type="text"
              placeholder="프롬프트 이름, 설명, 내용 검색"
              className="w-full p-2 text-sm border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              {(['all', 'common', 'hospital', 'pattern', 'style'] as CategoryFilter[]).map(cat => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-full transition-colors ${
                    categoryFilter === cat 
                      ? 'bg-slate-800 text-white' 
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {filteredPrompts.length === 0 ? (
              <div className="p-4 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                조건에 맞는 프롬프트가 없습니다.
              </div>
            ) : (
              filteredPrompts.map(prompt => (
                <div 
                  key={prompt.id}
                  onClick={() => handleSelect(prompt)}
                  className={`p-4 rounded-lg cursor-pointer transition-colors border relative group ${
                    selectedId === prompt.id 
                      ? 'border-blue-500 bg-blue-50' 
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex justify-between items-start mb-1 pr-6">
                    <h3 className={`font-bold text-sm ${selectedId === prompt.id ? 'text-blue-700' : 'text-slate-800'}`}>
                      {prompt.name}
                    </h3>
                  </div>
                  <div className="flex gap-2 mb-2 items-center">
                    <span className="text-[10px] px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded font-semibold uppercase">
                      {prompt.category}
                    </span>
                    {prompt.isDefault && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-yellow-100 text-yellow-800 rounded font-semibold">
                        기본
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2">
                    {prompt.description || '설명 없음'}
                  </p>
                  
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(prompt.id, !!prompt.isDefault);
                    }}
                    className="absolute top-3 right-3 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="삭제"
                  >
                    &times;
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Form */}
      <div className="w-full lg:w-2/3">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm h-[800px] flex flex-col">
          <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-800">
              {selectedId ? '프롬프트 수정' : '새 프롬프트 작성'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div className="space-y-2 md:col-span-2">
              <label className="block text-sm font-medium text-slate-700">프롬프트명 <span className="text-red-500">*</span></label>
              <input 
                name="name" 
                value={formData.name} 
                onChange={handleChange} 
                className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none" 
                placeholder="예: 공통 블로그 작성 지침" 
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">카테고리 <span className="text-red-500">*</span></label>
              <select 
                name="category" 
                value={formData.category} 
                onChange={handleChange} 
                className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="common">Common (공통)</option>
                <option value="hospital">Hospital (병원별)</option>
                <option value="pattern">Pattern (패턴별)</option>
                <option value="style">Style (문체별)</option>
              </select>
            </div>

            <div className="space-y-2 flex flex-col justify-end">
              <label className="flex items-center space-x-2 cursor-pointer h-10 px-2">
                <input 
                  type="checkbox" 
                  name="isDefault" 
                  checked={formData.isDefault} 
                  onChange={handleChange} 
                  className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-slate-700">기본 프롬프트로 지정</span>
              </label>
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="block text-sm font-medium text-slate-700">설명 (선택)</label>
              <input 
                name="description" 
                value={formData.description} 
                onChange={handleChange} 
                className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none" 
                placeholder="프롬프트의 용도나 특징을 간단히 설명해주세요." 
              />
            </div>
          </div>

          <div className="space-y-2 flex-1 flex flex-col min-h-0">
            <label className="block text-sm font-medium text-slate-700">프롬프트 본문 <span className="text-red-500">*</span></label>
            <textarea 
              name="content" 
              value={formData.content} 
              onChange={handleChange} 
              className="w-full flex-1 p-4 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none font-mono text-sm" 
              placeholder="AI에게 전달할 실제 프롬프트 내용을 작성하세요..." 
            />
          </div>

          <div className="mt-6 flex justify-end pt-4 border-t border-slate-100">
            <button 
              onClick={handleSave}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors"
            >
              {selectedId ? '수정 내용 저장' : '새 프롬프트 저장'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
