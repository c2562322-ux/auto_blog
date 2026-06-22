import { supabase } from './supabase';
import type { GeneratedPost } from '../types';

export function mapGeneratedPostFromDb(row: any): GeneratedPost {
  return {
    id: row.id,
    hospitalId: row.hospital_id,
    promptTemplateId: row.prompt_template_id || '', // fallback
    topic: row.topic || '',
    pattern: row.pattern || 'info',
    keywords: row.keywords || [],
    targetLength: row.target_length || '',
    writingTone: row.writing_tone || '',
    useQuote: row.use_quote || false,
    extraPrompt: row.extra_prompt || '',
    generatedContent: row.generated_content || '',
    editedContent: row.edited_content || '',
    charCountGenerated: row.char_count_generated || 0,
    charCountEdited: row.char_count_edited || 0,
    version: row.version || 1,
    status: row.status || 'draft',
    statusWritten: row.status_written || false,
    statusReviewed: row.status_reviewed || false,
    statusPublished: row.status_published || false,
    publishMemo: row.publish_memo || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toNullableInteger(value: unknown, fieldName: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldName} 항목은 올바른 숫자로 입력해야 합니다.`);
  }
  return num;
}

export function mapGeneratedPostToDb(input: Partial<GeneratedPost>): any {
  const payload: any = {};
  
  // 프론트 필드는 제외하고, 매핑된 snake_case 필드만 payload에 포함
  if (input.hospitalId !== undefined) payload.hospital_id = input.hospitalId;
  if (input.topic !== undefined) payload.topic = input.topic;
  if (input.pattern !== undefined) payload.pattern = input.pattern;
  if (input.keywords !== undefined) payload.keywords = input.keywords;
  if (input.targetLength !== undefined) {
    payload.target_length = toNullableInteger(input.targetLength, '글자 수');
  }
  if (input.writingTone !== undefined) payload.writing_tone = input.writingTone;
  if (input.useQuote !== undefined) payload.use_quote = !!input.useQuote;
  if (input.extraPrompt !== undefined) payload.extra_prompt = input.extraPrompt;
  if (input.generatedContent !== undefined) payload.generated_content = input.generatedContent;
  if (input.editedContent !== undefined) payload.edited_content = input.editedContent;
  
  if (input.charCountGenerated !== undefined) {
    let num = toNullableInteger(input.charCountGenerated, '생성글 글자 수');
    if (num === null && input.generatedContent) {
      num = input.generatedContent.replace(/\s+/g, '').length;
    }
    payload.char_count_generated = num || 0;
  }
  
  if (input.charCountEdited !== undefined) {
    let num = toNullableInteger(input.charCountEdited, '수정본 글자 수');
    if (num === null && input.editedContent) {
      num = input.editedContent.replace(/\s+/g, '').length;
    }
    payload.char_count_edited = num || 0;
  }
  
  if (input.version !== undefined) {
    let num = toNullableInteger(input.version, '버전');
    payload.version = num === null ? 1 : num;
  }
  
  if (input.status !== undefined) payload.status = input.status;
  if (input.statusWritten !== undefined) payload.status_written = !!input.statusWritten;
  if (input.statusReviewed !== undefined) payload.status_reviewed = !!input.statusReviewed;
  if (input.statusPublished !== undefined) payload.status_published = !!input.statusPublished;
  if (input.publishMemo !== undefined) payload.publish_memo = input.publishMemo;
  
  return payload;
}

function handleError(operation: string, error: any, payloadOrId?: any) {
  console.error(`[generatedPostApi] ${operation} failed:`, {
    message: error.message,
    code: error.code,
    details: error.details,
    hint: error.hint,
    payloadOrId
  });
  throw new Error(`생성 원고 데이터를 ${operation === 'fetch' ? '불러오지' : operation === 'create' ? '생성하지' : operation === 'update' ? '수정하지' : '삭제하지'} 못했습니다.`);
}

const isValidUUID = (id: string) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
};

export async function getGeneratedPosts(hospitalId?: string): Promise<GeneratedPost[]> {
  if (!supabase) throw new Error('Supabase client is not initialized');
  
  try {
    let query = supabase.from('generated_posts').select('*').order('updated_at', { ascending: false });
    
    if (hospitalId) {
      if (!isValidUUID(hospitalId)) return []; // uuid 아니면 어차피 Supabase에서 에러
      query = query.eq('hospital_id', hospitalId);
    }
    
    const { data, error } = await query;
    if (error) throw error;
    
    return (data || []).map(mapGeneratedPostFromDb);
  } catch (error: any) {
    handleError('fetch', error);
    return []; // fallback for typescript, though handleError throws
  }
}

export async function createGeneratedPost(input: Partial<GeneratedPost>): Promise<GeneratedPost> {
  if (!supabase) throw new Error('Supabase client is not initialized');
  
  if (!input.hospitalId || !isValidUUID(input.hospitalId)) {
    throw new Error('올바르지 않은 병원 ID입니다. (Supabase 연결 불가)');
  }
  
  const payload = mapGeneratedPostToDb(input);
  
  try {
    const { data, error } = await supabase
      .from('generated_posts')
      .insert([payload])
      .select()
      .single();
      
    if (error) throw error;
    return mapGeneratedPostFromDb(data);
  } catch (error: any) {
    handleError('create', error, payload);
    throw error;
  }
}

export async function updateGeneratedPost(id: string, input: Partial<GeneratedPost>): Promise<GeneratedPost> {
  if (!supabase) throw new Error('Supabase client is not initialized');
  
  if (!isValidUUID(id)) {
    throw new Error('올바르지 않은 원고 ID입니다. (Supabase 연동 오류)');
  }

  const payload = mapGeneratedPostToDb(input);
  
  try {
    const { data, error } = await supabase
      .from('generated_posts')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
      
    if (error) throw error;
    return mapGeneratedPostFromDb(data);
  } catch (error: any) {
    handleError('update', error, { id, payload });
    throw error;
  }
}

export async function deleteGeneratedPost(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase client is not initialized');
  
  if (!isValidUUID(id)) {
    throw new Error('올바르지 않은 원고 ID입니다. (Supabase 연동 오류)');
  }

  try {
    const { error } = await supabase
      .from('generated_posts')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
  } catch (error: any) {
    handleError('delete', error, id);
    throw error;
  }
}
