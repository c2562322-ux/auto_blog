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

  const selectedCorrected = corrected.slice(0, 5);
  const remainingSlots = 10 - selectedCorrected.length;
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
  if (examples.length === 0) return "분석할 데이터가 없습니다.";

  let totalPhotos = 0;
  let totalQuotes2 = 0;
  let totalParagraphs = 0;

  examples.forEach(ex => {
    const text = ex.content || '';
    const photos = text.match(/사진[0-9]+/g);
    if (photos) totalPhotos += photos.length;
    
    const quotes2 = text.match(/인용구2\)/g);
    if (quotes2) totalQuotes2 += quotes2.length;
    
    const paragraphs = text.split(/\n\s*\n/).filter((p: string) => p.trim().length > 0);
    totalParagraphs += paragraphs.length;
  });

  const avgPhotos = Math.max(1, Math.round(totalPhotos / examples.length));
  const avgQuotes2 = Math.max(1, Math.round(totalQuotes2 / examples.length));
  const avgParagraphs = Math.max(1, Math.round(totalParagraphs / examples.length));

  return [
    '1. 전체 뼈대 분석: 썸네일, 사진 평균 ' + avgPhotos + '개, 인용구2) 소제목 평균 ' + avgQuotes2 + '개, <지도>, 해시태그 포함',
    '2. 문단 호흡 분석: 전체 약 ' + avgParagraphs + '개 문단. 섹션별로 2~3개 문단이 밀도 있게 배치됨.',
    '3. 자주 나오는 흐름: 상황 설명 및 공감 → 문제 제기 및 필요성 → 주요 증상 및 특징 → 검사/관리 방법 → 점검 권유',
    '4. 문체 특징: 부드러운 설명체(~데요, ~습니다) 위주로 전개됨.'
  ].join('\n');
}

function buildStyleSamples(examples: any[]): string {
  if (examples.length === 0) return "";
  
  let sampleText = [
    '',
    '[제공된 원고 구조 요약 샘플]',
    '아래 샘플들의 "업로드 구조, 문단 호흡, 제목 방식, 사진 배치, 마무리 흐름"을 새 주제에 맞게 재현하세요.',
    '(※ 주의: 문장을 그대로 베끼지 마세요.)',
    ''
  ].join('\n');
  
  const getSourceType = (post: any) => post.sourceType ?? post.source_type ?? 'original';

  let fullTextCount = 0;
  examples.forEach((ex, idx) => {
    const type = getSourceType(ex);
    sampleText += '--- 샘플 ' + (idx + 1) + ' (' + type + ') ---\n';
    if (ex.title) sampleText += '(참고) 원본 제목: ' + ex.title + '\n';
    
    if (type === 'corrected' && fullTextCount < 2 && ex.content) {
      sampleText += '[본문 일부 원문]\n';
      sampleText += ex.content.substring(0, 2500) + '...\n';
      fullTextCount++;
    } else {
      sampleText += buildStructuredSample(ex) + '\n';
    }
  });

  return sampleText;
}

function extractJsonFromString(content: string): any {
  let cleaned = content.replace(/```json/gi, '').replace(/```/g, '').trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace >= firstBrace) {
    const jsonString = cleaned.substring(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(jsonString);
    } catch (e) {
      return null;
    }
  }
  return null;
}

async function repairGeneratedJSON(originalContent: string, apiKey: string, maxTokens: number): Promise<string> {
  const repairPrompt = [
    '[JSON 복구 지시서]',
    '아래 텍스트는 JSON 파싱에 실패했습니다.',
    '블로그 원고 JSON 스키마 구조({ "title": "...", "intro": [...], "preSection": [...], "sections": [...], "conclusion": [...] })에 맞추어 문법적 오류를 고친 순수 JSON 문자열만 반환하세요.',
    '```json 같은 마크다운이나 기타 설명은 절대 넣지 마세요.'
  ].join('\n');

  const requestBody = {
    model: OPENAI_MODEL,
    instructions: repairPrompt,
    input: originalContent,
    temperature: 0.1,
    max_output_tokens: maxTokens,
  };

  const response = await fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) return originalContent;

  const data = await response.json();
  let repaired = '';
  if (typeof data.output_text === 'string') {
    repaired = data.output_text;
  } else if (Array.isArray(data.output)) {
    const msgItem = data.output.find((item: any) => item.type === 'message');
    if (msgItem && Array.isArray(msgItem.content)) {
      const textContent = msgItem.content.find((c: any) => c.type === 'output_text' || c.text);
      if (textContent) repaired = textContent.text || textContent.output_text;
    }
  }

  return repaired.trim() || originalContent;
}

