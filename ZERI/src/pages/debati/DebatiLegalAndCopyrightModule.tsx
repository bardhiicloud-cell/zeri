import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Copyright,
  FileCheck2,
  Lock,
  Megaphone,
  Scale,
  Send,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { submitModerationAppeal, type DebatiIdentity } from '../../lib/debati/debatiClient';

interface Props {
  identity: DebatiIdentity | null;
  onRequireAuth: () => void;
}

type PolicyTab = 'terms' | 'privacy' | 'copyright' | 'community' | 'ads';

export function DebatiLegalAndCopyrightModule({ identity, onRequireAuth }: Props) {
  const [tab, setTab] = useState<PolicyTab>('terms');
  const [dmcaTarget, setDmcaTarget] = useState('');
  const [dmcaDetails, setDmcaDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleDmcaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    if (dmcaTarget.trim().length < 3 || dmcaDetails.trim().length < 15) {
      toast.error('Shënoni lidhjen/ID-në e përmbajtjes dhe arsyetimin e të drejtës së autorit (min 15 shkronja).');
      return;
    }
    setSubmitting(true);
    try {
      await submitModerationAppeal(`DMCA:${dmcaTarget.trim()}`, `[KËRKESË COPYRIGHT/DMCA] ${dmcaDetails.trim()}`);
      setDmcaTarget('');
      setDmcaDetails('');
      toast.success('Kërkesa zyrtare për të drejtat e autorit u regjistrua për rishqyrtim urgjent në Admin Debati.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Dërgimi dështoi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Qendra Ligjore, Privatësia & Të Drejtat e Autorit — DEBATI QYTETAR
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Korniza zyrtare ligjore e rrjetit social Debati Qytetar në përputhje me legjislacionin e Republikës së Kosovës (Ligji Nr. 06/L-082 për Mbrojtjen e të Dhënave Personale dhe Ligji për të Drejtat e Autorit).
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {[
            { id: 'terms', label: 'Kushtet e Përdorimit', icon: Scale },
            { id: 'privacy', label: 'Privatësia (06/L-082)', icon: Lock },
            { id: 'copyright', label: 'Copyright, Muzika & YouTube', icon: Copyright },
            { id: 'community', label: 'Standardet & Moderimi', icon: ShieldCheck },
            { id: 'ads', label: 'Politika e Reklamave', icon: Megaphone },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as PolicyTab)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  tab === item.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 text-xs leading-relaxed text-slate-700 shadow-2xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        {tab === 'terms' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">1. Kushtet e Përdorimit të Debatit Qytetar</h3>
            <p>
              <strong>Identiteti i Unifikuar:</strong> Çdo llogari ekzistuese e <em>Zëri i Qytetarëve</em> funksionon automatikisht në Debati Qytetar pa regjistrim të dyfishtë. Shenja e verifikuar blu (✓) ruhet si burim i vetëm autoritativ nga Zëri.
            </p>
            <p>
              <strong>Pronësia e Përmbajtjes:</strong> Qytetarët ruajnë pronësinë e plotë mbi postimet, fotot, videot, Reels dhe argumentet e tyre. Duke publikuar, i jepni platformës licencë jo-ekskluzive vetëm për shfaqjen dhe shpërndarjen teknike brenda rrjetit.
            </p>
            <p>
              <strong>Përgjegjësia Qytetare:</strong> Ndalohen rreptësisht llogaritë e rreme, manipulimi i sondazheve, automatizimi abuziv (spam/bot) dhe imitimi i institucioneve ose qytetarëve të tjerë.
            </p>
            <div className="pt-2">
              <Link to="/kushtet-e-perdorimit" className="font-semibold text-blue-600 hover:underline">
                Lexo Kushtet e Përgjithshme të Zëri i Qytetarëve →
              </Link>
            </div>
          </div>
        )}

        {tab === 'privacy' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">2. Politika e Privatësisë & Siguria e të Dhënave</h3>
            <p>
              <strong>Mbrojtja e PII:</strong> Adresa e email-it, numri i telefonit dhe shënimet e brendshme nuk ekspozohen kurrë në profilet publike, në API-në e rrjedhës ose te reklamuesit.
            </p>
            <p>
              <strong>Izolimi i Mesazheve Private:</strong> Bisedat private 1:1 (Messenger) mbrohen me verifikim strikt të pjesëmarrësve në backend dhe nuk ekspozohen kurrë në analitikën administrative.
            </p>
            <p>
              <strong>Të Drejtat tuaja Ligjore:</strong> Në çdo kohë mund të ushtroni të drejtën e informimit, korrigjimit, portabilitetit (eksport JSON) dhe fshirjes (harimit) përmes seksionit{' '}
              <Link to="/profili" className="font-semibold text-blue-600 hover:underline">Profili Im</Link>.
            </p>
          </div>
        )}

        {tab === 'copyright' && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              3. Të Drejtat e Autorit, Muzika, YouTube & Procedura DMCA
            </h3>
            <p>
              <strong>Ndërlidhja Zyrtare me YouTube:</strong> Kur shpërndani muzikë ose video nga YouTube në postime, përmbajtja luhet drejtpërdrejt përmes lojtarit zyrtar <code>youtube-nocookie.com</code> duke respektuar monetizimin dhe të drejtat e autorit të krijuesit origjinal. Nuk lejohet shkarkimi ose ringarkimi i paautorizuar i videove/këngëve me të drejta autori.
            </p>
            <p>
              <strong>Deklarimi i Audios në Reels & Postime:</strong> Çdo autor që ngarkon Reel ose video me sfond muzikor është i detyruar të shënojë kredinë e audios (<em>Audio Attribution</em>) dhe të konfirmojë se zotëron të drejtat ose licencën (p.sh. Creative Commons / muzikë origjinale).
            </p>
            <p>
              <strong>Politika e Heqjes së Menjëhershme (Notice & Takedown):</strong> Pas raportimit të verifikuar të shkeljes së të drejtës së autorit, ekipi i Admin Debati fsheh menjëherë median dhe njofton palën publikuese, e cila ka të drejtën e kundër-njoftimit (ankesës).
            </p>

            {/* Live Copyright Takedown Form */}
            <form onSubmit={handleDmcaSubmit} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950/60">
              <div className="font-bold text-slate-900 dark:text-white">Paraqit Kërkesë për Shkelje të të Drejtave të Autorit (DMCA)</div>
              <input
                type="text"
                required
                value={dmcaTarget}
                onChange={(e) => setDmcaTarget(e.target.value)}
                placeholder="ID ose URL e postimit / Reel-it që shkel të drejtën e autorit"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              />
              <textarea
                required
                value={dmcaDetails}
                onChange={(e) => setDmcaDetails(e.target.value)}
                rows={3}
                placeholder="Përshkruani veprën origjinale (këngën, videon, foton) dhe provën e pronësisë..."
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Duke dërguar...' : 'Dërgo Kërkesën Zyrtare DMCA'}
              </button>
            </form>
          </div>
        )}

        {tab === 'community' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">4. Standardet e Komunitetit & Moderimi Njerëzor</h3>
            <p>
              <strong>Debat Konstruktiv:</strong> Kritikoni ide, politika dhe shërbime publike — jo persona me gjuhë urrejtjeje, kërcënime, shpifje apo doxxing (publikim të të dhënave private).
            </p>
            <p>
              <strong>Moderim Njerëzor & Ankesa:</strong> Filtrat automatikë anti-spam ndihmojnë, por vendimet me ndikim të lartë (kufizime, pezullime, heqje llogarie) merren nga moderatorë njerëzorë në Admin Debati, regjistrohen në Audit Logs dhe mund të ankimohen nga çdo qytetar.
            </p>
          </div>
        )}

        {tab === 'ads' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">5. Politika e Debati Ads & Transparencës</h3>
            <p>
              <strong>Etiketim i Detyrueshëm:</strong> Çdo përmbajtje e paguar mban shenjën e dukshme <em>Sponsorizuar · Reklamë</em>.
            </p>
            <p>
              <strong>Targetim Etik pa Profilizim të Ndjeshëm:</strong> Reklamat shënjestrohen vetëm sipas komunës/gjeografisë dhe tematikës publike — kurrë bazuar në bindje politike, fe, shëndet apo të dhëna private.
            </p>
            <p>
              <strong>Miratim Paraprak & Statistika Reale:</strong> Asnjë fushatë nuk publikohet para miratimit nga Admin Debati. Shfaqjet, arritja unike dhe klikimet maten në mënyrë reale, pa shifra të sajuara.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
