import type { Hospital, ExamplePost, Topic, GeneratedPost } from '../types';

const STORAGE_KEYS = {
  HOSPITALS: 'auto_blog_hospitals',
  EXAMPLE_POSTS: 'auto_blog_example_posts',
  TOPICS: 'auto_blog_topics',
  GENERATED_POSTS: 'auto_blog_generated_posts',
};

// MVP 초기 구동 시 사용할 샘플 병원 데이터
const INITIAL_HOSPITALS: Hospital[] = [
  {
    id: 'h_1',
    name: '다나연합내과',
    specialty: '내과',
    location: '서울 강남구',
    phone: '02-1234-5678',
    hours: '평일 09:00 - 18:00',
    doctorName: '김다나',
    memo: '당뇨/고혈압 전문 클리닉 운영 중',
    fixedRules: '반드시 원장 직접 진료 강조할 것. 넓은 주차장 완비 안내 필수.',
    forbiddenWords: '완치, 100% 보장, 무조건',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'h_2',
    name: '센트럴안과',
    specialty: '안과',
    location: '서울 서초구',
    phone: '02-8765-4321',
    hours: '평일 09:30 - 18:30',
    doctorName: '박중앙',
    memo: '백내장 및 노안 수술 특화, 최근 리모델링',
    fixedRules: '최신 장비(2023년형) 도입 강조. 대학병원급 진료 시스템 명시.',
    forbiddenWords: '부작용 없음, 최고, 최초',
    createdAt: new Date().toISOString(),
  },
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
    const data = getFromStorage<Hospital[]>(STORAGE_KEYS.HOSPITALS, []);
    // 초기 접속 시 샘플 데이터가 없으면 자동 주입
    if (data.length === 0) {
      this.setHospitals(INITIAL_HOSPITALS);
      return INITIAL_HOSPITALS;
    }
    return data;
  },
  setHospitals(hospitals: Hospital[]): void {
    setToStorage(STORAGE_KEYS.HOSPITALS, hospitals);
  },

  // === ExamplePost Methods ===
  getExamplePosts(): ExamplePost[] {
    return getFromStorage<ExamplePost[]>(STORAGE_KEYS.EXAMPLE_POSTS, []);
  },
  setExamplePosts(posts: ExamplePost[]): void {
    setToStorage(STORAGE_KEYS.EXAMPLE_POSTS, posts);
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
    return getFromStorage<GeneratedPost[]>(STORAGE_KEYS.GENERATED_POSTS, []);
  },
  setGeneratedPosts(posts: GeneratedPost[]): void {
    setToStorage(STORAGE_KEYS.GENERATED_POSTS, posts);
  },

  // === Data Backup / Restore ===
  exportData(): string {
    const data = {
      hospitals: this.getHospitals(),
      examplePosts: this.getExamplePosts(),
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
    localStorage.removeItem(STORAGE_KEYS.TOPICS);
    localStorage.removeItem(STORAGE_KEYS.GENERATED_POSTS);
  },
};
