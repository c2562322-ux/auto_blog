/// <reference path="../edge-runtime.d.ts" />

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPENAI_MODEL = 'gpt-4o-mini'; // Changed to a variable model name as requested (user used gpt-5.2-mini as example)
const OPENAI_API_URL = 'https://api.openai.com/v1/responses'; // User specifically requested this URL
const OPENAI_TEMPERATURE = 0.7; // 상수로 분리하여 문제 시 쉽게 제거 가능하도록 함

const corsHeadersDefault = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req: Request) => {
  // 1. Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeadersDefault });
  }

  // 2. Allow POST only
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });
  }

  try {
    // 3. Authorization header validation
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('Authorization header is required');
    }

    // 4. Supabase JWT validation & role check
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: { headers: { Authorization: authHeader } },
      }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized user' }), {
        status: 401,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    // 5. Admin role check from profiles
    const { data: profile, error: profileError } = await supabaseClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profileError || profile?.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Forbidden. Admin role required.' }), {
        status: 403,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    // 6. Payload validation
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
      return new Response(JSON.stringify({ error: 'Missing required fields (hospital, keywords)' }), {
        status: 400,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    // 7. OpenAI API Key check
    const openAiApiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openAiApiKey) {
      return new Response(JSON.stringify({ error: 'OPENAI_API_KEY is not set in Edge Function secrets' }), {
        status: 500,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    // 8. Construct System & User Prompt
    let systemPrompt = `당신은 병원 블로그 원고를 작성하는 카피라이터입니다.
아래의 규칙을 엄격하게 준수하여 작성해주세요.

[출력 형식 규칙]
1. 일반적인 Plain Text 블로그 원고 형태로만 반환하세요.
2. 마크다운 코드블록(\`\`\`), JSON, 설명문, 내부 검토 문구 등은 절대 출력하지 마세요.
3. 결과물은 반드시 아래 구조를 포함하여 처음부터 끝까지 자연스럽게 이어지게 작성하세요.
   - 제목
   - 도입부
   - 소제목 및 본문 문단
   - 마무리 문단
4. 절대 "AI", "프롬프트", "시스템", "학습글", "참고글", "작성 중입니다", "생성된 초안", "mock" 등의 내부 안내문을 넣지 마세요.

[문장 생성 금지 규칙]
아래와 같은 상투적이고 기계적인 일반 안내문구는 절대 사용하지 마세요:
- "OO에서 알려드리는 유용한 의학 정보입니다."
- "많은 분들이 찾아보시는 OO에 대해 정리했습니다."
- "본문에서는 다음 키워드를 중심으로 다룹니다."
- "오늘은 OO에 대해 알아보겠습니다."
- "도움이 되셨길 바랍니다."
- "궁금하다면 문의하세요."
- "정확한 진단이 필요합니다."
- "전문적인 치료가 필요합니다."
- "핵심 키워드는 OO입니다." (키워드는 문장과 제목에 자연스럽게 녹이세요)
`;

    if (hospitalPrompt) {
      systemPrompt += `\n[최우선 병원별 작성 규칙]\n※ 이 규칙은 다른 일반 작성 규칙보다 무조건 우선합니다.\n${hospitalPrompt}\n`;
    }

    if (hospital.forbiddenWords) {
      systemPrompt += `\n[금칙어 처리 규칙]\n※ 금지 단어: ${hospital.forbiddenWords}\n`;
      systemPrompt += `- 위 단어는 결과물에 절대 나타나면 안 됩니다.\n`;
      systemPrompt += `- 마스킹(***), 별표, [금칙어] 표시, 금칙어를 변경했다는 안내 문구 등은 절대 사용하지 마세요.\n`;
      systemPrompt += `- 금칙어는 다른 자연스러운 표현(예: 병원→의료기관/본원, 전문→세심한/체계적인, 확실→꼼꼼히, 완치→꾸준한 호전 등)으로 자연스럽게 문맥을 바꾸어 작성하세요.\n`;
    }

    if (writingTone) systemPrompt += `\n[작성 톤앤매너]\n${writingTone}\n`;
    if (targetLength) systemPrompt += `\n[목표 분량]\n글자 수 목표: 약 ${targetLength}자 내외\n`;
    
    if (useQuote) {
      systemPrompt += `\n[소제목 인용구 처리]\n제목과 각 소제목 앞에 정확히 "인용구)"를 붙이세요. 별도 설명은 쓰지 마세요.\n`;
    } else {
      systemPrompt += `\n[소제목 인용구 처리]\n제목과 각 소제목 앞에 "인용구)"를 비롯해 큰따옴표, 괄호, 임의 표시기호 등을 일절 붙이지 마세요.\n`;
    }

    if (pattern) systemPrompt += `\n[글 작성 패턴]\n패턴: ${pattern}\n`;
    if (extraPrompt) systemPrompt += `\n[추가 요청사항]\n${extraPrompt}\n`;

    let userContent = `[병원 기본 정보]\n이름: ${hospital.name}\n진료과목: ${hospital.specialty}\n`;
    const finalTopic = topic && topic.trim() !== '' ? topic : (keywords[0] || '');
    userContent += `\n[주제]\n${finalTopic}\n`;
    userContent += `\n[포함할 키워드]\n${keywords.join(', ')}\n(위 키워드들을 별도 목록으로 나열하지 말고, 본문 문장과 소제목 안에 자연스럽게 녹여 쓰세요.)\n`;

    if (examplePosts && examplePosts.length > 0) {
      const getSourceType = (post: any) => post.sourceType ?? post.source_type ?? 'original';
      const sortedExamples = [...examplePosts].sort((a, b) => {
        const aType = getSourceType(a);
        const bType = getSourceType(b);
        if (aType === 'corrected' && bType !== 'corrected') return -1;
        if (aType !== 'corrected' && bType === 'corrected') return 1;
        return 0;
      });
      userContent += `\n[작성 구조 샘플]\n아래 글들은 단순 참고용이 아니라 "구조와 문체"를 따라가야 하는 핵심 샘플입니다.\n`;
      userContent += `- 샘플 글의 제목 방식, 도입 방식, 소제목 배치, 문단 길이, 마무리 흐름을 최대한 따라가세요.\n`;
      userContent += `- 샘플의 내용(내용적 팩트)을 복사하지 말고, 주어진 주제에 맞게 내용을 창작하되 껍데기(구조/문체)만 반영하세요.\n`;
      userContent += `- 이 샘플을 참고했다는 말은 절대 결과물에 출력하지 마세요.\n\n`;
      
      sortedExamples.slice(0, 3).forEach((ex, idx) => {
        userContent += `--- 샘플 ${idx + 1} ---\n`;
        if (ex.title) userContent += `제목: ${ex.title}\n`;
        if (ex.styleMemo || ex.style_memo) userContent += `문체/구조 메모: ${ex.styleMemo || ex.style_memo}\n`;
        userContent += `본문:\n${ex.content}\n\n`;
      });
    }

    // 목표 글자 수가 있다면 max_output_tokens를 넉넉히 설정 (한글은 보통 1글자=1~2토큰, 넉넉히 글자수*3)
    const calculatedMaxOutputTokens = targetLength && !isNaN(Number(targetLength)) ? Math.max(1000, Number(targetLength) * 3) : 2500;

    // 9. OpenAI API Call
    const openAiResponse = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${openAiApiKey}`,
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        instructions: systemPrompt,
        input: userContent,
        temperature: OPENAI_TEMPERATURE,
        max_output_tokens: calculatedMaxOutputTokens,
      }),
    });

    if (!openAiResponse.ok) {
      const errorText = await openAiResponse.text();
      console.error('OpenAI API Error:', errorText);
      return new Response(JSON.stringify({ error: `OpenAI API 오류: ${openAiResponse.statusText}` }), {
        status: 502,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    const openAiData = await openAiResponse.json();
    
    // Parse response with robust extractor for Responses API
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
      console.error('Failed to parse content from OpenAI response:', openAiData);
      return new Response(JSON.stringify({ error: 'OpenAI 응답에서 생성 본문을 찾지 못했습니다.' }), {
        status: 502,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    // Clean up content
    generatedContent = generatedContent.trim();
    
    // 10. Post-processing
    const forbiddenPhrases = [
      '시스템', '프롬프트', '작성 중입니다', '핵심 키워드', 
      '본문에서는 다음', 'mock', '참고글', '학습글',
      '다음 키워드를 중심', 'AI'
    ];
    
    let hasCriticalPhrase = false;
    let matchedPhrase = '';
    const lowerContent = generatedContent.toLowerCase();
    
    for (const phrase of forbiddenPhrases) {
      if (lowerContent.includes(phrase.toLowerCase())) {
        // AI가 단독 단어로 쓰였는지 엄격하게 볼 수도 있지만 일단 포함 여부로 체크
        // "AI" 같은 짧은 단어는 영단어 포함 가능성이 있으므로 정규식으로 단독 단어인지 확인
        if (phrase === 'AI') {
          if (/\bAI\b/i.test(generatedContent)) {
            hasCriticalPhrase = true;
            matchedPhrase = phrase;
            break;
          }
        } else {
          hasCriticalPhrase = true;
          matchedPhrase = phrase;
          break;
        }
      }
    }

    if (hasCriticalPhrase) {
      console.error('Post-processing blocked content containing forbidden internal phrase:', matchedPhrase);
      return new Response(JSON.stringify({ error: `생성된 원고에 금지된 내부 표현("${matchedPhrase}")이 포함되어 차단되었습니다. 다시 시도해주세요.` }), {
        status: 502,
        headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
      });
    }

    // 10. Return strictly generatedContent JSON
    return new Response(JSON.stringify({ generatedContent }), {
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });

  } catch (error: any) {
    console.error('Unexpected error:', error);
    return new Response(JSON.stringify({ error: '서버 내부 오류가 발생했습니다.' }), {
      status: 500,
      headers: { ...corsHeadersDefault, 'Content-Type': 'application/json' },
    });
  }
})
