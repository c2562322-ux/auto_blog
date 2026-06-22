import { useState, useEffect } from 'react';
import * as hospitalApi from '../lib/hospitalApi';
import type { Hospital } from '../types';

const INITIAL_FORM_STATE = {
  name: '',
  specialty: '',
  doctorNames: [] as string[],
  treatments: '',
  fixedRules: '',
  hospitalPrompt: '',
  forbiddenWords: '',
};

export function HospitalsPage() {
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);
  const [doctorNameInput, setDoctorNameInput] = useState('');
  
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    loadHospitals();
  }, []);

  const loadHospitals = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const data = await hospitalApi.getHospitals();
      setHospitals(data);
    } catch (err: any) {
      setErrorMsg(err.message || '병원 목록을 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelect = (hospital: Hospital) => {
    setSelectedId(hospital.id);
    setFormData({
      name: hospital.name,
      specialty: hospital.specialty,
      doctorNames: hospital.doctorNames || (hospital.doctorName ? [hospital.doctorName] : []),
      treatments: hospital.treatments || '',
      fixedRules: hospital.fixedRules || '',
      hospitalPrompt: hospital.hospitalPrompt || '',
      forbiddenWords: hospital.forbiddenWords || '',
    });
    setDoctorNameInput('');
  };

  const handleCreateNew = () => {
    setSelectedId(null);
    setFormData(INITIAL_FORM_STATE);
    setDoctorNameInput('');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAddDoctor = () => {
    const name = doctorNameInput.trim();
    if (name && !formData.doctorNames.includes(name)) {
      setFormData({ ...formData, doctorNames: [...formData.doctorNames, name] });
    }
    setDoctorNameInput('');
  };

  const handleRemoveDoctor = (name: string) => {
    setFormData({ ...formData, doctorNames: formData.doctorNames.filter(d => d !== name) });
  };

  const handleSave = async () => {
    if (!formData.name.trim() || !formData.specialty.trim() || formData.doctorNames.length === 0 || 
        !formData.treatments.trim() || !formData.hospitalPrompt.trim() || !formData.forbiddenWords.trim()) {
      alert('필수 항목을 모두 입력해주세요.\n(병원명, 진료과목, 원장명 최소 1명, 치료법/진료 정보, 금지 표현, 병원 전용 프롬프트)');
      return;
    }

    setIsSubmitting(true);
    try {
      if (selectedId) {
        await hospitalApi.updateHospital(selectedId, formData);
        alert('수정되었습니다.');
      } else {
        const newHospital = await hospitalApi.createHospital(formData);
        setSelectedId(newHospital.id);
        alert('등록되었습니다.');
      }
      await loadHospitals();
    } catch (err: any) {
      alert(err.message || '저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    if (confirm('정말로 이 병원을 삭제하시겠습니까?\n(등록된 생성글/학습글은 자동으로 삭제되지 않습니다)')) {
      setIsSubmitting(true);
      try {
        await hospitalApi.deleteHospital(selectedId);
        handleCreateNew();
        await loadHospitals();
      } catch (err: any) {
        alert(err.message || '삭제 중 오류가 발생했습니다.');
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 animate-fade-in">
      {/* Left Column: Hospital List */}
      <div className="w-full lg:w-1/3 flex flex-col gap-4">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-slate-800">병원 목록</h2>
            <button 
              onClick={handleCreateNew}
              className="px-3 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium text-sm rounded transition-colors"
            >
              + 새 병원
            </button>
          </div>
          
          <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
            {isLoading ? (
              <div className="p-4 text-center text-slate-500 bg-slate-50 rounded-lg">
                불러오는 중...
              </div>
            ) : errorMsg ? (
              <div className="p-4 text-center text-red-500 bg-red-50 rounded-lg border border-dashed border-red-200">
                {errorMsg}
              </div>
            ) : hospitals.length === 0 ? (
              <div className="p-4 text-center text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                등록된 병원이 없습니다.
              </div>
            ) : (
              hospitals.map(hospital => (
                <div 
                  key={hospital.id}
                  onClick={() => handleSelect(hospital)}
                  className={`p-4 rounded-lg cursor-pointer transition-colors border ${
                    selectedId === hospital.id 
                      ? 'border-blue-500 bg-blue-50' 
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <h3 className={`font-bold ${selectedId === hospital.id ? 'text-blue-700' : 'text-slate-800'}`}>
                      {hospital.name}
                    </h3>
                    <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded">
                      {hospital.specialty}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    원장: {(hospital.doctorNames && hospital.doctorNames.length > 0) ? hospital.doctorNames.join(', ') : (hospital.doctorName || '미등록')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Form */}
      <div className="w-full lg:w-2/3">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-800">
              {selectedId ? '병원 정보 수정' : '새 병원 등록'}
            </h2>
            {selectedId && (
              <button 
                onClick={handleDelete}
                disabled={isSubmitting}
                className="px-3 py-1.5 border border-red-200 text-red-600 hover:bg-red-50 font-medium text-sm rounded transition-colors disabled:opacity-50"
              >
                삭제
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">병원명 <span className="text-red-500">*</span></label>
              <input name="name" value={formData.name} onChange={handleChange} className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="예: 다나연합내과" />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">진료과목 <span className="text-red-500">*</span></label>
              <input name="specialty" value={formData.specialty} onChange={handleChange} className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="예: 내과, 안과" />
            </div>
            
            <div className="space-y-2 md:col-span-2">
              <label className="block text-sm font-medium text-slate-700">원장명 (최소 1명 이상) <span className="text-red-500">*</span></label>
              <div className="flex gap-2">
                <input 
                  type="text"
                  value={doctorNameInput}
                  onChange={(e) => setDoctorNameInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddDoctor())}
                  className="flex-1 p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none" 
                  placeholder="예: 김다나 (입력 후 Enter 또는 추가 버튼)" 
                />
                <button 
                  onClick={handleAddDoctor}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded transition-colors"
                  type="button"
                >
                  + 추가
                </button>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {formData.doctorNames.map(name => (
                  <span key={name} className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-50 text-blue-700 border border-blue-100">
                    {name}
                    <button 
                      onClick={() => handleRemoveDoctor(name)}
                      className="ml-2 text-blue-400 hover:text-blue-600 focus:outline-none"
                    >
                      &times;
                    </button>
                  </span>
                ))}
                {formData.doctorNames.length === 0 && (
                  <span className="text-sm text-slate-400">등록된 원장님이 없습니다.</span>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">치료법 / 진료 정보 / 병원 특이사항 <span className="text-red-500">*</span></label>
              <p className="text-xs text-slate-500 mb-1">병원의 핵심 진료 내용, 주요 치료 방법, 특화된 장비나 시스템 등을 상세히 적어주세요. AI가 핵심 소재로 활용합니다.</p>
              <textarea name="treatments" value={formData.treatments} onChange={handleChange} rows={4} className="w-full p-3 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none resize-y" placeholder="예: 백내장 수술 특화, 2023년형 최신 레이저 장비 도입..." />
            </div>
            
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">병원별 작성 조건 (고정 규칙) (선택)</label>
              <p className="text-xs text-slate-500 mb-1">모든 블로그 포스팅에 반드시 포함되거나 지켜져야 할 병원만의 철칙을 적어주세요.</p>
              <textarea name="fixedRules" value={formData.fixedRules} onChange={handleChange} rows={3} className="w-full p-3 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none resize-y" placeholder="예: 반드시 원장 직접 진료를 강조할 것. 100대 이상 주차 가능한 주차장 완비 안내 필수." />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">병원 전용 프롬프트 <span className="text-red-500">*</span></label>
              <p className="text-xs text-slate-500 mb-1">AI에게 전달할 해당 병원만의 전용 시스템 지침을 작성하세요. (예: "이 병원은 과장 표현 없이 정보성 중심으로 작성할 것")</p>
              <textarea name="hospitalPrompt" value={formData.hospitalPrompt} onChange={handleChange} rows={5} className="w-full p-3 border border-blue-300 rounded focus:ring-2 focus:ring-blue-500 outline-none resize-y font-mono text-sm bg-blue-50/30" placeholder="AI 프롬프트 지침 입력..." />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">금지 표현 (쉼표로 구분) <span className="text-red-500">*</span></label>
              <p className="text-xs text-slate-500 mb-1">의료법상 문제가 되거나 병원에서 꺼리는 단어를 입력하세요. AI 결과물에 해당 단어가 감지되면 마스킹 처리됩니다.</p>
              <textarea name="forbiddenWords" value={formData.forbiddenWords} onChange={handleChange} rows={2} className="w-full p-3 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none resize-y" placeholder="예: 완치, 100% 보장, 무조건, 부작용 없음" />
            </div>
          </div>

          <div className="mt-8 flex justify-end">
            <button 
              onClick={handleSave}
              disabled={isSubmitting}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors disabled:opacity-50"
            >
              {isSubmitting ? '처리 중...' : (selectedId ? '수정 내용 저장' : '새 병원 등록')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
