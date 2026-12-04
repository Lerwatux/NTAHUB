import React from 'react';
import { AlertTriangle, Sparkles, Trash2 } from 'lucide-react';
import { FamilyEvent, IreneDayOverride } from '../types';
import { getIrenePracticeConflicts, groupIrenePractice } from '../utils/availability';

interface PracticeProps {
  date: string;
  ireneOverrides: Map<string, IreneDayOverride>;
  events: FamilyEvent[];
}

/** Badge compact des créneaux de pratique d'Irène (calendrier, semaine), avec ⚠️ en cas de conflit. */
export const IrenePracticeBadge: React.FC<PracticeProps & { className?: string }> = ({
  date,
  ireneOverrides,
  events,
  className = '',
}) => {
  const practice = ireneOverrides.get(date)?.practice;
  if (!practice?.length) return null;
  const conflicts = getIrenePracticeConflicts(date, ireneOverrides, events);
  const hasConflict = conflicts.length > 0;

  return (
    <div
      title={hasConflict ? conflicts.join('\n') : practice.map((s) => `${s.label} ${s.startTime} - ${s.endTime}`).join('\n')}
      className={`flex flex-col gap-0.5 p-1 rounded-md border text-[10px] font-medium ${
        hasConflict
          ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          : 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-100'
      } ${className}`}
    >
      {groupIrenePractice(practice).map((group) => (
        <span key={group.startTime} className="flex items-start gap-1 min-w-0">
          {hasConflict ? <AlertTriangle className="w-3 h-3 shrink-0" /> : <Sparkles className="w-3 h-3 shrink-0" />}
          <span className="font-mono tabular-nums">
            {group.startTime}-<wbr />
            {group.endTime}
          </span>
        </span>
      ))}
    </div>
  );
};

/** Détail du jour : chaque créneau, les conflits et un bouton pour retirer un créneau. */
export const IrenePracticeDetails: React.FC<PracticeProps & { onRemoveSlot?: (index: number) => void }> = ({
  date,
  ireneOverrides,
  events,
  onRemoveSlot,
}) => {
  const practice = ireneOverrides.get(date)?.practice;
  if (!practice?.length) return null;
  const conflicts = getIrenePracticeConflicts(date, ireneOverrides, events);

  return (
    <div className="p-3 mb-2 bg-white dark:bg-slate-900 rounded-lg border border-teal-300 dark:border-teal-700 text-xs space-y-2">
      <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
        <Sparkles className="w-4 h-4 shrink-0 text-teal-600" />
        Pratique au Spa des Élèves
      </p>
      <ul className="space-y-1">
        {practice
          .map((slot, index) => ({ slot, index }))
          .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime))
          .map(({ slot, index }) => (
            <li key={`${slot.startTime}-${index}`} className="flex items-center justify-between gap-2">
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {slot.startTime} - {slot.endTime}
              </span>
              <span className="flex-1 truncate text-slate-600 dark:text-slate-400">{slot.label}</span>
              {onRemoveSlot && (
                <button
                  type="button"
                  onClick={() => onRemoveSlot(index)}
                  className="p-1 text-slate-400 hover:text-rose-600 rounded"
                  aria-label={`Retirer le créneau ${slot.label} de ${slot.startTime}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </li>
          ))}
      </ul>
      {conflicts.length > 0 && (
        <div className="p-2 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 space-y-0.5">
          <p className="flex items-center gap-1 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5" />
            Conflit d'horaires
          </p>
          {conflicts.map((c) => (
            <p key={c}>{c}</p>
          ))}
        </div>
      )}
    </div>
  );
};
