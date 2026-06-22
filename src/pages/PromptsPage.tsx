import { useState, useMemo } from 'react';
import { useHospitals } from '../hooks/useHospitals';
import * as hospitalApi from '../lib/hospitalApi';
import type { Hospital } from '../types';

type FilterType = 'all' | 'filled' | 'empty';

export function PromptsPage() {
  const { hospitals, loading: hospitalsLoading, error: hospitalsError, refetch } = useHospitals();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [currentPrompt, setCurrentPrompt] = useState<string>('');
  
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSelect = (hospital: Hospital) => {
    setSelectedId(hospital.id);
    setCurrentPrompt(hospital.hospitalPrompt || '');
  };

  const handleSave = async () => {
    if (!selectedId) return;
    
    setIsSubmitting(true);
    try {
      await hospitalApi.updateHospital(selectedId, { hospitalPrompt: currentPrompt });
      await refetch();
      alert('병원 전용 프롬프트가 저장되었습니다.');
    } catch (err: any) {
      alert(err.message || '저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredHospitals = useMemo(() => {
    let result = hospitals;

    // Filter Type
    if (filterType === 'filled') {
      result = result.filter(h => h.hospitalPrompt && h.hospitalPrompt.trim().length > 0);
    } else if (filterType === 'empty') {
      result = result.filter(h => !h.hospitalPrompt || h.hospitalPrompt.trim().length === 0);
    }

    // Search Query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(h => {
        const doctors = h.doctorNames?.join(', ') || h.doctorName || '';
        return (
          h.name.toLowerCase().includes(query) ||
          h.specialty.toLowerCase().includes(query) ||
          doctors.toLowerCase().includes(query) ||
          (h.hospitalPrompt || '').toLowerCase().includes(query)
        );
      });
    }

    return result;
  }, [hospitals, filterType, searchQuery]);

  return (
    <div className="flex flex-col lg:flex-row gap-6 animate-fade-in h-[calc(100vh-8rem)]">
      {/* Left Column: Hospital List */}
      <div className="w-full lg:w-1/3 flex flex-col gap-4 h-full">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col h-full overflow-hidden">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-800 mb-4">병원 프롬프트 상태</h2>
            
            <div className="space-y-3">
              <input 
                type="text"
                placeholder="병원명, 진료과목, 원장, 프롬프트 검색"
                className="w-full p-2 text-sm border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
              <div className="flex gap-2">
                <button
                  onClick={() => setFilterType('all')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded transition-colors ${filterType === 'all' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  전체 보기
                </button>
                <button
                  onClick={() => setFilterType('filled')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded transition-colors ${filterType === 'filled' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-600 hover:bg-blue-100'}`}
                >
                  프롬프트 있음
                </button>
                <button
                  onClick={() => setFilterType('empty')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded transition-colors ${filterType === 'empty' ? 'bg-orange-500 text-white' : 'bg-orange-50 text-orange-600 hover:bg-orange-100'}`}
                >
                  프롬프트 없음
                </button>
              </div>
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {hospitalsLoading ? (
              <div className="p-4 text-center text-slate-500 bg-slate-50 rounded-lg">
                불러오는 중...
              </div>
            ) : hospitalsError ? (
              <div className="p-4 text-center text-red-500 bg-red-50 rounded-lg border border-dashed border-red-200">
                {hospitalsError}
              </div>
            ) : filteredHospitals.length === 0 ? (
              <div className="p-4 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                {searchQuery || filterType !== 'all' ? '조건에 맞는 병원이 없습니다.' : '등록된 병원이 없습니다.'}
              </div>
            ) : (
              filteredHospitals.map(hospital => {
                const hasPrompt = hospital.hospitalPrompt && hospital.hospitalPrompt.trim().length > 0;
                
                return (
                  <div 
                    key={hospital.id}
                    onClick={() => handleSelect(hospital)}
                    className={`p-4 rounded-lg cursor-pointer transition-colors border ${
                      selectedId === hospital.id 
                        ? 'border-blue-500 bg-blue-50' 
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <h3 className={`font-bold ${selectedId === hospital.id ? 'text-blue-700' : 'text-slate-800'}`}>
                        {hospital.name}
                      </h3>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                        hasPrompt ? 'bg-blue-100 text-blue-700' : 'bg-orange-100 text-orange-700'
                      }`}>
                        {hasPrompt ? '입력됨' : '미입력'}
                      </span>
                    </div>
                    <div className="flex gap-2 text-xs text-slate-500 mb-2">
                      <span className="bg-slate-100 px-1.5 rounded">{hospital.specialty}</span>
                      <span>원장: {(hospital.doctorNames && hospital.doctorNames.length > 0) ? hospital.doctorNames.join(', ') : (hospital.doctorName || '미등록')}</span>
                    </div>
                    {hasPrompt && (
                      <p className="text-xs text-slate-400 line-clamp-2 bg-white/50 p-1.5 rounded border border-slate-100">
                        {hospital.hospitalPrompt}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Detail Form */}
      <div className="w-full lg:w-2/3 flex flex-col h-full">
        {selectedId ? (
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm h-full flex flex-col">
            <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-800">병원 전용 프롬프트 편집</h2>
                <p className="text-sm text-slate-500 mt-1">
                  선택된 병원: <span className="font-bold text-slate-700">{hospitals.find(h => h.id === selectedId)?.name}</span>
                </p>
              </div>
              <button 
                onClick={handleSave}
                disabled={isSubmitting}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors disabled:opacity-50"
              >
                {isSubmitting ? '저장 중...' : '저장하기'}
              </button>
            </div>

            <div className="flex-1 flex flex-col min-h-0 space-y-2">
              <label className="block text-sm font-medium text-slate-700">
                프롬프트 내용 <span className="font-normal text-xs text-slate-400 ml-2">(AI가 이 병원의 글을 생성할 때 가장 최우선으로 참고하는 절대 지침입니다.)</span>
              </label>
              <textarea 
                value={currentPrompt}
                onChange={e => setCurrentPrompt(e.target.value)}
                className="w-full flex-1 p-4 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none font-mono text-sm bg-blue-50/30 leading-relaxed text-slate-800"
                placeholder="예: 과장 표현 없이 정보성 중심으로 작성하고, 진료 철학을 강조할 것. '저희 병원은' 등의 1인칭 표현을 피하고 3인칭 객관적 어조를 사용할 것..." 
              />
            </div>
            
            <div className="mt-4 bg-slate-50 p-4 rounded-lg border border-slate-200">
              <h3 className="text-sm font-bold text-slate-700 mb-2">💡 프롬프트 작성 팁</h3>
              <ul className="text-xs text-slate-500 space-y-1 list-disc pl-4">
                <li>글의 전체적인 톤앤매너(예: 친근한, 전문적인, 객관적인)를 명시해주세요.</li>
                <li>자주 다루는 질환이나 검사에 대한 병원만의 특별한 어필 포인트를 서술형으로 묶어주면 좋습니다.</li>
                <li>의료법 위반 소지가 있는 단어의 회피 지시를 적어주어도 좋습니다.</li>
                <li>이 내용은 <b>[병원별 작성 조건(fixedRules)]</b>과 별개로 작동하며, AI의 문장 생성 스타일에 더 직접적인 영향을 미칩니다.</li>
              </ul>
            </div>
          </div>
        ) : (
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center h-full text-slate-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
            <p className="text-lg font-medium">좌측 목록에서 병원을 선택해주세요.</p>
          </div>
        )}
      </div>
    </div>
  );
}
