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
    '1. 전체 뼈대 분석: 썸네일' + (hasThumbnail ? ' 있음' : '') + ', 사진 평균 ' + avgPhotos + '개, 인용구2) 소제목 평균 ' + avgQuotes2 + '개, <지도>' + (hasMap ? ' 포함' : '') + ', 해시태그' + (hasHashtag ? ' 포함' : ''),
    '2. 문단 호흡 분석: 전체 약 ' + avgParagraphs + '개 문단. 사진 사이에 1~2개 문단이 밀도 있게 배치됨.',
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

function getIssueDescription(issueCode: string): string {
  const map: Record<string, string> = {
    'length_too_short': '생성 원고 분량이 너무 짧습니다.',
    'title_format_invalid': '첫 줄 제목 형식이 잘못되었습니다 (제목: 또는 대괄호 사용 금지).',
    'invalid_subtitle_marker': '마무리 라인이나 소제목) 마커가 포함되었습니다.',
    'thumbnail_missing': '썸네일 구성이 없습니다.',
    'photo_missing': '사진 배치가 정상적이지 않습니다.',
    'map_hidden_missing': '<지도 및 의료법 히든>이 없습니다.',
    'map_missing': '<지도>가 없습니다.',
    'hashtag_missing': '해시태그가 없습니다.',
    'top_quote_missing': '상단 <인용구> 제목이 누락되었습니다.',
    'quote2_missing': '인용구2) 소제목이 부족합니다 (최소 3개 필요).',
    'internal_phrases': '프롬프트 지시문이나 내부 표현이 노출되었습니다.',
    'format_normalization_failed': '인용구2 형식 통일이나 띄어쓰기 정규화가 실패했습니다.',
    'markdown_formatting_leaked': '마크다운 문법이 노출되었습니다.',
    'broken_sentences': '깨진 문장 잔해가 남아 있습니다.'
  };
  return map[issueCode] || issueCode;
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
    lines[topIdx] = lines[topIdx].replace(/다\./, '다. ' + primaryKeyword + '에서는 이러한 증상을 면밀히 살피고 있습니다.');
  }

  let midIdx = lines.findIndex((l, i) => i > 15 && l.length > 20 && !l.includes(primaryKeyword) && !l.startsWith('사진') && !l.startsWith('인용구2)'));
  if (midIdx !== -1 && count < 3) {
    lines[midIdx] = lines[midIdx].replace(/다\./, '다. ' + primaryKeyword + '를 통해 정확한 원인을 파악하는 것이 중요합니다.');
  }

  let botIdx = lines.findLastIndex((l, i) => i < lines.length - 3 && l.length > 20 && !l.includes(primaryKeyword) && !l.startsWith('사진'));
  if (botIdx !== -1 && count < 4) {
    lines[botIdx] = lines[botIdx].replace(/다\./, '다. ' + primaryKeyword + '에서 편안하게 상태를 점검해 보시길 바랍니다.');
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

    if (line.length > 5) {
      paragraphs.push(line);
    }
  }

  if (paragraphs.length < 13) {
    const genericParagraphs = [
      '일교차가 커지거나 피로가 누적되는 시기에는 평소보다 몸이 무겁게 느껴지는 경우가 많습니다.',
      '충분히 쉬었는데도 피로감이 가시지 않거나 체중 변화가 이어진다면 단순한 컨디션 저하로만 넘기기 어려운데요.',
      '관련된 증상을 꼼꼼히 살피고 필요한 관리를 시작하는 것이 도움이 됩니다.',
      '일상에서 꾸준히 상태를 확인하고 올바른 습관을 유지하는 것이 바람직합니다.',
      '작은 변화라도 놓치지 말고 세심하게 점검해 보시길 권해드립니다.'
    ];
    while (paragraphs.length < 13) {
      paragraphs.push(genericParagraphs[paragraphs.length % genericParagraphs.length]);
    }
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
  
  result.push(paragraphs[0]);
  result.push(paragraphs[1]);
  result.push('사진1');
  
  result.push(paragraphs[2]);
  result.push(paragraphs[3]);
  result.push('사진2');
  
  if (options.useQuote) { result.push(q2_1); }
  result.push(paragraphs[4]);
  result.push(paragraphs[5]);
  result.push('사진3');
  
  result.push(paragraphs[6]);
  result.push('사진4');
  
  if (options.useQuote) { result.push(q2_2); }
  result.push(paragraphs[7]);
  result.push(paragraphs[8]);
  result.push('사진5');
  
  if (options.useQuote) { result.push(q2_3); }
  result.push(paragraphs[9]);
  result.push(paragraphs[10]);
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

function validateFinalBlogOutput(content: string, targetLength: number | undefined, useQuote: boolean): { isValid: boolean; issues: string[], photoCount: number, quote2Count: number } {
  const lines = content.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const chars = countCharsWithoutSpaces(content);
  const photoCount = lines.filter(l => l.match(/^사진\d+$/)).length;
  const quote2Count = lines.filter(l => l.startsWith('인용구2)')).length;
  
  const issues: string[] = [];

  if (targetLength && !isNaN(Number(targetLength))) {
    const minLength = Number(targetLength) * 0.7;
    if (chars < minLength) issues.push('length_too_short');
  } else {
    if (chars < 700) issues.push('length_too_short');
  }

  if (lines.length > 0 && (lines[0].startsWith('제목:') || lines[0].match(/^\[.*?\]/))) {
    issues.push('title_format_invalid');
  }

  if (lines.some(l => l === '마무리' || l.startsWith('소제목)'))) {
    issues.push('invalid_subtitle_marker');
  }

  const hasThumbnail = lines.some(l => l === '썸네일');
  const hasPhoto1 = lines.some(l => l === '사진1');
  const hasPhoto6 = lines.some(l => l === '사진6');
  const hasHiddenMap = lines.some(l => l === '<지도 및 의료법 히든>');
  const hasMap = lines.some(l => l === '<지도>');
  const hasHashtag = lines.some(l => l.startsWith('#'));

  if (!hasThumbnail) issues.push('thumbnail_missing');
  if (!hasPhoto1 || !hasPhoto6) issues.push('photo_missing');
  if (!hasHiddenMap) issues.push('map_hidden_missing');
  if (!hasMap) issues.push('map_missing');
  if (!hasHashtag) issues.push('hashtag_missing');

  if (useQuote) {
    const hasTopQuote = lines.slice(0, 3).some(l => l.startsWith('<인용구>'));
    if (!hasTopQuote) issues.push('top_quote_missing');
    if (quote2Count < 3) issues.push('quote2_missing');
  }

  if (content.includes('![') || content.includes('](') || content.includes('https://example.com') || content.includes('```')) {
    issues.push('markdown_formatting_leaked');
  }
  
  if (content.includes('<인용구2>') || content.includes('성서 내과')) {
    issues.push('format_normalization_failed');
  }

  const internalPhrases = ['시스템', '프롬프트', '학습글', '참고글', '성서내과 내원', '주제 필요성'];
  for (const phrase of internalPhrases) {
    if (content.toLowerCase().includes(phrase.toLowerCase())) {
      issues.push('internal_phrases');
      break;
    }
  }

  if (content.match(/에 대한 \./) || content.includes('식사가 살펴야 합니다') || content.includes('구분하는 것이 살펴야 합니다')) {
    issues.push('broken_sentences');
  }

  return { isValid: issues.length === 0, issues, photoCount, quote2Count };
}

const GLOBAL_FORBIDDEN_RULES = [
  '[금지어 및 대체어 지침]',
  '아래 단어는 의료법 위반이나 어색함을 유발하므로 절대 쓰지 말고 우측 권장 표현으로 문맥에 맞게 자연스럽게 치환하세요.',
  '- 전문가 -> 의료진, 담당 의료진',
  '- 전문적인 -> 세심한, 체계적인',
  '- 정확한, 정확하게 -> 꼼꼼한, 필요한',
  '- 추천드립니다 -> 권해드립니다, 살펴보는 것이 좋습니다',
  '- 상담을 받아보는 것이 좋습니다 -> 상태를 확인해 보는 것이 좋습니다',
  '- 의료 기관, 의료기관에서 제공하는 -> 본원, 내과, 진료 공간',
  '',
  '주의: "중요합니다", "필요합니다", "중요한 역할" 같은 일반 문장 어미는 기계적으로 치환하지 마세요. 단지 덜 쓰도록 자연스럽게 작성하세요.'
].join('\n');

const TITLE_RULES = [
  '[제목 작성 규칙]',
  '- 첫 줄은 오직 제목만 텍스트로 작성하세요.',
  '- 쉼표(,) 사용 절대 금지',
  '- 금지 제목 패턴: 어떻게 알아볼까, 징후와 관리 방법, 알아야 할 점, 총정리, 관리 방법, 정보, 살펴보아야 할 이유',
  '- 권장 제목 패턴 (블로그형 어미): 어떻게 구분해야 할까, 반복된다면 살펴야 하는 이유, 체중 변화가 이어진다면, 필요한 신호를 살펴야',
  '- 대표 키워드는 제목 앞쪽에 자연스럽게 배치'
].join('\n');

const INTRO_RULES = [
  '[도입부 및 문단 밀도 작성 규칙]',
  '- 금지 도입문: 갑상선 기능 이상에 대한 관심이 높아지고 있습니다, 많은 분들이 몸의 변화에 민감하게 반응하지만, 이번 글에서는, 현대인에게 자주 발생하는, 간과하기 쉬운 부분입니다, 다양한 증상이 나타날 수 있습니다, 이와 관련된 여러 증상에 대해 알아보겠습니다.',
  '- 권장 도입문: 계절, 피로, 체중 변화, 스트레스 등 현실적인 일상 상황에서 부드럽게 시작하세요.',
  '- 첫 문단부터 키워드를 억지로 반복하지 말고 자연스럽게 연결하세요.',
  '- 문단 밀도 강화: 한 문단은 되도록 2~3문장으로 구성하고, 단순 정보 나열이 아니라 "상황 설명과 이유"를 함께 작성하세요.',
  '- 반복 금지: 문장 끝에 "필요합니다", "중요합니다"를 2번 이상 반복하지 마세요.'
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
      '6. 마무리: 자연스럽게 내원 점검 권유'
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
    '아래 원고는 형식이 부족하거나 마크다운 문법이 노출되어 블로그에 업로드할 수 없습니다.',
    '지적된 문제를 수정하여 최종 블로그 업로드용 plain text 형식으로 재작성하세요.',
    '내용(팩트)은 새로 지어내지 말고 기존 흐름을 유지하되, 빠진 템플릿만 올바르게 추가하세요.',
    '',
    '[수정해야 할 문제 목록]',
    ...issues.map(i => '- ' + getIssueDescription(i)),
    '',
    '[필수 보강 형식 가이드]',
    '1. 마크다운 이미지 링크 절대 금지 (예: ![사진1](URL) 불가 -> 오직 "사진1" 텍스트만 출력)',
    '2. 제목 첫 줄 유지 (제목: 라벨 절대 금지)',
    useQuote ? '3. <인용구>제목 삽입 (반드시 첫 줄 제목 바로 아래 줄에 텍스트로만 추가할 것)' : '3. <인용구> 생략',
    '4. 썸네일 텍스트 삽입',
    '5. 본문에 사진1 ~ 사진6 텍스트 분산 배치',
    useQuote ? '6. "인용구2) 소제목" 형태 최소 3개 추가 (기존 소제목을 인용구2로 변환)' : '',
    '7. 마지막에 <지도 및 의료법 히든>, <지도>, 해시태그 텍스트 추가',
    '',
    GLOBAL_FORBIDDEN_RULES,
    '',
    '주의: 원고 plain text만 바로 출력하세요. 수정에 대한 안내말 등은 일절 금지.'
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
      '설명문, 분석문, JSON, 마크다운 코드블록, 내부 안내문 등은 일절 출력하지 말고, 오직 완성된 블로그 원고(plain text)만 출력한다.',
      '',
      TITLE_RULES,
      '',
      INTRO_RULES,
      '',
      getTopicStructure(inferredTopic),
      '',
      '[필수 출력 구조 템플릿]',
      '1. 첫 줄 (제목): 반드시 첫 줄에 제목만 텍스트로 작성',
      '2. 둘째 줄 (인용구):',
      useQuote ? '   - 반드시 <인용구>제목 형태로 텍스트 작성' : '   - 생략',
      '3. 다음 줄 (썸네일):',
      '   썸네일 (마크다운 이미지 링크 절대 금지, 오직 썸네일 단어만 출력)',
      '4. 도입부: 2~3문단 작성',
      '5. 중간 사진 자리 표시:',
      '   - 본문 문단 사이에 사진1 ~ 사진6 형태로 텍스트 단독 줄 배치 (마크다운 이미지 링크 절대 금지)',
      '   - 사진과 사진 사이에 1~2개 문단씩 부드럽게 설명 전개',
      '6. 본문 소제목:',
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
        '[제공된 원고 구조 요약 샘플]',
        styleProfile,
        '- 위 샘플들의 문단 밀도와 호흡을 새 주제에 맞게 재현하세요.'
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
    
    let validation = validateFinalBlogOutput(generatedContent, targetLength, useQuote);
    let warning = null;
    let isRepaired = false;

    if (!validation.isValid) {
      isRepaired = true;
      generatedContent = await repairGeneratedContent(generatedContent, validation.issues, openAiApiKey, useQuote, calculatedMaxOutputTokens);
    }

    // 최종 파이프라인
    let finalContent = generatedContent;
    finalContent = sanitizeMarkdownImagePlaceholders(finalContent);
    finalContent = removeLeakedPromptInstructions(finalContent);
    finalContent = normalizeQuoteMarkers(finalContent);
    finalContent = applySafeForbiddenPhraseReplacements(finalContent);
    finalContent = rebuildBlogTemplate(finalContent, { useQuote, topic: inferredTopic, keywords });
    finalContent = ensureKeywordDistribution(finalContent, { keywords });
    finalContent = normalizeKoreanCommas(finalContent);
    finalContent = normalizeLineSpacing(finalContent);
    
    const finalValidation = validateFinalBlogOutput(finalContent, targetLength, useQuote);

    if (!finalValidation.isValid) {
      // 최후의 보루 재가동
      finalContent = rebuildBlogTemplate(finalContent, { useQuote, topic: inferredTopic, keywords });
      finalContent = ensureKeywordDistribution(finalContent, { keywords });
      finalContent = normalizeLineSpacing(finalContent);
      warning = 'format_repaired';
    } else {
      warning = isRepaired ? 'format_repaired_by_ai' : null;
    }

    generatedContent = finalContent;

    console.log('[Generate Post Log] ' + [
      'hasTopQuote: ' + generatedContent.includes('<인용구>'),
      'quote2Count: ' + finalValidation.quote2Count,
      'photoCount: ' + finalValidation.photoCount,
      'hasThumbnail: ' + generatedContent.includes('썸네일'),
      'hasMap: ' + generatedContent.includes('<지도>'),
      'hasHashtag: ' + generatedContent.includes('#'),
      'repaired: ' + isRepaired,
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