async function patchMissingParagraphs(apiKey: string, sectionType: string, sectionContext: string, currentCount: number, maxTokens: number): Promise<string[]> {
  const needed = 2 - currentCount;
  if (needed <= 0) return [];

  const prompt = [
    '[부분 문단 추가 작성 지시서]',
    `현재 블로그 원고의 "${sectionType}" 부분이 부족합니다.`,
    `문맥("${sectionContext}")에 자연스럽게 이어지는 추가 문단을 ${needed}개 작성하세요.`,
    '단, "이번 글에서는", "알아보겠습니다", "중요합니다", "필수적입니다", "마무리하자면" 같은 금지표현은 쓰지 말고 부드럽게 설명하세요.',
    '반환 형식은 설명 없는 순수 JSON 문자열 배열입니다. 예시: ["문단 A", "문단 B"]'
  ].join('\n');
  
  const requestBody = {
    model: OPENAI_MODEL,
    instructions: prompt,
    input: "부족한 문단 보충",
    temperature: 0.7,
    max_output_tokens: maxTokens,
  };

  const response = await fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) return [];

  const data = await response.json();
  let text = '';
  if (typeof data.output_text === 'string') text = data.output_text;
  else if (Array.isArray(data.output)) {
    const msgItem = data.output.find((item: any) => item.type === 'message');
    if (msgItem && Array.isArray(msgItem.content)) {
      const textContent = msgItem.content.find((c: any) => c.type === 'output_text' || c.text);
      if (textContent) text = textContent.text || textContent.output_text;
    }
  }

  text = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const firstBracket = text.indexOf('[');
  const lastBracket = text.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket !== -1) {
    try {
      return JSON.parse(text.substring(firstBracket, lastBracket + 1));
    } catch(e) {
      return [];
    }
  }
  return [];
}

async function verifyAndPatchJson(json: any, apiKey: string, maxTokens: number): Promise<{ json: any, patchUsed: boolean }> {
  let patchUsed = false;
  
  if (!Array.isArray(json.intro)) json.intro = [];
  if (json.intro.length < 2) {
    const additions = await patchMissingParagraphs(apiKey, '도입부', '주제 첫 시작과 공감대 형성', json.intro.length, maxTokens);
    json.intro.push(...additions);
    patchUsed = true;
  }

  if (!Array.isArray(json.preSection)) json.preSection = [];
  if (json.preSection.length < 2) {
    const additions = await patchMissingParagraphs(apiKey, '문제 인식', '도입부에서 이어진 본론 제기', json.preSection.length, maxTokens);
    json.preSection.push(...additions);
    patchUsed = true;
  }

  if (!Array.isArray(json.conclusion)) json.conclusion = [];
  if (json.conclusion.length < 2) {
    const additions = await patchMissingParagraphs(apiKey, '마무리', '점검 권유 및 마무리 흐름', json.conclusion.length, maxTokens);
    json.conclusion.push(...additions);
    patchUsed = true;
  }

  if (!Array.isArray(json.sections)) json.sections = [];
  for (const sec of json.sections) {
    if (!Array.isArray(sec.paragraphs)) sec.paragraphs = [];
    if (sec.paragraphs.length < 2) {
      const context = `소제목: ${sec.quote}`;
      const additions = await patchMissingParagraphs(apiKey, `본문 섹션(${sec.quote})`, context, sec.paragraphs.length, maxTokens);
      sec.paragraphs.push(...additions);
      patchUsed = true;
    }
  }

  return { json, patchUsed };
}

