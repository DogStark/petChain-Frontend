import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PhotoGallery } from '../PhotoGallery';
import { PhotoComparison } from '../PhotoComparison';
import type { PetPhoto } from '@/lib/api/petPhotosAPI';

function photo(id: string, overrides: Partial<PetPhoto> = {}): PetPhoto {
  return {
    id,
    petId: 'pet-1',
    photoUrl: `https://cdn.test/${id}.jpg`,
    thumbnailUrl: `https://cdn.test/${id}-thumb.jpg`,
    isPrimary: false,
    displayOrder: 0,
    mimeType: 'image/jpeg',
    fileSize: 1024,
    width: 800,
    height: 800,
    originalFilename: `${id}.jpg`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('PhotoComparison (#1644)', () => {
  it('shows the earlier photo as "before" whatever order they were picked in', () => {
    render(
      <PhotoComparison
        photos={[
          photo('late', { takenAt: '2026-03-11', caption: 'Healed' }),
          photo('early', { takenAt: '2026-03-01', caption: 'Fresh wound', healthCategory: 'wound' }),
        ]}
        onClose={jest.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /compare photos/i });
    expect(within(dialog).getByText(/10 days apart/)).toBeInTheDocument();
    const images = within(dialog).getAllByRole('img');
    expect(images[0]).toHaveAttribute('alt', 'Before photo: Fresh wound');
    expect(images[1]).toHaveAttribute('alt', 'After photo: Healed');
  });
});

describe('PhotoGallery compare mode and details (#1644)', () => {
  const photos = [
    photo('a', { takenAt: '2026-02-01', caption: 'Day one', healthCategory: 'skin' }),
    photo('b', { takenAt: '2026-02-15' }),
    photo('c'),
  ];

  function renderGallery(onUpdateMetadata = jest.fn().mockResolvedValue(true)) {
    render(
      <PhotoGallery
        photos={photos}
        onSetPrimary={jest.fn()}
        onDelete={jest.fn()}
        onReorder={jest.fn()}
        onUpdateMetadata={onUpdateMetadata}
      />,
    );
    return onUpdateMetadata;
  }

  it('shows each photo caption and health category', () => {
    renderGallery();
    expect(screen.getByText('Day one')).toBeInTheDocument();
    expect(screen.getByText('Skin')).toBeInTheDocument();
  });

  it('opens a side-by-side view once two photos are selected', async () => {
    renderGallery();

    await userEvent.click(screen.getByRole('button', { name: /compare photos/i }));
    const viewButton = screen.getByRole('button', { name: /view side by side/i });
    expect(viewButton).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: /select a\.jpg for comparison/i }));
    await userEvent.click(screen.getByRole('button', { name: /select b\.jpg for comparison/i }));
    expect(viewButton).toBeEnabled();

    await userEvent.click(viewButton);
    expect(screen.getByRole('dialog', { name: /compare photos/i })).toBeInTheDocument();
  });

  it('saves the date, caption and health category', async () => {
    const onUpdateMetadata = renderGallery();

    await userEvent.click(screen.getByRole('button', { name: /edit details for c\.jpg/i }));
    const form = screen.getByRole('form', { name: /details for c\.jpg/i });
    await userEvent.type(within(form).getByLabelText(/caption/i), 'Coat check');
    await userEvent.selectOptions(within(form).getByLabelText(/health category/i), 'general');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));

    expect(onUpdateMetadata).toHaveBeenCalledWith('c', {
      takenAt: null,
      caption: 'Coat check',
      healthCategory: 'general',
    });
  });
});
