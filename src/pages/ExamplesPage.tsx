import { useState, useEffect, useMemo } from 'react';
import { useHospitals } from '../hooks/useHospitals';
import { useExamplePosts } from '../hooks/useExamplePosts';
import * as examplePostApi from '../lib/examplePostApi';
import type { ExamplePost } from '../types';

export function ExamplesPage() {
  const { hospitals, loading: hospitalsLoading, error: hospitalsError } = useHospitals();
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('');
  
  const { examplePosts: examples, loading: examplesLoading, error: examplesError, refetch } = useExamplePosts();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    title: '',
    content: '',
    sourceType: 'original' as 'original' | 'corrected',
    styleMemo: '',
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // 1. selectedHospitalId 방어
  useEffect(() => {
    if (!hospitalsLoading && hospitals.length > 0) {
      if (!selectedHospitalId || !hospitals.some(h => h.id === selectedHospitalId)) {
        setSelectedHospitalId(hospitals[0].id);
      }
    }
  }, [hospitals, hospitalsLoading, selectedHospitalId]);

  const handleSelectHospital = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedHospitalId(e.target.value);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      if (text) {
        setFormData(prev => ({
          ...prev,
          title: file.name.replace(/\.[^/.]+$/, ""),
          content: text
        }));
      }
    };
    reader.readAsText(file);
    // Reset file input value so the same file can be uploaded again if needed
    e.target.value = '';
  };

  const handleSave = async () => {
    // 2. 저장 전 validation 추가
    if (!selectedHospitalId) return alert('병원을 선택해주세요.');
    if (!hospitals.some(h => h.id === selectedHospitalId)) {
      return alert('존재하지 않거나 유효하지 않은 병원입니다. 페이지를 새로고침해주세요.');
    }
    
    const trimmedTitle = formData.title.trim();
    if (!trimmedTitle) return alert('제목을 입력해주세요.');
    
    const trimmedContent = formData.content.trim();
    if (!trimmedContent) return alert('본문을 입력해주세요.');
    
    if (formData.sourceType !== 'original' && formData.sourceType !== 'corrected') {
      return alert('유효하지 않은 출처 유형입니다.');
    }

    setIsSubmitting(true);
    try {
      // id, createdAt will be ignored in createExamplePost
      const newExample = {
        hospitalId: selectedHospitalId,
        title: trimmedTitle,
        content: trimmedContent,
        sourceType: formData.sourceType,
        styleMemo: formData.styleMemo.trim() || undefined,
      } as ExamplePost;

      await examplePostApi.createExamplePost(newExample);
      await refetch();

      // Form reset
      setFormData({
        title: '',
        content: '',
        sourceType: 'original',
        styleMemo: '',
      });
      alert('학습글이 저장되었습니다.');
    } catch (err: any) {
      alert(err.message || '저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('정말로 이 학습글을 삭제하시겠습니까?')) return;
    
    setIsSubmitting(true);
    try {
      await examplePostApi.deleteExamplePost(id);
      await refetch();
    } catch (err: any) {
      alert(err.message || '삭제 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleExpand = (id: string) => {
    const newExpanded = new Set(expandedIds);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedIds(newExpanded);
  };

  const currentHospitalExamples = useMemo(() => {
    return examples.filter(ex => ex.hospitalId === selectedHospitalId);
  }, [examples, selectedHospitalId]);

  const filteredExamples = useMemo(() => {
    if (!searchQuery.trim()) return currentHospitalExamples;
    const query = searchQuery.toLowerCase();
    return currentHospitalExamples.filter(ex => 
      ex.title.toLowerCase().includes(query) ||
      ex.content.toLowerCase().includes(query) ||
      (ex.styleMemo || '').toLowerCase().includes(query)
    );
  }, [currentHospitalExamples, searchQuery]);

  const stats = useMemo(() => {
    const original = currentHospitalExamples.filter(ex => ex.sourceType === 'original').length;
    const corrected = currentHospitalExamples.filter(ex => ex.sourceType === 'corrected').length;
    return { total: currentHospitalExamples.length, original, corrected };
  }, [currentHospitalExamples]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* 1. Hospital Select & Stats */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="w-full md:w-1/2">
          <label className="block text-sm font-medium text-slate-700 mb-2">병원 선택 (학습자료 열람 및 등록 대상)</label>
          <select 
            className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none font-medium disabled:bg-slate-100 disabled:text-slate-400"
            value={selectedHospitalId}
            onChange={handleSelectHospital}
            disabled={hospitalsLoading || !!hospitalsError || hospitals.length === 0}
          >
            <option value="">
              {hospitalsLoading ? '병원 목록 불러오는 중...' : 
               hospitalsError ? '병원 목록 오류' :
               hospitals.length === 0 ? '등록된 병원이 없습니다' : '병원을 선택하세요'}
            </option>
            {hospitals.map(h => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
        </div>
        
        {selectedHospitalId && (
          <div className="flex gap-4">
            <div className="bg-blue-50 px-4 py-3 rounded-lg border border-blue-100 flex-1 text-center">
              <p className="text-xs text-blue-600 font-bold mb-1">전체 학습글</p>
              <p className="text-xl font-extrabold text-blue-800">{stats.total}건</p>
            </div>
            <div className="bg-slate-50 px-4 py-3 rounded-lg border border-slate-200 flex-1 text-center">
              <p className="text-xs text-slate-500 font-bold mb-1">Original</p>
              <p className="text-lg font-bold text-slate-700">{stats.original}건</p>
            </div>
            <div className="bg-teal-50 px-4 py-3 rounded-lg border border-teal-100 flex-1 text-center">
              <p className="text-xs text-teal-600 font-bold mb-1">Corrected</p>
              <p className="text-lg font-bold text-teal-800">{stats.corrected}건</p>
            </div>
          </div>
        )}
      </div>

      {!selectedHospitalId ? (
        <div className="bg-white p-12 rounded-xl border border-dashed border-slate-300 text-center text-slate-500">
          위에서 병원을 선택하시면 해당 병원의 학습글을 관리할 수 있습니다.
        </div>
      ) : examplesLoading ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-500">
          학습글 데이터를 불러오는 중입니다...
        </div>
      ) : examplesError ? (
        <div className="bg-white p-12 rounded-xl border border-red-200 text-center text-red-500">
          {examplesError}
        </div>
      ) : (
        <>
          {/* 2. Registration Form */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-bold text-slate-800">새 학습글 등록</h2>
              <div>
                <label className="cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium py-2 px-4 rounded transition-colors border border-slate-300 inline-block">
                  + .txt 파일 업로드
                  <input 
                    type="file" 
                    accept=".txt" 
                    className="hidden" 
                    onChange={handleFileUpload} 
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">제목 <span className="text-red-500">*</span></label>
                <input 
                  name="title" 
                  value={formData.title} 
                  onChange={handleChange} 
                  className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none" 
                  placeholder="예: [백내장] 대표원장 칼럼 원본" 
                />
              </div>
              
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">출처 유형 <span className="text-red-500">*</span></label>
                <select 
                  name="sourceType" 
                  value={formData.sourceType} 
                  onChange={handleChange} 
                  className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option value="original">Original (직접 작성한 기존 우수 글)</option>
                  <option value="corrected">Corrected (AI 생성 후 수정한 최종본)</option>
                </select>
              </div>
              
              <div className="space-y-2 md:col-span-2">
                <label className="block text-sm font-medium text-slate-700">문체 메모 (선택)</label>
                <input 
                  name="styleMemo" 
                  value={formData.styleMemo} 
                  onChange={handleChange} 
                  className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none" 
                  placeholder="예: 다정하고 공감하는 톤, 1인칭 시점 강조" 
                />
              </div>
            </div>

            <div className="space-y-2 mb-6">
              <label className="block text-sm font-medium text-slate-700">본문 내용 <span className="text-red-500">*</span></label>
              <textarea 
                name="content" 
                value={formData.content} 
                onChange={handleChange} 
                rows={8} 
                className="w-full p-4 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-y" 
                placeholder="학습할 글의 본문 전체를 입력하세요..." 
              />
            </div>

            <div className="flex justify-end">
              <button 
                onClick={handleSave}
                disabled={isSubmitting || hospitals.length === 0 || !selectedHospitalId}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors disabled:opacity-50"
              >
                {isSubmitting ? '저장 중...' : '학습글 저장'}
              </button>
            </div>
          </div>

          {/* 3. List Section */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4 border-b border-slate-100 pb-4">
              <h2 className="text-lg font-bold text-slate-800">등록된 학습글 목록</h2>
              <div className="w-full md:w-72">
                <input 
                  type="text" 
                  placeholder="제목, 본문, 메모 검색" 
                  className="w-full p-2 text-sm border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {filteredExamples.length === 0 ? (
              <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                {searchQuery ? '검색 결과가 없습니다.' : '등록된 학습글이 없습니다. 첫 학습글을 추가해보세요!'}
              </div>
            ) : (
              <div className="space-y-4">
                {filteredExamples.map(ex => {
                  const isExpanded = expandedIds.has(ex.id);
                  const isCorrected = ex.sourceType === 'corrected';
                  
                  return (
                    <div key={ex.id} className="border border-slate-200 rounded-lg overflow-hidden bg-white hover:border-blue-300 transition-colors">
                      <div className="p-4 flex flex-col md:flex-row justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-1">
                            <span className={`px-2 py-0.5 text-xs font-bold rounded ${
                              isCorrected ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-700'
                            }`}>
                              {ex.sourceType.toUpperCase()}
                            </span>
                            <h3 className="font-bold text-slate-800">{ex.title}</h3>
                          </div>
                          {ex.styleMemo && (
                            <p className="text-sm text-slate-500 mb-2">메모: {ex.styleMemo}</p>
                          )}
                          <p className="text-xs text-slate-400 mb-3">
                            작성일: {new Date(ex.createdAt).toLocaleDateString()} | 글자수: {ex.content.replace(/\s+/g, '').length}자
                          </p>
                          
                          <div className={`text-sm text-slate-600 whitespace-pre-wrap bg-slate-50 p-3 rounded border border-slate-100 ${!isExpanded ? 'line-clamp-3' : ''}`}>
                            {ex.content}
                          </div>
                        </div>
                        
                        <div className="flex flex-row md:flex-col justify-end md:justify-start gap-2 pt-1 min-w-[100px]">
                          <button 
                            onClick={() => toggleExpand(ex.id)}
                            className="text-sm text-blue-600 hover:text-blue-800 font-medium px-3 py-1.5 border border-blue-200 hover:bg-blue-50 rounded transition-colors w-full text-center"
                          >
                            {isExpanded ? '접기' : '본문 보기'}
                          </button>
                          <button 
                            onClick={() => handleDelete(ex.id)}
                            disabled={isSubmitting}
                            className="text-sm text-red-600 hover:text-red-800 font-medium px-3 py-1.5 border border-red-200 hover:bg-red-50 rounded transition-colors w-full text-center disabled:opacity-50"
                          >
                            삭제
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
