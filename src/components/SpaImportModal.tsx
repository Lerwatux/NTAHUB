import React, { useMemo, useState } from 'react';
import { X, FileUp, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { FamilyEvent, IreneDayOverride } from '../types';
import { SpaPlanning, readSpaPdf, mergeSpaPlanning } from '../utils/spaPdf';
import { getIrenePracticeConflicts } from '../utils/availability';
import { formatDayLabel } from '../utils/timezone';

interface SpaImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  ireneOverrides: Map<string, IreneDayOverride>;
  events: FamilyEvent[];
  onImport: (planning: SpaPlanning) => void;
}

export const SpaImportModal: React.FC<SpaImportModalProps> = ({ isOpen, onClose, ireneOverrides, events, onImport }) => {
  const [planning, setPlanning] = useState<SpaPlanning | null>(null);
  const [progress, setProgress] = useState('');
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState('');

  // Conflits d'horaires que provoquerait l'ajout de ces créneaux
  const conflicts = useMemo(() => {
    if (!planning?.slots.length) return [];
    const merged = mergeSpaPlanning(ireneOverrides, planning);
    const dates = [...new Set(planning.slots.map((s) => s.date))];
    return dates.flatMap((date) =>
      getIrenePracticeConflicts(date, merged, events).map((message) => ({ date, message }))
    );
  }, [planning, ireneOverrides, events]);

  if (!isOpen) return null;

  const close = () => {
    setPlanning(null);
    setError('');
    onClose();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPlanning(null);
    setError('');
    setProgress('Lecture en cours…');
    setIsReading(true);
    try {
      setPlanning(await readSpaPdf(file, setProgress));
    } catch (err) {
      console.error('Lecture du PDF impossible', err);
      setError(
        "Ce fichier n'a pas pu être lu. Vérifiez qu'il s'agit bien du planning du Spa des Élèves en PDF, et que l'appareil est connecté à internet."
      );
    } finally {
      setIsReading(false);
    }
  };

  const dayCount = new Set(planning?.slots.map((s) => s.date)).size;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between p-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Planning du Spa d'Irène</h2>
          <button type="button" onClick={close} className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg" aria-label="Fermer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Les créneaux de pratique s'ajoutent aux journées d'Irène sans rien effacer. Le PDF est lu sur cet appareil :
            vérifiez le résultat avant de l'ajouter.
          </p>

          <label className="flex items-center justify-center gap-2 px-3 py-3 font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-dashed border-teal-300 dark:border-teal-800 rounded-xl cursor-pointer">
            <FileUp className="w-4 h-4" />
            <span>{isReading ? progress : 'Choisir le PDF'}</span>
            <input type="file" accept="application/pdf,.pdf" onChange={handleFile} disabled={isReading} className="sr-only" />
          </label>

          {error && <p className="text-xs font-medium text-rose-700 dark:text-rose-300">{error}</p>}

          {planning && (
            <div className="space-y-3">
              {planning.problems.length > 0 ? (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Le contrôle a trouvé un écart
                  </p>
                  {planning.problems.map((problem) => (
                    <p key={problem}>{problem}</p>
                  ))}
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  Tout correspond au PDF
                </p>
              )}

              <p>
                <strong>{planning.slots.length} créneaux</strong> sur {dayCount} jours
                {planning.usedOcr && ' (PDF lu comme une image : vérifiez les horaires)'}.
              </p>

              {conflicts.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-100 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    {conflicts.length === 1 ? 'Un conflit d’horaires' : `${conflicts.length} conflits d’horaires`}
                  </p>
                  {conflicts.map(({ date, message }) => (
                    <p key={`${date}-${message}`}>
                      <strong>{formatDayLabel(date)}</strong> : {message}
                    </p>
                  ))}
                  <p className="text-amber-700 dark:text-amber-300">
                    Les créneaux seront quand même ajoutés, avec une alerte sur ces jours.
                  </p>
                </div>
              )}

              <ul className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs border border-slate-100 dark:border-slate-800 rounded-lg">
                {planning.slots.map((slot) => (
                  <li key={`${slot.date}-${slot.startTime}`} className="flex justify-between gap-2 px-2 py-1.5">
                    <span>{formatDayLabel(slot.date)}</span>
                    <span className="font-mono">
                      {slot.startTime} - {slot.endTime}
                    </span>
                    <span className="truncate text-right">{slot.label}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                disabled={planning.slots.length === 0}
                onClick={() => {
                  onImport(planning);
                  close();
                }}
                className="w-full px-3 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg"
              >
                Ajouter au planning d'Irène
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
