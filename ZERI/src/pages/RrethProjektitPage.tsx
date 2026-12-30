import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  Cpu,
  Eye,
  HeartHandshake,
  Lock,
  MapPin,
  Radio,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import { MunicipalityShield } from '../components/MunicipalityShield';
import { AuraPage } from '../components/aura/Aura';
import AdBanner from '../components/AdBanner.tsx';
import { dt } from '@/src/lib/dt';

const ENGINE_STEPS = [
  {
    step: '01',
    icon: Zap,
    title: 'Raportim në 15 Sekonda',
    desc: 'Qytetari ngarkon foto/video, dikton me zë ose zgjedh pikën në hartë — pa formularë byrokratikë dhe pa u paraqitur në sportel.',
    tag: 'Zero Fërkim',
    tone: 'from-blue-600 to-cyan-500',
  },
  {
    step: '02',
    icon: ShieldCheck,
    title: 'Mbrojtje AI & Zero EXIF',
    desc: 'Sistemi fshin automatikisht të dhënat GPS/EXIF të telefonit, verifikon autenticitetin me inteligjencë artificiale dhe gjeneron Track ID unik.',
    tag: 'Privatësi e Plotë',
    tone: 'from-emerald-600 to-teal-500',
  },
  {
    step: '03',
    icon: Radio,
    title: 'Adresim Zyrtar në 38 Komuna',
    desc: 'Çdo rast i verifikuar drejtohet saktë te drejtoria ose institucioni përgjegjës me afate kohore të matshme (SLA 12h–72h).',
    tag: 'Llogaridhënie Live',
    tone: 'from-blue-600 to-blue-700',
  },
  {
    step: '04',
    icon: CheckCircle2,
    title: 'Zgjidhje & Open Data Publike',
    desc: 'Qytetari ndjek çdo hap me Track ID, sheh përgjigjen zyrtare dhe të dhënat mbeten të hapura (CSV/JSON) për media dhe transparencë.',
    tag: 'Rezultat i Verifikuar',
    tone: 'from-amber-500 to-orange-500',
  },
] as const;

const CITIZEN_FIRST_PILLARS = [
  {
    icon: Users,
    title: 'Këtu Kryesori është Qytetari',
    desc: 'Platforma nuk është ndërtuar për byrokraci, por për njeriun e thjeshtë në lagje. Zëri yt, fotoja jote dhe problemi yt kanë peshë institucionale dhe publike.',
  },
  {
    icon: Eye,
    title: 'Transparencë e Matshme 360°',
    desc: 'Çdo raportim i miratuar shfaqet në hartën kombëtare, në regjistrin publik dhe në renditjen e 38 komunave — me fakte, jo me premtime boshe.',
  },
  {
    icon: Lock,
    title: 'Siguri e Nivelit Bankar',
    desc: 'Mbrojtja e sinjalizuesve (Ligji 06/L-085), fshirja e EXIF, izolimi i të dhënave personale dhe gjurmueshmëria e pandryshueshme garantojnë besim maksimal.',
  },
] as const;

const TECH_SPECS = [
  { value: '#1', label: 'Civic-Tech në Kosovë' },
  { value: '38 / 38', label: 'Komuna të Lidhura' },
  { value: '8', label: 'Lloje Track ID (ZQ, LJ, HC, DN...)' },
  { value: '0% EXIF', label: 'Privatësi & Mbrojtje Sinjalizuesish' },
] as const;

