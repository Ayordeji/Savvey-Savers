'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { startNavigationProgress } from '@/components/navigation/NavigationProgress';

interface YearSelectProps {
  selectedYear: string;
  /** Years to offer, newest first. */
  years: number[];
}

export default function YearSelect({ selectedYear, years }: YearSelectProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleYearChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const year = e.target.value;
    const current = new URLSearchParams(Array.from(searchParams.entries()));
    current.set('year', year);
    const search = current.toString();
    const query = search ? `?${search}` : '';
    startNavigationProgress();
    router.push(`/dashboard${query}`);
  };

  return (
    <div className="year-select-container">
      <select
        value={selectedYear}
        onChange={handleYearChange}
        className="year-select-dropdown"
        aria-label="Select savings cycle year"
      >
        {years.map((y) => (
          <option key={y} value={String(y)}>{y}</option>
        ))}
      </select>
      <div className="year-select-chevron">
        <ChevronDown size={14} />
      </div>
    </div>
  );
}
