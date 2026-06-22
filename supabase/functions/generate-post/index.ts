/// <reference path="../edge-runtime.d.ts" />

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPENAI_MODEL = 'gpt-4o-mini';
const OPENAI_API_URL = 'https://api.openai.com/v1/responses';
const OPENAI_TEMPERATURE = 0.7;

const corsHeadersDefault = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// --- Utility Functions ---

function countCharsWithoutSpaces(text: string): number {
  if (!text) return 0;
  return text.replace(/\s+/g, '').length;
}

function inferTopicFromKeywords(topic: string, keywords: string[], hospitalName: string): string {
  if (topic && topic.trim().length > 2) return topic.trim();
  const primaryKeyword = keywords[0] || '';
  if (!primaryKeyword) return '';

  let inferred = primaryKeyword;
  if (hospitalName) {
    inferred = inferred.replace(new RegExp(hospitalName, 'g'), '').trim();
  }
  return inferred || primaryKeyword;
}

function selectStyleExamples(examplePosts: any[]) {
  if (!examplePosts || examplePosts.length === 0) {
    return { selected: [], correctedCount: 0 };
  }

  const getSourceType = (post: any) => post.sourceType ?? post.source_type ?? 'original';
  const corrected = examplePosts.filter(p => getSourceType(p) === 'corrected');
  const original = examplePosts.filter(p => getSourceType(p) !== 'corrected');

  const selectedCorrected = corrected.slice(0, 3);
  const remainingSlots = 5 - selectedCorrected.length;
  const selectedOriginal = original.slice(0, remainingSlots);

  return {
    selected: [...selectedCorrected, ...selectedOriginal],
    correctedCount: selectedCorrected.length
  };
}

function buildStructuredSample(ex: any): string {
  const text = ex.content || '';
  const lines = text.split('\n').map((l: string) => l.trim()).filter((l: string) => l.length > 0);
  if (lines.length === 0) return '';

  const title = lines[0];
  const quote = lines.find((l: string) => l.includes('<인용구>')) || '';
  const thumbnail = lines.find((l: string) => l.includes('썸네일')) || '';
  const photos = lines.filter((l: string) => l.match(/^사진[0-9]+/));
  const subtitles = lines.filter((l: string) => l.includes('인용구2)') || (l.length > 2 && l.length < 40 && l.match(/^[0-9]+[\.\)]|^\-|^[가-힣]+:/)));
  const mapHidden = lines.find((l: string) => l.includes('<지도 및 의료법 히든>')) || '';
  const map = lines.find((l: string) => l.includes('<지도>')) || '';
  const tags = lines.find((l: string) => l.includes('#')) || '';

  let intro = '';
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].includes('썸네일') && !lines[i].includes('<인용구>') && !lines[i].match(/^사진/)) {
      intro = lines[i].substring(0, 100) + '...';
      break;
    }
  }

  const sampleArray = [
    '[구조 요약 샘플]',
    '첫 줄 제목: ' + title,
    quote ? '인용구 라인: ' + quote : '',
    thumbnail ? '썸네일 라인: ' + thumbnail : '',
    photos.length > 0 ? '사진 배치 패턴: ' + photos.join(', ') : '',
    subtitles.length > 0 ? '소제목 구조:\n - ' + subtitles.slice(0, 5).join('\n - ') : '',
    mapHidden ? '마무리: ' + mapHidden : '',
    map ? '지도: ' + map : '',
    tags ? '해시태그: ' + tags : '',
    intro ? '도입부 문단 예시: ' + intro : ''
  ];

  return sampleArray.filter(Boolean).join('\n') + '\n';
}

