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
    '2. 문단 호흡: 약 ' + avgParagraphs + '개 문단 구성. 사진과 사진 사이에 1~2개 문단씩 배치.',
    '3. 도입/전개/마무리: ',
    '   - 현대인에게 자주 발생하는 같은 상투적 도입 금지. ',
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

function validateGeneratedContent(content: string, targetLength: number | undefined, useQuote: boolean): { isValid: boolean; reason?: string, photoCount: number, quote2Count: number } {
  const chars = countCharsWithoutSpaces(content);
  const photoCount = (content.match(/사진[0-9]+/g) || []).length;
  const quote2Count = (content.match(/인용구2\)/g) || []).length;

  if (targetLength && !isNaN(Number(targetLength))) {
    const minLength = Number(targetLength) * 0.7;
    if (chars < minLength) {
      return { isValid: false, reason: '생성 원고가 목표 분량의 70% 미만입니다. (공백 제외 ' + chars + '자)', photoCount, quote2Count };
    }
  } else {
    if (chars < 700) {
      return { isValid: false, reason: '생성 원고가 너무 짧습니다. (공백 제외 ' + chars + '자 / 최소 700자)', photoCount, quote2Count };
    }
  }

  const lines = content.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  
  if (lines.length > 0 && lines[0].startsWith('제목:')) {
    return { isValid: false, reason: '블로그 업로드용 형식이 아닙니다. 첫 줄이 "제목:"으로 시작합니다.', photoCount, quote2Count };
  }
  if (lines.length > 0 && lines[0].match(/^\[.*?\]/)) {
    return { isValid: false, reason: '블로그 업로드용 형식이 아닙니다. 첫 줄 제목이 대괄호([병원명] 등)로 시작합니다.', photoCount, quote2Count };
  }
  
  if (lines.some(l => l.replace(/인용구2\)/g, '').trim() === '마무리' || l === '마무리')) {
    return { isValid: false, reason: '블로그 업로드용 형식이 아닙니다. "마무리"라는 소제목이 감지되었습니다.', photoCount, quote2Count };
  }

  if (!content.includes('썸네일')) {
    return { isValid: false, reason: '블로그 업로드용 형식이 부족합니다. 썸네일 구성을 다시 생성해 주세요.', photoCount, quote2Count };
  }
  if (!content.includes('사진1')) {
    return { isValid: false, reason: '블로그 업로드용 형식이 부족합니다. 사진1 구성을 다시 생성해 주세요.', photoCount, quote2Count };
  }
  if (!content.includes('사진2')) {
    return { isValid: false, reason: '블로그 업로드용 형식이 부족합니다. 사진2 구성을 다시 생성해 주세요.', photoCount, quote2Count };
  }
  if (!content.includes('<지도>')) {
    return { isValid: false, reason: '블로그 업로드용 형식이 부족합니다. <지도> 구성을 다시 생성해 주세요.', photoCount, quote2Count };
  }
  if (!content.includes('#')) {
    return { isValid: false, reason: '블로그 업로드용 형식이 부족합니다. 해시태그 구성을 다시 생성해 주세요.', photoCount, quote2Count };
  }

  if (useQuote) {
    if (!content.includes('<인용구>')) {
      return { isValid: false, reason: 'useQuote=true 조건인데 <인용구>가 없습니다.', photoCount, quote2Count };
    }
    if (quote2Count < 2) {
      return { isValid: false, reason: 'useQuote=true 조건인데 인용구2) 소제목이 부족합니다. (' + quote2Count + '개)', photoCount, quote2Count };
    }
  }

  const forbiddenPhrases = [
    '시스템', '프롬프트', 'AI', '학습글', '참고글', '작성 중입니다',
    '핵심 키워드', '본문에서는 다음', 'mock', '생성된 초안'
  ];

  const lowerContent = content.toLowerCase();
  for (const phrase of forbiddenPhrases) {
    if (lowerContent.includes(phrase.toLowerCase())) {
      if (phrase === 'AI') {
        if (/\bAI\b/i.test(content)) {
          return { isValid: false, reason: '생성된 원고에 금지된 내부 표현("' + phrase + '")이 포함되었습니다.', photoCount, quote2Count };
        }
      } else {
        return { isValid: false, reason: '생성된 원고에 금지된 내부 표현("' + phrase + '")이 포함되었습니다.', photoCount, quote2Count };
      }
    }
  }

  return { isValid: true, photoCount, quote2Count };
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
      throw new Error('Authorization header is required');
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
      useQuote,
      extraPrompt,
      pattern,
      examplePosts
    } = payload;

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

    let systemPrompt = [
      '아래 원고는 블로그에 바로 붙여넣는 최종 원고다.',
      '설명문, 분석문, JSON, 마크다운 코드블록, 내부 안내문 등은 일절 출력하지 말고, 오직 완성된 블로그 원고만 출력한다.',
      '',
      '[필수 출력 구조 템플릿]',
      '1. 첫 줄 (제목): 반드시 첫 줄에 제목만 작성',
      '   - 제목: 이라는 라벨 사용 절대 금지',
      '   - [병원명] 형식의 대괄호 사용 절대 금지',
      '   - 알아야 할 점, 총정리, 정보, 가이드 금지',
      '   - 키워드를 제목 앞쪽에 자연스럽게 배치',
      '   - 예: 성서내과 갑상선 기능 이상 어떻게 구분해야 할까, 피로감이 반복된다면 살펴야 하는 이유',
      '',
      '2. 둘째 줄 (인용구):',
      useQuote ? '   - 반드시 <인용구> 제목 형태로 작성' : '   - 생략',
      '',
      '3. 다음 줄 (썸네일):',
      '   썸네일',
      '',
      '4. 도입부: 2~3문단 작성 (현대인에게 자주 발생하는 같은 상투적 문구 금지)',
      '',
      '5. 중간 사진 자리 표시 (본문 곳곳에 분산):',
      '   - 본문 문단 사이에 사진1, 사진2 ... 사진N 형태로 단독 줄에 배치',
      '   - 최소 사진1 ~ 사진6 까지 반드시 포함 (자연스럽다면 사진9까지 허용)',
      '   - 사진과 사진 사이에 1~2개 문단씩 부드럽게 설명 전개',
      '',
      '6. 본문 소제목:',
      '   - 마무리, 갑상선의 역할과 기능 같은 백과사전식 소제목 절대 금지',
      useQuote ? '   - 반드시 각 주요 소제목 앞에 인용구2) 소제목 형식 사용' : '   - 자연스러운 소제목 작성',
      '',
      '7. 원고 끝부분 (마무리 후):',
      '   <지도 및 의료법 히든>',
      '   ',
      '   <지도>',
      '   ',
      '   #키워드1 #키워드2'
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
        '[금칙어 처리 규칙]',
        '※ 금지 단어: ' + hospital.forbiddenWords,
        '- 위 단어는 결과물에 절대 나타나면 안 됩니다.',
        '- 마스킹(***), 별표, [금칙어] 표시 등은 절대 사용하지 마세요.',
        '- 자연스러운 다른 표현으로 치환하여 문맥이 이어지게 작성하세요.'
      ].join('\n') + '\n';
    }

    if (selectedExamples.length > 0) {
      systemPrompt += '\n' + [
        '[학습글 기반 작성 설계도]',
        styleProfile,
        '- 위 설계도의 구조를 새 주제에 맞게 재현하세요.'
      ].join('\n') + '\n';
    }

    systemPrompt += '\n' + [
      '[일반 톤앤매너 규칙]',
      '- 백과사전식 설명 금지. 이 기관은 필수적입니다, 건강상태를 체크해보세요 같은 딱딱한 톤 금지.',
      '- ~인데요., ~습니다. 중심으로 부드럽게 권유하고 설명하는 자연스러운 톤 유지.'
    ].join('\n') + '\n';

    if (writingTone) systemPrompt += '- 작성 톤앤매너: ' + writingTone + '\n';
    if (pattern) systemPrompt += '- 글 작성 패턴: ' + pattern + '\n';
    if (extraPrompt) systemPrompt += '- 추가 요청사항: ' + extraPrompt + '\n';

    const inferredTopic = inferTopicFromKeywords(topic, keywords, hospital.name);
    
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
      userContent += styleSamples;
    }

    const calculatedMaxOutputTokens = targetLength && !isNaN(Number(targetLength)) ? Math.max(1000, Number(targetLength) * 3) : 2500;

    const requestBody = {
      model: OPENAI_MODEL,
      instructions: systemPrompt,
      input: userContent,
      temperature: OPENAI_TEMPERATURE,
      max_output_tokens: calculatedMaxOutputTokens,
    };

    const openAiResponse = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + openAiApiKey,
      },
      body: JSON.stringify(requestBody),
    });

    if (!openAiResponse.ok) {
      const errorText = await openAiResponse.text();
      console.error('OpenAI API Error (Status):', openAiResponse.status);
      return new Response(JSON.stringify({ error: 'OpenAI API 오류: ' + openAiResponse.statusText }), {
        status: 502,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    const openAiData = await openAiResponse.json();
    let generatedContent = '';
    
    if (typeof openAiData.output_text === 'string') {
      generatedContent = openAiData.output_text;
    } else if (Array.isArray(openAiData.output)) {
      const msgItem = openAiData.output.find((item: any) => item.type === 'message');
      if (msgItem && Array.isArray(msgItem.content)) {
        const textContent = msgItem.content.find((c: any) => c.type === 'output_text' || c.text);
        if (textContent) {
          generatedContent = textContent.text || textContent.output_text;
        }
      }
    }

    if (!generatedContent) {
      return new Response(JSON.stringify({ error: 'OpenAI 응답에서 생성 본문을 찾지 못했습니다.' }), {
        status: 502,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    generatedContent = generatedContent.trim();
    
    const validation = validateGeneratedContent(generatedContent, targetLength, useQuote);
    
    console.log('[Generate Post Log] Selected: ' + selectedExamples.length + ', Corrected: ' + correctedCount + ', Photos: ' + validation.photoCount + ', Quote2: ' + validation.quote2Count + ', TargetLen: ' + (targetLength || 'N/A') + ', Chars: ' + countCharsWithoutSpaces(generatedContent));

    if (!validation.isValid) {
      console.log('- Validation Failed: ' + validation.reason);
      return new Response(JSON.stringify({ error: validation.reason }), {
        status: 502,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ generatedContent }), {
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });

  } catch (error: any) {
    console.error('Unexpected error in generate-post:', error.message || error);
    return new Response(JSON.stringify({ error: '서버 내부 오류가 발생했습니다.' }), {
      status: 500,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });
  }
});
