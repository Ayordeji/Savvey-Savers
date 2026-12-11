import { Check } from 'lucide-react';

export const ONBOARDING_STEPS = [
  'Personal details',
  'Account security',
  'Savings commitment',
  'Collection allocation',
] as const;

/**
 * 4-step progress indicator for the new member journey.
 * `current` is 1-based. Steps before `current` show a tick; `allDone` ticks every step.
 */
export default function OnboardingStepper({ current, allDone = false }: { current: number; allDone?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%', margin: '4px 0 22px' }}>
      {ONBOARDING_STEPS.map((label, idx) => {
        const stepNo = idx + 1;
        const done = allDone || stepNo < current;
        const active = !allDone && stepNo === current;
        return (
          <div key={label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
            {idx > 0 && (
              <div
                aria-hidden
                style={{
                  position: 'absolute',
                  top: '15px',
                  right: '50%',
                  width: '100%',
                  height: '2px',
                  backgroundColor: done || active ? '#1F5E3B' : '#D6D3CC',
                  zIndex: 0,
                }}
              />
            )}
            <div
              style={{
                position: 'relative',
                zIndex: 1,
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '0.85rem',
                backgroundColor: done || active ? '#1F5E3B' : '#FFFFFF',
                color: done || active ? '#FFFFFF' : '#374151',
                border: done || active ? '2px solid #1F5E3B' : '2px solid #D6D3CC',
                boxShadow: active ? '0 0 0 4px rgba(31, 94, 59, 0.15)' : 'none',
              }}
            >
              {done ? <Check size={16} strokeWidth={3} /> : stepNo}
            </div>
            <span
              style={{
                marginTop: '6px',
                fontSize: '0.68rem',
                lineHeight: 1.25,
                textAlign: 'center',
                color: active ? '#111827' : '#4B5563',
                fontWeight: active ? 700 : 500,
                maxWidth: '76px',
              }}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
