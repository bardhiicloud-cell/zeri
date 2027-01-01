import { dt } from '@/src/lib/dt';
import React, { useState } from 'react';
import { Settings, Save, Database, Shield, Globe, Heart, AlertTriangle, Lock } from 'lucide-react';
import { useStore } from '../../lib/store';
import { db } from '../../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';

function isSafeSettingUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function AdminSettings() {
  const donationUrls = useStore(state => state.donationUrls);
  const updateDonationUrls = useStore(state => state.updateDonationUrls);
  const systemSettings = useStore(state => state.systemSettings);

  const [charityUrl, setCharityUrl] = useState(donationUrls.charity);
  const [maintenanceUrl, setMaintenanceUrl] = useState(donationUrls.maintenance);
  const [showReels, setShowReels] = useState(systemSettings?.showReels ?? true);
  const [directorateName, setDirectorateName] = useState(systemSettings?.directorateName || 'Drejtoria Qendrore');
  const [supportEmail, setSupportEmail] = useState(systemSettings?.supportEmail || 'info@zeriqytetarve.com');
  const [require2FA, setRequire2FA] = useState(systemSettings?.require2FA ?? true);
  const [logRetentionDays, setLogRetentionDays] = useState<number>(systemSettings?.logRetentionDays ?? 90);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingPopup, setIsSavingPopup] = useState(false);
  const [popup, setPopup] = useState<{ enabled: boolean; title: string; message: string; severity: 'info' | 'serious' | 'critical' }>({
    enabled: systemSettings?.popupEnabled === true,
    title: systemSettings?.popupTitle || '',
    message: systemSettings?.popupMessage || '',
    severity: systemSettings?.popupSeverity || 'info',
  });

  React.useEffect(() => {
    getDoc(doc(db, 'settings', 'general')).then((snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      setShowReels(data.showReels !== false);
      if (typeof data.directorateName === 'string' && data.directorateName.trim()) {
        setDirectorateName(data.directorateName);
      }
      if (typeof data.supportEmail === 'string' && data.supportEmail.trim()) {
        setSupportEmail(data.supportEmail);
      }
      if (typeof data.require2FA === 'boolean') {
        setRequire2FA(data.require2FA);
      }
      if (typeof data.logRetentionDays === 'number' && Number.isFinite(data.logRetentionDays)) {
        setLogRetentionDays(data.logRetentionDays);
      }
      if (data.donationUrls && typeof data.donationUrls === 'object') {
        const urls = data.donationUrls as { charity?: unknown; maintenance?: unknown };
        if (typeof urls.charity === 'string') setCharityUrl(urls.charity);
        if (typeof urls.maintenance === 'string') setMaintenanceUrl(urls.maintenance);
      }
      setPopup({
        enabled: data.popupEnabled === true,
        title: typeof data.popupTitle === 'string' ? data.popupTitle : '',
        message: typeof data.popupMessage === 'string' ? data.popupMessage : '',
        severity: data.popupSeverity === 'critical' || data.popupSeverity === 'serious' ? data.popupSeverity : 'info',
      });
    }).catch(() => {});
  }, []);

  const savePopup = async () => {
    setIsSavingPopup(true);
    try {
      const cleanTitle = popup.title.trim().slice(0, 140);
      const cleanMessage = popup.message.trim().slice(0, 2000);
      if (popup.enabled && !cleanMessage) {
        toast.error('Shkruani mesazhin e popup-it përpara aktivizimit.');
        return;
      }
      await setDoc(doc(db, 'settings', 'general'), {
        popupEnabled: popup.enabled,
        popupTitle: cleanTitle,
        popupMessage: cleanMessage,
        popupSeverity: popup.severity,
      }, { merge: true });
      useStore.getState().setSystemSettings({
        ...useStore.getState().systemSettings,
        popupEnabled: popup.enabled,
        popupTitle: cleanTitle,
        popupMessage: cleanMessage,
        popupSeverity: popup.severity,
      });
      toast.success(dt('Njoftimi popup u publikua për të gjithë vizitorët!'));
    } catch (e) {
      console.error(e);
      toast.error(dt('Popup nuk u ruajt. Provoni përsëri.'));
    } finally {
      setIsSavingPopup(false);
    }
  };

  const handleSave = async () => {
    if (!isSafeSettingUrl(charityUrl) || !isSafeSettingUrl(maintenanceUrl)) {
      toast.error(dt('Lidhjet e donacioneve duhet të fillojnë me https:// ose http://.'));
      return;
    }
    const cleanEmail = supportEmail.trim().slice(0, 160);
    if (cleanEmail && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(cleanEmail)) {
      toast.error(dt('Adresa e email-it të mbështetjes nuk është e vlefshme.'));
      return;
    }
    setIsSaving(true);
    const boundedRetention = Math.min(3650, Math.max(7, Math.round(Number(logRetentionDays) || 90)));
    const cleanDirectorate = directorateName.trim().slice(0, 120) || 'Drejtoria Qendrore';
    try {
      await setDoc(doc(db, 'settings', 'general'), {
        showReels,
        directorateName: cleanDirectorate,
        supportEmail: cleanEmail,
        require2FA,
        logRetentionDays: boundedRetention,
        donationUrls: {
          charity: charityUrl.trim(),
          maintenance: maintenanceUrl.trim(),
        },
      }, { merge: true });
      updateDonationUrls({ charity: charityUrl.trim(), maintenance: maintenanceUrl.trim() });
      useStore.getState().setSystemSettings({
        ...useStore.getState().systemSettings,
        showReels,
        directorateName: cleanDirectorate,
        supportEmail: cleanEmail,
        require2FA,
        logRetentionDays: boundedRetention,
      });
      setLogRetentionDays(boundedRetention);
      toast.success(dt('Cilësimet e sistemit u ruajtën me sukses!'));
    } catch (e) {
      console.error(e);
      toast.error(dt('Cilësimet nuk u ruajtën. Kontrolloni lidhjen dhe provoni përsëri.'));
    } finally {
      setIsSaving(false);
    }
  };

  const inputCls =
    'w-full px-4 py-3 bg-neutral-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200/60 dark:border-white/10 rounded-xl font-bold text-sm outline-none focus:border-rose-600 transition-colors';

  return (
    <div className="space-y-6 max-w-4xl mx-auto md:mx-0">
      <div className="bg-white dark:bg-slate-900 border-2 border-slate-200/60 dark:border-white/10 rounded-xl p-6 md:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none transition-all duration-300">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white tracking-wide title-serif flex items-center gap-3">
            <Settings className="w-8 h-8 text-rose-600" />{dt(`Cilësimet e Sistemit`)}
          </h2>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="flex w-full md:w-auto items-center justify-center gap-2 bg-rose-600 text-white px-6 py-3 font-bold tracking-wide text-xs hover:bg-slate-900 dark:hover:bg-rose-500 transition-colors border-2 border-transparent rounded-2xl disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />{dt(`Ruaj Ndryshimet`)}
          </button>
        </div>

        <div className="space-y-8">
          <section>
            <h3 className="text-sm md:text-base font-bold text-slate-900 dark:text-white tracking-wide border-b-2 border-slate-900 dark:border-white/15 pb-2 mb-4 flex items-center gap-2">
              <Shield className="w-5 h-5 text-rose-600" />{dt(`Modulet e Platformës`)}
            </h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-neutral-100 dark:bg-slate-800 p-4 rounded-xl border border-slate-200/60 dark:border-white/10">
                <div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white">{dt(`Reels / Video Për Ty`)}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{dt(`Shfaq ose fshih seksionin Reels nga forumi dhe menuja për përdoruesit.`)}</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" checked={showReels} onChange={(e) => setShowReels(e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-600"></div>
                </label>
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-sm md:text-base font-bold text-slate-900 dark:text-white tracking-wide border-b-2 border-slate-900 dark:border-white/15 pb-2 mb-4 flex items-center gap-2">
              <Globe className="w-5 h-5 text-rose-600" />{dt(`Konfigurimi Gjeneral`)}
            </h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="settings-directorate" className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt(`Emri i Drejtorisë`)}</label>
                <input
                  id="settings-directorate"
                  type="text"
                  value={directorateName}
                  onChange={(e) => setDirectorateName(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="settings-support-email" className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt(`Emaili Mbështetës`)}</label>
                <input
                  id="settings-support-email"
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-sm md:text-base font-bold text-slate-900 dark:text-white tracking-wide border-b-2 border-slate-900 dark:border-white/15 pb-2 mb-4 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600" />{dt(`Njoftim Popup Global`)}
            </h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-neutral-100 px-4 py-3 dark:border-white/10 dark:bg-slate-800">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{dt('Shfaq popup çdo vizitori kur hyn në faqe')}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={popup.enabled}
                  onClick={() => setPopup(p => ({ ...p, enabled: !p.enabled }))}
                  className={`relative h-6 w-11 rounded-full transition-colors cursor-pointer ${popup.enabled ? 'bg-rose-600' : 'bg-slate-300 dark:bg-slate-600'}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${popup.enabled ? 'left-[1.375rem]' : 'left-0.5'}`} />
                </button>
              </div>
              <div>
                <label htmlFor="popup-title-input" className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt('Titulli')}</label>
                <input
                  id="popup-title-input"
                  type="text"
                  value={popup.title}
                  onChange={(e) => setPopup(p => ({ ...p, title: e.target.value }))}
                  placeholder={dt('p.sh. Mirëmbajtje e planifikuar')}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="popup-message-input" className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt('Mesazhi')}</label>
                <textarea
                  id="popup-message-input"
                  value={popup.message}
                  onChange={(e) => setPopup(p => ({ ...p, message: e.target.value }))}
                  rows={3}
                  placeholder={dt('Shkruani njoftimin serioz...')}
                  className={`${inputCls} resize-none`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt('Niveli seriozitetit')}</label>
                <div className="flex flex-wrap gap-2">
                  {([
                    { id: 'info', label: dt('Njoftim') },
                    { id: 'serious', label: dt('I rëndësishëm') },
                    { id: 'critical', label: dt('I menjëhershëm') },
                  ] as const).map(level => (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => setPopup(p => ({ ...p, severity: level.id }))}
                      aria-pressed={popup.severity === level.id}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        popup.severity === level.id
                          ? 'border-rose-600 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'border-slate-200 text-slate-600 hover:bg-neutral-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {level.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={savePopup}
                disabled={isSavingPopup}
                className="flex items-center justify-center gap-2 bg-rose-600 text-white px-6 py-3 font-bold tracking-wide text-xs hover:bg-slate-900 dark:hover:bg-rose-500 transition-colors rounded-2xl w-full disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" />{dt(`Publiko Njoftimin Popup`)}
              </button>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Njoftimi shfaqet te çdo vizitor një herë; mesazhi i ri e riaktivizon automatikisht.
              </p>
            </div>
          </section>

          <section>
            <h3 className="text-sm md:text-base font-bold text-slate-900 dark:text-white tracking-wide border-b-2 border-slate-900 dark:border-white/15 pb-2 mb-4 flex items-center gap-2">
              <Shield className="w-5 h-5 text-rose-600" />{dt(`Siguria & API`)}
            </h3>
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200/60 dark:border-white/10 bg-neutral-100 dark:bg-slate-800 p-4 flex items-start gap-3">
                <Lock className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">{dt(`Global API Key`)}</h4>
                  <p className="text-xs mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    Çelësat sekretë të serverit (<code>GEMINI_API_KEY</code>, <code>FIREBASE_SERVICE_ACCOUNT</code>) menaxhohen ekskluzivisht në variablat e mjedisit të serverit (Render Environment) dhe nuk ruhen kurrë në bazën publike të të dhënave ose në shfletues.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 bg-neutral-50 dark:bg-slate-800 p-4 border-2 border-slate-200/60 dark:border-white/10 rounded-xl">
                <input
                  id="settings-require-2fa"
                  type="checkbox"
                  checked={require2FA}
                  onChange={(e) => setRequire2FA(e.target.checked)}
                  className="w-5 h-5 border border-slate-200/60 dark:border-white/10 rounded-xl accent-rose-600 cursor-pointer"
                />
                <label htmlFor="settings-require-2fa" className="text-xs font-bold text-slate-900 dark:text-white tracking-wide cursor-pointer">
                  {dt(`Kërko Mbrojtje 2FA Për Të Gjithë Administratorët`)}
                </label>
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-sm md:text-base font-bold text-slate-900 dark:text-white tracking-wide border-b-2 border-slate-900 dark:border-white/15 pb-2 mb-4 flex items-center gap-2">
              <Database className="w-5 h-5 text-rose-600" />{dt(`Ruajtja e të Dhënave`)}
            </h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="settings-log-retention" className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt(`Periudha e ruajtjes së logeve (Ditë)`)}</label>
                <input
                  id="settings-log-retention"
                  type="number"
                  min={7}
                  max={3650}
                  value={logRetentionDays}
                  onChange={(e) => setLogRetentionDays(Number(e.target.value))}
                  className={`${inputCls} md:w-64`}
                />
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-sm md:text-base font-bold text-slate-900 dark:text-white tracking-wide border-b-2 border-slate-900 dark:border-white/15 pb-2 mb-4 flex items-center gap-2">
              <Heart className="w-5 h-5 text-rose-600" />{dt(`Donacionet`)}
            </h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="settings-charity-url" className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt(`URL për Njerëzit me Nevojë (Bamirësi)`)}</label>
                <input
                  id="settings-charity-url"
                  type="url"
                  value={charityUrl}
                  onChange={e => setCharityUrl(e.target.value)}
                  placeholder={dt(`https://`)}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="settings-maintenance-url" className="block text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-1">{dt(`URL për Mirëmbajtjen e Uebit`)}</label>
                <input
                  id="settings-maintenance-url"
                  type="url"
                  value={maintenanceUrl}
                  onChange={e => setMaintenanceUrl(e.target.value)}
                  placeholder={dt(`https://`)}
                  className={inputCls}
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
