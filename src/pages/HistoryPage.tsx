import { useState, useMemo } from 'react';
import { useHospitals } from '../hooks/useHospitals';
import { useGeneratedPosts } from '../hooks/useGeneratedPosts';
import * as examplePostApi from '../lib/examplePostApi';
import * as generatedPostApi from '../lib/generatedPostApi';
import { sanitizeFilename, downloadTextFile } from '../lib/utils';
import type { GeneratedPost, ExamplePost } from '../types';

type StatusFilter = 'all' | 'draft' | 'edited' | 'learned' | 'published';

export function HistoryPage() {
  const { hospitals, loading: hospitalsLoading, error: hospitalsError } = useHospitals();
  const { generatedPosts: posts, refetch: refetchPosts } = useGeneratedPosts();
  
  // Detail View State
  const [selectedId, setSelectedId] = useState<string | null>(null);
  
  // If selectedId is true, we keep a local editing draft of it before saving
  const [detailDraft, setDetailDraft] = useState<GeneratedPost | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');



  const handleSelect = (post: GeneratedPost) => {
    setSelectedId(post.id);
    setDetailDraft({ ...post });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('정말로 이 기록을 삭제하시겠습니까?')) return;
    try {
      await generatedPostApi.deleteGeneratedPost(id);
      if (selectedId === id) {
        setSelectedId(null);
        setDetailDraft(null);
      }
      refetchPosts();
    } catch (err: any) {
      alert(err.message || '삭제 중 오류가 발생했습니다.');
    }
  };

  // 4. Update existing editedContent and statuses
  const handleSaveDetail = async () => {
    if (!detailDraft) return;

    // Check if edited
    const isEdited = detailDraft.generatedContent !== detailDraft.editedContent;
    let newStatus = detailDraft.status;
    if (newStatus === 'draft' && isEdited) {
      newStatus = 'edited';
    }

    // Check publishing
    if (detailDraft.statusPublished) {
      newStatus = 'published';
    }

    setIsSubmitting(true);
    try {
      const updated = await generatedPostApi.updateGeneratedPost(detailDraft.id, {
        editedContent: detailDraft.editedContent,
        charCountEdited: detailDraft.charCountEdited,
        status: newStatus,
        updatedAt: new Date().toISOString()
      });
      setDetailDraft(updated);
      refetchPosts();
      alert('수정본이 저장되었습니다.');
    } catch (err: any) {
      alert(err.message || '저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 5. Save as new version
  const handleSaveAsNewVersion = async () => {
    if (!detailDraft) return;
    
    const newVersionPost: Partial<GeneratedPost> = {
      hospitalId: detailDraft.hospitalId,
      promptTemplateId: detailDraft.promptTemplateId,
      topic: detailDraft.topic,
      pattern: detailDraft.pattern,
      keywords: detailDraft.keywords,
      targetLength: detailDraft.targetLength,
      writingTone: detailDraft.writingTone,
      useQuote: detailDraft.useQuote,
      extraPrompt: detailDraft.extraPrompt,
      generatedContent: detailDraft.generatedContent,
      editedContent: detailDraft.editedContent,
      charCountGenerated: detailDraft.charCountGenerated,
      charCountEdited: detailDraft.charCountEdited,
      version: (detailDraft.version || 1) + 1,
      status: 'edited',
      statusWritten: false,
      statusReviewed: false,
      statusPublished: false,
      publishMemo: ''
    };

    setIsSubmitting(true);
    try {
      const saved = await generatedPostApi.createGeneratedPost(newVersionPost);
      setSelectedId(saved.id);
      setDetailDraft(saved);
      refetchPosts();
      alert(`버전 ${saved.version}으로 새롭게 저장되었습니다.`);
    } catch (err: any) {
      alert(err.message || '새 버전 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 6. Save as training material
  const handleSaveAsTraining = async () => {
    if (!detailDraft) return;
    if (!detailDraft.editedContent) return alert('수정된 내용이 없습니다.');

    setIsSubmitting(true);
    try {
      const hospital = hospitals.find(h => h.id === detailDraft.hospitalId);
      const titleBase = detailDraft.topic || detailDraft.keywords[0] || (hospital ? hospital.name : '학습자료');

      const newExample: ExamplePost = {
        id: 'e_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
        hospitalId: detailDraft.hospitalId,
        title: `[수정본] ${titleBase}`,
        content: detailDraft.editedContent,
        sourceType: 'corrected',
        styleMemo: '히스토리 수정본 기반 학습자료',
        createdAt: new Date().toISOString()
      };
      
      await examplePostApi.createExamplePost(newExample);

      // Update current draft status
      const updated = await generatedPostApi.updateGeneratedPost(detailDraft.id, {
        status: 'learned',
        updatedAt: new Date().toISOString()
      });
      
      setDetailDraft(updated);
      refetchPosts();

      alert('수정본이 학습자료로 저장되었습니다.');
    } catch (err: any) {
      alert(err.message || '학습자료 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredPosts = useMemo(() => {
    let result = posts;

    // Status Filter
    if (statusFilter !== 'all') {
      result = result.filter(p => p.status === statusFilter);
    }

    // Hospital Filter
    if (hospitalFilter !== 'all') {
      result = result.filter(p => p.hospitalId === hospitalFilter);
    }

    // Search
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(p => {
        const hospitalName = hospitals.find(h => h.id === p.hospitalId)?.name || '';
        return (
          hospitalName.toLowerCase().includes(query) ||
          (p.topic || '').toLowerCase().includes(query) ||
          p.keywords.join(' ').toLowerCase().includes(query) ||
          p.status.toLowerCase().includes(query) ||
          p.generatedContent.toLowerCase().includes(query) ||
          p.editedContent.toLowerCase().includes(query)
        );
      });
    }

    return result;
  }, [posts, hospitalFilter, statusFilter, searchQuery, hospitals]);

  return (
    <div className="flex flex-col xl:flex-row gap-6 animate-fade-in h-[calc(100vh-8rem)]">
      {/* Left Column: List & Filters */}
      <div className="w-full xl:w-1/3 flex flex-col gap-4 h-full">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col h-full overflow-hidden">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-800 mb-3">전체 생성글 목록</h2>
            
            {/* Filters */}
            <div className="space-y-3">
              <input 
                type="text"
                placeholder="검색어 (병원, 주제, 내용 등)"
                className="w-full p-2 text-sm border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
              
              <div className="flex gap-2">
                <select 
                  className="w-1/2 p-2 text-sm border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  value={hospitalFilter}
                  onChange={e => setHospitalFilter(e.target.value)}
                  disabled={hospitalsLoading || !!hospitalsError || hospitals.length === 0}
                >
                  <option value="all">
                    {hospitalsLoading ? '병원 목록 불러오는 중...' : 
                     hospitalsError ? '병원 목록 오류' :
                     hospitals.length === 0 ? '등록된 병원이 없습니다' : '모든 병원'}
                  </option>
                  {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
                
                <select 
                  className="w-1/2 p-2 text-sm border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as StatusFilter)}
                >
                  <option value="all">모든 상태</option>
                  <option value="draft">초안 (draft)</option>
                  <option value="edited">수정됨 (edited)</option>
                  <option value="learned">학습됨 (learned)</option>
                  <option value="published">발행됨 (published)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {filteredPosts.length === 0 ? (
              <div className="p-4 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                조건에 맞는 글이 없습니다.
              </div>
            ) : (
              filteredPosts.map(post => {
                const hospital = hospitals.find(h => h.id === post.hospitalId);
                const isSelected = selectedId === post.id;
                
                return (
                  <div 
                    key={post.id}
                    onClick={() => handleSelect(post)}
                    className={`p-4 rounded-lg cursor-pointer transition-colors border relative group flex flex-col gap-2 ${
                      isSelected ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <h3 className={`font-bold text-sm line-clamp-1 pr-6 ${isSelected ? 'text-blue-700' : 'text-slate-800'}`}>
                        {hospital?.name || '미등록 병원'}
                      </h3>
                      <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded font-bold uppercase ${
                        post.status === 'published' ? 'bg-green-100 text-green-700' :
                        post.status === 'learned' ? 'bg-teal-100 text-teal-700' :
                        post.status === 'edited' ? 'bg-blue-100 text-blue-700' :
                        'bg-slate-200 text-slate-700'
                      }`}>
                        {post.status}
                      </span>
                    </div>

                    <div className="text-sm font-medium text-slate-700 line-clamp-1" title={post.topic || post.keywords.join(', ')}>
                      {post.topic || post.keywords.join(', ')}
                    </div>
                    
                    <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                      <span className="bg-slate-100 px-1.5 rounded text-slate-600">v{post.version}</span>
                      <span>{post.pattern === 'doctor' ? '원장형' : '정보형'}</span>
                      <span>원본: {post.charCountGenerated}자 / 수정: {post.charCountEdited}자</span>
                    </div>
                    
                    <div className="text-[10px] text-slate-400">
                      생성일: {new Date(post.createdAt).toLocaleString()}
                    </div>

                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Detail & Comparison */}
      <div className="w-full xl:w-2/3 flex flex-col h-full">
        {detailDraft ? (
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col h-full">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <span>상세 비교 및 관리</span>
                  <span className="text-sm font-medium bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">v{detailDraft.version}</span>
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  생성일: {new Date(detailDraft.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button 
                  onClick={handleSaveDetail}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded shadow-sm transition-colors"
                >
                  수정본 저장
                </button>
                <button 
                  onClick={handleSaveAsNewVersion}
                  className="px-4 py-2 border border-blue-600 text-blue-600 hover:bg-blue-50 text-sm font-medium rounded transition-colors"
                >
                  새 버전으로 저장
                </button>
                <button 
                  onClick={handleSaveAsTraining}
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium rounded shadow-sm transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? '저장 중...' : '학습자료로 저장'}
                </button>
                <button 
                  onClick={() => handleDelete(detailDraft.id)}
                  className="px-4 py-2 border border-red-200 text-red-600 hover:bg-red-50 text-sm font-medium rounded transition-colors ml-4"
                >
                  삭제
                </button>
              </div>
            </div>

            {/* Editing Workspaces */}
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0 mb-4">
              {/* Left: Original Generated */}
              <div className="flex flex-col h-full">
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-medium text-slate-700">자동 생성글 원본</label>
                  <button
                    onClick={() => {
                      const hName = hospitals.find(h => h.id === detailDraft.hospitalId)?.name || '병원';
                      const fname = sanitizeFilename(`${hName}_${detailDraft.topic || detailDraft.keywords[0] || '안내'}_v${detailDraft.version}_생성글.txt`);
                      downloadTextFile(fname, detailDraft.generatedContent);
                    }}
                    disabled={!detailDraft.generatedContent}
                    className="text-xs px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded transition-colors disabled:opacity-50"
                  >
                    ↓ txt 다운로드
                  </button>
                </div>
                <textarea 
                  readOnly
                  className="flex-1 w-full p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 outline-none resize-none text-sm leading-relaxed"
                  value={detailDraft.generatedContent}
                />
              </div>

              {/* Right: Edited */}
              <div className="flex flex-col h-full">
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-medium text-slate-700">수정본 (직접 편집)</label>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-blue-600">{detailDraft.charCountEdited}자</span>
                    <button
                      onClick={() => {
                        const hName = hospitals.find(h => h.id === detailDraft.hospitalId)?.name || '병원';
                        const fname = sanitizeFilename(`${hName}_${detailDraft.topic || detailDraft.keywords[0] || '안내'}_v${detailDraft.version}_수정본.txt`);
                        downloadTextFile(fname, detailDraft.editedContent);
                      }}
                      disabled={!detailDraft.editedContent}
                      className="text-xs px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded transition-colors disabled:opacity-50"
                    >
                      ↓ txt 다운로드
                    </button>
                  </div>
                </div>
                <textarea 
                  className="flex-1 w-full p-4 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 resize-none text-sm leading-relaxed bg-white"
                  value={detailDraft.editedContent}
                  onChange={e => {
                    const val = e.target.value;
                    setDetailDraft({
                      ...detailDraft,
                      editedContent: val,
                      charCountEdited: val.replace(/\s+/g, '').length
                    });
                  }}
                />
              </div>
            </div>

            {/* Publishing Status (Read Only) */}
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 flex flex-wrap gap-2 items-center">
              <span className={`px-2 py-1 text-xs font-semibold rounded ${detailDraft.statusWritten ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-500'}`}>
                {detailDraft.statusWritten ? '작성 완료' : '작성 전'}
              </span>
              <span className={`px-2 py-1 text-xs font-semibold rounded ${detailDraft.statusReviewed ? 'bg-teal-100 text-teal-700' : 'bg-slate-200 text-slate-500'}`}>
                검토 {detailDraft.statusReviewed ? '완료' : '전'}
              </span>
              <span className={`px-2 py-1 text-xs font-semibold rounded ${detailDraft.statusPublished ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-500'}`}>
                업로드 {detailDraft.statusPublished ? '완료' : '전'}
              </span>
              {detailDraft.publishMemo && (
                <span className="ml-auto text-xs text-slate-500 truncate max-w-xs" title={detailDraft.publishMemo}>
                  메모: {detailDraft.publishMemo}
                </span>
              )}
            </div>

          </div>
        ) : (
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center h-full text-slate-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-lg font-medium">좌측 목록에서 관리할 글을 선택해주세요.</p>
          </div>
        )}
      </div>
    </div>
  );
}
