import type { Hospital, ExamplePost, PromptTemplate, GeneratedPost, GenerationInput } from '../types';

export interface GenerationContext {
  hospital: Hospital | null;
  selectedPromptTemplate: PromptTemplate | null;
  learningExamples: ExamplePost[];
  systemInstruction: string;
  userInstruction: string;
  warnings: string[];
}

export interface MockGenerationResult {
  title: string;
  content: string;
  charCount: number;
  usedKeywords: string[];
  warnings: string[];
}

/**
 * 1. buildGenerationContext
 * 실제 AI 요청으로 보낼 시스템/유저 프롬프트 컨텍스트를 구성합니다.
 */
export function buildGenerationContext(
  input: GenerationInput,
  hospitals: Hospital[],
  examplePosts: ExamplePost[],
  promptTemplates: PromptTemplate[]
): GenerationContext {
  const warnings: string[] = [];

  const hospital = hospitals.find(h => h.id === input.hospitalId) || null;
  if (!hospital) {
    warnings.push(`병원 정보를 찾을 수 없습니다. (ID: ${input.hospitalId})`);
  }

  const selectedPromptTemplate = input.promptTemplateId
    ? promptTemplates.find(p => p.id === input.promptTemplateId) || null
    : null;

  // 학습글 가져오기: 최대 3개 (corrected 우선, 그다음 original)
  let learningExamples: ExamplePost[] = [];
  if (hospital) {
    const hospitalPosts = examplePosts.filter(p => p.hospitalId === hospital.id);
    const correctedPosts = hospitalPosts.filter(p => p.sourceType === 'corrected');
    const originalPosts = hospitalPosts.filter(p => p.sourceType === 'original');
    learningExamples = [...correctedPosts, ...originalPosts].slice(0, 3);
  }

  let systemInstruction = '';
  if (selectedPromptTemplate) {
    // Legacy support: We keep the variable but it's largely deprecated in the new structure
    // We do not append it to systemInstruction anymore to prioritize hospitalPrompt.
  }
  if (hospital) {
    systemInstruction += `[병원 정보]\n`;
    systemInstruction += `- 병원명: ${hospital.name}\n`;
    systemInstruction += `- 진료과목: ${hospital.specialty}\n`;
    const doctorNameText = hospital.doctorNames && hospital.doctorNames.length > 0
      ? hospital.doctorNames.join(', ')
      : (hospital.doctorName || '');
    systemInstruction += `- 원장명: ${doctorNameText}\n`;
    systemInstruction += `- 주요 치료법/특이사항: ${hospital.treatments}\n`;
    systemInstruction += `- 고정 조건: ${hospital.fixedRules}\n`;
    if (hospital.hospitalPrompt) {
      systemInstruction += `- 병원 전용 프롬프트: ${hospital.hospitalPrompt}\n`;
    }
    systemInstruction += `- 금지 표현: ${hospital.forbiddenWords}\n\n`;
  }

  let userInstruction = `[사용자 입력값]\n`;
  userInstruction += `- 패턴: ${input.pattern}\n`;
  userInstruction += `- 키워드: ${input.keywords.join(', ')}\n`;
  if (input.topic) userInstruction += `- 주제: ${input.topic}\n`;
  if (input.targetLength) userInstruction += `- 목표 분량: ${input.targetLength}\n`;
  if (input.writingTone) userInstruction += `- 문체: ${input.writingTone}\n`;
  if (input.useQuote) userInstruction += `- 인용구 사용: ${input.useQuote}\n`;
  if (input.extraPrompt) userInstruction += `- 추가 요청: ${input.extraPrompt}\n`;

  return {
    hospital,
    selectedPromptTemplate,
    learningExamples,
    systemInstruction,
    userInstruction,
    warnings,
  };
}

/**
 * 2. generateMockPost
 * 실제 AI 호출 없이 로컬 문자열 조합으로 블로그 초안을 생성합니다.
 */
