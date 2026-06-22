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

function buildStyleProfile(examples: any[]): string {
  if (examples.length === 0) return "분석할 학습글이 없습니다.";

  let totalHeadings = 0;
  let totalParagraphs = 0;
  let endingPatterns = new Set<string>();

  examples.forEach(ex => {
    const text = ex.content || '';
    // 간단한 분석
    const headings = text.split('\n').filter((l: string) => l.trim().match(/^[0-9]+[\.\)]|^\-|^[가-힣]+:/) || (l.length > 2 && l.length < 30 && !l.includes('다.')));
    totalHeadings += headings.length;
    
    const paragraphs = text.split(/\n\s*\n/).filter((p: string) => p.trim().length > 0);
    totalParagraphs += paragraphs.length;

    // 어미 추출 (단순화된 형태)
    const matches = text.match(/([가-힣]+(습니다|요|다|까))[\.\?\!]/g);
    if (matches) {
      matches.forEach((m: string) => {
        if (m.endsWith('습니다.')) endingPatterns.add('~습니다');
        if (m.endsWith('요.') || m.endsWith('요?')) endingPatterns.add('~해요/요');
        if (m.endsWith('다.')) endingPatterns.add('~이다/한다');
        if (m.endsWith('까?')) endingPatterns.add('~입니까?');
      });
    }
  });

  const avgHeadings = Math.max(1, Math.round(totalHeadings / examples.length));
  const avgParagraphs = Math.max(1, Math.round(totalParagraphs / examples.length));
  const endings = Array.from(endingPatterns).join(', ') || '~습니다, ~요';

  return `1. 전체 흐름: 약 ${avgParagraphs}개의 문단으로 구성되며, ${avgHeadings}개 내외의 소제목을 사용하여 내용 단락을 구분합니다.
2. 문체 및 어미: 주로 ${endings} 형태의 어미 패턴을 사용합니다.
3. 전개 방식: 병원의 특징이나 일반적인 의학 지식을 나열하기보다는, 학습글에 나타난 문장 호흡과 도입-본문-마무리 구성 방식을 모방하여 자연스럽게 전개합니다.
4. 도입 및 제목: 학습글의 제목 길이와 뉘앙스를 참고하고, 도입부에서 시선을 끄는 방식을 구조적으로 따릅니다.`;
}

function buildStyleSamples(examples: any[]): string {
  if (examples.length === 0) return "";
  
  let sampleText = `\n[문체 및 구조 참고용 원문 샘플]\n아래 샘플들의 "구조, 문장 호흡, 제목 방식, 소제목 배치, 마무리 흐름"을 모방하세요.\n(※ 주의: 샘플의 내용/팩트를 절대 그대로 복제하거나 베끼지 마세요. 새로 주어지는 주제와 키워드에 맞게 창작하되 '형식과 스타일'만 반영해야 합니다.)\n\n`;
  
  const getSourceType = (post: any) => post.sourceType ?? post.source_type ?? 'original';

  examples.forEach((ex, idx) => {
    const type = getSourceType(ex);
    // 긴 글 자르기 (앞에서 1000자 정도만)
    const contentPreview = ex.content ? (ex.content.length > 1000 ? ex.content.substring(0, 1000) + '\n...[이하 생략]' : ex.content) : '';
    
    sampleText += `[문체 샘플 ${idx + 1} - ${type}]\n`;
    if (ex.title) sampleText += `제목: ${ex.title}\n`;
    if (ex.styleMemo || ex.style_memo) sampleText += `스타일 메모: ${ex.styleMemo || ex.style_memo}\n`;
    sampleText += `본문 일부:\n${contentPreview}\n\n`;
  });

  return sampleText;
}

function validateGeneratedContent(content: string, targetLength: number | undefined): { isValid: boolean; reason?: string } {
  const chars = countCharsWithoutSpaces(content);
  
  if (targetLength && !isNaN(Number(targetLength))) {
    const minLength = Number(targetLength) * 0.7;
    if (chars < minLength) {
      return { isValid: false, reason: `생성 원고가 목표 분량의 70% 미만입니다. (공백 제외 ${chars}자)` };
    }
  } else {
    if (chars < 700) {
      return { isValid: false, reason: `생성 원고가 너무 짧습니다. (공백 제외 ${chars}자 / 최소 700자)` };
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
          return { isValid: false, reason: `생성된 원고에 금지된 내부 표현("${phrase}")이 포함되었습니다.` };
        }
      } else {
        return { isValid: false, reason: `생성된 원고에 금지된 내부 표현("${phrase}")이 포함되었습니다.` };
      }
    }
  }

  return { isValid: true };
}

// --- Main Handler ---