export default function RrethProjektitPage() {
  const navigate = useNavigate();

  return (
    <AuraPage>
      {/* 1. NEXT-GEN CIVIC-TECH FLAGSHIP HERO */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[28px] border border-blue-500/20 bg-gradient-to-br from-[#061229] via-[#0b234d] to-[#123c7d] p-6 text-white shadow-[0_24px_70px_-28px_rgba(11,31,58,0.7)] sm:p-9"
      >
        <div
          aria-hidden="true"
          className="hidden"
        />
        <div
          aria-hidden="true"
          className="hidden"
        />

        <div className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-center">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-white/10 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-cyan-200 backdrop-blur-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              <span>Civic-Tech #1 në Republikën e Kosovës</span>
            </div>

            <h1 className="font-serif text-2xl font-black leading-[1.12] tracking-tight sm:text-4xl">
              Kjo nuk është platforma jonë —{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-white to-blue-200 bg-clip-text text-transparent">
                është e Qytetarëve të Kosovës
              </span>
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-[15px]">
              <strong>Zëri i Qytetarëve</strong> është ndërtuar që çdo njeri i thjeshtë në lagje të ketë të njëjtën fuqi teknologjike dhe zë publik në të 38 komunat — pa parti, pa lidhje dhe pa burokraci. Çdo raportim, ide dhe votë jote lë gjurmë reale.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigate('/raporto')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-xs font-black text-slate-950 shadow-lg transition hover:bg-cyan-50 active:scale-[0.98]"
              >
                <span>{dt('Raporto një Problem')}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/pulsi')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Activity className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>Shiko Pulsin Live</span>
              </button>
            </div>
          </div>

          {/* Animated Live System Card */}
          <div className="grid grid-cols-2 gap-2.5">
            {TECH_SPECS.map((spec, idx) => (
              <motion.div
                key={spec.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.08 * idx }}
                className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-md"
              >
                <p className="font-mono text-xl font-black tracking-tight text-white sm:text-2xl">
                  {spec.value}
                </p>
                <p className="mt-1 text-[11px] font-semibold leading-snug text-blue-100/85">
                  {spec.label}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* 2. MANIFESTO: QYTETARI NË QENDËR */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-blue-700 dark:text-cyan-400">
              Filozofia e Platformës
            </p>
            <h2 className="font-serif text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
              Pse jemi #1 në Civic-Tech — dhe pse çdo vendim nis nga qytetari
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {CITIZEN_FIRST_PILLARS.map((item, idx) => (
            <motion.article
              key={item.title}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.3, delay: idx * 0.06 }}
              className="group rounded-2xl border border-slate-200/85 bg-white p-5 shadow-2xs transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-white/10 dark:bg-slate-900"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/70 transition group-hover:bg-blue-600 group-hover:text-white dark:bg-blue-500/15 dark:text-cyan-300 dark:ring-blue-500/30">
                <item.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-base font-black text-slate-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-[13px] dark:text-slate-300">
                {item.desc}
              </p>
            </motion.article>
          ))}
        </div>
      </section>

      {/* 3. INTERACTIVE 4-STAGE CIVIC-TECH ENGINE */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Arkitektura Teknologjike</span>
            </p>
            <h2 className="font-serif text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
              Si e shndërron sistemi zërin tënd në zgjidhje reale
            </h2>
          </div>
          <Link
            to="/transparenca"
            className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-700 hover:underline dark:text-cyan-400"
          >
            <span>Qendra e Transparencës</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ENGINE_STEPS.map((s, idx) => (
            <motion.div
              key={s.step}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.28, delay: idx * 0.06 }}
              className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/85 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ${s.tone}`}>
                    <s.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-2xl font-black text-slate-200 dark:text-white/10">
                    {s.step}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-black text-slate-900 dark:text-white">
                  {s.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {s.desc}
                </p>
              </div>
              <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-white/10">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-black uppercase tracking-wider text-blue-700 dark:text-cyan-300">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  {s.tag}
                </span>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 3.5 CITIZEN OWNERSHIP PROMISE & 5-PHASE PROGRESSION CALLOUT */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-cyan-300">
              <HeartHandshake className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                Premtimi i Pavarësisë
              </p>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                Pse mund t’i besosh kësaj platforme
              </h2>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {[
              { k: '0% Partiake', v: 'Asnjë ndikim politik apo institucional.' },
              { k: '0% Komision', v: '100% e ndihmave shkon direkt te familjet.' },
              { k: '0% EXIF / GPS', v: 'Privatësia e sinjalizuesit mbrohet automatikisht.' },
              { k: '100% E Jotja', v: 'Qytetari vendos agjendën dhe prioritetet.' },
            ].map((p) => (
              <div
                key={p.k}
                className="rounded-2xl border border-slate-200/75 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-slate-800/50"
              >
                <p className="text-xs font-black text-slate-900 dark:text-white">{p.k}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">{p.v}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-[24px] border border-blue-200/80 bg-gradient-to-br from-[#081a38] to-[#123c7d] p-5 text-white shadow-sm sm:p-6">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10.5px] font-black uppercase tracking-wider text-cyan-200">
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rrugëtimi yt në 5 Faza</span>
            </div>
            <h2 className="mt-3 font-serif text-xl font-black leading-snug sm:text-2xl">
              Çdo raportim dhe çdo votë ndërton reputacionin tënd qytetar
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-blue-100/90 sm:text-sm">
              Nga <strong>Faza I (Qytetar i Ri)</strong> deri te <strong>Faza V (Ambasador Qytetar)</strong> — angazhimi afatgjatë shpërblehet me <strong>Shenjën Blu ✓</strong> 100% falas dhe ndikim real në komunën tënde.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link
              to="/profili"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-4 text-xs font-black text-slate-950 transition hover:bg-cyan-50"
            >
              <BadgeCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Shiko Profilin & Fazat</span>
            </Link>
            <Link
              to="/zeri-qytetar"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/20"
            >
              <span>Manifesti i Zërit</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* 4. 38 MUNICIPALITIES NATIONAL COVERAGE */}
      <section className="rounded-3xl border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-blue-700 dark:text-cyan-400">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{dt('Shtrirja Gjeografike')}</span>
            </p>
            <h2 className="mt-0.5 font-serif text-lg font-black text-slate-900 sm:text-xl dark:text-white">
              {dt('Raportimi është i hapur për të 38 komunat')}
            </h2>
          </div>
          <Link
            to="/komunat"
            className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-slate-100 px-3.5 text-xs font-extrabold text-slate-800 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <span>{dt('Shiko Listën e Komunave')}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {['Prishtinë', 'Prizren', 'Pejë', 'Gjilan', 'Ferizaj', 'Mitrovicë', 'Gjakovë', 'Podujevë'].map((muni) => (
            <Link
              key={muni}
              to={`/transparenca?municipality=${encodeURIComponent(muni)}`}
              className="flex flex-col items-center rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:-translate-y-0.5 hover:border-blue-300 hover:bg-white dark:border-white/10 dark:bg-slate-800/50 dark:hover:bg-slate-800"
            >
              <MunicipalityShield name={muni} size="sm" className="mb-1.5" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{muni}</span>
            </Link>
          ))}
        </div>
      </section>

      <AdBanner position="banner" slotIndex={2} slotLabel="Rreth Projektit · Fund" className="max-w-none" />
    </AuraPage>
  );
}