function buildStyleProfile(examples: any[]): string {
  if (examples.length === 0) return "분석할 학습글이 없습니다.";

  let totalPhotos = 0;
  let totalQuotes2 = 0;
  let totalParagraphs = 0;
  let hasThumbnail = false;
  let hasMap = false;
  let hasHashtag = false;

  examples.forEach(ex => {
    const text = ex.content || '';
    const photos = text.match(/사진[0-9]+/g);
    if (photos) totalPhotos += photos.length;
    
    const quotes2 = text.match(/인용구2\)/g);
    if (quotes2) totalQuotes2 += quotes2.length;
    
    if (text.includes('썸네일')) hasThumbnail = true;
    if (text.includes('<지도>')) hasMap = true;
    if (text.includes('#')) hasHashtag = true;
    
    const paragraphs = text.split(/\n\s*\n/).filter((p: string) => p.trim().length > 0);
    totalParagraphs += paragraphs.length;
  });

  const avgPhotos = Math.max(1, Math.round(totalPhotos / examples.length));
  const avgQuotes2 = Math.max(1, Math.round(totalQuotes2 / examples.length));
  const avgParagraphs = Math.max(1, Math.round(totalParagraphs / examples.length));

  return [
    '1. 전체 뼈대: 썸네일' + (hasThumbnail ? ' 있음' : ' 포함 권장') + ', 사진 ' + avgPhotos + '개 내외, 인용구2) 활용 소제목 ' + avgQuotes2 + '개 내외, <지도>' + (hasMap ? ' 포함' : ' 포함 권장') + ', 해시태그' + (hasHashtag ? ' 포함' : ' 포함 권장'),
    '2. 문단 호흡: 약 ' + avgParagraphs + '개 문단 구성. 한 문단은 2~3문장으로 길고 밀도 있게 작성.',
    '3. 도입/전개/마무리: ',
    '   - 백과사전식 소제목 나열 금지. ',
    '   - 부드러운 설명체(~인데요, ~습니다)를 활용하여 자연스럽게 연결.'
  ].join('\n');
}

function buildStyleSamples(examples: any[]): string {
  if (examples.length === 0) return "";
  
  let sampleText = [
    '',
    '[블로그 업로드 원고 구조 샘플]',
    '아래 샘플들의 "업로드 구조, 문단 호흡, 제목 방식, 사진 배치, 인용구 배치, 마무리 흐름"을 새 주제에 맞게 재현하세요.',
    '(※ 주의: 문장을 그대로 베끼지 마세요.)',
    ''
  ].join('\n');
  
  const getSourceType = (post: any) => post.sourceType ?? post.source_type ?? 'original';

  examples.forEach((ex, idx) => {
    const type = getSourceType(ex);
    sampleText += '--- 샘플 ' + (idx + 1) + ' (' + type + ') ---\n';
    if (ex.title) sampleText += '(참고) 원본 제목: ' + ex.title + '\n';
    sampleText += buildStructuredSample(ex) + '\n';
  });

  return sampleText;
}

function getIssueDescription(issueCode: string): string {
  const map: Record<string, string> = {
    'length_too_short': '생성 원고 분량이 너무 짧습니다.',
    'title_format_invalid': '첫 줄 제목 형식이 잘못되었습니다 (제목: 또는 대괄호 사용 금지).',
    'standalone_outro_subtitle': '"마무리"라는 단독 소제목이 사용되었습니다.',
    'thumbnail_missing': '썸네일 구성이 없습니다.',
    'photo1_missing': '사진1 배치가 없습니다.',
    'photo2_missing': '사진2 배치가 없습니다.',
    'map_hidden_missing': '<지도 및 의료법 히든>이 없습니다.',
    'map_missing': '<지도>가 없습니다.',
    'hashtag_missing': '해시태그가 없습니다.',
    'top_quote_missing': '상단 <인용구> 제목이 누락되었습니다.',
    'quote2_missing': '인용구2) 소제목이 부족합니다 (최소 3개 필요).',
    'internal_phrases': 'AI, 프롬프트, 시스템 등 내부 표현이 노출되었습니다.',
    'forbidden_words': '전문가, 정확한, 추천드립니다 등 주의/금지 표현이 포함되었습니다.'
  };
  return map[issueCode] || issueCode;
}

