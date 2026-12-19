import React, { useMemo, useState } from 'react';

export interface HouseholdMember {
  id: string;
  name: string;
}

export interface HouseholdPet {
  id: string;
  name: string;
}

export interface HouseholdCareTask {
  id: string;
  title: string;
  petId: string;
  assignedToId: string;
  dueDate: string;
}

export interface HouseholdCareAgendaProps {
  pets: HouseholdPet[];
  members: HouseholdMember[];
  tasks: HouseholdCareTask[];
  onClose?: () => void;
}

const formatDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

export const HouseholdCareAgenda: React.FC<HouseholdCareAgendaProps> = ({
  pets,
  members,
  tasks,
  onClose,
}) => {
  const [petFilter, setPetFilter] = useState<string>('all');
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const petNameById = useMemo(() => {
    const map = new Map<string, string>();
    pets.forEach((pet) => map.set(pet.id, pet.name));
    return map;
  }, [pets]);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((member) => map.set(member.id, member.name));
    return map;
  }, [members]);

  const filteredTasks = useMemo(() => {
    const start = startDate ? new Date(startDate).getTime() : null;
    const end = endDate ? new Date(endDate).getTime() : null;

    return tasks
      .filter((task) => petFilter === 'all' || task.petId === petFilter)
      .filter((task) => memberFilter === 'all' || task.assignedToId === memberFilter)
      .filter((task) => {
        const due = new Date(task.dueDate).getTime();
        if (Number.isNaN(due)) {
          return true;
        }
        if (start !== null && due < start) {
          return false;
        }
        if (end !== null && due > end) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }, [tasks, petFilter, memberFilter, startDate, endDate]);

  return (
    <section className="household-care-agenda" aria-label="Household care agenda">
      <header className="household-care-agenda__header">
        <h2>Household Care Agenda</h2>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close household care agenda">
            Close
          </button>
        )}
      </header>

      <div className="household-care-agenda__filters">
        <label>
          Pet
          <select value={petFilter} onChange={(e) => setPetFilter(e.target.value)}>
            <option value="all">All pets</option>
            {pets.map((pet) => (
              <option key={pet.id} value={pet.id}>
                {pet.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Member
          <select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)}>
            <option value="all">All members</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          From
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </label>

        <label>
          To
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </label>
      </div>

      {filteredTasks.length === 0 ? (
        <p className="household-care-agenda__empty">No upcoming care tasks match these filters.</p>
      ) : (
        <ul className="household-care-agenda__list">
          {filteredTasks.map((task) => (
            <li key={task.id} className="household-care-agenda__item">
              <div className="household-care-agenda__title">{task.title}</div>
              <div className="household-care-agenda__meta">
                <span className="household-care-agenda__pet">
                  Pet: {petNameById.get(task.petId) ?? 'Unknown pet'}
                </span>
                <span className="household-care-agenda__assignee">
                  Assigned to: {memberNameById.get(task.assignedToId) ?? 'Unassigned'}
                </span>
                <span className="household-care-agenda__date">
                  Due: {formatDate(task.dueDate)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default HouseholdCareAgenda;
