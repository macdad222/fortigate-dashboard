'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { formatBytes, formatDuration } from '@/lib/format';
import type { StorageHealth } from '@/app/api/health/storage/route';
import {
  Database,
  Settings,
  Server,
  Mic,
  Lock,
  Shield,
  AlertCircle,
  CheckCircle,
  Loader2,
  Eye,
  EyeOff,
  ArrowLeft,
  Save,
  LogOut,
  Wifi,
} from 'lucide-react';

type VoiceProvider = 'gemini' | 'grok' | 'openai';

interface SettingsData {
  fortigateHost: string;
  fortigateApiKey: string;
  geminiApiKey: string;
  grokApiKey: string;
  openaiApiKey: string;
  voiceProvider: VoiceProvider;
  voiceVoice: string;
  enableVoiceAgent: boolean;
  enableAuth: boolean;
  enableHttps: boolean;
  setupComplete: boolean;
}

const PROVIDER_INFO: Record<VoiceProvider, { name: string; description: string; color: string }> = {
  gemini: { name: 'Google Gemini', description: 'Gemini Multimodal Live API', color: 'cyber-cyan' },
  grok: { name: 'xAI Grok', description: 'Grok Realtime Voice API', color: 'amber-500' },
  openai: { name: 'OpenAI', description: 'OpenAI Realtime API', color: 'green-500' },
};

const PROVIDER_VOICES: Record<VoiceProvider, { id: string; label: string }[]> = {
  gemini: [
    { id: 'Kore', label: 'Kore — Firm female' },
    { id: 'Puck', label: 'Puck — Upbeat male' },
    { id: 'Charon', label: 'Charon — Calm professional male' },
    { id: 'Fenrir', label: 'Fenrir — Energetic male' },
    { id: 'Aoede', label: 'Aoede — Relaxed female' },
    { id: 'Leda', label: 'Leda — Youthful female' },
    { id: 'Orus', label: 'Orus — Firm calm male' },
    { id: 'Zephyr', label: 'Zephyr — Bright female' },
    { id: 'Enceladus', label: 'Enceladus — Breathy male' },
    { id: 'Iapetus', label: 'Iapetus — Clear male' },
    { id: 'Umbriel', label: 'Umbriel — Easy-going male' },
    { id: 'Algieba', label: 'Algieba — Smooth male' },
    { id: 'Despina', label: 'Despina — Smooth female' },
    { id: 'Erinome', label: 'Erinome — Clear female' },
    { id: 'Algenib', label: 'Algenib — Raspy male' },
    { id: 'Rasalgethi', label: 'Rasalgethi — Informative male' },
    { id: 'Laomedeia', label: 'Laomedeia — Upbeat female' },
    { id: 'Achernar', label: 'Achernar — Soft female' },
    { id: 'Alnilam', label: 'Alnilam — Firm male' },
    { id: 'Schedar', label: 'Schedar — Even-toned male' },
    { id: 'Gacrux', label: 'Gacrux — Mature male' },
    { id: 'Pulcherrima', label: 'Pulcherrima — Forward female' },
    { id: 'Achird', label: 'Achird — Friendly male' },
    { id: 'Zubenelgenubi', label: 'Zubenelgenubi — Casual male' },
    { id: 'Vindemiatrix', label: 'Vindemiatrix — Gentle female' },
    { id: 'Sadachbia', label: 'Sadachbia — Lively female' },
    { id: 'Sadaltager', label: 'Sadaltager — Knowledgeable male' },
    { id: 'Sulafat', label: 'Sulafat — Warm female' },
    { id: 'Callirrhoe', label: 'Callirrhoe — Easy-going female' },
    { id: 'Autonoe', label: 'Autonoe — Bright female' },
  ],
  grok: [
    { id: 'Ara', label: 'Ara' },
    { id: 'Rex', label: 'Rex' },
    { id: 'Sal', label: 'Sal' },
    { id: 'Eve', label: 'Eve' },
    { id: 'Leo', label: 'Leo' },
  ],
  openai: [
    { id: 'alloy', label: 'Alloy — Neutral' },
    { id: 'echo', label: 'Echo — Male' },
    { id: 'shimmer', label: 'Shimmer — Female' },
    { id: 'ash', label: 'Ash — Soft male' },
    { id: 'ballad', label: 'Ballad — Warm male' },
    { id: 'coral', label: 'Coral — Warm female' },
    { id: 'sage', label: 'Sage — Androgynous' },
    { id: 'verse', label: 'Verse — Versatile' },
  ],
};

