/// <reference path="../edge-runtime.d.ts" />

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPENAI_MODEL = 'gpt-4o-mini'; // Changed to a variable model name as requested (user used gpt-5.2-mini as example)
const OPENAI_API_URL = 'https://api.openai.com/v1/responses'; // User specifically requested this URL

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

[필수 규칙]
1. 블로그 본문만 반환하세요. (제목은 제외하고 본문 내용만 바로 시작하세요)
2. 절대 "AI", "프롬프트", "시스템", "학습글 참고", "작성 중입니다", "핵심 키워드", "본문에서는 다음 키워드를 중심으로", "생성된 초안", "mock" 같은 내부 표현이나 안내문을 넣지 마세요.
3. 금칙어는 마스킹 처리(***, [금칙어] 등)하지 말고, 문맥에 맞게 자연스럽게 대체하거나 문장을 재작성하세요. (금칙어를 변경했다는 안내 문구 절대 금지)
`;

    if (hospitalPrompt) systemPrompt += `\n[병원 전용 프롬프트]\n${hospitalPrompt}\n`;
    if (writingTone) systemPrompt += `\n[작성 톤앤매너]\n${writingTone}\n`;
    if (targetLength) systemPrompt += `\n[목표 글자 수]\n약 ${targetLength}자 내외로 작성하세요.\n`;
    if (useQuote) systemPrompt += `\n[소제목 인용구 처리]\n제목과 각 소제목 앞에 반드시 "인용구)"를 붙이세요.\n`;
    if (pattern) systemPrompt += `\n[글 작성 패턴]\n패턴: ${pattern}\n`;
    if (extraPrompt) systemPrompt += `\n[추가 요청사항]\n${extraPrompt}\n`;

    let userContent = `[병원 정보]\n이름: ${hospital.name}\n진료과목: ${hospital.specialty}\n`;
    const finalTopic = topic && topic.trim() !== '' ? topic : (keywords[0] || '');
    userContent += `\n[주제]\n${finalTopic}\n`;
    userContent += `\n[포함할 키워드]\n${keywords.join(', ')}\n`;

    if (examplePosts && examplePosts.length > 0) {
      const getSourceType = (post: any) => post.sourceType ?? post.source_type ?? 'original';
      const sortedExamples = [...examplePosts].sort((a, b) => {
        const aType = getSourceType(a);
        const bType = getSourceType(b);
        if (aType === 'corrected' && bType !== 'corrected') return -1;
        if (aType !== 'corrected' && bType === 'corrected') return 1;
        return 0;
      });
      userContent += `\n[작성 스타일 샘플]\n아래 글들은 출력하지 말고, 문장 길이와 단락 흐름만 반영하세요.\n`;
      sortedExamples.slice(0, 3).forEach((ex, idx) => {
        userContent += `--- 기존 글 ${idx + 1} ---\n${ex.content}\n\n`;
      });
    }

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
        temperature: 0.7,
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

    // Clean up content just in case
    generatedContent = generatedContent.trim();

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