function renderBlogTemplateFromSections(json: any, options: { useQuote: boolean, keywords: string[] }): string {
  let result = [];
  
  const intro = Array.isArray(json.intro) ? json.intro : [];
  const pre = Array.isArray(json.preSection) ? json.preSection : [];
  const concl = Array.isArray(json.conclusion) ? json.conclusion : [];
  const secs = Array.isArray(json.sections) ? json.sections : [];

  const safeTitle = (json.title || '').replace(/^제목:\s*/i, '').replace(/,/g, '').replace(/[*#]/g, '');

  result.push(safeTitle);
  if (options.useQuote) result.push('<인용구>' + safeTitle);
  result.push('썸네일');

  if (intro.length > 0) result.push(intro[0]);
  if (intro.length > 1) result.push(intro[1]);

  result.push('사진1');

  if (pre.length > 0) result.push(pre[0]);
  if (pre.length > 1) result.push(pre[1]);

  result.push('사진2');

  if (secs.length > 0) {
    if (options.useQuote) result.push('인용구2) ' + (secs[0].quote || '이상 신호 확인'));
    const p = secs[0].paragraphs || [];
    if (p.length > 0) result.push(p[0]);
    if (p.length > 1) result.push(p[1]);
  }
  
  result.push('사진3');

  if (secs.length > 1) {
    if (options.useQuote) result.push('인용구2) ' + (secs[1].quote || '정확한 원인 파악'));
    const p = secs[1].paragraphs || [];
    if (p.length > 0) result.push(p[0]);
    if (p.length > 1) result.push(p[1]);
  }
  
  result.push('사진4');

  if (secs.length > 2) {
    if (options.useQuote) result.push('인용구2) ' + (secs[2].quote || '체계적인 점검 과정'));
    const p = secs[2].paragraphs || [];
    if (p.length > 0) result.push(p[0]);
    if (p.length > 1) result.push(p[1]);
  }

  result.push('사진5');

  if (concl.length > 0) result.push(concl[0]);
  
  result.push('사진6');

  if (concl.length > 1) result.push(concl[1]);

  result.push('<지도 및 의료법 히든>');
  result.push('<지도>');
  
  const defaultTag = options.keywords && options.keywords.length > 0 ? options.keywords[0].replace(/\s/g, '') : '내과';
  result.push('#' + defaultTag);

  return result.join('\n\n');
}

// Fallback when JSON completely fails
function rebuildBlogTemplate(content: string, options: { useQuote: boolean, topic: string, keywords: string[] }): string {
  let lines = content.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length === 0) return content;

  let title = lines[0].replace(/^제목:\s*/i, '').replace(/^\[.*?\]\s*/, '').replace(/[*#]/g, '');
  title = title.replace(/,/g, '').replace(/알아볼까/g, '구분해야 할까');
  if (options.keywords && options.keywords.length > 0) {
    const originalPrimary = options.keywords[0];
    const primaryKeyword = originalPrimary.replace(/\s/g, '');
    title = title.replace(new RegExp(originalPrimary, 'g'), primaryKeyword);
  }

  const markersRegex = /^(썸네일|사진[1-9]|<인용구>|<지도 및 의료법 히든>|<지도>|인용구2\)|#|소제목\))/i;
  
  let paragraphs: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    let line = lines[i];
    if (markersRegex.test(line) || line.includes('<인용구>') || line.includes('썸네일')) continue;
    if (line.match(/^[.!?\s]+$/)) continue; 
    if (line.match(/에 대한 \.$/)) continue; 
    if (line.includes('식사가 살펴야 합니다')) continue;
    if (line.includes('구분하는 것이 살펴야 합니다')) continue;
    
    const badPhrases = [
      '관심이 높아지고 있습니다', '이번 글에서는', '알아보겠습니다', 
      '적절한 진단과 관리 방안을 모색해보세요'
    ];
    if (badPhrases.some(b => line.includes(b))) continue;

    if (line.length > 5) paragraphs.push(line);
  }

  const isThyroid = options.topic.includes('갑상선');
  const isColon = options.topic.includes('대장') || options.topic.includes('내시경');
  
  const q2_1 = isThyroid ? '인용구2) 피로와 체중 변화로 살펴보는 이상 신호' : (isColon ? '인용구2) 증상으로 짚어보는 검진 권장 대상' : '인용구2) 몸이 보내는 이상 신호 확인하기');
  const q2_2 = isThyroid ? '인용구2) 항진증과 저하증을 구분해야 하는 이유' : (isColon ? '인용구2) 장 속을 말끔히 비우는 준비 단계' : '인용구2) 세심한 검사와 확인이 필요한 이유');
  const q2_3 = isThyroid ? '인용구2) 호르몬 수치를 확인하는 단계적 과정' : (isColon ? '인용구2) 부담을 줄이는 검사 진행 방식' : '인용구2) 꼼꼼하게 상태를 확인하는 단계');

  let result = [];
  result.push(title);
  if (options.useQuote) result.push('<인용구> ' + title);
  result.push('썸네일');
  
  if (paragraphs.length > 0) result.push(paragraphs[0]);
  if (paragraphs.length > 1) result.push(paragraphs[1]);
  result.push('사진1');
  
  if (paragraphs.length > 2) result.push(paragraphs[2]);
  if (paragraphs.length > 3) result.push(paragraphs[3]);
  result.push('사진2');
  
  if (options.useQuote) result.push(q2_1);
  if (paragraphs.length > 4) result.push(paragraphs[4]);
  if (paragraphs.length > 5) result.push(paragraphs[5]);
  result.push('사진3');
  
  if (paragraphs.length > 6) result.push(paragraphs[6]);
  result.push('사진4');
  
  if (options.useQuote) result.push(q2_2);
  if (paragraphs.length > 7) result.push(paragraphs[7]);
  if (paragraphs.length > 8) result.push(paragraphs[8]);
  result.push('사진5');
  
  if (options.useQuote) result.push(q2_3);
  if (paragraphs.length > 9) result.push(paragraphs[9]);
  if (paragraphs.length > 10) result.push(paragraphs[10]);
  result.push('사진6');
  
  for (let i = 11; i < paragraphs.length; i++) {
    result.push(paragraphs[i]);
  }
  
  result.push('<지도 및 의료법 히든>');
  result.push('<지도>');
  
  const defaultTag = options.keywords.length > 0 ? options.keywords[0].replace(/\s/g, '') : '내과';
  result.push('#' + defaultTag);

  return result.join('\n\n');
}

function sanitizeMarkdownImagePlaceholders(content: string): string {
  let sanitized = content.replace(/!\[.*?썸네일.*?\]\([^)]+\)/gi, '썸네일');
  sanitized = sanitized.replace(/!\[.*?사진\s*(\d+).*?\]\([^)]+\)/gi, '사진$1');
  sanitized = sanitized.replace(/!\[.*?\]\([^)]+\)/g, '');
  sanitized = sanitized.replace(/\[.*?\]\([^)]+\)/g, '');
  sanitized = sanitized.replace(/https?:\/\/[^\s]+/g, '');
  sanitized = sanitized.replace(/\*\*/g, '');
  sanitized = sanitized.replace(/```.*?```/gs, '');
  sanitized = sanitized.replace(/^#+\s+/gm, '');
  return sanitized;
}

