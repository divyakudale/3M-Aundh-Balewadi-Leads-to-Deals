import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Check, Download, Eye, FileText, Pencil, Plus, RefreshCw, RotateCcw, Trash2, Upload, UserPlus, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { DEFAULT_ADVISORS, DEFAULT_SETTINGS, PDF_AND_CATALOG_SERVICES } from '../lib/defaults';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  createStaffAuthAccount,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  deletePdfFromFirestore,
  fetchPdfFromFirestore,
  formatFileSize,
  triggerBlobDownload,
  uploadPdfToFirestore,
} from '../lib/mediaStorage';
import { ALL_ROLES, canManageUsersAndSettings, formatRoleLabel, ROLE_LABELS } from '../lib/permissions';
import { cleanPhone10, formatFullDateTime, isValidPhone10, SEGMENT_LABELS, todayIso } from '../lib/utils';
import type { ActivityLog, MediaItem, TrashItem, UserProfile, UserRole } from '../types/crm';

export const SettingsPage: React.FC = () => {
  const { profile } = useAuth();
  const { settings, refreshSettings } = useCRMData();

  const [tab, setTab] = useState<'studio' | 'services' | 'templates' | 'team' | 'trash' | 'activity' | 'backup'>('studio');
  const [savedNotice, setSavedNotice] = useState('');

  // Local editable copies
  const [studio, setStudio] = useState(settings.studio);
  const [advisorsInput, setAdvisorsInput] = useState((settings.advisors || DEFAULT_ADVISORS).join(', '));
  const [bays, setBays] = useState(settings.bays);
  const [monthlyTarget, setMonthlyTarget] = useState(settings.monthlyTarget);
  const [followupRules, setFollowupRules] = useState(settings.followupRules);
  const [services, setServices] = useState(settings.services);
  const [templates, setTemplates] = useState(settings.templates);
  const [media, setMedia] = useState(settings.media);

  // Add custom template & media inputs
  const [newTplName, setNewTplName] = useState('');
  const [newTplText, setNewTplText] = useState('');
  const [newMediaTitle, setNewMediaTitle] = useState('');
  const [newMediaType, setNewMediaType] = useState<MediaItem['type']>('brochure');
  const [newMediaUrl, setNewMediaUrl] = useState('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [showAddLinkForm, setShowAddLinkForm] = useState(false);

  // Team management & Google invites
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [invitesList, setInvitesList] = useState<{ id: string; name: string; email: string; phone?: string; role: UserRole; active: boolean }[]>([]);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('staff');
  const [inviteMsg, setInviteMsg] = useState('');

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('staff');
  const [teamMsg, setTeamMsg] = useState('');

  // Inline edit / delete state for team & invites
  const [editingUserUid, setEditingUserUid] = useState<string | null>(null);
  const [editingUserName, setEditingUserName] = useState('');
  const [editingUserPhone, setEditingUserPhone] = useState('');
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [editingInviteId, setEditingInviteId] = useState<string | null>(null);
  const [editingInviteName, setEditingInviteName] = useState('');
  const [editingInvitePhone, setEditingInvitePhone] = useState('');
  const [editingInviteRole, setEditingInviteRole] = useState<UserRole>('staff');

  // Trash & Activity
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [activityFilter, setActivityFilter] = useState('');

  // Backup restore
  const [restoreFileData, setRestoreFileData] = useState<Record<string, unknown[]> | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    setStudio(settings.studio);
    setAdvisorsInput((settings.advisors || DEFAULT_ADVISORS).join(', '));
    setBays(settings.bays);
    setMonthlyTarget(settings.monthlyTarget);
    setFollowupRules(settings.followupRules);
    setServices(settings.services);
    setTemplates(settings.templates);
    setMedia(settings.media);
  }, [settings]);

  const loadAdminLists = async () => {
    try {
      const [uSnap, iSnap, tSnap, aSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'staffInvites'), limit(100))),
        getDocs(query(collection(db, 'trash'), limit(100))),
        getDocs(query(collection(db, 'activity'), orderBy('createdAt', 'desc'), limit(150))),
      ]);
      const uList: UserProfile[] = [];
      uSnap.forEach((d) => uList.push({ uid: d.id, ...(d.data() as Omit<UserProfile, 'uid'>) }));
      setUsersList(uList);

      const iList: { id: string; name: string; email: string; phone?: string; role: UserRole; active: boolean }[] = [];
      iSnap.forEach((d) => iList.push({ id: d.id, ...(d.data() as { name: string; email: string; phone?: string; role: UserRole; active: boolean }) }));
      setInvitesList(iList);

      const tList: TrashItem[] = [];
      tSnap.forEach((d) => tList.push({ id: d.id, ...(d.data() as Omit<TrashItem, 'id'>) }));
      setTrashItems(tList);

      const aList: ActivityLog[] = [];
      aSnap.forEach((d) => aList.push({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }));
      setActivityLogs(aList);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'settings/admin');
    }
  };

  const canAccessSettings = canManageUsersAndSettings(profile?.role);

  useEffect(() => {
    if (!canAccessSettings) return;
    void loadAdminLists();
  }, [canAccessSettings]);

  const flash = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 2500);
  };

  const saveStudioAndBays = async (e: React.FormEvent) => {
    e.preventDefault();
    const ts = serverTimestamp();
    const advisorsList = advisorsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await Promise.all([
      setDoc(doc(db, 'settings', 'studio'), { ...studio, updatedAt: ts }),
      setDoc(doc(db, 'settings', 'advisors'), {
        list: advisorsList.length > 0 ? advisorsList : DEFAULT_ADVISORS,
        updatedAt: ts,
      }),
      setDoc(doc(db, 'settings', 'bays'), { ...bays, updatedAt: ts }),
      setDoc(doc(db, 'settings', 'targets'), { monthlyTarget, updatedAt: ts }),
      setDoc(doc(db, 'settings', 'followupRules'), { rules: followupRules, updatedAt: ts }),
    ]);
    await refreshSettings();
    flash('Studio, advisors & rules saved.');
  };

  const syncAundhBalewadiStudioDefaults = async () => {
    const ts = serverTimestamp();
    setStudio(DEFAULT_SETTINGS.studio);
    setAdvisorsInput(DEFAULT_ADVISORS.join(', '));
    await Promise.all([
      setDoc(doc(db, 'settings', 'studio'), { ...DEFAULT_SETTINGS.studio, updatedAt: ts }),
      setDoc(doc(db, 'settings', 'advisors'), { list: DEFAULT_ADVISORS, updatedAt: ts }),
    ]);
    await refreshSettings();
    flash('Synced Aundh Balewadi store details from Quotation Maker.');
  };

  const saveServices = async () => {
    await setDoc(doc(db, 'settings', 'services'), {
      list: services,
      updatedAt: serverTimestamp(),
    });
    await refreshSettings();
    flash('Services & segment pricing saved.');
  };

  const syncPdfAndCatalogServices = async () => {
    const existingNames = new Set(PDF_AND_CATALOG_SERVICES.map((s) => s.name.toLowerCase()));
    const customExtras = services.filter((s) => !existingNames.has(s.name.toLowerCase()));
    const merged = [...PDF_AND_CATALOG_SERVICES, ...customExtras];
    setServices(merged);
    await setDoc(doc(db, 'settings', 'services'), {
      list: merged,
      updatedAt: serverTimestamp(),
    });
    await refreshSettings();
    flash('Synced all PDF & Quotation Maker services.');
  };

  const saveTemplatesAndMedia = async () => {
    const ts = serverTimestamp();
    await Promise.all([
      setDoc(doc(db, 'settings', 'templates'), { map: templates, updatedAt: ts }),
      setDoc(doc(db, 'settings', 'media'), { list: media, updatedAt: ts }),
    ]);
    await refreshSettings();
    flash('Templates & media links saved.');
  };

  const handleAddMediaLink = async () => {
    const title = newMediaTitle.trim();
    const url = newMediaUrl.trim();
    if (!title || !url) return;
    const nextMedia: MediaItem[] = [
      ...media,
      {
        id: `media_${Date.now()}`,
        title,
        type: newMediaType,
        url,
      },
    ];
    setMedia(nextMedia);
    setNewMediaTitle('');
    setNewMediaUrl('');
    setShowAddLinkForm(false);
    await setDoc(doc(db, 'settings', 'media'), { list: nextMedia, updatedAt: serverTimestamp() });
    await refreshSettings();
    flash('Media link added.');
  };

  const handleUploadPdfFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !profile) return;
    const files = Array.from(fileList);
    setUploadError('');
    setUploadingPdf(true);
    setUploadProgress(0);

    try {
      let currentMedia = [...media];
      for (let i = 0; i < files.length; i += 1) {
        const f = files[i];
        const uploadedItem = await uploadPdfToFirestore({
          file: f,
          title: files.length === 1 ? newMediaTitle : undefined,
          type: newMediaType,
          uid: profile.uid,
          onProgress: (pct) => {
            const overall = Math.round(((i + pct / 100) / files.length) * 100);
            setUploadProgress(overall);
          },
        });
        currentMedia = [...currentMedia, uploadedItem];
      }
      setMedia(currentMedia);
      setNewMediaTitle('');
      await setDoc(doc(db, 'settings', 'media'), {
        list: currentMedia,
        updatedAt: serverTimestamp(),
      });
      await refreshSettings();
      flash(files.length === 1 ? 'PDF uploaded & saved to Media Library.' : `${files.length} PDFs uploaded & saved.`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'PDF upload failed.');
    } finally {
      setUploadingPdf(false);
      setUploadProgress(0);
    }
  };

  const handleDeleteMediaItem = async (idx: number) => {
    const target = media[idx];
    const nextMedia = media.filter((_, i) => i !== idx);
    setMedia(nextMedia);
    if (target?.fileId) {
      await deletePdfFromFirestore(target.fileId);
    }
    await setDoc(doc(db, 'settings', 'media'), {
      list: nextMedia,
      updatedAt: serverTimestamp(),
    });
    await refreshSettings();
    flash('Removed from Media Library.');
  };

  const handleDownloadUploadedPdf = async (m: MediaItem) => {
    if (!m.fileId) return;
    try {
      const pdf = await fetchPdfFromFirestore(m.fileId);
      triggerBlobDownload(pdf.blob, pdf.fileName);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not open PDF.');
    }
  };

  const handleAddCustomTemplate = () => {
    const rawKey = newTplName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const text = newTplText.trim();
    if (!rawKey || !text) return;
    setTemplates({ ...templates, [rawKey]: text });
    setNewTplName('');
    setNewTplText('');
  };

  const handleInviteGoogleStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setInviteMsg('');
    const emailLower = inviteEmail.trim().toLowerCase();
    const phone10 = invitePhone.trim() ? cleanPhone10(invitePhone) : '';
    if (!inviteName.trim() || !emailLower.includes('@')) {
      setInviteMsg('Enter a valid name and Google email address.');
      return;
    }
    if (invitePhone.trim() && !isValidPhone10(phone10)) {
      setInviteMsg('Enter a valid 10-digit WhatsApp number or leave it blank.');
      return;
    }
    try {
      const inviteRef = doc(db, 'staffInvites', emailLower);
      const existingInvite = await getDoc(inviteRef);
      if (existingInvite.exists()) {
        await updateDoc(inviteRef, {
          name: inviteName.trim(),
          phone: phone10,
          role: inviteRole,
          active: true,
        });
      } else {
        await setDoc(inviteRef, {
          name: inviteName.trim(),
          email: emailLower,
          ...(phone10 ? { phone: phone10 } : {}),
          role: inviteRole,
          active: true,
          invitedBy: profile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'invite_user',
        entity: 'user',
        entityId: emailLower,
        summary: `Invited ${inviteName.trim()} (${emailLower}) as ${inviteRole}`,
      });
      setInviteName('');
      setInviteEmail('');
      setInvitePhone('');
      setInviteMsg(`Invited ${emailLower}. They can now sign in with "Continue with Google"!`);
      await loadAdminLists();
    } catch (err) {
      setInviteMsg(err instanceof Error ? err.message : 'Failed to create invite');
    }
  };

  const removeInvite = async (emailKey: string) => {
    await deleteDoc(doc(db, 'staffInvites', emailKey));
    await loadAdminLists();
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamMsg('');
    const phone10 = newPhone.trim() ? cleanPhone10(newPhone) : '';
    if (!newName.trim() || !newEmail.trim() || newPass.length < 6) {
      setTeamMsg('Name, email, and password (6+ chars) are required.');
      return;
    }
    if (newPhone.trim() && !isValidPhone10(phone10)) {
      setTeamMsg('Enter a valid 10-digit WhatsApp number or leave it blank.');
      return;
    }
    try {
      const uid = await createStaffAuthAccount(newEmail.trim(), newPass);
      await setDoc(doc(db, 'users', uid), {
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        ...(phone10 ? { phone: phone10 } : {}),
        role: newRole,
        active: true,
        language: 'en',
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'team', uid), {
        name: newName.trim(),
        ...(phone10 ? { phone: phone10 } : {}),
        role: newRole,
        active: true,
      });
      if (profile) {
        await logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'create_user',
          entity: 'user',
          entityId: uid,
          summary: `Created ${newRole} account for ${newName.trim()}`,
        });
      }
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPass('');
      setTeamMsg('Team account created!');
      await loadAdminLists();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setTeamMsg(
          'Enable Email/Password sign-in in Firebase Console → Authentication → Sign-in method, then try again.'
        );
      } else {
        setTeamMsg(msg);
      }
    }
  };

  const isBootstrapAdminUser = (u: UserProfile) =>
    u.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  const isProtectedUser = (u: UserProfile) =>
    isBootstrapAdminUser(u) || u.uid === profile?.uid;

  const toggleUserActive = async (u: UserProfile) => {
    if (isProtectedUser(u) && u.active) {
      flash('Primary admin / current account cannot be deactivated.');
      return;
    }
    const next = !u.active;
    await updateDoc(doc(db, 'users', u.uid), { active: next });
    await setDoc(doc(db, 'team', u.uid), { name: u.name, ...(u.phone ? { phone: u.phone } : {}), role: u.role, active: next });
    if (profile) {
      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'edit_user',
        entity: 'user',
        entityId: u.uid,
        summary: `${next ? 'Activated' : 'Disabled'} ${u.name} (${formatRoleLabel(u.role)})`,
      });
    }
    await loadAdminLists();
    flash(`${u.name} marked ${next ? 'Active' : 'Disabled'}.`);
  };

  const changeUserRole = async (u: UserProfile, role: UserRole) => {
    if (isBootstrapAdminUser(u) && role !== 'admin') {
      flash('Primary admin account must keep the Admin role.');
      return;
    }
    await updateDoc(doc(db, 'users', u.uid), { role });
    await setDoc(doc(db, 'team', u.uid), { name: u.name, ...(u.phone ? { phone: u.phone } : {}), role, active: u.active });
    if (profile) {
      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'edit_user',
        entity: 'user',
        entityId: u.uid,
        summary: `Updated ${u.name} role to ${formatRoleLabel(role)}`,
      });
    }
    await loadAdminLists();
    flash(`Updated ${u.name} to ${formatRoleLabel(role)}.`);
  };

  const saveEditedUserName = async (u: UserProfile) => {
    const trimmed = editingUserName.trim().slice(0, 100);
    if (!trimmed) return;
    const phone10 = editingUserPhone.trim() ? cleanPhone10(editingUserPhone) : '';
    if (editingUserPhone.trim() && !isValidPhone10(phone10)) {
      flash('Enter a valid 10-digit WhatsApp number or leave blank.');
      return;
    }
    await updateDoc(doc(db, 'users', u.uid), { name: trimmed, phone: phone10 });
    await setDoc(doc(db, 'team', u.uid), { name: trimmed, ...(phone10 ? { phone: phone10 } : {}), role: u.role, active: u.active });
    if (profile) {
      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'edit_user',
        entity: 'user',
        entityId: u.uid,
        summary: `Updated team member ${trimmed}${phone10 ? ` (${phone10})` : ''}`,
      });
    }
    setEditingUserUid(null);
    setEditingUserName('');
    setEditingUserPhone('');
    await loadAdminLists();
    flash('Team member updated.');
  };

  const deleteTeamMember = async (u: UserProfile) => {
    if (isProtectedUser(u)) {
      flash('Primary admin / current account cannot be deleted.');
      return;
    }
    await deleteDoc(doc(db, 'users', u.uid));
    await deleteDoc(doc(db, 'team', u.uid)).catch(() => {});
    if (u.email) {
      await deleteDoc(doc(db, 'staffInvites', u.email.toLowerCase())).catch(() => {});
    }
    if (profile) {
      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'delete_user',
        entity: 'user',
        entityId: u.uid,
        summary: `Removed team member ${u.name} (${u.email})`,
      });
    }
    setConfirmDeleteUid(null);
    await loadAdminLists();
    flash(`Deleted ${u.name} from team.`);
  };

  const saveEditedInvite = async (inviteId: string) => {
    const trimmed = editingInviteName.trim().slice(0, 100);
    if (!trimmed) return;
    const phone10 = editingInvitePhone.trim() ? cleanPhone10(editingInvitePhone) : '';
    await updateDoc(doc(db, 'staffInvites', inviteId), {
      name: trimmed,
      phone: phone10,
      role: editingInviteRole,
    });
    setEditingInviteId(null);
    await loadAdminLists();
    flash('Invite updated.');
  };

  const restoreTrashItem = async (item: TrashItem) => {
    const col = item.entity === 'lead' ? 'leads' : item.entity === 'quotation' ? 'quotations' : 'customers';
    await updateDoc(doc(db, col, item.originalId), {
      deleted: false,
      updatedAt: serverTimestamp(),
    });
    if (item.entity === 'lead') {
      const phone10 = cleanPhone10(String(item.data?.phone || ''));
      if (isValidPhone10(phone10)) {
        const existingPhone = await getDoc(doc(db, 'phones', phone10)).catch(() => null);
        if (!existingPhone?.exists()) {
          await setDoc(doc(db, 'phones', phone10), {
            leadId: item.originalId,
            name: String(item.data?.name || 'Lead').slice(0, 120),
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    }
    await deleteDoc(doc(db, 'trash', item.id));
    await loadAdminLists();
    flash(`Restored ${item.entity}.`);
  };

  const emptyTrash = async () => {
    for (const tItem of trashItems) {
      const col = tItem.entity === 'lead' ? 'leads' : tItem.entity === 'quotation' ? 'quotations' : 'customers';
      await deleteDoc(doc(db, col, tItem.originalId)).catch(() => {});
      if (tItem.entity === 'lead') {
        const phone10 = cleanPhone10(String(tItem.data?.phone || ''));
        if (isValidPhone10(phone10)) {
          const pSnap = await getDoc(doc(db, 'phones', phone10)).catch(() => null);
          if (pSnap?.exists() && pSnap.data()?.leadId === tItem.originalId) {
            await deleteDoc(doc(db, 'phones', phone10)).catch(() => {});
          }
        }
      }
      await deleteDoc(doc(db, 'trash', tItem.id));
    }
    await loadAdminLists();
    flash('Recycle bin emptied.');
  };

  const downloadBackupJson = async () => {
    const cols = ['leads', 'customers', 'appointments', 'quotations', 'payments', 'referrals', 'settings'];
    const dump: Record<string, unknown[]> = {};
    for (const c of cols) {
      const snap = await getDocs(query(collection(db, c), limit(500)));
      dump[c] = snap.docs.map((d) => ({ _id: d.id, ...d.data() }));
    }
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `3M_Aundh_Balewadi_CRM_Backup_${todayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRestoreFileData(JSON.parse(text));
  };

  const confirmRestoreBackup = async () => {
    if (!restoreFileData) return;
    setRestoring(true);
    try {
      const restorable = ['leads', 'customers', 'appointments', 'quotations'];
      for (const col of restorable) {
        const docs = restoreFileData[col];
        if (!Array.isArray(docs)) continue;
        for (const item of docs.slice(0, 200)) {
          const rec = { ...(item as Record<string, unknown>) };
          const id = String(rec._id || '');
          delete rec._id;
          if (!id) continue;
          rec.createdAt = serverTimestamp();
          rec.updatedAt = serverTimestamp();
          await setDoc(doc(db, col, id), rec, { merge: true });
        }
      }
      setRestoreFileData(null);
      flash('Backup restored cleanly.');
    } finally {
      setRestoring(false);
    }
  };

  if (!canAccessSettings) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20 p-6 text-center text-sm text-red-700 dark:text-red-300">
        Access restricted: Settings is visible only to Owner, Co-Owner, and Admin accounts.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Studio Settings &amp; Administration
          </h1>
          <p className="text-xs text-slate-500">Owner, Co-Owner &amp; Admin configuration, team, bin, audit log &amp; backup</p>
        </div>
        {savedNotice && (
          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {savedNotice}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'studio', label: 'Studio & Bays' },
          { id: 'services', label: 'Services' },
          { id: 'templates', label: 'Templates & Media' },
          { id: 'team', label: 'Team' },
          { id: 'trash', label: `Recycle Bin (${trashItems.length})` },
          { id: 'activity', label: 'Activity Log' },
          { id: 'backup', label: 'Backup' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
              tab === t.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'studio' && (
        <form onSubmit={saveStudioAndBays} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold uppercase text-slate-500">Store Profile (Aundh Balewadi)</span>
            <button
              type="button"
              onClick={() => void syncAundhBalewadiStudioDefaults()}
              className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync Quotation Maker Store Details
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Studio Name</label>
              <input type="text" value={studio.name} onChange={(e) => setStudio({ ...studio, name: e.target.value })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Studio Phone(s)</label>
              <input type="text" value={studio.phone} onChange={(e) => setStudio({ ...studio, phone: e.target.value })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Studio Email</label>
              <input type="email" value={studio.email || ''} onChange={(e) => setStudio({ ...studio, email: e.target.value })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">GSTIN</label>
              <input type="text" value={studio.gstin || ''} onChange={(e) => setStudio({ ...studio, gstin: e.target.value })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Address</label>
              <input type="text" value={studio.address} onChange={(e) => setStudio({ ...studio, address: e.target.value })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Google Maps Link</label>
              <input type="url" value={studio.mapsLink} onChange={(e) => setStudio({ ...studio, mapsLink: e.target.value })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Google Review Link</label>
              <input type="url" value={studio.reviewLink} onChange={(e) => setStudio({ ...studio, reviewLink: e.target.value })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Attended By Advisors (comma-separated)</label>
              <input
                type="text"
                value={advisorsInput}
                onChange={(e) => setAdvisorsInput(e.target.value)}
                placeholder="OK, Saurabh, Laxman, Divya"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium mb-1">Bay Count</label>
              <input type="number" min={1} max={15} value={bays.bayCount} onChange={(e) => setBays({ ...bays, bayCount: Number(e.target.value) || 1 })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Slot Minutes</label>
              <input type="number" min={30} max={480} step={30} value={bays.slotMinutes} onChange={(e) => setBays({ ...bays, slotMinutes: Number(e.target.value) || 120 })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Monthly Won Target</label>
              <input type="number" min={1} value={monthlyTarget} onChange={(e) => setMonthlyTarget(Number(e.target.value) || 1)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase text-slate-500 mb-2">Stage Follow-up Days</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {Object.entries(followupRules).map(([stage, days]) => (
                <div key={stage}>
                  <label className="block text-[11px] text-slate-500 mb-1">{stage}</label>
                  <input
                    type="number"
                    min={0}
                    value={days}
                    onChange={(e) => setFollowupRules({ ...followupRules, [stage]: Number(e.target.value) || 0 })}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 font-mono text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <button type="submit" className="min-h-[44px] px-5 rounded-lg bg-red-600 text-white text-sm font-semibold">
            Save Studio Settings
          </button>
        </form>
      )}

      {tab === 'services' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold">Services &amp; Treatments Catalog ({services.length})</h3>
              <p className="text-xs text-slate-500">Edit Small / Medium / Large / X-Large pricing or add custom treatments</p>
            </div>
            <button
              type="button"
              onClick={() => void syncPdfAndCatalogServices()}
              className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync PDF &amp; Catalog Services
            </button>
          </div>

          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            {services.map((svc, idx) => (
              <div key={svc.id || idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
                <div className="col-span-2 sm:col-span-3">
                  <label className="block text-[10px] text-slate-400 uppercase mb-0.5">Service Name</label>
                  <input
                    type="text"
                    value={svc.name}
                    onChange={(e) => {
                      const next = [...services];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setServices(next);
                    }}
                    className="w-full min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-slate-400 uppercase mb-0.5">Category</label>
                  <input
                    type="text"
                    value={svc.category || ''}
                    onChange={(e) => {
                      const next = [...services];
                      next[idx] = { ...next[idx], category: e.target.value };
                      setServices(next);
                    }}
                    placeholder="Ceramic & Graphene"
                    className="w-full min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 uppercase mb-0.5">Unit</label>
                  <select
                    value={svc.unit}
                    onChange={(e) => {
                      const next = [...services];
                      next[idx] = { ...next[idx], unit: e.target.value as 'job' | 'sqft' | 'piece' };
                      setServices(next);
                    }}
                    className="w-full min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5"
                  >
                    <option value="job">job</option>
                    <option value="sqft">sqft</option>
                    <option value="piece">piece</option>
                  </select>
                </div>
                {(['small', 'medium', 'large', 'xlarge'] as const).map((seg) => (
                  <div key={seg} className="sm:col-span-1">
                    <label className="block text-[10px] text-slate-400 uppercase mb-0.5">{SEGMENT_LABELS[seg]}</label>
                    <input
                      type="number"
                      value={svc.prices[seg] ?? 0}
                      onChange={(e) => {
                        const next = [...services];
                        next[idx] = {
                          ...next[idx],
                          prices: { ...next[idx].prices, [seg]: Number(e.target.value) || 0 },
                        };
                        setServices(next);
                      }}
                      className="w-full min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 font-mono"
                    />
                  </div>
                ))}
                <div className="flex justify-end sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => setServices(services.filter((_, i) => i !== idx))}
                    className="min-h-[36px] px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 inline-flex items-center gap-1"
                    aria-label="Remove service"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                setServices([
                  ...services,
                  {
                    id: `svc_${Date.now()}`,
                    category: 'Custom Treatments',
                    name: 'New 3M Treatment',
                    unit: 'job',
                    prices: { small: 5000, medium: 6000, large: 7500, xlarge: 9000 },
                  },
                ])
              }
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Custom Service / Treatment
            </button>
            <button type="button" onClick={() => void saveServices()} className="min-h-[42px] px-4 rounded-lg bg-red-600 text-white text-xs font-semibold">
              Save Pricing
            </button>
          </div>
        </div>
      )}

      {tab === 'templates' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-6">
          {/* Editable Media Library (Upload PDFs directly + optional links) */}
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase text-slate-500">
                Brochures, Catalogues &amp; Price List PDFs
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload PDF files directly from your phone or computer. Staff can view, download, and share them with customers in 1 tap.
              </p>
            </div>

            {/* Direct PDF Uploader */}
            <div className="rounded-xl border-2 border-dashed border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-red-600" />
                <span>Upload Brochure / Catalogue / Price List PDF</span>
              </div>

              {uploadError && (
                <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/50 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {uploadError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={newMediaTitle}
                  onChange={(e) => setNewMediaTitle(e.target.value)}
                  placeholder="PDF Title (optional — auto-uses file name)"
                  className="sm:col-span-5 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
                />
                <select
                  value={newMediaType}
                  onChange={(e) => setNewMediaType(e.target.value as MediaItem['type'])}
                  className="sm:col-span-3 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                >
                  <option value="brochure">Brochure (PDF)</option>
                  <option value="catalogue">Catalogue (PDF)</option>
                  <option value="pricelist">Price List (PDF)</option>
                  <option value="other">Other PDF</option>
                </select>
                <label
                  className={`sm:col-span-4 min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    uploadingPdf ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingPdf ? `Uploading ${uploadProgress}%...` : 'Choose & Upload PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    disabled={uploadingPdf}
                    onChange={(e) => {
                      void handleUploadPdfFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500">
                Supports single or multiple PDF files up to 15 MB each. Stored securely inside your studio database.
              </p>
            </div>

            {/* Existing Uploaded PDFs & Media Items */}
            <div className="space-y-2">
              {media.map((m, idx) => {
                const isUploadedPdf = Boolean(m.fileId);
                return (
                  <div
                    key={m.id || idx}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={m.title}
                      onChange={(e) => {
                        const n = [...media];
                        n[idx] = { ...n[idx], title: e.target.value };
                        setMedia(n);
                      }}
                      placeholder="Button Title"
                      className="sm:col-span-4 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium"
                    />
                    <select
                      value={m.type}
                      onChange={(e) => {
                        const n = [...media];
                        n[idx] = { ...n[idx], type: e.target.value as MediaItem['type'] };
                        setMedia(n);
                      }}
                      className="sm:col-span-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                    >
                      <option value="pricelist">Price List</option>
                      <option value="brochure">Brochure</option>
                      <option value="catalogue">Catalogue</option>
                      <option value="video">Video</option>
                      <option value="location">Location</option>
                      <option value="review">Review</option>
                      <option value="other">Other</option>
                    </select>

                    {isUploadedPdf ? (
                      <div className="sm:col-span-5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 min-h-[38px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 text-[10px] font-bold shrink-0 inline-flex items-center gap-1">
                            <FileText className="w-3 h-3" /> PDF
                          </span>
                          <span className="text-xs text-slate-700 dark:text-slate-200 truncate">
                            {m.fileName || 'document.pdf'}
                          </span>
                          {m.sizeBytes ? (
                            <span className="text-[11px] font-mono text-slate-400 shrink-0">
                              {formatFileSize(m.sizeBytes)}
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDownloadUploadedPdf(m)}
                          className="text-xs font-semibold text-red-600 hover:underline inline-flex items-center gap-1 shrink-0"
                          title="Download / View PDF"
                        >
                          <Eye className="w-3.5 h-3.5" /> Open
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={m.url}
                        onChange={(e) => {
                          const n = [...media];
                          n[idx] = { ...n[idx], url: e.target.value };
                          setMedia(n);
                        }}
                        placeholder="https://... or ./assets/..."
                        className="sm:col-span-5 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => void handleDeleteMediaItem(idx)}
                      className="sm:col-span-1 min-h-[38px] rounded-lg border border-red-200 dark:border-red-900 text-red-600 flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/30"
                      aria-label="Delete media item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Optional external link adder (Maps / Review / Video) */}
            <div>
              <button
                type="button"
                onClick={() => setShowAddLinkForm((v) => !v)}
                className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                {showAddLinkForm ? 'Hide External Link Form' : 'Optional: Add Maps / Video / Review Link'}
              </button>

              {showAddLinkForm && (
                <div className="mt-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={newMediaTitle}
                    onChange={(e) => setNewMediaTitle(e.target.value)}
                    placeholder="Title (e.g. Demo Video)"
                    className="sm:col-span-3 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                  />
                  <select
                    value={newMediaType}
                    onChange={(e) => setNewMediaType(e.target.value as MediaItem['type'])}
                    className="sm:col-span-2 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                  >
                    <option value="video">Video</option>
                    <option value="location">Location</option>
                    <option value="review">Review</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="text"
                    value={newMediaUrl}
                    onChange={(e) => setNewMediaUrl(e.target.value)}
                    placeholder="https://..."
                    className="sm:col-span-5 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddMediaLink()}
                    className="sm:col-span-2 min-h-[36px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Link
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Editable WhatsApp Message Templates */}
          <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase text-slate-500">
              WhatsApp Message Templates (Variables: {'{name}'}, {'{service}'}, {'{car}'}, {'{link}'}, {'{studio}'}, {'{amount}'})
            </h3>
            {Object.entries(templates).map(([key, val]) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium capitalize">{key.replace(/_/g, ' ')}</label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...templates };
                      delete next[key];
                      setTemplates(next);
                    }}
                    className="text-[11px] text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
                <textarea rows={2} value={val} onChange={(e) => setTemplates({ ...templates, [key]: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2 text-xs" />
              </div>
            ))}

            {/* Add custom template */}
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
              <div className="text-xs font-semibold">Add New Custom WhatsApp Template</div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={newTplName}
                  onChange={(e) => setNewTplName(e.target.value)}
                  placeholder="Template name (e.g. ppf_discount_offer)"
                  className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                />
                <input
                  type="text"
                  value={newTplText}
                  onChange={(e) => setNewTplText(e.target.value)}
                  placeholder="Hi {name}, special offer on {service} at {studio}..."
                  className="sm:col-span-2 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddCustomTemplate}
                  className="min-h-[36px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Template
                </button>
              </div>
            </div>
          </div>

          <button type="button" onClick={() => void saveTemplatesAndMedia()} className="min-h-[44px] px-5 rounded-lg bg-red-600 text-white text-sm font-semibold">
            Save Templates &amp; Media
          </button>
        </div>
      )}

      {tab === 'team' && (
        <div className="space-y-4">
          <form onSubmit={handleInviteGoogleStaff} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <UserPlus className="w-4 h-4 text-red-600" />
              <span>Add / Invite Team Member by Google Email (Instant)</span>
            </div>
            <p className="text-xs text-slate-500">
              Team members (Owner, Co-Owner, Admin, Manager, Staff) can click &ldquo;Continue with Google&rdquo; on the login screen.
            </p>
            {inviteMsg && <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{inviteMsg}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input type="text" required value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="Full Name" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              <input type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="member@gmail.com" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              <input type="tel" value={invitePhone} onChange={(e) => setInvitePhone(e.target.value)} placeholder="WhatsApp No. (optional)" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as UserRole)} className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="min-h-[42px] px-4 rounded-lg bg-red-600 text-white text-xs font-semibold">
              Send Google Access Invite
            </button>

            {invitesList.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-500">Invited Emails</div>
                {invitesList.map((inv) => {
                  const isEditingInv = editingInviteId === inv.id;
                  return (
                    <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 text-xs py-1">
                      {isEditingInv ? (
                        <div className="flex flex-wrap items-center gap-2 flex-1">
                          <input
                            type="text"
                            value={editingInviteName}
                            onChange={(e) => setEditingInviteName(e.target.value)}
                            placeholder="Name"
                            className="min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs"
                          />
                          <input
                            type="tel"
                            value={editingInvitePhone}
                            onChange={(e) => setEditingInvitePhone(e.target.value)}
                            placeholder="WhatsApp No."
                            className="min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 font-mono text-xs"
                          />
                          <select
                            value={editingInviteRole}
                            onChange={(e) => setEditingInviteRole(e.target.value as UserRole)}
                            className="min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs"
                          >
                            {ALL_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void saveEditedInvite(inv.id)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 text-white font-semibold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingInviteId(null)}
                            className="min-h-[34px] px-2 rounded-lg border border-slate-300 dark:border-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <span>
                            <strong>{inv.name}</strong> ({inv.email}{inv.phone ? ` · ${inv.phone}` : ''}) · <span>{formatRoleLabel(inv.role)}</span>
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingInviteId(inv.id);
                                setEditingInviteName(inv.name);
                                setEditingInvitePhone(inv.phone || '');
                                setEditingInviteRole(inv.role);
                              }}
                              className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => void removeInvite(inv.id)} className="text-red-600 hover:underline font-medium">
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </form>

          <form onSubmit={handleCreateStaff} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <UserPlus className="w-4 h-4 text-slate-600" />
              <span>Create Email &amp; Password Login (Requires Email/Password enabled in Firebase Console)</span>
            </div>
            {teamMsg && <div className="text-xs text-amber-700 dark:text-amber-300">{teamMsg}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input type="text" required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full Name" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              <input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Email" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              <input type="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="WhatsApp (optional)" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
              <input type="password" required minLength={6} value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="Password (6+ chars)" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)} className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              Create Password Account
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-4 py-3 text-xs font-bold uppercase text-slate-500">
              Active &amp; Registered Team Members ({usersList.length})
            </div>
            {usersList.map((u) => {
              const isBootstrapAdminAcc = isBootstrapAdminUser(u);
              const protectedAcc = isProtectedUser(u);
              const isEditingName = editingUserUid === u.uid;
              const isConfirmingDelete = confirmDeleteUid === u.uid;

              return (
                <div key={u.uid} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {isEditingName ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editingUserName}
                          onChange={(e) => setEditingUserName(e.target.value)}
                          placeholder="Member name"
                          className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                        />
                        <input
                          type="tel"
                          value={editingUserPhone}
                          onChange={(e) => setEditingUserPhone(e.target.value)}
                          placeholder="WhatsApp 10-digit"
                          className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void saveEditedUserName(u)}
                          className="min-h-[36px] px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUserUid(null);
                            setEditingUserName('');
                            setEditingUserPhone('');
                          }}
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="font-semibold text-sm flex flex-wrap items-center gap-2">
                        <span>{u.name}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUserUid(u.uid);
                            setEditingUserName(u.name);
                            setEditingUserPhone(u.phone || '');
                          }}
                          title="Edit member name & WhatsApp"
                          className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isBootstrapAdminAcc && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            Primary Admin
                          </span>
                        )}
                        {!isBootstrapAdminAcc && u.uid === profile?.uid && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            You
                          </span>
                        )}
                      </div>
                    )}
                    <div className="text-xs text-slate-500">
                      {u.email}
                      {u.phone ? ` · WhatsApp: ${u.phone}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={u.role}
                      disabled={isBootstrapAdminAcc}
                      onChange={(e) => void changeUserRole(u, e.target.value as UserRole)}
                      className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs disabled:opacity-60"
                    >
                      {ALL_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={protectedAcc && u.active}
                      onClick={() => void toggleUserActive(u)}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border disabled:opacity-60 ${
                        u.active
                          ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 dark:text-emerald-300'
                          : 'border-red-300 text-red-700 bg-red-50 dark:bg-red-950/30 dark:text-red-300'
                      }`}
                    >
                      {u.active ? 'Active' : 'Disabled'}
                    </button>

                    {!protectedAcc && (
                      isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void deleteTeamMember(u)}
                            className="min-h-[38px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUid(null)}
                            className="min-h-[38px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUid(u.uid)}
                          title="Delete team member"
                          className="min-h-[38px] px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'trash' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Soft-Deleted Records</h3>
            {trashItems.length > 0 && (
              <button type="button" onClick={() => void emptyTrash()} className="min-h-[38px] px-3 rounded-lg border border-red-300 text-red-600 text-xs font-semibold inline-flex items-center gap-1">
                <Trash2 className="w-3.5 h-3.5" /> Empty Bin
              </button>
            )}
          </div>
          {trashItems.length === 0 ? (
            <p className="text-xs text-slate-500">Recycle bin is empty.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {trashItems.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold capitalize">
                      {item.entity}: {String(item.data?.name || item.originalId)}
                    </div>
                    <div className="text-slate-500">
                      Deleted by {item.deletedByName || item.deletedBy} · {formatFullDateTime(item.deletedAt)}
                    </div>
                  </div>
                  <button type="button" onClick={() => void restoreTrashItem(item)} className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold inline-flex items-center gap-1">
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'activity' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <input
            type="search"
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value)}
            placeholder="Filter activity by user, action, or lead..."
            className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
            {activityLogs
              .filter((a) =>
                !activityFilter.trim()
                  ? true
                  : `${a.userName} ${a.action} ${a.summary}`.toLowerCase().includes(activityFilter.toLowerCase())
              )
              .map((a) => (
                <div key={a.id} className="py-2.5">
                  <div className="font-medium">{a.summary}</div>
                  <div className="text-slate-400 mt-0.5">
                    {a.userName} · {a.action} · {formatFullDateTime(a.at)}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold">Full Studio Backup</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Download all leads, customers, appointments, quotations, payments, and settings as one JSON file.
            </p>
            <button type="button" onClick={() => void downloadBackupJson()} className="mt-3 min-h-[44px] px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2">
              <Download className="w-4 h-4" /> Download JSON Backup
            </button>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold">Restore from Backup JSON</h3>
            <label className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
              <Upload className="w-4 h-4" /> Select Backup File
              <input type="file" accept=".json" onChange={(e) => void handleBackupFile(e)} className="hidden" />
            </label>

            {restoreFileData && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2 text-xs">
                <p className="font-semibold">
                  Backup loaded ({Object.keys(restoreFileData).join(', ')}). Confirm merge restore?
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setRestoreFileData(null)} className="px-3 py-1.5 rounded border border-slate-300">Cancel</button>
                  <button type="button" disabled={restoring} onClick={() => void confirmRestoreBackup()} className="px-3 py-1.5 rounded bg-red-600 text-white font-semibold">
                    {restoring ? 'Restoring...' : 'Confirm Restore'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
