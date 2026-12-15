import { useState } from 'react';
import { ListPlus, List, Check, Loader2, Play, Plus, Shuffle, Share2 } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { playlistById } from '../../utils/playlists';
import { importPlaylist, importMessage } from '../../utils/playlistImport';
import { shareList, listShareInfo } from '../../utils/profileShare';
import PlayAllButton from './PlayAllButton';
import ListTracksDialog from './ListTracksDialog';
import { shuffleList } from '../../utils/shuffleList';

// THE ACTIONS ON A PLAYLIST RESULT (the Tube "Lists" scope), the same wherever
// one turns up — the grid card, the player's list and its viewport deck:
//
//   one of YOUR lists   Play (its tracks, no network) · Shuffle all · List (pick one
//                       track from it) · Add to queue · Share (the WHOLE list in one
//                       press: the phone's share sheet, or the link copied)
//   a public playlist   Play All (imports the tracks, then plays) · Save list
//
// "Save list" imports a public playlist into Lists WITHOUT playing it —
// importPlaylist is keyed on the playlist id, so saving twice refreshes one list
// rather than making a copy. Failures say why (importMessage), not a dead tap.
export default function ListRowActions({ row, className = '', btnClass = '', size = 13, onDone }) {
  const { playList, enqueueMany } = usePlayer();
  const [state, setState] = useState('idle');     // idle | busy | saved | queued | failed
  const [message, setMessage] = useState('');
  const [tracksOpen, setTracksOpen] = useState(false);   // the track picker for one of YOUR lists
  const [shareState, setShareState] = useState('');       // '' | busy | shared | copied | failed
  const btn = btnClass || 'flex items-center gap-1 whitespace-nowrap px-2 h-8 rounded-lg border border-white/20 bg-white/10 text-[11px] text-white hover:bg-white/20 transition-colors disabled:opacity-60';

  if (row?.savedListId) {
    const list = playlistById(row.savedListId);
    const items = list?.items || [];
    const { shareable, local } = listShareInfo(list);
    // THE WHOLE LIST, ONE PRESS (owner, 2026-12-15). The link is the same encrypted short
    // link Settings → Move to another device makes, for this one list only: no account,
    // the key stays in the #fragment, and a friend opening it is asked before anything is
    // added. Files from THIS device can't travel, and the note says how many stayed behind.
    const share = async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (shareState === 'busy') return;
      setShareState('busy'); setMessage('');
      const left = local ? ` ${local} ${local === 1 ? 'file' : 'files'} from this device can’t be shared.` : '';
      try {
        const r = await shareList(list.id, list.name);
        if (r === 'cancelled') { setShareState(''); return; }
        setShareState(r);
        setMessage(r === 'copied' ? `Link copied. Anyone with Truegle can open it to add “${list.name}”.${left}` : left.trim());
      } catch {
        setShareState('failed');
        setMessage('Could not make a share link. Check your connection and try again.');
      }
      setTimeout(() => setShareState((v) => (v === 'busy' ? v : '')), 2500);
    };
    return (
      <span data-list-actions="saved" className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
        <button type="button" data-list-play="" disabled={!items.length}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); playList(items, 'tube', list.id, 0); onDone?.(); }}
          className={btn}>
          <Play size={size} /> Play
        </button>
        <button type="button" data-list-shuffle="" disabled={!items.length}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); playList(shuffleList(items), 'tube', list.id, 0); onDone?.(); }}
          title="Play this list in a random order (the saved order is kept)"
          className={btn}>
          <Shuffle size={size} /> Shuffle all
        </button>
        <button type="button" data-list-open="" disabled={!items.length}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setTracksOpen(true); }}
          aria-haspopup="dialog"
          title="See the videos in this list and pick one to play"
          className={btn}>
          <List size={size} /> List
        </button>
        <button type="button" data-list-queue="" disabled={!items.length}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); enqueueMany(items, 'tube'); setState('queued'); setTimeout(() => setState('idle'), 1500); }}
          className={btn}>
          {state === 'queued' ? <Check size={size} /> : <Plus size={size} />}
          {state === 'queued' ? 'Queued' : 'Add to queue'}
        </button>
        <button type="button" data-list-share="" disabled={!shareable || shareState === 'busy'}
          onClick={share}
          title={shareable ? 'Share this whole list: a link anyone with Truegle can open to add it' : 'Nothing here can be shared: files from this device stay on this device'}
          className={btn}>
          {shareState === 'busy' ? <Loader2 size={size} className="animate-spin" />
            : shareState === 'shared' || shareState === 'copied' ? <Check size={size} /> : <Share2 size={size} />}
          {shareState === 'busy' ? 'Sharing…' : shareState === 'shared' ? 'Shared' : shareState === 'copied' ? 'Link copied' : 'Share'}
        </button>
        {message && <span data-list-message="" role="status" className="basis-full text-[11px] text-white/55 leading-snug">{message}</span>}
        {tracksOpen && <ListTracksDialog listId={list.id} onClose={() => setTracksOpen(false)} onPicked={onDone} />}
      </span>
    );
  }

  if (!row?.playlistUrl) return null;
  return (
    <span data-list-actions="public" className={`inline-flex flex-wrap items-start gap-1.5 ${className}`}>
      <PlayAllButton url={row.playlistUrl} size={size} onDone={onDone} className={btn} />
      <PlayAllButton url={row.playlistUrl} size={size} onDone={onDone} className={btn} shuffle />
      <button type="button" data-list-save="" disabled={state === 'busy'}
        onClick={async (e) => {
          e.preventDefault(); e.stopPropagation();
          setState('busy'); setMessage('');
          const r = await importPlaylist(row.playlistUrl, { name: row.title });
          setState(r.ok ? 'saved' : 'failed');
          setMessage(importMessage(r));
        }}
        className={btn}>
        {state === 'busy' ? <Loader2 size={size} className="animate-spin" />
          : state === 'saved' ? <Check size={size} /> : <ListPlus size={size} />}
        {state === 'saved' ? 'Saved' : 'Save list'}
      </button>
      {message && <span data-list-message="" className="basis-full text-[11px] text-white/55 leading-snug">{message}</span>}
    </span>
  );
}
