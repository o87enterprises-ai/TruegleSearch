/**
 * The Share button on one of YOUR lists in the Tube "Lists" scope (owner, 2026-12-15).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../context/PlayerContext', () => ({ usePlayer: () => ({ playList: vi.fn(), enqueueMany: vi.fn() }) }));
const shareList = vi.fn();
vi.mock('../../utils/profileShare', async (orig) => ({ ...(await orig()), shareList: (...a) => shareList(...a) }));

import ListRowActions from './ListRowActions';
import { createPlaylist, playlists, deletePlaylist } from '../../utils/playlists';

const vid = (n) => ({ src: `https://www.youtube-nocookie.com/embed/v${n}`, kind: 'youtube', title: `V${n}` });
const row = (id) => ({ savedListId: id, isList: true });

beforeEach(() => { shareList.mockReset(); [...playlists()].forEach((p) => deletePlaylist(p.id)); });

describe('Share on a saved list', () => {
  it('is there beside Play, Shuffle, List and Add to queue', () => {
    const id = createPlaylist('Mix', [vid(1)]);
    const { container } = render(<ListRowActions row={row(id)} />);
    expect(container.querySelector('[data-list-share]')).toBeTruthy();
    expect(container.querySelector('[data-list-play]')).toBeTruthy();
  });

  it('shares the WHOLE list by its id and name, and says when the link was copied', async () => {
    const id = createPlaylist('Road trip', [vid(1), vid(2)]);
    shareList.mockResolvedValue('copied');
    const { container } = render(<ListRowActions row={row(id)} />);
    fireEvent.click(container.querySelector('[data-list-share]'));
    await waitFor(() => expect(shareList).toHaveBeenCalledWith(id, 'Road trip'));
    expect(await screen.findByText(/Link copied\. Anyone with Truegle can open it to add “Road trip”/)).toBeInTheDocument();
  });

  it('a dismissed share sheet says nothing and leaves the button usable', async () => {
    const id = createPlaylist('Mix', [vid(1)]);
    shareList.mockResolvedValue('cancelled');
    const { container } = render(<ListRowActions row={row(id)} />);
    fireEvent.click(container.querySelector('[data-list-share]'));
    await waitFor(() => expect(shareList).toHaveBeenCalled());
    expect(container.querySelector('[data-list-message]')).toBeNull();
    expect(container.querySelector('[data-list-share]').disabled).toBe(false);
  });

  it('a failure explains itself instead of doing nothing', async () => {
    const id = createPlaylist('Mix', [vid(1)]);
    shareList.mockRejectedValue(new Error('clipboard blocked'));
    const { container } = render(<ListRowActions row={row(id)} />);
    fireEvent.click(container.querySelector('[data-list-share]'));
    expect(await screen.findByText(/Could not make a share link/)).toBeInTheDocument();
  });

  it('tells the sender how many files from this device stayed behind', async () => {
    const id = createPlaylist('Mixed', [vid(1), { src: 'tglocal:abc', kind: 'video', title: 'mine' }]);
    shareList.mockResolvedValue('copied');
    const { container } = render(<ListRowActions row={row(id)} />);
    fireEvent.click(container.querySelector('[data-list-share]'));
    expect(await screen.findByText(/1 file from this device can’t be shared/)).toBeInTheDocument();
  });

  it('is disabled when nothing in the list can travel', () => {
    const id = createPlaylist('Local only', [{ src: 'tglocal:abc', kind: 'video', title: 'mine' }]);
    const { container } = render(<ListRowActions row={row(id)} />);
    expect(container.querySelector('[data-list-share]').disabled).toBe(true);
  });
});
