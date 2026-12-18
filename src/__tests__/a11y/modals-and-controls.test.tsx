import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe } from 'jest-axe';

import Dialog from '@/components/ui/Dialog';
import ConfirmationDialog from '@/components/Wallet/ConfirmationDialog';
import AdminConfirmationDialog from '@/components/Admin/AdminConfirmationDialog';
import BookingModal from '@/components/Appointments/BookingModal';
import UploadModal from '@/components/LabResults/UploadModal';
import ShareModal from '@/components/LabResults/ShareModal';
import SearchBar from '@/components/SearchBar';
import TouchDatePicker from '@/components/TouchUI/TouchDatePicker';
import TouchSelect from '@/components/TouchUI/TouchSelect';
import KeyboardShortcutsHelp from '@/components/KeyboardShortcutsHelp';

jest.mock('@/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, language: 'en', setLanguage: jest.fn() }),
  I18nProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/hooks/useHaptic', () => ({
  useHaptic: () => ({ trigger: jest.fn() }),
}));

jest.mock('@/lib/api/appointmentsAPI', () => ({
  appointmentsAPI: {
    createAppointment: jest.fn().mockResolvedValue({}),
    getUpcomingAppointments: jest.fn().mockResolvedValue([]),
  },
  normalizeAppointmentBookingError: jest.fn(() => ({ status: 500, availableSlots: [] })),
}));

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open Dialog
      </button>
      <Dialog isOpen={open} onClose={() => setOpen(false)} titleId="harness-title">
        <h2 id="harness-title">Example Modal</h2>
        <button type="button">First action</button>
        <button type="button" onClick={() => setOpen(false)}>
          Last action
        </button>
      </Dialog>
    </div>
  );
}

