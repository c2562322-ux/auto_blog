import type { Hospital, ExamplePost, Topic, GeneratedPost, PromptTemplate } from '../types';

const STORAGE_KEYS = {
  HOSPITALS: 'auto_blog_hospitals',
  EXAMPLE_POSTS: 'auto_blog_example_posts',
  PROMPT_TEMPLATES: 'auto_blog_prompt_templates',
  TOPICS: 'auto_blog_topics',
  GENERATED_POSTS: 'auto_blog_generated_posts',
};

// MVP 초기 구동 시 사용할 샘플 병원 데이터
const INITIAL_HOSPITALS: Hospital[] = [
  {
    id: 'h_1',
    name: '다나연합내과',
    specialty: '내과',
    doctorNames: ['김다나'],
    treatments: '고혈압, 당뇨병, 고지혈증 등 만성질환 관리\n위/대장 내시경 검사\n수액 치료',
    fixedRules: '반드시 원장 직접 진료 강조할 것. 넓은 주차장 완비 안내 필수.',
    hospitalPrompt: '당신은 10년 차 이상의 전문 의료 마케터이자 현직 전문의입니다. 내과 질환에 대한 전문성을 갖추고 있으면서도 환자들이 이해하기 쉬운 용어를 사용하여 신뢰감을 주는 블로그 포스팅을 작성해주세요. 과도한 광고성 표현은 배제하고, 증상에 대한 객관적인 정보와 우리 병원의 세심한 진료 시스템을 연결하세요.',
    forbiddenWords: '완치, 100% 보장, 무조건',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'h_2',
    name: '센트럴안과',
    specialty: '안과',
    doctorNames: ['박중앙', '이센트'],
    treatments: '백내장 수술\n노안 교정\n안구건조증 레이저 치료',
    fixedRules: '최신 장비(2023년형) 도입 강조. 대학병원급 진료 시스템 명시.',
    hospitalPrompt: '당신은 환자의 눈 건강을 진심으로 걱정하는 따뜻한 안과 원장입니다. 주로 시력 저하로 불안해하는 중장년층 환자들을 위해, 복잡한 수술 과정을 안심할 수 있도록 친절하게 설명해주세요. "저희 센트럴안과는", "제가 직접" 등의 1인칭 표현을 적절히 섞어 진정성을 높여주세요.',
    forbiddenWords: '부작용 없음, 최고, 최초',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const INITIAL_PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'p_1',
    name: '기본 정보성 블로그 프롬프트',
    description: '병원 진료 정보나 질환 정보를 객관적이고 신뢰감 있게 전달하는 기본 템플릿',
    content: '당신은 10년 차 이상의 전문 의료 마케터이자 현직 의사입니다.\n주어진 키워드와 병원 정보를 바탕으로 환자들이 이해하기 쉽고 신뢰할 수 있는 정보성 블로그 포스팅을 작성해주세요.\n\n[작성 규칙]\n- 전문적인 의학 용어는 일반인의 눈높이에 맞춰 쉽게 설명할 것\n- 병원의 특장점을 자연스럽게 어필할 것\n- 문단은 짧게 나누고 가독성을 높일 것',
    category: 'pattern',
    isDefault: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'p_2',
    name: '원장 직접 작성(칼럼) 스타일 프롬프트',
    description: '원장님이 직접 환자에게 이야기하는 듯한 진정성 있는 칼럼 형태 템플릿',
    content: '당신은 환자를 진심으로 생각하는 따뜻한 마음을 가진 대표 원장입니다.\n본인의 진료 철학과 경험을 담아 환자에게 직접 편지를 쓰듯 진정성 있는 칼럼을 작성해주세요.\n\n[작성 규칙]\n- 1인칭 시점("저", "제가")을 사용할 것\n- 환자의 아픔에 공감하는 따뜻한 어조를 유지할 것\n- 풍부한 임상 경험을 바탕으로 한 신뢰감을 줄 것',
    category: 'style',
    isDefault: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'p_3',
    name: '공통 블로그 작성 지침 (필독)',
    description: '모든 생성 패턴에 적용하기 좋은 일반적인 SEO 최적화 및 톤앤매너 가이드라인',
    content: '블로그 원고 작성 시 아래 지침을 최우선으로 따르세요.\n\n[필수 지침]\n- 모바일 환경에서 읽기 쉽도록 한 문단을 3~4줄 이내로 끊어주세요.\n- 과장 광고나 의료법 위반 요소("최초", "부작용 제로", "완치 보장" 등)는 절대 사용하지 마세요.\n- 글의 도입부는 독자의 흥미를 끌고, 결론부는 병원 내원으로 이어질 수 있도록 자연스럽게 작성하세요.',
    category: 'common',
    isDefault: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
];

// 제네릭 기반의 기본 localStorage getter
function getFromStorage<T>(key: string, initialData: T): T {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : initialData;
  } catch (error) {
    console.error(`Error reading ${key} from localStorage:`, error);
    return initialData;
  }
}