function removeLeakedPromptInstructions(content: string): string {
  let sanitized = content;
  const leakPhrases = [
    '성서내과 내원/점검 흐름으로 자연스럽게 연결',
    '내원/점검 흐름으로 자연스럽게 연결',
    '성서내과 내원과 점검 흐름',
    '주제 필요성',
    '검사 과정 또는 관리 방법',
    '조기 점검 중요성',
    '최종 원고',
    '필수 출력 구조',
    '작성 요청 정보',
    '구조 샘플',
    '학습글 기반 작성 설계도',
    '시스템',
    '프롬프트',
    'AI',
    '참고글',
    '학습글'
  ];
  for (const phrase of leakPhrases) {
    const regex = new RegExp(phrase, 'gi');
    sanitized = sanitized.replace(regex, '');
  }
  return sanitized;
}

function normalizeQuoteMarkers(content: string): string {
  let sanitized = content.replace(/<인용구2>\s*/g, '인용구2) ');
  sanitized = sanitized.replace(/<인용구2\)\s*/g, '인용구2) ');
  sanitized = sanitized.replace(/인용구\s+2\)\s*/g, '인용구2) ');
  sanitized = sanitized.replace(/인용구2\s*>\s*/g, '인용구2) ');
  sanitized = sanitized.replace(/^소제목\).*$/gm, '');
  return sanitized;
}

