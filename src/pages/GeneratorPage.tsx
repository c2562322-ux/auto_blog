import { useState, useEffect } from 'react';
import { storage } from '../lib/storage';
import { generateMockPost, createGeneratedPostDraft } from '../lib/generator';
import type { Hospital, PromptTemplate, GeneratedPost, GenerationInput, ExamplePost } from '../types';

export function GeneratorPage() {
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [examplePosts, setExamplePosts] = useState<ExamplePost[]>([]);
  const [historyPosts, setHistoryPosts] = useState<GeneratedPost[]>([]);

  const [input, setInput] = useState<GenerationInput>({
    hospitalId: '',
    pattern: 'info',
    keywords: [],
    topic: '',
    targetLength: 'medium',
    promptTemplateId: '',
    writingTone: '',
    useQuote: false,
    extraPrompt: '',
  });

  const [keywordInput, setKeywordInput] = useState('');
  const [currentDraft, setCurrentDraft] = useState<GeneratedPost | null>(null);

  useEffect(() => {
    setHospitals(storage.getHospitals());
    setPromptTemplates(storage.getPromptTemplates());
    setExamplePosts(storage.getExamplePosts());
    setHistoryPosts(
      storage.getGeneratedPosts()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 5)
    );
  }, []);

  const handleGenerate = () => {
    if (!input.hospitalId) return alert('병원을 선택해주세요.');
    if (!input.pattern) return alert('패턴을 선택해주세요.');
    
    const keywords = keywordInput.split(',').map(k => k.trim()).filter(Boolean);
    if (keywords.length === 0) return alert('키워드를 1개 이상 입력해주세요.');

    const finalInput = { ...input, keywords };

    // Update state to reflect current keywords formatting
    setInput(finalInput);
    setKeywordInput(keywords.join(', '));

    const mockResult = generateMockPost(finalInput, hospitals, examplePosts, promptTemplates);
    const draft = createGeneratedPostDraft(finalInput, mockResult);
    
    // Warnings alert
    if (mockResult.warnings.length > 0) {
      alert('생성 중 경고 발생:\n' + mockResult.warnings.join('\n'));
    }
    
    setCurrentDraft(draft);
  };

  const handleSaveDraft = () => {
    if (!currentDraft) return;
    
    const allPosts = storage.getGeneratedPosts();
    const existingIndex = allPosts.findIndex(p => p.id === currentDraft.id);
    
    const isEdited = currentDraft.generatedContent !== currentDraft.editedContent;
    if (currentDraft.status === 'draft' && isEdited) {
      currentDraft.status = 'edited';
    }
    currentDraft.updatedAt = new Date().toISOString();

    if (existingIndex >= 0) {
      allPosts[existingIndex] = currentDraft;
    } else {
      allPosts.unshift(currentDraft);
    }
    
    storage.setGeneratedPosts(allPosts);
    setHistoryPosts(
      allPosts
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 5)
    );
    alert('초안이 저장되었습니다.');
  };

  const handleSaveAsTraining = () => {
    if (!currentDraft) return;
    if (!currentDraft.editedContent) return alert('수정된 내용이 없습니다.');

    const allExamples = storage.getExamplePosts();
    const newExample: ExamplePost = {
      id: 'e_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
      hospitalId: currentDraft.hospitalId,
      title: currentDraft.topic || currentDraft.keywords[0] || 'AI 생성글 수정본',
      content: currentDraft.editedContent,
      sourceType: 'corrected',
      styleMemo: 'AI 생성글 수정본 기반 학습자료',
      createdAt: new Date().toISOString()
    };
    
    allExamples.unshift(newExample);
    storage.setExamplePosts(allExamples);
    setExamplePosts(allExamples);

    currentDraft.status = 'learned';
    setCurrentDraft({ ...currentDraft });
    handleSaveDraft(); // Save the status change in generatedPosts

    alert('수정본이 학습자료로 저장되었습니다.');
  };

  const loadHistory = (post: GeneratedPost) => {
    setCurrentDraft(post);
    setInput({
      hospitalId: post.hospitalId,
      pattern: post.pattern,
      keywords: post.keywords,
      topic: post.topic || '',
      targetLength: post.targetLength || 'medium',
      promptTemplateId: post.promptTemplateId || '',
      writingTone: post.writingTone || '',
      useQuote: post.useQuote || false,
      extraPrompt: post.extraPrompt || '',
    });
    setKeywordInput(post.keywords.join(', '));
  };

  return (
    <div className="space-y-6">
      {/* Input Section */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <h2 className="text-lg font-bold text-slate-800 mb-4">새 글 생성 설정</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">병원 선택 <span className="text-red-500">*</span></label>
            <select 
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              value={input.hospitalId}
              onChange={e => setInput({...input, hospitalId: e.target.value})}
            >
              <option value="">병원을 선택하세요</option>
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
            <select 
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              value={input.targetLength}
              onChange={e => setInput({...input, targetLength: e.target.value})}
            >
              <option value="short">짧게 (약 600자)</option>
              <option value="medium">기본 (약 900자)</option>
              <option value="long">길게 (약 1200자)</option>
            </select>
          </div>
          
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">프롬프트 템플릿 (선택)</label>
            <select 
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
              value={input.promptTemplateId}
              onChange={e => setInput({...input, promptTemplateId: e.target.value})}
            >
              <option value="">기본 (템플릿 없음)</option>
              {promptTemplates.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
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
              <span className="text-sm font-medium text-slate-700">제목 아래 인용구 포함하기</span>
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
        </div>
        
        <div className="mt-6 flex justify-end">
          <button 
            onClick={handleGenerate}
            className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors"
          >
            블로그 초안 생성 (Mock)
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
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg shadow-sm transition-colors"
              >
                수정본 학습자료로 저장
              </button>
            </div>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2 flex flex-col">
              <label className="block text-sm font-medium text-slate-700">
                자동 생성글 원본 (참고용)
              </label>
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
                <span className="text-sm text-blue-600 font-medium">
                  {currentDraft.charCountEdited}자 (공백 제외)
                </span>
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
        <h2 className="text-lg font-bold text-slate-800 mb-4">최근 생성 히스토리 (최대 5건)</h2>
        {historyPosts.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
            최근 생성된 글이 없습니다.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 border-y border-slate-200 text-slate-700">
                <tr>
                  <th className="p-3 font-semibold">작성일</th>
                  <th className="p-3 font-semibold">병원</th>
                  <th className="p-3 font-semibold">주제/키워드</th>
                  <th className="p-3 font-semibold">상태</th>
                  <th className="p-3 font-semibold text-right">액션</th>
                </tr>
              </thead>
              <tbody>
                {historyPosts.map(post => {
                  const hospital = hospitals.find(h => h.id === post.hospitalId);
                  return (
                    <tr key={post.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                      <td className="p-3">{new Date(post.createdAt).toLocaleDateString()}</td>
                      <td className="p-3 font-medium text-slate-800">{hospital?.name || '알 수 없음'}</td>
                      <td className="p-3 truncate max-w-xs" title={post.topic || post.keywords.join(', ')}>
                        {post.topic || post.keywords.join(', ')}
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
                      <td className="p-3 text-right">
                        <button 
                          onClick={() => loadHistory(post)}
                          className="text-blue-600 hover:text-blue-800 font-medium px-3 py-1 hover:bg-blue-50 rounded transition-colors"
                        >
                          불러오기
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