function validateGeneratedContent(content: string, targetLength: number | undefined, useQuote: boolean): { isValid: boolean; issues: string[], photoCount: number, quote2Count: number } {
  const chars = countCharsWithoutSpaces(content);
  const photoCount = (content.match(/사진[0-9]+/g) || []).length;
  const quote2Count = (content.match(/인용구2\)/g) || []).length;
  
  const issues: string[] = [];

  if (targetLength && !isNaN(Number(targetLength))) {
    const minLength = Number(targetLength) * 0.7;
    if (chars < minLength) issues.push('length_too_short');
  } else {
    if (chars < 700) issues.push('length_too_short');
  }

  const lines = content.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  
  if (lines.length > 0 && (lines[0].startsWith('제목:') || lines[0].match(/^\[.*?\]/))) {
    issues.push('title_format_invalid');
  }
  
  if (lines.some(l => l.replace(/인용구2\)/g, '').trim() === '마무리' || l === '마무리')) {
    issues.push('standalone_outro_subtitle');
  }

  if (!content.includes('썸네일')) issues.push('thumbnail_missing');
  if (!content.includes('사진1')) issues.push('photo1_missing');
  if (!content.includes('사진2')) issues.push('photo2_missing');
  if (!content.includes('<지도 및 의료법 히든>')) issues.push('map_hidden_missing');
  if (!content.includes('<지도>')) issues.push('map_missing');
  if (!content.includes('#')) issues.push('hashtag_missing');

  if (useQuote) {
    if (!content.includes('<인용구>')) issues.push('top_quote_missing');
    if (quote2Count < 3) issues.push('quote2_missing');
  }

  const internalPhrases = ['시스템', '프롬프트', '학습글', '참고글', '작성 중입니다', '핵심 키워드', '본문에서는 다음', 'mock', '생성된 초안'];
  const lowerContent = content.toLowerCase();
  for (const phrase of internalPhrases) {
    if (lowerContent.includes(phrase.toLowerCase())) {
      issues.push('internal_phrases');
      break;
    }
  }
  if (/\bAI\b/i.test(content)) {
    if (!issues.includes('internal_phrases')) issues.push('internal_phrases');
  }

  const strictForbidden = ['전문가', '전문적인', '정확한', '즉각적인', '추천드립니다', '의료 기관', '의료기관', '중요한 역할을 합니다'];
  for (const f of strictForbidden) {
    if (content.includes(f)) {
      issues.push('forbidden_words');
      break;
    }
  }

  return { isValid: issues.length === 0, issues, photoCount, quote2Count };
}

function enforceFinalBlogStructure(content: string, options: { useQuote: boolean, keywords: string[], representativeKeyword: string }): string {
  let lines = content.split('\n').map(l => l.trim());
  if (lines.length === 0) return content;
  
  let titleIdx = lines.findIndex(l => l.length > 0);
  if (titleIdx === -1) return content;
  
  let title = lines[titleIdx];
  title = title.replace(/^제목:\s*/i, '').replace(/^\[.*?\]\s*/, '');
  lines[titleIdx] = title;
  
  if (options.useQuote) {
    const hasTopQuote = lines.slice(0, 5).some(l => l.includes('<인용구>'));
    if (!hasTopQuote) {
      lines.splice(titleIdx + 1, 0, '', '<인용구> ' + title, '');
    }
  }
  
  let newContent = lines.join('\n');
  
  if (!newContent.includes('썸네일')) {
    const insertMatch = newContent.match(/(<인용구>.*?\n|^.*?\n)/);
    if (insertMatch) {
      newContent = newContent.replace(insertMatch[0], insertMatch[0] + '\n\n썸네일\n\n');
    }
  }
  
  if (!newContent.includes('사진1')) {
    const parts = newContent.split(/\n\s*\n/);
    if (parts.length > 2) parts.splice(2, 0, '사진1');
    else parts.push('사진1');
    newContent = parts.join('\n\n');
  }

  if (!newContent.includes('사진2')) {
    const parts = newContent.split(/\n\s*\n/);
    if (parts.length > 4) parts.splice(4, 0, '사진2');
    else parts.push('사진2');
    newContent = parts.join('\n\n');
  }

  if (!newContent.includes('<지도 및 의료법 히든>')) {
    newContent += '\n\n<지도 및 의료법 히든>';
  }
  if (!newContent.includes('<지도>')) {
    newContent += '\n\n<지도>';
  }
  if (!newContent.includes('#')) {
    newContent += '\n\n#' + options.representativeKeyword;
  }
  
  return newContent;
}

