export function generateId(): string {
  // 단순 랜덤 문자열 생성 (MVP 용도)
  return Math.random().toString(36).substring(2, 9);
}

export function formatDate(dateString: string): string {
  // null 또는 빈 문자열 체크 선행 - 방어적 로직
  if (!dateString) return '-';
  
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '-';
  
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