serve(async (req: Request) => {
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

    // --- Prepare Example Posts ---
    const { selected: selectedExamples, correctedCount } = selectStyleExamples(examplePosts || []);
    const styleProfile = buildStyleProfile(selectedExamples);
    const styleSamples = buildStyleSamples(selectedExamples);

    // --- Construct Prompts (우선순위 준수) ---
    // 1. 최우선 규칙: 병원 프롬프트
    let systemPrompt = `아래 원고는 블로그에 바로 붙여넣는 최종 원고다.\n내부 설명 없이 원고만 출력한다.\n`;
    
    if (hospitalPrompt) {
      systemPrompt += `\n[최우선 병원별 작성 규칙]\n※ 이 규칙은 다른 일반 작성 규칙보다 무조건 우선합니다.\n${hospitalPrompt}\n`;
    }

    // 2. 금칙어
    if (hospital.forbiddenWords) {
      systemPrompt += `\n[금칙어 처리 규칙]\n※ 금지 단어: ${hospital.forbiddenWords}\n`;
      systemPrompt += `- 위 단어는 결과물에 절대 나타나면 안 됩니다.\n`;
      systemPrompt += `- 마스킹(***), 별표, [금칙어] 표시 등은 절대 사용하지 마세요.\n`;
      systemPrompt += `- 자연스러운 다른 표현으로 치환하여 문맥이 이어지게 작성하세요.\n`;
    }

    // 3. 학습글 스타일 설계도
    if (selectedExamples.length > 0) {
      systemPrompt += `\n[학습글 기반 작성 설계도]\n${styleProfile}\n`;
      systemPrompt += `- 위 설계도는 단순 참고용이 아니며, 실제 출력되는 원고의 구조를 결정하는 기준입니다.\n`;
    }

    // 4. 일반 작성 규칙 (지시 강화)
    systemPrompt += `\n[일반 작성 규칙]
- 일반적인 병원 안내문처럼 쓰지 않는다.
- "오늘은", "알아보겠습니다", "도움이 되셨길 바랍니다" 같은 상투문을 쓰지 않는다.
- 제목부터 시작한다.
`;

    if (useQuote) {
      systemPrompt += `- 제목과 각 소제목 앞에 정확히 "인용구)"를 붙인다.\n`;
    } else {
      systemPrompt += `- 제목과 각 소제목 앞에 인용구 표기를 쓰지 않는다.\n`;
    }

    if (writingTone) systemPrompt += `- 작성 톤앤매너: ${writingTone}\n`;
    if (pattern) systemPrompt += `- 글 작성 패턴: ${pattern}\n`;
    if (extraPrompt) systemPrompt += `- 추가 요청사항: ${extraPrompt}\n`;

    // --- User Input ---
    let userContent = `[병원 기본 정보]\n이름: ${hospital.name}\n진료과목: ${hospital.specialty}\n`;
    const finalTopic = topic && topic.trim() !== '' ? topic : (keywords[0] || '');
    userContent += `\n[주제]\n${finalTopic}\n`;
    
    let keywordInstructions = `\n[포함할 키워드]\n${keywords.join(', ')}\n`;
    if (targetLength && !isNaN(Number(targetLength))) {
      keywordInstructions += `[목표 글자 수] 약 ${targetLength}자 내외\n`;
    }
    keywordInstructions += `(위 키워드들을 별도 목록으로 나열하지 말고, 본문 문장과 소제목 안에 자연스럽게 삽입하세요.)\n`;
    userContent += keywordInstructions;

    // 추가 샘플 원문
    if (selectedExamples.length > 0) {
      userContent += styleSamples;
    }

    const calculatedMaxOutputTokens = targetLength && !isNaN(Number(targetLength)) ? Math.max(1000, Number(targetLength) * 3) : 2500;

    // --- OpenAI API Call ---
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
        'Authorization': `Bearer ${openAiApiKey}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!openAiResponse.ok) {
      const errorText = await openAiResponse.text();
      console.error('OpenAI API Error (Status):', openAiResponse.status);
      return new Response(JSON.stringify({ error: `OpenAI API 오류: ${openAiResponse.statusText}` }), {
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
    
    // --- Validation ---
    const validation = validateGeneratedContent(generatedContent, targetLength);
    
    console.log(`[Generate Post Log] Selected Examples: ${selectedExamples.length}, Corrected Examples: ${correctedCount}, Target Length: ${targetLength || 'N/A'}, Generated Chars (No Spaces): ${countCharsWithoutSpaces(generatedContent)}`);

    if (!validation.isValid) {
      console.log(`[Generate Post Blocked] Reason: ${validation.reason}`);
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
