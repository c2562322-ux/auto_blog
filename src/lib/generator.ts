import type { Hospital, ExamplePost } from '../types';

export interface GeneratorOptions {
  hospital: Hospital;
  topicTitle: string;
  mainKeyword: string;
  subKeywords: string;
  pattern: 'info' | 'doctor';
  length: 'short' | 'medium' | 'long';
  useQuote: boolean;
  examplePosts: ExamplePost[];
  additionalRequest?: string;
}

export interface GeneratorResult {
  title: string;
  content: string;
  charCount: number;
  usedKeywords: string[];
  warnings: string[];
}

/**
 * 블로그 원고 초안을 생성하는 로컬 목(Mock) 함수입니다.
 * 실제 AI API 호출 없이 제공된 설정값을 기반으로 그럴듯한 텍스트를 조립합니다.
 */
export function generatePostDraft(options: GeneratorOptions): GeneratorResult {
  const {
    hospital,
    topicTitle,
    mainKeyword,
    subKeywords,
    pattern,
    length,
    useQuote,
    examplePosts,
    additionalRequest,
  } = options;

  let content = '';
  const warnings: string[] = [];

  // 1. 인용구 적용 (옵션)
  if (useQuote) {
    content += `> ${topicTitle}\n> 올바른 정보를 정확하게 알려드립니다.\n\n`;
  }

  // 2. 도입부 (패턴 적용: 1인칭 vs 3인칭)
  if (pattern === 'doctor' && hospital.doctorName) {
    content += `안녕하세요. ${hospital.location}에 위치한 ${hospital.name}의 ${hospital.doctorName} 원장입니다.\n`;
    content += `오늘은 환자분들이 진료실에서 자주 물어보시는 '${mainKeyword}'에 대해 제가 직접 설명해 드리려고 합니다.\n\n`;
  } else {
    content += `${hospital.name}에서 '${mainKeyword}'에 대한 유용한 정보를 안내해 드립니다.\n`;
    content += `건강한 일상을 위해 꼭 알아두어야 할 사항들을 이해하기 쉽게 정리해 보았습니다.\n\n`;
  }

  // 3. 기존 글 학습 자료 힌트 반영
  if (examplePosts && examplePosts.length > 0) {
    content += `(시스템: 기존 학습 글 ${examplePosts.length}건의 문체를 분석하여 자연스러운 톤앤매너를 유지합니다.)\n\n`;
  }

  // 4. 본문 텍스트 생성 (글 길이에 따른 단락 수 조절)
  // 대략적인 타겟 단락 수 설정 (단락당 약 150~200자 예상)
  let targetParagraphs = 3; 
  if (length === 'short') targetParagraphs = 3;     // 약 600자
  if (length === 'medium') targetParagraphs = 5;    // 약 900자
  if (length === 'long') targetParagraphs = 7;      // 약 1200자

  const subKeywordList = subKeywords.split(',').map((k) => k.trim()).filter(Boolean);
  
  for (let i = 0; i < targetParagraphs; i++) {
    content += `[본문 단락 ${i + 1}] ${mainKeyword}와 관련하여 꼭 아셔야 할 내용입니다. `;
    content += `초기에 증상이 나타날 경우 지체하지 말고 ${hospital.specialty} 전문의와 상담하는 것이 가장 중요합니다. `;
    
    // 보조 키워드를 순환하면서 본문에 삽입
    if (subKeywordList.length > 0) {
      const currentSubKeyword = subKeywordList[i % subKeywordList.length];
      content += `특히 '${currentSubKeyword}'에 대한 지속적인 관리가 병행되어야 합니다. `;
    }
    
    content += `정확한 진단과 알맞은 치료를 통해 빠르게 건강을 회복하실 수 있습니다. 인터넷의 불분명한 정보로 무리하게 자가 진단하기보다는, 내원하셔서 정확한 상태를 확인하시기 바랍니다.\n\n`;
  }

  // 5. 추가 요청사항 반영
  if (additionalRequest) {
    content += `[반영된 추가 요청사항: ${additionalRequest}]\n\n`;
  }

  // 6. 병원 고정 조건 및 하단 정보 삽입
  if (hospital.fixedRules) {
    content += `--- \n[병원 안내 및 고정 조건]\n${hospital.fixedRules}\n\n`;
  }

  content += `[진료 안내]\n`;
  content += `- 진료시간: ${hospital.hours}\n`;
  content += `- 오시는길: ${hospital.location}\n`;
  content += `- 예약문의: ${hospital.phone}\n`;

  // 7. 금지 표현 필터링 로직
  let filteredContent = content;
  if (hospital.forbiddenWords) {
    const forbiddenList = hospital.forbiddenWords.split(',').map((w) => w.trim()).filter(Boolean);
    
    forbiddenList.forEach((word) => {
      // 대소문자 무시, 정규식 이스케이프 없이 단순 문자열 검색/치환 (MVP 수준)
      if (filteredContent.includes(word)) {
        warnings.push(`주의: 금칙어 '${word}'이(가) 감지되어 마스킹(***) 처리되었습니다.`);
        filteredContent = filteredContent.split(word).join('***');
      }
    });
  }

  // 8. 사용된 키워드 검증
  const usedKeywords: string[] = [];
  if (filteredContent.includes(mainKeyword)) usedKeywords.push(mainKeyword);
  subKeywordList.forEach((word) => {
    if (filteredContent.includes(word)) usedKeywords.push(word);
  });

  // 최종 결과물 반환
  // 공백을 제외한 순수 글자수 계산
  const charCount = filteredContent.replace(/\s+/g, '').length;
  const title = `[${hospital.name}] ${topicTitle} - ${mainKeyword} 관리법 안내`;

  return {
    title,
    content: filteredContent,
    charCount,
    usedKeywords,
    warnings,
  };
}
