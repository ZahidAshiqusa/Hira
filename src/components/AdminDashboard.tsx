import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Eye,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ORDER_STATUS_OPTIONS,
  SERVICES_CATALOG,
  STUDIO_BRAND,
  type ClientRecord,
  type OrderSource,
  type OrderStatus,
  type StorageStatus,
  type StoredOrder,
} from '../../shared/catalog';
import {
  buildCustomerWhatsAppUrl,
  buildOrderSummaryText,
  clientsToCsv,
  computeOrderKpis,
  filterClients,
  filterOrders,
  formatOrderDate,
  formatPkr,
  normalizeWhatsAppNumber,
  ordersToCsv,
} from '../utils/studio';
import { StudioLogo } from './StudioLogo';
import { GalleryLightbox, type LightboxItem } from './GalleryLightbox';

interface AdminDashboardProps {
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

interface AdminAuthStatus {
  needsSetup: boolean;
  authenticated: boolean;
  mode: 'env' | 'claimed' | 'unconfigured';
  railwayConfigured: boolean;
  botConnected: boolean;
  storage?: StorageStatus | null;
}

const STATUS_STYLES: Record<OrderStatus, string> = {
  Pending: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
  'In Progress': 'text-sky-300 border-sky-500/30 bg-sky-500/10',
  Completed: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
  Cancelled: 'text-red-300 border-red-500/30 bg-red-500/10',
};

export function AdminDashboard({ onToast }: AdminDashboardProps) {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  // Session bearer token held purely in JS memory (never localStorage/sessionStorage)
  const [sessionToken, setSessionToken] = useState<string>('');

  // Login / First-run setup form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Orders, clients & filters
  const [activeTab, setActiveTab] = useState<'orders' | 'clients'>('orders');
  const [orders, setOrders] = useState<StoredOrder[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | OrderSource>('all');
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [notifyCustomerOnStatus, setNotifyCustomerOnStatus] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Modals
  const [detailOrder, setDetailOrder] = useState<StoredOrder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoredOrder | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [clientDraft, setClientDraft] = useState({ name: '', whatsapp: '', email: '', brand: '', notes: '' });
  const [clientFormError, setClientFormError] = useState('');
  const [savingClient, setSavingClient] = useState(false);
  const [deleteClientTarget, setDeleteClientTarget] = useState<ClientRecord | null>(null);
  const [deletingClient, setDeletingClient] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<LightboxItem | null>(null);
  const [copiedSummaryId, setCopiedSummaryId] = useState<string | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'HiraStudioAdmin',
    };
    if (sessionToken) {
      h.Authorization = `Bearer ${sessionToken}`;
    }
    return h;
  }, [sessionToken]);

  const fetchOrders = useCallback(async (overrideToken?: string) => {
    setLoadingOrders(true);
    setOrdersError('');
    try {
      const token = overrideToken ?? sessionToken;
      const headers: Record<string, string> = {
        'X-Requested-With': 'HiraStudioAdmin',
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/admin/orders', {
        method: 'GET',
        credentials: 'include',
        headers,
      });
      if (res.status === 401) {
        setSessionToken('');
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : null));
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOrdersError(data.error || 'Could not load orders.');
        return;
      }
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      if (Array.isArray(data.clients)) {
        setClients(data.clients);
      }
      if (data.storage) {
        setStorageStatus(data.storage);
      }
    } catch {
      setOrdersError('Network error while fetching orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, [sessionToken]);

  const handleSyncFromGitHub = useCallback(async () => {
    setLoadingOrders(true);
    setOrdersError('');
    try {
      const res = await fetch('/api/admin/sync', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
      });
      if (res.status === 401) {
        setSessionToken('');
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : null));
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOrdersError(data.error || 'Could not sync data.');
        onToast(data.error || 'Sync failed.', 'error');
        return;
      }
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setClients(Array.isArray(data.clients) ? data.clients : []);
      if (data.storage) setStorageStatus(data.storage);
      onToast(
        data.storage?.mode === 'github'
          ? `Synced with GitHub (${data.storage.repoLabel}).`
          : 'Refreshed local orders and clients.',
        'success'
      );
    } catch {
      setOrdersError('Network error while syncing data.');
    } finally {
      setLoadingOrders(false);
    }
  }, [authHeaders, onToast]);

  const checkAuthStatus = useCallback(async () => {
    setLoadingAuth(true);
    try {
      const res = await fetch('/api/admin/status', {
        credentials: 'include',
        headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const nextStatus: AdminAuthStatus = {
          needsSetup: Boolean(data.needsSetup),
          authenticated: Boolean(data.authenticated),
          mode: data.mode || 'unconfigured',
          railwayConfigured: Boolean(data.railwayConfigured),
          botConnected: Boolean(data.botConnected),
          storage: data.storage || null,
        };
        setAuthStatus(nextStatus);
        if (data.storage) setStorageStatus(data.storage);
        if (nextStatus.authenticated) {
          await fetchOrders();
        }
      }
    } catch {
      setAuthStatus({
        needsSetup: false,
        authenticated: false,
        mode: 'unconfigured',
        railwayConfigured: false,
        botConnected: false,
        storage: null,
      });
    } finally {
      setLoadingAuth(false);
    }
  }, [fetchOrders, sessionToken]);

  useEffect(() => {
    checkAuthStatus();
  }, []);

  useEffect(() => {
    if (!detailOrder && !deleteTarget && !clientModalOpen && !deleteClientTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || lightboxItem) return;
      if (deleteClientTarget && !deletingClient) {
        setDeleteClientTarget(null);
      } else if (clientModalOpen && !savingClient) {
        setClientModalOpen(false);
      } else if (deleteTarget && !deleting) {
        setDeleteTarget(null);
      } else if (detailOrder) {
        setDetailOrder(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailOrder, deleteTarget, lightboxItem, deleting, clientModalOpen, savingClient, deleteClientTarget, deletingClient]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!username.trim() || !password) {
      setAuthError('Enter both username and password.');
      return;
    }
    if (authStatus?.needsSetup) {
      if (username.trim().length < 3) {
        setAuthError('Username must be at least 3 characters.');
        return;
      }
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus?.needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'HiraStudioAdmin',
        },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      const nextToken = String(data.token || '');
      setSessionToken(nextToken);
      setPassword('');
      setConfirmPassword('');
      setAuthStatus((prev) => ({
        needsSetup: false,
        authenticated: true,
        mode: data.mode || prev?.mode || 'env',
        railwayConfigured: Boolean(prev?.railwayConfigured),
        botConnected: Boolean(prev?.botConnected),
      }));
      onToast(
        authStatus?.needsSetup ? 'Admin account created and signed in.' : 'Signed in to Studio Admin.',
        'success'
      );
      await fetchOrders(nextToken);
    } catch {
      setAuthError('Network error while authenticating.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
      });
    } catch {}
    setSessionToken('');
    setOrders([]);
    setClients([]);
    setDetailOrder(null);
    setDeleteTarget(null);
    setClientModalOpen(false);
    setDeleteClientTarget(null);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : null));
    onToast('Logged out safely.', 'success');
  };

  const handleStatusChange = async (orderId: string, newStatus: OrderStatus) => {
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({
          status: newStatus,
          notifyWhatsApp: notifyCustomerOnStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.order) {
        onToast(data.error || 'Failed to update order status.', 'error');
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      if (Array.isArray(data.clients)) setClients(data.clients);
      if (data.storage) setStorageStatus(data.storage);
      if (detailOrder?.id === orderId) {
        setDetailOrder(data.order);
      }
      onToast(
        data.whatsappNotified
          ? `${orderId} updated to ${newStatus} and customer notified on WhatsApp.`
          : `${orderId} updated to ${newStatus}.`,
        'success'
      );
    } catch {
      onToast('Network error while updating status.', 'error');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(data.error || 'Could not delete order.', 'error');
        return;
      }
      setOrders((prev) => prev.filter((o) => o.id !== deleteTarget.id));
      if (Array.isArray(data.clients)) setClients(data.clients);
      if (data.storage) setStorageStatus(data.storage);
      if (detailOrder?.id === deleteTarget.id) setDetailOrder(null);
      onToast(`Order ${deleteTarget.id} deleted.`, 'success');
      setDeleteTarget(null);
    } catch {
      onToast('Network error while deleting order.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveClient = async (e: FormEvent) => {
    e.preventDefault();
    setClientFormError('');
    if (!clientDraft.name.trim()) {
      setClientFormError('Client name is required.');
      return;
    }
    const normalizedWa = normalizeWhatsAppNumber(clientDraft.whatsapp);
    if (normalizedWa.length < 10 || normalizedWa.length > 15) {
      setClientFormError('Enter a valid WhatsApp number (e.g. 03044541401).');
      return;
    }
    if (clientDraft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientDraft.email.trim())) {
      setClientFormError('Enter a valid email address.');
      return;
    }
    setSavingClient(true);
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({
          name: clientDraft.name.trim(),
          whatsapp: normalizedWa,
          email: clientDraft.email.trim(),
          brand: clientDraft.brand.trim(),
          notes: clientDraft.notes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setClientFormError(data.error || 'Could not save client.');
        return;
      }
      if (Array.isArray(data.clients)) setClients(data.clients);
      if (data.storage) setStorageStatus(data.storage);
      setClientModalOpen(false);
      setClientDraft({ name: '', whatsapp: '', email: '', brand: '', notes: '' });
      onToast('Client saved successfully.', 'success');
    } catch {
      setClientFormError('Network error while saving client.');
    } finally {
      setSavingClient(false);
    }
  };

  const handleConfirmDeleteClient = async () => {
    if (!deleteClientTarget) return;
    setDeletingClient(true);
    try {
      const res = await fetch(`/api/admin/clients/${encodeURIComponent(deleteClientTarget.whatsapp)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(data.error || 'Could not delete client.', 'error');
        setDeleteClientTarget(null);
        return;
      }
      if (Array.isArray(data.clients)) setClients(data.clients);
      if (data.storage) setStorageStatus(data.storage);
      onToast(`Client ${deleteClientTarget.name} removed.`, 'success');
      setDeleteClientTarget(null);
    } catch {
      onToast('Network error while removing client.', 'error');
    } finally {
      setDeletingClient(false);
    }
  };

  const handleCopySummary = async (order: StoredOrder) => {
    try {
      await navigator.clipboard.writeText(buildOrderSummaryText(order));
      setCopiedSummaryId(order.id);
      onToast(`Copied summary for ${order.id}.`, 'success');
      window.setTimeout(() => setCopiedSummaryId((cur) => (cur === order.id ? null : cur)), 2000);
    } catch {
      onToast('Could not copy to clipboard.', 'error');
    }
  };

  const filteredOrders = useMemo(
    () =>
      filterOrders(orders, {
        query: searchQuery,
        source: sourceFilter,
        serviceId: serviceFilter,
        status: statusFilter,
      }),
    [orders, searchQuery, sourceFilter, serviceFilter, statusFilter]
  );

  const filteredClients = useMemo(
    () => filterClients(clients, clientSearch),
    [clients, clientSearch]
  );

  const kpis = useMemo(() => computeOrderKpis(orders), [orders]);

  const handleExportCsv = () => {
    const csv = activeTab === 'clients' ? clientsToCsv(filteredClients) : ordersToCsv(filteredOrders);
    const filenamePrefix = activeTab === 'clients' ? 'hira-ulfat-clients' : 'hira-ulfat-orders';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onToast(activeTab === 'clients' ? 'Clients CSV exported.' : 'Orders CSV exported.', 'success');
  };

  if (loadingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#05070B] text-[#60A5FA]">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!authStatus?.authenticated) {
    const isSetup = Boolean(authStatus?.needsSetup);
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#05070B] px-4 py-12">
        <div className="glass-surface w-full max-w-md rounded-2xl p-6 shadow-2xl sm:p-8">
          <div className="flex flex-col items-center text-center">
            <StudioLogo size={48} />
            <h1 className="mt-4 text-xl font-bold tracking-tight text-[#F3F6FB]">
              {isSetup ? 'Set Up Studio Admin' : 'Studio Admin Sign In'}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#C3CDDC]">
              {isSetup
                ? 'Create the first-time admin username and password for this preview. Environment variables ADMIN_USERNAME and ADMIN_PASSWORD always override this setup.'
                : `${STUDIO_BRAND.name} · Orders & Workflow Console`}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-username" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                Admin Username
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                placeholder="Enter username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="admin-password" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
              />
            </div>
            {isSetup && (
              <div>
                <label htmlFor="admin-confirm-password" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                  Confirm Password
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
                />
              </div>
            )}

            {authError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="accent-gradient-bg inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold disabled:opacity-60"
            >
              {authSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isSetup ? 'Creating Account...' : 'Signing In...'}
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  {isSetup ? 'Create Admin Account' : 'Sign In'}
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#05070B] text-[#F3F6FB]">
      {/* Top Bar */}
      <header className="glass-header sticky top-0 z-30">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <StudioLogo size={32} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#F3F6FB]">
                {STUDIO_BRAND.name} · Admin
              </p>
              <p className="truncate text-[11px] text-[#8B98AC]">
                <span className="sm:hidden">
                  {storageStatus?.mode === 'github' ? 'GitHub Sync' : 'Local Store'}
                </span>
                <span className="hidden sm:inline">
                  {storageStatus?.mode === 'github'
                    ? `GitHub · ${storageStatus.repoLabel}`
                    : 'Local Store · Add GITHUB_TOKEN & GITHUB_REPO'}{' '}
                  · {authStatus.botConnected ? 'WhatsApp Ready' : 'WhatsApp Standby'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleSyncFromGitHub}
              aria-label="Sync orders and clients"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#3B82F6]/30 bg-black/45 px-3 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#3B82F6]/12 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {storageStatus?.mode === 'github' ? 'Sync GitHub' : 'Refresh'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#3B82F6]/30 bg-black/45 px-3 text-xs font-medium text-[#93C5FD] transition-colors hover:bg-[#3B82F6]/12 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/20 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* KPI Bento Grid */}
        <section aria-label="Order metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          {[
            { label: 'Total Orders', value: String(kpis.total), accent: 'text-[#F3F6FB]' },
            { label: 'Website (OTP)', value: String(kpis.websiteCount), accent: 'text-[#93C5FD]' },
            { label: 'WhatsApp Direct', value: String(kpis.whatsappCount), accent: 'text-emerald-300' },
            { label: 'Pending', value: String(kpis.pending), accent: 'text-amber-300' },
            { label: 'In Progress', value: String(kpis.inProgress), accent: 'text-sky-300' },
            { label: 'Completed', value: String(kpis.completed), accent: 'text-emerald-300' },
            { label: 'Est. Revenue', value: formatPkr(kpis.estimatedRevenue), accent: 'accent-gradient-text' },
          ].map((stat) => (
            <div
              key={stat.label}
              className={`glass-surface rounded-2xl p-4 ${
                stat.label === 'Est. Revenue' ? 'col-span-2 sm:col-span-3 lg:col-span-1' : ''
              }`}
            >
              <p className="text-[11px] font-medium text-[#8B98AC]">{stat.label}</p>
              <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${stat.accent}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* View Tabs: Orders vs Clients */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Admin data sections"
            className="inline-flex gap-1.5 rounded-xl border border-[#3B82F6]/22 bg-[#0B1018]/90 p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'orders'}
              onClick={() => setActiveTab('orders')}
              className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === 'orders'
                  ? 'accent-gradient-bg shadow-sm'
                  : 'text-[#C3CDDC] hover:bg-white/5 hover:text-[#93C5FD]'
              }`}
            >
              Orders ({orders.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'clients'}
              onClick={() => setActiveTab('clients')}
              className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === 'clients'
                  ? 'accent-gradient-bg shadow-sm'
                  : 'text-[#C3CDDC] hover:bg-white/5 hover:text-[#93C5FD]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Clients ({clients.length})
            </button>
          </div>

          {activeTab === 'clients' && (
            <button
              type="button"
              onClick={() => {
                setClientDraft({ name: '', whatsapp: '', email: '', brand: '', notes: '' });
                setClientFormError('');
                setClientModalOpen(true);
              }}
              className="accent-gradient-bg inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Add Client
            </button>
          )}
        </div>

        {activeTab === 'orders' && (
          <>
        {/* Search & Filters */}
        <section className="glass-surface rounded-2xl p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <label htmlFor="admin-search" className="sr-only">Search orders</label>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B98AC]" />
              <input
                id="admin-search"
                type="text"
                placeholder="Search ID, name, WhatsApp, Gmail, brand..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="studio-input h-10 w-full rounded-xl pl-9 pr-3 text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="admin-source-filter" className="sr-only">Filter by source</label>
              <select
                id="admin-source-filter"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | OrderSource)}
                className="studio-input h-10 w-full rounded-xl px-3 text-xs"
              >
                <option value="all">All Sources</option>
                <option value="website">Website (OTP)</option>
                <option value="whatsapp">WhatsApp (Direct)</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="admin-service-filter" className="sr-only">Filter by service</label>
              <select
                id="admin-service-filter"
                value={serviceFilter}
                onChange={(e) => setServiceFilter(e.target.value)}
                className="studio-input h-10 w-full rounded-xl px-3 text-xs"
              >
                <option value="all">All Services</option>
                {SERVICES_CATALOG.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="admin-status-filter" className="sr-only">Filter by status</label>
              <select
                id="admin-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
                className="studio-input h-10 w-full rounded-xl px-3 text-xs"
              >
                <option value="all">All Statuses</option>
                {ORDER_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#3B82F6]/15 pt-3 text-xs text-[#8B98AC]">
            <p className="tabular-nums">
              Showing {filteredOrders.length} of {orders.length} order{orders.length === 1 ? '' : 's'}
            </p>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[#C3CDDC]">
              <input
                type="checkbox"
                checked={notifyCustomerOnStatus}
                onChange={(e) => setNotifyCustomerOnStatus(e.target.checked)}
                className="h-4 w-4 rounded border-[#3B82F6]/40 accent-[#3B82F6]"
              />
              Send WhatsApp update when changing status
            </label>
          </div>
        </section>

        {ordersError && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{ordersError}</span>
          </div>
        )}

        {/* Orders Table (Desktop) & Cards (Mobile) */}
        <section className="glass-surface overflow-hidden rounded-2xl">
          {loadingOrders && orders.length === 0 ? (
            <div className="flex items-center justify-center py-16 text-sm text-[#C3CDDC]">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#60A5FA]" />
              Loading orders...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-base font-semibold text-[#F3F6FB]">No orders match these filters</p>
              <p className="mt-1 text-xs text-[#8B98AC]">
                Try clearing your search or switching source and status filters.
              </p>
              {(searchQuery || sourceFilter !== 'all' || serviceFilter !== 'all' || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSourceFilter('all');
                    setServiceFilter('all');
                    setStatusFilter('all');
                  }}
                  className="mt-4 inline-flex h-10 items-center justify-center rounded-xl border border-[#3B82F6]/35 bg-black/40 px-4 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/12"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#3B82F6]/20 bg-black/45 text-[11px] font-semibold text-[#C3CDDC]">
                      <th className="px-4 py-3">Order &amp; Date</th>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-4 py-3">Service &amp; Price</th>
                      <th className="px-4 py-3">Brand &amp; Style</th>
                      <th className="px-4 py-3">Customer &amp; Contact</th>
                      <th className="px-4 py-3">Sample</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#3B82F6]/12">
                    {filteredOrders.map((order) => {
                      const waDigits = normalizeWhatsAppNumber(order.whatsapp);
                      return (
                        <tr key={order.id} className="transition-colors hover:bg-white/[0.025]">
                          <td className="whitespace-nowrap px-4 py-3">
                            <p className="font-mono font-bold text-[#93C5FD]">{order.id}</p>
                            <p className="mt-0.5 text-[11px] text-[#8B98AC] tabular-nums">
                              {formatOrderDate(order.createdAt)}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span className="font-medium text-[#DCE4F0]">
                              {order.source === 'website' ? 'Website' : 'WhatsApp'}
                            </span>
                            <p className="mt-0.5 text-[11px] text-[#8B98AC]">
                              {order.source === 'website' ? 'OTP Verified' : 'Direct'}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#F3F6FB]">{order.productName}</p>
                            <p
                              className={`mt-0.5 text-[11px] font-medium text-[#60A5FA] ${
                                order.price !== null ? 'font-mono tabular-nums' : 'font-sans'
                              }`}
                            >
                              {order.priceLabel}
                            </p>
                          </td>
                          <td className="max-w-[200px] px-4 py-3">
                            <p className="truncate font-medium text-[#F3F6FB]">{order.brandName}</p>
                            <p className="truncate text-[11px] text-[#8B98AC]">
                              {order.designStyle || 'Standard'}
                              {order.brandTitle ? ` · ${order.brandTitle}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#F3F6FB]">{order.customerName}</p>
                            <div className="mt-0.5 flex items-center gap-3 text-[11px]">
                              <a
                                href={`https://wa.me/${waDigits}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-emerald-300 hover:underline"
                              >
                                +{waDigits}
                              </a>
                              <a
                                href={`mailto:${order.email}`}
                                className="truncate text-[#C3CDDC] hover:text-[#93C5FD] hover:underline"
                              >
                                {order.email}
                              </a>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {order.sampleImage ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxItem({
                                    title: `${order.id} — Sample Reference`,
                                    subtitle: order.sampleFileName || order.brandName,
                                    imageUrl: order.sampleImage!,
                                    downloadName: order.sampleFileName || `${order.id}-sample.png`,
                                  })
                                }
                                aria-label={`View sample image for ${order.id}`}
                                className="overflow-hidden rounded-lg border border-[#3B82F6]/30 transition-transform hover:scale-105"
                              >
                                <img
                                  src={order.sampleImage}
                                  alt={`Sample for ${order.id}`}
                                  className="h-10 w-10 object-cover"
                                />
                              </button>
                            ) : (
                              <span className="text-[11px] text-[#6F7E94]">None</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <select
                              aria-label={`Status for ${order.id}`}
                              value={order.status}
                              disabled={updatingOrderId === order.id}
                              onChange={(e) => handleStatusChange(order.id, e.target.value as OrderStatus)}
                              className={`h-8 rounded-lg border px-2.5 text-xs font-semibold outline-none transition-colors ${STATUS_STYLES[order.status]}`}
                            >
                              {ORDER_STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st} className="bg-[#0B1018] text-[#F3F6FB]">
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailOrder(order)}
                                aria-label={`View details for ${order.id}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#3B82F6]/25 bg-black/40 text-[#60A5FA] hover:bg-[#3B82F6]/15"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(order)}
                                aria-label={`Delete order ${order.id}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Stack */}
              <div className="divide-y divide-[#3B82F6]/15 lg:hidden">
                {filteredOrders.map((order) => {
                  const waDigits = normalizeWhatsAppNumber(order.whatsapp);
                  return (
                    <div key={order.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-sm font-bold text-[#93C5FD]">{order.id}</p>
                          <p className="text-[11px] text-[#8B98AC]">
                            {formatOrderDate(order.createdAt)} · {order.source === 'website' ? 'Website OTP' : 'WhatsApp Direct'}
                          </p>
                        </div>
                        <select
                          aria-label={`Status for ${order.id}`}
                          value={order.status}
                          disabled={updatingOrderId === order.id}
                          onChange={(e) => handleStatusChange(order.id, e.target.value as OrderStatus)}
                          className={`h-8 rounded-lg border px-2 text-xs font-semibold outline-none ${STATUS_STYLES[order.status]}`}
                        >
                          {ORDER_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st} className="bg-[#0B1018] text-[#F3F6FB]">
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#F3F6FB]">
                            {order.productName}{' '}
                            <span
                              className={`text-[#60A5FA] ${
                                order.price !== null ? 'font-mono tabular-nums' : 'font-sans font-medium'
                              }`}
                            >
                              ({order.priceLabel})
                            </span>
                          </p>
                          <p className="mt-0.5 text-[#C3CDDC]">
                            {order.brandName} · {order.designStyle || 'Standard'}
                          </p>
                          <p className="mt-0.5 text-[#8B98AC]">{order.customerName}</p>
                        </div>
                        {order.sampleImage && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxItem({
                                title: `${order.id} — Sample Reference`,
                                subtitle: order.sampleFileName || order.brandName,
                                imageUrl: order.sampleImage!,
                                downloadName: order.sampleFileName || `${order.id}-sample.png`,
                              })
                            }
                            aria-label={`View sample image for ${order.id}`}
                            className="shrink-0 overflow-hidden rounded-lg border border-[#3B82F6]/30"
                          >
                            <img src={order.sampleImage} alt="" className="h-12 w-12 object-cover" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`https://wa.me/${waDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 font-mono text-[11px] font-medium text-emerald-300"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          +{waDigits}
                        </a>
                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#3B82F6]/30 bg-black/40 px-3 text-xs font-medium text-[#60A5FA]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(order)}
                          aria-label={`Delete order ${order.id}`}
                          className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
          </>
        )}

        {activeTab === 'clients' && (
          <>
            <section className="glass-surface rounded-2xl p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 max-w-md">
                  <label htmlFor="admin-client-search" className="sr-only">Search clients</label>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B98AC]" />
                  <input
                    id="admin-client-search"
                    type="text"
                    placeholder="Search client name, WhatsApp, email, brand..."
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className="studio-input h-10 w-full rounded-xl pl-9 pr-3 text-xs"
                  />
                </div>
                <p className="text-xs text-[#8B98AC] tabular-nums">
                  Showing {filteredClients.length} of {clients.length} client{clients.length === 1 ? '' : 's'}
                </p>
              </div>
            </section>

            {ordersError && (
              <div className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{ordersError}</span>
              </div>
            )}

            <section className="glass-surface overflow-hidden rounded-2xl">
              {filteredClients.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <p className="text-base font-semibold text-[#F3F6FB]">No clients found</p>
                  <p className="mt-1 text-xs text-[#8B98AC]">
                    Clients are added automatically with every order, or click Add Client to add one manually.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Clients Table */}
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#3B82F6]/20 bg-black/45 text-[11px] font-semibold text-[#C3CDDC]">
                          <th className="px-4 py-3">Client</th>
                          <th className="px-4 py-3">WhatsApp &amp; Email</th>
                          <th className="px-4 py-3">Brands</th>
                          <th className="px-4 py-3">Orders</th>
                          <th className="px-4 py-3">Total Spent</th>
                          <th className="px-4 py-3">Last Activity</th>
                          <th className="px-4 py-3">Notes</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#3B82F6]/12">
                        {filteredClients.map((client) => {
                          const waDigits = normalizeWhatsAppNumber(client.whatsapp);
                          return (
                            <tr key={client.whatsapp} className="transition-colors hover:bg-white/[0.025]">
                              <td className="px-4 py-3">
                                <p className="font-semibold text-[#F3F6FB]">{client.name}</p>
                                <p className="mt-0.5 text-[11px] text-[#8B98AC]">
                                  {client.manual && client.totalOrders === 0
                                    ? 'Manual entry'
                                    : client.sources.map((s) => (s === 'whatsapp' ? 'WhatsApp' : 'Website')).join(' · ')}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <a
                                  href={`https://wa.me/${waDigits}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-emerald-300 hover:underline"
                                >
                                  +{waDigits}
                                </a>
                                {client.email && (
                                  <p className="mt-0.5">
                                    <a
                                      href={`mailto:${client.email}`}
                                      className="truncate text-[11px] text-[#C3CDDC] hover:text-[#93C5FD] hover:underline"
                                    >
                                      {client.email}
                                    </a>
                                  </p>
                                )}
                              </td>
                              <td className="max-w-[180px] px-4 py-3">
                                <p className="truncate text-[#DCE4F0]">
                                  {client.brands.length > 0 ? client.brands.join(', ') : '—'}
                                </p>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-[#93C5FD] tabular-nums">
                                {client.totalOrders}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 font-mono text-[#60A5FA] tabular-nums">
                                {client.totalSpent > 0 ? formatPkr(client.totalSpent) : '—'}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3">
                                <p className="text-[#DCE4F0]">{client.lastService || '—'}</p>
                                {client.lastOrderAt && (
                                  <p className="mt-0.5 text-[11px] text-[#8B98AC] tabular-nums">
                                    {formatOrderDate(client.lastOrderAt)}
                                  </p>
                                )}
                              </td>
                              <td className="max-w-[180px] px-4 py-3">
                                <p className="truncate text-[11px] text-[#8B98AC]">{client.notes || '—'}</p>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <a
                                    href={`https://wa.me/${waDigits}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Message ${client.name} on WhatsApp`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setClientDraft({
                                        name: client.name,
                                        whatsapp: client.whatsapp,
                                        email: client.email,
                                        brand: '',
                                        notes: client.notes || '',
                                      });
                                      setClientFormError('');
                                      setClientModalOpen(true);
                                    }}
                                    aria-label={`Edit client ${client.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#3B82F6]/25 bg-black/40 text-[#60A5FA] hover:bg-[#3B82F6]/15"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  {client.totalOrders === 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setDeleteClientTarget(client)}
                                      aria-label={`Delete client ${client.name}`}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Clients Cards */}
                  <div className="divide-y divide-[#3B82F6]/15 lg:hidden">
                    {filteredClients.map((client) => {
                      const waDigits = normalizeWhatsAppNumber(client.whatsapp);
                      return (
                        <div key={client.whatsapp} className="space-y-2.5 p-4 text-xs">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-[#F3F6FB]">{client.name}</p>
                              <p className="text-[11px] text-[#8B98AC]">
                                {client.brands.length > 0 ? client.brands.join(', ') : 'No brand listed'}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#93C5FD] tabular-nums">
                              {client.totalOrders} order{client.totalOrders === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px]">
                            <a
                              href={`https://wa.me/${waDigits}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-emerald-300"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />+{waDigits}
                            </a>
                            {client.email && (
                              <a href={`mailto:${client.email}`} className="text-[#C3CDDC]">
                                {client.email}
                              </a>
                            )}
                          </div>
                          {client.notes && <p className="text-[11px] text-[#8B98AC]">{client.notes}</p>}
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setClientDraft({
                                  name: client.name,
                                  whatsapp: client.whatsapp,
                                  email: client.email,
                                  brand: '',
                                  notes: client.notes || '',
                                });
                                setClientFormError('');
                                setClientModalOpen(true);
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#3B82F6]/30 bg-black/40 px-3 text-xs font-medium text-[#60A5FA]"
                            >
                              Edit Notes
                            </button>
                            {client.totalOrders === 0 && (
                              <button
                                type="button"
                                onClick={() => setDeleteClientTarget(client)}
                                aria-label={`Delete client ${client.name}`}
                                className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </main>

      {/* Order Detail Modal */}
      <AnimatePresence>
        {detailOrder && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Order ${detailOrder.id} Details`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDetailOrder(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-surface flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#3B82F6]/20 px-5 py-4">
                <div>
                  <p className="font-mono text-base font-bold accent-gradient-text">{detailOrder.id}</p>
                  <p className="text-xs text-[#8B98AC]">
                    {formatOrderDate(detailOrder.createdAt)} · {detailOrder.source === 'website' ? 'Website (OTP Verified)' : 'WhatsApp (Direct)'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailOrder(null)}
                  aria-label="Close order details"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#3B82F6]/25 text-[#60A5FA] hover:bg-[#3B82F6]/12"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#3B82F6]/18 bg-black/40 p-4 text-xs">
                  <div>
                    <p className="text-[#8B98AC]">Service</p>
                    <p className="mt-0.5 font-semibold text-[#F3F6FB]">{detailOrder.productName}</p>
                  </div>
                  <div>
                    <p className="text-[#8B98AC]">Price</p>
                    <p
                      className={`mt-0.5 font-semibold text-[#93C5FD] ${
                        detailOrder.price !== null ? 'font-mono tabular-nums' : 'font-sans'
                      }`}
                    >
                      {detailOrder.priceLabel}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8B98AC]">Design Style</p>
                    <p className="mt-0.5 text-[#F3F6FB]">{detailOrder.designStyle || 'Standard'}</p>
                  </div>
                  <div>
                    <p className="text-[#8B98AC]">Status</p>
                    <p className="mt-0.5 font-semibold text-[#F3F6FB]">{detailOrder.status}</p>
                  </div>
                  <div>
                    <p className="text-[#8B98AC]">Brand / Project</p>
                    <p className="mt-0.5 font-semibold text-[#F3F6FB]">{detailOrder.brandName}</p>
                  </div>
                  <div>
                    <p className="text-[#8B98AC]">Tagline / Title</p>
                    <p className="mt-0.5 text-[#F3F6FB]">{detailOrder.brandTitle || '—'}</p>
                  </div>
                </div>

                {detailOrder.projectDetails && (
                  <div className="rounded-xl border border-[#3B82F6]/18 bg-black/40 p-4 text-xs">
                    <p className="font-medium text-[#8B98AC]">Project Details &amp; Notes</p>
                    <p className="mt-1.5 leading-relaxed text-[#DCE4F0]">{detailOrder.projectDetails}</p>
                  </div>
                )}

                <div className="space-y-2 rounded-xl border border-[#3B82F6]/18 bg-black/40 p-4 text-xs">
                  <p className="font-medium text-[#8B98AC]">Customer Information</p>
                  <p className="text-sm font-semibold text-[#F3F6FB]">{detailOrder.customerName}</p>
                  <div className="flex flex-wrap gap-4">
                    <a
                      href={buildCustomerWhatsAppUrl(detailOrder)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono text-emerald-300 hover:underline"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      +{normalizeWhatsAppNumber(detailOrder.whatsapp)}
                    </a>
                    <a
                      href={`mailto:${detailOrder.email}`}
                      className="inline-flex items-center gap-1.5 text-[#C3CDDC] hover:text-[#93C5FD] hover:underline"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      {detailOrder.email}
                    </a>
                  </div>
                </div>

                {detailOrder.sampleImage && (
                  <div className="rounded-xl border border-[#3B82F6]/18 bg-black/40 p-3">
                    <p className="mb-2 text-xs font-medium text-[#8B98AC]">Sample Reference Image</p>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxItem({
                          title: `${detailOrder.id} — Sample Reference`,
                          subtitle: detailOrder.sampleFileName || detailOrder.brandName,
                          imageUrl: detailOrder.sampleImage!,
                          downloadName: detailOrder.sampleFileName || `${detailOrder.id}-sample.png`,
                        })
                      }
                      className="block w-full overflow-hidden rounded-lg border border-[#3B82F6]/25"
                    >
                      <img
                        src={detailOrder.sampleImage}
                        alt={`Sample for ${detailOrder.id}`}
                        className="max-h-56 w-full object-contain bg-black"
                      />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5 border-t border-[#3B82F6]/20 px-5 py-4">
                <button
                  type="button"
                  onClick={() => handleCopySummary(detailOrder)}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-[#3B82F6]/35 bg-black/45 px-4 text-xs font-semibold text-[#93C5FD] hover:bg-[#3B82F6]/12 whitespace-nowrap"
                >
                  {copiedSummaryId === detailOrder.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Summary
                    </>
                  )}
                </button>
                <a
                  href={buildCustomerWhatsAppUrl(detailOrder)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="accent-gradient-bg inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold whitespace-nowrap"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Message Customer
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal (no browser confirm()) */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm order deletion"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-surface w-full max-w-sm rounded-2xl p-6 shadow-2xl"
            >
              <h3 className="text-base font-bold text-[#F3F6FB]">Delete Order {deleteTarget.id}?</h3>
              <p className="mt-2 text-xs leading-relaxed text-[#C3CDDC]">
                This will permanently remove the order for <strong className="text-[#F3F6FB]">{deleteTarget.brandName}</strong> ({deleteTarget.customerName}). This action cannot be undone.
              </p>
              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-[#3B82F6]/30 bg-black/40 text-xs font-medium text-[#F3F6FB] hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
                >
                  {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Delete Order
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {clientModalOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Save client details"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !savingClient && setClientModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-surface w-full max-w-md rounded-2xl p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#3B82F6]/20 pb-3">
                <h3 className="text-base font-bold text-[#F3F6FB]">Save Client</h3>
                <button
                  type="button"
                  onClick={() => !savingClient && setClientModalOpen(false)}
                  aria-label="Close client modal"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#3B82F6]/25 text-[#60A5FA] hover:bg-[#3B82F6]/12"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSaveClient} className="mt-4 space-y-3">
                <div>
                  <label htmlFor="client-name" className="mb-1 block text-xs font-medium text-[#C3CDDC]">
                    Client Name *
                  </label>
                  <input
                    id="client-name"
                    type="text"
                    value={clientDraft.name}
                    onChange={(e) => setClientDraft((prev) => ({ ...prev, name: e.target.value }))}
                    className="studio-input h-10 w-full rounded-xl px-3 text-xs"
                    placeholder="e.g. Ayesha Khan"
                  />
                </div>
                <div>
                  <label htmlFor="client-whatsapp" className="mb-1 block text-xs font-medium text-[#C3CDDC]">
                    WhatsApp Number *
                  </label>
                  <input
                    id="client-whatsapp"
                    type="text"
                    value={clientDraft.whatsapp}
                    onChange={(e) => setClientDraft((prev) => ({ ...prev, whatsapp: e.target.value }))}
                    className="studio-input h-10 w-full rounded-xl px-3 text-xs font-mono"
                    placeholder="03044541401"
                  />
                </div>
                <div>
                  <label htmlFor="client-email" className="mb-1 block text-xs font-medium text-[#C3CDDC]">
                    Email
                  </label>
                  <input
                    id="client-email"
                    type="email"
                    value={clientDraft.email}
                    onChange={(e) => setClientDraft((prev) => ({ ...prev, email: e.target.value }))}
                    className="studio-input h-10 w-full rounded-xl px-3 text-xs"
                    placeholder="client@gmail.com"
                  />
                </div>
                <div>
                  <label htmlFor="client-brand" className="mb-1 block text-xs font-medium text-[#C3CDDC]">
                    Brand (optional)
                  </label>
                  <input
                    id="client-brand"
                    type="text"
                    value={clientDraft.brand}
                    onChange={(e) => setClientDraft((prev) => ({ ...prev, brand: e.target.value }))}
                    className="studio-input h-10 w-full rounded-xl px-3 text-xs"
                    placeholder="e.g. Noor Boutique"
                  />
                </div>
                <div>
                  <label htmlFor="client-notes" className="mb-1 block text-xs font-medium text-[#C3CDDC]">
                    Notes
                  </label>
                  <textarea
                    id="client-notes"
                    rows={3}
                    value={clientDraft.notes}
                    onChange={(e) => setClientDraft((prev) => ({ ...prev, notes: e.target.value }))}
                    className="studio-input w-full rounded-xl px-3 py-2 text-xs"
                    placeholder="Preferred colors, pricing agreement, follow-up notes..."
                  />
                </div>
                {clientFormError && (
                  <p className="text-xs text-red-300">{clientFormError}</p>
                )}
                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={savingClient}
                    onClick={() => setClientModalOpen(false)}
                    className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-[#3B82F6]/30 bg-black/40 text-xs font-medium text-[#F3F6FB] hover:bg-white/5"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingClient}
                    className="accent-gradient-bg inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold disabled:opacity-60"
                  >
                    {savingClient && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Client
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {deleteClientTarget && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm client deletion"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !deletingClient && setDeleteClientTarget(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-surface w-full max-w-sm rounded-2xl p-6 shadow-2xl"
            >
              <h3 className="text-base font-bold text-[#F3F6FB]">Delete {deleteClientTarget.name}?</h3>
              <p className="mt-2 text-xs leading-relaxed text-[#C3CDDC]">
                This removes this manual client record from storage. Clients linked to orders stay automatically synced.
              </p>
              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  disabled={deletingClient}
                  onClick={() => setDeleteClientTarget(null)}
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-[#3B82F6]/30 bg-black/40 text-xs font-medium text-[#F3F6FB] hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingClient}
                  onClick={handleConfirmDeleteClient}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
                >
                  {deletingClient ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Delete Client
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <GalleryLightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />
    </div>
  );
}
