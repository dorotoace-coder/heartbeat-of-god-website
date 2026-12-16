"use client";

import PulseHint from "./PulseHint";
import { useState, useRef, useEffect, useCallback } from "react";
import { Video, Play, Upload, MoreVertical, Share2, Trash2, X, Edit3, Link2, CheckCircle, Loader2 } from "lucide-react";
import { useAdminRole, canPerformAction } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";
import ServiceSelector, { type PulseService } from "./ServiceSelector";
import { sermonUrl, youtubeId, formatPreached, safeHttps } from "@/lib/sermons";
import { offerHelp } from "@/lib/help/proactive";
import { withdrawRecording } from "@/lib/media-publication";
import { deleteSermon } from "@/lib/media-delete";
import ConfirmDialog from "./ConfirmDialog";

interface MediaItem {
  publication_status?: "draft" | "published";
  pulse_service_id?: string | null;
  id: string;
  title: string;
  preacher: string;
  date_preached: string | null;
  duration: string | null;
  thumbnail_url: string | null;
  category: string;
  video_url: string | null;
  youtube_url: string | null;
  description: string | null;
}


// ─── Media Action Dropdown ───────────────────────────────
function MediaActionDropdown({ onEdit, onDelete, deleting }: {
  deleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const role = useAdminRole();
  const canEdit = canPerformAction(role, "media.upload");
  const canDel = canPerformAction(role, "media.delete");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  if (!canEdit && !canDel) return (
    <button className="p-1 text-slate-400 cursor-default"><MoreVertical size={16} /></button>
  );

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400">
        <MoreVertical size={16} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          {canEdit && (
            <button onClick={() => { onEdit(); setOpen(false); }}
              className="flex items-center gap-3 w-full px-4 py-3 text-sm text-slate-700 dark:text-slate-300 hover:bg-pulse-50 dark:hover:bg-pulse-900/20 hover:text-pulse-700 transition-colors"
            ><Edit3 size={14} />Edit details</button>
          )}
          {canDel && (
            <>
              <div className="border-t border-slate-100 dark:border-slate-800" />
              <button disabled={deleting} onClick={() => { onDelete(); setOpen(false); }}
                className="flex items-center gap-3 w-full px-4 py-3 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
              ><Trash2 size={14} />{deleting ? "Deleting…" : "Delete"}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

type MediaDraft = { title: string; preacher: string; date_preached: string; duration: string; thumbnail_url: string; youtube_url: string; category: string; description: string; pulse_service_id: string | null; publication_status: "draft" | "published" };
function MediaModal({ item, onClose, onSave, saving, canPublish, notice }: {
  item: MediaItem | null; onClose: () => void; onSave: (data: MediaDraft) => void; saving: boolean; canPublish: boolean; notice: string | null;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [url, setUrl] = useState(item?.youtube_url || item?.video_url || "");
  const [service, setService] = useState<PulseService | null>(null);
  const [preacher, setPreacher] = useState(item?.preacher ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [thumbnail, setThumbnail] = useState(item?.thumbnail_url ?? "");
  const [duration, setDuration] = useState(item?.duration ?? "");
  const [category, setCategory] = useState(item?.category ?? "General");
  const [date, setDate] = useState(item?.date_preached ?? "");
  const [error, setError] = useState("");
  function save(publication_status: "draft" | "published") {
    if (!title.trim()) { setError("Enter a title."); return; }
    if (url.trim() && !/^https:\/\//.test(url.trim())) { setError("Use a video link starting with https://."); return; }
    if (publication_status === "published" && !url.trim()) { setError("Add a video link before publishing."); return; }
    onSave({ title: title.trim(), youtube_url: url.trim(), preacher: preacher.trim(), description: description.trim(),
      date_preached: service?.service_date || date || new Date().toISOString().slice(0,10),
      pulse_service_id: service?.id || item?.pulse_service_id || null, publication_status,
      duration: duration.trim(), thumbnail_url: thumbnail.trim(), category: category.trim() || "General" });
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="recording-title" className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-5 text-slate-950 sm:p-8">
      <header className="flex justify-between gap-3"><h2 id="recording-title" className="text-xl font-bold">{item ? "Edit recording" : "Add recording"}</h2><button type="button" disabled={saving} onClick={onClose}>Close</button></header>
      <p className="text-sm">Save a draft while preparing the recording. Only the Pastor can publish it on the website. Upload source files in Private files.</p>
      <fieldset disabled={saving} className="space-y-4">
        <label className="block">Title<input autoFocus maxLength={160} value={title} onChange={e => setTitle(e.target.value)} className="min-h-11 w-full rounded-lg border p-3" /></label>
        <label className="block">Video link<input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://youtu.be/…" className="min-h-11 w-full rounded-lg border p-3" /></label>
        <ServiceSelector required={false} value={service} onChange={setService} label="Service (optional for a draft)" />
        {item?.pulse_service_id && !service && <p className="text-sm">The existing service link will be kept unless you choose another service.</p>}
        <details><summary className="min-h-11 cursor-pointer py-2">More details (optional)</summary>
          <label className="block">Speaker<input value={preacher} onChange={e => setPreacher(e.target.value)} className="min-h-11 w-full rounded-lg border p-3" /></label>
          <label className="block">Date preached<input type="date" value={date} onChange={e => setDate(e.target.value)} className="min-h-11 w-full rounded-lg border p-3" /></label>
          <label className="block">Duration<input value={duration} onChange={e => setDuration(e.target.value)} className="min-h-11 w-full rounded-lg border p-3" /></label>
          <label className="block">Category<input value={category} onChange={e => setCategory(e.target.value)} className="min-h-11 w-full rounded-lg border p-3" /></label>
          <label className="block">Thumbnail link<input type="url" value={thumbnail} onChange={e => setThumbnail(e.target.value)} className="min-h-11 w-full rounded-lg border p-3" /></label>
          <label className="block">Description<textarea value={description} onChange={e => setDescription(e.target.value)} className="w-full rounded-lg border p-3" /></label>
        </details>
      </fieldset>
      <p role="alert" className="text-sm text-red-700">{error || notice}</p>
      <div className="flex flex-wrap gap-3">
        {(item?.publication_status !== "published" || !item) && <button disabled={saving} onClick={() => save("draft")} className="min-h-11 rounded-lg border px-4">{saving ? "Saving…" : "Save draft"}</button>}
        {canPublish && <button disabled={saving} onClick={() => save("published")} className="min-h-11 rounded-lg bg-pulse-900 px-4 text-white">{saving ? "Saving…" : item?.publication_status === "published" ? "Save changes" : "Publish"}</button>}
      </div>
    </section>
  </div>;
}

// ─── Share Popover ───────────────────────────────────────
function SharePopover({ item, onClose }: { item: MediaItem; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const sharedLink = sermonUrl(item);

  const handleCopy = async () => {
    try { await navigator.clipboard.writeText(sharedLink); setCopied(true); setTimeout(onClose, 1200); } catch { setCopied(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-sm shadow-2xl animate-in zoom-in-95 slide-in-from-bottom-4 duration-300 p-8">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2"><Link2 size={18} className="text-pulse-600" />Share</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors text-slate-400"><X size={18} /></button>
        </div>
        <p className="text-xs text-slate-500 mb-3 font-bold uppercase tracking-widest">Link to share</p>
        <div className="flex gap-2">
          <input type="text" readOnly value={sharedLink}
            className="flex-1 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 truncate" />
          <button onClick={handleCopy}
            className={`px-4 py-3 rounded-xl font-bold text-sm transition-all ${copied ? "bg-emerald-500 text-white" : "bg-pulse-700 hover:bg-pulse-800 text-white"}`}>
            {copied ? <CheckCircle size={18} /> : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main View ───────────────────────────────────────────
export function MediaView() {
  const role = useAdminRole();
  const canUpload = canPerformAction(role, "media.upload");
  const canDelete = canPerformAction(role, "media.delete");
  const canPublish = role === "owner" || role === "pastor";

  const deletingRef = useRef(new Set<string>());
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MediaItem | null>(null);
  const [shareItem, setShareItem] = useState<MediaItem | null>(null);
  const [playingItem, setPlayingItem] = useState<MediaItem | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  const showToast = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg); toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  // ── Fetch from Supabase ────────────────────────────────
  const fetchMedia = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("sermons")
        .select("*")
        .order("date_preached", { ascending: false });

      if (error) throw error;
      setMedia(data || []);
    } catch (err) {
      console.error("Failed to load media:", err);
      showToast("⚠ Failed to load media.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load is deferred a microtask so setState isn't called synchronously in the effect body (react-hooks/set-state-in-effect).
  useEffect(() => { queueMicrotask(() => { void fetchMedia(); }); }, [fetchMedia]);

  // ── Create / Update ────────────────────────────────────
  const handleSave = async (data: MediaDraft) => {
    if (saving) return;
    setSaving(true);
    setSaveNotice(null);
    try {
      const key = youtubeId(data.youtube_url) || data.youtube_url;
      if (key && media.some(m => m.id !== editingItem?.id && (youtubeId(m.youtube_url || m.video_url) || m.youtube_url || m.video_url) === key)) {
        throw new Error("That video link is already in the library. Open the existing recording to edit it.");
      }
      const query = editingItem ? supabase.from("sermons").update(data).eq("id", editingItem.id) : supabase.from("sermons").insert(data);
      const result = await query.select("id").single();
      if (result.error?.code === "23505") throw new Error("That video link is already in the library. Open the existing recording to edit it.");
      if (result.error || !result.data?.id) throw new Error("The recording could not be saved. Your details are still here. Check your connection and retry.");
      setModalOpen(false); setEditingItem(null);
      await fetchMedia();
      showToast(data.publication_status === "published" ? "Recording published on the website." : "Draft saved. It is not visible on the public website.");
    } catch (error) {
      if (!/already in the library/.test((error as Error).message)) offerHelp("save");
      setSaveNotice((error as Error).message || "Could not save. Your details are still here; retry when connected.");
    } finally { setSaving(false); }
  };

  // ── Delete ─────────────────────────────────────────────
  // Asks first in a plain dialog; the delete runs only after Delete is pressed.
  const [pendingDelete, setPendingDelete] = useState<MediaItem | null>(null);
  const handleDelete = (id: string) => {
    if (!canDelete || deletingRef.current.has(id)) return;
    const item = media.find(m => m.id === id);
    if (item) setPendingDelete(item);
  };
  const confirmDelete = async (item: MediaItem) => {
    setPendingDelete(null);
    const id = item.id;
    if (!canDelete || deletingRef.current.has(id)) return;
    deletingRef.current.add(id);
    setDeletingIds(new Set(deletingRef.current));
    try {
      await deleteSermon(supabase, id);
      setMedia(items => items.filter(m => m.id !== id));
      if (playingItem?.id === id) setPlayingItem(null);
      if (shareItem?.id === id) setShareItem(null);
      showToast(`"${item.title}" deleted from the media library.`);
    } catch (err) {
      console.error("Delete failed:", err);
      // deleteSermon throws its own plain guidance; any other error text stays in the console.
      const message = err instanceof Error && /^(No video was deleted|This video is still selected)/.test(err.message) ? err.message : "The video could not be deleted. Try again.";
      showToast("⚠ " + message);
    } finally {
      deletingRef.current.delete(id);
      setDeletingIds(new Set(deletingRef.current));
    }
  };

  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const withdrawingRef = useRef(false);
  async function removeFromWebsite(item: MediaItem) {
    if (!canPublish || withdrawingRef.current) return;
    if (!window.confirm(`Remove "${item.title}" from the website? It will become a private draft. The original video will be kept.`)) return;
    withdrawingRef.current = true; setWithdrawing(item.id);
    try {
      await withdrawRecording(supabase, item.id);
      setMedia(items => items.map(row => row.id === item.id ? {...row,publication_status:"draft"} : row));
      if (shareItem?.id === item.id) setShareItem(null);
      if (playingItem?.id === item.id) setPlayingItem(null);
      showToast("Removed from the website. Kept as a private draft; the original video is unchanged.");
    } catch (error) { showToast((error as Error).message); }
    finally { withdrawingRef.current = false; setWithdrawing(null); }
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex min-w-0 items-center gap-1">
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 italic flex items-center gap-2">
              <Video className="text-pulse-700" size={24} />
              Recordings
            </h1>
            <PulseHint label="Recordings">Save a draft for review. Remove from website returns a published recording to drafts and keeps the original video.</PulseHint>
          </div>
          <p className="text-sm text-slate-500">Sermons on the website.</p>
        </div>
        {canUpload && (
          <button data-h-step="Choose Add recording for a new video. Check for an existing draft first. Saving a draft keeps it off the public site." onClick={() => { setEditingItem(null); setToast(null); setSaveNotice(null); setModalOpen(true); }} className="flex items-center gap-2 px-6 py-2.5 bg-pulse-700 hover:bg-pulse-800 text-white rounded-xl font-bold transition-all shadow-lg shadow-pulse-600/20 hover:scale-[1.02]">
            <Upload size={18} />
            Add recording
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden animate-pulse">
              <div className="aspect-video bg-slate-200 dark:bg-slate-700" />
              <div className="p-5 space-y-3">
                <div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-3/4" />
                <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {media.map((item) => (
            <div key={item.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden group hover:shadow-xl transition-all h-full flex flex-col">
              <div className="aspect-video bg-slate-100 dark:bg-slate-800 relative overflow-hidden">
                 <img
                   src={item.thumbnail_url || "/pastor-amos-2026.jpg"}
                   alt={item.title}
                   className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700 opacity-60 dark:opacity-40"
                 />
                 <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900/40 backdrop-blur-[2px]">
                    <button
                      onClick={() => setPlayingItem(item)}
                      className="w-12 h-12 bg-white text-pulse-700 rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
                    >
                       <Play size={20} className="fill-pulse-700 ml-1" />
                    </button>
                 </div>
                 {item.duration && (
                   <div className="absolute bottom-3 right-3 px-2 py-0.5 bg-black/60 backdrop-blur-md text-white text-[10px] font-bold rounded">
                      {item.duration}
                   </div>
                 )}
              </div>
              <div className="p-5 flex-1 flex flex-col">
                 <div className="flex items-start justify-between mb-2">
                    <h3 className="font-bold text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug group-hover:text-pulse-700 transition-colors">
                      {item.title}
                      <span className="block text-xs font-normal text-pulse-700">{item.publication_status === "draft" ? "Draft · private" : "Published"}</span>
                    </h3>
                    {(canPublish || item.publication_status === "draft") && <MediaActionDropdown
                      deleting={deletingIds.has(item.id)}
                      onEdit={() => { setEditingItem(item); setToast(null); setSaveNotice(null); setModalOpen(true); }}
                      onDelete={() => handleDelete(item.id)}
                    />}
                 </div>
                 {canPublish && item.publication_status === "published" && <button type="button" disabled={withdrawing !== null} onClick={() => void removeFromWebsite(item)} className="mb-3 min-h-11 rounded-lg border border-pulse-700 px-3 text-sm font-semibold text-pulse-900 disabled:opacity-50">{withdrawing === item.id ? "Removing…" : "Remove from website"}</button>}
                 <p className="text-xs text-slate-500 mb-4">{[item.preacher, formatPreached(item.date_preached)].filter(Boolean).join(" • ")}</p>
                 <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-slate-400">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                       <span className="px-2 py-0.5 bg-pulse-50 dark:bg-pulse-900/20 text-pulse-700 dark:text-pulse-400 rounded text-[10px] font-bold uppercase">{item.category}</span>
                    </div>
                    <div className="flex items-center gap-3">
                       {item.publication_status !== "draft" && <button onClick={() => setShareItem(item)} className="hover:text-pulse-600 transition-colors"><Share2 size={14} /></button>}
                       {canDelete && (
                         <button disabled={deletingIds.has(item.id)} aria-label={`Delete ${item.title}`} onClick={() => handleDelete(item.id)} className="hover:text-red-500 transition-colors disabled:opacity-50">{deletingIds.has(item.id) ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}</button>
                       )}
                    </div>
                 </div>
              </div>
            </div>
          ))}

          {canUpload && (
            <button onClick={() => { setEditingItem(null); setToast(null); setSaveNotice(null); setModalOpen(true); }} className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col items-center justify-center gap-4 text-slate-300 dark:text-slate-700 hover:border-pulse-400 hover:text-pulse-600 transition-all p-12 h-full min-h-[300px]">
               <div className="w-12 h-12 rounded-full border-2 border-dashed border-current flex items-center justify-center">
                  <Upload size={24} />
               </div>
               <span className="font-bold text-sm tracking-widest uppercase">Add recording</span>
            </button>
          )}
        </div>
      )}

      {!loading && media.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
          <p className="text-slate-400 font-medium">No recordings yet.</p>
          {canUpload && <p className="text-xs text-slate-300 mt-1">Add a recording and save it as a draft to start.</p>}
        </div>
      )}

      {/* Modals */}
      {modalOpen && (
        <MediaModal
          item={editingItem}
          onClose={() => { setModalOpen(false); setEditingItem(null); }}
          onSave={handleSave}
          notice={saveNotice}
          canPublish={canPublish}
          saving={saving}
        />
      )}

      {shareItem && <SharePopover item={shareItem} onClose={() => setShareItem(null)} />}

      {/* Play Preview Modal */}
      {playingItem && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setPlayingItem(null)}>
          <div className="bg-slate-900 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300" onClick={(e) => e.stopPropagation()}>
            <div className="aspect-video bg-slate-800 relative flex items-center justify-center">
              {youtubeId(playingItem.youtube_url || playingItem.video_url) ? <iframe
                title={playingItem.title} className="h-full w-full" allow="encrypted-media; picture-in-picture" allowFullScreen
                src={`https://www.youtube-nocookie.com/embed/${youtubeId(playingItem.youtube_url || playingItem.video_url)}`} /> :
                safeHttps(playingItem.youtube_url || playingItem.video_url) ? <video controls className="h-full w-full" src={safeHttps(playingItem.youtube_url || playingItem.video_url)!} /> :
                <p className="p-6 text-white">This draft does not have a video link yet.</p>}

            </div>
            <div className="p-6 flex items-center justify-between">
              <div>
                <p className="font-bold text-white">{playingItem.preacher}</p>
                <p className="text-xs text-slate-400">{[formatPreached(playingItem.date_preached), playingItem.duration].filter(Boolean).join(" • ")}</p>
              </div>
              <button onClick={() => setPlayingItem(null)} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-white font-bold text-sm transition-all">Close</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        title="Delete this sermon? This can’t be undone."
        detail={pendingDelete ? `“${pendingDelete.title}” will be removed from the media library. The original video on YouTube or in storage is kept.` : undefined}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => { if (pendingDelete) void confirmDelete(pendingDelete); }}
      />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-5 py-3 bg-slate-900 dark:bg-white dark:text-slate-900 text-white rounded-xl shadow-2xl font-bold text-sm animate-in slide-in-from-bottom-4 fade-in duration-300">
          {toast}
        </div>
      )}
    </div>
  );
}
