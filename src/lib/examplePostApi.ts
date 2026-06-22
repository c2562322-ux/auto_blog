import { supabase } from './supabase';
import type { ExamplePost } from '../types';

export const mapExamplePostFromDb = (row: any): ExamplePost => ({
  id: row.id,
  hospitalId: row.hospital_id,
  title: row.title,
  content: row.content,
  sourceType: row.source_type,
  styleMemo: row.style_memo,
  createdAt: row.created_at,
});

export const mapExamplePostToDb = (input: Partial<ExamplePost>): any => {
  const data: any = {};
  if (input.hospitalId !== undefined) data.hospital_id = input.hospitalId;
  if (input.title !== undefined) data.title = input.title;
  if (input.content !== undefined) data.content = input.content;
  if (input.sourceType !== undefined) data.source_type = input.sourceType;
  if (input.styleMemo !== undefined) data.style_memo = input.styleMemo;
  return data;
};

export async function getExamplePosts(hospitalId?: string): Promise<ExamplePost[]> {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }

  let query = supabase
    .from('example_posts')
    .select('*')
    .order('created_at', { ascending: false });

  if (hospitalId) {
    query = query.eq('hospital_id', hospitalId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`학습 글 조회 실패: ${error.message}`);
  }

  return (data || []).map(mapExamplePostFromDb);
}

export async function createExamplePost(input: ExamplePost): Promise<ExamplePost> {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }

  // 4. UUID Validation
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!input.hospitalId || !uuidRegex.test(input.hospitalId)) {
    throw new Error(`유효하지 않은 병원 ID(UUID 형식 아님)입니다. (hospitalId: ${input.hospitalId})`);
  }

  const dbInput = {
    hospital_id: input.hospitalId,
    title: input.title,
    content: input.content,
    source_type: input.sourceType,
    style_memo: input.styleMemo || null,
  };

  const { data, error } = await supabase
    .from('example_posts')
    .insert(dbInput)
    .select()
    .single();

  if (error) {
    console.error('createExamplePost failed:', {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
      payload: dbInput,
    });
    throw new Error(`학습 글 생성 실패: ${error.message} (코드: ${error.code})`);
  }

  return mapExamplePostFromDb(data);
}

export async function updateExamplePost(id: string, input: Partial<ExamplePost>): Promise<ExamplePost> {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }

  const dbInput = mapExamplePostToDb(input);
  delete dbInput.id;
  delete dbInput.created_at;

  const { data, error } = await supabase
    .from('example_posts')
    .update(dbInput)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('updateExamplePost failed:', {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
      payload: dbInput,
    });
    throw new Error(`학습 글 수정 실패: ${error.message}`);
  }

  return mapExamplePostFromDb(data);
}

export async function deleteExamplePost(id: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }

  const { error } = await supabase
    .from('example_posts')
    .delete()
    .eq('id', id);

  if (error) {
    throw new Error(`학습 글 삭제 실패: ${error.message}`);
  }
}
