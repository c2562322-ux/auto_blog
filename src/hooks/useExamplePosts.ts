import { useState, useEffect, useCallback } from 'react';
import * as examplePostApi from '../lib/examplePostApi';
import type { ExamplePost } from '../types';

export function useExamplePosts(hospitalId?: string) {
  const [examplePosts, setExamplePosts] = useState<ExamplePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchExamplePosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await examplePostApi.getExamplePosts(hospitalId);
      setExamplePosts(data);
    } catch (err: any) {
      setError(err.message || '학습 글 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => {
    fetchExamplePosts();
  }, [fetchExamplePosts]);

  return {
    examplePosts,
    loading,
    error,
    refetch: fetchExamplePosts,
  };
}