const GLOBAL_FORBIDDEN_RULES = [
  '[금지어 및 대체어 지침]',
  '아래 단어는 의료법 위반이나 어색함을 유발하므로 절대 쓰지 말고 우측 권장 표현으로 문맥에 맞게 자연스럽게 치환하세요.',
  '- 중요한 역할을 합니다 -> 전반적인 흐름에 영향을 줍니다',
  '- 중요합니다 -> 살펴야 합니다 / 필요한 과정입니다',
  '- 전문가 -> 의료진, 담당 의료진, 상담',
  '- 전문적인 -> 세심한, 체계적인',
  '- 전문 -> 집중, 세부 (예: 전문 진료 -> 집중 진료)',
  '- 정확한, 정확하게 -> 꼼꼼한, 필요한',
  '- 반드시 -> 가급적, 필요에 따라',
  '- 즉각적인 -> 빠른, 늦지 않은',
  '- 추천드립니다 -> 권해드립니다, 살펴보는 것이 좋습니다',
  '- 상담해보는 것이 좋습니다 -> 상태를 확인해 보는 것이 좋습니다',
  '- 치료 효과도 높아집니다 -> 관리 방향을 잡는 데 도움이 됩니다',
  '- 의료 기관, 의료기관에서 제공하는 -> 본원, 내과, 진료 공간, 곳'
].join('\n');

const TITLE_RULES = [
  '[제목 작성 규칙]',
  '- 쉼표(,) 사용 절대 금지',
  '- 금지 제목 패턴: 어떻게 알아볼까, 징후와 관리 방법, 알아야 할 점, 총정리, 관리 방법, 정보',
  '- 권장 제목 패턴 (블로그형 어미): 어떻게 구분해야 할까, 반복된다면 살펴야 하는 이유, 체중 변화가 이어진다면, 필요한 신호를 살펴야',
  '- 대표 키워드는 제목 앞쪽에 자연스럽게 배치'
].join('\n');

const INTRO_RULES = [
  '[도입부 및 문단 밀도 작성 규칙]',
  '- 금지 도입문: 갑상선 기능 이상에 대한 관심이 높아지고 있습니다, 많은 분들이 몸의 변화에 민감하게 반응하지만, 이번 글에서는, 현대인에게 자주 발생하는, 간과하기 쉬운 부분입니다, 다양한 증상이 나타날 수 있습니다.',
  '- 권장 도입문: 계절, 피로, 체중 변화, 스트레스 등 현실적인 일상 상황에서 부드럽게 시작하세요. (예: 일교차가 커지거나 피로가 누적되는 시기에는 평소보다 몸이 무겁게 느껴지는 경우가 많습니다.)',
  '- 첫 문단부터 키워드를 억지로 반복하지 말고 자연스럽게 연결하세요.',
  '- 문단 밀도 강화: 한 문단은 되도록 2~3문장으로 구성하고, 단순 정보 나열이 아니라 "상황 설명과 이유"를 함께 작성하세요.',
  '- 반복 금지: 문장 끝에 "필요합니다", "중요합니다"를 2번 이상 반복하지 마세요. 백과사전처럼 정의만 나열하지 마세요.'
].join('\n');

const SUBTITLE_RULES = [
  '[소제목 작성 규칙]',
  '- 가능하면 주요 섹션 시작 전에 "소제목) 주제 필요성" 형태의 라인을 선택적으로 포함하세요.',
  '- 인용구2) 소제목은 최소 3개 이상 작성하며, 구체적이고 매력적인 블로그형으로 작성하세요.',
  '- 나쁜 예: 몸이 보내는 신호에 주목하자, 검사로 확인할 수 있는 방법, 올바른 관리와 예방',
  '- 좋은 예: 피로와 체중 변화로 살펴보는 이상 신호, 항진증과 저하증을 구분해야 하는 이유, 호르몬 수치를 확인하는 단계적 과정, 일상에서 놓치지 말아야 할 관리 습관',
  '- "마무리" 라는 단독 소제목 절대 금지'
].join('\n');

