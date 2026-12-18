import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Loader2 } from 'lucide-react';
import { appointmentsAPI, UpcomingAppointmentView } from '@/lib/api/appointmentsAPI';
import { useNotifications } from '@/contexts/NotificationContext';
import Dialog from '@/components/ui/Dialog';

const pluralAppointments = (count: number) => (count === 1 ? 'appointment' : 'appointments');

export default function CalendarView() {
  const { toast } = useNotifications();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [appointments, setAppointments] = useState<UpcomingAppointmentView[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    appointmentsAPI
      .getUpcomingAppointments()
      .then(setAppointments)
      .catch(() => {/* show empty calendar on error */})
      .finally(() => setLoading(false));
  }, []);

  const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
  const firstDayOfMonth = (y: number, m: number) => new Date(y, m, 1).getDay();

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  const toggleSelectionMode = () => {
    setSelectionMode((on) => !on);
    setSelectedIds(new Set());
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Only scheduled appointments can be cancelled in bulk.
  const selectedAppointments = appointments.filter((view) => selectedIds.has(view.appointment.id));

  const handleBulkCancel = async () => {
    const ids = selectedAppointments.map((view) => view.appointment.id);
    setCancelling(true);
    const { cancelledIds, failedIds } = await appointmentsAPI.cancelAppointments(ids);
    const cancelledSet = new Set(cancelledIds);

    setAppointments((prev) => prev.filter((view) => !cancelledSet.has(view.appointment.id)));
    setCancelling(false);
    setConfirmOpen(false);
    // Keep failed items selected so the user can retry them.
    setSelectedIds(new Set(failedIds));

    if (failedIds.length === 0) {
      setSelectionMode(false);
      toast({
        type: 'success',
        title: `${cancelledIds.length} ${pluralAppointments(cancelledIds.length)} cancelled`,
      });
    } else if (cancelledIds.length === 0) {
      toast({
        type: 'error',
        title: 'Could not cancel appointments',
        message: `${failedIds.length} ${pluralAppointments(failedIds.length)} failed. Please try again.`,
      });
    } else {
      toast({
        type: 'error',
        title: `${cancelledIds.length} cancelled, ${failedIds.length} failed`,
        message: 'The appointments that failed are still selected. Please try again.',
      });
    }
  };

  // Build a map: "YYYY-MM-DD" -> appointments
  const apptByDay = new Map<string, UpcomingAppointmentView[]>();
  for (const view of appointments) {
    const d = new Date(view.appointment.scheduledAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    apptByDay.set(key, [...(apptByDay.get(key) ?? []), view]);
  }

  const days = [];
  const totalDays = daysInMonth(year, month);
  const startOffset = firstDayOfMonth(year, month);

  for (let i = 0; i < startOffset; i++) {
    days.push(<div key={`prev-${i}`} className="h-24 md:h-32 border border-gray-100 bg-gray-50/50" />);
  }

  for (let d = 1; d <= totalDays; d++) {
    const isToday = new Date().toDateString() === new Date(year, month, d).toDateString();
    const key = `${year}-${String(month + 1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dayAppts = apptByDay.get(key) ?? [];

    days.push(
      <div
        key={d}
        className={`h-24 md:h-32 border border-gray-100 p-2 transition-all hover:bg-blue-50/50 cursor-pointer relative group ${isToday ? 'bg-blue-50/30' : 'bg-white'}`}
      >
        <span className={`text-sm font-semibold ${isToday ? 'bg-blue-600 text-white w-7 h-7 flex items-center justify-center rounded-full' : 'text-gray-700'}`}>
          {d}
        </span>
        <div className="mt-1 space-y-0.5 overflow-hidden">
          {/* In selection mode show every appointment so none is hidden behind "+N more". */}
          {(selectionMode ? dayAppts : dayAppts.slice(0, 2)).map((view) => {
            const label = `${view.appointment.appointmentType}: ${view.petName}`;
            if (!selectionMode) {
              return (
                <div
                  key={view.appointment.id}
                  className="p-1 bg-pink-100 text-pink-700 text-[10px] md:text-xs rounded border border-pink-200 truncate"
                >
                  {label}
                </div>
              );
            }

            const selectable = view.appointment.status === 'Scheduled';
            return (
              <label
                key={view.appointment.id}
                className={`flex items-center gap-1 p-1 text-[10px] md:text-xs rounded border truncate ${
                  selectable
                    ? 'bg-pink-100 text-pink-700 border-pink-200 cursor-pointer'
                    : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  className="shrink-0 w-3 h-3 accent-pink-600"
                  checked={selectedIds.has(view.appointment.id)}
                  disabled={!selectable || cancelling}
                  onChange={() => toggleSelected(view.appointment.id)}
                />
                <span className="truncate">{label}</span>
              </label>
            );
          })}
          {!selectionMode && dayAppts.length > 2 && (
            <div className="text-[10px] text-gray-400 pl-1">+{dayAppts.length - 2} more</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl shadow-2xl overflow-hidden border border-white/40 backdrop-blur-sm">
      <div className="p-6 bg-white border-b border-gray-100 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-100 text-blue-600 rounded-xl">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-bold text-blue-900">{monthNames[month]} {year}</h2>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
          <button
            type="button"
            onClick={toggleSelectionMode}
            aria-pressed={selectionMode}
            disabled={cancelling}
            className="px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50 rounded-full transition-colors disabled:opacity-50"
          >
            {selectionMode ? 'Done' : 'Select'}
          </button>
          <button onClick={prevMonth} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
            <ChevronLeft className="w-6 h-6 text-gray-600 rtl-flip" />
          </button>
          <button onClick={() => setCurrentDate(new Date())} className="px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50 rounded-full transition-colors">
            Today
          </button>
          <button onClick={nextMonth} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
            <ChevronRight className="w-6 h-6 text-gray-600 rtl-flip" />
          </button>
        </div>
      </div>
      {selectionMode && (
        <div className="px-6 py-3 bg-blue-50 border-b border-blue-100 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-sm text-blue-900" aria-live="polite">
            <span className="font-semibold">{selectedIds.size} selected</span>
            <span className="text-blue-700"> · Only scheduled appointments can be cancelled</span>
          </p>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={selectedIds.size === 0 || cancelling}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel selected
          </button>
        </div>
      )}
      <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-100">
        {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day) => (
          <div key={day} className="py-3 text-center text-sm font-bold text-gray-500 uppercase tracking-wider">{day}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">{days}</div>

      <Dialog
        isOpen={confirmOpen}
        onClose={() => {
          if (!cancelling) setConfirmOpen(false);
        }}
        titleId="bulk-cancel-appointments-title"
        closeOnBackdropClick={!cancelling}
        className="bg-white rounded-3xl shadow-2xl p-6 md:p-8 w-full max-w-md"
      >
        <h2 id="bulk-cancel-appointments-title" className="text-xl font-bold text-blue-900">
          Cancel {selectedAppointments.length} {pluralAppointments(selectedAppointments.length)}?
        </h2>
        <p className="mt-2 text-sm text-gray-600">
          These appointments will be cancelled. Pet owners and clinics will no longer see them as upcoming.
        </p>
        <ul className="mt-4 max-h-48 overflow-y-auto space-y-1 text-sm text-gray-700">
          {selectedAppointments.map((view) => (
            <li key={view.appointment.id}>
              {new Date(view.appointment.scheduledAt).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}{' '}
              · {view.appointment.appointmentType}: {view.petName}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmOpen(false)}
            disabled={cancelling}
            className="px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 rounded-full transition-colors disabled:opacity-50"
          >
            Keep appointments
          </button>
          <button
            type="button"
            onClick={handleBulkCancel}
            disabled={cancelling || selectedAppointments.length === 0}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {cancelling ? 'Cancelling…' : 'Cancel appointments'}
          </button>
        </div>
      </Dialog>
    </div>
  );
}