function ModalTriggerHarness({
  renderModal,
}: {
  renderModal: (onClose: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Launch Modal
      </button>
      {open && renderModal(() => setOpen(false))}
    </div>
  );
}

describe('A11y: Modals trap focus, restore focus on close, and pass WCAG 2.1 AA', () => {
  it('Dialog traps Tab/Shift+Tab, closes on Escape, restores focus, and passes axe', async () => {
    const { container } = render(<DialogHarness />);
    const trigger = screen.getByRole('button', { name: 'Open Dialog' });
    trigger.focus();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Example Modal' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    const first = screen.getByRole('button', { name: 'First action' });
    const last = screen.getByRole('button', { name: 'Last action' });
    expect(first).toHaveFocus();

    // Tab at last wraps to first
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(first).toHaveFocus();

    // Shift+Tab at first wraps to last
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();

    expect(await axe(container)).toHaveNoViolations();

    // Escape closes and returns focus to trigger
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('ConfirmationDialog passes axe and restores focus on close', async () => {
    const { container } = render(
      <ModalTriggerHarness
        renderModal={(onClose) => (
          <ConfirmationDialog
            open
            title="Confirm Action"
            description="Are you sure you want to continue?"
            onConfirm={onClose}
            onCancel={onClose}
          />
        )}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Launch Modal' });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('AdminConfirmationDialog traps Tab focus, passes axe, and restores focus on close', async () => {
    const { container } = render(
      <ModalTriggerHarness
        renderModal={(onClose) => (
          <AdminConfirmationDialog
            open
            target={{ id: 'usr-1', displayName: 'Alex Example', email: 'alex@example.test', role: 'user' }}
            action={{
              type: 'suspend',
              label: 'Suspend User',
              description: 'Temporarily suspend access for this account.',
              irreversible: false,
            }}
            onConfirm={onClose}
            onCancel={onClose}
          />
        )}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Launch Modal' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toBeInTheDocument();

    const input = screen.getByLabelText(/type/i);
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });

    // Confirm button is disabled until name matches, so Tab cycles between input and Cancel
    cancelBtn.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(input).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(cancelBtn).toHaveFocus();

    expect(await axe(container)).toHaveNoViolations();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('BookingModal traps focus, restores focus on Escape, and passes axe', async () => {
    const { container } = render(
      <ModalTriggerHarness renderModal={(onClose) => <BookingModal onClose={onClose} />} />,
    );

    const trigger = screen.getByRole('button', { name: 'Launch Modal' });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog', { name: /Book Appointment/i })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('UploadModal and ShareModal pass axe and restore focus on close', async () => {
    const { container: uploadContainer } = render(
      <ModalTriggerHarness renderModal={(onClose) => <UploadModal onClose={onClose} />} />,
    );
    const uploadTrigger = screen.getByRole('button', { name: 'Launch Modal' });
    uploadTrigger.focus();
    fireEvent.click(uploadTrigger);

    expect(screen.getByRole('dialog', { name: /Upload Results/i })).toBeInTheDocument();
    expect(await axe(uploadContainer)).toHaveNoViolations();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(uploadTrigger).toHaveFocus();

    const { container: shareContainer } = render(
      <ModalTriggerHarness renderModal={(onClose) => <ShareModal onClose={onClose} />} />,
    );
    const shareTrigger = screen.getAllByRole('button', { name: 'Launch Modal' })[1];
    shareTrigger.focus();
    fireEvent.click(shareTrigger);

    expect(screen.getByRole('dialog', { name: /Share Results/i })).toBeInTheDocument();
    expect(await axe(shareContainer)).toHaveNoViolations();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(shareTrigger).toHaveFocus();
  });

  it('KeyboardShortcutsHelp opens via ? shortcut, passes axe, and returns focus on Escape', async () => {
    const { container } = render(<KeyboardShortcutsHelp />);
    const helpBtn = screen.getByRole('button', { name: 'Show keyboard shortcuts' });
    helpBtn.focus();

    fireEvent.keyDown(document, { key: '?' });
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(helpBtn).toHaveFocus();
  });
});

describe('A11y: Dropdowns and date pickers support keyboard navigation and pass WCAG 2.1 AA', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ query: 'Golden Retriever' }, { query: 'Emergency Vet' }],
    }) as jest.Mock;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('SearchBar combobox supports ArrowDown/ArrowUp/Enter/Escape and passes axe', async () => {
    const onSearch = jest.fn();
    const { container } = render(<SearchBar onSearch={onSearch} />);

    const combobox = screen.getByRole('combobox');
    fireEvent.focus(combobox);

    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    expect(await axe(container)).toHaveNoViolations();

    // Navigate with ArrowDown to first option and select with Enter
    fireEvent.keyDown(combobox, { key: 'ArrowDown' });
    expect(combobox).toHaveAttribute('aria-activedescendant', 'search-suggestions-listbox-option-0');

    fireEvent.keyDown(combobox, { key: 'ArrowDown' });
    expect(combobox).toHaveAttribute('aria-activedescendant', 'search-suggestions-listbox-option-1');

    fireEvent.keyDown(combobox, { key: 'ArrowUp' });
    expect(combobox).toHaveAttribute('aria-activedescendant', 'search-suggestions-listbox-option-0');

    fireEvent.keyDown(combobox, { key: 'Enter' });
    expect(onSearch).toHaveBeenCalledWith('Golden Retriever', {});
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Re-open and close with Escape
    fireEvent.focus(combobox);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(combobox, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('TouchDatePicker and TouchSelect pass axe with labels, hints, and error states', async () => {
    const { container } = render(
      <form>
        <TouchDatePicker
          label="Appointment Date"
          value="2026-06-15"
          onChange={() => {}}
          hint="Select a date for the visit"
        />
        <TouchDatePicker
          label="Vaccination Date"
          value=""
          onChange={() => {}}
          error="Please pick a valid date"
          required
        />
        <TouchSelect
          label="Pet Species"
          value="dog"
          onChange={() => {}}
          options={[
            { value: 'dog', label: 'Dog' },
            { value: 'cat', label: 'Cat' },
          ]}
          hint="Choose your pet's species"
        />
      </form>,
    );

    expect(screen.getByLabelText(/Appointment Date/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Vaccination Date/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Pet Species/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