function getTopicStructure(topic: string): string {
  if (topic.includes('갑상선')) {
    return [
      '[갑상선 전용 섹션 전개 구조]',
      '1. 도입: 피로, 체중 변화, 일교차, 스트레스 등 현실적 상황',
      '2. 증상: 피로감, 체중 변화, 추위/더위 민감, 두근거림, 손 떨림, 생리 변화',
      '3. 질환 구분: 기능 항진증, 저하증, 결절 차이점',
      '4. 검사: 혈액검사, 초음파, 필요시 추가 검사',
      '5. 관리: 생활습관, 식사, 스트레스, 정기 점검',
      '6. 마무리: 성서내과 내원/점검 흐름으로 자연스럽게 연결'
    ].join('\n');
  } else if (topic.includes('대장') || topic.includes('내시경')) {
    return [
      '[내시경 전용 섹션 전개 구조]',
      '1. 도입: 식습관, 배변 변화, 검진 부담감',
      '2. 증상: 설사, 변비, 잔변감, 복부팽만, 혈변, 변 굵기 변화',
      '3. 검사 필요성: 왜 미루면 안 되는지',
      '4. 준비: 장정결제 복용 및 검사 준비 과정',
      '5. 중요성: 조기 발견의 이점',
      '6. 마무리: 편안한 검사 환경 안내'
    ].join('\n');
  }
  return [
    '[기본 섹션 전개 구조]',
    '상황 설명 → 문제 인식 → 증상/검사/관리 → 조기 점검 권유 흐름을 따르세요.'
  ].join('\n');
}

async function repairGeneratedContent(originalContent: string, issues: string[], apiKey: string, useQuote: boolean, maxTokens: number): Promise<string> {
  const repairPrompt = [
    '[형식 보강 및 재작성 지시서]',
    '아래 원고는 형식이 부족하여 블로그에 업로드할 수 없습니다.',
    '지적된 문제를 수정하여 최종 블로그 원고 형식으로 재작성하세요.',
    '내용(팩트)은 새로 지어내지 말고 기존 흐름을 유지하되, 빠진 템플릿만 올바르게 추가하세요.',
    '',
    '[수정해야 할 문제 목록]',
    ...issues.map(i => '- ' + getIssueDescription(i)),
    '',
    '[필수 보강 형식 가이드]',
    '1. 제목 첫 줄 유지 (제목: 라벨 절대 금지)',
    useQuote ? '2. <인용구> 제목 삽입 (반드시 첫 줄 제목 바로 아래 줄에 추가할 것)' : '2. <인용구> 생략',
    '3. 썸네일 삽입',
    '4. 본문에 사진1 ~ 사진6 적절히 분산 배치',
    useQuote ? '5. "인용구2) 소제목" 형태 최소 3개 추가 (기존 소제목을 인용구2로 변환)' : '',
    '6. 마지막에 <지도 및 의료법 히든>, <지도>, 해시태그 추가',
    '',
    GLOBAL_FORBIDDEN_RULES,
    '',
    '주의: 원고만 바로 출력하세요. 수정에 대한 안내말 등은 일절 금지.'
  ].join('\n');

  const requestBody = {
    model: OPENAI_MODEL,
    instructions: repairPrompt,
    input: originalContent,
    temperature: 0.5,
    max_output_tokens: maxTokens,
  };

  const response = await fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    return originalContent; 
  }

  const data = await response.json();
  let repaired = '';
  if (typeof data.output_text === 'string') {
    repaired = data.output_text;
  } else if (Array.isArray(data.output)) {
    const msgItem = data.output.find((item: any) => item.type === 'message');
    if (msgItem && Array.isArray(msgItem.content)) {
      const textContent = msgItem.content.find((c: any) => c.type === 'output_text' || c.text);
      if (textContent) {
        repaired = textContent.text || textContent.output_text;
      }
    }
  }

  return repaired.trim() || originalContent;
}

