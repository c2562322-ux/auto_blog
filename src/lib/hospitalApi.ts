import { supabase, checkSupabaseConfigured } from './supabase';
import type { Hospital } from '../types';

// Map from DB (snake_case) to Frontend (camelCase)
export function mapHospitalFromDb(row: any): Hospital {
  return {
    id: row.id,
    name: row.name,
    specialty: row.specialty,
    doctorNames: row.doctor_names || [],
    doctorName: row.doctor_names && row.doctor_names.length > 0 ? row.doctor_names[0] : '',
    treatments: row.treatments || '',
    fixedRules: row.fixed_rules || '',
    forbiddenWords: row.forbidden_words || '',
    hospitalPrompt: row.hospital_prompt || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Map from Frontend (camelCase) to DB (snake_case)
export function mapHospitalToDb(input: Partial<Hospital>): any {
  const dbData: any = {};
  
  if (input.name !== undefined) dbData.name = input.name;
  if (input.specialty !== undefined) dbData.specialty = input.specialty;
  if (input.doctorNames !== undefined) dbData.doctor_names = input.doctorNames;
  if (input.treatments !== undefined) dbData.treatments = input.treatments;
  if (input.fixedRules !== undefined) dbData.fixed_rules = input.fixedRules;
  if (input.forbiddenWords !== undefined) dbData.forbidden_words = input.forbiddenWords;
  if (input.hospitalPrompt !== undefined) dbData.hospital_prompt = input.hospitalPrompt;
  
  return dbData;
}

export async function getHospitals(): Promise<Hospital[]> {
  if (!checkSupabaseConfigured()) {
    throw new Error('Supabase가 설정되지 않았습니다.');
  }

  const { data, error } = await supabase
    .from('hospitals')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || '병원 목록을 불러오는 중 오류가 발생했습니다.');
  }

  return (data || []).map(mapHospitalFromDb);
}

export async function createHospital(input: Omit<Hospital, 'id' | 'createdAt' | 'updatedAt'>): Promise<Hospital> {
  if (!checkSupabaseConfigured()) {
    throw new Error('Supabase가 설정되지 않았습니다.');
  }

  const dbData = mapHospitalToDb(input);
  
  const { data, error } = await supabase
    .from('hospitals')
    .insert([dbData])
    .select()
    .single();

  if (error) {
    throw new Error(error.message || '병원 등록 중 오류가 발생했습니다.');
  }

  return mapHospitalFromDb(data);
}

export async function updateHospital(id: string, input: Partial<Hospital>): Promise<Hospital> {
  if (!checkSupabaseConfigured()) {
    throw new Error('Supabase가 설정되지 않았습니다.');
  }

  const dbData = mapHospitalToDb(input);
  
  const { data, error } = await supabase
    .from('hospitals')
    .update(dbData)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw new Error(error.message || '병원 정보 수정 중 오류가 발생했습니다.');
  }

  return mapHospitalFromDb(data);
}

export async function deleteHospital(id: string): Promise<void> {
  if (!checkSupabaseConfigured()) {
    throw new Error('Supabase가 설정되지 않았습니다.');
  }

  const { error } = await supabase
    .from('hospitals')
    .delete()
    .eq('id', id);

  if (error) {
    throw new Error(error.message || '병원 삭제 중 오류가 발생했습니다.');
  }
}
