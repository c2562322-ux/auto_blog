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
  const { hospital } = context;

  if (!hospital) {
    return { title: '생성 실패', content: '병원 정보가 없습니다.', charCount: 0, usedKeywords: [], warnings };
  }

  let content = '';
  let title = input.topic ? `[${hospital.name}] ${input.topic}` : `[${hospital.name}] ${input.keywords[0] || '안내'}`;

  // 1) 인용구 - 제목 앞에 적용
  if (input.useQuote) {
    title = `인용구) ${title}`;
  }

  // 2) 도입부 (자연스러운 블로그 글 시작)
  const doctorNameText = hospital.doctorNames && hospital.doctorNames.length > 0
    ? hospital.doctorNames.join(', ')
    : (hospital.doctorName || '');

  if (input.pattern === 'doctor' && doctorNameText) {
    content += `건강한 일상을 되찾아드리기 위해 노력하는 ${doctorNameText} 원장입니다.\n`;
  } else {
    content += `편안한 진료 환경을 제공하기 위해 항상 노력하고 있습니다.\n`;
  }
  
  // 키워드 자연스럽게 녹이기
  const mainKeyword = input.keywords[0] || input.topic || '건강 관리';
  content += `최근 ${mainKeyword}와(과) 관련된 고민으로 내원하시는 분들이 늘어나고 있습니다. 이에 대해 자세히 알아보는 시간을 가져보겠습니다.\n\n`;

  // 3) 본문 분량 분기 (targetLength에 따른 단락 수 조절)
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
    // 소제목
    const currentKeyword = input.keywords[i % input.keywords.length] || mainKeyword;
    if (input.useQuote) {
      content += `인용구) [소제목] ${currentKeyword}의 중요성\n`;
    } else {
      content += `[소제목] ${currentKeyword}의 중요성\n`;
    }
    
    // 키워드를 본문에 자연스럽게 삽입
    content += `우리의 일상에서 ${currentKeyword}은(는) 매우 중요한 역할을 합니다. `;
    content += `특히 주요 치료법인 '${hospital.treatments.split('\n')[0] || '맞춤형 진료'}'와 연관 지어 생각해보면 그 중요성은 더욱 커집니다. `;
    content += `증상이 의심될 경우 지체 없이 정확한 진단과 상담을 받는 것이 우선되어야 합니다. `;
    content += `개인의 상태에 알맞은 맞춤형 관리를 시작해보시기 바랍니다.\n\n`;
  }

  // 4) 마무리 문단
  content += `지금까지 ${mainKeyword}에 대해 알아보았습니다. 언제나 여러분의 건강을 최우선으로 생각하며 성심껏 진료하겠습니다. 감사합니다.\n\n`;

  // 5) 금지 표현 필터링 (자연스러운 치환)
  let filteredContent = content;
  if (hospital.forbiddenWords) {
    const forbiddenList = hospital.forbiddenWords.split(',').map(w => w.trim()).filter(Boolean);
    
    // 문맥 대체 사전 (Mock용)
    const replacementMap: Record<string, string> = {
      '병원': '본원',
      '전문': '세심한',
      '확실': '꼼꼼히',
      '완치': '꾸준한 호전',
      '무조건': '최선을 다해',
      '100%': '최대한',
      '부작용 없음': '부작용을 최소화하기 위해 노력하는',
    };

    forbiddenList.forEach(word => {
      if (filteredContent.includes(word)) {
        const replacement = replacementMap[word] || '적절한 조치';
        warnings.push(`주의: 금칙어 '${word}'이(가) 포함되어 문맥에 맞게 대체어('${replacement}')로 치환되었습니다.`);
        filteredContent = filteredContent.split(word).join(replacement);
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
