import React, { useState, useEffect, useMemo } from 'react';
import { useHospitals } from '../hooks/useHospitals';
import { useGeneratedPosts } from '../hooks/useGeneratedPosts';
import * as generatedPostApi from '../lib/generatedPostApi';

export function PublishPage() {
  const { hospitals, loading: hospitalsLoading, error: hospitalsError } = useHospitals();
  const { generatedPosts: posts, refetch: refetchPosts } = useGeneratedPosts();
  
  // 필터 및 검색 상태
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'waiting' | 'written' | 'reviewed' | 'published' | 'pending-upload'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // 로컬 폼 상태 (메모 저장용)
  const [localMemos, setLocalMemos] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // 아코디언 (본문 보기) 상태
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  useEffect(() => {
    // Initialize local memos when posts change
    const memos: Record<string, string> = {};
    posts.forEach(p => {
      if (localMemos[p.id] === undefined) {
        memos[p.id] = p.publishMemo || '';
      }
    });
    setLocalMemos(prev => ({...prev, ...memos}));
  }, [posts]);

  const handleCheckboxChange = async (id: string, field: 'statusWritten' | 'statusReviewed' | 'statusPublished', value: boolean) => {
    const post = posts.find(p => p.id === id);
    if (!post) return;

    let newStatus = post.status;
    if (field === 'statusPublished') {
      if (value) {
        newStatus = 'published';
      } else {
        if (newStatus === 'published') {
          newStatus = 'edited';
        }
      }
    }

    setIsSubmitting(true);
    try {
      await generatedPostApi.updateGeneratedPost(id, {
        [field]: value,
        status: newStatus,
        updatedAt: new Date().toISOString()
      });
      refetchPosts();
    } catch (err: any) {
      alert(err.message || '상태 변경 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveMemo = async (id: string) => {
    const memo = localMemos[id] || '';
    
    setIsSubmitting(true);
    try {
      await generatedPostApi.updateGeneratedPost(id, {
        publishMemo: memo,
        updatedAt: new Date().toISOString()
      });
      refetchPosts();
      alert('발행 메모가 저장되었습니다.');
    } catch (err: any) {
      alert(err.message || '메모 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('정말로 이 기록을 삭제하시겠습니까?')) return;
    
    setIsSubmitting(true);
    try {
      await generatedPostApi.deleteGeneratedPost(id);
      refetchPosts();
    } catch (err: any) {
      alert(err.message || '삭제 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleRow = (id: string) => {
    setExpandedRowId(expandedRowId === id ? null : id);
  };

  // 통계 계산
  const stats = useMemo(() => {
    return {
      total: posts.length,
      written: posts.filter(p => p.statusWritten).length,
      reviewed: posts.filter(p => p.statusReviewed).length,
      published: posts.filter(p => p.statusPublished).length,
      pendingUpload: posts.filter(p => p.statusWritten && !p.statusPublished).length,
    };
  }, [posts]);

  // 목록 필터링
  const filteredPosts = useMemo(() => {
    return posts.filter(post => {
      // 1. Hospital Filter
      if (selectedHospitalId !== 'all' && post.hospitalId !== selectedHospitalId) {
        return false;
      }

      // 2. Status Filter
      if (statusFilter === 'waiting') {
        if (post.statusWritten || post.statusReviewed || post.statusPublished) return false;
      } else if (statusFilter === 'written') {
        if (!post.statusWritten) return false;
      } else if (statusFilter === 'reviewed') {
        if (!post.statusReviewed) return false;
      } else if (statusFilter === 'published') {
        if (!post.statusPublished) return false;
      } else if (statusFilter === 'pending-upload') {
        if (!post.statusWritten || post.statusPublished) return false;
      }

      // 3. Search Query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const hospitalName = hospitals.find(h => h.id === post.hospitalId)?.name || '';
        return (
          hospitalName.toLowerCase().includes(query) ||
          (post.topic || '').toLowerCase().includes(query) ||
          post.keywords.join(' ').toLowerCase().includes(query) ||
          post.editedContent.toLowerCase().includes(query) ||
          (post.publishMemo || '').toLowerCase().includes(query)
        );
      }

      return true;
    });
  }, [posts, selectedHospitalId, statusFilter, searchQuery, hospitals]);

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* 요약 카드 */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-center">
          <p className="text-sm font-medium text-slate-500">전체 원고</p>
          <p className="text-2xl font-bold text-slate-800">{stats.total}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-blue-200 bg-blue-50/30 shadow-sm flex flex-col justify-center">
          <p className="text-sm font-medium text-blue-600">작성 완료</p>
          <p className="text-2xl font-bold text-blue-700">{stats.written}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-teal-200 bg-teal-50/30 shadow-sm flex flex-col justify-center">
          <p className="text-sm font-medium text-teal-600">검토 완료</p>
          <p className="text-2xl font-bold text-teal-700">{stats.reviewed}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-orange-200 bg-orange-50/30 shadow-sm flex flex-col justify-center">
          <p className="text-sm font-medium text-orange-600">업로드 대기</p>
          <p className="text-2xl font-bold text-orange-700">{stats.pendingUpload}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-green-200 bg-green-50/30 shadow-sm flex flex-col justify-center">
          <p className="text-sm font-medium text-green-600">업로드 완료</p>
          <p className="text-2xl font-bold text-green-700">{stats.published}</p>
        </div>
      </div>

      {/* 필터 및 리스트 */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row gap-4 items-center justify-between bg-slate-50 rounded-t-xl">
          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
            <select
              className="p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm w-full sm:w-48 disabled:bg-slate-100 disabled:text-slate-400"
              value={selectedHospitalId}
              onChange={e => setSelectedHospitalId(e.target.value)}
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
              className="p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm w-full sm:w-48"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
            >
              <option value="all">모든 상태</option>
              <option value="waiting">작성 대기</option>
              <option value="written">작성 완료</option>
              <option value="reviewed">검토 완료</option>
              <option value="pending-upload">업로드 대기 (작성 O, 업로드 X)</option>
              <option value="published">업로드 완료</option>
            </select>
          </div>
          <div className="w-full md:w-64">
            <input 
              type="text"
              className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              placeholder="병원명, 키워드, 내용 등 검색..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50/50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="p-4 font-semibold w-40">최종 수정일</th>
                <th className="p-4 font-semibold w-48">병원명 / 상태</th>
                <th className="p-4 font-semibold min-w-[200px]">주제 및 키워드</th>
                <th className="p-4 font-semibold text-center w-24">작성</th>
                <th className="p-4 font-semibold text-center w-24">검토</th>
                <th className="p-4 font-semibold text-center w-24">업로드</th>
                <th className="p-4 font-semibold w-64">발행 메모</th>
                <th className="p-4 font-semibold text-center w-24">기능</th>
              </tr>
            </thead>
            <tbody>
              {filteredPosts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    조건에 일치하는 데이터가 없습니다.
                  </td>
                </tr>
              ) : (
                filteredPosts.map(post => {
                  const hospital = hospitals.find(h => h.id === post.hospitalId);
                  const isExpanded = expandedRowId === post.id;
                  
                  // Date parsing
                  const safeTime = new Date(post.updatedAt || post.createdAt).getTime();
                  const dateStr = safeTime ? new Date(post.updatedAt || post.createdAt).toLocaleString() : '날짜 없음';

                  return (
                    <React.Fragment key={post.id}>
                      <tr className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${post.statusPublished ? 'bg-green-50/30' : ''}`}>
                        <td className="p-4 text-xs text-slate-500">{dateStr}</td>
                        <td className="p-4">
                          <div className="font-bold text-slate-800">{hospital?.name || '미등록 병원'}</div>
                          <div className={`mt-1 inline-flex px-2 py-0.5 text-[10px] font-semibold rounded-full ${
                            post.status === 'published' ? 'bg-green-100 text-green-700' :
                            post.status === 'learned' ? 'bg-teal-100 text-teal-700' :
                            post.status === 'edited' ? 'bg-blue-100 text-blue-700' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {post.status.toUpperCase()}
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="font-medium text-slate-800 truncate max-w-[200px]" title={post.topic || '주제 없음'}>
                            {post.topic || '주제 없음'}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[200px] mt-1" title={post.keywords.join(', ')}>
                            {post.keywords.join(', ')}
                          </div>
                          <div className="text-[10px] text-blue-500 mt-1">({post.charCountEdited}자)</div>
                        </td>
                        <td className="p-4 text-center align-middle">
                          <input 
                            type="checkbox" 
                            className="w-5 h-5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                            checked={post.statusWritten}
                            disabled={isSubmitting}
                            onChange={(e) => handleCheckboxChange(post.id, 'statusWritten', e.target.checked)}
                          />
                        </td>
                        <td className="p-4 text-center align-middle">
                          <input 
                            type="checkbox" 
                            className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-teal-500 cursor-pointer disabled:opacity-50"
                            checked={post.statusReviewed}
                            disabled={isSubmitting}
                            onChange={(e) => handleCheckboxChange(post.id, 'statusReviewed', e.target.checked)}
                          />
                        </td>
                        <td className="p-4 text-center align-middle">
                          <input 
                            type="checkbox" 
                            className="w-5 h-5 text-green-600 rounded border-slate-300 focus:ring-green-500 cursor-pointer disabled:opacity-50"
                            checked={post.statusPublished}
                            disabled={isSubmitting}
                            onChange={(e) => handleCheckboxChange(post.id, 'statusPublished', e.target.checked)}
                          />
                        </td>
                        <td className="p-4">
                          <div className="flex gap-2">
                            <input 
                              type="text" 
                              className="flex-1 p-1.5 text-xs border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                              placeholder="메모 입력"
                              value={localMemos[post.id] !== undefined ? localMemos[post.id] : (post.publishMemo || '')}
                              onChange={(e) => setLocalMemos({ ...localMemos, [post.id]: e.target.value })}
                            />
                            <button 
                              onClick={() => handleSaveMemo(post.id)}
                              disabled={isSubmitting}
                              className="px-2 py-1 text-[10px] bg-slate-200 hover:bg-slate-300 text-slate-700 font-medium rounded transition-colors whitespace-nowrap disabled:opacity-50"
                            >
                              저장
                            </button>
                          </div>
                        </td>
                        <td className="p-4 text-center">
                          <div className="flex flex-col gap-1">
                            <button 
                              onClick={() => toggleRow(post.id)}
                              className="px-2 py-1 text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 font-medium rounded transition-colors"
                            >
                              {isExpanded ? '접기' : '본문 보기'}
                            </button>
                            <button 
                              onClick={() => handleDelete(post.id)}
                              disabled={isSubmitting}
                              className="px-2 py-1 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 font-medium rounded transition-colors disabled:opacity-50"
                            >
                              삭제
                            </button>
                          </div>
                        </td>
                      </tr>
                      {/* Expanded View */}
                      {isExpanded && (
                        <tr className="bg-slate-50/80 border-b border-slate-200">
                          <td colSpan={8} className="p-6">
                            <div className="bg-white p-4 border border-slate-200 rounded-lg shadow-inner">
                              <h4 className="text-sm font-bold text-slate-700 mb-2 border-b border-slate-100 pb-2">수정본 본문</h4>
                              <div className="whitespace-pre-wrap text-sm text-slate-600 max-h-96 overflow-y-auto leading-relaxed">
                                {post.editedContent || '내용이 없습니다.'}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
