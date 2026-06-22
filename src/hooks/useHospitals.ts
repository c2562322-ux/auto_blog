import { useState, useEffect, useCallback } from 'react';
import * as hospitalApi from '../lib/hospitalApi';
import type { Hospital } from '../types';

export function useHospitals() {
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHospitals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await hospitalApi.getHospitals();
      setHospitals(data);
    } catch (err: any) {
      setError(err.message || '병원 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHospitals();
  }, [fetchHospitals]);

  return {
    hospitals,
    loading,
    error,
    refetch: fetchHospitals,
  };
}
