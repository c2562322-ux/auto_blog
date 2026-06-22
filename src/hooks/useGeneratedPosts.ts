import { useState, useEffect, useCallback } from 'react';
import * as generatedPostApi from '../lib/generatedPostApi';
import type { GeneratedPost } from '../types';

export function useGeneratedPosts(hospitalId?: string) {
  const [generatedPosts, setGeneratedPosts] = useState<GeneratedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchPosts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await generatedPostApi.getGeneratedPosts(hospitalId);
      setGeneratedPosts(data);
    } catch (err: any) {
      setError(err);
      setGeneratedPosts([]);
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  return {
    generatedPosts,
    loading,
    error,
    refetch: fetchPosts,
  };
}