async function callOpenAI(apiKey: string, instructions: string, input: string, maxTokens: number): Promise<string | null> {
  const requestBody = {
    model: OPENAI_MODEL,
    instructions,
    input,
    temperature: OPENAI_TEMPERATURE,
    max_output_tokens: maxTokens,
  };

  const response = await fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    throw new Error('OpenAI API 오류: ' + response.statusText);
  }

  const data = await response.json();
  if (typeof data.output_text === 'string') {
    return data.output_text;
  } else if (Array.isArray(data.output)) {
    const msgItem = data.output.find((item: any) => item.type === 'message');
    if (msgItem && Array.isArray(msgItem.content)) {
      const textContent = msgItem.content.find((c: any) => c.type === 'output_text' || c.text);
      if (textContent) {
        return textContent.text || textContent.output_text;
      }
    }
  }
  return null;
}

// --- Main Handler ---

serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeadersDefault });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authorization header is required' }), { status: 401, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized user' }), { status: 401, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });
    }

    const { data: profile, error: profileError } = await supabaseClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profileError || profile?.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Forbidden. Admin role required.' }), { status: 403, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });
    }

    const payload = await req.json();
    const {
      hospital,
      hospitalPrompt,
      topic,
      keywords,
      targetLength,
      writingTone,
      extraPrompt,
      pattern,
      examplePosts
    } = payload;

    const useQuote = payload.useQuote !== false; 

    if (!hospital || !keywords || keywords.length === 0) {
      return new Response(JSON.stringify({ error: 'Missing required fields (hospital, keywords)' }), { status: 400, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });
    }

    const openAiApiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openAiApiKey) {
      return new Response(JSON.stringify({ error: 'OPENAI_API_KEY is not set' }), { status: 500, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });
    }

    const { selected: selectedExamples, correctedCount } = selectStyleExamples(examplePosts || []);
    const styleProfile = buildStyleProfile(selectedExamples);
    const styleSamples = buildStyleSamples(selectedExamples);
    const inferredTopic = inferTopicFromKeywords(topic, keywords, hospital.name);

    let systemPrompt = [
      '아래 원고는 블로그에 바로 붙여넣는 최종 원고다.',
      '설명문, 분석문, JSON, 마크다운 코드블록, 내부 안내문 등은 일절 출력하지 말고, 오직 완성된 블로그 원고만 출력한다.',
      '',
      TITLE_RULES,
      '',
      INTRO_RULES,
      '',
      getTopicStructure(inferredTopic),
      '',
      SUBTITLE_RULES,
      '',
      '[필수 출력 구조 템플릿]',
      '1. 첫 줄 (제목): 반드시 첫 줄에 제목만 작성',
      '2. 둘째 줄 (인용구):',
      useQuote ? '   - 반드시 <인용구> 제목 형태로 작성' : '   - 생략',
      '3. 다음 줄 (썸네일):',
      '   썸네일',
      '4. 도입부: 2~3문단 작성',
      '5. 중간 사진 자리 표시:',
      '   - 본문 문단 사이에 사진1 ~ 사진6 형태로 단독 줄에 배치',
      '   - 사진과 사진 사이에 1~2개 문단씩 부드럽게 설명 전개',
      '6. 본문 소제목:',
      useQuote ? '   - 주요 섹션 앞에는 소제목) 라인 추가' : '',
      useQuote ? '   - 인용구2) 소제목 형식 최소 3개 이상 작성' : '   - 자연스러운 소제목 작성',
      '7. 원고 끝부분 (마무리 후):',
      '   <지도 및 의료법 히든>',
      '   <지도>',
      '   #키워드1 #키워드2',
      '',
      GLOBAL_FORBIDDEN_RULES
    ].join('\n');
    
    if (hospitalPrompt) {
      systemPrompt += '\n' + [
        '[최우선 병원별 작성 규칙]',
        '※ 이 규칙은 다른 일반 작성 규칙보다 무조건 우선합니다.',
        hospitalPrompt
      ].join('\n') + '\n';
    }

    if (hospital.forbiddenWords) {
      systemPrompt += '\n' + [
        '[추가 금칙어 처리 규칙]',
        '※ 병원 지정 금지 단어: ' + hospital.forbiddenWords,
        '- 자연스러운 다른 표현으로 치환하여 문맥이 이어지게 작성하세요.'
      ].join('\n') + '\n';
    }

    if (selectedExamples.length > 0) {
      systemPrompt += '\n' + [
        '[학습글 기반 작성 설계도]',
        styleProfile,
        '- 위 설계도의 문단 밀도와 호흡을 새 주제에 맞게 재현하세요.'
      ].join('\n') + '\n';
    }

    if (writingTone) systemPrompt += '\n- 작성 톤앤매너: ' + writingTone;
    if (pattern) systemPrompt += '\n- 글 작성 패턴: ' + pattern;
    if (extraPrompt) systemPrompt += '\n- 추가 요청사항: ' + extraPrompt;

    let userContent = [
      '[병원 기본 정보]',
      '이름: ' + hospital.name,
      '진료과목: ' + hospital.specialty,
      '',
      '[주제]',
      inferredTopic,
      '',
      '[포함할 키워드]',
      keywords.join(', '),
      targetLength && !isNaN(Number(targetLength)) ? '[목표 글자 수] 약 ' + targetLength + '자 내외' : '',
      '(위 키워드들을 제목과 해시태그에 반드시 포함하고, 본문과 소제목 안에도 자연스럽게 삽입하세요.)'
    ].filter(Boolean).join('\n') + '\n';

    if (selectedExamples.length > 0) {
      userContent += '\n' + styleSamples;
    }

    const calculatedMaxOutputTokens = targetLength && !isNaN(Number(targetLength)) ? Math.max(1000, Number(targetLength) * 3) : 2500;

    let generatedContent = await callOpenAI(openAiApiKey, systemPrompt, userContent, calculatedMaxOutputTokens);

    if (!generatedContent) {
      return new Response(JSON.stringify({ error: 'OpenAI 응답에서 생성 본문을 찾지 못했습니다.' }), {
        status: 502,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    generatedContent = generatedContent.trim();
    
    let validation = validateGeneratedContent(generatedContent, targetLength, useQuote);
    let warning = null;
    let isRepaired = false;
    let isScaffolded = false;

    if (!validation.isValid) {
      isRepaired = true;
      generatedContent = await repairGeneratedContent(generatedContent, validation.issues, openAiApiKey, useQuote, calculatedMaxOutputTokens);
      validation = validateGeneratedContent(generatedContent, targetLength, useQuote);
      
      if (!validation.isValid) {
        warning = 'format_repaired';
      } else {
        warning = 'format_repaired_by_ai';
      }
    }

    // 최종 안전 구조 보강 (제목 찌꺼기 제거, 인용구 강제 삽입 등)
    const representativeKeyword = keywords.length > 0 ? keywords[0] : '내과';
    const finalContent = enforceFinalBlogStructure(generatedContent, { useQuote, keywords, representativeKeyword });
    if (finalContent !== generatedContent) {
      isScaffolded = true;
      generatedContent = finalContent;
    }

    console.log('[Generate Post Log] ' + [
      'hasTopQuote: ' + generatedContent.includes('<인용구>'),
      'quote2Count: ' + validation.quote2Count,
      'photoCount: ' + validation.photoCount,
      'hasThumbnail: ' + generatedContent.includes('썸네일'),
      'hasMap: ' + generatedContent.includes('<지도>'),
      'hasHashtag: ' + generatedContent.includes('#'),
      'repaired: ' + isRepaired,
      'scaffolded: ' + isScaffolded,
      'final chars: ' + countCharsWithoutSpaces(generatedContent)
    ].join(', '));

    const responsePayload: any = { generatedContent };
    if (warning) responsePayload.warning = warning;

    return new Response(JSON.stringify(responsePayload), {
      status: 200,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });

  } catch (error: any) {
    console.error('Unexpected error in generate-post:', error.message || error);
    return new Response(JSON.stringify({ error: error.message || '서버 내부 오류가 발생했습니다.' }), {
      status: 500,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });
  }
});