const DEFAULT_VOICES: Record<VoiceProvider, string> = {
  gemini: 'Kore',
  grok: 'Sal',
  openai: 'alloy',
};

function StoreSize({ name, store }: { name: string; store: StorageHealth['sqlite'] }) {
  return (
    <div>
      <dt className="text-slate-400">{name}</dt>
      <dd className={store.readable ? 'text-white' : 'text-amber-400'}>
        {store.readable ? 'Readable' : 'Unavailable'}
        {store.bytes !== null && ` · ${formatBytes(store.bytes)}`}
        {store.walBytes === null ? ' · WAL size unknown' : store.walBytes > 0 && ` + ${formatBytes(store.walBytes)} WAL`}
      </dd>
    </div>
  );
}

function StoragePanel() {
  const { data, isError } = useQuery<StorageHealth>({
    queryKey: ['storage-health'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/health/storage', { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Storage health unavailable');
      return response.json();
    },
    refetchInterval: 30000,
  });
  const metrics = data?.metrics;
  const attempt = !metrics ? 'Unknown' : metrics.ageSeconds === null ? 'No attempts recorded'
    : `${formatDuration(metrics.ageSeconds / 60)} ago${metrics.stale ? ' · Stale' : ''}`;

  return (
    <section className="card-glow p-6 text-sm text-slate-300">
      <h2 className="flex items-center gap-3 mb-4 text-lg font-semibold text-white">
        <Database className="w-5 h-5 text-cyber-cyan" />
        Collector &amp; Storage
      </h2>
      {isError ? <p className="text-amber-400">Health check unavailable. Retrying automatically.</p>
        : !data ? <p>Checking storage…</p> : (
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-slate-400">Last collection attempt</dt>
              <dd className={metrics?.stale || !metrics?.lastAttemptAt ? 'text-amber-400' : 'text-white'}>
                {attempt}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Last reachable FortiGate poll</dt>
              <dd>
                {!metrics ? 'Unknown' : metrics.lastReachableAt ? new Date(metrics.lastReachableAt).toLocaleString() : 'None recorded'}
                {metrics?.reachable === false && <span className="text-amber-400"> · Latest poll unreachable</span>}
              </dd>
            </div>
            <StoreSize name="SQLite · settings and users" store={data.sqlite} />
            <StoreSize name={`DuckDB · metrics${metrics ? ` (schema v${metrics.schemaVersion})` : ''}`} store={data.duckdb} />
            {metrics && <>
              <div>
                <dt className="text-slate-400">Last maintenance · {data.retentionDays} days raw retention</dt>
                <dd>{metrics.lastMaintenanceAt ? new Date(metrics.lastMaintenanceAt).toLocaleString() : 'Pending'}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Hourly rollups through</dt>
                <dd>{metrics.rollupUntil ? new Date(metrics.rollupUntil).toLocaleString() : 'Pending'}</dd>
              </div>
            </>}
          </dl>
        )}
    </section>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [connectionInfo, setConnectionInfo] = useState<{ hostname?: string; model?: string } | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  const [showGrokKey, setShowGrokKey] = useState(false);
  const [showOpenAIKey, setShowOpenAIKey] = useState(false);

  const [settings, setSettings] = useState<SettingsData>({
    fortigateHost: '',
    fortigateApiKey: '',
    geminiApiKey: '',
    grokApiKey: '',
    openaiApiKey: '',
    voiceProvider: 'gemini',
    voiceVoice: '',
    enableVoiceAgent: true,
    enableAuth: true,
    enableHttps: false,
    setupComplete: false,
  });

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const response = await fetch('/api/settings');
      if (response.ok) {
        const data = await response.json();
        setSettings(data);
      }
    } catch (err) {
      console.error('Failed to fetch settings:', err);
    } finally {
      setLoading(false);
    }
  };

  const updateSettings = (updates: Partial<SettingsData>) => {
    setSettings(prev => ({ ...prev, ...updates }));
    setError('');
    setSuccess('');
  };

  const testConnection = async () => {
    setConnectionStatus('testing');
    setError('');

    try {
      const response = await fetch('/api/settings/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: settings.fortigateHost,
          apiKey: settings.fortigateApiKey === '••••••••' ? undefined : settings.fortigateApiKey,
        }),
      });

      const result = await response.json();

      if (result.success) {
        setConnectionStatus('success');
        setConnectionInfo(result);
      } else {
        setConnectionStatus('error');
        setError(result.error || 'Connection failed');
      }
    } catch (err) {
      setConnectionStatus('error');
      setError('Failed to test connection');
    }
  };

  const saveSettings = async () => {
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const response = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || 'Failed to save settings');
        return;
      }

      setSuccess('Settings saved successfully. Redirecting to dashboard...');
      // Refresh settings to get masked values
      await fetchSettings();
      // Hard redirect to dashboard to ensure voice provider settings are reloaded
      setTimeout(() => {
        window.location.href = '/';
      }, 1500);
    } catch (err) {
      setError('An error occurred while saving');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } catch (err) {
      console.error('Logout failed:', err);
    }
  };

  const handleChangePassword = async () => {
    setPasswordError('');
    setPasswordSuccess('');

    // Validation
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('All fields are required');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match');
      return;
    }

    setChangingPassword(true);

    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const result = await response.json();

      if (!response.ok) {
        setPasswordError(result.error || 'Failed to change password');
        return;
      }

      setPasswordSuccess('Password changed successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError('An error occurred while changing password');
    } finally {
      setChangingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-cyber-green animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push('/')}
              className="p-2 text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-cyber-green/10 border border-cyber-green/30">
                <Settings className="w-6 h-6 text-cyber-green" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">Settings</h1>
                <p className="text-sm text-slate-400">Manage your dashboard configuration</p>
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>

        {/* Success/Error messages */}
        {success && (
          <div className="mb-6 flex items-center gap-2 p-4 bg-cyber-green/10 border border-cyber-green/30 rounded-lg text-cyber-green">
            <CheckCircle className="w-5 h-5 flex-shrink-0" />
            <span>{success}</span>
          </div>
        )}
        {error && (
          <div className="mb-6 flex items-center gap-2 p-4 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-6">
          {/* FortiGate Connection */}
          <div className="card-glow p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 rounded-lg bg-cyber-green/10 border border-cyber-green/30">
                <Server className="w-5 h-5 text-cyber-green" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">FortiGate Connection</h2>
                <p className="text-sm text-slate-400">Configure your FortiGate device connection</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  FortiGate Host / IP Address
                </label>
                <input
                  type="text"
                  value={settings.fortigateHost}
                  onChange={(e) => {
                    updateSettings({ fortigateHost: e.target.value });
                    setConnectionStatus('idle');
                  }}
                  className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50"
                  placeholder="192.168.1.99"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  API Key
                </label>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={settings.fortigateApiKey}
                    onChange={(e) => {
                      updateSettings({ fortigateApiKey: e.target.value });
                      setConnectionStatus('idle');
                    }}
                    className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50 pr-12"
                    placeholder="Enter API key to update"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showApiKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <button
                onClick={testConnection}
                disabled={connectionStatus === 'testing'}
                className="w-full py-3 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {connectionStatus === 'testing' ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Testing...
                  </>
                ) : (
                  <>
                    <Wifi className="w-5 h-5" />
                    Test Connection
                  </>
                )}
              </button>

              {connectionStatus === 'success' && connectionInfo && (
                <div className="p-4 bg-cyber-green/10 border border-cyber-green/30 rounded-lg">
                  <div className="flex items-center gap-2 text-cyber-green">
                    <CheckCircle className="w-5 h-5" />
                    <span className="font-medium">Connected to {connectionInfo.hostname}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <StoragePanel />

          {/* Voice AI Settings */}
          <div className="card-glow p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 rounded-lg bg-cyber-cyan/10 border border-cyber-cyan/30">
                <Mic className="w-5 h-5 text-cyber-cyan" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Voice AI Agent</h2>
                <p className="text-sm text-slate-400">Configure voice interactions with AI providers</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-slate-800/50 border border-slate-700 rounded-lg">
                <div>
                  <p className="font-medium text-white">Enable Voice Agent</p>
                  <p className="text-sm text-slate-400">Talk to your dashboard using voice commands</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.enableVoiceAgent}
                    onChange={(e) => updateSettings({ enableVoiceAgent: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyber-green"></div>
                </label>
              </div>

              {settings.enableVoiceAgent && (
                <>
                  {/* Provider Selection */}
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-3">
                      Voice AI Provider
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {(Object.keys(PROVIDER_INFO) as VoiceProvider[]).map((provider) => {
                        const info = PROVIDER_INFO[provider];
                        const isSelected = settings.voiceProvider === provider;
                        return (
                          <button
                            key={provider}
                            type="button"
                            onClick={() => updateSettings({ voiceProvider: provider })}
                            className={`p-4 rounded-lg border-2 text-left transition-all ${
                              isSelected
                                ? 'border-cyber-green bg-cyber-green/10'
                                : 'border-slate-700 bg-slate-800/50 hover:border-slate-600'
                            }`}
                          >
                            <p className={`font-medium ${isSelected ? 'text-cyber-green' : 'text-white'}`}>
                              {info.name}
                            </p>
                            <p className="text-xs text-slate-400 mt-1">{info.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Voice Selection */}
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Agent Voice
                    </label>
                    <select
                      value={settings.voiceVoice || DEFAULT_VOICES[settings.voiceProvider]}
                      onChange={(e) => updateSettings({ voiceVoice: e.target.value })}
                      className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50 appearance-none"
                      style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394a3b8' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center' }}
                    >
                      {PROVIDER_VOICES[settings.voiceProvider].map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-500 mt-1">
                      {PROVIDER_VOICES[settings.voiceProvider].length} voices available for {PROVIDER_INFO[settings.voiceProvider].name}
                    </p>
                  </div>

                  {/* API Keys for each provider */}
                  <div className="space-y-4 pt-2">
                    {/* Gemini API Key */}
                    <div className={settings.voiceProvider === 'gemini' ? '' : 'opacity-50'}>
                      <label className="block text-sm font-medium text-slate-300 mb-2">
                        Google Gemini API Key
                        {settings.voiceProvider === 'gemini' && (
                          <span className="ml-2 text-xs text-cyber-green">(Active)</span>
                        )}
                      </label>
                      <div className="relative">
                        <input
                          type={showGeminiKey ? 'text' : 'password'}
                          value={settings.geminiApiKey}
                          onChange={(e) => updateSettings({ geminiApiKey: e.target.value })}
                          className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50 pr-12"
                          placeholder="Enter Gemini API key"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGeminiKey(!showGeminiKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showGeminiKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    {/* Grok API Key */}
                    <div className={settings.voiceProvider === 'grok' ? '' : 'opacity-50'}>
                      <label className="block text-sm font-medium text-slate-300 mb-2">
                        xAI Grok API Key
                        {settings.voiceProvider === 'grok' && (
                          <span className="ml-2 text-xs text-cyber-green">(Active)</span>
                        )}
                      </label>
                      <div className="relative">
                        <input
                          type={showGrokKey ? 'text' : 'password'}
                          value={settings.grokApiKey}
                          onChange={(e) => updateSettings({ grokApiKey: e.target.value })}
                          className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50 pr-12"
                          placeholder="Enter Grok API key"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGrokKey(!showGrokKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showGrokKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    {/* OpenAI API Key */}
                    <div className={settings.voiceProvider === 'openai' ? '' : 'opacity-50'}>
                      <label className="block text-sm font-medium text-slate-300 mb-2">
                        OpenAI API Key
                        {settings.voiceProvider === 'openai' && (
                          <span className="ml-2 text-xs text-cyber-green">(Active)</span>
                        )}
                      </label>
                      <div className="relative">
                        <input
                          type={showOpenAIKey ? 'text' : 'password'}
                          value={settings.openaiApiKey}
                          onChange={(e) => updateSettings({ openaiApiKey: e.target.value })}
                          className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50 pr-12"
                          placeholder="Enter OpenAI API key"
                        />
                        <button
                          type="button"
                          onClick={() => setShowOpenAIKey(!showOpenAIKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showOpenAIKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500 mt-2">
                    You can configure API keys for multiple providers. The selected provider will be used for voice interactions.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Security Settings */}
          <div className="card-glow p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30">
                <Lock className="w-5 h-5 text-amber-500" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Security</h2>
                <p className="text-sm text-slate-400">Authentication and access control</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="p-4 bg-cyber-green/10 border border-cyber-green/30 rounded-lg">
                <div className="flex items-center gap-2 text-cyber-green mb-1">
                  <Shield className="w-5 h-5" />
                  <span className="font-medium">Authentication Enabled</span>
                </div>
                <p className="text-sm text-slate-300">
                  Login is required to access the dashboard.
                </p>
              </div>

              {/* Change Password Section */}
              {(
                <div className="mt-6 pt-6 border-t border-slate-700">
                  <h3 className="text-md font-medium text-white mb-4">Change Password</h3>
                  
                  {passwordSuccess && (
                    <div className="mb-4 flex items-center gap-2 p-3 bg-cyber-green/10 border border-cyber-green/30 rounded-lg text-cyber-green text-sm">
                      <CheckCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{passwordSuccess}</span>
                    </div>
                  )}
                  {passwordError && (
                    <div className="mb-4 flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{passwordError}</span>
                    </div>
                  )}

                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">
                        Current Password
                      </label>
                      <div className="relative">
                        <input
                          type={showCurrentPassword ? 'text' : 'password'}
                          value={currentPassword}
                          onChange={(e) => {
                            setCurrentPassword(e.target.value);
                            setPasswordError('');
                            setPasswordSuccess('');
                          }}
                          className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50 pr-12"
                          placeholder="Enter current password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showCurrentPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">
                        New Password
                      </label>
                      <div className="relative">
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            setPasswordError('');
                            setPasswordSuccess('');
                          }}
                          className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50 pr-12"
                          placeholder="Enter new password (min 8 characters)"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showNewPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">
                        Confirm New Password
                      </label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setPasswordError('');
                          setPasswordSuccess('');
                        }}
                        className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyber-green/50 focus:ring-1 focus:ring-cyber-green/50"
                        placeholder="Confirm new password"
                      />
                    </div>

                    <button
                      onClick={handleChangePassword}
                      disabled={changingPassword}
                      className="w-full py-3 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {changingPassword ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Changing Password...
                        </>
                      ) : (
                        <>
                          <Shield className="w-5 h-5" />
                          Change Password
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Save Button */}
          <div className="flex justify-end">
            <button
              onClick={saveSettings}
              disabled={saving}
              className="px-6 py-3 bg-gradient-to-r from-cyber-green to-cyber-cyan text-slate-900 font-semibold rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-5 h-5" />
                  Save Settings
                </>
              )}
            </button>
          </div>
        </div>

        {/* Version info */}
        <div className="mt-8 text-center text-slate-500 text-sm">
          FortiGate Dashboard v1.0
        </div>
      </div>
    </div>
  );
}