// 제네릭 기반의 기본 localStorage setter
function setToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Error writing ${key} to localStorage:`, error);
  }
}

export const storage = {
  // === Hospital Methods ===
  getHospitals(): Hospital[] {
    const data = getFromStorage<any[]>(STORAGE_KEYS.HOSPITALS, []);
    // 초기 접속 시 샘플 데이터가 없으면 자동 주입
    if (data.length === 0) {
      setToStorage(STORAGE_KEYS.HOSPITALS, INITIAL_HOSPITALS);
      return INITIAL_HOSPITALS;
    }
    // 마이그레이션 로직
    return data.map((h) => ({
      ...h,
      doctorNames: h.doctorNames ?? (h.doctorName ? [h.doctorName] : []),
      treatments: h.treatments ?? h.memo ?? '',
      hospitalPrompt: h.hospitalPrompt ?? '',
      updatedAt: h.updatedAt ?? h.createdAt ?? new Date().toISOString(),
    }));
  },
  setHospitals(hospitals: Hospital[]): void {
    setToStorage(STORAGE_KEYS.HOSPITALS, hospitals);
  },

  // === ExamplePost Methods ===
  getExamplePosts(): ExamplePost[] {
    const data = getFromStorage<any[]>(STORAGE_KEYS.EXAMPLE_POSTS, []);
    // 마이그레이션 로직
    return data.map((p) => ({
      ...p,
      sourceType: p.sourceType ?? 'original',
    }));
  },
  setExamplePosts(posts: ExamplePost[]): void {
    setToStorage(STORAGE_KEYS.EXAMPLE_POSTS, posts);
  },

  // === PromptTemplate Methods ===
  getPromptTemplates(): PromptTemplate[] {
    const data = getFromStorage<any[]>(STORAGE_KEYS.PROMPT_TEMPLATES, []);
    
    if (data.length === 0) {
      setToStorage(STORAGE_KEYS.PROMPT_TEMPLATES, INITIAL_PROMPT_TEMPLATES);
      return INITIAL_PROMPT_TEMPLATES;
    }

    let isModified = false;
    const existingIds = new Set(data.map(p => p.id));
    const mergedData = [...data];

    // 누락된 기본 템플릿 보강 (id 기준)
    for (const initialPrompt of INITIAL_PROMPT_TEMPLATES) {
      if (!existingIds.has(initialPrompt.id)) {
        mergedData.push(initialPrompt);
        isModified = true;
      }
    }

    // 마이그레이션 로직
    const result = mergedData.map((p) => {
      const needsUpdate = p.updatedAt == null;
      if (needsUpdate) {
        isModified = true;
      }
      return {
        ...p,
        updatedAt: p.updatedAt ?? p.createdAt ?? new Date().toISOString(),
      };
    });

    // 변경사항이 있으면 localStorage 업데이트
    if (isModified) {
      setToStorage(STORAGE_KEYS.PROMPT_TEMPLATES, result);
    }

    return result;
  },
  setPromptTemplates(templates: PromptTemplate[]): void {
    setToStorage(STORAGE_KEYS.PROMPT_TEMPLATES, templates);
  },

  // === Topic Methods ===
  getTopics(): Topic[] {
    return getFromStorage<Topic[]>(STORAGE_KEYS.TOPICS, []);
  },
  setTopics(topics: Topic[]): void {
    setToStorage(STORAGE_KEYS.TOPICS, topics);
  },

  // === GeneratedPost Methods ===
  getGeneratedPosts(): GeneratedPost[] {
    const data = getFromStorage<any[]>(STORAGE_KEYS.GENERATED_POSTS, []);
    // 마이그레이션 로직
    return data.map((p) => ({
      ...p,
      keywords: p.keywords ?? (p.seoKeywords ? p.seoKeywords.split(',').map((k: string) => k.trim()) : []),
      generatedContent: p.generatedContent ?? p.content ?? '',
      editedContent: p.editedContent ?? p.content ?? '',
      charCountGenerated: p.charCountGenerated ?? p.charCount ?? 0,
      charCountEdited: p.charCountEdited ?? p.charCount ?? 0,
      version: p.version ?? 1,
      status: p.status ?? (p.statusPublished ? 'published' : (p.statusReviewed ? 'edited' : 'draft')),
      updatedAt: p.updatedAt ?? p.createdAt ?? new Date().toISOString(),
    }));
  },
  setGeneratedPosts(posts: GeneratedPost[]): void {
    setToStorage(STORAGE_KEYS.GENERATED_POSTS, posts);
  },

  // === Data Backup / Restore ===
  exportData(): string {
    const data = {
      hospitals: this.getHospitals(),
      examplePosts: this.getExamplePosts(),
      promptTemplates: this.getPromptTemplates(),
      topics: this.getTopics(),
      generatedPosts: this.getGeneratedPosts(),
    };
    return JSON.stringify(data, null, 2);
  },

  importData(jsonData: string): boolean {
    try {
      const data = JSON.parse(jsonData);
      if (data.hospitals) this.setHospitals(data.hospitals);
      if (data.examplePosts) this.setExamplePosts(data.examplePosts);
      if (data.promptTemplates) this.setPromptTemplates(data.promptTemplates);
      if (data.topics) this.setTopics(data.topics);
      if (data.generatedPosts) this.setGeneratedPosts(data.generatedPosts);
      return true;
    } catch (error) {
      console.error('Failed to import data:', error);
      return false;
    }
  },

  // 초기화 - 데이터 백업 페이지에서 사용할 전체 삭제 로직
  clearAll(): void {
    localStorage.removeItem(STORAGE_KEYS.HOSPITALS);
    localStorage.removeItem(STORAGE_KEYS.EXAMPLE_POSTS);
    localStorage.removeItem(STORAGE_KEYS.PROMPT_TEMPLATES);
    localStorage.removeItem(STORAGE_KEYS.TOPICS);
    localStorage.removeItem(STORAGE_KEYS.GENERATED_POSTS);
  },
};