function applySafeForbiddenPhraseReplacements(content: string): string {
  let sanitized = content;
  sanitized = sanitized.replace(/전문가/g, '의료진');
  sanitized = sanitized.replace(/전문적인/g, '세심한');
  sanitized = sanitized.replace(/정확한/g, '꼼꼼한');
  sanitized = sanitized.replace(/추천드립니다/g, '권해드립니다');
  sanitized = sanitized.replace(/의료 기관/g, '본원');
  sanitized = sanitized.replace(/의료기관/g, '본원');
  sanitized = sanitized.replace(/상담을 받아보는 것이 좋습니다/g, '상태를 확인해 보는 것이 좋습니다');
  sanitized = sanitized.replace(/마무리하자면/g, '');
  return sanitized;
}

function ensureKeywordDistribution(content: string, options: { keywords: string[] }): string {
  if (!options.keywords || options.keywords.length === 0) return content;
  
  let primaryKeyword = options.keywords[0].replace(/\s/g, ''); 
  let originalPrimary = options.keywords[0]; 

  let sanitized = content;
  if (originalPrimary !== primaryKeyword) {
    sanitized = sanitized.split(originalPrimary).join(primaryKeyword);
  }

  const count = (sanitized.match(new RegExp(primaryKeyword, 'g')) || []).length;
  
  let lines = sanitized.split('\n');
  
  let topIdx = lines.findIndex((l, i) => i > 4 && l.length > 20 && !l.includes(primaryKeyword) && !l.startsWith('사진') && !l.startsWith('썸네일'));
  if (topIdx !== -1 && count < 2) {
    lines[topIdx] = lines[topIdx].replace(/다\./, '다. ' + primaryKeyword + '를 찾는 분들 중에서도 이러한 변화를 호소하는 경우가 있습니다.');
  }

  let midIdx = lines.findIndex((l, i) => i > 15 && l.length > 20 && !l.includes(primaryKeyword) && !l.startsWith('사진') && !l.startsWith('인용구2)'));
  if (midIdx !== -1 && count < 3) {
    lines[midIdx] = lines[midIdx].replace(/다\./, '다. ' + primaryKeyword + '에서는 현재 상태를 차분히 살펴볼 수 있습니다.');
  }

  let botIdx = lines.findLastIndex((l, i) => i < lines.length - 3 && l.length > 20 && !l.includes(primaryKeyword) && !l.startsWith('사진'));
  if (botIdx !== -1 && count < 4) {
    lines[botIdx] = lines[botIdx].replace(/다\./, '다. ' + primaryKeyword + '에서 세심하게 점검을 받아보시길 바랍니다.');
  }

  return lines.join('\n');
}

function normalizeKoreanCommas(content: string): string {
  let sanitized = content;
  sanitized = sanitized.replace(/면,\s*/g, '면 ');
  sanitized = sanitized.replace(/며,\s*/g, '며 ');
  sanitized = sanitized.replace(/고,\s*/g, '고 ');
  sanitized = sanitized.replace(/하므로,\s*/g, '하므로 ');
  sanitized = sanitized.replace(/는데,\s*/g, '는데 ');
  sanitized = sanitized.replace(/지만,\s*/g, '지만 ');
  sanitized = sanitized.replace(/경우,\s*/g, '경우 ');
  sanitized = sanitized.replace(/특히,\s*/g, '특히 ');
  sanitized = sanitized.replace(/또한,\s*/g, '또한 ');
  sanitized = sanitized.replace(/따라서,\s*/g, '따라서 ');
  return sanitized;
}

function normalizeLineSpacing(content: string): string {
  return content.replace(/\n{3,}/g, '\n\n').trim();
}

const GLOBAL_FORBIDDEN_RULES = [
  '[금지어 및 문체 지침]',
  '아래 단어는 절대 쓰지 말고 부드러운 권유체로 치환하세요.',
  '- 마무리하자면, 이번 글에서는, 알아보겠습니다',
  '- 중요한 역할, 중요합니다, 필수적입니다',
  '- 의사와의 상담, 전문가, 전문적인, 정확한, 추천드립니다',
  '- 의료 기관, 반드시, 건강한 삶을 유지하시기 바랍니다',
  '',
  '[권장 어미]',
  '- ~인데요. ~습니다. ~수 있습니다. ~살펴야 합니다. ~확인하는 과정이 필요합니다. ~점검해 보는 것이 좋습니다.'
].join('\n');

