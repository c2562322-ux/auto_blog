import { useState, useEffect, useMemo } from 'react';
import { storage } from '../lib/storage';
import { useHospitals } from '../hooks/useHospitals';
import { useExamplePosts } from '../hooks/useExamplePosts';
import type { GeneratedPost } from '../types';
import { StatCard } from '../components/StatCard';

// 안전한 날짜 파싱 유틸리티
const formatDate = (dateStr: string | undefined | null) => {
  if (!dateStr) return '-';
  const time = new Date(dateStr).getTime();
  if (isNaN(time)) return '-';
  return new Date(time).toLocaleDateString();
};

export function DashboardPage() {
  const { hospitals, loading: hospitalsLoading, error: hospitalsError } = useHospitals();
  const { examplePosts, loading: examplesLoading } = useExamplePosts();
  const [generatedPosts, setGeneratedPosts] = useState<GeneratedPost[]>([]);

  useEffect(() => {
    setGeneratedPosts(storage.getGeneratedPosts());
  }, []);

  // 통계 계산
  const stats = useMemo(() => {
    return {
      totalHospitals: hospitals.length,
      totalExamples: examplePosts.length,
      totalGenerated: generatedPosts.length,
      edited: generatedPosts.filter(p => p.status === 'edited').length,
      learned: generatedPosts.filter(p => p.status === 'learned').length,
      published: generatedPosts.filter(p => p.statusPublished).length,
      pendingUpload: generatedPosts.filter(p => p.statusWritten && !p.statusPublished).length,
    };
  }, [hospitals, examplePosts, generatedPosts]);

  // 프롬프트 미등록 병원 추출
  const missingPromptHospitals = useMemo(() => {
    return hospitals.filter(h => !h.hospitalPrompt || h.hospitalPrompt.trim() === '');
  }, [hospitals]);

  // 병원별 현황 데이터 조립
  const hospitalStats = useMemo(() => {
    return hospitals.map(h => {
      const hExamples = examplePosts.filter(e => e.hospitalId === h.id);
      const hGenerated = generatedPosts.filter(p => p.hospitalId === h.id);
      const hPublished = hGenerated.filter(p => p.statusPublished);
      
      const doctors = h.doctorNames && h.doctorNames.length > 0 
        ? h.doctorNames.join(', ') 
        : (h.doctorName || '미등록');

      // 가장 최근 생성일 찾기
      let recentDate = '-';
      if (hGenerated.length > 0) {
        const sorted = [...hGenerated].sort((a, b) => {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
        recentDate = formatDate(sorted[0].createdAt);
      }

      return {
        id: h.id,
        name: h.name,
        specialty: h.specialty,
        doctors,
        examplesCount: hExamples.length,
        generatedCount: hGenerated.length,
        publishedCount: hPublished.length,
        hasPrompt: !!h.hospitalPrompt && h.hospitalPrompt.trim().length > 0,
        recentDate,
      };
    });
  }, [hospitals, examplePosts, generatedPosts]);

  // 최근 생성 원고 (최대 5개)
  const recentPosts = useMemo(() => {
    return [...generatedPosts]
      .sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime() || 0;
        const timeB = new Date(b.createdAt).getTime() || 0;
        return timeB - timeA;
      })
      .slice(0, 5);
  }, [generatedPosts]);

  // 발행 대기 원고 (최대 5개)
  const pendingPosts = useMemo(() => {
    return generatedPosts
      .filter(p => p.statusWritten && !p.statusPublished)
      .sort((a, b) => {
        const timeA = new Date(a.updatedAt || a.createdAt).getTime() || 0;
        const timeB = new Date(b.updatedAt || b.createdAt).getTime() || 0;
        return timeB - timeA;
      })
      .slice(0, 5);
  }, [generatedPosts]);

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* 1. 상단 통계 카드 */}
      <section>
        <h2 className="text-lg font-bold text-slate-800 mb-4">전체 현황 요약</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
          <StatCard title="전체 병원" value={stats.totalHospitals} description="등록된 병원 수" />
          <StatCard title="학습 데이터" value={examplesLoading ? '...' : stats.totalExamples} description="우수/수정본 데이터" />
          <StatCard title="전체 원고" value={stats.totalGenerated} description="생성된 총 원고 수" />
          <StatCard title="수정 완료" value={stats.edited} description="편집된 초안" />
          <StatCard title="학습 반영" value={stats.learned} description="학습용으로 저장됨" />
          <StatCard title="업로드 대기" value={stats.pendingUpload} description="작성 완료, 미발행" />
          <StatCard title="업로드 완료" value={stats.published} description="최종 발행됨" />
        </div>
      </section>

      {/* 2. 프롬프트 미등록 병원 알림 (있을 경우에만 렌더링) */}
      {missingPromptHospitals.length > 0 && (
        <section className="bg-orange-50 border border-orange-200 rounded-xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-3">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <h2 className="text-lg font-bold text-orange-800">프롬프트 미등록 병원 주의 요망</h2>
          </div>
          <p className="text-sm text-orange-700 mb-4">
            아래 병원들은 AI 글 생성 시 기준이 되는 <b>병원 전용 프롬프트</b>가 등록되지 않았습니다. [프롬프트 관리] 메뉴에서 등록해주세요.
          </p>
          <div className="flex flex-wrap gap-3">
            {missingPromptHospitals.map(h => {
              const docs = h.doctorNames && h.doctorNames.length > 0 ? h.doctorNames.join(', ') : (h.doctorName || '미등록');
              return (
                <div key={h.id} className="bg-white border border-orange-200 px-4 py-2 rounded-lg shadow-sm flex items-center gap-3">
                  <span className="font-bold text-slate-800">{h.name}</span>
                  <span className="text-xs text-slate-500 border-l border-slate-200 pl-3">{h.specialty} | {docs}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. 병원별 현황 테이블 */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
          <h2 className="text-lg font-bold text-slate-800">병원별 업무 현황</h2>
          {hospitalsLoading && <span className="text-sm text-slate-500">병원 목록 불러오는 중...</span>}
          {hospitalsError && <span className="text-sm text-red-500">병원 목록 오류</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50/50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="p-4 font-semibold">병원명</th>
                <th className="p-4 font-semibold">진료과목</th>
                <th className="p-4 font-semibold">원장명</th>
                <th className="p-4 font-semibold text-center">프롬프트</th>
                <th className="p-4 font-semibold text-right">학습 글</th>
                <th className="p-4 font-semibold text-right">생성 원고</th>
                <th className="p-4 font-semibold text-right">발행 완료</th>
                <th className="p-4 font-semibold text-right">최근 생성일</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {hospitalStats.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">등록된 병원이 없습니다.</td>
                </tr>
              ) : (
                hospitalStats.map(h => (
                  <tr key={h.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-4 font-bold text-slate-800">{h.name}</td>
                    <td className="p-4">{h.specialty}</td>
                    <td className="p-4">{h.doctors}</td>
                    <td className="p-4 text-center">
                      {h.hasPrompt ? (
                        <span className="inline-flex px-2 py-1 text-[10px] font-bold rounded-full bg-blue-100 text-blue-700">등록됨</span>
                      ) : (
                        <span className="inline-flex px-2 py-1 text-[10px] font-bold rounded-full bg-orange-100 text-orange-700">미등록</span>
                      )}
                    </td>
                    <td className="p-4 text-right font-medium">{h.examplesCount}</td>
                    <td className="p-4 text-right font-medium text-blue-600">{h.generatedCount}</td>
                    <td className="p-4 text-right font-medium text-green-600">{h.publishedCount}</td>
                    <td className="p-4 text-right text-xs text-slate-500">{h.recentDate}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* 4. 업로드 대기 원고 (긴급) */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col h-full overflow-hidden">
          <div className="p-5 border-b border-orange-100 bg-orange-50/50 flex justify-between items-center">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-orange-500"></span>
              발행 대기 원고
            </h2>
            <span className="text-xs font-medium text-orange-600 bg-orange-100 px-2 py-1 rounded">최근 5건</span>
          </div>
          <div className="flex-1 p-0">
            {pendingPosts.length === 0 ? (
              <div className="p-8 text-center text-slate-500">발행 대기 중인 원고가 없습니다.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {pendingPosts.map(post => {
                  const hName = hospitals.find(h => h.id === post.hospitalId)?.name || '미등록 병원';
                  return (
                    <li key={post.id} className="p-4 hover:bg-slate-50 transition-colors">
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{hName}</span>
                          {post.statusReviewed && <span className="text-[10px] font-bold bg-teal-100 text-teal-700 px-1.5 py-0.5 rounded">검토됨</span>}
                        </div>
                        <span className="text-xs text-slate-400">{formatDate(post.updatedAt || post.createdAt)}</span>
                      </div>
                      <h3 className="font-medium text-slate-800 text-sm truncate mb-1">{post.topic || post.keywords[0] || '주제 없음'}</h3>
                      {post.publishMemo && (
                        <p className="text-xs text-orange-700 bg-orange-50 p-2 rounded mt-2 border border-orange-100">
                          <span className="font-bold mr-1">메모:</span>{post.publishMemo}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* 5. 최근 생성 원고 */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col h-full overflow-hidden">
          <div className="p-5 border-b border-blue-100 bg-blue-50/50 flex justify-between items-center">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-500"></span>
              최근 생성 원고
            </h2>
            <span className="text-xs font-medium text-blue-600 bg-blue-100 px-2 py-1 rounded">최근 5건</span>
          </div>
          <div className="flex-1 p-0">
            {recentPosts.length === 0 ? (
              <div className="p-8 text-center text-slate-500">생성된 원고가 없습니다.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentPosts.map(post => {
                  const hName = hospitals.find(h => h.id === post.hospitalId)?.name || '미등록 병원';
                  return (
                    <li key={post.id} className="p-4 hover:bg-slate-50 transition-colors">
                      <div className="flex justify-between items-start mb-2">
                        <span className="text-xs font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{hName}</span>
                        <span className="text-xs text-slate-400">{formatDate(post.createdAt)}</span>
                      </div>
                      <h3 className="font-medium text-slate-800 text-sm truncate mb-2">{post.topic || post.keywords.join(', ')}</h3>
                      <div className="flex justify-between items-center">
                        <span className={`inline-flex px-2 py-0.5 text-[10px] font-bold rounded-full ${
                          post.status === 'published' ? 'bg-green-100 text-green-700' :
                          post.status === 'learned' ? 'bg-teal-100 text-teal-700' :
                          post.status === 'edited' ? 'bg-blue-100 text-blue-700' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {post.status.toUpperCase()}
                        </span>
                        <span className="text-xs text-slate-500">{post.charCountEdited}자</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
