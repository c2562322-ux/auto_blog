export interface Hospital {
  id: string;
  name: string;
  specialty: string;
  location: string;
  phone: string;
  hours: string;
  doctorName: string;
  memo: string;
  fixedRules: string;
  forbiddenWords: string;
  createdAt: string;
}

export interface ExamplePost {
  id: string;
  hospitalId: string;
  title: string;
  content: string;
  createdAt: string;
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
  topicId?: string;
  topic: string;
  pattern: 'info' | 'doctor';
  length: 'short' | 'medium' | 'long';
  seoKeywords: string;
  content: string;
  charCount: number;
  statusWritten: boolean;
  statusReviewed: boolean;
  statusPublished: boolean;
  publishMemo: string;
  createdAt: string;
}