const TITLE_RULES = [
  '[제목 작성 규칙]',
  '- 첫 줄은 오직 제목만 텍스트로 작성하세요.',
  '- 쉼표(,) 사용 절대 금지',
  '- 대표 키워드는 띄어쓰기 없이 붙여 쓰세요 (예: 성서 내과 -> 성서내과)'
].join('\n');

function getTopicStructure(topic: string): string {
  if (topic.includes('갑상선')) {
    return [
      '[갑상선 전용 섹션 의미 고정 규칙]',
      '※ sections 배열은 반드시 아래 3개로 구성하세요.',
      'section 1 (quote: 피로와 체중 변화로 살펴보는 이상 신호): 피로감, 체중 변화, 추위/더위 민감, 두근거림, 손 떨림, 생리 변화 설명',
      'section 2 (quote: 항진증과 저하증을 구분해야 하는 이유): 기능 항진증, 저하증, 결절 차이와 구분이 필요한 이유',
      'section 3 (quote: 호르몬 수치를 확인하는 단계적 과정): 혈액검사(TSH/T3/T4), 초음파, 필요 시 추가 검사 절차',
      'conclusion: 일상 관리, 생활습관, 내원 점검 흐름'
    ].join('\n');
  }
  return '';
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
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) throw new Error('OpenAI API 오류: ' + response.statusText);

  const data = await response.json();
  if (typeof data.output_text === 'string') return data.output_text;
  if (Array.isArray(data.output)) {
    const msgItem = data.output.find((item: any) => item.type === 'message');
    if (msgItem && Array.isArray(msgItem.content)) {
      const textContent = msgItem.content.find((c: any) => c.type === 'output_text' || c.text);
      if (textContent) return textContent.text || textContent.output_text;
    }
  }
  return null;
}

// --- Main Handler ---

serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeadersDefault });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return new Response(JSON.stringify({ error: 'Authorization header is required' }), { status: 401, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });

    const supabaseClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) return new Response(JSON.stringify({ error: 'Unauthorized user' }), { status: 401, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });

    const { data: profile, error: profileError } = await supabaseClient.from('profiles').select('role').eq('id', user.id).single();
    if (profileError || profile?.role !== 'admin') return new Response(JSON.stringify({ error: 'Forbidden. Admin role required.' }), { status: 403, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });

    const payload = await req.json();
    const { hospital, hospitalPrompt, topic, keywords, targetLength, writingTone, extraPrompt, pattern, examplePosts } = payload;
    const useQuote = payload.useQuote !== false; 

    if (!hospital || !keywords || keywords.length === 0) return new Response(JSON.stringify({ error: 'Missing required fields' }), { status: 400, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });

    const openAiApiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openAiApiKey) return new Response(JSON.stringify({ error: 'OPENAI_API_KEY is not set' }), { status: 500, headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' } });

    const { selected: selectedExamples } = selectStyleExamples(examplePosts || []);
    const styleProfile = buildStyleProfile(selectedExamples);
    const styleSamples = buildStyleSamples(selectedExamples);
    const inferredTopic = inferTopicFromKeywords(topic, keywords, hospital.name);

    let systemPrompt = [
      '아래 정보와 구조에 맞추어 블로그 업로드용 원고를 생성하세요.',
      '최종 출력은 반드시 아래 스키마를 따르는 JSON 객체 문자열 하나만 반환해야 합니다.',
      '설명문, 마크다운(```json 등)은 일절 포함하지 말고 오직 순수한 JSON 객체만 반환하세요.',
      '',
      '[JSON 스키마]',
      '{',
      '  "title": "원고 제목 (쉼표, 대괄호 금지)",',
      '  "intro": ["도입부 문단 1", "도입부 문단 2"],',
      '  "preSection": ["문제 인식 및 공감 문단 1", "문제 인식 문단 2"],',
      '  "sections": [',
      '    {',
      '      "quote": "인용구2 활용 소제목 1",',
      '      "paragraphs": ["해당 섹션 본문 문단 1", "섹션 본문 문단 2"]',
      '    },',
      '    {',
      '      "quote": "인용구2 활용 소제목 2",',
      '      "paragraphs": ["해당 섹션 본문 문단 1", "섹션 본문 문단 2"]',
      '    },',
      '    {',
      '      "quote": "인용구2 활용 소제목 3",',
      '      "paragraphs": ["해당 섹션 본문 문단 1", "섹션 본문 문단 2"]',
      '    }',
      '  ],',
      '  "conclusion": ["마무리 점검 권유 문단 1", "마무리 문단 2"]',
      '}',
      '',
      TITLE_RULES,
      '',
      getTopicStructure(inferredTopic),
      '',
      GLOBAL_FORBIDDEN_RULES
    ].join('\n');
    
    if (hospitalPrompt) systemPrompt += '\n[최우선 병원별 작성 규칙]\n' + hospitalPrompt + '\n';
    if (hospital.forbiddenWords) systemPrompt += '\n[추가 금칙어 처리 규칙]\n※ 금지 단어: ' + hospital.forbiddenWords + '\n';
    if (selectedExamples.length > 0) systemPrompt += '\n[제공된 원고 구조 요약 샘플]\n' + styleProfile + '\n';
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
      targetLength && !isNaN(Number(targetLength)) ? '[목표 글자 수] 약 ' + targetLength + '자 내외' : ''
    ].filter(Boolean).join('\n') + '\n';

    if (selectedExamples.length > 0) userContent += '\n' + styleSamples;

    const maxOutputTokens = targetLength && !isNaN(Number(targetLength)) ? Math.max(1000, Number(targetLength) * 3) : 2500;

    let generatedContent = await callOpenAI(openAiApiKey, systemPrompt, userContent, maxOutputTokens);
    if (!generatedContent) return new Response(JSON.stringify({ error: '생성 실패' }), { status: 502, headers: corsHeadersDefault });

    let jsonParseSuccess = false;
    let jsonRepairUsed = false;
    let sectionPatchUsed = false;
    let fallbackUsed = false;

    let parsedJson = extractJsonFromString(generatedContent);
    
    if (parsedJson) {
      jsonParseSuccess = true;
    } else {
      generatedContent = await repairGeneratedJSON(generatedContent, openAiApiKey, maxOutputTokens);
      jsonRepairUsed = true;
      parsedJson = extractJsonFromString(generatedContent);
      if (parsedJson) jsonParseSuccess = true;
    }

    let finalContent = '';
    
    if (parsedJson) {
      const patchResult = await verifyAndPatchJson(parsedJson, openAiApiKey, maxOutputTokens);
      parsedJson = patchResult.json;
      sectionPatchUsed = patchResult.patchUsed;
      finalContent = renderBlogTemplateFromSections(parsedJson, { useQuote, keywords });
    } else {
      fallbackUsed = true;
      finalContent = rebuildBlogTemplate(generatedContent, { useQuote, topic: inferredTopic, keywords });
    }

    finalContent = sanitizeMarkdownImagePlaceholders(finalContent);
    finalContent = removeLeakedPromptInstructions(finalContent);
    finalContent = normalizeQuoteMarkers(finalContent);
    finalContent = applySafeForbiddenPhraseReplacements(finalContent);
    finalContent = ensureKeywordDistribution(finalContent, { keywords });
    finalContent = normalizeKoreanCommas(finalContent);
    finalContent = normalizeLineSpacing(finalContent);

    console.log('[Generate Post Log] ' + [
      'json_parse_success: ' + jsonParseSuccess,
      'json_repair_used: ' + jsonRepairUsed,
      'section_patch_used: ' + sectionPatchUsed,
      'fallback_used: ' + fallbackUsed,
      'section counts: ' + (parsedJson?.sections?.length || 0),
      'final char count: ' + countCharsWithoutSpaces(finalContent),
      'quote2 count: ' + finalContent.split('\n').filter(l => l.startsWith('인용구2)')).length,
      'photo count: ' + finalContent.split('\n').filter(l => l.match(/^사진\d+$/)).length
    ].join(', '));

    const responsePayload: any = { generatedContent: finalContent };
    if (fallbackUsed) responsePayload.warning = 'json_fallback_used';

    return new Response(JSON.stringify(responsePayload), {
      status: 200,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });

  } catch (error: any) {
    console.error('Unexpected error in generate-post:', error.message || error);
    return new Response(JSON.stringify({ error: error.message || '서버 내부 오류' }), {
      status: 500,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });
  }
});
