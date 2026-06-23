export interface Hospital {
  id: string;
  name: string;
  specialty: string;
  doctorName?: string;
  doctorNames?: string[];
  treatments: string;
  fixedRules: string;
  hospitalPrompt?: string;
  forbiddenWords: string;
  createdAt: string;
  updatedAt: string;
  location?: string;
  phone?: string;
  hours?: string;
  memo?: string;
}

export interface ExamplePost {
  id: string;
  hospitalId: string;
  title: string;
  content: string;
  sourceType: 'original' | 'corrected';
  styleMemo?: string;
  createdAt: string;
}

export interface PromptTemplate {
  id: string;
  name: string;
  description: string;
  content: string;
  category: 'common' | 'hospital' | 'pattern' | 'style';
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Topic {
  id: string;
  hospitalId: string;
  title: string;
  mainKeyword: string;
  subKeywords: string;
  memo: string;
  status: 'ready' | 'used';
  createdAt: string;
}

export interface GeneratedPost {
  id: string;
  hospitalId: string;
  promptTemplateId?: string;
  topic?: string;
  pattern: 'info' | 'doctor';
  keywords: string[];
  targetLength?: string | number;
  writingTone?: string;
  useQuote?: boolean;
  extraPrompt?: string;
  generatedContent: string;
  editedContent: string;
  charCountGenerated: number;
  charCountEdited: number;
  version: number;
  status: 'draft' | 'edited' | 'learned' | 'published';
  statusWritten: boolean;
  statusReviewed: boolean;
  statusPublished: boolean;
  publishMemo: string;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationInput {
  hospitalId: string;
  pattern: 'info' | 'doctor';
  keywords: string[];
  topic?: string;
  targetLength?: string | number;
  promptTemplateId?: string;
  writingTone?: string;
  useQuote?: boolean;
  extraPrompt?: string;
  imageCount?: number | null;
}