export function generateMockPost(
  input: GenerationInput,
  hospitals: Hospital[],
  examplePosts: ExamplePost[],
  promptTemplates: PromptTemplate[]
): MockGenerationResult {
  const context = buildGenerationContext(input, hospitals, examplePosts, promptTemplates);
  const warnings = [...context.warnings];
  const { hospital, learningExamples } = context;

  if (!hospital) {
    return { title: '생성 실패', content: '병원 정보가 없습니다.', charCount: 0, usedKeywords: [], warnings };
  }

  let content = '';
  let title = input.topic ? `[${hospital.name}] ${input.topic}` : `[${hospital.name}] ${input.keywords[0] || '안내'}`;

  // 1) 인용구 - 제목 앞에 적용
  if (input.useQuote) {
    title = `인용구) ${title}`;
  }

  // 2) 도입부 패턴 분기
  const doctorNameText = hospital.doctorNames && hospital.doctorNames.length > 0
    ? hospital.doctorNames.join(', ')
    : (hospital.doctorName || '');

  if (input.pattern === 'doctor' && doctorNameText) {
    content += `안녕하세요. ${hospital.name}의 ${doctorNameText} 원장입니다.\n`;
    content += `오늘은 여러분이 궁금해하시는 ${input.keywords[0] || '주제'}에 대해 제가 직접 자세히 설명해 드리겠습니다.\n\n`;
  } else {
    content += `${hospital.name}에서 알려드리는 유용한 의학 정보입니다.\n`;
    content += `많은 분들이 찾아보시는 ${input.keywords[0] || '주제'}에 대해 이해하기 쉽게 정리해 보았습니다.\n\n`;
  }

  // 3) 키워드 포함
  if (input.keywords.length > 0) {
    content += `본문에서는 다음 핵심 키워드들을 중심으로 다루게 됩니다: ${input.keywords.join(', ')}.\n\n`;
  }

  // 4) 문체 가이드 / 참고 학습글 힌트 (Mock용 시각화)
  if (learningExamples.length > 0) {
    content += `(시스템 힌트: 기존 학습글 ${learningExamples.length}건의 문체를 참고하여 작성 중입니다...)\n\n`;
  }
  if (input.writingTone) {
    content += `(시스템 힌트: 요청하신 '${input.writingTone}' 문체 가이드라인을 반영하였습니다.)\n\n`;
  }

  // 5) 본문 분량 분기 (targetLength에 따른 단락 수 조절)
  let paragraphs = 3;
  if (typeof input.targetLength === 'number' || (typeof input.targetLength === 'string' && !isNaN(Number(input.targetLength)))) {
    const targetNum = Number(input.targetLength);
    if (targetNum > 0) {
      paragraphs = Math.max(1, Math.round(targetNum / 300));
    }
  } else if (input.targetLength === 'short') {
    paragraphs = 2;
  } else if (input.targetLength === 'medium') {
    paragraphs = 4;
  } else if (input.targetLength === 'long') {
    paragraphs = 6;
  }

  for (let i = 0; i < paragraphs; i++) {
    if (input.useQuote) {
      content += `인용구) [본문 상세 내용 ${i + 1}]\n`;
    } else {
      content += `[본문 상세 내용 ${i + 1}]\n`;
    }
    content += `병원의 주요 치료법인 '${hospital.treatments.split('\n')[0] || '전문 치료'}'와 연관 지어 환자분들께 꼭 필요한 정보를 제공합니다. `;
    content += `증상이 의심될 경우 지체 없이 전문의의 정확한 진단과 상담을 받는 것이 매우 중요합니다. `;
    content += `인터넷의 불분명한 정보로 자가 진단하기보다는, 병원에 내원하셔서 본인에게 알맞은 맞춤형 관리를 시작해보세요.\n\n`;
  }

  // 6) 추가 프롬프트
  if (input.extraPrompt) {
    content += `[추가 프롬프트 반영 사항: ${input.extraPrompt}]\n\n`;
  }

  // 7) 병원 정보 하단 고정 제거 (원고 내부의 안내 블록 제거 요건 반영)

  // 8) 금지 표현 필터링
  let filteredContent = content;
  if (hospital.forbiddenWords) {
    const forbiddenList = hospital.forbiddenWords.split(',').map(w => w.trim()).filter(Boolean);
    forbiddenList.forEach(word => {
      if (filteredContent.includes(word)) {
        warnings.push(`주의: 금칙어 '${word}'이(가) 포함되어 마스킹(***) 처리되었습니다.`);
        filteredContent = filteredContent.split(word).join('***');
      }
    });
  }

  const charCount = filteredContent.replace(/\s+/g, '').length;
  // 실제 문자열 내 키워드 포함 여부 검증
  const usedKeywords = input.keywords.filter(k => filteredContent.includes(k));

  return {
    title,
    content: filteredContent,
    charCount,
    usedKeywords,
    warnings,
  };
}

/**
 * 3. createGeneratedPostDraft
 * 생성된 Mock 결과를 바탕으로 스토리지에 저장 가능한 GeneratedPost 객체를 생성합니다.
 */
export function createGeneratedPostDraft(
  input: GenerationInput,
  mockResult: MockGenerationResult
): GeneratedPost {
  const now = new Date().toISOString();
  
  // 브라우저 환경에서 동작 가능한 간단한 ID 생성기
  const generateId = () => 'g_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);

  return {
    id: generateId(),
    hospitalId: input.hospitalId,
    promptTemplateId: input.promptTemplateId,
    topic: input.topic || mockResult.title,
    pattern: input.pattern,
    keywords: [...input.keywords],
    targetLength: input.targetLength,
    writingTone: input.writingTone,
    useQuote: input.useQuote,
    extraPrompt: input.extraPrompt,
    generatedContent: mockResult.content,
    editedContent: mockResult.content, // 최초 생성 시에는 자동 생성본과 동일하게 설정
    charCountGenerated: mockResult.charCount,
    charCountEdited: mockResult.charCount,
    version: 1,
    status: 'draft',
    statusWritten: false,
    statusReviewed: false,
    statusPublished: false,
    publishMemo: '',
    createdAt: now,
    updatedAt: now,
  };
}
