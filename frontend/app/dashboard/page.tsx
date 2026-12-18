'use client';

import { useMemo, useState } from 'react';

type HouseholdMember = {
  id: string;
  name: string;
};

type Pet = {
  id: string;
  name: string;
};

type CareTask = {
  id: string;
  title: string;
  petId: string;
  assignedTo: string;
  dueDate: string;
};

const HOUSEHOLD_MEMBERS: HouseholdMember[] = [
  { id: 'm1', name: 'Alex' },
  { id: 'm2', name: 'Jordan' },
  { id: 'm3', name: 'Sam' },
];

const HOUSEHOLD_PETS: Pet[] = [
  { id: 'p1', name: 'Biscuit' },
  { id: 'p2', name: 'Mochi' },
  { id: 'p3', name: 'Pepper' },
];

const CARE_TASKS: CareTask[] = [
  { id: 't1', title: 'Morning walk', petId: 'p1', assignedTo: 'm1', dueDate: '2024-06-01' },
  { id: 't2', title: 'Feed breakfast', petId: 'p2', assignedTo: 'm2', dueDate: '2024-06-01' },
  { id: 't3', title: 'Vet checkup', petId: 'p3', assignedTo: 'm3', dueDate: '2024-06-03' },
  { id: 't4', title: 'Evening walk', petId: 'p1', assignedTo: 'm2', dueDate: '2024-06-02' },
  { id: 't5', title: 'Medication', petId: 'p2', assignedTo: 'm1', dueDate: '2024-06-04' },
];

function memberName(id: string): string {
  return HOUSEHOLD_MEMBERS.find((m) => m.id === id)?.name ?? 'Unassigned';
}

function petName(id: string): string {
  return HOUSEHOLD_PETS.find((p) => p.id === id)?.name ?? 'Unknown pet';
}

export default function DashboardPage() {
  const [showAgenda, setShowAgenda] = useState(false);
  const [petFilter, setPetFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filteredTasks = useMemo(() => {
    return CARE_TASKS.filter((task) => {
      if (petFilter !== 'all' && task.petId !== petFilter) return false;
      if (memberFilter !== 'all' && task.assignedTo !== memberFilter) return false;
      if (dateFrom && task.dueDate < dateFrom) return false;
      if (dateTo && task.dueDate > dateTo) return false;
      return true;
    }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [petFilter, memberFilter, dateFrom, dateTo]);

  return (
    <main className="mx-auto max-w-4xl p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <button
          type="button"
          onClick={() => setShowAgenda((v) => !v)}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          {showAgenda ? 'Hide household agenda' : 'Household care agenda'}
        </button>
      </div>

      {showAgenda && (
        <section className="mt-6 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">Household-wide care agenda</h2>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="flex flex-col text-sm">
              Pet
              <select
                value={petFilter}
                onChange={(e) => setPetFilter(e.target.value)}
                className="mt-1 rounded border px-2 py-1"
              >
                <option value="all">All pets</option>
                {HOUSEHOLD_PETS.map((pet) => (
                  <option key={pet.id} value={pet.id}>
                    {pet.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col text-sm">
              Member
              <select
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
                className="mt-1 rounded border px-2 py-1"
              >
                <option value="all">All members</option>
                {HOUSEHOLD_MEMBERS.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col text-sm">
              From
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="mt-1 rounded border px-2 py-1"
              />
            </label>

            <label className="flex flex-col text-sm">
              To
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="mt-1 rounded border px-2 py-1"
              />
            </label>
          </div>

          {filteredTasks.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500">No upcoming care tasks match these filters.</p>
          ) : (
            <ul className="mt-4 divide-y">
              {filteredTasks.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="font-medium">{task.title}</span>
                  <span className="text-gray-600">{petName(task.petId)}</span>
                  <span className="text-gray-600">Assigned to: {memberName(task.assignedTo)}</span>
                  <span className="text-gray-500">{task.dueDate}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
