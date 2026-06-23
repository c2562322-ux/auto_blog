import { useState, useEffect, useMemo } from 'react';
import { storage } from '../lib/storage';
import { useHospitals } from '../hooks/useHospitals';
import { useExamplePosts } from '../hooks/useExamplePosts';
import { useGeneratedPosts } from '../hooks/useGeneratedPosts';
import * as examplePostApi from '../lib/examplePostApi';
import * as generatedPostApi from '../lib/generatedPostApi';
import { supabase } from '../lib/supabase';
import { generateMockPost, createGeneratedPostDraft } from '../lib/generator';
import { sanitizeFilename, downloadTextFile } from '../lib/utils';
import type { PromptTemplate, GeneratedPost, GenerationInput, ExamplePost } from '../types';

export function GeneratorPage() {
  const { hospitals, loading: hospitalsLoading, error: hospitalsError } = useHospitals();
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  
  const { generatedPosts: allHistoryPosts, refetch: refetchHistory } = useGeneratedPosts();

  const [input, setInput] = useState<GenerationInput>({
    hospitalId: '',
    pattern: 'info',
    keywords: [],
    topic: '',
    targetLength: '',
    promptTemplateId: '',
    writingTone: '',
    useQuote: false,
    extraPrompt: '',
    imageCount: null,
  });

  const [keywordInput, setKeywordInput] = useState('');
  const [currentDraft, setCurrentDraft] = useState<GeneratedPost | null>(null);
  
  const { examplePosts, loading: examplesLoading, error: examplesError } = useExamplePosts(input.hospitalId || undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [useMock, setUseMock] = useState(false);

  // 검색 및 더보기 관련 상태
  const [searchQuery, setSearchQuery] = useState('');
  const [displayLimit, setDisplayLimit] = useState(5);

  useEffect(() => {
    setPromptTemplates(storage.getPromptTemplates());
  }, []);

  const handleGenerate = async () => {
    if (!input.hospitalId) return alert('병원을 선택해주세요.');
    if (!input.pattern) return alert('패턴을 선택해주세요.');
    
    const keywords = keywordInput.split(',').map(k => k.trim()).filter(Boolean);
    if (keywords.length === 0) return alert('키워드를 1개 이상 입력해주세요.');
    
    if (input.targetLength !== '' && input.targetLength !== undefined && input.targetLength !== null) {
      const num = Number(input.targetLength);
      if (!Number.isFinite(num) || num < 0) {
        return alert('글자 수는 올바른 숫자로 입력해주세요.');
      }
    }

    const finalInput = { ...input, keywords };

    if (finalInput.imageCount !== null && finalInput.imageCount !== undefined) {
      if (finalInput.imageCount < 1 || finalInput.imageCount > 20) {
        return alert('사진 개수는 1에서 20 사이로 입력해주세요.');
      }
    }

    // Update state to reflect current keywords formatting
    setInput(finalInput);
    setKeywordInput(keywords.join(', '));

    setIsSubmitting(true);
    try {
      let generatedContent = '';
      
      let mockResult: any = null;
      if (useMock) {
        // 개발용 Mock Fallback
        mockResult = generateMockPost(finalInput, hospitals, examplePosts, promptTemplates);
        generatedContent = mockResult.content;
      } else {
        const selectedHospital = hospitals.find(h => h.id === finalInput.hospitalId);
        const selectedPrompt = promptTemplates.find(p => p.id === finalInput.promptTemplateId);
        
        const payload = {
          hospital: selectedHospital,
          hospitalPrompt: selectedPrompt?.content || '',
          topic: finalInput.topic,
          keywords: finalInput.keywords,
          targetLength: finalInput.targetLength,
          writingTone: finalInput.writingTone,
          useQuote: finalInput.useQuote,
          extraPrompt: finalInput.extraPrompt,
          pattern: finalInput.pattern,
          examplePosts: examplePosts,
          imageCount: finalInput.imageCount,
        };

        const { data, error } = await supabase.functions.invoke('generate-post', {
          body: payload
        });

        if (error) {
          throw new Error(`Edge Function 호출 실패: ${error.message || '알 수 없는 오류'}`);
        }
        
        if (data?.error) {
          throw new Error(`AI 생성 오류: ${data.error}`);
        }

        generatedContent = data?.generatedContent || '';
      }
      
      if (!generatedContent) {
        throw new Error('생성된 본문이 없습니다.');
      }
      
      const charCount = generatedContent.replace(/\s+/g, '').length;
      const fakeMockResult = {
        title: finalInput.topic || finalInput.keywords[0] || '안내',
        content: generatedContent,
        charCount,
        usedKeywords: finalInput.keywords,
        warnings: []
      };

      const draftData = createGeneratedPostDraft(finalInput, useMock ? mockResult : fakeMockResult);
      const savedDraft = await generatedPostApi.createGeneratedPost(draftData);
      setCurrentDraft(savedDraft);
      refetchHistory();
    } catch (err: any) {
      alert(err.message || '생성 중 서버 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!currentDraft) return;
    
    const isEdited = currentDraft.generatedContent !== currentDraft.editedContent;
    const newStatus = (currentDraft.status === 'draft' && isEdited) ? 'edited' : currentDraft.status;
    
    setIsSubmitting(true);
    try {
      const updated = await generatedPostApi.updateGeneratedPost(currentDraft.id, {
        editedContent: currentDraft.editedContent,
        charCountEdited: currentDraft.charCountEdited,
        status: newStatus,
        updatedAt: new Date().toISOString()
      });
      setCurrentDraft(updated);
      refetchHistory();
      alert('초안이 저장되었습니다.');
    } catch (err: any) {
      alert(err.message || '초안 저장에 실패했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveAsTraining = async () => {
    if (!currentDraft) return;
    if (!currentDraft.editedContent) return alert('수정된 내용이 없습니다.');

    setIsSubmitting(true);
    try {
      const newExample: ExamplePost = {
        id: 'e_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
        hospitalId: currentDraft.hospitalId,
        title: currentDraft.topic || currentDraft.keywords[0] || 'AI 생성글 수정본',
        content: currentDraft.editedContent,
        sourceType: 'corrected',
        styleMemo: 'AI 생성글 수정본 기반 학습자료',
        createdAt: new Date().toISOString()
      };
      
      await examplePostApi.createExamplePost(newExample);

      const updated = await generatedPostApi.updateGeneratedPost(currentDraft.id, {
        status: 'learned',
        updatedAt: new Date().toISOString()
      });
      setCurrentDraft(updated);
      refetchHistory();

      alert('수정본이 학습자료로 저장되었습니다.');
    } catch (err: any) {
      alert(err.message || '저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const loadHistory = (post: GeneratedPost) => {
    setCurrentDraft(post);
    setInput({
      hospitalId: post.hospitalId,
      pattern: post.pattern,
      keywords: post.keywords,
      topic: post.topic || '',
      targetLength: post.targetLength || '',
      promptTemplateId: post.promptTemplateId || '',
      writingTone: post.writingTone || '',
      useQuote: post.useQuote || false,
      extraPrompt: post.extraPrompt || '',
      imageCount: null,
    });
    setKeywordInput(post.keywords.join(', '));
  };

  const handleDeleteHistory = async (id: string) => {
    if (!confirm('정말로 이 기록을 삭제하시겠습니까?')) return;
    
    try {
      await generatedPostApi.deleteGeneratedPost(id);
      if (currentDraft?.id === id) {
        setCurrentDraft(null);
      }
      refetchHistory();
    } catch (err: any) {
      alert(err.message || '기록 삭제에 실패했습니다.');
    }
  };

  // 검색 필터링 적용 (메모이제이션)
  const filteredHistory = useMemo(() => {
    if (!searchQuery.trim()) return allHistoryPosts;
    
    const query = searchQuery.toLowerCase();
    return allHistoryPosts.filter(post => {
      const hospitalName = hospitals.find(h => h.id === post.hospitalId)?.name || '';
      return (
        hospitalName.toLowerCase().includes(query) ||
        (post.topic || '').toLowerCase().includes(query) ||
        post.keywords.join(' ').toLowerCase().includes(query) ||
        post.status.toLowerCase().includes(query) ||
        post.generatedContent.toLowerCase().includes(query) ||
        post.editedContent.toLowerCase().includes(query)
      );
    });
  }, [allHistoryPosts, searchQuery, hospitals]);

  const displayedHistory = filteredHistory.slice(0, displayLimit);

  return (
    <div className="space-y-6">
      {/* Input Section */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <h2 className="text-lg font-bold text-slate-800 mb-4">새 글 생성 설정</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">병원 선택 <span className="text-red-500">*</span></label>
            <select 
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-slate-100 disabled:text-slate-400"
              value={input.hospitalId}
              onChange={e => setInput({...input, hospitalId: e.target.value})}
              disabled={hospitalsLoading || !!hospitalsError || hospitals.length === 0}
            >
              <option value="">
                {hospitalsLoading ? '병원 목록 불러오는 중...' : 
                 hospitalsError ? '병원 목록 오류' :
                 hospitals.length === 0 ? '등록된 병원이 없습니다' : '병원을 선택하세요'}
              </option>
              {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
          
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">패턴 <span className="text-red-500">*</span></label>
            <select 
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              value={input.pattern}
              onChange={e => setInput({...input, pattern: e.target.value as 'info' | 'doctor'})}
            >
              <option value="info">정보형 (3인칭)</option>
              <option value="doctor">의사 직접 작성형 (1인칭)</option>
            </select>
          </div>
          
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">키워드 (쉼표 구분) <span className="text-red-500">*</span></label>
            <input 
              type="text"
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="예: 백내장 수술, 노안 교정"
              value={keywordInput}
              onChange={e => setKeywordInput(e.target.value)}
            />
          </div>
          
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">주제 (선택)</label>
            <input 
              type="text"
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="예: 안전한 백내장 수술 방법"
              value={input.topic}
              onChange={e => setInput({...input, topic: e.target.value})}
            />
          </div>
          
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">목표 글자수 (선택)</label>
            <input 
              type="number"
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="예: 1500"
              value={input.targetLength || ''}
              min={0}
              onChange={e => {
                const val = e.target.value;
                setInput({...input, targetLength: val === '' ? '' : Number(val)});
              }}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">사진 개수 직접 지정</label>
            <input 
              type="number"
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="비워두면 참고글 기준 자동"
              value={input.imageCount === null ? '' : input.imageCount}
              min={1}
              max={20}
              onChange={e => {
                const val = e.target.value;
                if (val === '') {
                  setInput({...input, imageCount: null});
                } else {
                  setInput({...input, imageCount: Number(val)});
                }
              }}
            />
            <p className="text-xs text-slate-500 mt-1">상위글 분석 기준을 따르려면 비워두세요. 특정 개수로 맞추려면 숫자만 입력하세요.</p>
          </div>
          
          <div className="space-y-2 lg:col-span-2">
            <label className="block text-sm font-medium text-slate-700">병원 전용 프롬프트 (자동 적용)</label>
            {(() => {
              const selectedHospital = hospitals.find(h => h.id === input.hospitalId);
              if (!selectedHospital) {
                return <div className="p-3 bg-slate-50 border border-slate-200 rounded text-sm text-slate-400">병원을 먼저 선택해주세요.</div>;
              }
              if (!selectedHospital.hospitalPrompt) {
                return <div className="p-3 bg-orange-50 border border-orange-200 rounded text-sm text-orange-600">설정된 병원 전용 프롬프트가 없습니다. (병원 관리에서 추가 가능)</div>;
              }
              return (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded text-sm font-mono text-slate-700 max-h-24 overflow-y-auto">
                  {selectedHospital.hospitalPrompt}
                </div>
              );
            })()}
          </div>
          
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">문체 (선택)</label>
            <input 
              type="text"
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="예: ~입니다 체, 부드러운 설명형"
              value={input.writingTone}
              onChange={e => setInput({...input, writingTone: e.target.value})}
            />
          </div>
          
          <div className="space-y-2 lg:col-span-2 flex items-center mt-6">
            <label className="flex items-center space-x-3 cursor-pointer">
              <input 
                type="checkbox"
                className="w-5 h-5 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                checked={input.useQuote}
                onChange={e => setInput({...input, useQuote: e.target.checked})}
              />
              <span className="text-sm font-medium text-slate-700">인용구 포함</span>
            </label>
          </div>

          <div className="space-y-2 lg:col-span-3">
            <label className="block text-sm font-medium text-slate-700">추가 요청사항 (선택)</label>
            <textarea 
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="추가로 AI에 지시할 내용이 있다면 입력하세요."
              rows={2}
              value={input.extraPrompt}
              onChange={e => setInput({...input, extraPrompt: e.target.value})}
            />
          </div>
          
          {/* 개발용 Mock 기능: 실제 서비스에서는 숨기거나 관리자만 표시하는 것을 권장 */}
          <div className="space-y-2 lg:col-span-3 flex items-center justify-end mt-2">
            <label className="flex items-center space-x-2 cursor-pointer text-slate-500 hover:text-slate-700">
              <input 
                type="checkbox"
                className="w-4 h-4 rounded border-slate-300"
                checked={useMock}
                onChange={e => setUseMock(e.target.checked)}
              />
              <span className="text-xs font-medium">Mock 테스트 모드 (API 호출 안 함)</span>
            </label>
          </div>
        </div>
        
        <div className="mt-6 flex flex-col items-end gap-2">
          {!examplesLoading && !examplesError && examplePosts.length === 0 && input.hospitalId && (
            <p className="text-sm text-orange-600 font-medium">⚠️ 해당 병원의 학습 글이 없습니다. (생성은 가능합니다)</p>
          )}
          <button 
            onClick={handleGenerate}
            disabled={hospitals.length === 0 || examplesLoading || isSubmitting}
            className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors disabled:opacity-50 disabled:bg-slate-400"
          >
            {isSubmitting ? '생성 및 저장 중...' : examplesLoading ? '학습 데이터 불러오는 중...' : (useMock ? '블로그 초안 생성 (Mock)' : 'AI 블로그 초안 생성')}
          </button>
        </div>
      </div>

      {/* Editor Section */}
      {currentDraft && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm animate-fade-in">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-4">
            <h2 className="text-lg font-bold text-slate-800">결과 검토 및 수정</h2>
            <div className="flex space-x-3">
              <button 
                onClick={handleSaveDraft}
                className="px-4 py-2 border border-blue-600 text-blue-600 hover:bg-blue-50 font-medium rounded-lg transition-colors"
              >
                초안 저장
              </button>
              <button 
                onClick={handleSaveAsTraining}
                disabled={isSubmitting}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg shadow-sm transition-colors disabled:opacity-50"
              >
                {isSubmitting ? '저장 중...' : '수정본 학습자료로 저장'}
              </button>
            </div>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2 flex flex-col">
              <div className="flex justify-between items-center">
                <label className="block text-sm font-medium text-slate-700">
                  자동 생성글 원본 (참고용)
                </label>
                <button
                  onClick={() => {
                    const hName = hospitals.find(h => h.id === currentDraft.hospitalId)?.name || '병원';
                    const fname = sanitizeFilename(`${hName}_${currentDraft.topic || currentDraft.keywords[0] || '안내'}_생성글.txt`);
                    downloadTextFile(fname, currentDraft.generatedContent);
                  }}
                  disabled={!currentDraft.generatedContent}
                  className="text-xs px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded transition-colors disabled:opacity-50"
                >
                  ↓ 생성글 txt 다운로드
                </button>
              </div>
              <textarea 
                className="w-full flex-1 min-h-[500px] p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 outline-none resize-y"
                readOnly
                value={currentDraft.generatedContent}
              />
            </div>
            <div className="space-y-2 flex flex-col">
              <div className="flex justify-between items-center">
                <label className="block text-sm font-medium text-slate-700">
                  수정본 (직접 편집 가능)
                </label>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-blue-600 font-medium">
                    {currentDraft.charCountEdited}자 (공백 제외)
                  </span>
                  <button
                    onClick={() => {
                      const hName = hospitals.find(h => h.id === currentDraft.hospitalId)?.name || '병원';
                      const fname = sanitizeFilename(`${hName}_${currentDraft.topic || currentDraft.keywords[0] || '안내'}_수정본.txt`);
                      downloadTextFile(fname, currentDraft.editedContent);
                    }}
                    disabled={!currentDraft.editedContent}
                    className="text-xs px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded transition-colors disabled:opacity-50"
                  >
                    ↓ 수정본 txt 다운로드
                  </button>
                </div>
              </div>
              <textarea 
                className="w-full flex-1 min-h-[500px] p-4 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-slate-800 resize-y"
                value={currentDraft.editedContent}
                onChange={e => setCurrentDraft({
                  ...currentDraft, 
                  editedContent: e.target.value, 
                  charCountEdited: e.target.value.replace(/\s+/g, '').length
                })}
              />
            </div>
          </div>
        </div>
      )}

      {/* History Section */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-4">
          <h2 className="text-lg font-bold text-slate-800">최근 생성 히스토리</h2>
          <div className="w-full sm:w-64">
            <input 
              type="text"
              placeholder="검색어 입력 (병원, 주제, 키워드, 본문)"
              className="w-full p-2 text-sm border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setDisplayLimit(5); // 검색어 변경 시 더보기 초기화
              }}
            />
          </div>
        </div>
        
        {displayedHistory.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
            {searchQuery ? '검색 결과가 없습니다.' : '생성된 히스토리가 없습니다.'}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 border-y border-slate-200 text-slate-700">
                  <tr>
                    <th className="p-3 font-semibold">생성일</th>
                    <th className="p-3 font-semibold">병원명</th>
                    <th className="p-3 font-semibold">주제/키워드</th>
                    <th className="p-3 font-semibold">상태</th>
                    <th className="p-3 font-semibold">글자수</th>
                    <th className="p-3 font-semibold text-right">액션</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedHistory.map(post => {
                    const hospital = hospitals.find(h => h.id === post.hospitalId);
                    const safeTime = new Date(post.createdAt).getTime();
                    const dateStr = safeTime ? new Date(post.createdAt).toLocaleDateString() : '날짜 없음';
                    
                    return (
                      <tr key={post.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                        <td className="p-3">{dateStr}</td>
                        <td className="p-3 font-medium text-slate-800">{hospital?.name || '알 수 없음'}</td>
                        <td className="p-3 max-w-xs">
                          <div className="truncate font-medium text-slate-700" title={post.topic || '주제 없음'}>
                            {post.topic || '주제 없음'}
                          </div>
                          <div className="truncate text-xs text-slate-500 mt-1" title={post.keywords.join(', ')}>
                            {post.keywords.join(', ')}
                          </div>
                        </td>
                        <td className="p-3">
                          <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                            post.status === 'published' ? 'bg-green-100 text-green-700' :
                            post.status === 'learned' ? 'bg-teal-100 text-teal-700' :
                            post.status === 'edited' ? 'bg-blue-100 text-blue-700' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {post.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="p-3 text-xs">
                          <div>원본: {post.charCountGenerated}자</div>
                          {post.status !== 'draft' && <div className="text-blue-600">수정: {post.charCountEdited}자</div>}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex justify-end gap-2">
                            <button 
                              onClick={() => loadHistory(post)}
                              className="text-blue-600 hover:text-blue-800 font-medium px-2 py-1 hover:bg-blue-50 rounded transition-colors"
                            >
                              불러오기
                            </button>
                            <button 
                              onClick={() => handleDeleteHistory(post.id)}
                              className="text-red-500 hover:text-red-700 font-medium px-2 py-1 hover:bg-red-50 rounded transition-colors"
                            >
                              삭제
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex justify-center gap-3 mt-4">
              {filteredHistory.length > displayLimit && (
                <button 
                  onClick={() => setDisplayLimit(prev => prev + 5)}
                  className="px-6 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-lg transition-colors border border-slate-200"
                >
                  더보기 ({filteredHistory.length - displayLimit}개 남음)
                </button>
              )}
              {displayLimit > 5 && (
                <button 
                  onClick={() => setDisplayLimit(5)}
                  className="px-6 py-2 text-slate-500 hover:text-slate-700 font-medium text-sm rounded-lg transition-colors"
                >
                  접기
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
